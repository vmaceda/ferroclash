import * as THREE from 'three';
import { AABB } from '../engine/types';
import { getGibTextures } from '../procgen/sprites';

export type DecalKind = 'blood' | 'scorch' | 'acid' | 'gouge' | 'rail';

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  bounce: boolean;
  spin: number;
  growRate?: number;
  fade?: boolean;
  ownsMaterial?: boolean;
}

function createDecalTexture(kind: DecalKind): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const cx = 32;
  const cy = 32;

  if (kind === 'scorch') {
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 30);
    g.addColorStop(0, 'rgba(10,10,12,0.95)');
    g.addColorStop(0.45, 'rgba(38,24,18,0.82)');
    g.addColorStop(0.75, 'rgba(255,90,20,0.22)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  } else if (kind === 'acid') {
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 30);
    g.addColorStop(0, 'rgba(74,222,128,0.95)');
    g.addColorStop(0.5, 'rgba(22,163,74,0.75)');
    g.addColorStop(0.85, 'rgba(20,83,45,0.45)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  } else if (kind === 'gouge') {
    ctx.strokeStyle = 'rgba(15,23,42,0.95)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(8, 32);
    ctx.lineTo(56, 32);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(251,146,60,0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(12, 32);
    ctx.lineTo(52, 32);
    ctx.stroke();
  } else if (kind === 'rail') {
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 28);
    g.addColorStop(0, 'rgba(233,213,255,0.98)');
    g.addColorStop(0.35, 'rgba(168,85,247,0.82)');
    g.addColorStop(0.7, 'rgba(15,10,28,0.7)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  } else {
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 28);
    g.addColorStop(0, 'rgba(127,29,29,0.92)');
    g.addColorStop(0.7, 'rgba(80,12,12,0.75)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class GoreSystem {
  private particles: Particle[] = [];
  private decals: THREE.Mesh[] = [];
  private scene: THREE.Scene;

  private gibGeo = new THREE.PlaneGeometry(0.55, 0.55);
  private sparkGeo = new THREE.SphereGeometry(0.08, 6, 6);
  private smokeGeo = new THREE.IcosahedronGeometry(0.32, 0);
  private decalGeo = new THREE.PlaneGeometry(1.25, 1.25);

  private gibMats: THREE.MeshBasicMaterial[];
  private sparkMats = new Map<number, THREE.MeshBasicMaterial>();
  private decalMats = new Map<DecalKind, THREE.MeshBasicMaterial>();
  private readonly maxParticles = 180;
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
      if (oldest.ownsMaterial) {
        (oldest.mesh.material as THREE.Material).dispose();
      }
    }
    this.particles.push(p);
  }

  private getDecalMat(kind: DecalKind): THREE.MeshBasicMaterial {
    let mat = this.decalMats.get(kind);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({
        map: createDecalTexture(kind),
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      this.decalMats.set(kind, mat);
    }
    return mat;
  }

  spawnSmokePlume(pos: THREE.Vector3, color: number, count = 5, riseSpeed = 3.2): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.smokeGeo, mat);
      mesh.position.copy(pos).add(
        new THREE.Vector3((Math.random() - 0.5) * 0.6, Math.random() * 0.4, (Math.random() - 0.5) * 0.6)
      );
      this.scene.add(mesh);

      const life = 0.55 + Math.random() * 0.35;
      this.pushParticle({
        mesh,
        vel: new THREE.Vector3((Math.random() - 0.5) * 2.2, riseSpeed * (0.7 + Math.random() * 0.6), (Math.random() - 0.5) * 2.2),
        life,
        maxLife: life,
        gravity: -0.6,
        bounce: false,
        spin: (Math.random() - 0.5) * 3,
        growRate: 2.4,
        fade: true,
        ownsMaterial: true,
      });
    }
  }

  spawnSparkCone(pos: THREE.Vector3, normal: THREE.Vector3, color: number, count = 10, speed = 11): void {
    let mat = this.sparkMats.get(color);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color });
      this.sparkMats.set(color, mat);
    }
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.copy(pos);
      this.scene.add(mesh);

      const dir = normal
        .clone()
        .multiplyScalar(0.85)
        .add(new THREE.Vector3((Math.random() - 0.5) * 1.1, (Math.random() - 0.4) * 1.1, (Math.random() - 0.5) * 1.1))
        .normalize();
      const life = 0.28 + Math.random() * 0.28;
      this.pushParticle({
        mesh,
        vel: dir.multiplyScalar(speed * (0.55 + Math.random() * 0.7)),
        life,
        maxLife: life,
        gravity: 16,
        bounce: false,
        spin: 10,
      });
    }
  }

  spawnSurfaceDecal(pos: THREE.Vector3, normal: THREE.Vector3, kind: DecalKind, scale = 1.2): void {
    if (this.decals.length > 48) {
      const oldest = this.decals.shift()!;
      this.scene.remove(oldest);
    }
    const mesh = new THREE.Mesh(this.decalGeo, this.getDecalMat(kind));
    const n = normal.clone().normalize();
    mesh.position.copy(pos).addScaledVector(n, 0.04);
    mesh.lookAt(mesh.position.clone().add(n));
    mesh.rotateZ(Math.random() * Math.PI * 2);
    mesh.scale.setScalar(scale);
    this.scene.add(mesh);
    this.decals.push(mesh);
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
        if (p.ownsMaterial) {
          (p.mesh.material as THREE.Material).dispose();
        }
        this.particles.splice(i, 1);
        continue;
      }

      if (p.growRate) {
        const s = p.mesh.scale.x + p.growRate * dt;
        p.mesh.scale.setScalar(s);
      }
      if (p.fade) {
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (p.life / p.maxLife) * 0.65);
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
    for (const p of this.particles) {
      this.scene.remove(p.mesh);
      if (p.ownsMaterial) {
        (p.mesh.material as THREE.Material).dispose();
      }
    }
    for (const d of this.decals) this.scene.remove(d);
    this.particles = [];
    this.decals = [];
  }
}
