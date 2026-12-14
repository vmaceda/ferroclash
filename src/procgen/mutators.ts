import { MutatorPreference, StageMutatorId } from '../engine/types';
import { SeededRNG } from './rng';

export interface StageMutatorDef {
  id: StageMutatorId;
  name: string;
  desc: string;
  gravityMult: number;
  playerSpeedMult: number;
  fireRateMult: number;
  playerDamageMult: number;
  splashMult: number;
  lavaDamageMult: number;
  ventSpeedMult: number;
  pickupRespawnMult: number;
  vampHealOnKill: number;
  enemyHpMult: number;
  enemyDamageMult: number;
  extraArmorShard: number;
}

export const STAGE_MUTATORS: Record<StageMutatorId, StageMutatorDef> = {
  none: {
    id: 'none',
    name: 'STANDARD RULES',
    desc: 'Classic Ironshard rules',
    gravityMult: 1.0,
    playerSpeedMult: 1.0,
    fireRateMult: 1.0,
    playerDamageMult: 1.0,
    splashMult: 1.0,
    lavaDamageMult: 1.0,
    ventSpeedMult: 1.0,
    pickupRespawnMult: 1.0,
    vampHealOnKill: 0,
    enemyHpMult: 1.0,
    enemyDamageMult: 1.0,
    extraArmorShard: 0,
  },
  low_gravity: {
    id: 'low_gravity',
    name: 'LOW GRAVITY',
    desc: '58% gravity — huge aerial arcs',
    gravityMult: 0.58,
    playerSpeedMult: 1.05,
    fireRateMult: 1.0,
    playerDamageMult: 1.0,
    splashMult: 1.05,
    lavaDamageMult: 1.0,
    ventSpeedMult: 1.0,
    pickupRespawnMult: 1.0,
    vampHealOnKill: 0,
    enemyHpMult: 1.0,
    enemyDamageMult: 1.0,
    extraArmorShard: 0,
  },
  turbo_overdrive: {
    id: 'turbo_overdrive',
    name: 'TURBO OVERDRIVE',
    desc: '+24% speed & +25% fire rate',
    gravityMult: 1.0,
    playerSpeedMult: 1.24,
    fireRateMult: 1.25,
    playerDamageMult: 1.0,
    splashMult: 1.0,
    lavaDamageMult: 1.0,
    ventSpeedMult: 1.15,
    pickupRespawnMult: 0.85,
    vampHealOnKill: 0,
    enemyHpMult: 1.05,
    enemyDamageMult: 1.0,
    extraArmorShard: 0,
  },
  volatile_magma: {
    id: 'volatile_magma',
    name: 'VOLATILE MAGMA',
    desc: '+35% blast radius & hyper hazards',
    gravityMult: 1.0,
    playerSpeedMult: 1.0,
    fireRateMult: 1.05,
    playerDamageMult: 1.12,
    splashMult: 1.35,
    lavaDamageMult: 1.75,
    ventSpeedMult: 1.45,
    pickupRespawnMult: 1.0,
    vampHealOnKill: 0,
    enemyHpMult: 1.0,
    enemyDamageMult: 1.0,
    extraArmorShard: 0,
  },
  vampiric_frenzy: {
    id: 'vampiric_frenzy',
    name: 'VAMPIRIC FRENZY',
    desc: '+18 HP on kills; foes deal +20%',
    gravityMult: 1.0,
    playerSpeedMult: 1.06,
    fireRateMult: 1.0,
    playerDamageMult: 1.08,
    splashMult: 1.0,
    lavaDamageMult: 1.0,
    ventSpeedMult: 1.0,
    pickupRespawnMult: 1.25,
    vampHealOnKill: 18,
    enemyHpMult: 1.0,
    enemyDamageMult: 1.2,
    extraArmorShard: 0,
  },
  overcharged_pickups: {
    id: 'overcharged_pickups',
    name: 'OVERCHARGED ARENA',
    desc: '2.2x faster pickups & +20% dmg',
    gravityMult: 1.0,
    playerSpeedMult: 1.0,
    fireRateMult: 1.0,
    playerDamageMult: 1.2,
    splashMult: 1.0,
    lavaDamageMult: 1.0,
    ventSpeedMult: 1.0,
    pickupRespawnMult: 0.45,
    vampHealOnKill: 0,
    enemyHpMult: 1.12,
    enemyDamageMult: 1.0,
    extraArmorShard: 0,
  },
  armored_elites: {
    id: 'armored_elites',
    name: 'ARMORED ELITES',
    desc: '+35% enemy HP & heavy armor drops',
    gravityMult: 1.0,
    playerSpeedMult: 1.0,
    fireRateMult: 1.05,
    playerDamageMult: 1.05,
    splashMult: 1.0,
    lavaDamageMult: 1.0,
    ventSpeedMult: 1.0,
    pickupRespawnMult: 0.9,
    vampHealOnKill: 0,
    enemyHpMult: 1.35,
    enemyDamageMult: 1.0,
    extraArmorShard: 10,
  },
};

export const ROTATING_MUTATORS: StageMutatorDef[] = [
  STAGE_MUTATORS.low_gravity,
  STAGE_MUTATORS.turbo_overdrive,
  STAGE_MUTATORS.volatile_magma,
  STAGE_MUTATORS.vampiric_frenzy,
  STAGE_MUTATORS.overcharged_pickups,
  STAGE_MUTATORS.armored_elites,
];

export function pickStageMutator(
  seed: string,
  stage: number,
  pref: MutatorPreference,
  avoidId?: StageMutatorId
): StageMutatorDef {
  if (pref === 'none') return STAGE_MUTATORS.none;
  if (pref !== 'auto') return STAGE_MUTATORS[pref] ?? STAGE_MUTATORS.none;
  if (stage <= 1) return STAGE_MUTATORS.none;
  const rng = new SeededRNG(`${seed}-MUTATOR-${stage}`);
  const pool = avoidId
    ? ROTATING_MUTATORS.filter((m) => m.id !== avoidId)
    : ROTATING_MUTATORS;
  return pool[rng.int(0, pool.length - 1)];
}
