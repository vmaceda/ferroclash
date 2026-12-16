import * as THREE from 'three';
import { AABB } from '../engine/types';
import { getGibTextures } from '../procgen/sprites';

export type DecalKind = 'blood' | 'scorch' | 'acid' | 'gouge' | 'rail';
export type ExplosionStyle = 'fire' | 'resonance' | 'singularity' | 'acid';

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  bounce: boolean;
  spin: number;
  drag?: number;
  billboard?: boolean;
  startScale?: number;
  endScale?: number;
  baseOpacity?: number;
  colorStart?: THREE.Color;
  colorEnd?: THREE.Color;
  fade?: boolean;
  ownsMaterial?: boolean;
  zAngle?: number;
}

function makeSoftCloudTex(stops: [number, string][], noiseLobes = 7): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;

  if (noiseLobes <= 1) {
    const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
    for (const [pos, col] of stops) g.addColorStop(pos, col);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  } else {
    for (let i = 0; i < noiseLobes; i++) {
      const ang = (i / noiseLobes) * Math.PI * 2;
      const dist = i === 0 ? 0 : 7 + (i % 3) * 3;
      const cx = 32 + Math.cos(ang) * dist;
      const cy = 32 + Math.sin(ang) * dist;
      const r = i === 0 ? 22 : 16 + (i % 2) * 4;
      const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
      for (const [pos, col] of stops) g.addColorStop(pos, col);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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
  private quadGeo = new THREE.PlaneGeometry(1.0, 1.0);
  private sparkGeo = new THREE.SphereGeometry(0.08, 6, 6);
  private debrisGeo = new THREE.BoxGeometry(0.16, 0.12, 0.24);
  private decalGeo = new THREE.PlaneGeometry(1.45, 1.45);

  private fireTex = makeSoftCloudTex(
    [
      [0, 'rgba(255,255,255,0.98)'],
      [0.35, 'rgba(255,210,120,0.85)'],
      [0.7, 'rgba(255,95,20,0.42)'],
      [1, 'rgba(120,20,0,0)'],
    ],
    6
  );
  private smokeTex = makeSoftCloudTex(
    [
      [0, 'rgba(255,255,255,0.88)'],
      [0.45, 'rgba(225,225,230,0.62)'],
      [0.8, 'rgba(160,165,175,0.22)'],
      [1, 'rgba(80,85,95,0)'],
    ],
    8
  );
  private emberTex = makeSoftCloudTex(
    [
      [0, 'rgba(255,255,255,1)'],
      [0.35, 'rgba(255,220,140,0.9)'],
      [1, 'rgba(255,100,0,0)'],
    ],
    1
  );
  private plasmaTex = makeSoftCloudTex(
    [
      [0, 'rgba(255,255,255,0.96)'],
      [0.45, 'rgba(200,235,255,0.65)'],
      [1, 'rgba(100,150,255,0)'],
    ],
    5
  );

  private gibMats: THREE.MeshBasicMaterial[];
  private sparkMats = new Map<number, THREE.MeshBasicMaterial>();
  private decalMats = new Map<DecalKind, THREE.MeshBasicMaterial>();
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

  private spawnBillboard(opts: {
    pos: THREE.Vector3;
    vel: THREE.Vector3;
    tex: THREE.CanvasTexture;
    colorStart: number;
    colorEnd?: number;
    startScale: number;
    endScale: number;
    life: number;
    opacity: number;
    additive?: boolean;
    gravity?: number;
    drag?: number;
    spin?: number;
  }): void {
    const cStart = new THREE.Color(opts.colorStart);
    const mat = new THREE.MeshBasicMaterial({
      map: opts.tex,
      color: cStart.clone(),
      transparent: true,
      opacity: opts.opacity,
      depthWrite: false,
      blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      toneMapped: !opts.additive,
    });
    const mesh = new THREE.Mesh(this.quadGeo, mat);
    mesh.position.copy(opts.pos);
    mesh.scale.setScalar(opts.startScale);
    this.scene.add(mesh);

    this.pushParticle({
      mesh,
      vel: opts.vel,
      life: opts.life,
      maxLife: opts.life,
      gravity: opts.gravity ?? 0,
      drag: opts.drag ?? 0,
      bounce: false,
      spin: opts.spin ?? (Math.random() - 0.5) * 2.5,
      billboard: true,
      zAngle: Math.random() * Math.PI * 2,
      startScale: opts.startScale,
      endScale: opts.endScale,
      baseOpacity: opts.opacity,
      colorStart: cStart,
      colorEnd: opts.colorEnd !== undefined ? new THREE.Color(opts.colorEnd) : undefined,
      fade: true,
      ownsMaterial: true,
    });
  }

  spawnRocketTrail(pos: THREE.Vector3, velDir: THREE.Vector3, isMicro = false): void {
    // Back-drift plus gentle upward rise and jitter for thick billowing exhaust
    const back = velDir.clone().multiplyScalar(-2.4);

    // 1. Bright hot exhaust flash near tail cone
    this.spawnBillboard({
      pos: pos.clone().addScaledVector(velDir, -0.15),
      vel: back.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8)),
      tex: this.fireTex,
      colorStart: 0xffe484,
      colorEnd: 0xff4500,
      startScale: isMicro ? 0.38 : 0.62,
      endScale: isMicro ? 0.14 : 0.22,
      life: 0.13,
      opacity: 0.92,
      additive: true,
    });

    // 2. Thick billowing lit smoke puff cooling to dark charcoal soot
    const puffCount = isMicro ? 1 : 2;
    for (let i = 0; i < puffCount; i++) {
      const jitter = new THREE.Vector3(
        (Math.random() - 0.5) * 0.25,
        (Math.random() - 0.5) * 0.25,
        (Math.random() - 0.5) * 0.25
      );
      this.spawnBillboard({
        pos: pos.clone().add(jitter),
        vel: back
          .clone()
          .multiplyScalar(0.55)
          .add(new THREE.Vector3((Math.random() - 0.5) * 1.4, 0.9 + Math.random() * 1.1, (Math.random() - 0.5) * 1.4)),
        tex: this.smokeTex,
        colorStart: i === 0 ? 0xffa64d : 0x6b7280,
        colorEnd: 0x1e222a,
        startScale: isMicro ? 0.34 : 0.52,
        endScale: isMicro ? 1.35 : 2.15,
        life: isMicro ? 0.48 : 0.72,
        opacity: isMicro ? 0.58 : 0.72,
        additive: false,
        drag: 2.2,
        gravity: -0.7,
        spin: (Math.random() - 0.5) * 3.2,
      });
    }

    // 3. Occasional glowing trailing ember
    if (Math.random() < (isMicro ? 0.45 : 0.75)) {
      this.spawnBillboard({
        pos: pos.clone(),
        vel: back.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2.5, Math.random() * 1.6, (Math.random() - 0.5) * 2.5)),
        tex: this.emberTex,
        colorStart: 0xfef08a,
        colorEnd: 0xff5a1f,
        startScale: 0.22,
        endScale: 0.06,
        life: 0.32,
        opacity: 0.95,
        additive: true,
        gravity: 5,
      });
    }
  }

  spawnEnergyTrail(pos: THREE.Vector3, color: number, scale = 0.48, life = 0.24, smoky = false): void {
    this.spawnBillboard({
      pos: pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.14, (Math.random() - 0.5) * 0.14, (Math.random() - 0.5) * 0.14)),
      vel: new THREE.Vector3((Math.random() - 0.5) * 1.1, 0.4 + Math.random() * 0.8, (Math.random() - 0.5) * 1.1),
      tex: smoky ? this.smokeTex : this.plasmaTex,
      colorStart: color,
      colorEnd: smoky ? 0x1f2937 : color,
      startScale: scale,
      endScale: smoky ? scale * 2.2 : scale * 0.25,
      life,
      opacity: smoky ? 0.62 : 0.85,
      additive: !smoky,
      drag: 1.5,
    });
  }

  spawnVolumetricExplosion(
    pos: THREE.Vector3,
    radius: number,
    style: ExplosionStyle = 'fire',
    normal?: THREE.Vector3
  ): void {
    const scaleMult = Math.max(0.75, radius / 5.0);

    if (style === 'fire') {
      // 1. Blinding central core burst
      this.spawnBillboard({
        pos: pos.clone(),
        vel: new THREE.Vector3(0, 0.5, 0),
        tex: this.emberTex,
        colorStart: 0xffffff,
        colorEnd: 0xff8c1a,
        startScale: 1.4 * scaleMult,
        endScale: 4.8 * scaleMult,
        life: 0.24,
        opacity: 0.98,
        additive: true,
      });

      // 2. Overlapping billowing fiery globes expanding outward
      for (let i = 0; i < 10; i++) {
        const dir = new THREE.Vector3(Math.random() - 0.5, (Math.random() - 0.2) * 0.9, Math.random() - 0.5).normalize();
        const spd = (2.5 + Math.random() * 6.5) * scaleMult;
        this.spawnBillboard({
          pos: pos.clone().addScaledVector(dir, 0.35 * scaleMult),
          vel: dir.multiplyScalar(spd),
          tex: this.fireTex,
          colorStart: i % 2 === 0 ? 0xfef08a : 0xff7b1a,
          colorEnd: 0xb91c1c,
          startScale: 1.1 * scaleMult,
          endScale: (2.8 + Math.random() * 1.4) * scaleMult,
          life: 0.34 + Math.random() * 0.18,
          opacity: 0.88,
          additive: true,
          drag: 3.4,
        });
      }

      // 3. Heavy dark billowing smoke clouds curling upward
      for (let i = 0; i < 8; i++) {
        const dir = new THREE.Vector3(Math.random() - 0.5, 0.35 + Math.random() * 0.65, Math.random() - 0.5).normalize();
        const spd = (2.0 + Math.random() * 4.5) * scaleMult;
        this.spawnBillboard({
          pos: pos.clone().addScaledVector(dir, 0.5 * scaleMult),
          vel: dir.multiplyScalar(spd),
          tex: this.smokeTex,
          colorStart: i < 3 ? 0xd97706 : 0x374151,
          colorEnd: 0x111827,
          startScale: 1.3 * scaleMult,
          endScale: (3.6 + Math.random() * 1.4) * scaleMult,
          life: 0.85 + Math.random() * 0.5,
          opacity: 0.78,
          additive: false,
          drag: 2.2,
          gravity: -1.1,
        });
      }

      // 4. Blazing bouncing metal shrapnel/debris chunks
      const debrisCount = 10;
      for (let i = 0; i < debrisCount; i++) {
        const mat = new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0xff7b1a : 0xfbbf24,
          transparent: true,
          opacity: 0.95,
          toneMapped: false,
        });
        const mesh = new THREE.Mesh(this.debrisGeo, mat);
        mesh.position.copy(pos);
        mesh.scale.setScalar(0.75 + Math.random() * 0.75);
        this.scene.add(mesh);

        const dir = new THREE.Vector3(Math.random() - 0.5, 0.4 + Math.random() * 0.9, Math.random() - 0.5);
        if (normal) dir.addScaledVector(normal, 0.85);
        dir.normalize();
        const life = 0.85 + Math.random() * 0.65;
        this.pushParticle({
          mesh,
          vel: dir.multiplyScalar((9 + Math.random() * 11) * Math.min(1.4, scaleMult)),
          life,
          maxLife: life,
          gravity: 24,
          bounce: true,
          spin: (Math.random() - 0.5) * 18,
          fade: true,
          ownsMaterial: true,
        });
      }

      this.spawnSparks(pos, 0xfbbf24, 18, 16);
    } else if (style === 'resonance') {
      this.spawnBillboard({
        pos: pos.clone(),
        vel: new THREE.Vector3(),
        tex: this.emberTex,
        colorStart: 0xffffff,
        colorEnd: 0x00e5ff,
        startScale: 1.8 * scaleMult,
        endScale: 5.5 * scaleMult,
        life: 0.3,
        opacity: 0.98,
        additive: true,
      });
      for (let i = 0; i < 10; i++) {
        const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
        this.spawnBillboard({
          pos: pos.clone().addScaledVector(dir, 0.5),
          vel: dir.multiplyScalar(5.5 * scaleMult),
          tex: this.plasmaTex,
          colorStart: i % 2 === 0 ? 0x00ffff : 0xa855f7,
          colorEnd: 0x3b82f6,
          startScale: 1.2 * scaleMult,
          endScale: 3.6 * scaleMult,
          life: 0.42,
          opacity: 0.9,
          additive: true,
          drag: 3.0,
        });
      }
      this.spawnSparks(pos, 0x00ffff, 22, 17);
    } else if (style === 'singularity') {
      this.spawnBillboard({
        pos: pos.clone(),
        vel: new THREE.Vector3(),
        tex: this.emberTex,
        colorStart: 0xf0abfc,
        colorEnd: 0x581c87,
        startScale: 2.0 * scaleMult,
        endScale: 5.8 * scaleMult,
        life: 0.42,
        opacity: 0.95,
        additive: true,
      });
      for (let i = 0; i < 12; i++) {
        const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
        this.spawnBillboard({
          pos: pos.clone().addScaledVector(dir, 0.7),
          vel: dir.multiplyScalar(4.8 * scaleMult),
          tex: this.plasmaTex,
          colorStart: i % 2 === 0 ? 0xec4899 : 0x7e22ce,
          colorEnd: 0x1e1b4b,
          startScale: 1.4 * scaleMult,
          endScale: 4.0 * scaleMult,
          life: 0.55,
          opacity: 0.88,
          additive: true,
          drag: 2.5,
        });
      }
      this.spawnSparks(pos, 0xc084fc, 24, 16);
    } else if (style === 'acid') {
      for (let i = 0; i < 8; i++) {
        const dir = new THREE.Vector3(Math.random() - 0.5, 0.3 + Math.random() * 0.7, Math.random() - 0.5).normalize();
        this.spawnBillboard({
          pos: pos.clone().addScaledVector(dir, 0.35),
          vel: dir.multiplyScalar(4.5 * scaleMult),
          tex: this.smokeTex,
          colorStart: 0x86efac,
          colorEnd: 0x15803d,
          startScale: 1.0 * scaleMult,
          endScale: 2.9 * scaleMult,
          life: 0.65,
          opacity: 0.82,
          additive: false,
          drag: 2.6,
          gravity: 2.5,
        });
      }
      this.spawnSparks(pos, 0x4ade80, 16, 12);
    }
  }

  spawnAmbientEmber(pos: THREE.Vector3): void {
    this.spawnBillboard({
      pos: pos.clone(),
      vel: new THREE.Vector3((Math.random() - 0.5) * 0.9, 1.8 + Math.random() * 1.8, (Math.random() - 0.5) * 0.9),
      tex: this.emberTex,
      colorStart: 0xfef08a,
      colorEnd: 0xff5a1f,
      startScale: 0.28,
      endScale: 0.08,
      life: 1.2 + Math.random() * 0.8,
      opacity: 0.85,
      additive: true,
    });
  }

  spawnSteamPuff(pos: THREE.Vector3, dir: THREE.Vector3): void {
    this.spawnBillboard({
      pos: pos.clone(),
      vel: dir.clone().multiplyScalar(2.4).add(new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.9, (Math.random() - 0.5) * 0.4)),
      tex: this.smokeTex,
      colorStart: 0xcbd5e1,
      colorEnd: 0x64748b,
      startScale: 0.5,
      endScale: 2.4,
      life: 1.1,
      opacity: 0.36,
      additive: false,
      drag: 1.2,
      gravity: -0.6,
    });
  }

  spawnSmokePlume(pos: THREE.Vector3, color: number, count = 5, riseSpeed = 3.2): void {
    for (let i = 0; i < count; i++) {
      this.spawnBillboard({
        pos: pos.clone().add(
          new THREE.Vector3((Math.random() - 0.5) * 0.6, Math.random() * 0.4, (Math.random() - 0.5) * 0.6)
        ),
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 2.2,
          riseSpeed * (0.7 + Math.random() * 0.6),
          (Math.random() - 0.5) * 2.2
        ),
        tex: this.smokeTex,
        colorStart: color,
        colorEnd: 0x111827,
        startScale: 0.55,
        endScale: 2.2,
        life: 0.6 + Math.random() * 0.35,
        opacity: 0.68,
        additive: false,
        drag: 1.8,
        gravity: -0.6,
      });
    }
  }

  spawnSparkCone(pos: THREE.Vector3, normal: THREE.Vector3, color: number, count = 10, speed = 11): void {
    let mat = this.sparkMats.get(color);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color, toneMapped: false });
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
    if (this.decals.length > 56) {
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
      mat = new THREE.MeshBasicMaterial({ color, toneMapped: false });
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
    if (this.decals.length > 56) {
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

      const ageFrac = 1 - p.life / p.maxLife;

      if (p.drag && p.drag > 0) {
        const damp = Math.max(0, 1 - p.drag * dt);
        p.vel.multiplyScalar(damp);
      }

      if (p.startScale !== undefined && p.endScale !== undefined) {
        const s = THREE.MathUtils.lerp(p.startScale, p.endScale, ageFrac);
        p.mesh.scale.setScalar(s);
      }

      if (p.fade) {
        const mat = p.mesh.material as THREE.MeshBasicMaterial;
        mat.opacity = Math.max(0, (p.life / p.maxLife) * (p.baseOpacity ?? 0.85));
        if (p.colorStart && p.colorEnd) {
          mat.color.copy(p.colorStart).lerp(p.colorEnd, ageFrac);
        }
      }

      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);

      if (p.billboard) {
        p.mesh.lookAt(cameraPos);
        if (p.zAngle !== undefined) {
          p.zAngle += p.spin * dt;
          p.mesh.rotateZ(p.zAngle);
        }
      } else if (p.bounce) {
        if (p.mesh.geometry === this.gibGeo) {
          p.mesh.lookAt(cameraPos);
          p.mesh.rotateZ(p.spin * (p.maxLife - p.life));
        } else {
          p.mesh.rotation.x += p.spin * dt;
          p.mesh.rotation.y += p.spin * dt;
        }
        if (Math.abs(p.vel.y) > 0.25 || Math.abs(p.vel.x) > 0.25 || Math.abs(p.vel.z) > 0.25) {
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
