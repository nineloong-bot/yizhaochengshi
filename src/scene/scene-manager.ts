import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

import { QUALITY_PROFILES } from '../performance/quality-controller';
import { phaseConfig } from '../core/phase-config';
import type { GamePhase } from '../core/game-state';
import { EffectsSystem } from './effects-system';
import { createBlockBlank, createHitRegions, prepareSculptureLayers, type BlockBlank } from './sculpture-layers';
import { SculptureSystem, type LionRegion, type SculptureAdapter, type SculptureLayerState } from './sculpture-system';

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
  localClippingEnabled: boolean;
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

export interface SculptureLayerDebugState {
  blankVisible: boolean;
  visibleRemovableBlocks: number;
  visibleEmbryoBlocks: number;
  coarseVisible: boolean;
  fineVisible: boolean;
  coarseSections: [number, number, number];
  fineSections: [number, number, number];
  layerBounds: {
    fine: { min: [number, number, number]; max: [number, number, number] };
    coarse: { min: [number, number, number]; max: [number, number, number] };
  };
}

const ASSET_COUNT = 2;
const LOADING_PROGRESS_CEILING = 0.99;

export function projectSilhouetteCoverage(u: number, v: number, target = new THREE.Vector2()): THREE.Vector2 {
  const x = THREE.MathUtils.clamp(u, 0, 1) * 2 - 1;
  const y = THREE.MathUtils.clamp(v, 0, 1) * 2 - 1;
  const radius = Math.min(1, Math.hypot(x, y));
  const largest = Math.max(Math.abs(x), Math.abs(y));
  if (largest === 0) return target.set(0.5, 0.5);
  const expansion = radius / largest;
  return target.set(
    THREE.MathUtils.clamp((x * expansion + 1) / 2, 0, 1),
    THREE.MathUtils.clamp((y * expansion + 1) / 2, 0, 1),
  );
}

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
  private readonly polishedColor = new THREE.Color(0xd6cfc0);
  private blockBlank?: BlockBlank;
  private canonicalBounds?: THREE.Box3;
  private lastLayerState?: SculptureLayerState;

  constructor(private readonly root: THREE.Group) {}

  configureLayers(blockBlank: BlockBlank, bounds: THREE.Box3): void {
    this.blockBlank = blockBlank;
    this.canonicalBounds = bounds.clone();
  }

  applyLayerState(state: SculptureLayerState): void {
    this.lastLayerState = {
      ...state,
      blankRetention: [...state.blankRetention],
      embryoVisibility: [...state.embryoVisibility],
      coarseReveal: [...state.coarseReveal],
      fineReveal: [...state.fineReveal],
      guideSections: [...state.guideSections],
    };
    this.applyBlankState(state);
    const shaping = state.embryoVisibility.some((value) => value > 0);
    this.setLayerSections('coarse_lion', state.coarseReveal, shaping ? 'bottom' : 'top', state.coarseRevealMode);
    this.setLayerSections('fine_lion', state.fineReveal, 'bottom');
    const fine = this.root.getObjectByName('fine_lion');
    fine?.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => {
        if (!(material instanceof THREE.MeshStandardMaterial)) return;
        material.color.copy(this.roughColor).lerp(this.polishedColor, state.finish);
        material.roughness = THREE.MathUtils.lerp(0.94, 0.12, Math.max(state.polish, state.finish));
        material.emissive.setRGB(0.08 * state.finish, 0.06 * state.finish, 0.025 * state.finish);
      });
    });
  }

  getLayerDebugState(): SculptureLayerDebugState {
    const state = this.lastLayerState;
    const blank = this.blockBlank;
    const fine = this.root.getObjectByName('fine_lion');
    const coarse = this.root.getObjectByName('coarse_lion');
    const serializeBox = (object: THREE.Object3D | undefined) => {
      const box = object ? new THREE.Box3().setFromObject(object) : new THREE.Box3();
      const tuple = (vector: THREE.Vector3): [number, number, number] => (
        vector.toArray().map((value) => Number(value.toFixed(4))) as [number, number, number]
      );
      return { min: tuple(box.min), max: tuple(box.max) };
    };
    return {
      blankVisible: Boolean(blank?.root.visible),
      visibleRemovableBlocks: blank?.blocks.filter((block) => !block.retained && block.mesh.visible).length ?? 0,
      visibleEmbryoBlocks: blank?.blocks.filter((block) => block.retained && block.mesh.visible).length ?? 0,
      coarseVisible: Boolean(coarse?.visible),
      fineVisible: Boolean(fine?.visible),
      coarseSections: [...(state?.coarseReveal ?? [0, 0, 0])],
      fineSections: [...(state?.fineReveal ?? [0, 0, 0])],
      layerBounds: { fine: serializeBox(fine), coarse: serializeBox(coarse) },
    };
  }

  dropNamesForProgress(section: number, previousProgress: number, progress: number): string[] {
    const blocks = this.blockBlank?.removableBySection[section];
    if (!blocks) return [];
    const previousMilestone = Math.floor(THREE.MathUtils.clamp(previousProgress, 0, 1) * 4);
    const currentMilestone = Math.floor(THREE.MathUtils.clamp(progress, 0, 1) * 4);
    if (currentMilestone <= previousMilestone) return [];
    const start = Math.ceil((blocks.length * previousMilestone) / 4);
    const end = Math.ceil((blocks.length * currentMilestone) / 4);
    return blocks.slice(start, end).map((block) => block.name);
  }

  private applyBlankState(state: SculptureLayerState): void {
    const blank = this.blockBlank;
    if (!blank) return;
    const retainedBySection: [typeof blank.blocks, typeof blank.blocks, typeof blank.blocks] = [[], [], []];
    blank.blocks.forEach((block) => {
      if (block.retained) retainedBySection[block.section].push(block);
    });
    retainedBySection.forEach((section) => section.sort((a, b) => a.name.localeCompare(b.name)));
    for (let section = 0; section < 3; section += 1) {
      const removable = blank.removableBySection[section];
      const removedCount = Math.round(removable.length * (1 - state.blankRetention[section]));
      removable.forEach((block, index) => {
        const shouldShow = index >= removedCount;
        if (!shouldShow && block.mesh.userData.dropActive) return;
        block.mesh.visible = shouldShow;
      });
      const retained = retainedBySection[section];
      const retainedCount = Math.ceil(retained.length * state.embryoVisibility[section]);
      retained.forEach((block, index) => { block.mesh.visible = index < retainedCount; });
    }
    blank.root.visible = blank.blocks.some((block) => block.mesh.visible);
  }

  private setLayerSections(
    name: 'coarse_lion' | 'fine_lion',
    sections: [number, number, number],
    direction: 'bottom' | 'top',
    revealMode: 'y' | 'distance' = 'y',
  ): void {
    const layer = this.root.getObjectByName(name);
    if (!layer) return;
    layer.visible = sections.some((value) => value > 0);
    const bounds = this.canonicalBounds ?? new THREE.Box3().setFromObject(layer);
    const center = bounds.getCenter(new THREE.Vector3());
    const halfExtent = new THREE.Vector3(
      (bounds.max.x - bounds.min.x) / 2,
      (bounds.max.y - bounds.min.y) / 2,
      (bounds.max.z - bounds.min.z) / 2,
    );
    const maxRadius = Math.max(halfExtent.x, halfExtent.z);
    layer.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => {
        if (!(material instanceof THREE.MeshStandardMaterial)) return;
        material.userData.layerSectionValues = [...sections];
        material.userData.layerSectionDirection = direction;
        material.userData.layerRevealMode = revealMode;
        const uniforms = material.userData.layerSectionUniforms;
        if (uniforms) {
          uniforms.uLayerSec0.value = sections[0];
          uniforms.uLayerSec1.value = sections[1];
          uniforms.uLayerSec2.value = sections[2];
          uniforms.uLayerDirection.value = direction === 'bottom' ? 1 : -1;
          uniforms.uLayerRevealMode.value = revealMode === 'distance' ? 1 : 0;
        }
        if (material.userData.layerSectionShaderInjected) return;
        material.onBeforeCompile = (shader) => {
          const values = material.userData.layerSectionValues as [number, number, number];
          shader.uniforms.uLayerMinY = { value: bounds.min.y };
          shader.uniforms.uLayerMaxY = { value: bounds.max.y };
          shader.uniforms.uLayerSec0 = { value: values[0] };
          shader.uniforms.uLayerSec1 = { value: values[1] };
          shader.uniforms.uLayerSec2 = { value: values[2] };
          shader.uniforms.uLayerDirection = { value: material.userData.layerSectionDirection === 'bottom' ? 1 : -1 };
          shader.uniforms.uLayerRevealMode = { value: material.userData.layerRevealMode === 'distance' ? 1 : 0 };
          shader.uniforms.uLayerCenterXZ = { value: new THREE.Vector2(center.x, center.z) };
          shader.uniforms.uLayerMaxRadius = { value: maxRadius };
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying float vLayerWorldY;\nvarying vec3 vLayerWorldPos;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvec4 layerWorldPos4 = modelMatrix * vec4(transformed, 1.0);\nvLayerWorldY = layerWorldPos4.y;\nvLayerWorldPos = layerWorldPos4.xyz;');
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', [
              '#include <common>',
              'uniform float uLayerMinY;',
              'uniform float uLayerMaxY;',
              'uniform float uLayerSec0;',
              'uniform float uLayerSec1;',
              'uniform float uLayerSec2;',
              'uniform float uLayerDirection;',
              'uniform float uLayerRevealMode;',
              'uniform vec2 uLayerCenterXZ;',
              'uniform float uLayerMaxRadius;',
              'varying float vLayerWorldY;',
              'varying vec3 vLayerWorldPos;',
            ].join('\n'))
            .replace('#include <clipping_planes_fragment>', [
              '#include <clipping_planes_fragment>',
              'float layerRange = max(0.0001, uLayerMaxY - uLayerMinY);',
              'float layerY = clamp((vLayerWorldY - uLayerMinY) / layerRange, 0.0, 0.999999);',
              'float layerScaled = layerY * 3.0;',
              'float layerLocal = fract(layerScaled);',
              'float layerValue = layerScaled >= 2.0 ? uLayerSec0 : (layerScaled >= 1.0 ? uLayerSec1 : uLayerSec2);',
              'bool layerVisible;',
              'if (uLayerRevealMode > 0.5) {',
              '  float dist = length(vLayerWorldPos.xz - uLayerCenterXZ);',
              '  float normDist = clamp(dist / max(0.0001, uLayerMaxRadius), 0.0, 1.0);',
              '  layerVisible = normDist <= layerValue;',
              '} else {',
              '  layerVisible = uLayerDirection > 0.0 ? layerLocal <= layerValue : layerLocal >= (1.0 - layerValue);',
              '}',
              'if (!layerVisible) discard;',
            ].join('\n'));
          material.userData.layerSectionUniforms = {
            uLayerSec0: shader.uniforms.uLayerSec0,
            uLayerSec1: shader.uniforms.uLayerSec1,
            uLayerSec2: shader.uniforms.uLayerSec2,
            uLayerDirection: shader.uniforms.uLayerDirection,
            uLayerRevealMode: shader.uniforms.uLayerRevealMode,
          };
        };
        material.userData.layerSectionShaderInjected = true;
        material.needsUpdate = true;
      });
    });
  }

  getScanBounds(): { minY: number; maxY: number } {
    const bounds = this.canonicalBounds;
    return bounds ? { minY: bounds.min.y, maxY: bounds.max.y } : { minY: 0, maxY: 2.8 };
  }

  reset(): void {
    this.lastLayerState = undefined;
  }
}

