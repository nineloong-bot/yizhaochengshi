import { describe, expect, it, vi } from 'vitest';

import {
  QUALITY_PROFILES,
  QualityController,
  chooseInitialQuality,
} from '../../src/performance/quality-controller';

describe('QualityController', () => {
  it('downgrades only after 120 consecutive low-FPS frames', () => {
    const quality = new QualityController('high', 45);
    for (let index = 0; index < 119; index += 1) quality.sample(30);

    expect(quality.tier).toBe('high');
    expect(quality.sample(30)).toBe('medium');
  });

  it('resets the low-FPS streak when a healthy frame arrives', () => {
    const quality = new QualityController('high', 45);
    for (let index = 0; index < 119; index += 1) quality.sample(30);
    quality.sample(50);
    for (let index = 0; index < 119; index += 1) quality.sample(30);

    expect(quality.tier).toBe('high');
  });

  it('publishes the exact renderer and effects profile on a tier change', () => {
    const onChange = vi.fn();
    const quality = new QualityController('medium', 45, onChange);
    for (let index = 0; index < 120; index += 1) quality.sample(20, true);

    expect(quality.tier).toBe('low');
    expect(onChange).toHaveBeenCalledWith('low', QUALITY_PROFILES.low);
    expect(QUALITY_PROFILES).toMatchObject({
      high: { pixelRatioCap: 2, shadows: true, particleCap: 140 },
      medium: { pixelRatioCap: 1.5, shadows: true, particleCap: 80 },
      low: { pixelRatioCap: 1, shadows: false, particleCap: 35 },
    });
  });

  it('uses conservative device-memory and pixel-ratio hints', () => {
    expect(chooseInitialQuality({ deviceMemory: 2, pixelRatio: 1 })).toBe('low');
    expect(chooseInitialQuality({ deviceMemory: 4, pixelRatio: 3 })).toBe('medium');
    expect(chooseInitialQuality({ deviceMemory: 8, pixelRatio: 2 })).toBe('high');
  });
});
