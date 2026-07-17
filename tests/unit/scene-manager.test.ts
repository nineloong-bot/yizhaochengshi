import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';

import {
  AssetLoadError,
  SceneManager,
  loadAssetWithRetry,
  type SceneManagerDependencies,
} from '../../src/scene/scene-manager';

function createSceneHarness(loadModel: SceneManagerDependencies['loadModel']) {
  const renderer = {
    domElement: document.createElement('canvas'),
    outputColorSpace: THREE.LinearSRGBColorSpace,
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
  return { cancelFrame, container, dependencies, observer, renderer };
}

const emptyGltf = (): GLTF => ({ scene: new THREE.Group() }) as GLTF;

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
