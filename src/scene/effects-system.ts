import * as THREE from 'three';

import { QUALITY_PROFILES } from '../performance/quality-controller';
import type { QualityTier } from './scene-manager';

const MAX_PARTICLES = QUALITY_PROFILES.high.particleCap;
const PARTICLES_PER_KIND = MAX_PARTICLES / 2;
const DROP_DURATION_SECONDS = 0.45;

interface Particle {
  readonly mesh: THREE.Mesh;
  readonly velocity: THREE.Vector3;
  remaining: number;
}

interface DropAnimation {
  readonly object: THREE.Object3D;
  readonly startY: number;
  readonly startRotationX: number;
  readonly startRotationZ: number;
  elapsed: number;
  active: boolean;
}

export interface EffectPoint {
  x: number;
  y: number;
  z: number;
}

export class EffectsSystem {
  private readonly root = new THREE.Group();
  private readonly chips: Particle[];
  private readonly dustParticles: Particle[];
  private readonly allParticles: Particle[];
  private readonly drops: DropAnimation[] = [];
  private readonly dropTargets = new Set<string>();
  private toolStartZ = 0;
  private toolVisual?: THREE.Object3D;
  private particleCap: number;
  private randomState = 0x1a2b3c4d;
  private recoilRemaining = 0;

  constructor(
    scene: THREE.Scene,
    private readonly roughRoot: THREE.Object3D,
    toolVisual?: THREE.Object3D,
    quality: QualityTier = 'medium',
  ) {
    this.root.name = 'carving_effects';
    scene.add(this.root);
    this.particleCap = QUALITY_PROFILES[quality].particleCap;
    this.setToolVisual(toolVisual);

    const chipGeometry = new THREE.TetrahedronGeometry(0.025, 0);
    const chipMaterial = new THREE.MeshStandardMaterial({ color: 0xc2b7a2, roughness: 1 });
    const dustGeometry = new THREE.SphereGeometry(0.018, 4, 3);
    const dustMaterial = new THREE.MeshBasicMaterial({ color: 0xd8cdb9, transparent: true, opacity: 0.48 });
    this.chips = this.createPool(PARTICLES_PER_KIND, chipGeometry, chipMaterial);
    this.dustParticles = this.createPool(PARTICLES_PER_KIND, dustGeometry, dustMaterial);
    this.allParticles = [...this.chips, ...this.dustParticles];
  }

  get particleCapacity(): number {
    return this.allParticles.length;
  }

  get visibleParticleCount(): number {
    let count = 0;
    for (let index = 0; index < this.allParticles.length; index += 1) {
      if (this.allParticles[index].mesh.visible) count += 1;
    }
    return count;
  }

  get qualityTier(): QualityTier {
    if (this.particleCap === QUALITY_PROFILES.high.particleCap) return 'high';
    if (this.particleCap === QUALITY_PROFILES.medium.particleCap) return 'medium';
    return 'low';
  }

  impact(point: EffectPoint): void {
    this.emit(this.chips, point, 6, 0.48, 1.7);
    this.recoilRemaining = 0.08;
  }

  setToolVisual(toolVisual?: THREE.Object3D): void {
    this.toolVisual = toolVisual;
    this.toolStartZ = toolVisual?.position.z ?? 0;
  }

  dust(point: EffectPoint): void {
    this.emit(this.dustParticles, point, 8, 0.7, 0.62);
  }

  registerDropTargets(names: readonly string[]): void {
    this.dropTargets.clear();
    names.forEach((name) => this.dropTargets.add(name));
  }

  dropBlock(name: string): boolean {
    if (!this.dropTargets.has(name)) return false;
    const object = this.roughRoot.getObjectByName(name);
    if (!object || this.drops.some((drop) => drop.object === object)) return false;
    this.drops.push({
      object,
      startY: object.position.y,
      startRotationX: object.rotation.x,
      startRotationZ: object.rotation.z,
      elapsed: 0,
      active: true,
    });
    object.userData.dropActive = true;
    return true;
  }

  setQuality(quality: QualityTier): void {
    this.particleCap = QUALITY_PROFILES[quality].particleCap;
    let kept = 0;
    for (let index = 0; index < this.allParticles.length; index += 1) {
      const particle = this.allParticles[index];
      if (!particle.mesh.visible) continue;
      kept += 1;
      if (kept > this.particleCap) {
        particle.mesh.visible = false;
        particle.remaining = 0;
      }
    }
  }

