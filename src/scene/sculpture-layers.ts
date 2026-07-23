import * as THREE from 'three';
import { SimplifyModifier } from 'three/addons/modifiers/SimplifyModifier.js';

import type { LionRegion } from './sculpture-system';

export interface PreparedSculptureLayers {
  root: THREE.Group;
  fine: THREE.Group;
  coarse: THREE.Group;
  bounds: THREE.Box3;
}

function replaceMaterials(root: THREE.Object3D, coarse: boolean): void {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.material = new THREE.MeshStandardMaterial({
      color: coarse ? 0x948a78 : 0xb4aa97,
      roughness: coarse ? 1 : 0.94,
      metalness: 0,
      flatShading: coarse,
    });
    object.castShadow = true;
    object.receiveShadow = true;
  });
}

const DECIMATE_RATIO = 0.05;

function cleanGeometry(src: THREE.BufferGeometry): THREE.BufferGeometry {
  let geo = src.index ? src.toNonIndexed() : src.clone();
  geo.computeVertexNormals();
  const pos = geo.getAttribute('position');
  const indexData: number[] = [];
  for (let i = 0; i < pos.count; i += 3) {
    const ax = pos.getX(i), ay = pos.getY(i), az = pos.getZ(i);
    const bx = pos.getX(i + 1), by = pos.getY(i + 1), bz = pos.getZ(i + 1);
    const cx = pos.getX(i + 2), cy = pos.getY(i + 2), cz = pos.getZ(i + 2);
    const area = Math.abs(
      (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
    + (by - ay) * (cz - az) - (cy - ay) * (bz - az)
    + (bz - az) * (cx - ax) - (cz - az) * (bx - ax)) * 0.5;
    if (area < 1e-10) continue;
    indexData.push(i, i + 1, i + 2);
  }
  geo.setIndex(indexData);
  return geo;
}

function fixNormals(geo: THREE.BufferGeometry): void {
  const pos = geo.getAttribute('position');
  const idx = geo.index;
  if (!idx) { geo.computeVertexNormals(); return; }
  const normals = new Float32Array(pos.count * 3);
  const cb = new THREE.Vector3(), ab = new THREE.Vector3();
  for (let i = 0; i < idx.count; i += 3) {
    const ia = idx.getX(i), ib = idx.getX(i + 1), ic = idx.getX(i + 2);
    const ax = pos.getX(ia), ay = pos.getY(ia), az = pos.getZ(ia);
    const bx = pos.getX(ib), by = pos.getY(ib), bz = pos.getZ(ib);
    const cx = pos.getX(ic), cy = pos.getY(ic), cz = pos.getZ(ic);
    cb.set(cx - bx, cy - by, cz - bz);
    ab.set(ax - bx, ay - by, az - bz);
    cb.cross(ab).normalize();
    normals[ia * 3] += cb.x; normals[ia * 3 + 1] += cb.y; normals[ia * 3 + 2] += cb.z;
    normals[ib * 3] += cb.x; normals[ib * 3 + 1] += cb.y; normals[ib * 3 + 2] += cb.z;
    normals[ic * 3] += cb.x; normals[ic * 3 + 1] += cb.y; normals[ic * 3 + 2] += cb.z;
  }
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 1) {
    v.set(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]).normalize();
    normals[i * 3] = v.x; normals[i * 3 + 1] = v.y; normals[i * 3 + 2] = v.z;
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
}

function decimateGeometry(root: THREE.Object3D): void {
  const modifier = new SimplifyModifier();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const geo = cleanGeometry(object.geometry);
    const triCount = geo.index ? geo.index.count / 3 : geo.getAttribute('position').count / 3;
    const target = Math.max(4, Math.floor(triCount * DECIMATE_RATIO));
    try {
      const result = modifier.modify(geo, target);
      fixNormals(result);
      object.geometry = result;
      object.material = new THREE.MeshStandardMaterial({
        color: 0x948a78, roughness: 1, metalness: 0, flatShading: true, side: THREE.DoubleSide,
      });
      console.log(`[decimate] ${object.name}: ${triCount} → ${result.getAttribute('position').count / 3} tris`);
    } catch (e) {
      console.warn(`[decimate] failed on ${object.name}:`, e);
    }
  });
}

