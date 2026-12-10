import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { moveAndSlide, raycastBlocks } from '../engine/physics';
import { AABB, JumpPad, Team, Waypoint } from '../engine/types';
import { ArchetypeId, getArchetypeTexture } from '../procgen/sprites';

const enemyTemplates = new Map<ArchetypeId, THREE.Object3D>();
let enemyLoadStarted = false;
const pendingBots = new Set<BotEntity>();

function ensureEnemiesLoaded(): void {
  if (enemyLoadStarted) return;
  enemyLoadStarted = true;
  const loader = new GLTFLoader();
  loader.load(
    './models/enemies.glb?v=20261210_2',
    (gltf) => {
      const ids: ArchetypeId[] = [
        'trooper',
        'shredder',
        'bastion',
        'wraith',
        'gladiator_red',
        'gladiator_blue',
        'gladiator_gold',
      ];
      for (const id of ids) {
        const node = gltf.scene.getObjectByName(`enemy_${id}`);
        if (node) {
          enemyTemplates.set(id, node);
        }
      }
      for (const bot of pendingBots) {
        bot.attach3DModel();
      }
      pendingBots.clear();
    },
    undefined,
    (err) => {
      console.warn('Failed to load enemies.glb, using 2.5D sprite fallback:', err);
    }
  );
}

export class BotEntity {
  public id: string;
  public name: string;
  public archetype: ArchetypeId;
  public team: Team;
  public isBotPlayer: boolean;

  public pos = new THREE.Vector3();
  public vel = new THREE.Vector3();
  public yaw = 0;
  public radius = 0.55;
  public height = 1.9;
  public grounded = false;

  public health = 100;
  public maxHealth = 100;
  public alive = true;
  public respawnTimer = 0;
  public carryingFlag: Team = 'none';

  public kills = 0;
  public deaths = 0;

  public mesh: THREE.Mesh;
  public model3D: THREE.Object3D | null = null;
  private tex: THREE.CanvasTexture;
  private animTimer = 0;
  private attackFlash = 0;
  private painFlash = 0;
  private fireCooldown = 1.0;
  private strafeDir = 1;
  private strafeTimer = 0;
  private currentWaypoint = -1;
  private jumpPadCooldown = 0;

  constructor(
    id: string,
    name: string,
    archetype: ArchetypeId,
    team: Team,
    isBotPlayer: boolean,
    scene: THREE.Scene
  ) {
    this.id = id;
    this.name = name;
    this.archetype = archetype;
    this.team = team;
    this.isBotPlayer = isBotPlayer;

    if (archetype === 'bastion') {
      this.maxHealth = 190;
      this.radius = 0.7;
      this.height = 2.25;
    } else if (archetype === 'shredder') {
      this.maxHealth = 85;
    } else if (archetype === 'wraith') {
      this.maxHealth = 95;
    } else {
      this.maxHealth = 110;
    }
    this.health = this.maxHealth;

    // Clone texture per instance so UV offset/repeat animates independently
    const baseTex = getArchetypeTexture(archetype);
    this.tex = baseTex.clone();
    this.tex.needsUpdate = true;
    this.tex.repeat.set(0.25, 0.2); // 4 cols, 5 rows

    const mat = new THREE.MeshBasicMaterial({
      map: this.tex,
      transparent: true,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
    });
    const scale = archetype === 'bastion' ? 2.4 : 2.05;
    const geo = new THREE.PlaneGeometry(scale, scale);
    this.mesh = new THREE.Mesh(geo, mat);
    this.sceneRef = scene;
    scene.add(this.mesh);

    ensureEnemiesLoaded();
    if (!this.attach3DModel()) {
      pendingBots.add(this);
    }
  }

  private sceneRef: THREE.Scene;

  public attach3DModel(): boolean {
    if (this.model3D) return true;
    const tpl = enemyTemplates.get(this.archetype);
    if (!tpl) return false;
    const clone = tpl.clone();
    clone.visible = this.alive;
    this.model3D = clone;
    this.sceneRef.add(clone);
    this.mesh.visible = false;
    return true;
  }

  spawnAt(pos: THREE.Vector3, yaw = 0): void {
    this.pos.copy(pos);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.health = this.maxHealth;
    this.alive = true;
    this.carryingFlag = 'none';
    this.mesh.visible = !this.model3D;
    if (this.model3D) this.model3D.visible = true;
    this.currentWaypoint = -1;
  }

  takeDamage(amount: number, knockback?: THREE.Vector3): boolean {
    if (!this.alive) return false;
    this.health -= amount;
    this.painFlash = 0.14;
    if (knockback) this.vel.add(knockback);
    if (this.health <= 0) {
      this.health = 0;
      this.alive = false;
      this.deaths++;
      this.respawnTimer = this.isBotPlayer ? 3.0 : 99999;
      this.mesh.visible = false;
      if (this.model3D) this.model3D.visible = false;
      return true;
    }
    return false;
  }

