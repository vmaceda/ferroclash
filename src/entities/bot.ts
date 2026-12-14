import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { moveAndSlide, raycastBlocks } from '../engine/physics';
import { AABB, JumpPad, QualityTier, Team, Waypoint } from '../engine/types';
import { ArchetypeId, getArchetypeTexture } from '../procgen/sprites';

export type BotAnimState = 'idle' | 'run' | 'attack' | 'hit' | 'death';

const enemyTemplates = new Map<ArchetypeId, THREE.Object3D>();
const enemyClips = new Map<string, THREE.AnimationClip>();
const enemyPbrMaterials = new Map<ArchetypeId, THREE.MeshStandardMaterial>();
const enemyTextureLoader = new THREE.TextureLoader();

const enemyPomUniforms = {
  uPomStrength: { value: 0.011 },
  uPomSteps: { value: 8.0 },
};

export function setEnemyQualityTier(quality: QualityTier): void {
  if (quality === 'low') {
    enemyPomUniforms.uPomStrength.value = 0.0;
    enemyPomUniforms.uPomSteps.value = 1.0;
  } else if (quality === 'high') {
    enemyPomUniforms.uPomStrength.value = 0.016;
    enemyPomUniforms.uPomSteps.value = 14.0;
  } else {
    enemyPomUniforms.uPomStrength.value = 0.011;
    enemyPomUniforms.uPomSteps.value = 8.0;
  }
}

function loadEnemyMap(path: string, srgb: boolean): THREE.Texture {
  const tex = enemyTextureLoader.load(path);
  tex.flipY = false;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  return tex;
}

