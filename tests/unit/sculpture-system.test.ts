import { describe, expect, it, vi } from 'vitest';

import { LION_REGIONS, ROUGH_GROUPS, SculptureSystem } from '../../src/scene/sculpture-system';

function adapterHarness() {
  return {
    setVisible: vi.fn(),
    setMaterialMix: vi.fn(),
    setLicensedReveal: vi.fn(),
    reset: vi.fn(),
  };
}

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

  it('force-completes prior visuals while keeping finishing progress-driven', () => {
    const adapter = adapterHarness();
    const sculpture = new SculptureSystem(adapter);

    sculpture.setPhase('shaping', 0);
    ROUGH_GROUPS.forEach((name) => expect(adapter.setVisible).toHaveBeenCalledWith(name, false));

    adapter.setMaterialMix.mockClear();
    sculpture.setPhase('detailing', 0);
    for (const region of ['lion_head', 'lion_chest', 'lion_paws'] as const) {
      expect(adapter.setMaterialMix).toHaveBeenCalledWith(region, 1);
    }

    adapter.setMaterialMix.mockClear();
    sculpture.setPhase('polishing', 0);
    LION_REGIONS.forEach((region) => expect(adapter.setMaterialMix).toHaveBeenCalledWith(region, 1));
    expect(adapter.setLicensedReveal).toHaveBeenLastCalledWith(1, 0, 0);

    sculpture.setPhase('finishing', 0);
    expect(adapter.setLicensedReveal).toHaveBeenLastCalledWith(1, 1, 0);
    sculpture.setPhase('finishing', 0.4);
    expect(adapter.setLicensedReveal).toHaveBeenLastCalledWith(1, 1, 0.4);
  });

  it('progressively reveals the licensed lion while keeping it rough before polishing', () => {
    const adapter = adapterHarness();
    const sculpture = new SculptureSystem(adapter);

    sculpture.setPhase('tutorial', 0.8);
    expect(adapter.setLicensedReveal).toHaveBeenLastCalledWith(0, 0, 0);
    sculpture.setPhase('roughing', 0.5);
    expect(adapter.setLicensedReveal).toHaveBeenLastCalledWith(expect.closeTo(0.125), 0, 0);
    sculpture.setPhase('detailing', 0.5);
    expect(adapter.setLicensedReveal).toHaveBeenLastCalledWith(expect.closeTo(0.75), 0, 0);
    sculpture.setPhase('polishing', 0.5);
    expect(adapter.setLicensedReveal).toHaveBeenLastCalledWith(1, 0.5, 0);
  });
});
