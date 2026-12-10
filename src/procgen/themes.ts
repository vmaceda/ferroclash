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
];

export function pickTheme(seed: string, stage: number): ArenaTheme {
  const rng = new SeededRNG(`${seed}-THEME-${stage}`);
  return ARENA_THEMES[rng.int(0, ARENA_THEMES.length - 1)];
}
