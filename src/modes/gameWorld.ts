import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { setGlobalPomQuality } from '../engine/pomMaterial';
import { soundEngine, TauntVoice } from '../engine/audio';
import { InputManager, InputState } from '../engine/input';
import { raycastBlocks } from '../engine/physics';
import {
  Augment,
  GameModeType,
  GameSettings,
  JumpPad,
  KillFeedEntry,
  LevelData,
  PickupNode,
  QualityTier,
  ScoreEntry,
  StageMutatorId,
  Team,
} from '../engine/types';
import { BotAttackKind, BotEntity } from '../entities/bot';
import { GoreSystem } from '../entities/gore';
import { Player } from '../entities/player';
import { buildBakedAOLevelGroup } from '../procgen/aoMesh';
import { generateLevel } from '../procgen/levels';
import { pickStageMutator, StageMutatorDef } from '../procgen/mutators';
import {
  animateFlagCloth,
  createCtfFlagVisual,
  createPickupVisual,
  CtfFlagVisual,
  PickupVisual,
} from '../procgen/pickupsAndFlags';
import { ArchetypeId } from '../procgen/sprites';
import { createLavaMaterial, createProceduralMaterials, createSkyboxTexture, TextureSet } from '../procgen/textures';
import { ArenaTheme, pickTheme } from '../procgen/themes';
import { DamageableTarget, ProjectileKind, ProjectileSystem } from '../weapons/projectiles';
import { NetBotSnap, NetMessage, NetPlayerSnap, P2PNetwork } from '../net/p2p';
import { WeaponViewmodel } from '../weapons/viewmodel';
import { WEAPON_ORDER, WEAPONS } from '../weapons/weapons';

export const AUGMENTS_POOL: Augment[] = [
  {
    id: 'blast_radius',
    name: 'THERMOBARIC CORES',
    description: '+25% Explosive Splash Radius on all AoE weapons',
    apply: (s) => { s.splashRadiusMult += 0.25; },
  },
  {
    id: 'overclock',
    name: 'HYPER-ACTUATORS',
    description: '+20% Fire Rate across all 7 weapons',
    apply: (s) => { s.fireRateMult += 0.2; },
  },
  {
    id: 'vampiric',
    name: 'BLOOD-SIPHON ARMOR',
    description: 'Heal +15 HP on every enemy gib/kill',
    apply: (s) => { s.vampiricHeal += 15; },
  },
  {
    id: 'air_dodge',
    name: 'THRUSTER PACK',
    description: '+1 Mid-Air Dodge charge & +12% Move Speed',
    apply: (s) => {
      s.airDodgeCharges += 1;
      s.moveSpeedMult += 0.12;
    },
  },
  {
    id: 'heavy_caliber',
    name: 'DEPLETED FERRO-SLUGS',
    description: '+22% Weapon Damage & +25 Max Health',
    apply: (s) => {
      s.damageMult += 0.22;
      s.maxHealthBonus += 25;
    },
  },
];

export interface HUDState {
  health: number;
  maxHealth: number;
  armor: number;
  weaponName: string;
  weaponSlot: number;
  ammo: number;
  maxAmmo: number;
  hydraChambered: number;
  hydraLockName: string | null;
  hydraLockProgress: number;
  zoomed: boolean;
  overcharge: number;
  velocity: number;
  mode: GameModeType;
  stage: number;
  enemiesRemaining: number;
  extractionReady: boolean;
  redScore: number;
  blueScore: number;
  fragLimit: number;
  carryingFlag: Team;
  hitMarker: number; // 0 none, 1 hit, 2 kill, 3 crit
  damageFlash: number;
  damageDirAngle: number;
  damageDirAlpha: number;
  invulnActive: boolean;
  mutatorName: string;
  mutatorDesc: string;
  themeName: string;
  hubProgress: string;
  boss: { name: string; health: number; maxHealth: number; phase2: boolean } | null;
  killFeed: KillFeedEntry[];
  scores: ScoreEntry[];
  announcement: string;
  matchOver: boolean;
  winnerText: string;
  stageCleared: boolean;
  stageWon: boolean;
  pendingAugmentPicks: number;
  fireBloom: number;
  furyPoints: number;
  furyRank: string;
  furyBadge: string;
  crosshairTarget: { name: string; health: number; maxHealth: number; dist: number } | null;
  damagePopups: { id: number; x: number; y: number; text: string; color: string; crit: boolean }[];
  radarBlips: { dx: number; dz: number; kind: 'enemy' | 'ally' | 'pickup' | 'flag_red' | 'flag_blue' | 'exit' }[];
  usingGamepad: boolean;
  usingTouch: boolean;
}

export class GameWorld {
  public scene = new THREE.Scene();
  public camera = new THREE.PerspectiveCamera(90, window.innerWidth / window.innerHeight, 0.1, 450);
  public renderer: THREE.WebGLRenderer;
  public player = new Player();
  public input = new InputManager();

  private materials: TextureSet;
  private levelGroup = new THREE.Group();
  private gore: GoreSystem;
  private projectiles: ProjectileSystem;
  private viewmodel: WeaponViewmodel;

  public level!: LevelData;
  public bots: BotEntity[] = [];
  private killFeed: KillFeedEntry[] = [];
  private nextKillId = 1;

  public mode: GameModeType = 'gauntlet';
  public seed = 'IRON-99';
  public stage = 1;
  public redScore = 0;
  public blueScore = 0;
  public fragLimit = 25;
  public ctfLimit = 3;
  public matchOver = false;
  public winnerText = '';
  public stageCleared = false;
  public stageWon = false;
  public pendingAugmentPicks = 0;
  public paused = false;

  private activeMutator: StageMutatorDef = pickStageMutator('IRON-99', 1, 'auto');
  private lastThemeId?: string;
  private lastLayoutId?: string;
  private lastMutatorId?: StageMutatorId;
  private bossPhase2MinionsSpawned = false;
  private liftMeshes: THREE.Mesh[] = [];
  private ventMeshes: THREE.Mesh[] = [];
  private barrierMeshes: { mesh: THREE.Mesh; hubIdx: number }[] = [];
  private killShards: {
    mesh: THREE.Mesh;
    pos: THREE.Vector3;
    vel: THREE.Vector3;
    kind: 'health' | 'armor' | 'ammo';
    life: number;
  }[] = [];

  private pickupVisuals: { pk: PickupNode; vis: PickupVisual }[] = [];
  private redFlagMesh?: THREE.Object3D;
  private blueFlagMesh?: THREE.Object3D;
  private redFlagVis?: CtfFlagVisual;
  private blueFlagVis?: CtfFlagVisual;
  private extractionMesh?: THREE.Mesh;
  private redFlagDroppedPos: THREE.Vector3 | null = null;
  private blueFlagDroppedPos: THREE.Vector3 | null = null;

  private hitMarkerTimer = 0;
  private hitMarkerKind = 0;
  private hitstopTimer = 0;
  private fireBloom = 0;
  private furyPoints = 0;
  private furyDecayDelay = 0;
  private furyBadge = '';
  private furyBadgeTimer = 0;
  private lastKillWeapon = '';
  private damagePopups3D: {
    id: number;
    worldPos: THREE.Vector3;
    text: string;
    color: string;
    crit: boolean;
    timer: number;
  }[] = [];
  private nextPopupId = 1;
  private announcementText = '';
  private announcementTimer = 0;
  private firstBloodDone = false;

  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private theme: ArenaTheme = pickTheme('IRON-99', 1);
  private animatedPrisms: THREE.Mesh[] = [];
  private animatedJumpRings: THREE.Object3D[] = [];
  private animatedJumpArcs: { mesh: THREE.Mesh; jp: JumpPad; phase: number; totalTime: number }[] = [];
  private animatedTeleRings: THREE.Object3D[] = [];
  private flickerLights: { light: THREE.PointLight; base: number; phase: number }[] = [];
  private pipeVents: THREE.Vector3[] = [];
  private extractionRing?: THREE.Object3D;
  private arenaKitTemplates = new Map<string, THREE.Object3D>();
  private kitPropsGroup = new THREE.Group();
  private lavaMat = createLavaMaterial();
  private playerLavaCooldown = 0;
  private botLavaCooldowns = new Map<string, number>();
  private animTime = 0;
  private ambientVfxTimer = 0;
  private hydraLockTargetId: string | null = null;
  private hydraLockName: string | null = null;
  private hydraLockProgress = 0;
  public net = new P2PNetwork();
  private remotePlayers = new Map<string, BotEntity>();
  private netSyncTimer = 0;
  public onNetMatchStart: ((mode: GameModeType, seed: string, stage: number) => void) | null = null;
  private smoothCamY = 0;
  private camYInit = false;

  constructor(container: HTMLElement, public settings: GameSettings) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.input.attach(this.renderer.domElement);

    this.scene.background = new THREE.Color(this.theme.sky);
    this.scene.fog = new THREE.FogExp2(this.theme.fog, this.theme.fogDensity);
    this.scene.add(this.camera);
    this.scene.add(this.levelGroup);

    this.hemiLight = new THREE.HemisphereLight(this.theme.ambientSky, this.theme.ambientGround, 1.85);
    this.scene.add(this.hemiLight);
    this.sunLight = new THREE.DirectionalLight(this.theme.sunColor, 1.55);
    this.sunLight.position.set(25, 45, 20);
    this.scene.add(this.sunLight);