export function prepareSculptureLayers(source: THREE.Group, targetHeight = 2.8): PreparedSculptureLayers {
  source.updateMatrixWorld(true);
  const sourceBounds = new THREE.Box3().setFromObject(source);
  const size = sourceBounds.getSize(new THREE.Vector3());
  if (sourceBounds.isEmpty() || !Number.isFinite(size.y) || size.y <= 0) {
    throw new Error('Lion model has invalid bounds');
  }

  const scale = targetHeight / size.y;
  const center = sourceBounds.getCenter(new THREE.Vector3());
  const root = new THREE.Group();
  root.name = 'canonical_sculpture';

  const makeLayer = (name: string, content: THREE.Group, coarse: boolean): THREE.Group => {
    const layer = new THREE.Group();
    layer.name = name;
    const normalizer = new THREE.Group();
    normalizer.name = `${name}_normalizer`;
    normalizer.scale.setScalar(scale);
    normalizer.position.set(-center.x * scale, -sourceBounds.min.y * scale, -center.z * scale);
    replaceMaterials(content, coarse);
    normalizer.add(content);
    layer.add(normalizer);
    return layer;
  };

  const fine = makeLayer('fine_lion', source, false);
  const coarseSource = source.clone(true);
  decimateGeometry(coarseSource);
  const coarse = makeLayer('coarse_lion', coarseSource, true);
  root.add(fine, coarse);
  root.updateMatrixWorld(true);
  return { root, fine, coarse, bounds: new THREE.Box3().setFromObject(fine) };
}

type HitRegionDefinition = {
  name: LionRegion;
  center: [number, number, number];
  size: [number, number, number];
};

export function createHitRegions(bounds: THREE.Box3): THREE.Group {
  const group = new THREE.Group();
  group.name = 'hit_regions';
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const at = (x: number, y: number, z: number): [number, number, number] => [
    THREE.MathUtils.lerp(bounds.min.x, bounds.max.x, x),
    THREE.MathUtils.lerp(bounds.min.y, bounds.max.y, y),
    THREE.MathUtils.lerp(bounds.min.z, bounds.max.z, z),
  ];
  const definitions: HitRegionDefinition[] = [
    { name: 'lion_head', center: at(0.5, 0.78, 0.5), size: [size.x * 0.58, size.y * 0.34, size.z * 0.62] },
    { name: 'lion_mane', center: at(0.5, 0.70, 0.46), size: [size.x * 0.76, size.y * 0.38, size.z * 0.72] },
    { name: 'lion_chest', center: at(0.5, 0.43, 0.5), size: [size.x * 0.70, size.y * 0.44, size.z * 0.68] },
    { name: 'lion_face', center: at(0.5, 0.76, 0.72), size: [size.x * 0.42, size.y * 0.24, size.z * 0.30] },
    { name: 'lion_paws', center: at(0.5, 0.14, 0.60), size: [size.x * 0.88, size.y * 0.24, size.z * 0.72] },
  ];

  for (const definition of definitions) {
    const material = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...definition.size), material);
    mesh.name = definition.name;
    mesh.position.set(...definition.center);
    group.add(mesh);
  }
  return group;
}

export interface BlockGridSize {
  x: number;
  y: number;
  z: number;
}

export interface BlankBlockRecord {
  name: string;
  section: 0 | 1 | 2;
  retained: boolean;
  distance: number;
  mesh: THREE.Mesh;
}

export interface BlockBlank {
  root: THREE.Group;
  blocks: BlankBlockRecord[];
  retainedNames: string[];
  removableBySection: [BlankBlockRecord[], BlankBlockRecord[], BlankBlockRecord[]];
}

const cellKey = (x: number, y: number, z: number): string => `${x}:${y}:${z}`;

