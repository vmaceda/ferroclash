import * as THREE from 'three';
import { AABB } from '../engine/types';
import { getGibTextures } from '../procgen/sprites';

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  bounce: boolean;
  spin: number;
}

export class GoreSystem {
  private particles: Particle[] = [];
  private decals: THREE.Mesh[] = [];
  private scene: THREE.Scene;

  private gibGeo = new THREE.PlaneGeometry(0.55, 0.55);
  private sparkGeo = new THREE.SphereGeometry(0.08, 6, 6);
  private decalGeo = new THREE.PlaneGeometry(1.25, 1.25);

  private gibMats: THREE.MeshBasicMaterial[];
  private sparkMats = new Map<number, THREE.MeshBasicMaterial>();
  private readonly maxParticles = 160;
  private decalMat = new THREE.MeshBasicMaterial({
    color: 0x6b0f0f,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.gibMats = getGibTextures().map(
      (tex) =>
        new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          alphaTest: 0.25,
          side: THREE.DoubleSide,
        })
    );
  }

  private pushParticle(p: Particle): void {
    if (this.particles.length >= this.maxParticles) {
      const oldest = this.particles.shift()!;
      this.scene.remove(oldest.mesh);
    }
    this.particles.push(p);
  }

  spawnGibExplosion(pos: THREE.Vector3, count = 14): void {
    for (let i = 0; i < count; i++) {
      const mat = this.gibMats[i % this.gibMats.length];
      const mesh = new THREE.Mesh(this.gibGeo, mat);
      mesh.position.copy(pos).add(new THREE.Vector3(0, 0.7, 0));
      this.scene.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const spd = 4 + Math.random() * 10;
      this.pushParticle({
        mesh,
        vel: new THREE.Vector3(Math.cos(angle) * spd, 4 + Math.random() * 8, Math.sin(angle) * spd),
        life: 2.6 + Math.random() * 1.4,
        maxLife: 4.0,
        gravity: 22,
        bounce: true,
        spin: (Math.random() - 0.5) * 14,
      });
    }
    this.spawnDecal(pos);
  }

  spawnSparks(pos: THREE.Vector3, color: number, count = 8, speed = 8): void {
    let mat = this.sparkMats.get(color);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color });
      this.sparkMats.set(color, mat);
    }
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.copy(pos);
      this.scene.add(mesh);

      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.2, Math.random() - 0.5).normalize();
      this.pushParticle({
        mesh,
        vel: dir.multiplyScalar(speed * (0.4 + Math.random() * 0.8)),
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
        gravity: 14,
        bounce: false,
        spin: 8,
      });
    }
  }

  spawnBloodSpray(pos: THREE.Vector3, count = 6): void {
    this.spawnSparks(pos, 0xdc2626, count, 6);
  }

  spawnDecal(pos: THREE.Vector3): void {
    if (this.decals.length > 48) {
      const oldest = this.decals.shift()!;
      this.scene.remove(oldest);
    }
    const mesh = new THREE.Mesh(this.decalGeo, this.decalMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = Math.random() * Math.PI * 2;
    mesh.position.set(pos.x, Math.max(0.03, pos.y + 0.03), pos.z);
    this.scene.add(mesh);
    this.decals.push(mesh);
  }

  pullToward(center: THREE.Vector3, radius: number, strength: number, dt: number): void {
    for (const p of this.particles) {
      const d = p.mesh.position.distanceTo(center);
      if (d < radius && d > 0.2) {
        const dir = center.clone().sub(p.mesh.position).normalize();
        p.vel.addScaledVector(dir, strength * dt);
      }
    }
  }

  update(dt: number, blocks: AABB[], cameraPos: THREE.Vector3): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }

      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);

      if (p.bounce) {
        p.mesh.lookAt(cameraPos);
        p.mesh.rotateZ(p.spin * (p.maxLife - p.life));
        // Simple floor/block bounce check
        for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
          const b = blocks[bIdx];
          if (
            p.mesh.position.x > b.minX &&
            p.mesh.position.x < b.maxX &&
            p.mesh.position.z > b.minZ &&
            p.mesh.position.z < b.maxZ &&
            p.mesh.position.y < b.maxY + 0.12 &&
            p.mesh.position.y > b.minY
          ) {
            if (p.vel.y < 0) {
              p.mesh.position.y = b.maxY + 0.12;
              p.vel.y = -p.vel.y * 0.45;
              p.vel.x *= 0.72;
              p.vel.z *= 0.72;
            }
          }
        }
      } else {
        p.mesh.rotation.x += p.spin * dt;
        p.mesh.rotation.y += p.spin * dt;
      }
    }
  }

  clear(): void {
    for (const p of this.particles) this.scene.remove(p.mesh);
    for (const d of this.decals) this.scene.remove(d);
    this.particles = [];
    this.decals = [];
  }
}
