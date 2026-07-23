export class CoverageTracker {
  private readonly cells: Uint8Array;
  private coveredCells = 0;
  private seededFraction = 0;

  constructor(
    private readonly width: number,
    private readonly height: number,
    private readonly completionThreshold = 0.70,
    initialProgress = 0,
  ) {
    if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0) {
      throw new RangeError('Coverage grid dimensions must be positive integers');
    }
    if (completionThreshold < 0 || completionThreshold > 1) {
      throw new RangeError('Completion threshold must be between 0 and 1');
    }
    this.cells = new Uint8Array(width * height);
    this.seed(initialProgress);
  }

  seed(progress: number): void {
    const initial = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;
    const seededCells = Math.floor(initial * this.cells.length);
    this.cells.fill(0);
    this.cells.fill(1, 0, seededCells);
    this.coveredCells = seededCells;
    this.seededFraction = initial - (seededCells / this.cells.length);
  }

  addSample(u: number, v: number, radius: number): number {
    if (![u, v, radius].every(Number.isFinite)) return this.progress();
    const sampleU = Math.min(1, Math.max(0, u));
    const sampleV = Math.min(1, Math.max(0, v));
    const stampRadius = Math.max(0, radius);

    for (let y = 0; y < this.height; y += 1) {
      const cellV = (y + 0.5) / this.height;
      for (let x = 0; x < this.width; x += 1) {
        const cellU = (x + 0.5) / this.width;
        if (Math.hypot(cellU - sampleU, cellV - sampleV) > stampRadius) continue;
        const index = y * this.width + x;
        if (this.cells[index] === 1) continue;
        this.cells[index] = 1;
        this.coveredCells += 1;
      }
    }
    return this.progress();
  }

  progress(): number {
    return Math.min(1, Math.max(0, (this.coveredCells / this.cells.length) + this.seededFraction));
  }

  get complete(): boolean {
    return this.progress() >= this.completionThreshold;
  }
}

export interface ModelBounds {
  minY: number;
  maxY: number;
}

export class SectionCoverageTracker {
  readonly sections: [CoverageTracker, CoverageTracker, CoverageTracker];
  private readonly singleSection: boolean;

  constructor(
    private readonly bounds: ModelBounds,
    initialProgress: [number, number, number] = [0, 0, 0],
    options?: { singleSection?: boolean; threshold?: number },
  ) {
    this.singleSection = options?.singleSection ?? false;
    const threshold = options?.threshold ?? 0.70;
    if (this.singleSection) {
      this.sections = [
        new CoverageTracker(32, 32, threshold, initialProgress[0]),
        new CoverageTracker(1, 1, 0.5, 1),
        new CoverageTracker(1, 1, 0.5, 1),
      ];
    } else {
      this.sections = [
        new CoverageTracker(32, 32, threshold, initialProgress[0]),
        new CoverageTracker(32, 32, threshold, initialProgress[1]),
        new CoverageTracker(32, 32, threshold, initialProgress[2]),
      ];
    }
  }

  addSample(worldY: number, u: number, v: number, radius: number): { section: number; progress: number } {
    const section = this.singleSection ? 0 : this.sectionForY(worldY);
    const localV = this.singleSection ? v : this.localV(worldY, section);
    const progress = this.sections[section].addSample(u, localV, radius);
    return { section, progress };
  }

  progresses(): [number, number, number] {
    return [this.sections[0].progress(), this.sections[1].progress(), this.sections[2].progress()];
  }

  allComplete(): boolean {
    return this.sections[0].complete && this.sections[1].complete && this.sections[2].complete;
  }

  private sectionForY(worldY: number): number {
    const { minY, maxY } = this.bounds;
    const range = maxY - minY;
    if (range <= 0) return 1;
    const normalized = (worldY - minY) / range;
    if (normalized >= 2 / 3) return 0; // top
    if (normalized >= 1 / 3) return 1; // middle
    return 2; // bottom
  }

  private localV(worldY: number, section: number): number {
    const { minY, maxY } = this.bounds;
    const range = maxY - minY;
    if (range <= 0) return 0.5;
    const sectionMin = maxY - (section + 1) * (range / 3);
    const sectionMax = maxY - section * (range / 3);
    return Math.min(1, Math.max(0, (worldY - sectionMin) / (sectionMax - sectionMin)));
  }
}
