import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

import { createBlockBlank, createHitRegions, prepareSculptureLayers } from '../../src/scene/sculpture-layers';

function nestedModel(): THREE.Group {
  const source = new THREE.Group();
  source.position.set(0.4, -0.2, 0.3);
  const parent = new THREE.Group();
  parent.position.set(3, 4, -2);
  parent.rotation.y = 0.35;
  parent.scale.set(1.2, 0.8, 1.1);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 4, 3));
  mesh.position.set(1, 2, 0.5);
  parent.add(mesh);
  source.add(parent);
  return source;
}

function expectVectorClose(actual: THREE.Vector3, expected: THREE.Vector3, precision = 6): void {
  expect(actual.x).toBeCloseTo(expected.x, precision);
  expect(actual.y).toBeCloseTo(expected.y, precision);
  expect(actual.z).toBeCloseTo(expected.z, precision);
}

describe('canonical sculpture layers', () => {
  it('places fine and coarse layers on the same center, base and size', () => {
    const layers = prepareSculptureLayers(nestedModel(), 2.8);
    layers.root.updateMatrixWorld(true);
    const fineBox = new THREE.Box3().setFromObject(layers.fine);
    const coarseBox = new THREE.Box3().setFromObject(layers.coarse);

    expect(coarseBox.min.x).toBeCloseTo(fineBox.min.x, 0);
    expect(coarseBox.min.y).toBeCloseTo(fineBox.min.y, 0);
    expect(coarseBox.min.z).toBeCloseTo(fineBox.min.z, 0);
    expect(coarseBox.max.x).toBeCloseTo(fineBox.max.x, 0);
    expect(coarseBox.max.y).toBeCloseTo(fineBox.max.y, 0);
    expect(coarseBox.max.z).toBeCloseTo(fineBox.max.z, 0);
    expect(fineBox.min.y).toBeCloseTo(0, 6);
    expect(fineBox.max.y - fineBox.min.y).toBeCloseTo(2.8, 6);
    expect(fineBox.getCenter(new THREE.Vector3()).x).toBeCloseTo(0, 6);
    expect(fineBox.getCenter(new THREE.Vector3()).z).toBeCloseTo(0, 6);
  });

  it('preserves nested transforms while giving coarse meshes independent materials', () => {
    const { fine, coarse } = prepareSculptureLayers(nestedModel(), 2.8);
    const fineMesh = fine.getObjectByProperty('isMesh', true) as THREE.Mesh;
    const coarseMesh = coarse.getObjectByProperty('isMesh', true) as THREE.Mesh;

    expectVectorClose(
      new THREE.Box3().setFromObject(fine).getCenter(new THREE.Vector3()),
      new THREE.Box3().setFromObject(coarse).getCenter(new THREE.Vector3()),
      1,
    );
    expect(coarseMesh.geometry).not.toBe(fineMesh.geometry);
    expect(coarseMesh.material).not.toBe(fineMesh.material);
    expect((coarseMesh.material as THREE.MeshStandardMaterial).flatShading).toBe(true);
  });

  it('derives five invisible hit regions inside the canonical bounds', () => {
    const { bounds } = prepareSculptureLayers(nestedModel(), 2.8);
    const hitRegions = createHitRegions(bounds);
    const expected = ['lion_head', 'lion_mane', 'lion_chest', 'lion_face', 'lion_paws'];

    expect(hitRegions.children.map((child) => child.name)).toEqual(expected);
    for (const child of hitRegions.children) {
      const center = child.getWorldPosition(new THREE.Vector3());
      expect(bounds.containsPoint(center)).toBe(true);
      const material = (child as THREE.Mesh).material as THREE.MeshBasicMaterial;
      expect(material.transparent).toBe(true);
      expect(material.opacity).toBe(0);
      expect(material.depthWrite).toBe(false);
    }
  });

  it('creates a full blank and a stable blocky embryo from fine vertices', () => {
    const fine = new THREE.Group();
    fine.add(new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8)));
    fine.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(fine);
    const first = createBlockBlank(fine, bounds, { x: 5, y: 8, z: 4 });
    const second = createBlockBlank(fine, bounds, { x: 5, y: 8, z: 4 });

    expect(first.blocks).toHaveLength(160);
    expect(first.retainedNames).toEqual(second.retainedNames);
    expect(first.retainedNames.length).toBeGreaterThan(0);
    expect(first.retainedNames.length).toBeLessThan(first.blocks.length);
    expect(first.removableBySection.flat().length).toBe(first.blocks.length - first.retainedNames.length);
  });

  it('groups removable blocks by height in stable outer-first order', () => {
    const fine = new THREE.Group();
    fine.add(new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8)));
    fine.updateMatrixWorld(true);
    const blank = createBlockBlank(
      fine,
      new THREE.Box3().setFromObject(fine),
      { x: 5, y: 8, z: 4 },
    );

    expect(blank.removableBySection).toHaveLength(3);
    blank.removableBySection.forEach((section, index) => {
      section.forEach((block) => expect(block.section).toBe(index));
      for (let i = 1; i < section.length; i += 1) {
        expect(section[i - 1].distance).toBeGreaterThanOrEqual(section[i].distance);
      }
    });
  });

  it('solidifies the embryo through its depth without bridging gaps in the front silhouette', () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([
      0.1, 0.5, 0.1,
      0.1, 0.5, 3.9,
      4.9, 0.5, 0.1,
    ], 3));
    const fine = new THREE.Group();
    fine.add(new THREE.Mesh(geometry));
    const blank = createBlockBlank(
      fine,
      new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(5, 1, 4)),
      { x: 5, y: 1, z: 4 },
    );

    expect(blank.retainedNames).toContain('blank_y0_z1_x0');
    expect(blank.retainedNames).toContain('blank_y0_z2_x0');
    expect(blank.retainedNames).not.toContain('blank_y0_z0_x2');
  });
});
