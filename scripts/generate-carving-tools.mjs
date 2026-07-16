import { writeFile } from 'node:fs/promises';

import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

// Three's exporter targets browsers. Node provides Blob but not FileReader.
globalThis.FileReader ??= class FileReader {
  result = null;
  onloadend = null;

  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((result) => {
      this.result = result;
      this.onloadend?.();
    });
  }
};

const root = new THREE.Group();
root.name = 'carving_tools';

const steel = new THREE.MeshStandardMaterial({ color: 0x70767a, metalness: 0.75, roughness: 0.32 });
const wood = new THREE.MeshStandardMaterial({ color: 0x68442a, metalness: 0, roughness: 0.75 });
const stone = new THREE.MeshStandardMaterial({ color: 0xc9c1ae, metalness: 0, roughness: 0.9 });

const chisel = new THREE.Group();
chisel.name = 'chisel';
const chiselShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 1.35, 12), steel);
chiselShaft.rotation.z = Math.PI / 2;
chisel.add(chiselShaft);
const chiselTip = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.3, 4), steel);
chiselTip.rotation.z = -Math.PI / 2;
chiselTip.position.x = 0.82;
chisel.add(chiselTip);
chisel.position.set(0, 0.7, 0);
root.add(chisel);

const hammer = new THREE.Group();
hammer.name = 'hammer';
const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 1.1, 12), wood);
handle.position.y = -0.35;
hammer.add(handle);
const head = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.65, 16), steel);
head.rotation.z = Math.PI / 2;
head.position.y = 0.25;
hammer.add(head);
hammer.position.set(0, 0.4, 0);
root.add(hammer);

const polishingStone = new THREE.Mesh(new THREE.SphereGeometry(0.34, 20, 12), stone);
polishingStone.name = 'polishing_stone';
polishingStone.scale.set(1.3, 0.42, 0.85);
root.add(polishingStone);

const exporter = new GLTFExporter();
const arrayBuffer = await exporter.parseAsync(root, {
  binary: true,
  onlyVisible: false,
  trs: false,
});

await writeFile(new URL('../public/models/carving-tools.glb', import.meta.url), Buffer.from(arrayBuffer));
