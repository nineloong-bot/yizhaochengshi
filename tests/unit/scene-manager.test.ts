import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';

import {
  AssetLoadError,
  SceneManager,
  loadAssetWithRetry,
  projectSilhouetteCoverage,
  type SceneManagerDependencies,
} from '../../src/scene/scene-manager';

function createSceneHarness(loadModel: SceneManagerDependencies['loadModel']) {
  const renderer = {
    domElement: document.createElement('canvas'),
    outputColorSpace: THREE.LinearSRGBColorSpace,
    localClippingEnabled: false,
    setPixelRatio: vi.fn(),
    shadowMap: { enabled: false },
    setSize: vi.fn(),
    render: vi.fn(),
  };
  const observer = { observe: vi.fn(), disconnect: vi.fn() };
  const requestFrame = vi.fn(() => 42);
  const cancelFrame = vi.fn();
  const dependencies: SceneManagerDependencies = {
    createRenderer: () => renderer,
    createResizeObserver: () => observer,
    requestFrame,
    cancelFrame,
    loadModel,
  };
  const container = document.createElement('div');
  Object.defineProperties(container, {
    clientWidth: { value: 390 },
    clientHeight: { value: 844 },
  });
  container.getBoundingClientRect = () => ({
    x: 0, y: 0, top: 0, left: 0, right: 390, bottom: 844,
    width: 390, height: 844, toJSON: () => ({}),
  });
  return { cancelFrame, container, dependencies, observer, renderer };
}

const emptyGltf = (): GLTF => {
  const scene = new THREE.Group();
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
  return { scene } as GLTF;
};

describe('scene asset loading', () => {
  it('automatically retries once before succeeding', async () => {
    const operation = vi.fn()
      .mockRejectedValueOnce(new Error('temporary'))
      .mockResolvedValueOnce('loaded');

    await expect(loadAssetWithRetry('/model.glb', operation)).resolves.toBe('loaded');
    expect(operation).toHaveBeenCalledTimes(2);
  });

  it('throws a typed error after the retry fails', async () => {
    const cause = new Error('offline');
    const operation = vi.fn().mockRejectedValue(cause);

    await expect(loadAssetWithRetry('/model.glb', operation)).rejects.toEqual(
      expect.objectContaining<Partial<AssetLoadError>>({
        name: 'AssetLoadError',
        url: '/model.glb',
        attempts: 2,
        cause,
      }),
    );
  });

  it('aggregates out-of-order per-asset progress and reserves 100% for completion', async () => {
    const pending = new Map<string, {
      progress: (fraction: number) => void;
      resolve: (gltf: GLTF) => void;
    }>();
    const loadModel: NonNullable<SceneManagerDependencies['loadModel']> = vi.fn((url, progress) => (
      new Promise<GLTF>((resolve) => pending.set(url, { progress, resolve }))
    ));
    const { container, dependencies } = createSceneHarness(loadModel);
    const values: number[] = [];
    const manager = new SceneManager('medium', (value) => values.push(value), dependencies);

    const mounted = manager.mount(container);
    pending.get('/models/carving-tools.glb')?.progress(1);
    expect(values.at(-1)).toBeCloseTo(0.495);
    expect(values).not.toContain(1);
    pending.get('/models/carving-tools.glb')?.resolve(emptyGltf());

    pending.get('/models/quyang-lion.glb')?.progress(0.5);
    expect(values.at(-1)).toBeCloseTo(0.7425);
    pending.get('/models/quyang-lion.glb')?.progress(1);
    expect(values.at(-1)).toBe(0.99);
    expect(values).not.toContain(1);
    pending.get('/models/quyang-lion.glb')?.resolve(emptyGltf());

    await mounted;
    expect(values.at(-1)).toBe(1);
  });

  it('stops the frame loop and resize observer when mounting fails', async () => {
    const loadModel = vi.fn().mockRejectedValue(new Error('offline'));
    const { cancelFrame, container, dependencies, observer } = createSceneHarness(loadModel);
    const manager = new SceneManager('medium', undefined, dependencies);

    await expect(manager.mount(container)).rejects.toBeInstanceOf(AssetLoadError);

    expect(observer.disconnect).toHaveBeenCalledOnce();
    expect(cancelFrame).toHaveBeenCalledWith(42);
  });
});

