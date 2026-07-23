import { describe, expect, it, vi } from 'vitest';

import { SculptureSystem, layerStateForPhase } from '../../src/scene/sculpture-system';

function adapterHarness() {
  return {
    applyLayerState: vi.fn(),
    reset: vi.fn(),
  };
}

describe('SculptureSystem', () => {
  it('ends roughing with only the retained block embryo visible', () => {
    expect(layerStateForPhase('roughing', 1, [1, 1, 1])).toMatchObject({
      blankRetention: [0, 0, 0],
      embryoVisibility: [1, 1, 1],
      coarseReveal: [0, 0, 0],
      fineReveal: [0, 0, 0],
    });
  });

  it('shapes one section without revealing its neighbours', () => {
    expect(layerStateForPhase('shaping', 0.25, [0.75, 0, 0])).toMatchObject({
      embryoVisibility: [0.25, 1, 1],
      coarseReveal: [0.75, 0, 0],
      fineReveal: [0, 0, 0],
    });
  });

  it('details one section from coarse to fine independently', () => {
    expect(layerStateForPhase('detailing', 0.2, [0, 0.6, 0])).toMatchObject({
      embryoVisibility: [0, 0, 0],
      coarseReveal: [1, 0.4, 1],
      fineReveal: [0, 0.6, 0],
    });
  });

  it('keeps only the fine layer for polishing and finishing', () => {
    expect(layerStateForPhase('polishing', 0.4, [0.4, 0, 0])).toMatchObject({
      embryoVisibility: [0, 0, 0], coarseReveal: [0, 0, 0], fineReveal: [1, 1, 1], polish: 0.4,
    });
    expect(layerStateForPhase('finishing', 0.4, [0.4, 0, 0])).toMatchObject({
      embryoVisibility: [0, 0, 0], coarseReveal: [0, 0, 0], fineReveal: [1, 1, 1], polish: 1, finish: 0.4,
    });
  });

  it('shows the full block blank during intro and tutorial', () => {
    for (const phase of ['intro', 'tutorial'] as const) {
      expect(layerStateForPhase(phase, 0, [0, 0, 0])).toMatchObject({
        blankRetention: [1, 1, 1],
        embryoVisibility: [1, 1, 1],
        coarseReveal: [0, 0, 0],
        fineReveal: [0, 0, 0],
      });
    }
  });

  it('applies the complete deterministic layer state through one adapter call', () => {
    const adapter = adapterHarness();
    const sculpture = new SculptureSystem(adapter);

    sculpture.setPhase('shaping', 0.25, [0.75, 0, 0]);

    expect(adapter.applyLayerState).toHaveBeenCalledOnce();
    expect(adapter.applyLayerState).toHaveBeenCalledWith(layerStateForPhase('shaping', 0.25, [0.75, 0, 0]));
  });

  it('reset restores adapter state and sculpture progress', () => {
    const adapter = adapterHarness();
    const sculpture = new SculptureSystem(adapter);
    sculpture.setPhase('polishing', 0.7);

    sculpture.reset();

    expect(adapter.reset).toHaveBeenCalledOnce();
    expect(sculpture.polish).toBe(0);
  });

  it('keeps finishing material progress driven through the layer state', () => {
    const adapter = adapterHarness();
    const sculpture = new SculptureSystem(adapter);

    sculpture.setPhase('finishing', 0.45);

    expect(sculpture.polish).toBe(1);
    expect(adapter.applyLayerState).toHaveBeenLastCalledWith(expect.objectContaining({
      fineReveal: [1, 1, 1], polish: 1, finish: 0.45,
    }));
  });
});
