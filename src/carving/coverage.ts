export class CoverageTracker {
  private readonly cells: Uint8Array;
  private coveredCells = 0;
  private seededFraction = 0;

  constructor(
    private readonly width: number,
    private readonly height: number,
    private readonly completionThreshold = 0.85,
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
