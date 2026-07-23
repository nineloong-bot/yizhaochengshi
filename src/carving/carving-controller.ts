import type { GestureEvent } from '../input/gesture-interpreter';
import type { CameraGesture } from '../scene/scene-manager';
import type { LionRegion } from '../scene/sculpture-system';
import { SectionCoverageTracker, type ModelBounds } from './coverage';

interface CarvingScene {
  raycast(x: number, y: number, activeRegion: LionRegion): CarvingHit | undefined;
  applyCameraGesture(gesture: CameraGesture): void;
}

export interface CarvingHit {
  uv?: { x: number; y: number };
  point?: { x: number; y: number; z: number };
}

interface CarvingCallbacks {
  onSectionProgress?: (section: number, progress: number) => void;
  onAllSectionsComplete?: () => void;
}

export class CarvingController {
  private activePointer?: number;
  private completionEmitted = false;
  private readonly coverage: SectionCoverageTracker;

  constructor(
    private readonly scene: CarvingScene,
    private readonly activeRegions: LionRegion[],
    private readonly callbacks: CarvingCallbacks = {},
    coverage?: SectionCoverageTracker,
    private readonly brushRadius = 0.22,
    initialSectionProgress: [number, number, number] = [0, 0, 0],
    singleSection = false,
    threshold?: number,
    bounds: ModelBounds = { minY: 0, maxY: 2.8 },
  ) {
    const completionThreshold = threshold ?? 0.70;
    const rawInitialProgress = initialSectionProgress.map(
      (progress) => progress * completionThreshold,
    ) as [number, number, number];
    this.coverage = coverage ?? new SectionCoverageTracker(
      bounds,
      rawInitialProgress,
      { singleSection, threshold: completionThreshold },
    );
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
    let hit: CarvingHit | undefined;
    if (precomputedHit !== undefined) {
      hit = precomputedHit ?? undefined;
    } else {
      // Raycast all active regions, pick the closest hit
      let closestDist = Infinity;
      for (const region of this.activeRegions) {
        const h = this.scene.raycast(x, y, region);
        if (h?.point) {
          const dist = h.point.x ** 2 + h.point.y ** 2 + h.point.z ** 2;
          if (dist < closestDist) {
            closestDist = dist;
            hit = h;
          }
        }
      }
    }
    if (!hit?.uv || !hit.point) return;
    const { section, progress } = this.coverage.addSample(hit.point.y, hit.uv.x, hit.uv.y, this.brushRadius);
    this.callbacks.onSectionProgress?.(section, progress);
    if (this.coverage.allComplete() && !this.completionEmitted) {
      this.completionEmitted = true;
      this.callbacks.onAllSectionsComplete?.();
    }
  }
}