describe('scene camera gestures', () => {
  it('enforces the zoom range inside SceneManager', () => {
    const manager = new SceneManager();

    manager.applyCameraGesture({ scale: 100 });
    expect(manager.cameraZoom).toBe(2.5);

    manager.applyCameraGesture({ scale: 0.001 });
    expect(manager.cameraZoom).toBe(0.75);
  });

  it('cycles useful bounded sculpture yaws instead of refocusing the same region', () => {
    const manager = new SceneManager();
    const first = manager.cycleAngle();
    const second = manager.cycleAngle();
    const third = manager.cycleAngle();
    expect(new Set([first, second, third]).size).toBe(3);
    expect([first, second, third].every((yaw) => Math.abs(yaw) <= Math.PI / 3)).toBe(true);
  });
});

describe('projected coverage mapping', () => {
  it('expands the circular raycast silhouette to reachable square coverage edges', () => {
    expect(projectSilhouetteCoverage(0.5, 0.5)).toEqual(new THREE.Vector2(0.5, 0.5));
    const diagonal = Math.SQRT1_2;
    expect(projectSilhouetteCoverage((diagonal + 1) / 2, (diagonal + 1) / 2)).toEqual(new THREE.Vector2(1, 1));
  });
});

describe('loaded visual integration', () => {
  it('keeps block, coarse and fine layers exclusive across middle phases', async () => {
    const loadModel = vi.fn(async (url: string) => {
      const root = new THREE.Group();
      if (url.includes('quyang-lion')) {
        root.add(new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshStandardMaterial()));
      }
      return { scene: root } as GLTF;
    });
    const { container, dependencies } = createSceneHarness(loadModel);
    const manager = new SceneManager('medium', undefined, dependencies);
    await manager.mount(container);

    manager.sculpture.setPhase('roughing', 0, [0, 0, 0]);
    const roughingStart = manager.getLayerDebugState();
    expect(roughingStart.visibleRemovableBlocks).toBeGreaterThan(0);
    expect(roughingStart.visibleEmbryoBlocks).toBeGreaterThan(0);
    expect(roughingStart.coarseVisible).toBe(false);
    expect(roughingStart.fineVisible).toBe(false);

    manager.sculpture.setPhase('roughing', 1, [1, 1, 1]);
    expect(manager.getLayerDebugState()).toMatchObject({
      visibleRemovableBlocks: 0, coarseVisible: false, fineVisible: false,
    });

    manager.sculpture.setPhase('shaping', 1 / 3, [1, 0, 0]);
    expect(manager.getLayerDebugState()).toMatchObject({
      coarseVisible: true, fineVisible: false,
      coarseSections: [1, 1, 1],
    });

    manager.sculpture.setPhase('detailing', 1 / 3, [1, 0, 0]);
    expect(manager.getLayerDebugState()).toMatchObject({
      coarseVisible: true, fineVisible: true,
      fineSections: [1, 0, 0],
    });
  });

  it('rebuilds the same shaping state directly or through earlier phases', async () => {
    const loadModel = vi.fn(async (url: string) => {
      const root = new THREE.Group();
      if (url.includes('quyang-lion')) root.add(new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8)));
      return { scene: root } as GLTF;
    });
    const firstHarness = createSceneHarness(loadModel);
    const direct = new SceneManager('medium', undefined, firstHarness.dependencies);
    await direct.mount(firstHarness.container);
    direct.sculpture.setPhase('shaping', 0.5, [1, 0.5, 0]);

    const secondHarness = createSceneHarness(loadModel);
    const continuous = new SceneManager('medium', undefined, secondHarness.dependencies);
    await continuous.mount(secondHarness.container);
    continuous.sculpture.setPhase('roughing', 1, [1, 1, 1]);
    continuous.sculpture.setPhase('shaping', 0.2, [0.6, 0, 0]);
    continuous.sculpture.setPhase('shaping', 0.5, [1, 0.5, 0]);

    expect(continuous.getLayerDebugState()).toEqual(direct.getLayerDebugState());
  });

  it('reset followed by roughing restores a full blank without layer residue', async () => {
    const loadModel = vi.fn(async (url: string) => {
      const root = new THREE.Group();
      if (url.includes('quyang-lion')) root.add(new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8)));
      return { scene: root } as GLTF;
    });
    const { container, dependencies } = createSceneHarness(loadModel);
    const manager = new SceneManager('medium', undefined, dependencies);
    await manager.mount(container);
    manager.sculpture.setPhase('roughing', 0, [0, 0, 0]);
    const expected = manager.getLayerDebugState();
    manager.dropSectionBlocks(0, 0, 0.25);
    for (let index = 0; index < 5; index += 1) manager.effects.update(0.1);
    manager.sculpture.setPhase('detailing', 1, [1, 1, 1]);

    manager.sculpture.reset();
    manager.effects.reset();
    manager.sculpture.setPhase('roughing', 0, [0, 0, 0]);

    expect(manager.getLayerDebugState()).toEqual(expected);
  });

  it('applies section reveal and polish to the real loaded lion material', async () => {
    let lionMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | undefined;
    const loadModel = vi.fn(async (url: string) => {
      const root = new THREE.Group();
      if (url.includes('quyang-lion')) {
        lionMesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
        root.add(lionMesh);
      } else {
        for (const name of ['chisel', 'hammer', 'polishing_stone']) {
          const node = new THREE.Group(); node.name = name; root.add(node);
        }
      }
      return { scene: root } as GLTF;
    });
    const { container, dependencies, renderer } = createSceneHarness(loadModel);
    const manager = new SceneManager('medium', undefined, dependencies);
    await manager.mount(container);

    manager.sculpture.setPhase('tutorial', 0);
    expect(lionMesh?.visible).toBe(true);
    manager.sculpture.setPhase('detailing', 0.5, [0.5, 0.5, 0.5]);
    expect(lionMesh?.visible).toBe(true);
    expect(lionMesh?.material.userData.layerSectionValues).toEqual([0.5, 0.5, 0.5]);
    manager.sculpture.setPhase('polishing', 0.5);
    expect(lionMesh?.material.roughness).toBeLessThan(0.72);
    expect(renderer.localClippingEnabled).toBe(true);
  });

  it('keeps the section shader and material version stable during ordinary reveal progress', async () => {
    let lionMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | undefined;
    const loadModel = vi.fn(async (url: string) => {
      const root = new THREE.Group();
      if (url.includes('quyang-lion')) {
        lionMesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
        root.add(lionMesh);
      }
      return { scene: root } as GLTF;
    });
    const { container, dependencies } = createSceneHarness(loadModel);
    const manager = new SceneManager('medium', undefined, dependencies);
    await manager.mount(container);

    manager.sculpture.setPhase('detailing', 0.2, [0.2, 0.2, 0.2]);
    const material = lionMesh!.material;
    const compileHook = material.onBeforeCompile;
    const version = material.version;
    manager.sculpture.setPhase('detailing', 0.3, [0.3, 0.3, 0.3]);

    expect(material.onBeforeCompile).toBe(compileHook);
    expect(material.version).toBe(version);
    expect(material.userData.layerSectionValues).toEqual([0.3, 0.3, 0.3]);
  });

  it('caches projected region bounds until a camera gesture invalidates them', async () => {
    const loadModel = vi.fn().mockResolvedValue(emptyGltf());
    const { container, dependencies } = createSceneHarness(loadModel);
    const manager = new SceneManager('medium', undefined, dependencies);
    await manager.mount(container);

    let hit: { x: number; y: number } | undefined;
    for (let y = 0; y < 844 && !hit; y += 20) {
      for (let x = 0; x < 390 && !hit; x += 20) {
        if (manager.raycast(x, y, 'lion_head')) hit = { x, y };
      }
    }
    expect(hit).toBeDefined();
    const afterFirst = manager.coverageProjectionBuildCount;
    manager.raycast(hit!.x, hit!.y, 'lion_head');
    expect(manager.coverageProjectionBuildCount).toBe(afterFirst);

    manager.applyCameraGesture({ deltaX: 1 });
    manager.raycast(hit!.x, hit!.y, 'lion_head');
    expect(manager.coverageProjectionBuildCount).toBe(afterFirst + 1);
  });

  it('switches loaded tools, moves them to hits, and recoils the actual tool visual', async () => {
    const toolNodes = new Map<string, THREE.Mesh>();
    const loadModel = vi.fn(async (url: string) => {
      const root = new THREE.Group();
      if (url.includes('carving-tools')) {
        for (const name of ['chisel', 'hammer', 'polishing_stone']) {
          const node = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
          node.name = name; root.add(node); toolNodes.set(name, node);
        }
      } else root.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
      return { scene: root } as GLTF;
    });
    const { container, dependencies } = createSceneHarness(loadModel);
    const manager = new SceneManager('medium', undefined, dependencies);
    await manager.mount(container);

    manager.setToolPhase('detailing');
    expect(toolNodes.get('chisel')?.visible).toBe(true);
    expect(toolNodes.get('hammer')?.visible).toBe(true);
    expect(toolNodes.get('polishing_stone')?.visible).toBe(false);
    manager.positionTool({ x: 1, y: 2, z: 3 });
    expect(toolNodes.get('chisel')?.parent?.position.z).toBeGreaterThan(3);
    expect(toolNodes.get('chisel')?.renderOrder).toBeGreaterThan(0);
    expect((toolNodes.get('chisel')?.material as THREE.Material).depthTest).toBe(false);
    expect((toolNodes.get('chisel')?.material as THREE.Material).depthWrite).toBe(false);
    const positionedZ = toolNodes.get('chisel')!.parent!.position.z;
    manager.effects.impact({ x: 1, y: 2, z: 3 });
    manager.effects.update(0.025);
    expect(toolNodes.get('chisel')?.parent?.position.z).not.toBe(positionedZ);

    manager.setToolPhase('polishing');
    expect(toolNodes.get('chisel')?.visible).toBe(false);
    expect(toolNodes.get('hammer')?.visible).toBe(false);
    expect(toolNodes.get('polishing_stone')?.visible).toBe(true);
  });
});