function getEnemyPbrMaterial(id: ArchetypeId): THREE.MeshStandardMaterial {
  const cached = enemyPbrMaterials.get(id);
  if (cached) return cached;

  const base = `./textures/enemies/${id}`;
  const v = '?v=20261214_1';
  const albedo = loadEnemyMap(`${base}/albedo.png${v}`, true);
  const normal = loadEnemyMap(`${base}/normal.png${v}`, false);
  const orm = loadEnemyMap(`${base}/orm.png${v}`, false);
  orm.channel = 0;
  const depth = loadEnemyMap(`${base}/depth.png${v}`, false);
  const emissive = loadEnemyMap(`${base}/emissive.png${v}`, true);

  const mat = new THREE.MeshStandardMaterial({
    map: albedo,
    normalMap: normal,
    normalScale: new THREE.Vector2(1.0, -1.0),
    roughnessMap: orm,
    metalnessMap: orm,
    aoMap: orm,
    aoMapIntensity: 0.75,
    roughness: 1.0,
    metalness: 1.0,
    emissiveMap: emissive,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 1.65,
  });

  mat.customProgramCacheKey = () => 'ferroclash-enemy-pom-v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDepthMap = { value: depth };
    shader.uniforms.uPomStrength = enemyPomUniforms.uPomStrength;
    shader.uniforms.uPomSteps = enemyPomUniforms.uPomSteps;

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <normalmap_pars_fragment>',
        `#include <normalmap_pars_fragment>
        uniform sampler2D uDepthMap;
        uniform float uPomStrength;
        uniform float uPomSteps;
        vec2 fcComputePomUv(vec2 baseUv, vec3 viewPos, vec3 surfNormal) {
          if (uPomStrength <= 0.0001) return baseUv;
          #if ! defined( USE_TANGENT ) && defined( USE_NORMALMAP_TANGENTSPACE )
            mat3 tbnPom = getTangentFrame(viewPos, surfNormal, baseUv);
          #else
            vec3 q0 = dFdx(viewPos);
            vec3 q1 = dFdy(viewPos);
            vec2 st0 = dFdx(baseUv);
            vec2 st1 = dFdy(baseUv);
            vec3 q1perp = cross(q1, surfNormal);
            vec3 q0perp = cross(surfNormal, q0);
            vec3 tPom = q1perp * st0.x + q0perp * st1.x;
            vec3 bPom = q1perp * st0.y + q0perp * st1.y;
            float detPom = max(dot(tPom, tPom), dot(bPom, bPom));
            float scalePom = (detPom == 0.0) ? 0.0 : inversesqrt(detPom);
            mat3 tbnPom = mat3(tPom * scalePom, bPom * scalePom, surfNormal);
          #endif
          vec3 V = normalize(-viewPos);
          vec3 viewTS = vec3(dot(V, tbnPom[0]), dot(V, tbnPom[1]), abs(dot(V, tbnPom[2])));
          float steps = clamp(uPomSteps, 1.0, 16.0);
          float layerDepth = 1.0 / steps;
          float curLayerDepth = 0.0;
          vec2 P = (viewTS.xy / max(viewTS.z, 0.35)) * uPomStrength;
          vec2 dUV = P / steps;
          vec2 curUV = baseUv;
          float mapDepth = 1.0 - texture2D(uDepthMap, curUV).r;
          for (int i = 0; i < 16; i++) {
            if (float(i) >= steps || curLayerDepth >= mapDepth) break;
            curUV -= dUV;
            mapDepth = 1.0 - texture2D(uDepthMap, curUV).r;
            curLayerDepth += layerDepth;
          }
          vec2 prevUV = curUV + dUV;
          float afterD = mapDepth - curLayerDepth;
          float beforeD = (1.0 - texture2D(uDepthMap, prevUV).r) - curLayerDepth + layerDepth;
          float weight = clamp(afterD / (afterD - beforeD + 1e-5), 0.0, 1.0);
          vec2 finalUV = mix(curUV, prevUV, weight);
          vec2 uvOffset = clamp(finalUV - baseUv, vec2(-0.0065), vec2(0.0065));
          return baseUv + uvOffset;
        }`
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef FLAT_SHADED
          vec3 fcPomNormal = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
        #else
          vec3 fcPomNormal = normalize(vNormal);
          #ifdef DOUBLE_SIDED
            fcPomNormal *= (gl_FrontFacing ? 1.0 : -1.0);
          #endif
        #endif
        vec2 pomUv = fcComputePomUv(vMapUv, -vViewPosition, fcPomNormal);
        #ifdef USE_MAP
          vec4 sampledDiffuseColor = texture2D(map, pomUv);
          #ifdef DECODE_VIDEO_TEXTURE
            sampledDiffuseColor = sRGBTransferEOTF(sampledDiffuseColor);
          #endif
          diffuseColor *= sampledDiffuseColor;
        #endif`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor = roughness;
        #ifdef USE_ROUGHNESSMAP
          vec4 texelRoughness = texture2D(roughnessMap, pomUv);
          roughnessFactor *= texelRoughness.g;
        #endif`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `float metalnessFactor = metalness;
        #ifdef USE_METALNESSMAP
          vec4 texelMetalness = texture2D(metalnessMap, pomUv);
          metalnessFactor *= texelMetalness.b;
        #endif`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#ifdef USE_NORMALMAP_OBJECTSPACE
          normal = texture2D(normalMap, pomUv).xyz * 2.0 - 1.0;
          #ifdef FLIP_SIDED
            normal = -normal;
          #endif
          #ifdef DOUBLE_SIDED
            normal = normal * faceDirection;
          #endif
          normal = normalize(normalMatrix * normal);
        #elif defined( USE_NORMALMAP_TANGENTSPACE )
          vec3 mapN = texture2D(normalMap, pomUv).xyz * 2.0 - 1.0;
          mapN.xy *= normalScale;
          normal = normalize(tbn * mapN);
        #elif defined( USE_BUMPMAP )
          normal = perturbNormalArb(-vViewPosition, normal, dHdxy_fwd(), faceDirection);
        #endif`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#ifdef USE_EMISSIVEMAP
          vec4 emissiveColor = texture2D(emissiveMap, pomUv);
          #ifdef DECODE_VIDEO_TEXTURE_EMISSIVE
            emissiveColor = sRGBTransferEOTF(emissiveColor);
          #endif
          totalEmissiveRadiance *= emissiveColor.rgb;
        #endif`
      )
      .replace(
        '#include <aomap_fragment>',
        `#ifdef USE_AOMAP
          float ambientOcclusion = (texture2D(aoMap, pomUv).r - 1.0) * aoMapIntensity + 1.0;
          reflectedLight.indirectDiffuse *= ambientOcclusion;
          #if defined( USE_CLEARCOAT )
            clearcoatSpecularIndirect *= ambientOcclusion;
          #endif
          #if defined( USE_SHEEN )
            sheenSpecularIndirect *= ambientOcclusion;
          #endif
          #if defined( USE_ENVMAP ) && defined( STANDARD )
            float dotNV = saturate(dot(geometryNormal, geometryViewDir));
            reflectedLight.indirectSpecular *= computeSpecularOcclusion(dotNV, ambientOcclusion, material.roughness);
          #endif
        #endif`
      );
  };

  enemyPbrMaterials.set(id, mat);
  return mat;
}

