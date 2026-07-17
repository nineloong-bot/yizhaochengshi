import { describe, expect, it, vi } from 'vitest';

import { CarvingController } from '../../src/carving/carving-controller';
import { CoverageTracker } from '../../src/carving/coverage';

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

describe('CarvingController', () => {
  it('raycasts the active region and completes exactly once', () => {
    const scene = {
      raycast: vi.fn(() => ({ uv: { x: 0.5, y: 0.5 } })),
      applyCameraGesture: vi.fn(),
    };
    const onProgress = vi.fn();
    const onComplete = vi.fn();
    const controller = new CarvingController(
      scene,
      'lion_head',
      { onProgress, onComplete },
      new CoverageTracker(2, 2, 0.85),
      1,
    );

    controller.handle({ type: 'carve-start', id: 1, x: 100, y: 120 });
    controller.handle({ type: 'carve-move', id: 1, x: 105, y: 125 });

    expect(scene.raycast).toHaveBeenCalledWith(100, 120, 'lion_head');
    expect(onProgress).toHaveBeenLastCalledWith(1);
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it('forwards camera gestures without raycasting', () => {
    const scene = { raycast: vi.fn(), applyCameraGesture: vi.fn() };
    const controller = new CarvingController(scene, 'lion_face');

    controller.handle({ type: 'rotate', deltaX: 4, deltaY: -2 });
    controller.handle({ type: 'pinch', scale: 1.2, centerX: 100, centerY: 100 });
    controller.handle({ type: 'pan', deltaX: 3, deltaY: 5 });

    expect(scene.raycast).not.toHaveBeenCalled();
    expect(scene.applyCameraGesture).toHaveBeenNthCalledWith(1, { deltaX: 4, deltaY: -2 });
    expect(scene.applyCameraGesture).toHaveBeenNthCalledWith(2, { scale: 1.2 });
    expect(scene.applyCameraGesture).toHaveBeenNthCalledWith(3, { panX: 3, panY: 5 });
  });
});