export class SceneManager {
  readonly sculpture: SculptureSystem;
  readonly effects: EffectsSystem;
  private readonly sculptureAdapter: ThreeSculptureAdapter;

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
  private toolRoot?: THREE.Group;
  private toolPhase: GamePhase = 'intro';
  private angleIndex = -1;
  private readonly raycastNdc = new THREE.Vector2();
  private readonly coverageUv = new THREE.Vector2();
  private readonly toolPosition = new THREE.Vector3();
  private readonly toolOffset = new THREE.Vector3();
  private readonly projectionBox = new THREE.Box3();
  private readonly projectionPoint = new THREE.Vector3();
  private readonly projectionBounds = new Map<LionRegion, {
    revision: number;
    left: number;
    top: number;
    width: number;
    height: number;
    viewportLeft: number;
    viewportTop: number;
    viewportWidth: number;
    viewportHeight: number;
  }>();
  private projectionRevision = 0;
  private projectionBuilds = 0;

  constructor(
    private quality: QualityTier = 'medium',
    private readonly onLoadProgress?: (progress: number) => void,
    private readonly dependencies: SceneManagerDependencies = {},
  ) {
    this.sculptureRoot.name = 'sculpture_root';
    this.scene.add(this.sculptureRoot);
    this.sculptureAdapter = new ThreeSculptureAdapter(this.sculptureRoot);
    this.sculpture = new SculptureSystem(this.sculptureAdapter);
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

  get coverageProjectionBuildCount(): number {
    return this.projectionBuilds;
  }

  getLayerDebugState(): SculptureLayerDebugState {
    return this.sculptureAdapter.getLayerDebugState();
  }

  dropSectionBlocks(section: number, previousProgress: number, progress: number): void {
    const names = this.sculptureAdapter.dropNamesForProgress(section, previousProgress, progress);
    names.forEach((name) => this.effects.dropBlock(name));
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
      renderer.localClippingEnabled = true;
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
        this.loadModel(import.meta.env.BASE_URL + 'models/quyang-lion.glb', 0),
        this.loadModel(import.meta.env.BASE_URL + 'models/carving-tools.glb', 1),
      ]);
      this.prepareLion(lion.scene);
      tools.scene.name = 'carving_tools';
      tools.scene.scale.setScalar(0.55);
      this.toolRoot = tools.scene;
      this.toolRoot.visible = false;
      this.toolRoot.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.renderOrder = 1000;
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => {
          material.depthTest = false;
          material.depthWrite = false;
        });
      });
      this.scene.add(this.toolRoot);
      this.effects.setToolVisual(this.toolRoot);
      this.setToolPhase(this.toolPhase);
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
    this.invalidateCoverageProjection();
  }

  cycleAngle(): number {
    const usefulAngles = [-Math.PI / 4, 0, Math.PI / 4, Math.PI / 8];
    this.angleIndex = (this.angleIndex + 1) % usefulAngles.length;
    const yaw = usefulAngles[this.angleIndex];
    this.sculptureRoot.rotation.y = yaw;
    this.invalidateCoverageProjection();
    return yaw;
  }

  setToolPhase(phase: GamePhase): void {
    this.toolPhase = phase;
    if (!this.toolRoot) return;
    const chisel = this.toolRoot.getObjectByName('chisel');
    const hammer = this.toolRoot.getObjectByName('hammer');
    const polishingStone = this.toolRoot.getObjectByName('polishing_stone');
    const toolKind = phaseConfig(phase)?.toolKind;
    const chiselActive = toolKind === 'chisel';
    const polishActive = toolKind === 'stone';
    if (chisel) chisel.visible = chiselActive;
    if (hammer) hammer.visible = chiselActive;
    if (polishingStone) polishingStone.visible = polishActive;
    this.toolRoot.visible = chiselActive || polishActive;
  }

  positionTool(point: { x: number; y: number; z: number }): void {
    if (!this.toolRoot) return;
    this.toolRoot.visible = true;
    this.toolPosition.set(point.x, point.y, point.z);
    this.toolOffset.copy(this.camera.position).sub(this.toolPosition).normalize().multiplyScalar(0.38);
    this.toolRoot.position.copy(this.toolPosition).add(this.toolOffset);
    this.toolRoot.rotation.set(-0.35, 0, -0.55);
    this.effects.setToolVisual(this.toolRoot);
  }

  hideTool(): void {
    if (this.toolRoot) this.toolRoot.visible = false;
  }

  getModelBounds(): { minY: number; maxY: number } {
    return this.sculptureAdapter.getScanBounds();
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
    this.invalidateCoverageProjection();
  }

  raycast(x: number, y: number, activeRegion: LionRegion): THREE.Intersection | undefined {
    if (!this.container) return undefined;
    const region = this.sculptureRoot.getObjectByName(activeRegion);
    if (!region) return undefined;
    const bounds = this.container.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return undefined;
    this.sculptureRoot.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    this.raycaster.setFromCamera(this.raycastNdc.set(
      ((x - bounds.left) / bounds.width) * 2 - 1,
      -((y - bounds.top) / bounds.height) * 2 + 1,
    ), this.camera);
    const hit = this.raycaster.intersectObject(region, true)[0];
    if (!hit) return undefined;
    hit.uv = this.projectedCoverageUv(activeRegion, region, x, y, bounds);
    return hit;
  }

  private projectedCoverageUv(
    activeRegion: LionRegion,
    region: THREE.Object3D,
    x: number,
    y: number,
    viewport: DOMRect,
  ): THREE.Vector2 {
    let cached = this.projectionBounds.get(activeRegion);
    if (!cached
      || cached.revision !== this.projectionRevision
      || cached.viewportLeft !== viewport.left
      || cached.viewportTop !== viewport.top
      || cached.viewportWidth !== viewport.width
      || cached.viewportHeight !== viewport.height) {
      this.sculptureRoot.updateMatrixWorld(true);
      this.camera.updateMatrixWorld(true);
      const box = this.projectionBox.setFromObject(region);
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (let xIndex = 0; xIndex < 2; xIndex += 1) {
        for (let yIndex = 0; yIndex < 2; yIndex += 1) {
          for (let zIndex = 0; zIndex < 2; zIndex += 1) {
            const projected = this.projectionPoint.set(
              xIndex === 0 ? box.min.x : box.max.x,
              yIndex === 0 ? box.min.y : box.max.y,
              zIndex === 0 ? box.min.z : box.max.z,
            ).project(this.camera);
            const screenX = viewport.left + ((projected.x + 1) / 2) * viewport.width;
            const screenY = viewport.top + ((1 - projected.y) / 2) * viewport.height;
            minX = Math.min(minX, screenX);
            minY = Math.min(minY, screenY);
            maxX = Math.max(maxX, screenX);
            maxY = Math.max(maxY, screenY);
          }
        }
      }
      cached = {
        revision: this.projectionRevision,
        left: minX,
        top: minY,
        width: Math.max(1, maxX - minX),
        height: Math.max(1, maxY - minY),
        viewportLeft: viewport.left,
        viewportTop: viewport.top,
        viewportWidth: viewport.width,
        viewportHeight: viewport.height,
      };
      this.projectionBounds.set(activeRegion, cached);
      this.projectionBuilds += 1;
    }
    return projectSilhouetteCoverage(
      THREE.MathUtils.clamp((x - cached.left) / cached.width, 0, 1),
      THREE.MathUtils.clamp((y - cached.top) / cached.height, 0, 1),
      this.coverageUv,
    );
  }

  private invalidateCoverageProjection(): void {
    this.projectionRevision += 1;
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
    const prepared = prepareSculptureLayers(root, 2.8);
    prepared.coarse.visible = false;
    const blank = createBlockBlank(prepared.fine, prepared.bounds);
    prepared.root.add(blank.root);
    prepared.root.add(createHitRegions(prepared.bounds));
    this.sculptureRoot.add(prepared.root);
    this.sculptureAdapter.configureLayers(blank, prepared.bounds);
    this.effects.registerDropTargets(blank.removableBySection.flat().map((block) => block.name));

    this.invalidateCoverageProjection();
    this.sculpture.setPhase('intro', 0);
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
    const licensedScan = this.sculptureRoot.getObjectByName('fine_lion');
    this.scene.traverse((object) => {
      if (object instanceof THREE.DirectionalLight) object.castShadow = profile.shadows;
      if (!(object instanceof THREE.Mesh)) return;
      // Skip licensed scan — its flatShading is controlled by game phase
      const isLicensedScan = licensedScan && (object === licensedScan || licensedScan.children.includes(object));
      if (!isLicensedScan) {
        object.castShadow = profile.shadows;
        object.receiveShadow = profile.shadows;
      }
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => {
        if (!(material instanceof THREE.MeshStandardMaterial)) return;
        if (isLicensedScan) return;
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
    this.invalidateCoverageProjection();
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