let enemyLoadStarted = false;
const pendingBots = new Set<BotEntity>();

function ensureEnemiesLoaded(): void {
  if (enemyLoadStarted) return;
  enemyLoadStarted = true;
  const loader = new GLTFLoader();
  loader.load(
    './models/enemies.glb?v=20261214_4',
    (gltf) => {
      for (const clip of gltf.animations) {
        if (clip.name) {
          enemyClips.set(clip.name, clip);
        }
      }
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
  public lastOverkill = 0;
  public deathCorpseTimer = 0;
  private mixer: THREE.AnimationMixer | null = null;
  private animActions = new Map<BotAnimState, THREE.AnimationAction>();
  private currentAnim: BotAnimState | null = null;
  private tex: THREE.CanvasTexture;
  private animTimer = 0;
  private attackFlash = 0;
  private painFlash = 0;
  private fireCooldown = 1.0;
  private strafeDir = 1;
  private strafeTimer = 0;
  private currentWaypoint = -1;
  private jumpPadCooldown = 0;
  private jumpPadAirLockTimer = 0;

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

  spawnAt(pos: THREE.Vector3, yaw = 0): void {
    this.pos.copy(pos);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.health = this.maxHealth;
    this.lastOverkill = 0;
    this.deathCorpseTimer = 0;
    this.alive = true;
    this.carryingFlag = 'none';
    this.mesh.visible = !this.model3D;
    if (this.model3D) {
      this.model3D.visible = true;
      this.playAnimation('idle', true);
    }
    this.currentWaypoint = -1;
  }

  takeDamage(amount: number, knockback?: THREE.Vector3): boolean {
    if (!this.alive) return false;
    this.health -= amount;
    this.painFlash = 0.24;
    if (knockback) this.vel.add(knockback);
    if (this.health <= 0) {
      this.lastOverkill = Math.max(0, -this.health);
      this.health = 0;
      this.alive = false;
      this.deaths++;
      this.respawnTimer = this.isBotPlayer ? 3.0 : 99999;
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

  updateSprite(cameraPos: THREE.Vector3, dt: number): void {
    if (!this.alive) {
      if (this.deathCorpseTimer > 0 && this.model3D) {
        this.deathCorpseTimer -= dt;
        this.mixer?.update(dt);
        if (this.deathCorpseTimer <= 0) {
          this.model3D.visible = false;
        }
      }
      return;
    }

    this.animTimer += dt;
    if (this.attackFlash > 0) this.attackFlash -= dt;
    if (this.painFlash > 0) this.painFlash -= dt;

    if (this.model3D) {
      this.mesh.visible = false;
      this.model3D.visible = true;
      this.model3D.position.set(this.pos.x, this.pos.y, this.pos.z);
      this.model3D.rotation.y = this.yaw;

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
    if (this.jumpPadAirLockTimer > 0) this.jumpPadAirLockTimer -= dt;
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
        this.attackFlash = 0.34;
        this.playAnimation('attack', true);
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
      this.jumpPadAirLockTimer = 0;
      this.vel.x = THREE.MathUtils.lerp(this.vel.x, wishDir.x * moveSpeed, Math.min(1, dt * 10));
      this.vel.z = THREE.MathUtils.lerp(this.vel.z, wishDir.z * moveSpeed, Math.min(1, dt * 10));
    } else if (this.jumpPadAirLockTimer <= 0) {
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
          this.jumpPadAirLockTimer = 0.35;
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
