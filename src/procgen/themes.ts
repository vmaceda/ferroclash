import { SeededRNG } from './rng';

export interface ArenaTheme {
  id: string;
  name: string;
  sky: number;
  fog: number;
  fogDensity: number;
  ambientSky: number;
  ambientGround: number;
  sunColor: number;
  accent: number;
  accentSecondary: number;
  steelTint: number;
  floorTint: number;
  trimTint: number;
}

export const ARENA_THEMES: ArenaTheme[] = [
  {
    id: 'obsidian_forge',
    name: 'OBSIDIAN FORGE',
    sky: 0x161a24,
    fog: 0x1c212e,
    fogDensity: 0.0042,
    ambientSky: 0xb8c4dc,
    ambientGround: 0x5c3628,
    sunColor: 0xffe4c4,
    accent: 0xff6b1a,
    accentSecondary: 0xfbbf24,
    steelTint: 0xe2e8f0,
    floorTint: 0xd0d6e0,
    trimTint: 0xffb88c,
  },
  {
    id: 'orbital_cathedral',
    name: 'ORBITAL CATHEDRAL',
    sky: 0x11182c,
    fog: 0x162038,
    fogDensity: 0.0038,
    ambientSky: 0xc2d8ff,
    ambientGround: 0x363056,
    sunColor: 0xeff6ff,
    accent: 0x00e5ff,
    accentSecondary: 0xc084fc,
    steelTint: 0xe2e8f0,
    floorTint: 0xc4cedc,
    trimTint: 0x93c5fd,
  },
  {
    id: 'toxic_foundry',
    name: 'TOXIC FOUNDRY',
    sky: 0x101e18,
    fog: 0x14261f,
    fogDensity: 0.0045,
    ambientSky: 0xa7f3d0,
    ambientGround: 0x2a3c2e,
    sunColor: 0xecfccb,
    accent: 0x4ade80,
    accentSecondary: 0xfacc15,
    steelTint: 0xd8e2dc,
    floorTint: 0xc0d0c6,
    trimTint: 0x9ef0b8,
  },
  {
    id: 'cyber_spire',
    name: 'CYBER SPIRE',
    sky: 0x1a1228,
    fog: 0x221734,
    fogDensity: 0.0041,
    ambientSky: 0xf5d0fe,
    ambientGround: 0x34244a,
    sunColor: 0xfde6f4,
    accent: 0xec4899,
    accentSecondary: 0x38bdf8,
    steelTint: 0xe6dced,
    floorTint: 0xd0c6dc,
    trimTint: 0xf9a8d4,
  },
  {
    id: 'solar_foundry',
    name: 'SOLAR FOUNDRY',
    sky: 0x24170c,
    fog: 0x2f1e10,
    fogDensity: 0.0040,
    ambientSky: 0xfef08a,
    ambientGround: 0x5c2e14,
    sunColor: 0xfffbeb,
    accent: 0xf59e0b,
    accentSecondary: 0xef4444,
    steelTint: 0xebe3d5,
    floorTint: 0xd6cbb8,
    trimTint: 0xfde047,
  },
  {
    id: 'cryo_vault',
    name: 'CRYO VAULT',
    sky: 0x0b1c2c,
    fog: 0x10283d,
    fogDensity: 0.0039,
    ambientSky: 0xbae6fd,
    ambientGround: 0x1e3a5f,
    sunColor: 0xf0f9ff,
    accent: 0x38bdf8,
    accentSecondary: 0x2dd4bf,
    steelTint: 0xdbeafe,
    floorTint: 0xc2d8ee,
    trimTint: 0x7dd3fc,
  },
  {
    id: 'crimson_citadel',
    name: 'CRIMSON CITADEL',
    sky: 0x220c10,
    fog: 0x2d1016,
    fogDensity: 0.0043,
    ambientSky: 0xfecaca,
    ambientGround: 0x4c141c,
    sunColor: 0xffe4e6,
    accent: 0xef4444,
    accentSecondary: 0xf97316,
    steelTint: 0xe2d4d6,
    floorTint: 0xcbb8bc,
    trimTint: 0xfca5a5,
  },
  {
    id: 'void_conduit',
    name: 'VOID CONDUIT',
    sky: 0x120d26,
    fog: 0x191236,
    fogDensity: 0.0042,
    ambientSky: 0xddd6fe,
    ambientGround: 0x2e1c52,
    sunColor: 0xf5f3ff,
    accent: 0xa855f7,
    accentSecondary: 0x22d3ee,
    steelTint: 0xdcd6eb,
    floorTint: 0xc4bed6,
    trimTint: 0xc4b5fd,
  },
];

export function pickTheme(seed: string, stage: number, avoidThemeId?: string): ArenaTheme {
  const rng = new SeededRNG(`${seed}-THEME-${stage}`);
  const pool = avoidThemeId
    ? ARENA_THEMES.filter((t) => t.id !== avoidThemeId)
    : ARENA_THEMES;
  return pool[rng.int(0, pool.length - 1)];
}