describe('adaptive scene quality', () => {
  it('updates renderer pixel ratio and shadows without remounting scene state', async () => {
    const loadModel = vi.fn().mockResolvedValue(emptyGltf());
    const { container, dependencies, renderer } = createSceneHarness(loadModel);
    const manager = new SceneManager('high', undefined, dependencies);
    await manager.mount(container);
    manager.sculpture.setPhase('roughing', 0.5);

    manager.setQuality('low');

    expect(renderer.setPixelRatio).toHaveBeenLastCalledWith(1);
    expect(renderer.shadowMap.enabled).toBe(false);
    expect(manager.qualityTier).toBe('low');
    expect(manager.effects.qualityTier).toBe('low');
  });

  it('applies distinct full, reduced, and basic standard-material detail', async () => {
    let lionMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | undefined;
    const loadModel = vi.fn(async (url: string) => {
      const root = new THREE.Group();
      if (url.includes('quyang-lion')) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
        root.add(mesh);
        lionMesh = mesh;
      }
      return { scene: root } as GLTF;
    });
    const { container, dependencies } = createSceneHarness(loadModel);
    const manager = new SceneManager('high', undefined, dependencies);
    await manager.mount(container);
    const material = lionMesh?.material as THREE.MeshStandardMaterial;

    expect(material.flatShading).toBe(false);
    expect(material.dithering).toBe(true);
    expect(material.precision).toBeNull();

    manager.setQuality('medium');
    expect(material.flatShading).toBe(false);
    expect(material.dithering).toBe(false);
    expect(material.precision).toBe('mediump');

    manager.setQuality('low');
    expect(material.flatShading).toBe(true);
    expect(material.dithering).toBe(false);
    expect(material.precision).toBe('lowp');
  });
});
