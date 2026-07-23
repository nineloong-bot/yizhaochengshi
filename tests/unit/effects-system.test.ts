import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

import { EffectsSystem } from '../../src/scene/effects-system';

describe('EffectsSystem', () => {
  it.each([
    ['high', 140],
    ['medium', 80],
    ['low', 35],
  ] as const)('keeps %s effects within the %i-particle cap', (tier, cap) => {
    const effects = new EffectsSystem(new THREE.Scene(), new THREE.Group(), undefined, tier);
    const point = new THREE.Vector3(0, 1, 0);

    for (let index = 0; index < 100; index += 1) {
      effects.impact(point);
      effects.dust(point);
    }

    expect(effects.particleCapacity).toBe(140);
    expect(effects.visibleParticleCount).toBe(cap);
  });

  it('drops only registered generated blank blocks for 450ms', () => {
    const scene = new THREE.Scene();
    const roughRoot = new THREE.Group();
    const prepared = new THREE.Group();
    prepared.name = 'blank_y0_z0_x0';
    const unrelated = new THREE.Group();
    unrelated.name = 'other_mesh';
    roughRoot.add(prepared, unrelated);
    const effects = new EffectsSystem(scene, roughRoot);
    effects.registerDropTargets(['blank_y0_z0_x0']);

    expect(effects.dropBlock('other_mesh')).toBe(false);
    expect(effects.dropBlock('blank_y0_z0_x1')).toBe(false);
    expect(effects.dropBlock('blank_y0_z0_x0')).toBe(true);
    for (let index = 0; index < 4; index += 1) effects.update(0.1);

    expect(prepared.position.y).toBeLessThan(0);
    expect(prepared.visible).toBe(true);
    effects.update(0.05);
    expect(prepared.visible).toBe(false);
    expect(unrelated.position.y).toBe(0);

    effects.reset();
    expect(prepared.position.y).toBe(0);
    expect(prepared.visible).toBe(true);
  });

  it('recoils the visual tool without changing the raycast sculpture', () => {
    const sculpture = new THREE.Group();
    sculpture.position.set(1, 2, 3);
    const toolVisual = new THREE.Group();
    const effects = new EffectsSystem(new THREE.Scene(), sculpture, toolVisual);

    effects.impact(new THREE.Vector3());
    effects.update(0.025);

    expect(toolVisual.position.z).not.toBe(0);
    expect(sculpture.position.toArray()).toEqual([1, 2, 3]);
  });
});
