import * as THREE from 'three';

export type GameModeType = 'gauntlet' | 'deathmatch' | 'ctf';

export type WeaponId =
  | 'hydra'       // Hydra-6 Barrage (Rocket Launcher archetype)
  | 'shredder'    // Shrapnel Shredder (Flak Cannon archetype)
  | 'prism'       // Prism Resonance Lance (Beam + Combo Orb)
  | 'cleaver'     // Ricochet Cleaver (Wall-bouncing Sawblade)
  | 'sludge'      // Caustic Sludge Lobber (Bio-Hazard globs)
  | 'railgun'     // Void-Piercer Railgun (Piercing Rail + Thermal Zoom)
  | 'singularity'; // Singularity Collapse Cannon (Black Hole + Repulsor)

export type Team = 'none' | 'red' | 'blue';

export interface AABB {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  material?: 'steel' | 'trim' | 'hazard' | 'grate' | 'conduit' | 'floor' | 'red' | 'blue';
}

export interface JumpPad {
  id: string;
  position: THREE.Vector3;
  target?: THREE.Vector3;
  radius: number;
  velocity: THREE.Vector3;
}

export interface Teleporter {
  id: string;
  position: THREE.Vector3;
  destination: THREE.Vector3;
  radius: number;
  color: number;
}

export type PickupKind = 'health' | 'armor' | 'ammo' | 'overcharge' | 'velocity';

export interface PickupNode {
  id: string;
  position: THREE.Vector3;
  kind: PickupKind;
  respawnTime: number;
  cooldown: number;
  mesh?: THREE.Object3D;
}

export interface Waypoint {
  id: number;
  position: THREE.Vector3;
  neighbors: number[];
  isJumpPad?: boolean;
  jumpPadTarget?: number;
}

export interface SpawnPoint {
  position: THREE.Vector3;
  yaw: number;
  team: Team;
}

export interface HazardPit {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  lavaY: number;
}

export type ArenaPropKind =
  | 'brutalist_arch'
  | 'tower_crown'
  | 'catwalk_gantry'
  | 'pipes_cluster'
  | 'wall_sconce'
  | 'powerup_pod'
  | 'energy_pylon'
  | 'bridge_truss'
  | 'bunker_barricade'
  | 'ctf_corridor_arch'
  | 'ctf_angled_bulkhead'
  | 'ctf_tunnel_rib'
  | 'ctf_catwalk_railing'
  | 'ctf_flag_altar';

export interface ArenaProp {
  kind: ArenaPropKind;
  position: THREE.Vector3;
  rotationY: number;
  scale?: THREE.Vector3;
}

export type StageMutatorId =
  | 'none'
  | 'low_gravity'
  | 'turbo_overdrive'
  | 'volatile_magma'
  | 'vampiric_frenzy'
  | 'overcharged_pickups'
  | 'armored_elites';

export type MutatorPreference = 'auto' | StageMutatorId;

export interface MovingLift {
  id: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  thickness: number;
  minY: number;
  maxY: number;
  speed: number;
  phase: number;
  currentY: number;
  prevY: number;
  blockIndex: number;
  mesh?: THREE.Mesh;
}

export interface PulsingVent {
  id: string;
  position: THREE.Vector3;
  radius: number;
  period: number;
  phase: number;
  telegraphDuration: number;
  activeDuration: number;
  damageCooldown?: number;
  mesh?: THREE.Group;
  ringMesh?: THREE.Mesh;
  jetMesh?: THREE.Mesh;
}

export interface EncounterHub {
  id: string;
  index: number;
  roomType: string;
  center: THREE.Vector3;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  floorY: number;
  doorBlockIndex?: number;
  doorPos?: THREE.Vector3;
  doorRotY?: number;
  doorWidth?: number;
  doorMesh?: THREE.Mesh;
  spawnPoints: THREE.Vector3[];
  state: 'pending' | 'locked' | 'cleared';
  wavesTotal: number;
  wavesSpawned: number;
  isBossHub?: boolean;
}

export interface LevelData {
  seed: string;
  mode: GameModeType;
  stageNumber: number;
  layoutId: string;
  blocks: AABB[];
  jumpPads: JumpPad[];
  teleporters: Teleporter[];
  pickups: PickupNode[];
  waypoints: Waypoint[];
  spawns: SpawnPoint[];
  hazardPits: HazardPit[];
  props: ArenaProp[];
  movingLifts: MovingLift[];
  pulsingVents: PulsingVent[];
  encounterHubs: EncounterHub[];
  redFlagPos?: THREE.Vector3;
  blueFlagPos?: THREE.Vector3;
  extractionPos?: THREE.Vector3;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number; killY: number };
}

export type QualityTier = 'low' | 'medium' | 'high';

export interface GameSettings {
  fov: number;
  mouseSensitivity: number;
  gamepadSensitivity: number;
  touchSensitivity: number;
  quality: QualityTier;
  mobileControls: 'auto' | 'on' | 'off';
  mobileAutoFire: boolean;
  aimAssistStrength: number; // 0..1
  lookAssistStrength: number; // 0..1
  sfxVolume: number;
  musicVolume: number;
  mutatorPreference: MutatorPreference;
  invertY: boolean;
  gamepadVibration: boolean;
  ctfLimit: number;
}

export interface Augment {
  id: string;
  name: string;
  description: string;
  apply: (stats: PlayerAugmentStats) => void;
}

export interface PlayerAugmentStats {
  damageMult: number;
  fireRateMult: number;
  splashRadiusMult: number;
  moveSpeedMult: number;
  maxHealthBonus: number;
  vampiricHeal: number;
  airDodgeCharges: number;
}

export interface KillFeedEntry {
  id: number;
  killer: string;
  victim: string;
  weapon: string;
  killerTeam: Team;
  victimTeam: Team;
  timestamp: number;
}

export interface ScoreEntry {
  id: string;
  name: string;
  team: Team;
  kills: number;
  deaths: number;
  isPlayer: boolean;
}
