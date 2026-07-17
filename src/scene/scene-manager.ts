import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

import { QUALITY_PROFILES } from '../performance/quality-controller';
import { EffectsSystem } from './effects-system';
import { LION_REGIONS, ROUGH_GROUPS, SculptureSystem, type LionRegion, type SculptureAdapter } from './sculpture-system';

export type QualityTier = 'low' | 'medium' | 'high';

export interface CameraGesture {
  deltaX?: number;
  deltaY?: number;
  scale?: number;
  panX?: number;
  panY?: number;
}

interface SceneRenderer {
  readonly domElement: Node;
  outputColorSpace: string;
  readonly shadowMap: { enabled: boolean };
  setPixelRatio(ratio: number): void;
  setSize(width: number, height: number, updateStyle?: boolean): void;
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  dispose?(): void;
}

interface SceneResizeObserver {
  observe(target: Element): void;
  disconnect(): void;
}

export interface SceneManagerDependencies {
  createRenderer?: (parameters: THREE.WebGLRendererParameters) => SceneRenderer;
  createResizeObserver?: (callback: ResizeObserverCallback) => SceneResizeObserver;
  requestFrame?: (callback: FrameRequestCallback) => number;
  cancelFrame?: (handle: number) => void;
  loadModel?: (url: string, onProgress: (fraction: number) => void) => Promise<GLTF>;
}

const ASSET_COUNT = 2;
const LOADING_PROGRESS_CEILING = 0.99;

export class AssetLoadError extends Error {
  readonly name = 'AssetLoadError';

  constructor(
    readonly url: string,
    readonly attempts: number,
    options: { cause: unknown },
  ) {
    super(`Unable to load ${url} after ${attempts} attempts`, options);
  }
}

export async function loadAssetWithRetry<T>(
  url: string,
  operation: (attempt: number) => Promise<T>,
): Promise<T> {
  let cause: unknown;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      return await operation(attempt);
    } catch (error) {
      cause = error;
    }
  }
  throw new AssetLoadError(url, 2, { cause });
}

class ThreeSculptureAdapter implements SculptureAdapter {
  private readonly roughColor = new THREE.Color(0xb4aa97);
  private readonly polishedColor = new THREE.Color(0xf0eadc);

  constructor(private readonly root: THREE.Group) {}

  setVisible(name: string, visible: boolean): void {
    const object = this.root.getObjectByName(name);
    if (object) object.visible = visible;
  }

  setMaterialMix(name: LionRegion, mix: number): void {
    const mesh = this.root.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | undefined;
    if (!mesh?.isMesh) return;
    mesh.visible = true;
    mesh.material.color.copy(this.roughColor).lerp(this.polishedColor, mix);
    mesh.material.roughness = THREE.MathUtils.lerp(0.96, 0.38, mix);
  }

  reset(): void {
    ROUGH_GROUPS.forEach((name) => this.setVisible(name, true));
    LION_REGIONS.forEach((name) => this.setMaterialMix(name, 0));
  }
}

export class SceneManager {
  readonly sculpture: SculptureSystem;
  readonly effects: EffectsSystem;

  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  private readonly raycaster = new THREE.Raycaster();
  private readonly sculptureRoot = new THREE.Group();
  private readonly loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private readonly assetProgress = Array.from({ length: ASSET_COUNT }, () => 0);
  private renderer?: SceneRenderer;
  private container?: HTMLElement;
  private resizeObserver?: SceneResizeObserver;
  private animationFrame = 0;
  private paused = false;
  private progress = 0;
  private previousFrameTime = 0;

  constructor(
    private quality: QualityTier = 'medium',
    private readonly onLoadProgress?: (progress: number) => void,
    private readonly dependencies: SceneManagerDependencies = {},
  ) {
    this.sculptureRoot.name = 'sculpture_root';
    this.scene.add(this.sculptureRoot);
    this.sculpture = new SculptureSystem(new ThreeSculptureAdapter(this.sculptureRoot));
    this.effects = new EffectsSystem(this.scene, this.sculptureRoot, undefined, quality);
  }

  get loadProgress(): number {
    return this.progress;
  }

  get cameraZoom(): number {
    return this.camera.zoom;
  }

  get qualityTier(): QualityTier {
    return this.quality;
  }

