import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { createPomMaterial } from '../engine/pomMaterial';
import { moveAndSlide, raycastBlocks } from '../engine/physics';
import { AABB, HazardPit, JumpPad, Team, Waypoint } from '../engine/types';
import { ArchetypeId, getArchetypeTexture } from '../procgen/sprites';

export type BotAnimState = 'idle' | 'run' | 'attack' | 'hit' | 'death';
export type BotAttackKind =
  | 'trooper_burst'
  | 'shredder_slash'
  | 'bastion_flak'
  | 'bastion_mortar'
  | 'wraith_rail'
  | 'gladiator_shotgun';

const enemyTemplates = new Map<ArchetypeId, THREE.Object3D>();
const enemyClips = new Map<string, THREE.AnimationClip>();
const enemyPbrMaterials = new Map<ArchetypeId, THREE.MeshStandardMaterial>();

function getBotAccentHex(id: ArchetypeId): number {
  switch (id) {
    case 'trooper':
      return 0x22d3ee;
    case 'shredder':
      return 0xff5511;
    case 'bastion':
      return 0x4ade80;
    case 'wraith':
      return 0xa855f7;
    case 'gladiator_blue':
      return 0x38bdf8;
    case 'gladiator_gold':
      return 0xfde047;
    default:
      return 0xff3b1f;
  }
}

let sharedBotFlashTex: THREE.CanvasTexture | null = null;
function getBotFlashTexture(): THREE.CanvasTexture {
  if (sharedBotFlashTex) return sharedBotFlashTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.35, 'rgba(255,255,255,0.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  sharedBotFlashTex = new THREE.CanvasTexture(c);
  sharedBotFlashTex.colorSpace = THREE.SRGBColorSpace;
  return sharedBotFlashTex;
}

function getEnemyPbrMaterial(id: ArchetypeId): THREE.MeshStandardMaterial {
  const cached = enemyPbrMaterials.get(id);
  if (cached) return cached;

  const base = `./textures/enemies/${id}`;
  const v = '?v=20261214_1';
  const mat = createPomMaterial({
    albedoUrl: `${base}/albedo.png${v}`,
    normalUrl: `${base}/normal.png${v}`,
    ormUrl: `${base}/orm.png${v}`,
    depthUrl: `${base}/depth.png${v}`,
    emissiveUrl: `${base}/emissive.png${v}`,
    flipY: false,
    pomScale: 0.008,
    pomClamp: 0.0055,
    aoMapIntensity: 0.75,
    roughness: 0.9,
    metalness: 0.82,
    emissiveIntensity: 1.75,
  });

  enemyPbrMaterials.set(id, mat);
  return mat;
}

let enemyLoadStarted = false;
const pendingBots = new Set<BotEntity>();