export function createBlockBlank(
  fine: THREE.Object3D,
  bounds: THREE.Box3,
  grid: BlockGridSize = { x: 7, y: 10, z: 4 },
): BlockBlank {
  const counts = {
    x: Math.max(1, Math.floor(grid.x)),
    y: Math.max(1, Math.floor(grid.y)),
    z: Math.max(1, Math.floor(grid.z)),
  };
  const size = bounds.getSize(new THREE.Vector3());
  if (bounds.isEmpty() || size.x <= 0 || size.y <= 0 || size.z <= 0) {
    throw new Error('Cannot create block blank from invalid bounds');
  }

  fine.updateMatrixWorld(true);
  const occupied = new Set<string>();
  const point = new THREE.Vector3();
  fine.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const positions = object.geometry.getAttribute('position');
    if (!positions) return;
    for (let index = 0; index < positions.count; index += 1) {
      point.fromBufferAttribute(positions, index).applyMatrix4(object.matrixWorld);
      const x = Math.min(counts.x - 1, Math.max(0, Math.floor(((point.x - bounds.min.x) / size.x) * counts.x)));
      const y = Math.min(counts.y - 1, Math.max(0, Math.floor(((point.y - bounds.min.y) / size.y) * counts.y)));
      const z = Math.min(counts.z - 1, Math.max(0, Math.floor(((point.z - bounds.min.z) / size.z) * counts.z)));
      occupied.add(cellKey(x, y, z));
    }
  });

  // Solidify through the viewing depth so the front-facing x/y silhouette stays intact.
  const filled = new Set(occupied);
  for (let y = 0; y < counts.y; y += 1) {
    for (let x = 0; x < counts.x; x += 1) {
      const zs: number[] = [];
      for (let z = 0; z < counts.z; z += 1) {
        if (occupied.has(cellKey(x, y, z))) zs.push(z);
      }
      if (zs.length === 0) continue;
      for (let z = Math.min(...zs); z <= Math.max(...zs); z += 1) filled.add(cellKey(x, y, z));
    }
  }
  if (filled.size === 0) {
    const centerX = Math.floor(counts.x / 2);
    const centerZ = Math.floor(counts.z / 2);
    for (let y = 0; y < counts.y; y += 1) filled.add(cellKey(centerX, y, centerZ));
  }

  const retainedCells = [...filled].map((key) => key.split(':').map(Number) as [number, number, number]);
  const cellSize = new THREE.Vector3(size.x / counts.x, size.y / counts.y, size.z / counts.z);
  const geometry = new THREE.BoxGeometry(cellSize.x, cellSize.y, cellSize.z);
  const material = new THREE.MeshStandardMaterial({ color: 0x948a78, roughness: 1, metalness: 0 });
  const root = new THREE.Group();
  root.name = 'block_blank';
  const blocks: BlankBlockRecord[] = [];
  const removableBySection: [BlankBlockRecord[], BlankBlockRecord[], BlankBlockRecord[]] = [[], [], []];

  for (let y = 0; y < counts.y; y += 1) {
    for (let z = 0; z < counts.z; z += 1) {
      for (let x = 0; x < counts.x; x += 1) {
        const name = `blank_y${y}_z${z}_x${x}`;
        const mesh = new THREE.Mesh(geometry, material);
        mesh.name = name;
        mesh.position.set(
          bounds.min.x + (x + 0.5) * cellSize.x,
          bounds.min.y + (y + 0.5) * cellSize.y,
          bounds.min.z + (z + 0.5) * cellSize.z,
        );
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        root.add(mesh);
        const normalizedY = (y + 0.5) / counts.y;
        const section: 0 | 1 | 2 = normalizedY >= 2 / 3 ? 0 : normalizedY >= 1 / 3 ? 1 : 2;
        const retained = filled.has(cellKey(x, y, z));
        const distance = retained ? 0 : Math.min(...retainedCells.map(([rx, ry, rz]) => (
          Math.hypot(x - rx, y - ry, z - rz)
        )));
        const record: BlankBlockRecord = { name, section, retained, distance, mesh };
        blocks.push(record);
        if (!retained) removableBySection[section].push(record);
      }
    }
  }

  for (const section of removableBySection) {
    section.sort((a, b) => b.distance - a.distance || a.name.localeCompare(b.name));
  }
  return {
    root,
    blocks,
    retainedNames: blocks.filter((block) => block.retained).map((block) => block.name),
    removableBySection,
  };
}
