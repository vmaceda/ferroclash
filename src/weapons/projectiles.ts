import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { raycastBlocks, sphereVsBlocks } from '../engine/physics';
import { soundEngine } from '../engine/audio';
import { AABB, Team } from '../engine/types';
import { ExplosionStyle, GoreSystem } from '../entities/gore';

export type ProjectileKind =
  | 'rocket'
  | 'micro_rocket'
  | 'shard'
  | 'canister'
  | 'prism_orb'
  | 'cleaver'
  | 'cleaver_exp'
  | 'sludge'
  | 'sludge_mega'
  | 'singularity'
  | 'enemy_bolt'
  | 'enemy_mortar';

export interface SpiralParams {
  baseDir: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  angle: number;
  speed: number;
  maxRadius: number;
}

export interface Projectile {
  id: number;
  kind: ProjectileKind;
  ownerId: string;
  ownerTeam: Team;
  weaponLabel: string;
  mesh: THREE.Object3D;
  color: number;
  isTemplateClone: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  radius: number;
  damage: number;
  splashRadius: number;
  gravity: number;
  bouncesLeft: number;
  life: number;
  age: number;
  trailAccum: number;
  light?: THREE.PointLight;
  spiral?: SpiralParams;
  centerPos?: THREE.Vector3;
  forwardSpeed?: number;
  homingTargetId?: string;
}

interface BeamTrail {
  line: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface AcidPool {
  mesh: THREE.Group;
  innerMesh: THREE.Mesh;
  outerMesh: THREE.Mesh;
  pos: THREE.Vector3;
  radius: number;
  life: number;
  ownerId: string;
  ownerTeam: Team;
  tickTimer: number;
  vaporTimer: number;
}

interface ExplosionFlash {
  light: THREE.PointLight;
  sphere: THREE.Mesh;
  coreSphere?: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface LightningArc {
  line: THREE.Line;
  life: number;
  maxLife: number;
}

export interface DamageableTarget {
  id: string;
  team: Team;
  alive: boolean;
  pos: THREE.Vector3;
  center: THREE.Vector3;
  headPos: THREE.Vector3;
  radius: number;
  height: number;
  applyDamage: (
    amount: number,
    knockback: THREE.Vector3,
    ownerId: string,
    weaponLabel: string,
    attackerPos?: THREE.Vector3
  ) => void;
  applyPull?: (velDelta: THREE.Vector3) => void;
}

export class ProjectileSystem {
  public projectiles: Projectile[] = [];
  public onExplosion?: (pos: THREE.Vector3, radius: number, heavy: boolean) => void;

  private beams: BeamTrail[] = [];
  private pools: AcidPool[] = [];
  private flashes: ExplosionFlash[] = [];
  private rings: ShockwaveRing[] = [];
  private lightningArcs: LightningArc[] = [];
  private templates = new Map<ProjectileKind, THREE.Object3D>();
  private activeProjLights = 0;
  private nextId = 1;

  constructor(private scene: THREE.Scene, private gore: GoreSystem) {
    this.loadProjectileModels();
  }

  private loadProjectileModels(): void {
    const loader = new GLTFLoader();
    loader.load(
      './models/projectiles.glb?v=20261210_3',
      (gltf) => {
        const kinds: ProjectileKind[] = [
          'rocket', 'micro_rocket', 'shard', 'canister', 'prism_orb',
          'cleaver', 'cleaver_exp', 'sludge', 'sludge_mega',
          'singularity', 'enemy_bolt',
        ];
        for (const k of kinds) {
          const node = gltf.scene.getObjectByName(`proj_${k}`);
          if (node) {
            this.templates.set(k, node);
          }
        }
      },
      undefined,
      (err) => {
        console.warn('Failed to load projectiles.glb, using primitive fallback:', err);
      }
    );
  }

