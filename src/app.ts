import { CarvingController } from './carving/carving-controller';
import { phaseConfig } from './core/phase-config';
import { createInitialSnapshot, transition, type GamePhase, type GameSnapshot } from './core/game-state';
import type { GestureEvent } from './input/gesture-interpreter';
import type { LionRegion } from './scene/sculpture-system';

type EffectPoint = { x: number; y: number; z: number };

interface AppScene {
  setPaused(paused: boolean): void;
  setQuality?(tier: 'low' | 'medium' | 'high'): void;
  focusRegion?(region: LionRegion): void;
  cycleAngle?(): number;
  dropSectionBlocks?(section: number, previousProgress: number, progress: number): void;
  setToolPhase?(phase: GamePhase): void;
  positionTool?(point: EffectPoint): void;
  hideTool?(): void;
  getModelBounds?(): { minY: number; maxY: number };
  applyCameraGesture(gesture: { deltaX?: number; deltaY?: number; scale?: number; panX?: number; panY?: number }): void;
  raycast(x: number, y: number, region: LionRegion): {
    uv?: { x: number; y: number };
    point?: EffectPoint;
  } | undefined;
  sculpture: {
    setPhase(phase: GamePhase, progress?: number, sectionProgress?: [number, number, number]): void;
    reset(): void;
  };
  effects?: {
    impact(point: EffectPoint): void;
    dust(point: EffectPoint): void;
    dropBlock?(name: string): boolean;
    reset(): void;
  };
  destroy?(): void;
}

interface AppUI {
  render(snapshot: GameSnapshot & { elapsedSeconds?: number }): void;
  renderIntermission?(completedPhase: GamePhase): void;
  renderViewWork?(): void;
  showCultureCards?(): void;
  setIdleHint?(visible: boolean): void;
  notifyInteraction?(): void;
  destroy?(): void;
}

interface AppAudio {
  unlock?(): Promise<void> | void;
  hit?(): void;
  scrape?(): void;
  setPaused?(paused: boolean): void;
  setMuted?(muted: boolean): void;
  setVibrationEnabled?(enabled: boolean): void;
}

interface AppQuality {
  readonly tier: 'low' | 'medium' | 'high';
  sample(framesPerSecond: number, carvingActive?: boolean): 'low' | 'medium' | 'high';
}

export interface AppDependencies {
  scene: AppScene;
  ui: AppUI;
  audio?: AppAudio;
  quality: AppQuality;
  now?: () => number;
  onInteractionModeChange?: (mode: 'carve' | 'rotate') => void;
}

export class App {
  private snapshot: GameSnapshot;
  private controller?: CarvingController;
  private startedAt?: number;
  private destroyed = false;
  private viewingWork = false;
  private qualityTier: 'low' | 'medium' | 'high';

  constructor(private readonly dependencies: AppDependencies) {
    this.qualityTier = dependencies.quality.tier;
    this.snapshot = createInitialSnapshot();
    this.synchronize();
  }

  get state(): Readonly<GameSnapshot> {
    return this.snapshot;
  }

  start(): void {
    if (this.destroyed) return;
    if (this.snapshot.phase === 'result') this.reset();
    if (this.snapshot.phase === 'intro') {
      this.startedAt = this.now();
      this.snapshot = transition(this.snapshot, { type: 'START' });
    }
    void this.dependencies.audio?.unlock?.();
    this.synchronize();
  }

