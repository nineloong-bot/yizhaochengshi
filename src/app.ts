import { CarvingController } from './carving/carving-controller';
import { createInitialSnapshot, transition, type GamePhase, type GameSnapshot } from './core/game-state';
import type { GestureEvent } from './input/gesture-interpreter';
import type { LionRegion } from './scene/sculpture-system';

type EffectPoint = { x: number; y: number; z: number };

interface AppScene {
  setPaused(paused: boolean): void;
  setQuality?(tier: 'low' | 'medium' | 'high'): void;
  focusRegion?(region: LionRegion): void;
  cycleAngle?(): number;
  setToolPhase?(phase: GamePhase): void;
  positionTool?(point: EffectPoint): void;
  applyCameraGesture(gesture: { deltaX?: number; deltaY?: number; scale?: number; panX?: number; panY?: number }): void;
  raycast(x: number, y: number, region: LionRegion): {
    uv?: { x: number; y: number };
    point?: EffectPoint;
  } | undefined;
  sculpture: {
    setPhase(phase: GamePhase, progress?: number): void;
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

interface AppPersistence {
  save(snapshot: GameSnapshot): void;
  load(): GameSnapshot | null;
  clear(): void;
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
  persistence: AppPersistence;
  now?: () => number;
}

const PHASE_REGIONS: Partial<Record<GamePhase, LionRegion>> = {
  tutorial: 'lion_head',
  roughing: 'lion_chest',
  shaping: 'lion_paws',
  detailing: 'lion_mane',
  polishing: 'lion_face',
  finishing: 'lion_head',
};

const CARVING_PHASES = new Set<GamePhase>(Object.keys(PHASE_REGIONS) as GamePhase[]);

export class App {
  private snapshot: GameSnapshot;
  private controller?: CarvingController;
  private startedAt?: number;
  private destroyed = false;
  private qualityTier: 'low' | 'medium' | 'high';

  constructor(private readonly dependencies: AppDependencies) {
    this.qualityTier = dependencies.quality.tier;
    this.snapshot = dependencies.persistence.load() ?? createInitialSnapshot();
    if (this.snapshot.phase !== 'intro') this.startedAt = this.now();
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

  setProgress(value: number): void {
    if (!CARVING_PHASES.has(this.snapshot.phase) || this.snapshot.paused) return;
    const previous = this.snapshot.phaseProgress;
    const transitioned = transition(this.snapshot, { type: 'SET_PROGRESS', value });
    const earned = (Math.max(0, transitioned.phaseProgress - previous) * 100) / 6;
    this.snapshot = { ...transitioned, score: Math.min(100, this.snapshot.score + earned) };
    if (this.snapshot.phase === 'roughing') {
      const previousBlocks = Math.floor(previous * 12);
      const currentBlocks = Math.floor(transitioned.phaseProgress * 12);
      for (let index = previousBlocks; index < currentBlocks; index += 1) {
        this.dependencies.scene.effects?.dropBlock?.(`rough_${String(index + 1).padStart(2, '0')}`);
      }
    }
    this.synchronize(false);
  }

  completeCurrentPhase(): void {
    if (this.snapshot.paused || this.snapshot.phase === 'intro' || this.snapshot.phase === 'result') return;
    const before = this.snapshot.phase;
    this.snapshot = transition(this.snapshot, { type: 'COMPLETE_PHASE' });
    if (this.snapshot.phase === before) return;
    this.dependencies.persistence.save(this.snapshot);
    this.synchronize();
    if (this.snapshot.phase === 'result') this.dependencies.ui.showCultureCards?.();
  }

  handleGesture(event: GestureEvent): void {
    if (this.snapshot.paused || this.snapshot.phase === 'intro' || this.snapshot.phase === 'result') return;
    this.dependencies.ui.notifyInteraction?.();
    if (event.type === 'double-tap') {
      const region = PHASE_REGIONS[this.snapshot.phase];
      if (region) this.dependencies.scene.focusRegion?.(region);
      return;
    }
    let carvingHit: ReturnType<AppScene['raycast']> | null | undefined;
    if (event.type === 'carve-start' || event.type === 'carve-move') {
      const region = PHASE_REGIONS[this.snapshot.phase];
      carvingHit = region ? this.dependencies.scene.raycast(event.x, event.y, region) ?? null : null;
      const point = carvingHit?.point;
      if (point) {
        this.dependencies.scene.positionTool?.(point);
        this.dependencies.scene.effects?.impact(point);
        this.dependencies.scene.effects?.dust(point);
        if (this.snapshot.phase === 'polishing') this.dependencies.audio?.scrape?.();
        else this.dependencies.audio?.hit?.();
      }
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
    this.snapshot = transition(this.snapshot, { type: 'RESET' });
    this.startedAt = undefined;
    this.dependencies.persistence.clear();
    this.dependencies.scene.sculpture.reset();
    this.dependencies.scene.effects?.reset();
    this.dependencies.scene.setPaused(false);
    this.dependencies.audio?.setPaused?.(false);
    this.synchronize();
  }

  samplePerformance(framesPerSecond: number): void {
    if (this.destroyed || this.snapshot.paused) return;
    const carvingActive = CARVING_PHASES.has(this.snapshot.phase);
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
    if (!this.destroyed) this.synchronize();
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
    this.dependencies.scene.sculpture.setPhase(this.snapshot.phase, this.snapshot.phaseProgress);
    this.dependencies.scene.setToolPhase?.(this.snapshot.phase);
    if (rebuildController) {
      const region = PHASE_REGIONS[this.snapshot.phase];
      this.controller = region
        ? new CarvingController(this.dependencies.scene, region, {
          onProgress: (progress) => this.setProgress(progress),
          onComplete: () => this.completeCurrentPhase(),
        }, undefined, undefined, this.snapshot.phaseProgress)
        : undefined;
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