  getCenter(): THREE.Vector3 {
    return new THREE.Vector3(this.pos.x, this.pos.y + this.height * 0.55, this.pos.z);
  }

  getHeadPos(): THREE.Vector3 {
    return new THREE.Vector3(this.pos.x, this.pos.y + this.height * 0.85, this.pos.z);
  }

  updateSprite(cameraPos: THREE.Vector3, dt: number): void {
    if (!this.alive) return;

    this.animTimer += dt;
    if (this.attackFlash > 0) this.attackFlash -= dt;
    if (this.painFlash > 0) this.painFlash -= dt;

    if (this.model3D) {
      this.mesh.visible = false;
      this.model3D.visible = true;
      const moving = Math.hypot(this.vel.x, this.vel.z) > 1.0;
      const hoverBob = this.archetype === 'wraith' ? Math.sin(this.animTimer * 3.5) * 0.14 : moving ? Math.abs(Math.sin(this.animTimer * 9)) * 0.07 : 0;
      this.model3D.position.set(this.pos.x, this.pos.y + hoverBob, this.pos.z);
      this.model3D.rotation.y = this.yaw;
      this.model3D.rotation.z = moving && this.archetype !== 'wraith' ? Math.sin(this.animTimer * 9) * 0.05 : 0;
      const painScale = this.painFlash > 0 ? 1.08 : 1.0;
      this.model3D.scale.setScalar(painScale);
      return;
    }

    this.mesh.position.set(this.pos.x, this.pos.y + this.height * 0.52, this.pos.z);

    // Billboard Y-axis toward camera
    const dx = cameraPos.x - this.pos.x;
    const dz = cameraPos.z - this.pos.z;
    const camAngle = Math.atan2(dx, dz);
    this.mesh.rotation.y = camAngle;

    // 8-way relative angle for 5-row sprite sheet
    let rel = camAngle - this.yaw;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;

    const absRel = Math.abs(rel);
    let row = 0; // front
    if (absRel < 0.4) row = 0;
    else if (absRel < 1.15) row = 1;
    else if (absRel < 2.0) row = 2;
    else if (absRel < 2.75) row = 3;
    else row = 4; // back

    const flipX = rel < 0 ? -1 : 1;

    this.animTimer += dt;
    let col = 0;
    if (this.attackFlash > 0) {
      this.attackFlash -= dt;
      col = 3;
    } else if (Math.hypot(this.vel.x, this.vel.z) > 1.0) {
      col = Math.floor(this.animTimer * 7) % 2 === 0 ? 1 : 2;
    }

    const uStart = col * 0.25;
    const vStart = 1 - (row + 1) * 0.2;
    this.tex.repeat.set(0.25 * flipX, 0.2);
    this.tex.offset.set(flipX < 0 ? uStart + 0.25 : uStart, vStart);

    const mat = this.mesh.material as THREE.MeshBasicMaterial;
    if (this.painFlash > 0) {
      this.painFlash -= dt;
      mat.color.setHex(0xff6666);
    } else {
      mat.color.setHex(0xffffff);
    }
  }

  updateAI(
    dt: number,
    blocks: AABB[],
    jumpPads: JumpPad[],
    waypoints: Waypoint[],
    targets: { pos: THREE.Vector3; team: Team; alive: boolean; id: string }[],
    objectivePos: THREE.Vector3 | null,
    onShoot: (origin: THREE.Vector3, dir: THREE.Vector3, bot: BotEntity) => void
  ): void {
    if (!this.alive) {
      if (this.isBotPlayer) {
        this.respawnTimer -= dt;
      }
      return;
    }

    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.jumpPadCooldown > 0) this.jumpPadCooldown -= dt;
    this.strafeTimer -= dt;
    if (this.strafeTimer <= 0) {
      this.strafeDir = Math.random() < 0.5 ? -1 : 1;
      this.strafeTimer = 0.8 + Math.random() * 1.2;
    }

    // Find nearest visible enemy target
    let bestTarget: { pos: THREE.Vector3; dist: number } | null = null;
    const eye = this.getHeadPos();

    for (const t of targets) {
      if (!t.alive || t.id === this.id) continue;
      if (this.team !== 'none' && t.team === this.team) continue;
      const d = eye.distanceTo(t.pos);
      if (d > 48) continue;
      const dir = t.pos.clone().sub(eye).normalize();
      const hit = raycastBlocks(eye, dir, d, blocks);
      if (!hit || hit.distance >= d - 0.8) {
        if (!bestTarget || d < bestTarget.dist) {
          bestTarget = { pos: t.pos, dist: d };
        }
      }
    }

    const moveSpeed =
      this.archetype === 'shredder'
        ? 11.5
        : this.archetype === 'bastion'
        ? 6.2
        : this.isBotPlayer
        ? 10.5
        : 8.2;