  spawnProjectile(
    kind: ProjectileKind,
    ownerId: string,
    ownerTeam: Team,
    weaponLabel: string,
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    damageMult = 1.0,
    splashMult = 1.0,
    spiral?: SpiralParams,
    homingTargetId?: string
  ): Projectile {
    let color = 0xff5a1f;
    let size = 0.24;
    let damage = 65 * damageMult;
    let splashRadius = 0;
    let gravity = 0;
    let bouncesLeft = 0;
    let life = 4.2;

    switch (kind) {
      case 'rocket':
        color = 0xff5a1f;
        size = 0.25;
        damage = 82 * damageMult;
        splashRadius = 5.6 * splashMult;
        break;
      case 'micro_rocket':
        color = 0xff7a2f;
        size = 0.16;
        damage = 48 * damageMult;
        splashRadius = 4.0 * splashMult;
        break;
      case 'shard':
        color = 0xfbbf24;
        size = 0.1;
        damage = 16 * damageMult;
        gravity = 6;
        bouncesLeft = 2;
        life = 1.4;
        break;
      case 'canister':
        color = 0xf59e0b;
        size = 0.28;
        damage = 85 * damageMult;
        splashRadius = 6.0 * splashMult;
        gravity = 18;
        break;
      case 'prism_orb':
        color = 0x00e5ff;
        size = 0.44;
        damage = 55 * damageMult;
        splashRadius = 3.8 * splashMult;
        life = 5.0;
        break;
      case 'cleaver':
        color = 0xe2e8f0;
        size = 0.28;
        damage = 52 * damageMult;
        bouncesLeft = 6;
        life = 3.8;
        break;
      case 'cleaver_exp':
        color = 0xf97316;
        size = 0.34;
        damage = 78 * damageMult;
        splashRadius = 5.0 * splashMult;
        life = 3.0;
        break;
      case 'sludge':
        color = 0x4ade80;
        size = 0.22;
        damage = 28 * damageMult;
        gravity = 19;
        life = 3.5;
        break;
      case 'sludge_mega':
        color = 0x22c55e;
        size = 0.42;
        damage = 70 * damageMult;
        splashRadius = 4.8 * splashMult;
        gravity = 19;
        life = 3.5;
        break;
      case 'singularity':
        color = 0xec4899;
        size = 0.56;
        damage = 210 * damageMult;
        splashRadius = 10.2 * splashMult;
        life = 2.6;
        break;
      case 'enemy_bolt':
        color = 0xff3344;
        size = 0.2;
        damage = 14 * damageMult;
        life = 3.0;
        break;
      case 'enemy_mortar':
        color = 0x4ade80;
        size = 0.28;
        damage = 22 * damageMult;
        splashRadius = 3.6 * splashMult;
        gravity = 16;
        life = 3.4;
        break;
    }

    const template = this.templates.get(kind);
    let mesh: THREE.Object3D;
    let isTemplateClone = false;
    if (template) {
      mesh = template.clone();
      const s = kind === 'singularity' ? 1.25 : kind === 'rocket' ? 1.15 : 1.05;
      mesh.scale.setScalar(s);
      isTemplateClone = true;
    } else {
      const geo =
        kind === 'cleaver' || kind === 'cleaver_exp'
          ? new THREE.CylinderGeometry(size, size, 0.06, 10)
          : new THREE.SphereGeometry(size, 8, 8);
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(color).multiplyScalar(1.6),
        toneMapped: false,
      });
      mesh = new THREE.Mesh(geo, mat);
    }
    mesh.position.copy(pos);
    if (vel.lengthSq() > 0.01 && kind !== 'cleaver' && kind !== 'prism_orb' && kind !== 'singularity') {
      mesh.lookAt(pos.clone().add(vel));
    }
    this.scene.add(mesh);

    // Traveling dynamic light for key luminous projectiles (budget capped at 4)
    let light: THREE.PointLight | undefined;
    const wantsLight =
      kind === 'rocket' ||
      kind === 'prism_orb' ||
      kind === 'singularity' ||
      kind === 'canister' ||
      kind === 'sludge_mega';
    if (wantsLight && this.activeProjLights < 4) {
      light = new THREE.PointLight(color, kind === 'singularity' ? 6.0 : 4.2, kind === 'singularity' ? 14 : 10);
      light.position.copy(pos);
      this.scene.add(light);
      this.activeProjLights++;
    }

    const p: Projectile = {
      id: this.nextId++,
      kind,
      ownerId,
      ownerTeam,
      weaponLabel,
      mesh,
      color,
      isTemplateClone,
      pos: pos.clone(),
      vel: vel.clone(),
      radius: size,
      damage,
      splashRadius,
      gravity,
      bouncesLeft,
      life,
      age: 0,
      trailAccum: 0,
      light,
      spiral,
      centerPos: spiral ? pos.clone() : undefined,
      forwardSpeed: spiral ? vel.length() : undefined,
      homingTargetId,
    };
    this.projectiles.push(p);
    return p;
  }