    this.materials = createProceduralMaterials();
    this.gore = new GoreSystem(this.scene);
    this.projectiles = new ProjectileSystem(this.scene, this.gore);
    this.net.onMessage = (fromId, msg) => this.handleNetMessage(fromId, msg);
    this.projectiles.onExplosion = (pos, radius, heavy) => {
      const dist = this.player.pos.distanceTo(pos);
      const maxRange = radius * 3.8 + 10;
      if (dist < maxRange && this.player.alive) {
        const factor = Math.max(0, 1 - dist / maxRange);
        this.player.screenShake = Math.min(0.65, this.player.screenShake + factor * (heavy ? 0.45 : 0.25));
        if (dist < radius * 1.8) {
          this.player.fovKick = Math.max(this.player.fovKick, factor * (heavy ? 6.5 : 3.5));
        }
        if (factor > 0.2) {
          this.input.rumble(heavy ? 140 : 90, factor * 0.45, factor * (heavy ? 0.85 : 0.55), this.settings.gamepadVibration);
        }
      }
    };
    this.viewmodel = new WeaponViewmodel(this.camera);
    this.loadArenaKit();

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.52, 0.42, 0.82);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmrem.compileEquirectangularShader();

    this.applyQuality();
    window.addEventListener('resize', () => this.onResize());
  }

  applyQuality(): void {
    const qMap: Record<QualityTier, { pr: number; bloom: boolean; bloomScale: number }> = {
      low: { pr: 0.9, bloom: false, bloomScale: 0.35 },
      medium: { pr: 1.0, bloom: true, bloomScale: 0.35 },
      high: { pr: 1.35, bloom: true, bloomScale: 0.45 },
    };
    const cfg = qMap[this.settings.quality];
    const pr = Math.min(window.devicePixelRatio || 1, cfg.pr);
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    setGlobalPomQuality(this.settings.quality);
    this.bloomPass.enabled = cfg.bloom;
    this.bloomPass.resolution.set(w * pr * cfg.bloomScale, h * pr * cfg.bloomScale);
  }

  private onResize(): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.applyQuality();
  }

  private playerTauntVoice: TauntVoice = 'optimus';
  private botTauntVoices = new Map<string, TauntVoice>();

  private pickRandomTauntVoice(): TauntVoice {
    const voices: TauntVoice[] = ['optimus', 'cartman', 'spongebob'];
    return voices[Math.floor(Math.random() * voices.length)];
  }

  public triggerPlayerTaunt(): void {
    soundEngine.playTaunt(this.playerTauntVoice, true);
  }

  startMatch(mode: GameModeType, seed: string, stage = 1): void {
    this.playerTauntVoice = this.pickRandomTauntVoice();
    this.botTauntVoices.clear();
    this.mode = mode;
    this.seed = seed;
    this.stage = stage;
    this.redScore = 0;
    this.blueScore = 0;
    this.fragLimit = 25;
    this.ctfLimit = this.settings.ctfLimit || 3;
    this.matchOver = false;
    this.winnerText = '';
    this.stageCleared = false;
    this.stageWon = false;
    this.pendingAugmentPicks = 0;
    this.bossPhase2MinionsSpawned = false;
    this.firstBloodDone = false;
    this.killFeed = [];
    this.hitstopTimer = 0;
    this.fireBloom = 0;
    this.furyPoints = 0;
    this.furyDecayDelay = 0;
    this.furyBadge = '';
    this.furyBadgeTimer = 0;
    this.lastKillWeapon = '';
    this.damagePopups3D = [];
    if (stage === 1 || mode !== 'gauntlet') {
      this.player.kills = 0;
      this.player.deaths = 0;
      this.player.killStreak = 0;
      this.player.multiKillCount = 0;
      this.player.lastKillTime = 0;
    }
    if (stage === 1) {
      this.player.augments = {
        damageMult: 1.0,
        fireRateMult: 1.0,
        splashRadiusMult: 1.0,
        moveSpeedMult: 1.0,
        maxHealthBonus: 0,
        vampiricHeal: 0,
        airDodgeCharges: 0,
      };
    }

    this.viewmodel.group.visible = true;
    this.camera.up.set(0, 1, 0);
    this.camera.rotation.set(0, 0, 0);
    this.loadLevel();
    soundEngine.startMusic(true);
  }

  public initMenuShowcase(mode: GameModeType, seed: string): void {
    this.mode = mode;
    this.seed = seed || 'IRON-99';
    this.stage = 1;
    this.viewmodel.group.visible = false;
    this.buildLevelEnvironment();
  }

  public updateMenuShowcase(dt: number): void {
    this.updateArenaAtmosphere(dt, this.camera.position);
    this.gore.update(dt, this.level ? this.level.blocks : [], this.camera.position);

    const t = this.animTime * 0.14;
    const rad = this.mode === 'deathmatch' ? 38 : this.mode === 'ctf' ? 42 : 28;
    const cx = Math.cos(t) * rad;
    const cz = this.mode === 'gauntlet' ? -24 + Math.sin(t * 1.2) * 28 : Math.sin(t) * rad;
    const cy = 14.5 + Math.sin(t * 2.1) * 3.2;

    this.camera.position.set(cx, cy, cz);
    const lookTarget = this.mode === 'gauntlet' ? new THREE.Vector3(0, 3.0, -24) : new THREE.Vector3(0, 3.5, 0);
    this.camera.lookAt(lookTarget);
    if (Math.abs(this.camera.fov - this.settings.fov) > 0.2) {
      this.camera.fov = this.settings.fov;
      this.camera.updateProjectionMatrix();
    }
    this.composer.render();
  }

  private disposeObjectTree(root: THREE.Object3D): void {
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.userData.isKitClone) return;
        obj.geometry?.dispose();
        if (obj.userData.isSharedMaterial) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (obj.userData.disposeMap && m && 'map' in m && m.map) {
            (m.map as THREE.Texture).dispose();
          }
          m?.dispose();
        }
      }
    });
  }

  private loadArenaKit(): void {
    const loader = new GLTFLoader();
    loader.load(
      './models/arena_kit.glb?v=20261214_2',
      (gltf) => {
        const names = [
          'arena_brutalist_arch',
          'arena_tower_crown',
          'arena_catwalk_gantry',
          'arena_jump_pad',
          'arena_teleporter_arch',
          'arena_extraction_arch',
          'arena_pipes_cluster',
          'arena_powerup_pod',
          'arena_wall_sconce',
          'arena_energy_pylon',
          'arena_bridge_truss',
          'arena_bunker_barricade',
        ];
        for (const n of names) {
          const node = gltf.scene.getObjectByName(n);
          if (node) {
            node.traverse((child) => {
              if (child instanceof THREE.Mesh) {
                const m = Array.isArray(child.material) ? child.material[0] : child.material;
                const mName = (m?.name || '').toLowerCase();
                if (mName.includes('concrete')) child.material = this.materials.floor;
                else if (mName.includes('hazard')) child.material = this.materials.hazard;
                else if (mName.includes('brass')) child.material = this.materials.trim;
                else if (mName.includes('gunmetal') || mName.includes('darkiron')) {
                  child.material = this.materials.steel;
                }
              }
            });
            this.arenaKitTemplates.set(n, node);
          }
        }
        if (this.level) {
          this.populateArenaKitProps();
        }
      },
      undefined,
      (err) => {
        console.warn('Failed to load arena_kit.glb, using primitive props fallback:', err);
      }
    );

    loader.load(
      './models/ctf_structures.glb?v=20261216_1',
      (gltf) => {
        const ctfNames = [
          'ctf_corridor_arch',
          'ctf_angled_bulkhead',
          'ctf_tunnel_rib',
          'ctf_catwalk_railing',
          'ctf_flag_altar',
        ];
        for (const n of ctfNames) {
          const node = gltf.scene.getObjectByName(n);
          if (node) {
            node.traverse((child) => {
              if (child instanceof THREE.Mesh) {
                const m = Array.isArray(child.material) ? child.material[0] : child.material;
                const mName = (m?.name || '').toLowerCase();
                if (mName.includes('concrete')) child.material = this.materials.floor;
                else if (mName.includes('hazard')) child.material = this.materials.hazard;
                else if (mName.includes('brass')) child.material = this.materials.trim;
                else if (mName.includes('emissive')) child.material = this.materials.conduit;
                else if (mName.includes('gunmetal')) child.material = this.materials.steel;
              }
            });
            this.arenaKitTemplates.set(n, node);
          }
        }
        if (this.level) {
          this.populateArenaKitProps();
        }
      },
      undefined,
      (err) => {
        console.warn('Failed to load ctf_structures.glb:', err);
      }
    );
  }

  private cloneKitPiece(name: string): THREE.Object3D | null {
    const tpl = this.arenaKitTemplates.get(name);
    if (!tpl) return null;
    const clone = tpl.clone();
    clone.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.userData.isKitClone = true;
      }
    });
    return clone;
  }

  private populateArenaKitProps(): void {
    this.disposeObjectTree(this.kitPropsGroup);
    while (this.kitPropsGroup.children.length > 0) {
      this.kitPropsGroup.remove(this.kitPropsGroup.children[0]);
    }
    this.animatedJumpRings = [];
    this.animatedJumpArcs = [];
    this.animatedTeleRings = [];
    this.flickerLights = [];
    this.pipeVents = [];
    this.extractionRing = undefined;
    this.extractionMesh = undefined;

    let pointLightBudget = 10;

    // 1. Lava Pit Warm Orange Uplights (Priority 1)
    for (const pit of this.level.hazardPits) {
      if (pointLightBudget > 0) {
        const l = new THREE.PointLight(0xff6b1a, 5.2, 22);
        l.position.set((pit.minX + pit.maxX) / 2, pit.lavaY + 2.0, (pit.minZ + pit.maxZ) / 2);
        this.kitPropsGroup.add(l);
        this.flickerLights.push({ light: l, base: 5.2, phase: Math.random() * 6.28 });
        pointLightBudget--;
      }
    }

    // 2. Jump Pads (Blender hydraulic pad rotated toward target + trajectory chevrons)
    const jpRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(this.theme.accent).multiplyScalar(1.5),
      toneMapped: false,
    });
    const arcOrbGeo = new THREE.OctahedronGeometry(0.22, 0);
    for (const jp of this.level.jumpPads) {
      const kitPad = this.cloneKitPiece('arena_jump_pad');
      if (kitPad) {
        kitPad.position.copy(jp.position).add(new THREE.Vector3(0, -0.1, 0));
        const s = jp.radius / 2.0;
        kitPad.scale.setScalar(s);
        if (jp.target) {
          kitPad.rotation.y = Math.atan2(jp.target.x - jp.position.x, jp.target.z - jp.position.z);
        }
        const rings = kitPad.getObjectByName('JP_Rings');
        if (rings) this.animatedJumpRings.push(rings);
        this.kitPropsGroup.add(kitPad);
      } else {
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(jp.radius, jp.radius, 0.2, 16), this.materials.jumpPad);
        pad.position.copy(jp.position);
        this.kitPropsGroup.add(pad);

        const halo = new THREE.Mesh(new THREE.TorusGeometry(jp.radius * 0.92, 0.08, 6, 20), jpRingMat);
        halo.rotation.x = Math.PI / 2;
        halo.position.copy(jp.position).add(new THREE.Vector3(0, 0.25, 0));
        this.kitPropsGroup.add(halo);
      }

      // Holographic trajectory nodes showing landing direction cleanly
      if (jp.target) {
        const g = 26;
        const tUp = jp.velocity.y / g;
        const apexY = jp.position.y + 0.5 * jp.velocity.y * tUp;
        const tDown = Math.sqrt((2 * Math.max(0.5, apexY - jp.target.y)) / g);
        const totalTime = tUp + tDown;
        for (let a = 0; a < 4; a++) {
          const orbMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(this.theme.accent).multiplyScalar(1.4),
            transparent: true,
            opacity: 0.75,
            toneMapped: false,
          });
          const orb = new THREE.Mesh(arcOrbGeo, orbMat);
          this.kitPropsGroup.add(orb);
          this.animatedJumpArcs.push({ mesh: orb, jp, phase: a / 4, totalTime });
        }
      }

      if (pointLightBudget > 0) {
        const light = new THREE.PointLight(this.theme.accent, 3.4, 11);
        light.position.copy(jp.position).add(new THREE.Vector3(0, 1.2, 0));
        this.kitPropsGroup.add(light);
        pointLightBudget--;
      }
    }

    // 3. Teleporters (Gothic Teleporter Arch or primitive fallback)
    for (const tp of this.level.teleporters) {
      const kitTp = this.cloneKitPiece('arena_teleporter_arch');
      if (kitTp) {
        kitTp.position.copy(tp.position);
        kitTp.rotation.y = Math.PI / 2;
        const tpRing = kitTp.getObjectByName('TP_Ring');
        if (tpRing) this.animatedTeleRings.push(tpRing);
        this.kitPropsGroup.add(kitTp);
      } else {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(1.4, 0.18, 8, 16),
          new THREE.MeshBasicMaterial({ color: tp.color })
        );
        ring.position.copy(tp.position).add(new THREE.Vector3(0, 1.5, 0));
        this.kitPropsGroup.add(ring);
      }
    }

    // 4. Gauntlet Extraction Portal
    if (this.level.extractionPos) {
      const kitEx = this.cloneKitPiece('arena_extraction_arch');
      if (kitEx) {
        kitEx.position.copy(this.level.extractionPos).add(new THREE.Vector3(0, -1.2, 0));
        this.kitPropsGroup.add(kitEx);
        this.extractionRing = kitEx.getObjectByName('EX_Ring') ?? undefined;
      } else {
        const portal = new THREE.Mesh(
          new THREE.TorusGeometry(2.1, 0.25, 10, 20),
          new THREE.MeshBasicMaterial({ color: 0x334155 })
        );
        portal.position.copy(this.level.extractionPos).add(new THREE.Vector3(0, 1.4, 0));
        this.kitPropsGroup.add(portal);
        this.extractionMesh = portal;
      }
    }

    // 5. Modular Arena Props (Arches, Tower Crowns, Catwalk Gantries, Pipes, Powerup Pods, Wall Sconces)
    for (const prop of this.level.props) {
      const kitObj = this.cloneKitPiece(prop.kind.startsWith('ctf_') ? prop.kind : `arena_${prop.kind}`);
      if (kitObj) {
        kitObj.position.copy(prop.position);
        kitObj.rotation.y = prop.rotationY;
        if (prop.scale) {
          kitObj.scale.copy(prop.scale);
        }
        this.kitPropsGroup.add(kitObj);
      }
      if (prop.kind === 'pipes_cluster') {
        this.pipeVents.push(prop.position.clone().add(new THREE.Vector3(0, 5.2, 0)));
      }
      if (prop.kind === 'wall_sconce' && pointLightBudget > 0) {
        const l = new THREE.PointLight(0xffbe55, 3.8, 15);
        l.position.copy(prop.position).add(new THREE.Vector3(0, -0.2, 0));
        this.kitPropsGroup.add(l);
        this.flickerLights.push({ light: l, base: 3.8, phase: Math.random() * 6.28 });
        pointLightBudget--;
      } else if (prop.kind === 'energy_pylon' && pointLightBudget > 0) {
        const l = new THREE.PointLight(0x00e5ff, 3.2, 14);
        l.position.copy(prop.position).add(new THREE.Vector3(0, 3.0, 0));
        this.kitPropsGroup.add(l);
        this.flickerLights.push({ light: l, base: 3.2, phase: Math.random() * 6.28 });
        pointLightBudget--;
      }
    }
  }

  public setForegroundActive(active: boolean): void {
    if (!active) {
      this.paused = true;
      soundEngine.stopMusic();
      // Release large offscreen bloom/render-target buffers in non-foreground state
      this.composer.setSize(1, 1);
      this.bloomPass.resolution.set(1, 1);
    } else {
      this.applyQuality();
    }
  }

  private buildLevelEnvironment(): void {
    // Cleanup old
    for (const b of this.bots) b.destroy(this.scene);
    this.bots = [];
    this.gore.clear();
    this.projectiles.clear();
    this.disposeObjectTree(this.levelGroup);
    while (this.levelGroup.children.length > 0) {
      this.levelGroup.remove(this.levelGroup.children[0]);
    }
    this.redFlagMesh = undefined;
    this.blueFlagMesh = undefined;
    this.extractionMesh = undefined;
    this.redFlagDroppedPos = null;
    this.blueFlagDroppedPos = null;

    this.animatedPrisms = [];
    this.pickupVisuals = [];
    this.liftMeshes = [];
    this.ventMeshes = [];
    this.barrierMeshes = [];
    this.killShards = [];
    this.redFlagVis = undefined;
    this.blueFlagVis = undefined;
    this.playerLavaCooldown = 0;
    this.botLavaCooldowns.clear();
    this.theme = pickTheme(this.seed, this.stage, this.lastThemeId);
    this.lastThemeId = this.theme.id;
    this.activeMutator = pickStageMutator(this.seed, this.stage, this.settings.mutatorPreference, this.lastMutatorId);
    this.lastMutatorId = this.activeMutator.id;
    this.scene.background = new THREE.Color(this.theme.sky);
    this.scene.fog = new THREE.FogExp2(this.theme.fog, this.theme.fogDensity);
    this.hemiLight.color.setHex(this.theme.ambientSky);
    this.hemiLight.groundColor.setHex(this.theme.ambientGround);
    this.sunLight.color.setHex(this.theme.sunColor);

    // Procedural Gothic-Industrial Megastructure Skybox Dome + PBR IBL Environment
    const skyTex = createSkyboxTexture(this.theme);
    skyTex.mapping = THREE.EquirectangularReflectionMapping;
    if (this.envRT) {
      this.envRT.dispose();
      this.envRT = null;
    }
    this.envRT = this.pmrem.fromEquirectangular(skyTex);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 1.15;

    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(280, 24, 16),
      new THREE.MeshBasicMaterial({
        map: skyTex,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      })
    );
    skyDome.userData.disposeMap = true;
    this.levelGroup.add(skyDome);

    this.level = generateLevel(this.mode, this.seed, this.stage, this.lastLayoutId);
    this.lastLayoutId = this.level.layoutId;

    // Exclude moving-lift blocks from static AO mesh so dynamic lift meshes render cleanly
    const liftIndices = new Set(this.level.movingLifts.map((l) => l.blockIndex));
    const staticBlocks = this.level.blocks.map((b, idx) =>
      liftIndices.has(idx)
        ? { ...b, minY: -1000, maxY: -999, minX: 0, maxX: 0.1, minZ: 0, maxZ: 0.1 }
        : b
    );
    const aoGroup = buildBakedAOLevelGroup(staticBlocks, this.materials, this.theme);
    this.levelGroup.add(aoGroup);

    // Dynamic Moving Hydraulic Lifts
    for (const lift of this.level.movingLifts) {
      const b = this.level.blocks[lift.blockIndex];
      const w = b.maxX - b.minX;
      const h = b.maxY - b.minY;
      const d = b.maxZ - b.minZ;
      const liftMesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.materials.hazard);
      liftMesh.position.set((b.minX + b.maxX) * 0.5, (b.minY + b.maxY) * 0.5, (b.minZ + b.maxZ) * 0.5);
      liftMesh.userData.isSharedMaterial = true;
      this.levelGroup.add(liftMesh);
      this.liftMeshes.push(liftMesh);
    }

    // Pulsing Floor Vents (telegraphed thermal updrafts)
    for (const vent of this.level.pulsingVents) {
      const ventMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(vent.radius * 0.85, vent.radius, 0.24, 16),
        new THREE.MeshBasicMaterial({ color: this.theme.accent, transparent: true, opacity: 0.75 })
      );
      ventMesh.position.set(vent.position.x, vent.position.y + 0.12, vent.position.z);
      this.levelGroup.add(ventMesh);
      this.ventMeshes.push(ventMesh);
    }

    // Gauntlet Energy Lockdown Barriers
    for (let i = 0; i < this.level.encounterHubs.length; i++) {
      const hub = this.level.encounterHubs[i];
      if (hub.doorBlockIndex === undefined) continue;
      const b = this.level.blocks[hub.doorBlockIndex];
      const w = Math.max(2, b.maxX - b.minX);
      const d = Math.max(0.4, b.maxZ - b.minZ);
      const barrierMesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, 8.5, d),
        new THREE.MeshBasicMaterial({
          color: 0xff3b1f,
          transparent: true,
          opacity: 0.38,
          side: THREE.DoubleSide,
        })
      );
      barrierMesh.position.set((b.minX + b.maxX) * 0.5, hub.floorY + 4.25, (b.minZ + b.maxZ) * 0.5);
      barrierMesh.visible = false;
      this.levelGroup.add(barrierMesh);
      this.barrierMeshes.push({ mesh: barrierMesh, hubIdx: i });
    }

    // Glowing Molten Lava Hazard Pits
    for (const pit of this.level.hazardPits) {
      const w = pit.maxX - pit.minX;
      const d = pit.maxZ - pit.minZ;
      const lavaMesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), this.lavaMat);
      lavaMesh.rotation.x = -Math.PI / 2;
      lavaMesh.position.set((pit.minX + pit.maxX) / 2, pit.lavaY, (pit.minZ + pit.maxZ) / 2);
      lavaMesh.userData.isSharedMaterial = true;
      this.levelGroup.add(lavaMesh);
    }

    // Modular Blender Arena Kit Props, Jump Pads, Teleporters, Extraction Portal, & Sconce Lights
    this.levelGroup.add(this.kitPropsGroup);
    this.populateArenaKitProps();

    // Floating accent prisms over powerups / key nodes
    const prismMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(this.theme.accentSecondary).multiplyScalar(1.6),
      toneMapped: false,
      wireframe: false,
    });
    const prismGeo = new THREE.OctahedronGeometry(0.45);
    for (const pk of this.level.pickups) {
      if (pk.kind === 'overcharge' || pk.kind === 'velocity') {
        const prism = new THREE.Mesh(prismGeo, prismMat);
        prism.position.copy(pk.position).add(new THREE.Vector3(0, 1.9, 0));
        this.levelGroup.add(prism);
        this.animatedPrisms.push(prism);
      }
    }

    // 3D PBR + Emissive Pickups with Holo-Recharge Pads
    for (const pk of this.level.pickups) {
      const vis = createPickupVisual(pk.kind);
      vis.group.position.copy(pk.position);
      this.levelGroup.add(vis.group);
      pk.mesh = vis.group;
      this.pickupVisuals.push({ pk, vis });
    }

    // 3D Waving CTF Flags + Base Pedestals + Team Sky-Beacons
    if (this.mode === 'ctf' && this.level.redFlagPos && this.level.blueFlagPos) {
      const redVis = createCtfFlagVisual('red');
      redVis.pedestalGroup.position.copy(this.level.redFlagPos);
      this.levelGroup.add(redVis.pedestalGroup);
      redVis.flagGroup.position.copy(this.level.redFlagPos);
      this.levelGroup.add(redVis.flagGroup);
      this.redFlagMesh = redVis.flagGroup;
      this.redFlagVis = redVis;

      const blueVis = createCtfFlagVisual('blue');
      blueVis.pedestalGroup.position.copy(this.level.blueFlagPos);
      this.levelGroup.add(blueVis.pedestalGroup);
      blueVis.flagGroup.position.copy(this.level.blueFlagPos);
      this.levelGroup.add(blueVis.flagGroup);
      this.blueFlagMesh = blueVis.flagGroup;
      this.blueFlagVis = blueVis;
    }
  }

  launchMultiplayerMatch(mode: GameModeType, seed: string, stage = 1): void {
    this.ctfLimit = this.settings.ctfLimit || 3;
    this.startMatch(mode, seed, stage);
    if (this.net.isHost()) {
      const peers = this.net.getPeers();
      for (const peer of peers) {
        if (peer.id === 'host') continue;
        const assignedTeam: Team =
          mode === 'ctf' ? peer.team : mode === 'gauntlet' ? 'blue' : 'none';
        this.net.sendToPeer(
          peer.id,
          {
            type: 'start',
            mode,
            seed,
            stage,
            ctfLimit: this.ctfLimit,
            assignedTeam,
            peers,
          },
          true
        );
      }
    }
  }

  private loadLevel(): void {
    this.buildLevelEnvironment();
    this.remotePlayers.clear();

    // Spawn Player
    const playerTeam: Team = this.net.isActive()
      ? this.mode === 'ctf'
        ? this.net.localTeam
        : this.mode === 'gauntlet'
        ? 'blue'
        : 'none'
      : this.mode === 'ctf'
      ? 'blue'
      : 'none';
    const pSpawn =
      this.level.spawns.find((s) => s.team === playerTeam) ?? this.level.spawns[0];
    this.player.resetForSpawn(
      pSpawn.position,
      pSpawn.yaw,
      playerTeam,
      this.mode === 'gauntlet' ? 0 : 1.5
    );
    this.viewmodel.setWeapon(this.player.currentWeapon);

    // Spawn Remote Human Players (P2P)
    let redHumans = playerTeam === 'red' ? 1 : 0;
    let blueHumans = playerTeam === 'blue' ? 1 : 0;
    if (this.net.isActive()) {
      let peerIdx = 0;
      for (const peer of this.net.getPeers()) {
        if (peer.id === this.net.localId) continue;
        const rTeam: Team = this.mode === 'ctf' ? peer.team : this.mode === 'gauntlet' ? 'blue' : 'none';
        if (rTeam === 'red') redHumans++;
        if (rTeam === 'blue') blueHumans++;
        const pool = this.level.spawns.filter((s) => s.team === rTeam);
        const sp = (pool.length > 0 ? pool : this.level.spawns)[(peerIdx + 1) % Math.max(1, pool.length || this.level.spawns.length)] ?? this.level.spawns[0];
        const arch: ArchetypeId = rTeam === 'red' ? 'gladiator_red' : rTeam === 'blue' ? 'gladiator_blue' : 'gladiator_gold';
        const rp = new BotEntity(peer.id, peer.name, arch, rTeam, true, this.scene);
        rp.setCallsign(peer.name, rTeam);
        rp.spawnAt(sp.position.clone().add(new THREE.Vector3((peerIdx - 1) * 1.5, 0, 0)), sp.yaw);
        rp.netTargetPos.copy(rp.pos);
        rp.netTargetYaw = rp.yaw;
        this.remotePlayers.set(peer.id, rp);
        this.bots.push(rp);
        peerIdx++;
      }
    }

    // Spawn Enemies or Bots
    if (this.mode === 'gauntlet') {
      if (this.level.encounterHubs.length > 0) {
        // Entry hub spawns wave without locking the exit so player can push forward
        this.spawnGauntletHubWave(0, false);
      } else {
        const archetypes: ArchetypeId[] = ['trooper', 'shredder', 'bastion', 'wraith'];
        const count = 8 + this.stage * 4;
        for (let i = 0; i < count; i++) {
          const wp =
            this.level.waypoints[
              Math.min(
                this.level.waypoints.length - 1,
                1 + (i % Math.max(1, this.level.waypoints.length - 1))
              )
            ];
          const arch = archetypes[(i + this.stage) % archetypes.length];
          const bot = new BotEntity(`enemy_${i}`, arch.toUpperCase(), arch, 'red', false, this.scene);
          bot.maxHealth = Math.round(bot.maxHealth * this.activeMutator.enemyHpMult);
          const offset = new THREE.Vector3((Math.random() - 0.5) * 6, 0.5, (Math.random() - 0.5) * 6);
          bot.spawnAt(wp.position.clone().add(offset));
          this.bots.push(bot);
        }
      }
      const mutNote = this.activeMutator.id !== 'none' ? ` — ${this.activeMutator.name}` : '';
      this.showAnnouncement(`STAGE ${this.stage}: ${this.theme.name}${mutNote}`);
    } else if (this.mode === 'deathmatch') {
      const names = ['KHORN', 'VALKYR', 'SLAG-9', 'REAPER', 'VORTEX', 'IRONCLAD', 'TITAN', 'NEXUS'];
      const archs: ArchetypeId[] = ['gladiator_red', 'gladiator_gold', 'gladiator_blue', 'bastion'];
      const dmBotCount = Math.min(8, 6 + Math.floor((this.stage - 1) / 2));
      for (let i = 0; i < dmBotCount; i++) {
        const sp = this.level.spawns[(i + 1) % this.level.spawns.length] ?? this.level.spawns[0];
        const bot = new BotEntity(`bot_${i}`, names[i % names.length], archs[i % archs.length], 'none', true, this.scene);
        bot.maxHealth = Math.round(bot.maxHealth * this.activeMutator.enemyHpMult);
        bot.spawnAt(sp.position.clone(), sp.yaw);
        this.bots.push(bot);
      }
      const mutNote = this.activeMutator.id !== 'none' ? ` [${this.activeMutator.name}]` : '';
      this.showAnnouncement(`DEATHMATCH STAGE ${this.stage} — ${this.fragLimit} FRAGS${mutNote}`);
    } else if (this.mode === 'ctf') {
      const redNames = ['RED-APEX', 'RED-FANG', 'RED-MAUL', 'RED-CLAW', 'RED-VIPER', 'RED-BASTION'];
      const blueNames = ['BLUE-AEGIS', 'BLUE-BOLT', 'BLUE-VANGUARD', 'BLUE-TALON', 'BLUE-WARDEN'];
      const redSpawns = this.level.spawns.filter((s) => s.team === 'red');
      const blueSpawns = this.level.spawns.filter((s) => s.team === 'blue');
      const redCount = Math.max(0, 6 - redHumans);
      const blueCount = Math.max(0, 6 - blueHumans);
      for (let i = 0; i < redCount; i++) {
        const sp = redSpawns[i % redSpawns.length] ?? this.level.spawns[0];
        const jitter = i >= redSpawns.length ? new THREE.Vector3(((i % 3) - 1) * 2.4, 0, Math.floor(i / 3) * 2.0) : new THREE.Vector3();
        const bot = new BotEntity(`red_${i}`, redNames[i % redNames.length], 'gladiator_red', 'red', true, this.scene);
        bot.maxHealth = Math.round(bot.maxHealth * this.activeMutator.enemyHpMult);
        bot.spawnAt(sp.position.clone().add(jitter), sp.yaw);
        this.bots.push(bot);
      }
      for (let i = 0; i < blueCount; i++) {
        const sp = blueSpawns[i % blueSpawns.length] ?? this.level.spawns[0];
        const jitter = i >= blueSpawns.length ? new THREE.Vector3(((i % 3) - 1) * 2.4, 0, Math.floor(i / 3) * 2.0) : new THREE.Vector3();
        const bot = new BotEntity(`blue_${i}`, blueNames[i % blueNames.length], 'gladiator_blue', 'blue', true, this.scene);
        bot.maxHealth = Math.round(bot.maxHealth * this.activeMutator.enemyHpMult);
        bot.spawnAt(sp.position.clone().add(jitter), sp.yaw);
        this.bots.push(bot);
      }
      const mutNote = this.activeMutator.id !== 'none' ? ` [${this.activeMutator.name}]` : '';
      this.showAnnouncement(`CTF STAGE ${this.stage} — ${this.ctfLimit} CAPTURES${mutNote}`);
    }

    // Pre-compile WebGL shaders on stage load (async via KHR_parallel_shader_compile when supported)
    try {
      const r = this.renderer as THREE.WebGLRenderer & { compileAsync?: (s: THREE.Scene, c: THREE.Camera) => Promise<void> };
      if (typeof r.compileAsync === 'function') {
        r.compileAsync(this.scene, this.camera).catch(() => {});
      } else {
        this.renderer.compile(this.scene, this.camera);
      }
    } catch {
      // Ignore compile failures on unready textures
    }
  }

  private pickSafeBotSpawn(team: Team) {
    const candidates = this.level.spawns.filter((s) => team === 'none' || s.team === team);
    const pool = candidates.length > 0 ? candidates : this.level.spawns;
    const sorted = [...pool].sort(
      (a, b) => b.position.distanceToSquared(this.player.pos) - a.position.distanceToSquared(this.player.pos)
    );
    const topK = sorted.slice(0, Math.min(3, sorted.length));
    return topK[Math.floor(Math.random() * topK.length)] ?? pool[0];
  }

  private addFury(points: number, badge?: string): void {
    this.furyPoints = Math.min(100, this.furyPoints + points);
    this.furyDecayDelay = 3.5;
    if (badge) {
      this.furyBadge = badge;
      this.furyBadgeTimer = 2.0;
    }
  }

  private getFuryRank(): string {
    if (this.furyPoints >= 94) return 'FERRO-GOD';
    if (this.furyPoints >= 82) return 'S';
    if (this.furyPoints >= 66) return 'A';
    if (this.furyPoints >= 48) return 'B';
    if (this.furyPoints >= 30) return 'C';
    if (this.furyPoints >= 15) return 'D';
    return '';
  }

  private spawnGauntletHubWave(hubIdx: number, lockRoom: boolean): void {
    const hub = this.level.encounterHubs[hubIdx];
    if (!hub) return;
    hub.state = 'locked';
    hub.wavesSpawned++;

    if (lockRoom && hub.doorBlockIndex !== undefined) {
      const b = this.level.blocks[hub.doorBlockIndex];
      b.minY = hub.floorY;
      b.maxY = hub.floorY + 12;
      const bm = this.barrierMeshes.find((m) => m.hubIdx === hubIdx);
      if (bm) bm.mesh.visible = true;
    }

    const archetypes: ArchetypeId[] = ['trooper', 'shredder', 'bastion', 'wraith'];
    const hpMult = this.activeMutator.enemyHpMult;
    const count = Math.max(2, hub.spawnPoints.length);

    for (let i = 0; i < count; i++) {
      const arch = archetypes[(hubIdx * 3 + hub.wavesSpawned + i + this.stage) % archetypes.length];
      const bot = new BotEntity(
        `hub_${hubIdx}_w${hub.wavesSpawned}_enemy_${i}_${this.bots.length}`,
        arch.toUpperCase(),
        arch,
        'red',
        false,
        this.scene
      );
      bot.maxHealth = Math.round(bot.maxHealth * hpMult);
      const sp = hub.spawnPoints[i % Math.max(1, hub.spawnPoints.length)];
      const pos = sp
        ? sp.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.6, 0.4, (Math.random() - 0.5) * 1.6))
        : new THREE.Vector3(
            hub.center.x + Math.cos((i / count) * Math.PI * 2) * 4,
            hub.floorY + 0.5,
            hub.center.z + Math.sin((i / count) * Math.PI * 2) * 4
          );
      bot.spawnAt(pos, Math.atan2(this.player.pos.x - pos.x, this.player.pos.z - pos.z));
      this.bots.push(bot);
    }

    if (hub.isBossHub && hub.wavesSpawned === 1) {
      const cycle = this.stage % 9;
      const bossArch: ArchetypeId =
        cycle === 3 ? 'bastion' : cycle === 6 ? 'wraith' : 'gladiator_gold';
      const bossTitle =
        cycle === 3
          ? 'BASTION OVERLORD'
          : cycle === 6
          ? 'APEX VOID WRAITH'
          : 'CHAMPION OVERLORD';
      const boss = new BotEntity(
        `boss_stage_${this.stage}`,
        bossTitle,
        bossArch,
        'red',
        false,
        this.scene
      );
      boss.configureAsBoss(bossTitle, this.stage);
      const bPos = new THREE.Vector3(hub.center.x, hub.floorY + 0.6, hub.center.z - 4);
      boss.spawnAt(bPos, 0);
      this.bots.push(boss);
      this.showAnnouncement(`BOSS ENCOUNTER — ${bossTitle}!`);
    } else if (lockRoom && hub.wavesSpawned === 1) {
      this.showAnnouncement('SECTOR LOCKDOWN — ELIMINATE HOSTILES!');
    }
  }

  private getRemainingGauntletEnemies(): number {
    const alive = this.bots.filter((b) => b.alive).length;
    if (this.mode !== 'gauntlet' || this.level.encounterHubs.length === 0) return alive;
    let pending = 0;
    for (const h of this.level.encounterHubs) {
      if (h.state !== 'cleared') {
        const remainingWaves = Math.max(0, h.wavesTotal - h.wavesSpawned);
        pending += remainingWaves * Math.max(2, h.spawnPoints.length);
        if (h.isBossHub && h.wavesSpawned === 0) pending += 1;
      }
    }
    return alive + pending;
  }

  private getGauntletHubProgress(): string {
    if (this.mode !== 'gauntlet' || this.level.encounterHubs.length === 0) return '';
    const total = this.level.encounterHubs.length;
    const cleared = this.level.encounterHubs.filter((h) => h.state === 'cleared').length;
    const active = this.level.encounterHubs.find((h) => h.state === 'locked');
    if (active) return `SECTOR LOCKDOWN (${cleared}/${total})`;
    return `SECTORS ${cleared}/${total}`;
  }

  private spawnKillDropShards(origin: THREE.Vector3): void {
    const kinds: ('health' | 'armor' | 'ammo')[] = ['health', 'armor', 'ammo'];
    for (let i = 0; i < 2; i++) {
      const kind = kinds[Math.floor(Math.random() * kinds.length)];
      const color = kind === 'health' ? 0x22c55e : kind === 'armor' ? 0x38bdf8 : 0xfacc15;
      const mesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.28, 0),
        new THREE.MeshBasicMaterial({ color, toneMapped: false })
      );
      const pos = origin.clone().add(new THREE.Vector3(0, 0.7, 0));
      mesh.position.copy(pos);
      this.levelGroup.add(mesh);
      const ang = Math.random() * Math.PI * 2;
      this.killShards.push({
        mesh,
        pos,
        vel: new THREE.Vector3(Math.cos(ang) * 4.5, 5.5 + Math.random() * 2.5, Math.sin(ang) * 4.5),
        kind,
        life: 14,
      });
    }
  }

  private showAnnouncement(text: string): void {
    this.announcementText = text;
    this.announcementTimer = 2.4;
    soundEngine.announce(text);
  }

  private registerKill(killerId: string, victimId: string, weaponLabel: string): void {
    const killerBot = this.bots.find((b) => b.id === killerId);
    const victimBot = this.bots.find((b) => b.id === victimId);

    const killerName = killerId === 'player' ? 'YOU' : killerBot?.name ?? 'ARENA';
    const victimName = victimId === 'player' ? 'YOU' : victimBot?.name ?? 'HOSTILE';
    const killerTeam: Team = killerId === 'player' ? this.player.team : killerBot?.team ?? 'none';
    const victimTeam: Team = victimId === 'player' ? this.player.team : victimBot?.team ?? 'none';

    if (killerId === 'player' && victimId !== 'player') {
      this.player.kills++;
      this.player.killStreak++;
      const vampBonus =
        this.player.augments.vampiricHeal + this.activeMutator.vampHealOnKill;
      if (vampBonus > 0) {
        this.player.health = Math.min(this.player.maxHealth, this.player.health + vampBonus);
      }

      const now = performance.now();
      if (now - this.player.lastKillTime < 4000) {
        this.player.multiKillCount++;
      } else {
        this.player.multiKillCount = 1;
      }
      this.player.lastKillTime = now;

      if (!this.firstBloodDone) {
        this.firstBloodDone = true;
        this.showAnnouncement('FIRST SCRAP!');
      } else if (this.player.multiKillCount === 2) {
        this.showAnnouncement('TWIN WRECK!');
      } else if (this.player.multiKillCount === 3) {
        this.showAnnouncement('TRIPLE SHRED!');
      } else if (this.player.multiKillCount === 4) {
        this.showAnnouncement('SLAGSTORM!');
      } else if (this.player.multiKillCount >= 5) {
        this.showAnnouncement('CARNAGE!');
      } else if (this.player.killStreak === 10) {
        this.showAnnouncement('APEX OVERLORD!');
      }

      this.hitMarkerKind = 2;
      this.hitMarkerTimer = 0.25;
      soundEngine.playHitMarker(true);
      let furyGain = 18;
      let styleTag = '';
      if (weaponLabel === 'RING-OUT!') {
        furyGain += 18;
        styleTag = 'RING-OUT!';
      } else if (victimBot && this.player.pos.distanceTo(victimBot.pos) > 35) {
        furyGain += 15;
        styleTag = 'LONGSHOT!';
      } else if (victimBot && !victimBot.grounded && victimBot.vel.y > 1.5) {
        furyGain += 15;
        styleTag = 'AIRSHOT!';
      }
      if (this.lastKillWeapon && this.lastKillWeapon !== weaponLabel) {
        furyGain += 10;
        if (!styleTag) styleTag = 'ARSENAL SWAP!';
      }
      this.lastKillWeapon = weaponLabel;
      this.addFury(furyGain, styleTag || undefined);
      if (styleTag && this.player.multiKillCount < 2) {
        this.showAnnouncement(styleTag);
      }
      if (victimBot?.isBoss || (victimBot && victimBot.lastOverkill >= 35) || this.player.multiKillCount >= 2) {
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.028);
      }
      if (this.player.multiKillCount < 2 && Math.random() < 0.45) {
        soundEngine.playTaunt(this.playerTauntVoice);
      }
    } else if (killerBot && victimId !== killerId) {
      killerBot.kills++;
      if (victimId === 'player' || Math.random() < 0.3) {
        let bv = this.botTauntVoices.get(killerBot.id);
        if (!bv) {
          bv = this.pickRandomTauntVoice();
          this.botTauntVoices.set(killerBot.id, bv);
        }
        soundEngine.playTaunt(bv);
      }
    }

    if (this.mode === 'deathmatch') {
      if (this.player.kills >= this.fragLimit) {
        this.matchOver = true;
        this.stageWon = true;
        this.winnerText = `VICTORY — STAGE ${this.stage} CHAMPION!`;
      } else if (killerBot && killerBot.kills >= this.fragLimit) {
        this.matchOver = true;
        this.stageWon = false;
        this.winnerText = `${killerBot.name} WINS THE MATCH!`;
      }
    }

    this.killFeed.unshift({
      id: this.nextKillId++,
      killer: killerName,
      victim: victimName,
      weapon: weaponLabel,
      killerTeam,
      victimTeam,
      timestamp: performance.now(),
    });
    if (this.killFeed.length > 5) this.killFeed.pop();
  }

  private applySmartAssist(
    input: InputState,
    eye: THREE.Vector3,
    lookDir: THREE.Vector3,
    dt: number
  ): { aimDir: THREE.Vector3; autoFireReady: boolean } {
    const useAssist = input.usingTouch || input.usingGamepad;
    let bestDir = lookDir.clone();
    let autoFireReady = false;

    if (!useAssist && !this.settings.mobileAutoFire) {
      return { aimDir: bestDir, autoFireReady: false };
    }

    const assistCone = input.usingTouch ? 0.24 : 0.16; // radians
    let bestDot = Math.cos(assistCone);
    let bestTargetDir: THREE.Vector3 | null = null;

    for (const b of this.bots) {
      if (!b.alive) continue;
      if (this.player.team !== 'none' && b.team === this.player.team) continue;
      const toB = b.getCenter().sub(eye);
      const dist = toB.length();
      if (dist > 45) continue;
      toB.normalize();
      const dot = lookDir.dot(toB);
      if (dot > bestDot) {
        const hit = raycastBlocks(eye, toB, dist, this.level.blocks);
        if (!hit || hit.distance >= dist - 0.8) {
          bestDot = dot;
          bestTargetDir = toB;
        }
      }
    }

    if (bestTargetDir) {
      // Look Assist: gently pull camera toward visible target in cone
      if (input.usingTouch && this.settings.lookAssistStrength > 0.01) {
        const targetYaw = Math.atan2(-bestTargetDir.x, -bestTargetDir.z);
        let diffYaw = targetYaw - this.player.yaw;
        while (diffYaw > Math.PI) diffYaw -= Math.PI * 2;
        while (diffYaw < -Math.PI) diffYaw += Math.PI * 2;

        const targetPitch = Math.asin(Math.max(-0.98, Math.min(0.98, bestTargetDir.y)));
        const diffPitch = targetPitch - this.player.pitch;

        const pull = Math.min(1, dt * 6.5 * this.settings.lookAssistStrength);
        this.player.yaw += diffYaw * pull;
        this.player.pitch += diffPitch * pull;
      }

      // Aim Assist: bullet magnetism toward target
      const mag = this.settings.aimAssistStrength;
      if (mag > 0.01) {
        bestDir.lerp(bestTargetDir, 0.72 * mag).normalize();
      }

      if (bestDot > Math.cos(0.11)) {
        autoFireReady = true;
      }
    } else if (input.usingTouch && this.settings.lookAssistStrength > 0.01) {
      // Subtle horizon leveling on mobile so players never get stuck staring at floor/ceiling
      this.player.pitch = THREE.MathUtils.lerp(this.player.pitch, 0, Math.min(1, dt * 0.7 * this.settings.lookAssistStrength));
    }

    return { aimDir: bestDir, autoFireReady };
  }

  private handlePlayerWeapons(input: InputState, aimDir: THREE.Vector3, autoFireReady: boolean, targets: DamageableTarget[], dt: number): void {
    const p = this.player;
    const wId = p.currentWeapon;
    const def = WEAPONS[wId];
    const dmgMult =
      p.augments.damageMult *
      this.activeMutator.playerDamageMult *
      (p.overchargeTimer > 0 ? 2.0 : 1.0);
    const rateMult =
      p.augments.fireRateMult *
      this.activeMutator.fireRateMult *
      (1 + (this.furyPoints / 100) * 0.12) *
      (p.overchargeTimer > 0 ? 1.35 : 1.0);
    const splashMult = p.augments.splashRadiusMult * this.activeMutator.splashMult;

    const eye = p.getEyePosition();
    const spawnPos = eye.clone().addScaledVector(aimDir, 0.75);

    // Hydra-6 Alt-Fire hold-to-load up to 6 rockets + target lock-on while charging
    if (wId === 'hydra') {
      if (input.altFireHeld && p.hydraChambered < 6 && p.ammo.hydra > p.hydraChambered) {
        p.hydraChargeTimer -= dt;
        if (p.hydraChargeTimer <= 0) {
          p.hydraChambered++;
          p.hydraChargeTimer = 0.24 / rateMult;
          soundEngine.playHydraLoad(p.hydraChambered);
          this.viewmodel.triggerChamberClick(p.hydraChambered);
        }
      }
      if (input.altFireHeld) {
        const minDot = Math.cos((18 * Math.PI) / 180);
        let bestBot: { id: string; name: string; dot: number } | null = null;
        for (const t of targets) {
          if (!t.alive || t.id === 'player') continue;
          if (p.team !== 'none' && t.team === p.team) continue;
          const toT = t.center.clone().sub(eye);
          const dist = toT.length();
          if (dist > 85 || dist < 1.2) continue;
          toT.divideScalar(dist);
          const dot = toT.dot(aimDir);
          if (dot >= minDot && (!bestBot || dot > bestBot.dot)) {
            const hit = raycastBlocks(eye, toT, dist, this.level.blocks);
            if (!hit || hit.distance >= dist - 0.8) {
              const botObj = this.bots.find((b) => b.id === t.id);
              bestBot = { id: t.id, name: botObj?.name ?? 'TARGET', dot };
            }
          }
        }
        if (bestBot) {
          if (this.hydraLockTargetId === bestBot.id) {
            const wasLocked = this.hydraLockProgress >= 1.0;
            this.hydraLockProgress = Math.min(1.0, this.hydraLockProgress + dt / 0.28);
            if (!wasLocked && this.hydraLockProgress >= 1.0) {
              soundEngine.playUiClick();
            }
          } else {
            this.hydraLockTargetId = bestBot.id;
            this.hydraLockName = bestBot.name;
            this.hydraLockProgress = dt / 0.28;
          }
        } else {
          this.hydraLockProgress = Math.max(0, this.hydraLockProgress - dt * 1.4);
          if (this.hydraLockProgress <= 0) {
            this.hydraLockTargetId = null;
            this.hydraLockName = null;
          }
        }
      } else if (!input.altFireHeld && !input.altFireJustReleased) {
        this.hydraLockTargetId = null;
        this.hydraLockName = null;
        this.hydraLockProgress = 0;
      }

      if (input.altFireJustReleased && p.hydraChambered > 0) {
        const count = p.hydraChambered;
        const lockedId = this.hydraLockProgress >= 1.0 ? (this.hydraLockTargetId ?? undefined) : undefined;
        p.hydraChambered = 0;
        this.hydraLockTargetId = null;
        this.hydraLockName = null;
        this.hydraLockProgress = 0;
        p.ammo.hydra = Math.max(0, p.ammo.hydra - count);
        p.fireCooldown = 0.65 / rateMult;
        soundEngine.playWeaponFire('hydra', true);
        this.viewmodel.triggerFire(true);
        if (this.net.isGuest()) {
          this.net.sendToHost(
            {
              type: 'c_fire',
              weapon: 'hydra',
              alt: true,
              origin: [spawnPos.x, spawnPos.y, spawnPos.z],
              dir: [aimDir.x, aimDir.y, aimDir.z],
              homingTargetId: lockedId,
            },
            true
          );
          return;
        }
        const right = new THREE.Vector3().crossVectors(aimDir, new THREE.Vector3(0, 1, 0)).normalize();
        const up = new THREE.Vector3().crossVectors(right, aimDir).normalize();

        for (let i = 0; i < count; i++) {
          const ang = (i / count) * Math.PI * 2;
          const pKind = count > 1 ? 'micro_rocket' : 'rocket';
          const spiral =
            count > 1
              ? {
                  baseDir: aimDir.clone(),
                  right: right.clone(),
                  up: up.clone(),
                  angle: ang,
                  speed: 11.5,
                  maxRadius: 0.56,
                }
              : undefined;
          this.projectiles.spawnProjectile(
            pKind,
            'player',
            p.team,
            lockedId ? 'Hydra-6 Homing' : 'Hydra-6 Salvo',
            spawnPos,
            aimDir.clone().multiplyScalar(36),
            dmgMult,
            splashMult,
            spiral,
            lockedId
          );
        }
        return;
      }
    } else {
      this.hydraLockTargetId = null;
      this.hydraLockName = null;
      this.hydraLockProgress = 0;
    }

    const wantPrimary = input.fireHeld || (input.usingTouch && this.settings.mobileAutoFire && autoFireReady);

    if (wantPrimary && p.fireCooldown <= 0 && p.ammo[wId] < def.ammoPerShot) {
      const nextReady = WEAPON_ORDER.find((id) => p.ammo[id] >= WEAPONS[id].ammoPerShot);
      if (nextReady && nextReady !== wId) {
        p.prevWeapon = p.currentWeapon;
        p.currentWeapon = nextReady;
        p.zoomed = false;
        this.viewmodel.setWeapon(nextReady);
        soundEngine.playUiClick();
      }
      return;
    }

    if (wantPrimary && p.fireCooldown <= 0 && p.ammo[wId] >= def.ammoPerShot) {
      p.ammo[wId] -= def.ammoPerShot;
      p.fireCooldown = def.primaryCooldown / rateMult;
      const isHeavy = wId === 'hydra' || wId === 'railgun' || wId === 'singularity';
      this.fireBloom = Math.min(1, this.fireBloom + (isHeavy ? 0.85 : 0.45));
      p.screenShake = Math.max(p.screenShake, isHeavy ? 0.16 : 0.06);
      if (isHeavy) p.fovKick = Math.max(p.fovKick, 3.2);
      soundEngine.playWeaponFire(wId, false);
      this.viewmodel.triggerFire(isHeavy);
      if (input.usingGamepad) this.input.rumble(isHeavy ? 95 : 65, isHeavy ? 0.4 : 0.22, isHeavy ? 0.75 : 0.45, this.settings.gamepadVibration);

      if (this.net.isGuest()) {
        const fOrigin = wId === 'prism' || wId === 'railgun' ? eye : spawnPos;
        this.net.sendToHost(
          {
            type: 'c_fire',
            weapon: wId,
            alt: false,
            origin: [fOrigin.x, fOrigin.y, fOrigin.z],
            dir: [aimDir.x, aimDir.y, aimDir.z],
          },
          true
        );
        return;
      }

      if (wId === 'hydra') {
        this.projectiles.spawnProjectile('rocket', 'player', p.team, def.name, spawnPos, aimDir.clone().multiplyScalar(36), dmgMult, splashMult);
      } else if (wId === 'shredder') {
        for (let i = 0; i < 10; i++) {
          const d = aimDir.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.22, (Math.random() - 0.5) * 0.16, (Math.random() - 0.5) * 0.22)).normalize();
          this.projectiles.spawnProjectile('shard', 'player', p.team, def.name, spawnPos, d.multiplyScalar(42), dmgMult, splashMult);
        }
      } else if (wId === 'prism') {
        const nozzlePos = this.viewmodel.getMuzzleWorldPos();
        const res = this.projectiles.fireHitscan(eye, aimDir, 90, 0x00e5ff, 44 * dmgMult, 12, false, 'player', p.team, def.name, this.level.blocks, targets, true, nozzlePos);
        if (res.hitEnemy) {
          this.hitMarkerKind = res.killedEnemy ? 2 : res.headshot ? 3 : 1;
          this.hitMarkerTimer = 0.16;
          if (!res.killedEnemy) soundEngine.playHitMarker(false);
        }
      } else if (wId === 'cleaver') {
        this.projectiles.spawnProjectile('cleaver', 'player', p.team, def.name, spawnPos, aimDir.clone().multiplyScalar(38), dmgMult, splashMult);
      } else if (wId === 'sludge') {
        this.projectiles.spawnProjectile('sludge', 'player', p.team, def.name, spawnPos, aimDir.clone().multiplyScalar(25).add(new THREE.Vector3(0, 3, 0)), dmgMult, splashMult);
      } else if (wId === 'railgun') {
        const nozzlePos = p.zoomed ? eye.clone().addScaledVector(aimDir, 0.65) : this.viewmodel.getMuzzleWorldPos();
        const res = this.projectiles.fireHitscan(eye, aimDir, 150, 0xa855f7, 95 * dmgMult, 16, true, 'player', p.team, def.name, this.level.blocks, targets, false, nozzlePos);
        if (res.hitEnemy) {
          this.hitMarkerKind = res.killedEnemy ? 2 : res.headshot ? 3 : 1;
          this.hitMarkerTimer = 0.2;
          if (!res.killedEnemy) soundEngine.playHitMarker(false);
          if (res.headshot && this.player.multiKillCount < 2) {
            this.showAnnouncement('SKULLCRACK!');
          }
        }
      } else if (wId === 'singularity') {
        this.projectiles.spawnProjectile('singularity', 'player', p.team, def.name, spawnPos, aimDir.clone().multiplyScalar(14), dmgMult, splashMult);
      }
      return;
    }

    // Alternate Fire (non-hydra)
    if (input.altFireJustPressed && wId !== 'hydra' && p.fireCooldown <= 0) {
      if (wId === 'railgun') {
        p.zoomed = !p.zoomed;
        p.fireCooldown = def.altCooldown;
        soundEngine.playRailgunZoom();
        return;
      }
      if (p.ammo[wId] < def.altAmmoCost) return;
      p.ammo[wId] -= def.altAmmoCost;
      p.fireCooldown = def.altCooldown / rateMult;
      soundEngine.playWeaponFire(wId, true);
      this.viewmodel.triggerFire(true);
      if (input.usingGamepad) this.input.rumble(105, 0.45, 0.8, this.settings.gamepadVibration);

      if (this.net.isGuest()) {
        this.net.sendToHost(
          {
            type: 'c_fire',
            weapon: wId,
            alt: true,
            origin: [spawnPos.x, spawnPos.y, spawnPos.z],
            dir: [aimDir.x, aimDir.y, aimDir.z],
          },
          true
        );
        return;
      }

      if (wId === 'shredder') {
        this.projectiles.spawnProjectile('canister', 'player', p.team, 'Shrapnel Canister', spawnPos, aimDir.clone().multiplyScalar(28).add(new THREE.Vector3(0, 4, 0)), dmgMult, splashMult);
      } else if (wId === 'prism') {
        const nozzlePos = this.viewmodel.getMuzzleWorldPos();
        const aimPoint = eye.clone().addScaledVector(aimDir, 45);
        const orbDir = aimPoint.sub(nozzlePos).normalize();
        this.projectiles.spawnProjectile('prism_orb', 'player', p.team, 'Resonance Orb', nozzlePos, orbDir.multiplyScalar(15), dmgMult, splashMult);
      } else if (wId === 'cleaver') {
        this.projectiles.spawnProjectile('cleaver_exp', 'player', p.team, 'Explosive Cleaver', spawnPos, aimDir.clone().multiplyScalar(32), dmgMult, splashMult);
      } else if (wId === 'sludge') {
        this.projectiles.spawnProjectile('sludge_mega', 'player', p.team, 'Mega Sludge', spawnPos, aimDir.clone().multiplyScalar(22).add(new THREE.Vector3(0, 4, 0)), dmgMult, splashMult);
      } else if (wId === 'singularity') {
        // Gravity Repulsor Pulse: launch all enemies in front skyward!
        this.projectiles.spawnRepulsorWave(eye.clone().addScaledVector(aimDir, 1.5), aimDir);
        for (const t of targets) {
          if (!t.alive || t.id === 'player') continue;
          const dist = t.center.distanceTo(eye);
          if (dist < 16) {
            const push = t.center.clone().sub(eye).normalize();
            push.y = 1.1;
            push.normalize().multiplyScalar(22);
            t.applyDamage(25 * dmgMult, push, 'player', 'Gravity Repulsor');
          }
        }
      }
    }
  }

  update(dt: number): HUDState {
    const input = this.input.poll(dt, this.settings);
    if (input.pausePressed && !this.matchOver && !this.stageCleared) {
      this.paused = !this.paused;
      if (this.paused) this.input.exitPointerLock();
    }

    if (this.fireBloom > 0) this.fireBloom = Math.max(0, this.fireBloom - dt * 4.2);
    if (this.furyBadgeTimer > 0) {
      this.furyBadgeTimer -= dt;
      if (this.furyBadgeTimer <= 0) this.furyBadge = '';
    }
    if (this.furyDecayDelay > 0) {
      this.furyDecayDelay -= dt;
    } else if (this.furyPoints > 0) {
      this.furyPoints = Math.max(0, this.furyPoints - dt * 6.5);
    }
    for (let i = this.damagePopups3D.length - 1; i >= 0; i--) {
      this.damagePopups3D[i].timer -= dt;
      this.damagePopups3D[i].worldPos.y += dt * 1.4;
      if (this.damagePopups3D[i].timer <= 0) this.damagePopups3D.splice(i, 1);
    }

    const inHitstop = this.hitstopTimer > 0;
    if (inHitstop) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
    }

    if (!this.paused && !this.matchOver && !this.stageCleared && !inHitstop) {
      const gravity = 26 * this.activeMutator.gravityMult;
      const mutatorSpeedMult =
        this.activeMutator.playerSpeedMult * (1 + (this.furyPoints / 100) * 0.12);

      // Update moving hydraulic lifts and pulsing floor vents before movement
      this.updateDynamicArenaElements(dt);

      const prevWeapon = this.player.currentWeapon;
      this.player.update(
        dt,
        input,
        this.level.blocks,
        this.level.jumpPads,
        this.level.teleporters,
        gravity,
        mutatorSpeedMult
      );
      if (this.player.currentWeapon !== prevWeapon) {
        this.viewmodel.setWeapon(this.player.currentWeapon);
      }

      // Void kill check
      if (this.player.alive && this.player.pos.y < this.level.bounds.killY) {
        this.player.takeDamage(999);
        this.registerKill('void', 'player', 'VOID');
      }

      // Molten Lava Hazard Pit check (Player)
      if (this.playerLavaCooldown > 0) this.playerLavaCooldown -= dt;
      if (this.player.alive && this.playerLavaCooldown <= 0) {
        const isVolatile = this.activeMutator.lavaDamageMult > 1.2;
        for (const pit of this.level.hazardPits) {
          if (
            this.player.pos.x >= pit.minX &&
            this.player.pos.x <= pit.maxX &&
            this.player.pos.z >= pit.minZ &&
            this.player.pos.z <= pit.maxZ &&
            this.player.pos.y <= pit.lavaY + 0.55
          ) {
            this.playerLavaCooldown = 0.45;
            this.player.vel.y = Math.max(this.player.vel.y, isVolatile ? 14.0 : 11.5);
            this.gore.spawnSparks(this.player.pos, 0xff6b1a, isVolatile ? 16 : 10, 9);
            this.gore.spawnSmokePlume(this.player.pos, 0x3f2418, 3, 2.5);
            soundEngine.playExplosion(isVolatile);
            const died = this.player.takeDamage(Math.round(22 * this.activeMutator.lavaDamageMult));
            if (died) {
              this.registerKill('lava', 'player', 'MAGMA PIT');
            }
            break;
          }
        }
      }

      // Respawn player in DM/CTF with 1.5s spawn shield
      if (!this.player.alive && this.player.respawnTimer <= 0) {
        if (this.mode === 'gauntlet') {
          this.matchOver = true;
          this.winnerText = `FALLEN ON STAGE ${this.stage}`;
        } else {
          const spList = this.level.spawns.filter((s) => this.player.team === 'none' || s.team === this.player.team);
          const sp = spList[Math.floor(Math.random() * spList.length)] ?? this.level.spawns[0];
          this.player.resetForSpawn(sp.position, sp.yaw, this.player.team, 1.5);
        }
      }

      // Build damageable targets list
      const targets: DamageableTarget[] = [
        {
          id: 'player',
          team: this.player.team,
          alive: this.player.alive,
          pos: this.player.pos,
          center: this.player.pos.clone().add(new THREE.Vector3(0, 0.9, 0)),
          headPos: this.player.getEyePosition(),
          radius: this.player.radius,
          height: this.player.height,
          applyDamage: (amt, kb, ownerId, wLabel, attackerPos) => {
            const died = this.player.takeDamage(amt, kb, attackerPos);
            if (amt > 0) {
              this.input.rumble(110, 0.5, 0.8, this.settings.gamepadVibration);
            }
            if (died) {
              if (this.player.carryingFlag !== 'none') {
                if (this.player.carryingFlag === 'red') this.redFlagDroppedPos = this.player.pos.clone();
                if (this.player.carryingFlag === 'blue') this.blueFlagDroppedPos = this.player.pos.clone();
                this.player.carryingFlag = 'none';
              }
              this.registerKill(ownerId, 'player', wLabel);
            }
          },
        },
        ...this.bots.map((b) => ({
          id: b.id,
          team: b.team,
          alive: b.alive,
          pos: b.pos,
          center: b.getCenter(),
          headPos: b.getHeadPos(),
          radius: b.radius,
          height: b.height,
          applyPull: (v: THREE.Vector3) => { b.vel.add(v); },
          applyDamage: (amt: number, kb: THREE.Vector3, ownerId: string, wLabel: string) => {
            const died = b.takeDamage(amt, kb, ownerId);
            if (ownerId === 'player') {
              const isCrit = amt >= 70;
              this.damagePopups3D.push({
                id: this.nextPopupId++,
                worldPos: b.getHeadPos().add(new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.35, (Math.random() - 0.5) * 0.5)),
                text: `${Math.round(amt)}${isCrit ? '!' : ''}`,
                color: isCrit ? '#facc15' : '#f8fafc',
                crit: isCrit,
                timer: 0.65,
              });
              if (this.damagePopups3D.length > 14) this.damagePopups3D.shift();
              if (isCrit) {
                this.addFury(12, 'CRIT!');
                this.hitstopTimer = Math.max(this.hitstopTimer, 0.024);
              }
              if (!died) {
                this.hitMarkerKind = isCrit ? 3 : 1;
                this.hitMarkerTimer = 0.14;
                soundEngine.playHitMarker(false);
              }
            }
            if (died) {
              const isOverkill =
                b.lastOverkill >= 35 || /Hydra|Canister|RESONANCE|Singularity|Explosive|Railgun/i.test(wLabel);
              if (isOverkill) {
                b.triggerDeath(true);
                soundEngine.playGib();
                this.gore.spawnGibExplosion(b.pos, 14);
              } else {
                b.triggerDeath(false);
                this.gore.spawnBloodSpray(b.getCenter(), 14);
                this.gore.spawnDecal(b.pos);
              }
              if (b.carryingFlag !== 'none') {
                if (b.carryingFlag === 'red') this.redFlagDroppedPos = b.pos.clone();
                if (b.carryingFlag === 'blue') this.blueFlagDroppedPos = b.pos.clone();
                b.carryingFlag = 'none';
              }
              this.spawnKillDropShards(b.pos);
              this.registerKill(ownerId, b.id, wLabel);
            }
          },
        })),
      ];

      // Assist & Weapons
      const eye = this.player.getEyePosition();
      const lookDir = this.player.getLookDirection();
      const { aimDir, autoFireReady } = this.applySmartAssist(input, eye, lookDir, dt);
      if (this.player.alive) {
        this.handlePlayerWeapons(input, aimDir, autoFireReady, targets, dt);
      }

      // Encounter Director (Gauntlet room lockdowns + Boss Phase 2 summon)
      if (this.mode === 'gauntlet' && !this.net.isGuest()) {
        this.updateEncounterDirector();
      }

      // Update Bots & Remote Human Players
      const aiTargets = [
        { id: 'player', pos: this.player.pos, team: this.player.team, alive: this.player.alive },
        ...this.bots.map((b) => ({ id: b.id, pos: b.pos, team: b.team, alive: b.alive })),
      ];
      const botSkillMult =
        this.mode === 'ctf'
          ? 1.35 + Math.max(0, this.stage - 1) * 0.14
          : 1 + Math.max(0, this.stage - 1) * 0.12;

      for (const bot of this.bots) {
        if (bot.isRemoteHuman || this.net.isGuest()) {
          bot.stepRemoteInterpolation(dt);
          bot.updateSprite(this.camera.position, dt);
          continue;
        }
        if (!bot.alive && bot.isBotPlayer && bot.respawnTimer <= 0) {
          const sp = this.pickSafeBotSpawn(bot.team);
          bot.spawnAt(sp.position, sp.yaw);
          this.gore.spawnSparks(sp.position, 0x38bdf8, 8, 6);
        }

        // Recovery if a bot is stuck for 6+ seconds
        if (bot.alive && bot.isStuck) {
          bot.isStuck = false;
          if (bot.isBotPlayer) {
            const sp = this.pickSafeBotSpawn(bot.team);
            bot.spawnAt(sp.position, sp.yaw);
            this.gore.spawnSparks(sp.position, 0x38bdf8, 8, 6);
          } else if (this.level.waypoints.length > 0) {
            const wp = this.level.waypoints[Math.floor(Math.random() * this.level.waypoints.length)];
            bot.pos.copy(wp.position).add(new THREE.Vector3(0, 0.4, 0));
            bot.vel.set(0, 0, 0);
          }
        }

        let objPos: THREE.Vector3 | null = null;
        if (this.mode === 'ctf' && this.level.redFlagPos && this.level.blueFlagPos) {
          const ownBase = bot.team === 'red' ? this.level.redFlagPos : this.level.blueFlagPos;
          const enemyBase = bot.team === 'red' ? this.level.blueFlagPos : this.level.redFlagPos;
          const ownDropped = bot.team === 'red' ? this.redFlagDroppedPos : this.blueFlagDroppedPos;
          const enemyDropped = bot.team === 'red' ? this.blueFlagDroppedPos : this.redFlagDroppedPos;
          const enemyCarrier =
            bot.team === 'red'
              ? (this.player.alive && this.player.carryingFlag === 'red'
                  ? this.player.pos
                  : this.bots.find((b) => b.alive && b.carryingFlag === 'red')?.pos ?? null)
              : (this.bots.find((b) => b.alive && b.carryingFlag === 'blue')?.pos ?? null);
          const friendlyCarrier =
            bot.team === 'blue'
              ? (this.player.alive && this.player.carryingFlag === 'red'
                  ? this.player.pos
                  : this.bots.find((b) => b.alive && b.team === 'blue' && b.carryingFlag !== 'none')?.pos ?? null)
              : (this.bots.find((b) => b.alive && b.team === 'red' && b.carryingFlag !== 'none')?.pos ?? null);
          const isDefender = bot.id.endsWith('_0') || bot.id.endsWith('_1');

          if (bot.carryingFlag !== 'none') {
            // Scoring run: sprint straight home
            objPos = ownBase;
          } else if (ownDropped) {
            // Dropped friendly flag: everyone prioritizes recovering it
            objPos = ownDropped;
          } else if (enemyCarrier && (isDefender || bot.pos.distanceTo(enemyCarrier) < 42)) {
            // Aggressively intercept the enemy flag carrier!
            objPos = enemyCarrier;
          } else if (isDefender) {
            // Dedicated Defenders actively patrol base perimeter & hunt intruders within 46m
            const threatNearBase = aiTargets.find(
              (t) => t.alive && t.team !== bot.team && t.pos.distanceTo(ownBase) < 46
            );
            if (threatNearBase) {
              objPos = threatNearBase.pos;
            } else {
              const phase = bot.id.endsWith('_0') ? 0 : Math.PI;
              const sideSign = bot.team === 'red' ? 1 : -1;
              objPos = ownBase.clone().add(
                new THREE.Vector3(Math.sin(this.animTime * 0.9 + phase) * 10, 0, sideSign * 8)
              );
            }
          } else if (friendlyCarrier) {
            // Escort friendly carrier & clear interceptors around them
            const threatNearCarrier = aiTargets.find(
              (t) => t.alive && t.team !== bot.team && t.pos.distanceTo(friendlyCarrier) < 22
            );
            objPos = threatNearCarrier ? threatNearCarrier.pos : friendlyCarrier;
          } else {
            // Flag Runners aggressively steal enemy flag
            objPos = enemyDropped ?? enemyBase;
          }
        } else if (this.mode === 'deathmatch' && bot.alive && bot.health < bot.maxHealth * 0.55) {
          let bestPkDist = Infinity;
          for (const pk of this.level.pickups) {
            if (pk.cooldown <= 0 && (pk.kind === 'health' || pk.kind === 'armor' || pk.kind === 'overcharge')) {
              const d = bot.pos.distanceToSquared(pk.position);
              if (d < bestPkDist) {
                bestPkDist = d;
                objPos = pk.position;
              }
            }
          }
        }

        bot.updateAI(
          dt,
          this.level.blocks,
          this.level.jumpPads,
          this.level.waypoints,
          aiTargets,
          objPos,
          (origin, dir, shooter, kind) => {
            this.handleBotShoot(origin, dir, shooter, kind, targets);
          },
          gravity,
          botSkillMult,
          this.level.hazardPits
        );

        // Bot Void-Kill & Out-of-Bounds Check (fixes permanent softlocks!)
        if (
          bot.alive &&
          (bot.pos.y < this.level.bounds.killY ||
            Math.abs(bot.pos.x) > Math.max(Math.abs(this.level.bounds.minX), Math.abs(this.level.bounds.maxX)) + 16 ||
            Math.abs(bot.pos.z) > Math.max(Math.abs(this.level.bounds.minZ), Math.abs(this.level.bounds.maxZ)) + 16)
        ) {
          const creditRecent =
            bot.lastDamagerId && performance.now() - bot.lastDamagerTime < 5000
              ? bot.lastDamagerId
              : 'void';
          bot.takeDamage(9999);
          bot.triggerDeath(true);
          if (bot.carryingFlag !== 'none') {
            // Return void-dropped flag straight to base so it's never unreachable
            if (bot.carryingFlag === 'red') this.redFlagDroppedPos = null;
            if (bot.carryingFlag === 'blue') this.blueFlagDroppedPos = null;
            bot.carryingFlag = 'none';
          }
          this.registerKill(creditRecent, bot.id, creditRecent === 'void' ? 'VOID' : 'RING-OUT!');
        }

        // Molten Lava Hazard Pit check (Bots)
        const bCd = Math.max(0, (this.botLavaCooldowns.get(bot.id) ?? 0) - dt);
        this.botLavaCooldowns.set(bot.id, bCd);
        if (bot.alive && bCd <= 0) {
          for (const pit of this.level.hazardPits) {
            if (
              bot.pos.x >= pit.minX &&
              bot.pos.x <= pit.maxX &&
              bot.pos.z >= pit.minZ &&
              bot.pos.z <= pit.maxZ &&
              bot.pos.y <= pit.lavaY + 0.55
            ) {
              this.botLavaCooldowns.set(bot.id, 0.5);
              bot.vel.y = Math.max(bot.vel.y, 11.5);
              this.gore.spawnSparks(bot.pos, 0xff6b1a, 8, 8);
              const died = bot.takeDamage(22);
              if (died) {
                bot.triggerDeath(false);
                this.gore.spawnBloodSpray(bot.getCenter(), 10);
                this.gore.spawnDecal(bot.pos);
                this.registerKill('lava', bot.id, 'MAGMA PIT');
              }
              break;
            }
          }
        }

        bot.updateSprite(this.camera.position, dt);
      }

      // Projectiles & Gore
      this.projectiles.update(dt, this.level.blocks, targets);
      soundEngine.updateListener(this.camera.position, lookDir);
      soundEngine.syncProjectileTravelLoops(this.projectiles.projectiles, this.camera.position);
      this.gore.update(dt, this.level.blocks, this.camera.position);
      this.updateKillShards(dt);

      // Pickups
      const pickupMult = this.activeMutator.id === 'overcharged_pickups' ? 1.5 : 1.0;
      for (const pk of this.level.pickups) {
        if (pk.cooldown > 0) {
          pk.cooldown -= dt;
          if (pk.mesh) pk.mesh.visible = pk.cooldown <= 0;
          continue;
        }
        if (pk.mesh) {
          pk.mesh.visible = true;
          pk.mesh.lookAt(this.camera.position);
        }
        if (this.player.alive && this.player.pos.distanceTo(pk.position) < 1.8) {
          let taken = false;
          if (pk.kind === 'health' && this.player.health < this.player.maxHealth) {
            this.player.health = Math.min(this.player.maxHealth, this.player.health + 35 * pickupMult);
            taken = true;
          } else if (pk.kind === 'armor' && this.player.armor < this.player.maxArmor) {
            this.player.armor = Math.min(this.player.maxArmor, this.player.armor + 50 * pickupMult);
            taken = true;
          } else if (pk.kind === 'ammo') {
            for (const k of Object.keys(this.player.ammo) as (keyof typeof this.player.ammo)[]) {
              this.player.ammo[k] = Math.min(WEAPONS[k].maxAmmo, this.player.ammo[k] + Math.ceil(WEAPONS[k].maxAmmo * 0.35 * pickupMult));
            }
            taken = true;
          } else if (pk.kind === 'overcharge') {
            this.player.overchargeTimer = 15 * pickupMult;
            this.showAnnouncement('OVERCHARGE — 2X DAMAGE!');
            taken = true;
          } else if (pk.kind === 'velocity') {
            this.player.velocityTimer = 15 * pickupMult;
            this.showAnnouncement('VELOCITY BOOST!');
            taken = true;
          }
          if (taken) {
            pk.cooldown = pk.respawnTime * this.activeMutator.pickupRespawnMult;
            if (pk.mesh) pk.mesh.visible = false;
            soundEngine.playPickup();
          }
        }
      }

      // Gauntlet Extraction check
      const remainingEnemies = this.getRemainingGauntletEnemies();
      if (this.mode === 'gauntlet' && this.level.extractionPos) {
        if (this.extractionMesh) {
          this.extractionMesh.rotation.z += dt * (remainingEnemies === 0 ? 3.5 : 0.6);
          (this.extractionMesh.material as THREE.MeshBasicMaterial).color.setHex(remainingEnemies === 0 ? 0x00ffcc : 0x334155);
        }
        if (this.extractionRing) {
          this.extractionRing.rotation.z += dt * (remainingEnemies === 0 ? 2.8 : 0.4);
          this.extractionRing.scale.setScalar(remainingEnemies === 0 ? 1.06 + Math.sin(this.animTime * 6) * 0.05 : 0.92);
        }
        if (remainingEnemies === 0 && this.player.pos.distanceTo(this.level.extractionPos) < 2.8) {
          this.stageCleared = true;
          this.pendingAugmentPicks = this.stage % 3 === 0 ? 2 : 1;
          this.input.exitPointerLock();
          soundEngine.announce('STAGE CLEARED!');
        }
      }

      // CTF Flag Logic
      if (this.mode === 'ctf' && this.level.redFlagPos && this.level.blueFlagPos) {
        this.updateCTF();
      }

      // P2P Multiplayer Network Sync (20Hz)
      if (this.net.isActive()) {
        this.stepNetworkSync(dt, targets);
      }
    }

    // Camera transform + FOV + Shake + smooth stair step interpolation
    const eye = this.player.getEyePosition();
    if (!this.camYInit || Math.abs(eye.y - this.smoothCamY) > 2.2) {
      this.smoothCamY = eye.y;
      this.camYInit = true;
    } else if (this.player.grounded && eye.y > this.smoothCamY && eye.y - this.smoothCamY <= 1.1) {
      this.smoothCamY = THREE.MathUtils.lerp(this.smoothCamY, eye.y, Math.min(1, dt * 18));
    } else {
      this.smoothCamY = eye.y;
    }
    const shakeX = (Math.random() - 0.5) * this.player.screenShake * 0.35;
    const shakeY = (Math.random() - 0.5) * this.player.screenShake * 0.35;
    this.camera.position.set(eye.x + shakeX, this.smoothCamY + shakeY, eye.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.player.yaw;
    this.camera.rotation.x = this.player.pitch;
    this.camera.rotation.z = 0;

    const targetFov = (this.player.zoomed ? 38 : this.settings.fov) + this.player.fovKick;
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 14));
      this.camera.updateProjectionMatrix();
    }

    this.updateArenaAtmosphere(dt, this.camera.position);

    const horizSpeed = Math.hypot(this.player.vel.x, this.player.vel.z);
    this.viewmodel.update(
      dt,
      horizSpeed,
      this.player.grounded,
      this.player.zoomed,
      input.lookDeltaX,
      input.lookDeltaY,
      input.moveX,
      this.player.vel.y,
      this.player.hydraChambered
    );

    if (this.hitMarkerTimer > 0) this.hitMarkerTimer -= dt;
    if (this.announcementTimer > 0) this.announcementTimer -= dt;

    // Render with ACES Filmic + UnrealBloomPass (or direct on Low quality)
    this.composer.render();

    const def = WEAPONS[this.player.currentWeapon];
    const scores: ScoreEntry[] = [
      { id: 'player', name: 'YOU', team: this.player.team, kills: this.player.kills, deaths: this.player.deaths, isPlayer: true },
      ...this.bots.filter((b) => b.isBotPlayer).map((b) => ({
        id: b.id, name: b.name, team: b.team, kills: b.kills, deaths: b.deaths, isPlayer: false,
      })),
    ].sort((a, b) => b.kills - a.kills);

    const activeBoss = this.bots.find((b) => b.alive && b.isBoss);
    const remainingEnemies =
      this.mode === 'gauntlet' ? this.getRemainingGauntletEnemies() : this.bots.filter((b) => b.alive).length;
    let relDmgAngle = this.player.lastDamageAngle - this.player.yaw;
    while (relDmgAngle > Math.PI) relDmgAngle -= Math.PI * 2;
    while (relDmgAngle < -Math.PI) relDmgAngle += Math.PI * 2;

    // Crosshair Target Readout
    const camEye = this.player.getEyePosition();
    const camDir = this.player.getLookDirection();
    let crosshairTarget: HUDState['crosshairTarget'] = null;
    let bestTargetDot = 0.99;
    for (const b of this.bots) {
      if (!b.alive) continue;
      if (this.player.team !== 'none' && b.team === this.player.team) continue;
      const toB = b.getCenter().sub(camEye);
      const dist = toB.length();
      if (dist > 110 || dist < 0.5) continue;
      toB.normalize();
      const dot = camDir.dot(toB);
      if (dot > bestTargetDot) {
        const hit = raycastBlocks(camEye, toB, dist, this.level.blocks);
        if (!hit || hit.distance >= dist - 0.8) {
          bestTargetDot = dot;
          crosshairTarget = {
            name: b.isBoss ? b.bossName : b.name,
            health: Math.ceil(b.health),
            maxHealth: b.maxHealth,
            dist: Math.round(dist),
          };
        }
      }
    }

    // Project floating damage popups to screen percentage coordinates
    const damagePopups: HUDState['damagePopups'] = [];
    for (const dp of this.damagePopups3D) {
      const proj = dp.worldPos.clone().project(this.camera);
      if (proj.z > -1 && proj.z < 1) {
        damagePopups.push({
          id: dp.id,
          x: (proj.x * 0.5 + 0.5) * 100,
          y: (-proj.y * 0.5 + 0.5) * 100,
          text: dp.text,
          color: dp.color,
          crit: dp.crit,
        });
      }
    }

    // Compact Tactical Radar Blips (player-yaw-aligned, range 48m)
    const radarBlips: HUDState['radarBlips'] = [];
    const cosY = Math.cos(this.player.yaw);
    const sinY = Math.sin(this.player.yaw);
    const pushBlip = (wp: THREE.Vector3, kind: HUDState['radarBlips'][number]['kind'], clampEdge = false) => {
      const vx = wp.x - this.player.pos.x;
      const vz = wp.z - this.player.pos.z;
      // Rotate world offset into player-local radar coordinates (+Z is backward, -Z is forward)
      let lx = (vx * cosY - vz * sinY) / 48;
      let lz = (vx * sinY + vz * cosY) / 48;
      const mag = Math.hypot(lx, lz);
      if (mag > 1) {
        if (!clampEdge) return;
        lx /= mag;
        lz /= mag;
      }
      radarBlips.push({ dx: lx, dz: lz, kind });
    };

    for (const b of this.bots) {
      if (!b.alive) continue;
      const isAlly = this.player.team !== 'none' && b.team === this.player.team;
      pushBlip(b.pos, isAlly ? 'ally' : 'enemy');
    }
    for (const pk of this.level.pickups) {
      if (pk.cooldown <= 0 && (pk.kind === 'overcharge' || pk.kind === 'velocity' || pk.kind === 'armor')) {
        pushBlip(pk.position, 'pickup');
      }
    }
    if (this.mode === 'ctf' && this.level.redFlagPos && this.level.blueFlagPos) {
      pushBlip(this.redFlagDroppedPos ?? this.level.redFlagPos, 'flag_red', true);
      pushBlip(this.blueFlagDroppedPos ?? this.level.blueFlagPos, 'flag_blue', true);
    }
    if (this.mode === 'gauntlet' && this.level.extractionPos) {
      pushBlip(this.level.extractionPos, 'exit', true);
    }

    return {
      health: Math.ceil(this.player.health),
      maxHealth: this.player.maxHealth,
      armor: Math.ceil(this.player.armor),
      weaponName: def.name,
      weaponSlot: def.slot,
      ammo: this.player.ammo[this.player.currentWeapon],
      maxAmmo: def.maxAmmo,
      hydraChambered: this.player.hydraChambered,
      hydraLockName: this.hydraLockName,
      hydraLockProgress: this.hydraLockProgress,
      zoomed: this.player.zoomed,
      overcharge: this.player.overchargeTimer,
      velocity: this.player.velocityTimer,
      mode: this.mode,
      stage: this.stage,
      enemiesRemaining: remainingEnemies,
      extractionReady: this.mode === 'gauntlet' && remainingEnemies === 0,
      redScore: this.redScore,
      blueScore: this.blueScore,
      fragLimit: this.fragLimit,
      carryingFlag: this.player.carryingFlag,
      hitMarker: this.hitMarkerTimer > 0 ? this.hitMarkerKind : 0,
      damageFlash: this.player.damageFlash,
      damageDirAngle: relDmgAngle,
      damageDirAlpha: Math.min(1, this.player.lastDamageTimer * 1.4),
      invulnActive: this.player.invulnTimer > 0,
      mutatorName: this.activeMutator.name,
      mutatorDesc: this.activeMutator.desc,
      themeName: this.theme.name,
      hubProgress: this.getGauntletHubProgress(),
      boss: activeBoss
        ? {
            name: activeBoss.bossName,
            health: Math.ceil(activeBoss.health),
            maxHealth: activeBoss.maxHealth,
            phase2: activeBoss.bossPhase2,
          }
        : null,
      killFeed: this.killFeed,
      scores,
      announcement: this.announcementTimer > 0 ? this.announcementText : '',
      matchOver: this.matchOver,
      winnerText: this.winnerText,
      stageCleared: this.stageCleared,
      stageWon: this.stageWon,
      pendingAugmentPicks: this.pendingAugmentPicks,
      fireBloom: this.fireBloom,
      furyPoints: Math.round(this.furyPoints),
      furyRank: this.getFuryRank(),
      furyBadge: this.furyBadge,
      crosshairTarget,
      damagePopups,
      radarBlips,
      usingGamepad: input.usingGamepad,
      usingTouch: input.usingTouch,
    };
  }

  private handleBotShoot(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    shooter: BotEntity,
    kind: BotAttackKind,
    targets: DamageableTarget[]
  ): void {
    const dmgScale = (shooter.isBoss ? 1.25 : 1.0) * this.activeMutator.enemyDamageMult;

    if (kind === 'shredder_slash') {
      const target = targets.find((t) => t.id === 'player');
      if (target && target.alive && origin.distanceTo(target.center) <= 3.6) {
        const kb = dir.clone().multiplyScalar(9);
        kb.y = 3;
        target.applyDamage(14 * dmgScale, kb, shooter.id, 'Chain-Blades', shooter.pos);
        this.gore.spawnSparks(target.center, 0xff5511, 8, 7);
        return;
      }
      this.projectiles.spawnProjectile(
        'enemy_bolt',
        shooter.id,
        shooter.team,
        'Chain-Arc',
        origin,
        dir.clone().multiplyScalar(25),
        0.78 * dmgScale,
        1.0
      );
    } else if (kind === 'bastion_flak') {
      for (let i = -1; i <= 1; i++) {
        const spread = dir.clone().add(new THREE.Vector3(i * 0.06, 0.02, -i * 0.06)).normalize();
        this.projectiles.spawnProjectile(
          'enemy_bolt',
          shooter.id,
          shooter.team,
          'Heavy Flak',
          origin,
          spread.multiplyScalar(31),
          0.75 * dmgScale,
          1.0
        );
      }
    } else if (kind === 'bastion_mortar') {
      const launch = dir.clone().multiplyScalar(22).add(new THREE.Vector3(0, 5.2, 0));
      this.projectiles.spawnProjectile(
        'enemy_mortar',
        shooter.id,
        shooter.team,
        'Siege Mortar',
        origin,
        launch,
        dmgScale,
        1.0
      );
    } else if (kind === 'wraith_rail') {
      this.projectiles.fireHitscan(
        origin,
        dir,
        130,
        0xa855f7,
        24 * dmgScale,
        10,
        false,
        shooter.id,
        shooter.team,
        'Void Rail',
        this.level.blocks,
        targets,
        false
      );
    } else if (kind === 'gladiator_shotgun') {
      for (let i = 0; i < 4; i++) {
        const d = dir
          .clone()
          .add(new THREE.Vector3((Math.random() - 0.5) * 0.05, (Math.random() - 0.5) * 0.03, (Math.random() - 0.5) * 0.05))
          .normalize();
        this.projectiles.spawnProjectile(
          'shard',
          shooter.id,
          shooter.team,
          'Flak Scatter',
          origin,
          d.multiplyScalar(40),
          0.72 * dmgScale,
          1.0
        );
      }
    } else {
      this.projectiles.spawnProjectile(
        'enemy_bolt',
        shooter.id,
        shooter.team,
        'Plasma Carbine',
        origin,
        dir.clone().multiplyScalar(30),
        0.92 * dmgScale,
        1.0
      );
    }
  }

  private updateDynamicArenaElements(dt: number): void {
    // Moving hydraulic lifts
    for (let i = 0; i < this.level.movingLifts.length; i++) {
      const lift = this.level.movingLifts[i];
      const b = this.level.blocks[lift.blockIndex];
      const prevMaxY = b.maxY;
      lift.prevY = lift.currentY;
      lift.phase += dt * lift.speed;
      const t = 0.5 - 0.5 * Math.cos(lift.phase);
      lift.currentY = lift.minY + t * (lift.maxY - lift.minY);
      b.minY = lift.currentY - lift.thickness;
      b.maxY = lift.currentY;
      const dy = b.maxY - prevMaxY;
      const mesh = this.liftMeshes[i];
      if (mesh) {
        mesh.position.y = (b.minY + b.maxY) * 0.5;
      }

      if (Math.abs(dy) > 0.0001) {
        if (
          this.player.alive &&
          this.player.pos.x + this.player.radius > b.minX &&
          this.player.pos.x - this.player.radius < b.maxX &&
          this.player.pos.z + this.player.radius > b.minZ &&
          this.player.pos.z - this.player.radius < b.maxZ &&
          Math.abs(this.player.pos.y - prevMaxY) < 0.45
        ) {
          this.player.pos.y += dy;
          if (dy > 0) this.player.grounded = true;
        }
        for (const bot of this.bots) {
          if (
            bot.alive &&
            bot.pos.x + bot.radius > b.minX &&
            bot.pos.x - bot.radius < b.maxX &&
            bot.pos.z + bot.radius > b.minZ &&
            bot.pos.z - bot.radius < b.maxZ &&
            Math.abs(bot.pos.y - prevMaxY) < 0.45
          ) {
            bot.pos.y += dy;
            if (dy > 0) bot.grounded = true;
          }
        }
      }
    }

    // Pulsing floor vents (telegraphed thermal updrafts)
    for (let i = 0; i < this.level.pulsingVents.length; i++) {
      const vent = this.level.pulsingVents[i];
      if (vent.damageCooldown && vent.damageCooldown > 0) vent.damageCooldown -= dt;
      vent.phase = (vent.phase + dt * this.activeMutator.ventSpeedMult) % vent.period;
      const activeStart = vent.period - vent.activeDuration;
      const telegraphStart = activeStart - vent.telegraphDuration;
      const isActive = vent.phase >= activeStart;
      const isTelegraph = !isActive && vent.phase >= telegraphStart;
      const vMesh = this.ventMeshes[i];
      if (vMesh) {
        const mat = vMesh.material as THREE.MeshBasicMaterial;
        mat.color.setHex(isActive ? 0xff4500 : isTelegraph ? 0xfacc15 : this.theme.accent);
        mat.opacity = isActive ? 0.95 : isTelegraph ? 0.8 : 0.45;
      }
      if (isTelegraph && Math.random() < dt * 7) {
        this.gore.spawnSteamPuff(vent.position, new THREE.Vector3(0, 1, 0));
      }
      if (isActive) {
        if (Math.random() < dt * 16) {
          this.gore.spawnSparks(vent.position, 0xff6b1a, 2, 7);
        }
        if (
          this.player.alive &&
          Math.hypot(this.player.pos.x - vent.position.x, this.player.pos.z - vent.position.z) < vent.radius &&
          Math.abs(this.player.pos.y - vent.position.y) < 2.4 &&
          this.player.vel.y < 10
        ) {
          this.player.vel.y = 13.5;
          this.player.grounded = false;
          if (!vent.damageCooldown || vent.damageCooldown <= 0) {
            vent.damageCooldown = 0.5;
            this.player.takeDamage(Math.round(8 * this.activeMutator.lavaDamageMult), undefined, vent.position);
          }
        }
      }
    }
  }

  private updateEncounterDirector(): void {
    const hubs = this.level.encounterHubs;
    if (hubs.length === 0) return;

    // Activate next pending hub when player steps inside its bounds
    for (let i = 0; i < hubs.length; i++) {
      const h = hubs[i];
      if (
        h.state === 'pending' &&
        this.player.pos.x >= h.minX &&
        this.player.pos.x <= h.maxX &&
        this.player.pos.z >= h.minZ &&
        this.player.pos.z <= h.maxZ
      ) {
        this.spawnGauntletHubWave(i, true);
        break;
      }
    }

    // Spawn reinforcement wave or unlock cleared active hub
    const aliveBots = this.bots.filter((b) => b.alive);
    for (let i = 0; i < hubs.length; i++) {
      const h = hubs[i];
      if (h.state === 'locked' && aliveBots.length === 0) {
        if (h.wavesSpawned < h.wavesTotal && !h.isBossHub) {
          this.spawnGauntletHubWave(i, false);
          this.showAnnouncement('REINFORCEMENT WAVE INCOMING!');
          break;
        }
        h.state = 'cleared';
        if (h.doorBlockIndex !== undefined) {
          const b = this.level.blocks[h.doorBlockIndex];
          b.minY = -999;
          b.maxY = -998;
          const bm = this.barrierMeshes.find((m) => m.hubIdx === i);
          if (bm) bm.mesh.visible = false;
          this.showAnnouncement('SECTOR UNLOCKED — ADVANCE!');
        }
      }
    }

    // Milestone Boss Phase 2 reinforcement portal summon at 50% HP
    const boss = aliveBots.find((b) => b.isBoss);
    if (boss && boss.bossPhase2 && !this.bossPhase2MinionsSpawned) {
      this.bossPhase2MinionsSpawned = true;
      this.showAnnouncement(`${boss.bossName} ENRAGED — REINFORCEMENTS!`);
      const mArchs: ArchetypeId[] = ['shredder', 'wraith'];
      for (let m = 0; m < 2; m++) {
        const minion = new BotEntity(
          `boss_minion_${this.stage}_${m}`,
          mArchs[m].toUpperCase(),
          mArchs[m],
          'red',
          false,
          this.scene
        );
        const offset = new THREE.Vector3(m === 0 ? -4.5 : 4.5, 0.5, 2.5);
        minion.spawnAt(boss.pos.clone().add(offset));
        this.bots.push(minion);
      }
    }
  }

  private updateKillShards(dt: number): void {
    const pCenter = this.player.pos.clone().add(new THREE.Vector3(0, 0.9, 0));
    for (let i = this.killShards.length - 1; i >= 0; i--) {
      const sh = this.killShards[i];
      sh.life -= dt;
      sh.vel.y -= 18 * dt;
      sh.pos.addScaledVector(sh.vel, dt);
      // Bounce lightly at floor height
      const floorHit = raycastBlocks(
        new THREE.Vector3(sh.pos.x, sh.pos.y + 1.0, sh.pos.z),
        new THREE.Vector3(0, -1, 0),
        2.5,
        this.level.blocks
      );
      if (floorHit && sh.pos.y < floorHit.point.y + 0.35) {
        sh.pos.y = floorHit.point.y + 0.35;
        sh.vel.y = Math.abs(sh.vel.y) * 0.35;
        sh.vel.x *= 0.8;
        sh.vel.z *= 0.8;
      }

      if (this.player.alive) {
        const dist = sh.pos.distanceTo(pCenter);
        if (dist < 4.5) {
          sh.pos.lerp(pCenter, Math.min(1, dt * 11));
        }
        if (dist < 1.15 || sh.life <= 0) {
          if (dist < 1.15) {
            if (sh.kind === 'health') {
              this.player.health = Math.min(this.player.maxHealth, this.player.health + 10);
            } else if (sh.kind === 'armor') {
              this.player.armor = Math.min(
                this.player.maxArmor,
                this.player.armor + 8 + this.activeMutator.extraArmorShard
              );
            } else {
              const cur = this.player.currentWeapon;
              this.player.ammo[cur] = Math.min(
                WEAPONS[cur].maxAmmo,
                this.player.ammo[cur] + Math.max(1, Math.ceil(WEAPONS[cur].maxAmmo * 0.15))
              );
            }
            soundEngine.playPickup();
          }
          this.levelGroup.remove(sh.mesh);
          sh.mesh.geometry.dispose();
          (sh.mesh.material as THREE.Material).dispose();
          this.killShards.splice(i, 1);
          continue;
        }
      } else if (sh.life <= 0) {
        this.levelGroup.remove(sh.mesh);
        sh.mesh.geometry.dispose();
        (sh.mesh.material as THREE.Material).dispose();
        this.killShards.splice(i, 1);
        continue;
      }

      sh.mesh.position.copy(sh.pos);
      sh.mesh.rotation.y += dt * 4.5;
    }
  }

  private updateArenaAtmosphere(dt: number, camPos: THREE.Vector3): void {
    this.animTime += dt;
    if (this.lavaMat.map) {
      this.lavaMat.map.offset.x += dt * 0.04;
      this.lavaMat.map.offset.y += dt * 0.03;
    }
    for (let i = 0; i < this.animatedPrisms.length; i++) {
      const pr = this.animatedPrisms[i];
      pr.rotation.y = this.animTime * 1.4 + i;
      pr.rotation.x = Math.sin(this.animTime * 1.1 + i) * 0.35;
    }
    for (let i = 0; i < this.pickupVisuals.length; i++) {
      const pv = this.pickupVisuals[i];
      const available = pv.pk.cooldown <= 0;
      pv.vis.group.visible = true;
      pv.vis.spinPart.visible = available;
      if (pv.vis.beam) pv.vis.beam.visible = available;
      pv.vis.padRingMat.opacity = available ? 0.85 : 0.18;
      if (available) {
        pv.vis.spinPart.rotation.y = this.animTime * 2.1 + i;
        pv.vis.spinPart.position.y = 0.48 + Math.sin(this.animTime * 3.2 + i) * 0.14;
      }
    }
    if (this.redFlagVis) {
      animateFlagCloth(this.redFlagVis.clothGeo, this.redFlagVis.baseClothPos, this.animTime);
    }
    if (this.blueFlagVis) {
      animateFlagCloth(this.blueFlagVis.clothGeo, this.blueFlagVis.baseClothPos, this.animTime + 1.4);
    }
    for (let i = 0; i < this.animatedJumpRings.length; i++) {
      const jr = this.animatedJumpRings[i];
      jr.position.y = Math.sin(this.animTime * 4.5 + i) * 0.16;
      jr.rotation.y += dt * 1.8;
    }
    for (let i = 0; i < this.animatedJumpArcs.length; i++) {
      const a = this.animatedJumpArcs[i];
      const frac = (this.animTime * 0.72 + a.phase) % 1;
      const t = frac * 0.52 * a.totalTime;
      a.mesh.position.set(
        a.jp.position.x + a.jp.velocity.x * t,
        a.jp.position.y + 0.55 + a.jp.velocity.y * t - 0.5 * 26 * t * t,
        a.jp.position.z + a.jp.velocity.z * t
      );
      a.mesh.rotation.y += dt * 3.0;
      (a.mesh.material as THREE.MeshBasicMaterial).opacity = Math.sin(frac * Math.PI) * 0.85;
    }
    for (let i = 0; i < this.animatedTeleRings.length; i++) {
      this.animatedTeleRings[i].rotation.z += dt * 2.2;
    }
    for (let i = 0; i < this.flickerLights.length; i++) {
      const fl = this.flickerLights[i];
      fl.light.intensity =
        fl.base * (0.88 + 0.12 * Math.sin(this.animTime * 7.5 + fl.phase) * Math.cos(this.animTime * 3.1 + fl.phase));
    }

    this.ambientVfxTimer += dt;
    if (this.ambientVfxTimer >= 0.16 && this.level) {
      this.ambientVfxTimer = 0;
      if (this.level.hazardPits.length > 0) {
        const pit = this.level.hazardPits[Math.floor(Math.random() * this.level.hazardPits.length)];
        const ex = THREE.MathUtils.lerp(pit.minX, pit.maxX, Math.random());
        const ez = THREE.MathUtils.lerp(pit.minZ, pit.maxZ, Math.random());
        const ePos = new THREE.Vector3(ex, pit.lavaY + 0.35, ez);
        if (ePos.distanceToSquared(camPos) < 65 * 65) {
          this.gore.spawnAmbientEmber(ePos);
        }
      }
      if (this.pipeVents.length > 0 && Math.random() < 0.65) {
        const vent = this.pipeVents[Math.floor(Math.random() * this.pipeVents.length)];
        if (vent.distanceToSquared(camPos) < 55 * 55) {
          this.gore.spawnSteamPuff(vent, new THREE.Vector3(0, 1, 0));
        }
      }
    }
  }

  private updateCTF(): void {
    const redBase = this.level.redFlagPos!;
    const blueBase = this.level.blueFlagPos!;
    const redCarrier = this.bots.find((b) => b.alive && b.carryingFlag === 'red');
    const blueCarrier =
      this.player.alive && this.player.carryingFlag === 'blue'
        ? this.player
        : this.bots.find((b) => b.alive && b.carryingFlag === 'blue');

    const redFlagActual = redCarrier ? redCarrier.pos : (this.redFlagDroppedPos ?? redBase);
    const blueFlagActual = blueCarrier ? blueCarrier.pos : (this.blueFlagDroppedPos ?? blueBase);

    if (this.redFlagMesh) {
      this.redFlagMesh.position.copy(redFlagActual);
      this.redFlagMesh.rotation.y = Math.sin(this.animTime * 0.7) * 0.12;
    }
    if (this.blueFlagMesh) {
      this.blueFlagMesh.position.copy(blueFlagActual);
      this.blueFlagMesh.rotation.y = Math.sin(this.animTime * 0.7 + 1.0) * 0.12;
    }

    if (this.net.isGuest()) {
      return;
    }

    // Player (Blue team) touching Red Flag
    if (this.player.alive && this.player.carryingFlag === 'none' && !redCarrier) {
      if (this.player.pos.distanceTo(redFlagActual) < 2.2) {
        this.player.carryingFlag = 'red';
        this.redFlagDroppedPos = null;
        this.showAnnouncement('RED FLAG TAKEN!');
      }
    }
    // Player returning dropped Blue Flag
    if (this.player.alive && this.blueFlagDroppedPos && this.player.pos.distanceTo(this.blueFlagDroppedPos) < 2.2) {
      this.blueFlagDroppedPos = null;
      this.showAnnouncement('BLUE FLAG RETURNED!');
    }
    // Player scoring
    if (this.player.alive && this.player.carryingFlag === 'red' && !this.blueFlagDroppedPos && this.player.pos.distanceTo(blueBase) < 2.5) {
      this.player.carryingFlag = 'none';
      this.blueScore++;
      this.showAnnouncement('BLUE SCORES!');
      if (this.blueScore >= this.ctfLimit) {
        this.matchOver = true;
        this.stageWon = true;
        this.winnerText = `BLUE TEAM VICTORY — STAGE ${this.stage}!`;
      }
    }

    // Bots flag interactions
    for (const bot of this.bots) {
      if (!bot.alive) continue;
      if (bot.team === 'red') {
        if (bot.carryingFlag === 'none' && !blueCarrier && bot.pos.distanceTo(blueFlagActual) < 2.2) {
          bot.carryingFlag = 'blue';
          this.blueFlagDroppedPos = null;
          this.showAnnouncement('BLUE FLAG TAKEN!');
        }
        if (this.redFlagDroppedPos && bot.pos.distanceTo(this.redFlagDroppedPos) < 2.2) {
          this.redFlagDroppedPos = null;
          this.showAnnouncement('RED FLAG RETURNED!');
        }
        if (bot.carryingFlag === 'blue' && !this.redFlagDroppedPos && bot.pos.distanceTo(redBase) < 2.5) {
          bot.carryingFlag = 'none';
          this.redScore++;
          this.showAnnouncement('RED SCORES!');
          if (this.redScore >= this.ctfLimit) {
            this.matchOver = true;
            this.winnerText = 'RED TEAM VICTORY!';
          }
        }
      } else if (bot.team === 'blue') {
        if (bot.carryingFlag === 'none' && !redCarrier && bot.pos.distanceTo(redFlagActual) < 2.2) {
          bot.carryingFlag = 'red';
          this.redFlagDroppedPos = null;
          this.showAnnouncement('RED FLAG TAKEN!');
        }
        if (this.blueFlagDroppedPos && bot.pos.distanceTo(this.blueFlagDroppedPos) < 2.2) {
          this.blueFlagDroppedPos = null;
        }
        if (bot.carryingFlag === 'red' && !this.blueFlagDroppedPos && bot.pos.distanceTo(blueBase) < 2.5) {
          bot.carryingFlag = 'none';
          this.blueScore++;
          this.showAnnouncement('BLUE SCORES!');
          if (this.blueScore >= this.ctfLimit) {
            this.matchOver = true;
            this.stageWon = true;
            this.winnerText = `BLUE TEAM VICTORY — STAGE ${this.stage}!`;
          }
        }
      }
    }
  }

  private handleNetMessage(fromId: string, msg: NetMessage): void {
    if (msg.type === 'start' && this.net.isGuest()) {
      this.ctfLimit = msg.ctfLimit;
      this.net.localId =
        msg.peers.find((p) => p.name === this.net.localName && p.id !== 'host')?.id ?? 'peer_1';
      this.net.localTeam = msg.assignedTeam;
      this.startMatch(msg.mode, msg.seed, msg.stage);
      this.onNetMatchStart?.(msg.mode, msg.seed, msg.stage);
      return;
    }

    if (msg.type === 'c_state' && this.net.isHost()) {
      const rp = this.remotePlayers.get(fromId);
      if (rp) {
        rp.netTargetPos.set(msg.pos[0], msg.pos[1], msg.pos[2]);
        rp.netTargetYaw = msg.yaw;
      }
      return;
    }

    if (msg.type === 'c_fire' && this.net.isHost()) {
      const rp = this.remotePlayers.get(fromId);
      if (!rp || !rp.alive) return;
      rp.triggerRemoteAttack();
      const origin = new THREE.Vector3(msg.origin[0], msg.origin[1], msg.origin[2]);
      const dir = new THREE.Vector3(msg.dir[0], msg.dir[1], msg.dir[2]).normalize();
      this.fireRemoteWeapon(fromId, rp.team, msg.weapon, msg.alt, origin, dir, msg.homingTargetId);
      this.net.broadcast(
        {
          type: 'h_fx',
          kind: msg.weapon === 'prism' || msg.weapon === 'railgun' ? 'hitscan' : 'proj',
          data: {
            fromId,
            weapon: msg.weapon,
            alt: msg.alt,
            origin: msg.origin,
            dir: msg.dir,
          },
        },
        true
      );
      return;
    }

    if (msg.type === 'h_snap' && this.net.isGuest()) {
      this.redScore = msg.redScore;
      this.blueScore = msg.blueScore;
      this.fragLimit = msg.fragLimit;
      this.ctfLimit = msg.ctfLimit;
      this.matchOver = msg.matchOver;
      this.winnerText = msg.winnerText;
      this.redFlagDroppedPos = msg.redDrop ? new THREE.Vector3(...msg.redDrop) : null;
      this.blueFlagDroppedPos = msg.blueDrop ? new THREE.Vector3(...msg.blueDrop) : null;

      for (const ps of msg.players) {
        if (ps.id === this.net.localId) {
          const wasAlive = this.player.alive;
          this.player.health = ps.hp;
          this.player.maxHealth = ps.maxHp;
          this.player.armor = ps.armor;
          this.player.carryingFlag = ps.flag;
          this.player.kills = ps.kills;
          this.player.deaths = ps.deaths;
          this.player.alive = ps.alive;
          if (!wasAlive && ps.alive) {
            this.player.pos.set(ps.pos[0], ps.pos[1], ps.pos[2]);
            this.player.vel.set(0, 0, 0);
          }
        } else {
          const rp = this.remotePlayers.get(ps.id);
          if (rp) {
            rp.netTargetPos.set(ps.pos[0], ps.pos[1], ps.pos[2]);
            rp.netTargetYaw = ps.yaw;
            rp.health = ps.hp;
            rp.alive = ps.alive;
            rp.carryingFlag = ps.flag;
            rp.kills = ps.kills;
            rp.deaths = ps.deaths;
          }
        }
      }

      for (const bs of msg.bots) {
        const bot = this.bots.find((b) => b.id === bs.id);
        if (bot) {
          bot.netTargetPos.set(bs.pos[0], bs.pos[1], bs.pos[2]);
          bot.netTargetYaw = bs.yaw;
          bot.health = bs.hp;
          bot.alive = bs.alive;
          bot.carryingFlag = bs.flag;
        }
      }
      return;
    }

    if (msg.type === 'h_fx' && this.net.isGuest()) {
      const d = msg.data;
      if (d.fromId === this.net.localId) return;
      const origin = new THREE.Vector3(...(d.origin as [number, number, number]));
      const dir = new THREE.Vector3(...(d.dir as [number, number, number])).normalize();
      const rp = this.remotePlayers.get(String(d.fromId));
      if (rp) rp.triggerRemoteAttack();
      if (msg.kind === 'hitscan') {
        const end = origin.clone().addScaledVector(dir, 60);
        this.projectiles.spawnBeam(origin, end, d.weapon === 'railgun' ? 0xa855f7 : 0x00e5ff, 0.08, true);
      } else if (msg.kind === 'proj') {
        const pKind: ProjectileKind =
          d.weapon === 'hydra'
            ? 'rocket'
            : d.weapon === 'cleaver'
            ? 'cleaver'
            : d.weapon === 'sludge'
            ? 'sludge'
            : d.weapon === 'singularity'
            ? 'singularity'
            : 'shard';
        this.projectiles.spawnProjectile(pKind, String(d.fromId), rp?.team ?? 'none', String(d.weapon), origin, dir.multiplyScalar(34));
      }
    }
  }

  private fireRemoteWeapon(
    ownerId: string,
    ownerTeam: Team,
    weapon: string,
    alt: boolean,
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    homingTargetId?: string
  ): void {
    const targets: DamageableTarget[] = [
      {
        id: 'player',
        team: this.player.team,
        alive: this.player.alive,
        pos: this.player.pos,
        center: this.player.pos.clone().add(new THREE.Vector3(0, 0.9, 0)),
        headPos: this.player.getEyePosition(),
        radius: this.player.radius,
        height: this.player.height,
        applyDamage: (amt, kb, kOwnerId, wLabel, attackerPos) => {
          const died = this.player.takeDamage(amt, kb, attackerPos);
          if (died) this.registerKill(kOwnerId, 'player', wLabel);
        },
      },
      ...this.bots.map((b) => ({
        id: b.id,
        team: b.team,
        alive: b.alive,
        pos: b.pos,
        center: b.getCenter(),
        headPos: b.getHeadPos(),
        radius: b.radius,
        height: b.height,
        applyDamage: (amt: number, kb: THREE.Vector3, kOwnerId: string, wLabel: string) => {
          const died = b.takeDamage(amt, kb, kOwnerId);
          if (died) {
            b.triggerDeath(false);
            this.registerKill(kOwnerId, b.id, wLabel);
          }
        },
      })),
    ];

    if (weapon === 'prism' && !alt) {
      this.projectiles.fireHitscan(origin, dir, 90, 0x00e5ff, 44, 12, false, ownerId, ownerTeam, 'Prism Lance', this.level.blocks, targets, true);
    } else if (weapon === 'railgun') {
      this.projectiles.fireHitscan(origin, dir, 150, 0xa855f7, 95, 16, true, ownerId, ownerTeam, 'Void-Piercer Railgun', this.level.blocks, targets, false);
    } else {
      const pKind: ProjectileKind =
        weapon === 'hydra'
          ? 'rocket'
          : weapon === 'shredder'
          ? alt
            ? 'canister'
            : 'shard'
          : weapon === 'prism'
          ? 'prism_orb'
          : weapon === 'cleaver'
          ? alt
            ? 'cleaver_exp'
            : 'cleaver'
          : weapon === 'sludge'
          ? alt
            ? 'sludge_mega'
            : 'sludge'
          : 'singularity';
      const speed = pKind === 'singularity' ? 14 : pKind === 'prism_orb' ? 15 : 36;
      this.projectiles.spawnProjectile(pKind, ownerId, ownerTeam, weapon, origin, dir.multiplyScalar(speed), 1.0, 1.0, undefined, homingTargetId);
    }
  }

  private stepNetworkSync(dt: number, _targets: DamageableTarget[]): void {
    this.netSyncTimer += dt;
    if (this.netSyncTimer < 0.05) return;
    this.netSyncTimer = 0;

    if (this.net.isGuest()) {
      this.net.sendToHost({
        type: 'c_state',
        pos: [this.player.pos.x, this.player.pos.y, this.player.pos.z],
        yaw: this.player.yaw,
        pitch: this.player.pitch,
        weapon: this.player.currentWeapon,
        alive: this.player.alive,
      });
      return;
    }

    if (this.net.isHost()) {
      const players: NetPlayerSnap[] = [
        {
          id: 'host',
          name: this.net.localName,
          team: this.player.team,
          pos: [this.player.pos.x, this.player.pos.y, this.player.pos.z],
          yaw: this.player.yaw,
          hp: Math.ceil(this.player.health),
          maxHp: this.player.maxHealth,
          armor: Math.ceil(this.player.armor),
          alive: this.player.alive,
          flag: this.player.carryingFlag,
          kills: this.player.kills,
          deaths: this.player.deaths,
          weapon: this.player.currentWeapon,
        },
      ];
      for (const [peerId, rp] of this.remotePlayers) {
        players.push({
          id: peerId,
          name: rp.name,
          team: rp.team,
          pos: [rp.pos.x, rp.pos.y, rp.pos.z],
          yaw: rp.yaw,
          hp: Math.ceil(rp.health),
          maxHp: rp.maxHealth,
          armor: 0,
          alive: rp.alive,
          flag: rp.carryingFlag,
          kills: rp.kills,
          deaths: rp.deaths,
          weapon: 'hydra',
        });
      }

      const bots: NetBotSnap[] = this.bots
        .filter((b) => !b.isRemoteHuman)
        .map((b) => ({
          id: b.id,
          pos: [b.pos.x, b.pos.y, b.pos.z],
          yaw: b.yaw,
          hp: Math.ceil(b.health),
          alive: b.alive,
          flag: b.carryingFlag,
        }));

      this.net.broadcast({
        type: 'h_snap',
        redScore: this.redScore,
        blueScore: this.blueScore,
        fragLimit: this.fragLimit,
        ctfLimit: this.ctfLimit,
        matchOver: this.matchOver,
        winnerText: this.winnerText,
        redDrop: this.redFlagDroppedPos ? [this.redFlagDroppedPos.x, this.redFlagDroppedPos.y, this.redFlagDroppedPos.z] : null,
        blueDrop: this.blueFlagDroppedPos ? [this.blueFlagDroppedPos.x, this.blueFlagDroppedPos.y, this.blueFlagDroppedPos.z] : null,
        players,
        bots,
      });
    }
  }
}
