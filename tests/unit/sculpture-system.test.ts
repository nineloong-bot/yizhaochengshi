import { describe, expect, it, vi } from 'vitest';

import { SculptureSystem } from '../../src/scene/sculpture-system';

describe('SculptureSystem', () => {
  it('reveals a region and clamps polish', () => {
    const adapter = { setVisible: vi.fn(), setMaterialMix: vi.fn(), reset: vi.fn() };
    const sculpture = new SculptureSystem(adapter);

    sculpture.revealRegion('lion_head', 0.6);
    sculpture.setPolish(2);

    expect(adapter.setMaterialMix).toHaveBeenCalledWith('lion_head', 0.6);
    expect(sculpture.polish).toBe(1);
  });

  it('reveals rough groups progressively during roughing', () => {
    const adapter = { setVisible: vi.fn(), setMaterialMix: vi.fn(), reset: vi.fn() };
    const sculpture = new SculptureSystem(adapter);

    sculpture.setPhase('roughing', 0.25);

    expect(adapter.setVisible).toHaveBeenCalledWith('rough_01', false);
    expect(adapter.setVisible).toHaveBeenCalledWith('rough_03', false);
    expect(adapter.setVisible).toHaveBeenCalledWith('rough_04', true);
  });

  it('reset restores adapter state and sculpture progress', () => {
    const adapter = { setVisible: vi.fn(), setMaterialMix: vi.fn(), reset: vi.fn() };
    const sculpture = new SculptureSystem(adapter);
    sculpture.revealRegion('lion_face', 0.8);
    sculpture.setPolish(0.7);

    sculpture.reset();

    expect(adapter.reset).toHaveBeenCalledOnce();
    expect(sculpture.polish).toBe(0);
  });

  it('applies polishing progress to every finished region', () => {
    const adapter = { setVisible: vi.fn(), setMaterialMix: vi.fn(), reset: vi.fn() };
    const sculpture = new SculptureSystem(adapter);

    sculpture.setPolish(0.45);

    expect(adapter.setMaterialMix).toHaveBeenCalledWith('lion_head', 0.45);
    expect(adapter.setMaterialMix).toHaveBeenCalledWith('lion_face', 0.45);
  });
});
