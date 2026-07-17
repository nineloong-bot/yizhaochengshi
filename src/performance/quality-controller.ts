import type { QualityTier } from '../scene/scene-manager';

export interface QualityProfile {
  pixelRatioCap: number;
  shadows: boolean;
  particleCap: number;
  materialDetail: 'full' | 'reduced' | 'basic';
}

export const QUALITY_PROFILES: Readonly<Record<QualityTier, QualityProfile>> = {
  high: { pixelRatioCap: 2, shadows: true, particleCap: 140, materialDetail: 'full' },
  medium: { pixelRatioCap: 1.5, shadows: true, particleCap: 80, materialDetail: 'reduced' },
  low: { pixelRatioCap: 1, shadows: false, particleCap: 35, materialDetail: 'basic' },
};

export interface DeviceQualityHints {
  deviceMemory?: number;
  pixelRatio?: number;
}

function browserHints(): DeviceQualityHints {
  const memory = typeof navigator === 'undefined'
    ? undefined
    : (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return {
    deviceMemory: memory,
    pixelRatio: typeof devicePixelRatio === 'number' ? devicePixelRatio : 1,
  };
}

export function chooseInitialQuality(hints: DeviceQualityHints = browserHints()): QualityTier {
  const { deviceMemory, pixelRatio = 1 } = hints;
  if (deviceMemory !== undefined && deviceMemory <= 2) return 'low';
  if ((deviceMemory !== undefined && deviceMemory <= 4) || pixelRatio > 2) return 'medium';
  return 'high';
}

export type QualityChangeHandler = (tier: QualityTier, profile: QualityProfile) => void;

const NEXT_TIER: Readonly<Record<QualityTier, QualityTier>> = {
  high: 'medium',
  medium: 'low',
  low: 'low',
};

export class QualityController {
  private lowFrameStreak = 0;

  constructor(
    public tier: QualityTier = chooseInitialQuality(),
    private readonly lowFpsThreshold = 45,
    private readonly onChange?: QualityChangeHandler,
  ) {}

  sample(framesPerSecond: number, _carvingActive = false): QualityTier {
    if (!Number.isFinite(framesPerSecond) || framesPerSecond >= this.lowFpsThreshold || this.tier === 'low') {
      this.lowFrameStreak = 0;
      return this.tier;
    }

    this.lowFrameStreak += 1;
    if (this.lowFrameStreak < 120) return this.tier;

    this.lowFrameStreak = 0;
    this.tier = NEXT_TIER[this.tier];
    this.onChange?.(this.tier, QUALITY_PROFILES[this.tier]);
    return this.tier;
  }
}
