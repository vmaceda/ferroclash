import { WeaponId } from '../engine/types';

export interface WeaponDef {
  id: WeaponId;
  slot: number;
  name: string;
  shortName: string;
  color: number;
  accentHex: string;
  primaryCooldown: number;
  altCooldown: number;
  maxAmmo: number;
  startAmmo: number;
  ammoPerShot: number;
  altAmmoCost: number;
  primaryDesc: string;
  altDesc: string;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  hydra: {
    id: 'hydra',
    slot: 1,
    name: 'Hydra-6 Barrage',
    shortName: 'HYDRA-6',
    color: 0xff5a1f,
    accentHex: '#ff5a1f',
    primaryCooldown: 0.60,
    altCooldown: 0.32,
    maxAmmo: 40,
    startAmmo: 16,
    ammoPerShot: 1,
    altAmmoCost: 1,
    primaryDesc: 'High-velocity warhead (supports rocket-jumping)',
    altDesc: 'Hold to chamber up to 6 rockets, release for spiral salvo',
  },
  shredder: {
    id: 'shredder',
    slot: 2,
    name: 'Shrapnel Shredder',
    shortName: 'SHREDDER',
    color: 0xfbbf24,
    accentHex: '#fbbf24',
    primaryCooldown: 0.54,
    altCooldown: 0.80,
    maxAmmo: 45,
    startAmmo: 20,
    ammoPerShot: 1,
    altAmmoCost: 2,
    primaryDesc: '12 ricocheting superheated metal shards',
    altDesc: 'Arcing explosive shrapnel canister',
  },
  prism: {
    id: 'prism',
    slot: 3,
    name: 'Prism Resonance Lance',
    shortName: 'PRISM',
    color: 0x00e5ff,
    accentHex: '#00e5ff',
    primaryCooldown: 0.38,
    altCooldown: 0.52,
    maxAmmo: 60,
    startAmmo: 25,
    ammoPerShot: 1,
    altAmmoCost: 2,
    primaryDesc: 'Instant cyan energy beam with heavy knockback',
    altDesc: 'Slow plasma orb — shoot it with Primary for Resonance Implosion!',
  },
  cleaver: {
    id: 'cleaver',
    slot: 4,
    name: 'Ricochet Cleaver',
    shortName: 'CLEAVER',
    color: 0xe2e8f0,
    accentHex: '#e2e8f0',
    primaryCooldown: 0.26,
    altCooldown: 0.68,
    maxAmmo: 50,
    startAmmo: 24,
    ammoPerShot: 1,
    altAmmoCost: 2,
    primaryDesc: 'Spinning serrated discs that bounce 6x off corridor walls',
    altDesc: 'Explosive heavy sawblade',
  },
  sludge: {
    id: 'sludge',
    slot: 5,
    name: 'Caustic Sludge Lobber',
    shortName: 'SLUDGE',
    color: 0x4ade80,
    accentHex: '#4ade80',
    primaryCooldown: 0.25,
    altCooldown: 0.80,
    maxAmmo: 60,
    startAmmo: 28,
    ammoPerShot: 1,
    altAmmoCost: 3,
    primaryDesc: 'Corrosive globs that stick as ticking acid pools',
    altDesc: 'Volatile mega-glob that bursts into 6 acid pools',
  },
  railgun: {
    id: 'railgun',
    slot: 6,
    name: 'Void-Piercer Railgun',
    shortName: 'RAILGUN',
    color: 0xa855f7,
    accentHex: '#a855f7',
    primaryCooldown: 0.98,
    altCooldown: 0.22,
    maxAmmo: 25,
    startAmmo: 10,
    ammoPerShot: 1,
    altAmmoCost: 0,
    primaryDesc: 'Piercing hitscan rail slug with 2.5x headshot bonus',
    altDesc: 'Toggle 2.5x Thermal Zoom',
  },
  singularity: {
    id: 'singularity',
    slot: 7,
    name: 'Singularity Collapse Cannon',
    shortName: 'SINGULARITY',
    color: 0xec4899,
    accentHex: '#ec4899',
    primaryCooldown: 1.25,
    altCooldown: 0.75,
    maxAmmo: 15,
    startAmmo: 6,
    ammoPerShot: 1,
    altAmmoCost: 1,
    primaryDesc: 'Black hole vortex that pulls enemies & gibs before imploding',
    altDesc: 'Gravity Repulsor wave — launches enemies skyward',
  },
};

export const WEAPON_ORDER: WeaponId[] = [
  'hydra',
  'shredder',
  'prism',
  'cleaver',
  'sludge',
  'railgun',
  'singularity',
];