    const wishDir = new THREE.Vector3();

    if (bestTarget && !objectivePos) {
      const toTarget = bestTarget.pos.clone().sub(this.pos);
      toTarget.y = 0;
      const dist = toTarget.length();
      if (dist > 0.01) {
        toTarget.normalize();
        this.yaw = Math.atan2(toTarget.x, toTarget.z);
        const right = new THREE.Vector3(toTarget.z, 0, -toTarget.x);

        if (this.archetype === 'shredder') {
          wishDir.copy(toTarget).addScaledVector(right, this.strafeDir * 0.45);
        } else if (dist > 14) {
          wishDir.copy(toTarget).addScaledVector(right, this.strafeDir * 0.65);
        } else if (dist < 7) {
          wishDir.copy(toTarget).negate().addScaledVector(right, this.strafeDir * 0.8);
        } else {
          wishDir.copy(right).multiplyScalar(this.strafeDir);
        }
      }
    } else if (objectivePos || waypoints.length > 0) {
      const dest = objectivePos ?? this.pickWaypoint(waypoints);
      if (dest) {
        const toDest = dest.clone().sub(this.pos);
        toDest.y = 0;
        if (toDest.length() > 0.2) {
          toDest.normalize();
          wishDir.copy(toDest);
          if (!bestTarget) this.yaw = Math.atan2(toDest.x, toDest.z);
        }
      }
    }

    if (bestTarget) {
      const toTarget = bestTarget.pos.clone().sub(this.pos);
      this.yaw = Math.atan2(toTarget.x, toTarget.z);
      if (this.fireCooldown <= 0) {
        this.attackFlash = 0.15;
        const aimDir = bestTarget.pos
          .clone()
          .add(new THREE.Vector3(0, 0.9, 0))
          .sub(eye)
          .normalize();
        // Slight inaccuracy for fair dodging
        aimDir.x += (Math.random() - 0.5) * 0.06;
        aimDir.y += (Math.random() - 0.5) * 0.05;
        aimDir.z += (Math.random() - 0.5) * 0.06;
        aimDir.normalize();
        onShoot(eye, aimDir, this);
        this.fireCooldown =
          this.archetype === 'bastion'
            ? 0.9
            : this.archetype === 'shredder'
            ? 0.7
            : this.isBotPlayer
            ? 0.85
            : 1.2;
      }
    }

    if (wishDir.lengthSq() > 0) wishDir.normalize();

    if (this.grounded) {
      this.vel.x = THREE.MathUtils.lerp(this.vel.x, wishDir.x * moveSpeed, Math.min(1, dt * 10));
      this.vel.z = THREE.MathUtils.lerp(this.vel.z, wishDir.z * moveSpeed, Math.min(1, dt * 10));
    } else {
      this.vel.x += wishDir.x * 14 * dt;
      this.vel.z += wishDir.z * 14 * dt;
    }

    this.vel.y -= 26 * dt;
    const res = moveAndSlide(this.pos, this.vel, this.radius, this.height, dt, blocks);
    this.grounded = res.grounded;

    // Jump over obstacles if hitting a wall
    if (res.wallNormal && this.grounded) {
      this.vel.y = 10.2;
      this.grounded = false;
    }

    if (this.jumpPadCooldown <= 0) {
      for (const jp of jumpPads) {
        const d = Math.hypot(this.pos.x - jp.position.x, this.pos.z - jp.position.z);
        if (d < jp.radius && Math.abs(this.pos.y - jp.position.y) < 1.8) {
          this.vel.copy(jp.velocity);
          this.grounded = false;
          this.jumpPadCooldown = 0.5;
          break;
        }
      }
    }
  }

  private pickWaypoint(waypoints: Waypoint[]): THREE.Vector3 | null {
    if (waypoints.length === 0) return null;
    if (this.currentWaypoint < 0 || this.currentWaypoint >= waypoints.length) {
      let best = 0;
      let bestD = Infinity;
      for (let i = 0; i < waypoints.length; i++) {
        const d = this.pos.distanceTo(waypoints[i].position);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      this.currentWaypoint = best;
    }

    const wp = waypoints[this.currentWaypoint];
    if (this.pos.distanceTo(wp.position) < 2.6) {
      if (wp.neighbors.length > 0) {
        this.currentWaypoint = wp.neighbors[Math.floor(Math.random() * wp.neighbors.length)];
      } else {
        this.currentWaypoint = Math.floor(Math.random() * waypoints.length);
      }
    }
    return waypoints[this.currentWaypoint].position;
  }

  destroy(scene: THREE.Scene): void {
    pendingBots.delete(this);
    scene.remove(this.mesh);
    if (this.model3D) {
      scene.remove(this.model3D);
      this.model3D = null;
    }
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.tex.dispose();
  }
}