  setSectionProgress(section: number, value: number): void {
    const config = phaseConfig(this.snapshot.phase);
    if (!config || this.snapshot.paused) return;
    const previousSp = this.snapshot.sectionProgress[section];
    // Normalize raw coverage (0-threshold) → display progress (0-1)
    const normalized = Math.min(1, value / config.threshold);
    // Score: each section contributes up to 100/3 points
    const delta = Math.max(0, normalized - previousSp);
    this.snapshot = transition(this.snapshot, { type: 'SET_SECTION_PROGRESS', section, value: normalized });
    if (config.sectionMode === 'single') this.snapshot = { ...this.snapshot, phaseProgress: normalized };
    this.snapshot = { ...this.snapshot, score: Math.min(100, this.snapshot.score + (delta * 100) / 3) };
    // Drop rough blocks for this section
    if (this.snapshot.phase === 'roughing') {
      this.dependencies.scene.dropSectionBlocks?.(section, previousSp, this.snapshot.sectionProgress[section]);
    }
    this.synchronize(false);
  }

  completeCurrentPhase(): void {
    if (this.snapshot.paused || this.snapshot.phase === 'intro' || this.snapshot.phase === 'result') return;
    this.snapshot = transition(this.snapshot, { type: 'COMPLETE_PHASE' });
    // Update scene to show completed state (progress=1) before intermission
    this.dependencies.scene.sculpture.setPhase(this.snapshot.phase, 1, [1, 1, 1]);
    this.dependencies.scene.setToolPhase?.(this.snapshot.phase);
    this.dependencies.scene.hideTool?.();
    // Brief delay before showing intermission screen
    setTimeout(() => this.showIntermission(), 600);
  }

  advanceIntermission(): void {
    if (!this.snapshot.intermission) return;
    this.snapshot = transition(this.snapshot, { type: 'ADVANCE_INTERMISSION' });
    this.synchronize();
    if (this.snapshot.phase === 'result') this.dependencies.ui.showCultureCards?.();
  }

  private showIntermission(): void {
    if (this.snapshot.intermission && !this.destroyed) {
      this.dependencies.ui.renderIntermission?.(this.snapshot.intermission);
    }
  }

  handleGesture(event: GestureEvent): void {
    if (this.snapshot.paused || this.snapshot.intermission || this.snapshot.phase === 'intro') return;
    if (this.viewingWork) {
      if (event.type === 'rotate') {
        this.dependencies.scene.applyCameraGesture({ deltaX: event.deltaX, deltaY: event.deltaY });
      } else if (event.type === 'pinch') {
        this.dependencies.scene.applyCameraGesture({ scale: event.scale });
      } else if (event.type === 'pan') {
        this.dependencies.scene.applyCameraGesture({ panX: event.deltaX, panY: event.deltaY });
      }
      return;
    }
    if (this.snapshot.phase === 'result') return;
    this.dependencies.ui.notifyInteraction?.();
    const config = phaseConfig(this.snapshot.phase);
    const regions = config?.regions;
    if (event.type === 'double-tap') {
      if (regions?.[0]) this.dependencies.scene.focusRegion?.(regions[0]);
      return;
    }
    let carvingHit: ReturnType<AppScene['raycast']> | null | undefined;
    if (event.type === 'carve-start' || event.type === 'carve-move') {
      // Raycast all active regions, pick the closest hit
      carvingHit = null;
      if (regions) {
        let closestDist = Infinity;
        for (const region of regions) {
          const hit = this.dependencies.scene.raycast(event.x, event.y, region);
          if (hit?.point) {
            const dist = hit.point.x ** 2 + hit.point.y ** 2 + hit.point.z ** 2;
            if (dist < closestDist) {
              closestDist = dist;
              carvingHit = hit;
            }
          }
        }
      }
      const point = carvingHit?.point;
      if (point) {
        this.dependencies.scene.positionTool?.(point);
        this.dependencies.scene.effects?.impact(point);
        this.dependencies.scene.effects?.dust(point);
        if (config?.audio === 'scrape') this.dependencies.audio?.scrape?.();
        else this.dependencies.audio?.hit?.();
      }
    }
    if (event.type === 'carve-end' || event.type === 'camera-start') {
      this.dependencies.scene.hideTool?.();
    }
    this.controller?.handle(event, carvingHit);
  }