  async mount(container: HTMLElement): Promise<void> {
    this.progress = 0;
    this.assetProgress.fill(0);
    try {
      this.container = container;
      this.configureScene();
      const renderer = this.dependencies.createRenderer?.({ alpha: false, antialias: this.quality !== 'low' })
        ?? new THREE.WebGLRenderer({ alpha: false, antialias: this.quality !== 'low' });
      this.renderer = renderer;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.applyQualitySettings();
      container.replaceChildren(renderer.domElement);
      this.resize();
      this.resizeObserver = this.dependencies.createResizeObserver?.(() => this.resize())
        ?? new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(container);
      this.createProxySculpture();
      this.applyQualitySettings();
      this.renderLoop();

      const [lion, tools] = await Promise.all([
        this.loadModel('/models/quyang-lion.glb', 0),
        this.loadModel('/models/carving-tools.glb', 1),
      ]);
      this.prepareLion(lion.scene);
      tools.scene.name = 'carving_tools';
      tools.scene.visible = false;
      this.scene.add(tools.scene);
      this.applyQualitySettings();
      this.reportProgress(1);
    } catch (error) {
      this.stopRuntime();
      throw error;
    }
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused && !this.animationFrame) this.renderLoop();
  }

  setQuality(quality: QualityTier): void {
    if (quality === this.quality) return;
    this.quality = quality;
    this.effects.setQuality(quality);
    this.applyQualitySettings();
  }

  destroy(): void {
    this.setPaused(true);
    this.stopRuntime();
    this.container?.replaceChildren();
    this.container = undefined;
  }

  focusRegion(region: LionRegion): void {
    const object = this.sculptureRoot.getObjectByName(region);
    if (!object) return;
    const target = object.getWorldPosition(new THREE.Vector3());
    this.camera.position.x = THREE.MathUtils.lerp(this.camera.position.x, target.x, 0.65);
    this.camera.position.y = THREE.MathUtils.lerp(this.camera.position.y, target.y, 0.65);
    this.camera.lookAt(target);
  }

  applyCameraGesture({ deltaX = 0, deltaY = 0, scale = 1, panX = 0, panY = 0 }: CameraGesture): void {
    this.sculptureRoot.rotation.y += deltaX * 0.008;
    this.sculptureRoot.rotation.x = THREE.MathUtils.clamp(
      this.sculptureRoot.rotation.x + deltaY * 0.004,
      -0.25,
      0.25,
    );
    this.camera.zoom = THREE.MathUtils.clamp(this.camera.zoom * Math.max(0.01, scale), 0.75, 2.5);
    this.camera.updateProjectionMatrix();
    this.camera.position.x = THREE.MathUtils.clamp(this.camera.position.x + panX * 0.005, -1.2, 1.2);
    this.camera.position.y = THREE.MathUtils.clamp(this.camera.position.y - panY * 0.005, 0.6, 2.8);
    this.camera.lookAt(0, 1.35, 0);
  }

  raycast(x: number, y: number, activeRegion: LionRegion): THREE.Intersection | undefined {
    if (!this.container) return undefined;
    const region = this.sculptureRoot.getObjectByName(activeRegion);
    if (!region) return undefined;
    const bounds = this.container.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return undefined;
    this.raycaster.setFromCamera(new THREE.Vector2(
      ((x - bounds.left) / bounds.width) * 2 - 1,
      -((y - bounds.top) / bounds.height) * 2 + 1,
    ), this.camera);
    return this.raycaster.intersectObject(region, true)[0];
  }

  private configureScene(): void {
    this.scene.background = new THREE.Color(0x211c18);
    this.camera.position.set(0, 1.45, 6.6);
    this.camera.lookAt(0, 1.35, 0);

    this.scene.add(new THREE.HemisphereLight(0x9fb4d0, 0x32271f, 1.25));
    const key = new THREE.DirectionalLight(0xffd6a2, 4.2);
    key.name = 'warm_key_light';
    key.position.set(3.5, 5, 4);
    key.castShadow = this.quality !== 'low';
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0x9bb9d8, 1.6);
    fill.name = 'cool_fill_light';
    fill.position.set(-4, 2, 2);
    this.scene.add(fill);

    const plane = new THREE.Mesh(
      new THREE.CircleGeometry(2.2, 48),
      new THREE.MeshStandardMaterial({ color: 0x4a392c, roughness: 1 }),
    );
    plane.name = 'contact_shadow_plane';
    plane.rotation.x = -Math.PI / 2;
    plane.receiveShadow = true;
    this.scene.add(plane);
  }

  private createProxySculpture(): void {
    const regionMaterial = () => new THREE.MeshStandardMaterial({ color: 0xb4aa97, roughness: 0.96 });
    const definitions: Array<[LionRegion, THREE.BufferGeometry, [number, number, number], [number, number, number]]> = [
      ['lion_head', new THREE.SphereGeometry(0.62, 20, 14), [0, 2.18, 0], [1, 1, 0.9]],
      ['lion_chest', new THREE.SphereGeometry(0.72, 20, 14), [0, 1.25, 0], [1, 1.25, 0.78]],
      ['lion_paws', new THREE.BoxGeometry(1.25, 0.42, 0.68, 4, 2, 3), [0, 0.42, 0.18], [1, 1, 1]],
      ['lion_mane', new THREE.TorusGeometry(0.55, 0.16, 10, 24), [0, 1.95, -0.03], [1, 1.12, 0.82]],
      ['lion_face', new THREE.SphereGeometry(0.42, 20, 14), [0, 2.18, 0.37], [1, 0.82, 0.55]],
    ];
    definitions.forEach(([name, geometry, position, scale]) => {
      const mesh = new THREE.Mesh(geometry, regionMaterial());
      mesh.name = name;
      mesh.position.set(...position);
      mesh.scale.set(...scale);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.sculptureRoot.add(mesh);
    });

    const roughMaterial = new THREE.MeshStandardMaterial({ color: 0x948a78, roughness: 1 });
    ROUGH_GROUPS.forEach((name, index) => {
      const block = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.64, 0.58), roughMaterial);
      block.name = name;
      const column = index % 3;
      const row = Math.floor(index / 3);
      block.position.set((column - 1) * 0.62, 0.42 + row * 0.63, (index % 2 ? -1 : 1) * 0.34);
      block.rotation.set(index * 0.07, index * 0.13, index * 0.04);
      block.castShadow = true;
      this.sculptureRoot.add(block);
    });
    this.sculpture.reset();
  }

  private async loadModel(url: string, index: number): Promise<GLTF> {
    return loadAssetWithRetry(url, () => {
      const report = (fraction: number) => this.reportAssetProgress(index, fraction);
      if (this.dependencies.loadModel) return this.dependencies.loadModel(url, report);
      return this.loader.loadAsync(url, (event) => {
        if (event.total > 0) report(event.loaded / event.total);
      });
    });
  }

  private prepareLion(root: THREE.Group): void {
    const bounds = new THREE.Box3().setFromObject(root);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const scale = 2.8 / Math.max(size.y, 0.001);
    root.position.copy(center).multiplyScalar(-1);
    const normalized = new THREE.Group();
    normalized.name = 'licensed_lion_scan';
    normalized.scale.setScalar(scale);
    normalized.position.y = 1.42;
    normalized.add(root);
    const stone = new THREE.MeshStandardMaterial({ color: 0xe7dfce, roughness: 0.72, metalness: 0 });
    normalized.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.material = stone;
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });
    this.sculptureRoot.add(normalized);
  }

  private reportProgress(progress: number): void {
    this.progress = Math.max(this.progress, THREE.MathUtils.clamp(progress, 0, 1));
    this.onLoadProgress?.(this.progress);
  }

  private reportAssetProgress(index: number, fraction: number): void {
    this.assetProgress[index] = Math.max(
      this.assetProgress[index],
      THREE.MathUtils.clamp(fraction, 0, 1),
    );
    const average = this.assetProgress.reduce((sum, value) => sum + value, 0) / ASSET_COUNT;
    this.reportProgress(average * LOADING_PROGRESS_CEILING);
  }

  private stopRuntime(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    if (this.animationFrame) {
      (this.dependencies.cancelFrame ?? cancelAnimationFrame)(this.animationFrame);
      this.animationFrame = 0;
    }
    this.renderer?.dispose?.();
    this.renderer = undefined;
  }

  private applyQualitySettings(): void {
    const profile = QUALITY_PROFILES[this.quality];
    if (this.renderer) {
      const ratio = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1;
      this.renderer.setPixelRatio(Math.min(ratio, profile.pixelRatioCap));
      this.renderer.shadowMap.enabled = profile.shadows;
    }
    this.scene.traverse((object) => {
      if (object instanceof THREE.DirectionalLight) object.castShadow = profile.shadows;
      if (!(object instanceof THREE.Mesh)) return;
      object.castShadow = profile.shadows;
      object.receiveShadow = profile.shadows;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => {
        if (!(material instanceof THREE.MeshStandardMaterial)) return;
        const flatShading = profile.materialDetail === 'basic';
        const dithering = profile.materialDetail === 'full';
        const precision = profile.materialDetail === 'full'
          ? null
          : profile.materialDetail === 'reduced' ? 'mediump' : 'lowp';
        if (
          material.flatShading !== flatShading
          || material.dithering !== dithering
          || material.precision !== precision
        ) {
          material.flatShading = flatShading;
          material.dithering = dithering;
          material.precision = precision;
          material.needsUpdate = true;
        }
      });
    });
  }

  private resize(): void {
    if (!this.renderer || !this.container) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  private renderLoop = (): void => {
    if (this.paused || !this.renderer) {
      this.animationFrame = 0;
      return;
    }
    const now = performance.now();
    const delta = this.previousFrameTime ? (now - this.previousFrameTime) / 1000 : 0;
    this.previousFrameTime = now;
    this.effects.update(delta);
    this.renderer.render(this.scene, this.camera);
    this.animationFrame = (this.dependencies.requestFrame ?? requestAnimationFrame)(this.renderLoop);
  };
}
