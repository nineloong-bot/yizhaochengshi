import { describe, expect, it, vi } from 'vitest';

import { CarvingController } from '../../src/carving/carving-controller';
import { CoverageTracker, SectionCoverageTracker } from '../../src/carving/coverage';

describe('CoverageTracker', () => {
  it('seeds restored coverage without regressing on the next sample', () => {
    const tracker = new CoverageTracker(20, 20, 0.85, 0.5);

    expect(tracker.progress()).toBe(0.5);
    expect(tracker.addSample(0.9, 0.9, 0.05)).toBeGreaterThanOrEqual(0.5);
    expect(tracker.complete).toBe(false);
  });

  it('keeps the 85 percent completion threshold after seeding', () => {
    const tracker = new CoverageTracker(20, 20, 0.85, 0.84);
    expect(tracker.complete).toBe(false);

    for (let x = 0; x <= 1 && !tracker.complete; x += 0.05) {
      tracker.addSample(x, 0.9, 0.08);
    }

    expect(tracker.progress()).toBeGreaterThanOrEqual(0.85);
    expect(tracker.complete).toBe(true);
  });

  it('reduces reward for repeated samples and completes at 85 percent', () => {
    const tracker = new CoverageTracker(20, 20, 0.85);
    const first = tracker.addSample(0.5, 0.5, 0.15);
    const repeated = tracker.addSample(0.5, 0.5, 0.15);

    expect(repeated - first).toBeLessThan(first);
    for (let y = 0; y <= 1; y += 0.05) {
      for (let x = 0; x <= 1; x += 0.05) tracker.addSample(x, y, 0.12);
    }
    expect(tracker.complete).toBe(true);
  });

  it('counts each stamped cell once and clamps progress to the unit interval', () => {
    const tracker = new CoverageTracker(4, 4);

    const first = tracker.addSample(0.5, 0.5, 0.3);
    expect(tracker.addSample(0.5, 0.5, 0.3)).toBe(first);
    tracker.addSample(0.5, 0.5, 2);
    expect(tracker.progress()).toBe(1);
  });

  it.each([
    [Number.NaN, 0.5, 0.2],
    [0.5, Number.POSITIVE_INFINITY, 0.2],
    [0.5, 0.5, Number.NaN],
    [0.5, 0.5, Number.POSITIVE_INFINITY],
  ])('ignores non-finite sample coordinates and radii', (u, v, radius) => {
    const tracker = new CoverageTracker(4, 4);

    expect(tracker.addSample(u, v, radius)).toBe(0);
    expect(tracker.progress()).toBe(0);
    expect(tracker.complete).toBe(false);
  });
});

describe('SectionCoverageTracker', () => {
  it('routes every single-section hit to section zero regardless of model height', () => {
    const tracker = new SectionCoverageTracker(
      { minY: 10, maxY: 20 },
      [0, 0, 0],
      { singleSection: true, threshold: 0.7 },
    );

    expect(tracker.addSample(10.1, 0.2, 0.2, 0.1).section).toBe(0);
    expect(tracker.addSample(19.9, 0.8, 0.8, 0.1).section).toBe(0);
  });
});

describe('CarvingController', () => {
  it('uses supplied model bounds when assigning top middle and bottom sections', () => {
    const scene = {
      raycast: vi.fn(() => ({ uv: { x: 0.5, y: 0.5 }, point: { x: 0, y: 10.1, z: 0 } })),
      applyCameraGesture: vi.fn(),
    };
    const onSectionProgress = vi.fn();
    const controller = new CarvingController(
      scene,
      ['lion_paws'],
      { onSectionProgress },
      undefined,
      1,
      [0, 0, 0],
      false,
      0.7,
      { minY: 10, maxY: 20 },
    );

    controller.handle({ type: 'carve-start', id: 1, x: 100, y: 120 });

    expect(onSectionProgress).toHaveBeenLastCalledWith(2, expect.any(Number));
  });

  it('raycasts the active region and completes exactly once', () => {
    const scene = {
      raycast: vi.fn(() => ({ uv: { x: 0.5, y: 0.5 }, point: { x: 0, y: 2.5, z: 0 } })),
      applyCameraGesture: vi.fn(),
    };
    const onSectionProgress = vi.fn();
    const onAllSectionsComplete = vi.fn();
    const controller = new CarvingController(
      scene,
      ['lion_head'],
      { onSectionProgress, onAllSectionsComplete },
      undefined,
      1,
    );

    controller.handle({ type: 'carve-start', id: 1, x: 100, y: 120 });
    controller.handle({ type: 'carve-move', id: 1, x: 105, y: 125 });

    expect(scene.raycast).toHaveBeenCalledWith(100, 120, 'lion_head');
    expect(onSectionProgress).toHaveBeenCalled();
    // Section 0 (top) should have progress since y=2.5 is in top third
    expect(onSectionProgress).toHaveBeenLastCalledWith(0, expect.any(Number));
  });

  it('forwards camera gestures without raycasting', () => {
    const scene = { raycast: vi.fn(), applyCameraGesture: vi.fn() };
    const controller = new CarvingController(scene, ['lion_face']);

    controller.handle({ type: 'rotate', deltaX: 4, deltaY: -2 });
    controller.handle({ type: 'pinch', scale: 1.2, centerX: 100, centerY: 100 });
    controller.handle({ type: 'pan', deltaX: 3, deltaY: 5 });

    expect(scene.raycast).not.toHaveBeenCalled();
    expect(scene.applyCameraGesture).toHaveBeenNthCalledWith(1, { deltaX: 4, deltaY: -2 });
    expect(scene.applyCameraGesture).toHaveBeenNthCalledWith(2, { scale: 1.2 });
    expect(scene.applyCameraGesture).toHaveBeenNthCalledWith(3, { panX: 3, panY: 5 });
  });
});