  pause(): void {
    if (this.destroyed || this.snapshot.paused) return;
    this.snapshot = transition(this.snapshot, { type: 'PAUSE' });
    this.dependencies.scene.setPaused(true);
    this.dependencies.audio?.setPaused?.(true);
    this.dependencies.ui.render(this.viewState());
  }

  resume(): void {
    if (this.destroyed || !this.snapshot.paused) return;
    this.snapshot = transition(this.snapshot, { type: 'RESUME' });
    this.dependencies.scene.setPaused(false);
    this.dependencies.audio?.setPaused?.(false);
    this.dependencies.ui.render(this.viewState());
  }

  reset(): void {
    if (this.destroyed) return;
    this.viewingWork = false;
    this.snapshot = transition(this.snapshot, { type: 'RESET' });
    this.startedAt = undefined;
    this.dependencies.scene.sculpture.reset();
    this.dependencies.scene.effects?.reset();
    this.dependencies.scene.setPaused(false);
    this.dependencies.audio?.setPaused?.(false);
    this.synchronize();
  }

  samplePerformance(framesPerSecond: number): void {
    if (this.destroyed || this.snapshot.paused) return;
    const carvingActive = Boolean(phaseConfig(this.snapshot.phase));
    const tier = this.dependencies.quality.sample(framesPerSecond, carvingActive);
    if (tier === this.qualityTier) return;
    this.qualityTier = tier;
    this.dependencies.scene.setQuality?.(tier);
  }

  setMuted(muted: boolean): void {
    this.dependencies.audio?.setMuted?.(muted);
  }

  setVibrationEnabled(enabled: boolean): void {
    this.dependencies.audio?.setVibrationEnabled?.(enabled);
  }

  changeAngle(): void {
    this.dependencies.scene.cycleAngle?.();
  }

  refresh(): void {
    if (this.destroyed) return;
    if (this.snapshot.intermission) {
      this.dependencies.scene.sculpture.setPhase(this.snapshot.phase, 1, [1, 1, 1]);
      this.dependencies.scene.setToolPhase?.(this.snapshot.phase);
      this.showIntermission();
    } else {
      this.synchronize();
    }
  }

  viewWork(): void {
    if (this.destroyed || this.snapshot.phase !== 'result') return;
    this.viewingWork = true;
    this.dependencies.scene.hideTool?.();
    this.dependencies.ui.renderViewWork?.();
    this.dependencies.onInteractionModeChange?.('rotate');
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.dependencies.scene.setPaused(true);
    this.dependencies.audio?.setPaused?.(true);
    this.dependencies.ui.destroy?.();
    this.dependencies.scene.destroy?.();
    this.controller = undefined;
  }

  private synchronize(rebuildController = true): void {
    this.dependencies.scene.sculpture.setPhase(this.snapshot.phase, this.snapshot.phaseProgress, this.snapshot.sectionProgress);
    this.dependencies.scene.setToolPhase?.(this.snapshot.phase);
    if (rebuildController) {
      const config = phaseConfig(this.snapshot.phase);
      if (config) {
        this.controller = new CarvingController(this.dependencies.scene, config.regions, {
          onSectionProgress: (section, progress) => this.setSectionProgress(section, progress),
          onAllSectionsComplete: () => this.completeCurrentPhase(),
        }, undefined, undefined, this.snapshot.sectionProgress, config.sectionMode === 'single', config.threshold,
        this.dependencies.scene.getModelBounds?.() ?? { minY: 0, maxY: 2.8 });
      } else {
        this.controller = undefined;
      }
    }
    this.dependencies.ui.render(this.viewState());
  }

  private viewState(): GameSnapshot & { elapsedSeconds?: number } {
    if (this.startedAt === undefined) return this.snapshot;
    return { ...this.snapshot, elapsedSeconds: Math.max(0, Math.round((this.now() - this.startedAt) / 1000)) };
  }

  private now(): number {
    return this.dependencies.now?.() ?? Date.now();
  }
}