  update(deltaSeconds: number): void {
    const delta = Number.isFinite(deltaSeconds) ? Math.max(0, Math.min(deltaSeconds, 0.1)) : 0;
    for (let index = 0; index < this.allParticles.length; index += 1) {
      const particle = this.allParticles[index];
      if (!particle.mesh.visible) continue;
      particle.remaining -= delta;
      if (particle.remaining <= 0) {
        particle.mesh.visible = false;
        continue;
      }
      particle.velocity.y -= 2.8 * delta;
      particle.mesh.position.x += particle.velocity.x * delta;
      particle.mesh.position.y += particle.velocity.y * delta;
      particle.mesh.position.z += particle.velocity.z * delta;
      particle.mesh.rotation.x += delta * 5;
      particle.mesh.rotation.y += delta * 3;
    }

    for (let index = 0; index < this.drops.length; index += 1) {
      const drop = this.drops[index];
      if (!drop.active) continue;
      drop.elapsed += delta;
      drop.object.position.y = drop.startY - 4.2 * drop.elapsed * drop.elapsed;
      drop.object.rotation.x = drop.startRotationX + drop.elapsed * 2.8;
      drop.object.rotation.z = drop.startRotationZ + drop.elapsed * 1.7;
      if (drop.elapsed >= DROP_DURATION_SECONDS) {
        drop.object.visible = false;
        drop.object.userData.dropActive = false;
        drop.active = false;
      }
    }

    if (this.toolVisual) {
      if (this.recoilRemaining > 0) {
        this.recoilRemaining = Math.max(0, this.recoilRemaining - delta);
        this.toolVisual.position.z = this.toolStartZ + Math.sin((this.recoilRemaining / 0.08) * Math.PI) * 0.045;
      } else {
        this.toolVisual.position.z = this.toolStartZ;
      }
    }
  }

  reset(): void {
    for (let index = 0; index < this.allParticles.length; index += 1) {
      this.allParticles[index].mesh.visible = false;
      this.allParticles[index].remaining = 0;
    }
    for (let index = 0; index < this.drops.length; index += 1) {
      const drop = this.drops[index];
      drop.object.position.y = drop.startY;
      drop.object.rotation.x = drop.startRotationX;
      drop.object.rotation.z = drop.startRotationZ;
      drop.object.visible = true;
      drop.object.userData.dropActive = false;
    }
    this.drops.length = 0;
    this.recoilRemaining = 0;
    if (this.toolVisual) this.toolVisual.position.z = this.toolStartZ;
  }

  private createPool(
    count: number,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
  ): Particle[] {
    const pool: Particle[] = [];
    for (let index = 0; index < count; index += 1) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 1000;
      material.depthTest = false;
      material.depthWrite = false;
      this.root.add(mesh);
      pool.push({ mesh, velocity: new THREE.Vector3(), remaining: 0 });
    }
    return pool;
  }

  private emit(pool: Particle[], point: EffectPoint, count: number, lifetime: number, speed: number): void {
    for (let emitted = 0; emitted < count && this.visibleParticleCount < this.particleCap; emitted += 1) {
      const particle = this.findAvailable(pool);
      if (!particle) return;
      particle.mesh.position.set(point.x, point.y, point.z);
      particle.mesh.rotation.set(this.random() * Math.PI, this.random() * Math.PI, 0);
      particle.velocity.set(
        (this.random() - 0.5) * speed,
        (0.25 + this.random() * 0.75) * speed,
        (this.random() - 0.5) * speed,
      );
      particle.remaining = lifetime * (0.7 + this.random() * 0.3);
      particle.mesh.visible = true;
    }
  }

  private findAvailable(pool: Particle[]): Particle | undefined {
    for (let index = 0; index < pool.length; index += 1) {
      if (!pool[index].mesh.visible) return pool[index];
    }
    return undefined;
  }

  private random(): number {
    this.randomState = (Math.imul(this.randomState, 1664525) + 1013904223) >>> 0;
    return this.randomState / 0x1_0000_0000;
  }
}