function ensureEnemiesLoaded(): void {
  if (enemyLoadStarted) return;
  enemyLoadStarted = true;
  const ids: ArchetypeId[] = [
    'trooper',
    'shredder',
    'bastion',
    'wraith',
    'gladiator_red',
    'gladiator_blue',
    'gladiator_gold',
  ];
  // Pre-warm all 7 enemy PBR texture sets in parallel with GLB download
  for (const id of ids) {
    getEnemyPbrMaterial(id);
  }
  const loader = new GLTFLoader();
  loader.load(
    './models/enemies.glb?v=20261214_5',
    (gltf) => {
      for (const clip of gltf.animations) {
        if (clip.name) {
          enemyClips.set(clip.name, clip);
        }
      }
      for (const id of ids) {
        const node = gltf.scene.getObjectByName(`enemy_${id}`);
        if (node) {
          const mat = getEnemyPbrMaterial(id);
          node.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              const m = child as THREE.Mesh;
              m.material = mat;
              m.frustumCulled = false;
              m.castShadow = true;
              m.receiveShadow = true;
            }
          });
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
  private attackFlashSprite: THREE.Sprite;
  private attackFlashMat: THREE.SpriteMaterial;
  public lastOverkill = 0;
  public deathCorpseTimer = 0;
  private mixer: THREE.AnimationMixer | null = null;
  private animActions = new Map<BotAnimState, THREE.AnimationAction>();
  private currentAnim: BotAnimState | null = null;
  public isBoss = false;
  public bossPhase2 = false;
  public bossName = '';
  public visualScale = 1;
  public lastDamagerId: string | null = null;
  public lastDamagerTime = 0;
  public isStuck = false;
  private stuckTimer = 0;
  private lastCheckPos = new THREE.Vector3();
  private losTimer = Math.random() * 0.1;
  private cachedTargetId: string | null = null;
  private bossLight: THREE.PointLight | null = null;
  private tex: THREE.CanvasTexture;
  private animTimer = 0;
  private attackFlash = 0;
  private painFlash = 0;
  private fireCooldown = 1.0;
  private burstRemaining = 0;
  private burstTimer = 0;
  private leapCooldown = 0;
  private bastionShotCount = 0;
  private telegraphTimer = 0;
  private telegraphTargetPos = new THREE.Vector3();
  private laserLine: THREE.Line | null = null;
  private strafeDir = 1;
  private strafeTimer = 0;
  private currentWaypoint = -1;
  private jumpPadCooldown = 0;
  private jumpPadAirLockTimer = 0;
  private pathCacheGoalIdx = -1;
  private pathCacheNextIdx = -1;
  private pathCacheTimer = 0;
  private wallSlideTimer = 0;
  private wallSlideSign = 1;
  private _tmpChest = new THREE.Vector3();
  private _tmpToTarget = new THREE.Vector3();
  private _tmpRight = new THREE.Vector3();
  private _tmpWish = new THREE.Vector3();
  public isRemoteHuman = false;
  public netTargetPos = new THREE.Vector3();
  public netTargetYaw = 0;
  private callsignSprite: THREE.Sprite | null = null;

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

    this.attackFlashMat = new THREE.SpriteMaterial({
      map: getBotFlashTexture(),
      color: getBotAccentHex(archetype),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.attackFlashSprite = new THREE.Sprite(this.attackFlashMat);
    this.attackFlashSprite.visible = false;
    scene.add(this.attackFlashSprite);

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
    const clone = SkeletonUtils.clone(tpl);
    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.frustumCulled = false;
      }
    });
    clone.visible = this.alive || this.deathCorpseTimer > 0;
    this.model3D = clone;
    this.sceneRef.add(clone);
    this.mesh.visible = false;

    this.mixer = new THREE.AnimationMixer(clone);
    const states: BotAnimState[] = ['idle', 'run', 'attack', 'hit', 'death'];
    for (const st of states) {
      const clip = enemyClips.get(`${this.archetype}_${st}`);
      if (clip) {
        const act = this.mixer.clipAction(clip);
        if (st === 'attack' || st === 'hit' || st === 'death') {
          act.setLoop(THREE.LoopOnce, 1);
          act.clampWhenFinished = true;
        } else {
          act.setLoop(THREE.LoopRepeat, Infinity);
        }
        this.animActions.set(st, act);
      }
    }
    if (this.alive) {
      this.playAnimation('idle', true);
    }
    return true;
  }

  public playAnimation(state: BotAnimState, forceRestart = false): void {
    if (!this.mixer) return;
    if (this.currentAnim === state && !forceRestart) return;
    const next = this.animActions.get(state);
    if (!next) return;
    const prev = this.currentAnim ? this.animActions.get(this.currentAnim) : undefined;
    if (prev && prev !== next) {
      prev.fadeOut(0.12);
    }
    next.reset().fadeIn(0.12).play();
    this.currentAnim = state;
  }

  public triggerDeath(gibbed: boolean): void {
    if (gibbed) {
      this.deathCorpseTimer = 0;
      if (this.model3D) this.model3D.visible = false;
    } else {
      this.deathCorpseTimer = 1.6;
      if (this.model3D) {
        this.model3D.visible = true;
        this.playAnimation('death', true);
      }
    }
  }

  configureAsBoss(title: string, stageNumber: number): void {
    this.isBoss = true;
    this.bossPhase2 = false;
    this.bossName = title;
    this.visualScale = 1.55;
    this.maxHealth = 450 + stageNumber * 80;
    this.health = this.maxHealth;
    this.radius = 0.92;
    this.height = 3.1;
    if (!this.bossLight) {
      this.bossLight = new THREE.PointLight(getBotAccentHex(this.archetype), 4.2, 13);
      this.sceneRef.add(this.bossLight);
    }
  }

  spawnAt(pos: THREE.Vector3, yaw = 0): void {
    this.pos.copy(pos);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.health = this.maxHealth;
    this.lastOverkill = 0;
    this.deathCorpseTimer = 0;
    this.burstRemaining = 0;
    this.telegraphTimer = 0;
    this.lastDamagerId = null;
    this.lastDamagerTime = 0;
    this.isStuck = false;
    this.stuckTimer = 0;
    this.lastCheckPos.copy(pos);
    if (this.laserLine) this.laserLine.visible = false;
    this.alive = true;
    this.carryingFlag = 'none';
    this.mesh.visible = !this.model3D;
    if (this.model3D) {
      this.model3D.visible = true;
      this.playAnimation('idle', true);
    }
    this.currentWaypoint = -1;
  }

  takeDamage(amount: number, knockback?: THREE.Vector3, attackerId?: string): boolean {
    if (!this.alive) return false;
    if (attackerId && attackerId !== this.id) {
      this.lastDamagerId = attackerId;
      this.lastDamagerTime = performance.now();
    }
    this.health -= amount;
    this.painFlash = 0.24;
    if (knockback) this.vel.add(knockback);
    if (this.isBoss && !this.bossPhase2 && this.health > 0 && this.health <= this.maxHealth * 0.5) {
      this.bossPhase2 = true;
      this.painFlash = 0.45;
    }
    if (this.health <= 0) {
      this.lastOverkill = Math.max(0, -this.health);
      this.health = 0;
      this.alive = false;
      this.deaths++;
      this.burstRemaining = 0;
      this.telegraphTimer = 0;
      if (this.laserLine) this.laserLine.visible = false;
      if (this.bossLight) this.bossLight.visible = false;
      this.respawnTimer = this.isBotPlayer ? 2.2 : 99999;
      this.mesh.visible = false;
      return true;
    }
    this.playAnimation('hit', true);
    return false;
  }

  getCenter(): THREE.Vector3 {
    return new THREE.Vector3(this.pos.x, this.pos.y + this.height * 0.55, this.pos.z);
  }

  getHeadPos(): THREE.Vector3 {
    return new THREE.Vector3(this.pos.x, this.pos.y + this.height * 0.85, this.pos.z);
  }

  setCallsign(label: string, team: Team): void {
    this.isRemoteHuman = true;
    this.name = label;
    this.team = team;
    if (this.callsignSprite) {
      this.sceneRef.remove(this.callsignSprite);
      (this.callsignSprite.material as THREE.SpriteMaterial).map?.dispose();
      (this.callsignSprite.material as THREE.SpriteMaterial).dispose();
    }
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 48;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = 'rgba(10, 14, 22, 0.72)';
    ctx.fillRect(4, 4, 248, 40);
    ctx.strokeStyle = team === 'red' ? '#ff5a1f' : team === 'blue' ? '#38bdf8' : '#facc15';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, 248, 40);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label.slice(0, 14), 128, 25);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
    this.callsignSprite = new THREE.Sprite(mat);
    this.callsignSprite.scale.set(2.2, 0.42, 1);
    this.sceneRef.add(this.callsignSprite);
  }

  triggerRemoteAttack(): void {
    this.attackFlash = 0.25;
    this.playAnimation('attack', true);
  }

  stepRemoteInterpolation(dt: number): void {
    const prevX = this.pos.x;
    const prevZ = this.pos.z;
    const alpha = Math.min(1, dt * 16);
    this.pos.lerp(this.netTargetPos, alpha);
    const invDt = Math.max(1e-3, dt);
    this.vel.set((this.pos.x - prevX) / invDt, 0, (this.pos.z - prevZ) / invDt);
    let dy = this.netTargetYaw - this.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    this.yaw += dy * alpha;
  }

  updateSprite(cameraPos: THREE.Vector3, dt: number): void {
    if (!this.alive) {
      this.attackFlashSprite.visible = false;
      if (this.callsignSprite) this.callsignSprite.visible = false;
      if (this.laserLine) this.laserLine.visible = false;
      if (this.bossLight) this.bossLight.visible = false;
      if (this.deathCorpseTimer > 0 && this.model3D) {
        this.deathCorpseTimer -= dt;
        this.mixer?.update(dt);
        if (this.deathCorpseTimer <= 0) {
          this.model3D.visible = false;
        }
      }
      return;
    }

    if (this.callsignSprite) {
      this.callsignSprite.visible = true;
      this.callsignSprite.position.set(this.pos.x, this.pos.y + this.height + 0.65, this.pos.z);
    }
    if (this.bossLight) {
      this.bossLight.visible = true;
      this.bossLight.position.set(this.pos.x, this.pos.y + this.height * 0.7, this.pos.z);
    }

    this.animTimer += dt;
    if (this.attackFlash > 0) this.attackFlash -= dt;
    if (this.painFlash > 0) this.painFlash -= dt;

    if (this.model3D) {
      this.mesh.visible = false;
      this.model3D.visible = true;
      this.model3D.position.set(this.pos.x, this.pos.y, this.pos.z);
      this.model3D.rotation.y = this.yaw;
      const p = this.painFlash > 0 ? 1.0 + Math.sin(this.painFlash * 42) * 0.045 : 1.0;
      const s = this.visualScale;
      this.model3D.scale.set(s * p, s / p, s * p);

      if (this.attackFlash > 0.14) {
        const fwdX = Math.sin(this.yaw);
        const fwdZ = Math.cos(this.yaw);
        const muzzleY = this.pos.y + (this.archetype === 'bastion' ? 1.45 : this.archetype === 'shredder' ? 0.95 : 1.25) * s;
        this.attackFlashSprite.visible = true;
        this.attackFlashSprite.position.set(this.pos.x + fwdX * 0.72 * s, muzzleY, this.pos.z + fwdZ * 0.72 * s);
        const fs = (this.archetype === 'bastion' ? 1.15 : 0.78) * s * Math.min(1, (this.attackFlash - 0.14) * 5.5);
        this.attackFlashSprite.scale.set(fs, fs, 1);
        this.attackFlashMat.opacity = Math.min(0.95, (this.attackFlash - 0.14) * 4.5);
      } else {
        this.attackFlashSprite.visible = false;
      }

      const moving = Math.hypot(this.vel.x, this.vel.z) > 0.8;
      if (this.painFlash > 0) {
        this.playAnimation('hit');
      } else if (this.attackFlash > 0) {
        this.playAnimation('attack');
      } else if (moving) {
        this.playAnimation('run');
      } else {
        this.playAnimation('idle');
      }
      this.mixer?.update(dt);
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
    onShoot: (origin: THREE.Vector3, dir: THREE.Vector3, bot: BotEntity, kind: BotAttackKind) => void,
    gravity = 26,
    skillMult = 1.0,
    hazardPits: HazardPit[] = []
  ): void {
    if (!this.alive) {
      if (this.isBotPlayer) {
        this.respawnTimer -= dt;
      }
      return;
    }

    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.leapCooldown > 0) this.leapCooldown -= dt;
    if (this.jumpPadCooldown > 0) this.jumpPadCooldown -= dt;
    if (this.jumpPadAirLockTimer > 0) this.jumpPadAirLockTimer -= dt;
    if (this.pathCacheTimer > 0) this.pathCacheTimer -= dt;
    if (this.wallSlideTimer > 0) this.wallSlideTimer -= dt;

    // Stuck watchdog: if bot hasn't moved >= 1.2m in 6.0s, flag for recovery & hop
    if (this.pos.distanceToSquared(this.lastCheckPos) >= 1.44) {
      this.lastCheckPos.copy(this.pos);
      this.stuckTimer = 0;
    } else {
      this.stuckTimer += dt;
      if (this.stuckTimer >= 6.0) {
        this.stuckTimer = 0;
        this.isStuck = true;
        this.currentWaypoint = -1;
        if (this.grounded) {
          this.vel.y = 8.0;
          this.grounded = false;
        }
      }
    }
    this.strafeTimer -= dt;
    if (this.strafeTimer <= 0) {
      this.strafeDir = Math.random() < 0.5 ? -1 : 1;
      this.strafeTimer = 0.8 + Math.random() * 1.2;
    }

    // Staggered 10Hz LOS scan (reduces raycastBlocks calls by ~85% without hurting reaction)
    let bestTarget: { pos: THREE.Vector3; dist: number } | null = null;
    const eye = this.getHeadPos();
    this.losTimer -= dt;
    if (this.losTimer <= 0) {
      this.losTimer = 0.1;
      let bestId: string | null = null;
      let bestD = Infinity;
      for (const t of targets) {
        if (!t.alive || t.id === this.id) continue;
        if (this.team !== 'none' && t.team === this.team) continue;
        this._tmpChest.set(t.pos.x, t.pos.y + 1.0, t.pos.z);
        const d = eye.distanceTo(this._tmpChest);
        if (d > 56 || d >= bestD) continue;
        const dir = this._tmpChest.sub(eye).normalize();
        const hit = raycastBlocks(eye, dir, d, blocks);
        if (!hit || hit.distance >= d - 0.8) {
          bestD = d;
          bestId = t.id;
          bestTarget = { pos: t.pos, dist: d };
        }
      }
      this.cachedTargetId = bestId;
    } else if (this.cachedTargetId) {
      const cached = targets.find((t) => t.id === this.cachedTargetId && t.alive);
      if (cached) {
        const d = eye.distanceTo(cached.pos);
        if (d <= 60) bestTarget = { pos: cached.pos, dist: d };
        else this.cachedTargetId = null;
      } else {
        this.cachedTargetId = null;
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

    const wishDir = this._tmpWish.set(0, 0, 0);

    if (bestTarget && !objectivePos) {
      const toTarget = this._tmpToTarget.copy(bestTarget.pos).sub(this.pos);
      toTarget.y = 0;
      const dist = toTarget.length();
      if (dist > 0.01) {
        toTarget.normalize();
        this.yaw = Math.atan2(toTarget.x, toTarget.z);
        const right = this._tmpRight.set(toTarget.z, 0, -toTarget.x);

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
      const dest = objectivePos
        ? this.pickWaypointToward(waypoints, objectivePos, blocks, hazardPits)
        : this.pickWaypoint(waypoints);
      if (dest) {
        const toDest = dest.clone().sub(this.pos);
        toDest.y = 0;
        if (toDest.length() > 0.2) {
          toDest.normalize();
          wishDir.copy(toDest);
          if (bestTarget && bestTarget.dist < 16 && this.carryingFlag === 'none') {
            const right = new THREE.Vector3(toDest.z, 0, -toDest.x);
            const strafed = wishDir.clone().addScaledVector(right, this.strafeDir * 0.42).normalize();
            if (this.isPointSafe(this.pos.x + strafed.x * 2.2, this.pos.y, this.pos.z + strafed.z * 2.2, blocks, hazardPits)) {
              wishDir.copy(strafed);
            }
          }
          if (!bestTarget) this.yaw = Math.atan2(toDest.x, toDest.z);
        }
      }
    }

    if (bestTarget) {
      const toTarget = bestTarget.pos.clone().sub(this.pos);
      this.yaw = Math.atan2(toTarget.x, toTarget.z);
      const targetCenter = bestTarget.pos.clone().add(new THREE.Vector3(0, 0.9, 0));

      // Shredder Fiend leap rush in close-mid range
      if (
        this.archetype === 'shredder' &&
        this.grounded &&
        this.leapCooldown <= 0 &&
        bestTarget.dist > 3.5 &&
        bestTarget.dist < 14
      ) {
        const horiz = new THREE.Vector3(toTarget.x, 0, toTarget.z).normalize();
        this.vel.x = horiz.x * 16;
        this.vel.z = horiz.z * 16;
        this.vel.y = 8.4;
        this.grounded = false;
        this.leapCooldown = this.isBoss ? 1.8 : 2.6;
      }

      // Wraith telegraphed violet targeting laser
      if (this.archetype === 'wraith' && this.telegraphTimer > 0) {
        this.telegraphTimer -= dt;
        this.telegraphTargetPos.lerp(targetCenter, Math.min(1, dt * 6));
        if (!this.laserLine) {
          const lineGeo = new THREE.BufferGeometry().setFromPoints([eye, this.telegraphTargetPos]);
          const lineMat = new THREE.LineBasicMaterial({ color: 0xc084fc, transparent: true, opacity: 0.85 });
          this.laserLine = new THREE.Line(lineGeo, lineMat);
          this.sceneRef.add(this.laserLine);
        } else {
          this.laserLine.geometry.setFromPoints([eye, this.telegraphTargetPos]);
          this.laserLine.visible = true;
        }
        if (this.telegraphTimer <= 0) {
          this.laserLine.visible = false;
          this.attackFlash = 0.38;
          this.playAnimation('attack', true);
          const aimDir = this.telegraphTargetPos.clone().sub(eye).normalize();
          onShoot(eye, aimDir, this, 'wraith_rail');
          this.fireCooldown = (this.bossPhase2 ? 1.05 : 1.55) / skillMult;
        }
      } else if (this.burstRemaining > 0) {
        this.burstTimer -= dt;
        if (this.burstTimer <= 0) {
          this.burstRemaining--;
          this.burstTimer = 0.11;
          this.attackFlash = 0.25;
          const aimDir = targetCenter.clone().sub(eye).normalize();
          aimDir.x += (Math.random() - 0.5) * 0.05;
          aimDir.y += (Math.random() - 0.5) * 0.04;
          aimDir.z += (Math.random() - 0.5) * 0.05;
          aimDir.normalize();
          onShoot(eye, aimDir, this, 'trooper_burst');
        }
      } else if (this.fireCooldown <= 0) {
        if (this.archetype === 'wraith') {
          this.telegraphTargetPos.copy(targetCenter);
          this.telegraphTimer = this.isBoss ? 0.42 : 0.55;
        } else {
          this.attackFlash = 0.34;
          this.playAnimation('attack', true);
          const aimDir = targetCenter.clone().sub(eye).normalize();
          aimDir.x += (Math.random() - 0.5) * 0.06;
          aimDir.y += (Math.random() - 0.5) * 0.05;
          aimDir.z += (Math.random() - 0.5) * 0.06;
          aimDir.normalize();

          const phaseSpeed = this.isBoss && this.bossPhase2 ? 0.72 : 1.0;
          if (this.archetype === 'trooper') {
            onShoot(eye, aimDir, this, 'trooper_burst');
            this.burstRemaining = 2;
            this.burstTimer = 0.11;
            this.fireCooldown = (1.18 * phaseSpeed) / skillMult;
          } else if (this.archetype === 'shredder') {
            onShoot(eye, aimDir, this, 'shredder_slash');
            this.fireCooldown = (0.68 * phaseSpeed) / skillMult;
          } else if (this.archetype === 'bastion') {
            this.bastionShotCount++;
            const mortarMod = this.isBoss && this.bossPhase2 ? 2 : 3;
            const kind: BotAttackKind = this.bastionShotCount % mortarMod === 0 ? 'bastion_mortar' : 'bastion_flak';
            onShoot(eye, aimDir, this, kind);
            this.fireCooldown = (0.94 * phaseSpeed) / skillMult;
          } else {
            const useBurst = this.isBotPlayer && (this.bastionShotCount++ % 2 === 1);
            onShoot(eye, aimDir, this, useBurst ? 'trooper_burst' : 'gladiator_shotgun');
            this.fireCooldown = ((this.isBotPlayer ? 0.48 : 1.1) * phaseSpeed) / skillMult;
          }
        }
      }
    } else if (this.laserLine) {
      this.laserLine.visible = false;
      this.telegraphTimer = 0;
    }

    if (wishDir.lengthSq() > 0) {
      wishDir.normalize();
      if (this.wallSlideTimer > 0) {
        const right = new THREE.Vector3(wishDir.z, 0, -wishDir.x);
        wishDir.addScaledVector(right, this.wallSlideSign * 1.15).normalize();
      }
      if (
        this.grounded &&
        this.jumpPadAirLockTimer <= 0 &&
        !this.isPointSafe(this.pos.x + wishDir.x * 2.1, this.pos.y, this.pos.z + wishDir.z * 2.1, blocks, hazardPits)
      ) {
        // Abort movement toward lava pit or void drop; steer toward nearest safe waypoint instead
        this.strafeDir *= -1;
        const safeWp = this.findNearestSafeWaypoint(waypoints, blocks, hazardPits);
        if (safeWp) {
          wishDir.copy(safeWp).sub(this.pos);
          wishDir.y = 0;
          if (wishDir.lengthSq() > 0.01) wishDir.normalize();
          else wishDir.set(0, 0, 0);
        } else {
          wishDir.set(0, 0, 0);
        }
      }
    }

    if (this.grounded) {
      this.jumpPadAirLockTimer = 0;
      this.vel.x = THREE.MathUtils.lerp(this.vel.x, wishDir.x * moveSpeed, Math.min(1, dt * 10));
      this.vel.z = THREE.MathUtils.lerp(this.vel.z, wishDir.z * moveSpeed, Math.min(1, dt * 10));
    } else if (this.jumpPadAirLockTimer <= 0) {
      this.vel.x += wishDir.x * 14 * dt;
      this.vel.z += wishDir.z * 14 * dt;
    }

    this.vel.y -= gravity * dt;
    const res = moveAndSlide(this.pos, this.vel, this.radius, this.height, dt, blocks);
    this.grounded = res.grounded;

    // Smart step-up jump: only hop low curbs if landing ahead is safe (never jump blindly into lava or full walls)
    if (res.wallNormal && this.grounded && wishDir.lengthSq() > 0.01) {
      const stepCheckOrigin = new THREE.Vector3(this.pos.x, this.pos.y + 1.45, this.pos.z);
      const upperHit = raycastBlocks(stepCheckOrigin, wishDir, 1.5, blocks);
      if (
        !upperHit &&
        this.isPointSafe(this.pos.x + wishDir.x * 1.8, this.pos.y + 1.0, this.pos.z + wishDir.z * 1.8, blocks, hazardPits)
      ) {
        this.vel.y = 9.5;
        this.grounded = false;
      } else if (upperHit && this.wallSlideTimer <= 0) {
        // Full-height corridor wall: slide laterally toward the clearer side
        const right = new THREE.Vector3(wishDir.z, 0, -wishDir.x);
        const rightHit = raycastBlocks(stepCheckOrigin, right, 3.5, blocks);
        const leftHit = raycastBlocks(stepCheckOrigin, right.clone().negate(), 3.5, blocks);
        const rDist = rightHit ? rightHit.distance : 99;
        const lDist = leftHit ? leftHit.distance : 99;
        this.wallSlideSign = rDist >= lDist ? 1 : -1;
        this.wallSlideTimer = 0.45;
      }
    }

    if (this.jumpPadCooldown <= 0) {
      for (const jp of jumpPads) {
        const d = Math.hypot(this.pos.x - jp.position.x, this.pos.z - jp.position.z);
        if (d < jp.radius && Math.abs(this.pos.y - jp.position.y) < 1.8) {
          this.vel.copy(jp.velocity);
          this.grounded = false;
          this.jumpPadCooldown = 0.5;
          this.jumpPadAirLockTimer = 0.35;
          break;
        }
      }
    }
  }

  private isPointSafe(x: number, y: number, z: number, blocks: AABB[], hazardPits: HazardPit[]): boolean {
    for (const pit of hazardPits) {
      if (
        x >= pit.minX - 0.85 &&
        x <= pit.maxX + 0.85 &&
        z >= pit.minZ - 0.85 &&
        z <= pit.maxZ + 0.85 &&
        y <= pit.lavaY + 2.2
      ) {
        return false;
      }
    }
    for (const b of blocks) {
      if (
        x >= b.minX - 0.35 &&
        x <= b.maxX + 0.35 &&
        z >= b.minZ - 0.35 &&
        z <= b.maxZ + 0.35 &&
        b.maxY <= y + 0.8 &&
        b.maxY >= y - 2.6
      ) {
        return true;
      }
    }
    return false;
  }

  private findNearestSafeWaypoint(waypoints: Waypoint[], blocks: AABB[], hazardPits: HazardPit[]): THREE.Vector3 | null {
    let best: THREE.Vector3 | null = null;
    let bestD = Infinity;
    for (const wp of waypoints) {
      if (!this.isPointSafe(wp.position.x, wp.position.y, wp.position.z, blocks, hazardPits)) continue;
      const d = this.pos.distanceToSquared(wp.position);
      if (d < bestD) {
        bestD = d;
        best = wp.position;
      }
    }
    return best;
  }

  private pickWaypointToward(
    waypoints: Waypoint[],
    goal: THREE.Vector3,
    blocks: AABB[],
    hazardPits: HazardPit[]
  ): THREE.Vector3 {
    if (waypoints.length === 0) return goal;
    const dGoalDirect = this.pos.distanceTo(goal);
    if (dGoalDirect <= 9.5 && Math.abs(this.pos.y - goal.y) <= 1.8) {
      const midX = (this.pos.x + goal.x) * 0.5;
      const midZ = (this.pos.z + goal.z) * 0.5;
      if (this.isPointSafe(midX, this.pos.y, midZ, blocks, hazardPits)) {
        const chest = new THREE.Vector3(this.pos.x, this.pos.y + 1.0, this.pos.z);
        const dir = goal.clone().sub(this.pos);
        dir.y = 0;
        if (dir.lengthSq() > 0.01) {
          dir.normalize();
          const hit = raycastBlocks(chest, dir, dGoalDirect, blocks);
          if (!hit || hit.distance >= dGoalDirect - 0.8) {
            return goal;
          }
        }
      }
    }

    let startIdx = 0;
    let startD = Infinity;
    let goalIdx = 0;
    let goalD = Infinity;
    for (let i = 0; i < waypoints.length; i++) {
      const wpPos = waypoints[i].position;
      const dStart = this.pos.distanceToSquared(wpPos);
      if (dStart < startD && this.isPointSafe(wpPos.x, wpPos.y, wpPos.z, blocks, hazardPits)) {
        startD = dStart;
        startIdx = i;
      }
      const dEnd = goal.distanceToSquared(wpPos);
      if (dEnd < goalD) {
        goalD = dEnd;
        goalIdx = i;
      }
    }

    if (startIdx === goalIdx) {
      return waypoints[goalIdx].position;
    }

    if (this.pathCacheTimer > 0 && this.pathCacheGoalIdx === goalIdx && this.pathCacheNextIdx >= 0 && waypoints[this.pathCacheNextIdx]) {
      return waypoints[this.pathCacheNextIdx].position;
    }

    // Dijkstra shortest path over waypoint graph
    const n = waypoints.length;
    const dist = new Float32Array(n).fill(Infinity);
    const prev = new Int16Array(n).fill(-1);
    const visited = new Uint8Array(n);
    dist[startIdx] = 0;

    for (let iter = 0; iter < n; iter++) {
      let u = -1;
      let bestU = Infinity;
      for (let i = 0; i < n; i++) {
        if (!visited[i] && dist[i] < bestU) {
          bestU = dist[i];
          u = i;
        }
      }
      if (u === -1 || u === goalIdx) break;
      visited[u] = 1;

      const uWp = waypoints[u];
      for (const v of uWp.neighbors) {
        if (visited[v] || !waypoints[v]) continue;
        const w = uWp.position.distanceTo(waypoints[v].position);
        if (dist[u] + w < dist[v]) {
          dist[v] = dist[u] + w;
          prev[v] = u;
        }
      }
      if (uWp.jumpPadTarget !== undefined && waypoints[uWp.jumpPadTarget] && !visited[uWp.jumpPadTarget]) {
        const v = uWp.jumpPadTarget;
        const w = uWp.position.distanceTo(waypoints[v].position) * 0.9;
        if (dist[u] + w < dist[v]) {
          dist[v] = dist[u] + w;
          prev[v] = u;
        }
      }
    }

    let nextIdx = goalIdx;
    while (prev[nextIdx] !== -1 && prev[nextIdx] !== startIdx) {
      nextIdx = prev[nextIdx];
    }
    if (prev[nextIdx] === -1) {
      // Fallback: pick neighbor of startIdx closest to goal instead of freezing
      let bestN = startIdx;
      let bestND = Infinity;
      for (const nIdx of waypoints[startIdx].neighbors) {
        if (!waypoints[nIdx]) continue;
        const d = waypoints[nIdx].position.distanceToSquared(goal);
        if (d < bestND) {
          bestND = d;
          bestN = nIdx;
        }
      }
      nextIdx = bestN;
    }

    this.pathCacheGoalIdx = goalIdx;
    this.pathCacheNextIdx = nextIdx;
    this.pathCacheTimer = 0.25;

    return waypoints[nextIdx].position;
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
    scene.remove(this.attackFlashSprite);
    this.attackFlashMat.dispose();
    if (this.laserLine) {
      scene.remove(this.laserLine);
      this.laserLine.geometry.dispose();
      (this.laserLine.material as THREE.Material).dispose();
      this.laserLine = null;
    }
    if (this.callsignSprite) {
      scene.remove(this.callsignSprite);
      (this.callsignSprite.material as THREE.SpriteMaterial).map?.dispose();
      (this.callsignSprite.material as THREE.SpriteMaterial).dispose();
      this.callsignSprite = null;
    }
    if (this.bossLight) {
      scene.remove(this.bossLight);
      this.bossLight = null;
    }
    if (this.mixer && this.model3D) {
      this.mixer.stopAllAction();
      this.mixer.uncacheRoot(this.model3D);
    }
    this.mixer = null;
    this.animActions.clear();
    if (this.model3D) {
      scene.remove(this.model3D);
      this.model3D = null;
    }
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.tex.dispose();
  }
}
