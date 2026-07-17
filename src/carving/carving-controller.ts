import type { GestureEvent } from '../input/gesture-interpreter';
import type { CameraGesture } from '../scene/scene-manager';
import type { LionRegion } from '../scene/sculpture-system';
import { CoverageTracker } from './coverage';

interface CarvingScene {
  raycast(x: number, y: number, activeRegion: LionRegion): CarvingHit | undefined;
  applyCameraGesture(gesture: CameraGesture): void;
}

export interface CarvingHit {
  uv?: { x: number; y: number };
  point?: { x: number; y: number; z: number };
}

interface CarvingCallbacks {
  onProgress?: (progress: number) => void;
  onComplete?: () => void;
}

export class CarvingController {
  private activePointer?: number;
  private completionEmitted = false;

  constructor(
    private readonly scene: CarvingScene,
    private readonly activeRegion: LionRegion,
    private readonly callbacks: CarvingCallbacks = {},
    private readonly coverage = new CoverageTracker(32, 32, 0.85),
    private readonly brushRadius = 0.22,
    initialProgress = 0,
  ) {
    if (initialProgress > 0) this.coverage.seed(initialProgress);
  }

  handle(event: GestureEvent, precomputedHit?: CarvingHit | null): void {
    switch (event.type) {
      case 'carve-start':
        this.activePointer = event.id;
        this.sample(event.x, event.y, precomputedHit);
        break;
      case 'carve-move':
        if (event.id === this.activePointer) this.sample(event.x, event.y, precomputedHit);
        break;
      case 'carve-end':
        if (event.id === this.activePointer) this.activePointer = undefined;
        break;
      case 'camera-start':
        this.activePointer = undefined;
        break;
      case 'rotate':
        this.scene.applyCameraGesture({ deltaX: event.deltaX, deltaY: event.deltaY });
        break;
      case 'pinch':
        this.scene.applyCameraGesture({ scale: event.scale });
        break;
      case 'pan':
        this.scene.applyCameraGesture({ panX: event.deltaX, panY: event.deltaY });
        break;
      default:
        break;
    }
  }

  private sample(x: number, y: number, precomputedHit?: CarvingHit | null): void {
    const hit = precomputedHit === undefined
      ? this.scene.raycast(x, y, this.activeRegion)
      : precomputedHit ?? undefined;
    if (!hit?.uv) return;
    const progress = this.coverage.addSample(hit.uv.x, hit.uv.y, this.brushRadius);
    this.callbacks.onProgress?.(progress);
    if (this.coverage.complete && !this.completionEmitted) {
      this.completionEmitted = true;
      this.callbacks.onComplete?.();
    }
  }
}