  spawnBeam(start: THREE.Vector3, end: THREE.Vector3, color: number, thickness = 0.08, dualCore = false): void {
    const dist = start.distanceTo(end);
    if (dist < 0.1) return;
    const geo = new THREE.CylinderGeometry(thickness, thickness, dist, 6);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, toneMapped: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(start).lerp(end, 0.5);
    mesh.lookAt(end);
    this.scene.add(mesh);
    this.beams.push({ line: mesh, life: 0.25, maxLife: 0.25 });

    if (dualCore) {
      const innerGeo = new THREE.CylinderGeometry(thickness * 0.42, thickness * 0.42, dist, 6);
      innerGeo.rotateX(Math.PI / 2);
      const innerMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.98, toneMapped: false });
      const innerMesh = new THREE.Mesh(innerGeo, innerMat);
      innerMesh.position.copy(mesh.position);
      innerMesh.lookAt(end);
      this.scene.add(innerMesh);
      this.beams.push({ line: innerMesh, life: 0.22, maxLife: 0.22 });
    }
  }

  spawnElectricArcs(center: THREE.Vector3, color: number, count = 5, radius = 3.2): void {
    for (let a = 0; a < count; a++) {
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      const pts: THREE.Vector3[] = [center.clone()];
      const segments = 5;
      for (let s = 1; s <= segments; s++) {
        const frac = s / segments;
        const p = center.clone().addScaledVector(dir, radius * frac);
        if (s < segments) {
          p.x += (Math.random() - 0.5) * radius * 0.35;
          p.y += (Math.random() - 0.5) * radius * 0.35;
          p.z += (Math.random() - 0.5) * radius * 0.35;
        }
        pts.push(p);
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95 });
      const line = new THREE.Line(geo, mat);
      this.scene.add(line);
      this.lightningArcs.push({ line, life: 0.24, maxLife: 0.24 });
    }
  }

  spawnRepulsorWave(origin: THREE.Vector3, dir: THREE.Vector3): void {
    this.spawnShockwaveRing(origin, 0xa855f7, 9.5, dir, 0.38);
    this.spawnShockwaveRing(origin.clone().addScaledVector(dir, 0.45), 0xf0abfc, 7.0, dir, 0.32);
    this.spawnElectricArcs(origin, 0xc084fc, 5, 3.2);
  }

  fireHitscan(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
    color: number,
    damage: number,
    knockback: number,
    pierce: boolean,
    ownerId: string,
    ownerTeam: Team,
    weaponLabel: string,
    blocks: AABB[],
    targets: DamageableTarget[],
    canTriggerPrismOrb: boolean,
    visualOrigin?: THREE.Vector3
  ): { hitEnemy: boolean; killedEnemy: boolean; headshot: boolean } {
    const wallHit = raycastBlocks(origin, dir, maxDist, blocks);
    const hitDist = wallHit ? wallHit.distance : maxDist;
    const endPoint = origin.clone().addScaledVector(dir, hitDist);
    const beamStart = visualOrigin ?? origin;

    // Check Prism Resonance Orb combo!
    if (canTriggerPrismOrb) {
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const pr = this.projectiles[i];
        if (pr.kind !== 'prism_orb') continue;
        const toOrb = pr.pos.clone().sub(origin);
        const proj = toOrb.dot(dir);
        if (proj > 0 && proj < hitDist) {
          const closest = origin.clone().addScaledVector(dir, proj);
          if (closest.distanceTo(pr.pos) < pr.radius + 0.55) {
            this.spawnBeam(beamStart, pr.pos, 0x00ffff, 0.14, true);
            soundEngine.playResonanceCombo(pr.pos);
            this.detonateExplosion(pr.pos, 11.5, 165, ownerId, ownerTeam, 'RESONANCE COMBO', 0x00ffff, targets);
            this.removeProjectile(i);
            return { hitEnemy: true, killedEnemy: false, headshot: false };
          }
        }
      }
    }

    this.spawnBeam(beamStart, endPoint, color, pierce ? 0.11 : 0.07, true);
    if (pierce && hitDist > 4) {
      for (const frac of [0.15, 0.32, 0.5, 0.68, 0.85]) {
        const ringPos = origin.clone().addScaledVector(dir, hitDist * frac);
        this.spawnShockwaveRing(ringPos, 0xa855f7, 1.45, dir, 0.3);
      }
    }
    if (wallHit) {
      if (pierce) {
        soundEngine.playHitscanImpact('railgun', wallHit.point);
        this.gore.spawnSparkCone(wallHit.point, wallHit.normal, 0xc084fc, 14, 11);
        this.gore.spawnSurfaceDecal(wallHit.point, wallHit.normal, 'rail', 1.35);
        this.spawnShockwaveRing(wallHit.point.clone().addScaledVector(wallHit.normal, 0.05), 0xa855f7, 2.1, wallHit.normal, 0.28);
      } else {
        soundEngine.playHitscanImpact('prism', wallHit.point);
        this.gore.spawnSparkCone(wallHit.point, wallHit.normal, 0x00e5ff, 10, 8);
        this.gore.spawnSurfaceDecal(wallHit.point, wallHit.normal, 'scorch', 0.9);
        this.spawnElectricArcs(wallHit.point, 0x00e5ff, 4, 1.8);
        this.spawnShockwaveRing(wallHit.point.clone().addScaledVector(wallHit.normal, 0.05), 0x00e5ff, 1.3, wallHit.normal, 0.24);
      }
    }

    let hitEnemy = false;
    let killedEnemy = false;
    let headshot = false;

    const sorted = targets
      .filter((t) => t.alive && t.id !== ownerId && (ownerTeam === 'none' || t.team !== ownerTeam))
      .map((t) => ({ t, d: origin.distanceTo(t.center) }))
      .sort((a, b) => a.d - b.d);

    for (const { t } of sorted) {
      const toCenter = t.center.clone().sub(origin);
      const proj = toCenter.dot(dir);
      if (proj < 0 || proj > hitDist) continue;
      const closest = origin.clone().addScaledVector(dir, proj);
      const horizDist = Math.hypot(closest.x - t.center.x, closest.z - t.center.z);
      const vertDist = Math.abs(closest.y - t.center.y);

      if (horizDist <= t.radius + 0.22 && vertDist <= t.height * 0.55) {
        const isHeadshot = closest.y >= t.headPos.y - 0.25;
        const finalDmg = pierce && isHeadshot ? damage * 2.5 : damage;
        const wasAlive = t.alive;
        t.applyDamage(finalDmg, dir.clone().multiplyScalar(knockback), ownerId, weaponLabel, origin);
        this.gore.spawnBloodSpray(closest, isHeadshot ? 14 : 7);
        hitEnemy = true;
        if (pierce && isHeadshot) headshot = true;
        if (wasAlive && !t.alive) killedEnemy = true;
        if (!pierce) break;
      }
    }

    return { hitEnemy, killedEnemy, headshot };
  }

  spawnShockwaveRing(
    pos: THREE.Vector3,
    color: number,
    maxScale = 4.5,
    normal?: THREE.Vector3,
    duration = 0.34
  ): void {
    const geo = new THREE.RingGeometry(0.32, 0.52, 24);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(1.5),
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    if (normal && normal.lengthSq() > 0.01) {
      mesh.lookAt(pos.clone().add(normal));
    } else {
      mesh.rotation.x = -Math.PI / 2;
    }
    this.scene.add(mesh);
    this.rings.push({ mesh, life: duration, maxLife: duration, maxScale });
  }

  detonateExplosion(
    pos: THREE.Vector3,
    radius: number,
    maxDamage: number,
    ownerId: string,
    ownerTeam: Team,
    weaponLabel: string,
    color: number,
    targets: DamageableTarget[],
    surfaceNormal?: THREE.Vector3
  ): void {
    const isResonance = weaponLabel.includes('RESONANCE');
    const isSingularity = weaponLabel.includes('Singularity');
    const isSludge = weaponLabel.includes('Sludge');
    const isHeavyExplosive = weaponLabel.includes('Hydra') || weaponLabel.includes('Canister') || weaponLabel.includes('Cleaver');

    const light = new THREE.PointLight(color, isResonance || isSingularity ? 14 : 11, radius * 3.2);
    light.position.copy(pos);
    this.scene.add(light);

    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 0.24, 12, 12),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(isSingularity ? 0x581c87 : isResonance ? 0xe0f2fe : 0xfef08a).multiplyScalar(1.4),
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        toneMapped: false,
      })
    );
    sphere.position.copy(pos);
    this.scene.add(sphere);

    this.flashes.push({ light, sphere, life: 0.26, maxLife: 0.26 });

    const decalNormal = surfaceNormal ?? new THREE.Vector3(0, 1, 0);
    const style: ExplosionStyle = isResonance
      ? 'resonance'
      : isSingularity
      ? 'singularity'
      : isSludge
      ? 'acid'
      : 'fire';

    this.gore.spawnVolumetricExplosion(pos, radius, style, surfaceNormal);

    if (isResonance) {
      this.spawnShockwaveRing(pos, 0x00e5ff, radius * 1.5, undefined, 0.44);
      this.spawnShockwaveRing(pos, 0xa855f7, radius * 1.25, new THREE.Vector3(0.4, 0.7, 0.4).normalize(), 0.38);
      this.spawnShockwaveRing(pos, 0x38bdf8, radius * 0.95, new THREE.Vector3(-0.5, 0.6, 0.3).normalize(), 0.32);
      this.spawnElectricArcs(pos, 0x00ffff, 7, 5.5);
      this.spawnElectricArcs(pos, 0xa855f7, 5, 4.5);
    } else if (isSingularity) {
      this.spawnShockwaveRing(pos, 0xec4899, radius * 1.4, undefined, 0.48);
      this.spawnShockwaveRing(pos, 0xa855f7, radius * 1.1, new THREE.Vector3(0.3, 0.9, 0.2).normalize(), 0.4);
      this.spawnShockwaveRing(pos, 0xf0abfc, radius * 0.8, new THREE.Vector3(-0.3, 0.85, -0.25).normalize(), 0.34);
      this.spawnElectricArcs(pos, 0xa855f7, 6, 5.2);
    } else if (isSludge) {
      this.spawnShockwaveRing(pos, 0x4ade80, radius * 1.0, surfaceNormal, 0.34);
      if (surfaceNormal) this.gore.spawnSurfaceDecal(pos, decalNormal, 'acid', 1.85);
    } else {
      this.spawnShockwaveRing(pos, color, radius * 1.25, surfaceNormal, 0.36);
      this.spawnShockwaveRing(pos, 0xfef08a, radius * 0.85, undefined, 0.28);
      if (surfaceNormal) this.gore.spawnSurfaceDecal(pos, decalNormal, 'scorch', 2.2);
    }

    this.onExplosion?.(pos, radius, isHeavyExplosive || isResonance || isSingularity);

    for (const t of targets) {
      if (!t.alive) continue;
      const isSelf = t.id === ownerId;
      if (!isSelf && ownerTeam !== 'none' && t.team === ownerTeam) continue;

      const dist = t.center.distanceTo(pos);
      if (dist <= radius) {
        const falloff = Math.max(0.2, 1 - dist / radius);
        const dmg = maxDamage * falloff * (isSelf ? 0.42 : 1.0);
        const dir = t.center.clone().sub(pos);
        if (dir.lengthSq() < 0.001) dir.set(0, 1, 0);
        dir.normalize();
        dir.y = Math.max(dir.y, 0.45);
        dir.normalize();
        const kb = dir.multiplyScalar((isSelf ? 18 : 19) * falloff);
        t.applyDamage(dmg, kb, ownerId, weaponLabel, pos);
      }
    }
  }

  private spawnAcidPool(pos: THREE.Vector3, ownerId: string, ownerTeam: Team): void {
    const group = new THREE.Group();
    const outerMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.5, 0.05, 14),
      new THREE.MeshBasicMaterial({ color: 0x15803d, transparent: true, opacity: 0.75 })
    );
    const innerMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 0.95, 0.07, 12),
      new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.88, toneMapped: false })
    );
    group.add(outerMesh);
    group.add(innerMesh);
    group.position.set(pos.x, Math.max(0.05, pos.y), pos.z);
    this.scene.add(group);
    this.pools.push({
      mesh: group,
      innerMesh,
      outerMesh,
      pos: pos.clone(),
      radius: 1.55,
      life: 5.5,
      ownerId,
      ownerTeam,
      tickTimer: 0,
      vaporTimer: 0.4,
    });
  }

  private removeProjectile(idx: number): void {
    const p = this.projectiles[idx];
    this.scene.remove(p.mesh);
    if (p.light) {
      this.scene.remove(p.light);
      this.activeProjLights = Math.max(0, this.activeProjLights - 1);
    }
    if (!p.isTemplateClone && p.mesh instanceof THREE.Mesh) {
      p.mesh.geometry.dispose();
      (p.mesh.material as THREE.Material).dispose();
    }
    this.projectiles.splice(idx, 1);
  }

  private emitProjectileTrail(p: Projectile, distMoved: number): void {
    p.trailAccum += distMoved;
    const velDir = p.vel.lengthSq() > 0.001 ? p.vel.clone().normalize() : new THREE.Vector3(0, 0, 1);
    const tailPos = p.pos.clone().addScaledVector(velDir, -0.45);

    if (p.kind === 'rocket') {
      const step = 0.42;
      while (p.trailAccum >= step) {
        p.trailAccum -= step;
        this.gore.spawnRocketTrail(tailPos, velDir, false);
      }
    } else if (p.kind === 'micro_rocket') {
      const step = 0.52;
      while (p.trailAccum >= step) {
        p.trailAccum -= step;
        this.gore.spawnRocketTrail(tailPos, velDir, true);
      }
    } else if (p.kind === 'canister') {
      if (p.trailAccum >= 0.7) {
        p.trailAccum = 0;
        this.gore.spawnEnergyTrail(tailPos, 0xf59e0b, 0.55, 0.35, true);
      }
    } else if (p.kind === 'shard') {
      if (p.trailAccum >= 1.15) {
        p.trailAccum = 0;
        this.gore.spawnEnergyTrail(p.pos, 0xfbbf24, 0.25, 0.16);
      }
    } else if (p.kind === 'prism_orb') {
      if (p.trailAccum >= 0.52) {
        p.trailAccum = 0;
        this.gore.spawnEnergyTrail(p.pos, Math.random() < 0.5 ? 0x00e5ff : 0xa855f7, 0.56, 0.32);
      }
    } else if (p.kind === 'cleaver' || p.kind === 'cleaver_exp') {
      if (p.trailAccum >= 0.85) {
        p.trailAccum = 0;
        this.gore.spawnEnergyTrail(tailPos, 0xf97316, p.kind === 'cleaver_exp' ? 0.45 : 0.3, 0.2, p.kind === 'cleaver_exp');
      }
    } else if (p.kind === 'sludge' || p.kind === 'sludge_mega') {
      if (p.trailAccum >= 0.72) {
        p.trailAccum = 0;
        this.gore.spawnEnergyTrail(p.pos, 0x4ade80, p.kind === 'sludge_mega' ? 0.55 : 0.34, 0.28);
      }
    } else if (p.kind === 'singularity') {
      if (p.trailAccum >= 0.42) {
        p.trailAccum = 0;
        this.gore.spawnEnergyTrail(p.pos, Math.random() < 0.5 ? 0xec4899 : 0x7e22ce, 0.78, 0.38);
      }
    } else if (p.kind === 'enemy_bolt') {
      if (p.trailAccum >= 0.95) {
        p.trailAccum = 0;
        this.gore.spawnEnergyTrail(tailPos, 0xff3344, 0.28, 0.16);
      }
    }
  }

  private animateProjectileParts(p: Projectile, dt: number): void {
    const flame = p.mesh.getObjectByName('FlameCone');
    if (flame) {
      const flicker = 0.78 + Math.sin(p.age * 58 + p.id) * 0.28;
      flame.scale.set(0.9 + Math.sin(p.age * 41) * 0.1, 0.9 + Math.cos(p.age * 37) * 0.1, flicker * 1.25);
    }

    if (p.kind === 'cleaver' || p.kind === 'cleaver_exp') {
      const blade = p.mesh.getObjectByName('BladeSpin');
      if (blade) blade.rotation.z += dt * 32;
      else p.mesh.rotation.y += dt * 26;
    } else if (p.kind === 'prism_orb') {
      const rA = p.mesh.getObjectByName('RingA');
      const rB = p.mesh.getObjectByName('RingB');
      if (rA) rA.rotation.y += dt * 7;
      if (rB) rB.rotation.x -= dt * 8;
      p.mesh.rotation.y += dt * 3.5;
    } else if (p.kind === 'singularity') {
      const acc = p.mesh.getObjectByName('AccretionDisk');
      if (acc) acc.rotation.z += dt * 11;
      p.mesh.rotation.y += dt * 4;
      p.mesh.rotation.x += dt * 2.5;
    } else if (p.kind === 'sludge' || p.kind === 'sludge_mega' || p.kind === 'canister') {
      const core = p.mesh.getObjectByName('CoreGlow');
      if (core) {
        core.scale.setScalar(0.92 + Math.sin(p.age * 16 + p.id) * 0.14);
      }
    }
  }

  update(dt: number, blocks: AABB[], targets: DamageableTarget[]): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.age += dt;
      if (p.life <= 0) {
        if (p.kind === 'singularity') {
          soundEngine.playProjectileHit('singularity', p.pos);
          this.detonateExplosion(p.pos, p.splashRadius, p.damage, p.ownerId, p.ownerTeam, p.weaponLabel, 0xec4899, targets);
        }
        this.removeProjectile(i);
        continue;
      }

      if (p.kind === 'singularity') {
        this.gore.pullToward(p.pos, p.splashRadius * 1.4, 28, dt);
        for (const t of targets) {
          if (!t.alive || t.id === p.ownerId) continue;
          if (p.ownerTeam !== 'none' && t.team === p.ownerTeam) continue;
          const d = t.center.distanceTo(p.pos);
          if (d < p.splashRadius * 1.35 && d > 0.5 && t.applyPull) {
            const pullDir = p.pos.clone().sub(t.center).normalize();
            t.applyPull(pullDir.multiplyScalar(22 * dt));
          }
        }
      }

      this.animateProjectileParts(p, dt);

      const prevPos = p.pos.clone();

      // Homing steering toward locked target (Hydra-6 Alt-Fire Lock-On)
      if (p.homingTargetId) {
        const ht = targets.find((t) => t.id === p.homingTargetId && t.alive);
        if (ht) {
          const refPos = p.spiral && p.centerPos ? p.centerPos : p.pos;
          const desiredDir = ht.center.clone().sub(refPos);
          if (desiredDir.lengthSq() > 0.01) {
            desiredDir.normalize();
            const turnRate = Math.min(1, dt * 10.5);
            if (p.spiral) {
              p.spiral.baseDir.lerp(desiredDir, turnRate).normalize();
              p.spiral.right.crossVectors(p.spiral.baseDir, new THREE.Vector3(0, 1, 0));
              if (p.spiral.right.lengthSq() < 1e-4) p.spiral.right.set(1, 0, 0);
              else p.spiral.right.normalize();
              p.spiral.up.crossVectors(p.spiral.right, p.spiral.baseDir).normalize();
            } else {
              const speed = p.vel.length();
              if (speed > 0.1) {
                const curDir = p.vel.clone().divideScalar(speed);
                curDir.lerp(desiredDir, turnRate).normalize();
                p.vel.copy(curDir.multiplyScalar(speed));
              }
            }
          }
        }
      }

      if (p.spiral && p.centerPos && p.forwardSpeed) {
        // True spiral corkscrew flight along baseDir (Hydra-6 Salvo)
        p.centerPos.addScaledVector(p.spiral.baseDir, p.forwardSpeed * dt);
        const ang = p.spiral.angle + p.age * p.spiral.speed;
        const rad = p.spiral.maxRadius * Math.min(1, p.age / 0.25);
        p.pos
          .copy(p.centerPos)
          .addScaledVector(p.spiral.right, Math.cos(ang) * rad)
          .addScaledVector(p.spiral.up, Math.sin(ang) * rad);
        p.vel.copy(p.pos).sub(prevPos).divideScalar(Math.max(1e-4, dt));
      } else {
        p.vel.y -= p.gravity * dt;
        p.pos.addScaledVector(p.vel, dt);
      }

      const distMoved = p.pos.distanceTo(prevPos);
      p.mesh.position.copy(p.pos);
      if (p.light) p.light.position.copy(p.pos);

      if (p.vel.lengthSq() > 0.1 && p.kind !== 'cleaver' && p.kind !== 'prism_orb' && p.kind !== 'singularity' && p.kind !== 'sludge' && p.kind !== 'sludge_mega') {
        p.mesh.lookAt(p.pos.clone().add(p.vel));
      }

      this.emitProjectileTrail(p, distMoved);

      // Check target direct hit
      let hitTarget = false;
      for (const t of targets) {
        if (!t.alive || t.id === p.ownerId) continue;
        if (p.ownerTeam !== 'none' && t.team === p.ownerTeam) continue;

        const horiz = Math.hypot(p.pos.x - t.center.x, p.pos.z - t.center.z);
        const vert = Math.abs(p.pos.y - t.center.y);
        if (horiz <= t.radius + p.radius && vert <= t.height * 0.55 + p.radius) {
          if (p.splashRadius > 0) {
            soundEngine.playProjectileHit(p.kind, p.pos);
            this.detonateExplosion(
              p.pos,
              p.splashRadius,
              p.damage,
              p.ownerId,
              p.ownerTeam,
              p.weaponLabel,
              p.color,
              targets
            );
          } else {
            soundEngine.playProjectileHit(p.kind, p.pos);
            const kb = p.vel.clone().normalize().multiplyScalar(8);
            t.applyDamage(p.damage, kb, p.ownerId, p.weaponLabel, p.pos);
            this.gore.spawnBloodSpray(p.pos, 8);
          }
          hitTarget = true;
          break;
        }
      }
      if (hitTarget) {
        this.removeProjectile(i);
        continue;
      }

      // Check world collision
      const col = sphereVsBlocks(p.pos, p.radius, blocks);
      if (col) {
        if (p.bouncesLeft > 0) {
          p.pos.addScaledVector(col.normal, col.penetration + 0.02);
          p.vel.reflect(col.normal);
          if (p.kind === 'shard') p.vel.multiplyScalar(0.85);
          if (p.kind !== 'cleaver') {
            p.mesh.lookAt(p.pos.clone().add(p.vel));
          }
          p.bouncesLeft--;
          soundEngine.playRicochet(p.kind, p.pos);
          if (p.kind === 'cleaver') {
            this.gore.spawnSparkCone(p.pos, col.normal, 0xf97316, 10, 11);
            this.gore.spawnSparkCone(p.pos, col.normal, 0xfef08a, 4, 9);
            this.gore.spawnSurfaceDecal(p.pos, col.normal, 'gouge', 1.1);
          } else {
            this.gore.spawnSparkCone(p.pos, col.normal, 0xfbbf24, 9, 12);
            this.gore.spawnSurfaceDecal(p.pos, col.normal, 'scorch', 0.65);
          }
        } else {
          if (p.kind === 'canister') {
            soundEngine.playProjectileHit('canister', p.pos);
            this.detonateExplosion(p.pos, p.splashRadius, p.damage, p.ownerId, p.ownerTeam, p.weaponLabel, 0xf59e0b, targets, col.normal);
            for (let s = 0; s < 12; s++) {
              const sDir = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.6 + 0.1, Math.random() - 0.5).normalize();
              this.spawnProjectile('shard', p.ownerId, p.ownerTeam, p.weaponLabel, p.pos.clone().addScaledVector(col.normal, 0.3), sDir.multiplyScalar(32));
            }
          } else if (p.kind === 'sludge') {
            soundEngine.playProjectileHit('sludge', p.pos);
            this.gore.spawnSparkCone(p.pos, col.normal, 0x4ade80, 8, 7);
            this.gore.spawnSurfaceDecal(p.pos, col.normal, 'acid', 1.1);
            this.spawnAcidPool(p.pos, p.ownerId, p.ownerTeam);
          } else if (p.kind === 'sludge_mega') {
            soundEngine.playProjectileHit('sludge_mega', p.pos);
            this.detonateExplosion(p.pos, p.splashRadius, p.damage, p.ownerId, p.ownerTeam, p.weaponLabel, 0x22c55e, targets, col.normal);
            for (let s = 0; s < 5; s++) {
              const off = new THREE.Vector3((Math.random() - 0.5) * 4, 0.1, (Math.random() - 0.5) * 4);
              this.spawnAcidPool(p.pos.clone().add(off), p.ownerId, p.ownerTeam);
            }
          } else if (p.splashRadius > 0) {
            soundEngine.playProjectileHit(p.kind, p.pos);
            this.detonateExplosion(
              p.pos,
              p.splashRadius,
              p.damage,
              p.ownerId,
              p.ownerTeam,
              p.weaponLabel,
              p.color,
              targets,
              col.normal
            );
          } else {
            soundEngine.playProjectileHit(p.kind, p.pos);
            this.gore.spawnSparkCone(p.pos, col.normal, p.color, 7, 7);
          }
          this.removeProjectile(i);
        }
      }
    }

    // Update acid pools
    for (let i = this.pools.length - 1; i >= 0; i--) {
      const pool = this.pools[i];
      pool.life -= dt;
      pool.tickTimer -= dt;
      pool.vaporTimer -= dt;
      if (pool.life <= 0) {
        this.scene.remove(pool.mesh);
        pool.innerMesh.geometry.dispose();
        (pool.innerMesh.material as THREE.Material).dispose();
        pool.outerMesh.geometry.dispose();
        (pool.outerMesh.material as THREE.Material).dispose();
        this.pools.splice(i, 1);
        continue;
      }
      const pulse = 0.92 + Math.sin(pool.life * 8) * 0.08;
      pool.innerMesh.scale.set(pulse, 1, pulse);
      if (pool.vaporTimer <= 0) {
        pool.vaporTimer = 0.65;
        this.gore.spawnSmokePlume(pool.pos, 0x4ade80, 1, 1.6);
      }
      if (pool.tickTimer <= 0) {
        pool.tickTimer = 0.35;
        for (const t of targets) {
          if (!t.alive || t.id === pool.ownerId) continue;
          if (pool.ownerTeam !== 'none' && t.team === pool.ownerTeam) continue;
          if (t.pos.distanceTo(pool.pos) < pool.radius + t.radius) {
            t.applyDamage(9, new THREE.Vector3(0, 1, 0), pool.ownerId, 'Caustic Sludge', pool.pos);
          }
        }
      }
    }

    // Update beam trails
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.scene.remove(b.line);
        b.line.geometry.dispose();
        (b.line.material as THREE.Material).dispose();
        this.beams.splice(i, 1);
      } else {
        (b.line.material as THREE.MeshBasicMaterial).opacity = b.life / b.maxLife;
      }
    }

    // Update explosion flashes
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.scene.remove(f.light);
        this.scene.remove(f.sphere);
        f.sphere.geometry.dispose();
        (f.sphere.material as THREE.Material).dispose();
        this.flashes.splice(i, 1);
      } else {
        const t = f.life / f.maxLife;
        f.light.intensity = 12 * t;
        f.sphere.scale.setScalar(1 + (1 - t) * 2.4);
        (f.sphere.material as THREE.MeshBasicMaterial).opacity = t * 0.72;
      }
    }

    // Update expanding shockwave rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        r.mesh.geometry.dispose();
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
      } else {
        const prog = 1 - r.life / r.maxLife;
        r.mesh.scale.setScalar(0.5 + prog * r.maxScale);
        (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - prog) * 0.88;
      }
    }

    // Update lightning arcs
    for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
      const a = this.lightningArcs[i];
      a.life -= dt;
      if (a.life <= 0) {
        this.scene.remove(a.line);
        a.line.geometry.dispose();
        (a.line.material as THREE.Material).dispose();
        this.lightningArcs.splice(i, 1);
      } else {
        (a.line.material as THREE.LineBasicMaterial).opacity = a.life / a.maxLife;
      }
    }
  }

  clear(): void {
    soundEngine.stopAllProjectileLoops();
    for (const p of this.projectiles) {
      this.scene.remove(p.mesh);
      if (p.light) this.scene.remove(p.light);
      if (!p.isTemplateClone && p.mesh instanceof THREE.Mesh) {
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
      }
    }
    this.activeProjLights = 0;
    for (const b of this.beams) {
      this.scene.remove(b.line);
      b.line.geometry.dispose();
      (b.line.material as THREE.Material).dispose();
    }
    for (const p of this.pools) {
      this.scene.remove(p.mesh);
      p.innerMesh.geometry.dispose();
      (p.innerMesh.material as THREE.Material).dispose();
      p.outerMesh.geometry.dispose();
      (p.outerMesh.material as THREE.Material).dispose();
    }
    for (const f of this.flashes) {
      this.scene.remove(f.light);
      this.scene.remove(f.sphere);
      f.sphere.geometry.dispose();
      (f.sphere.material as THREE.Material).dispose();
    }
    for (const r of this.rings) {
      this.scene.remove(r.mesh);
      r.mesh.geometry.dispose();
      (r.mesh.material as THREE.Material).dispose();
    }
    for (const a of this.lightningArcs) {
      this.scene.remove(a.line);
      a.line.geometry.dispose();
      (a.line.material as THREE.Material).dispose();
    }
    this.projectiles = [];
    this.beams = [];
    this.pools = [];
    this.flashes = [];
    this.rings = [];
    this.lightningArcs = [];
  }
}
