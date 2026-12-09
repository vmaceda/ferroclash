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
    sky: 0x0c0a12,
    fog: 0x120c14,
    fogDensity: 0.011,
    ambientSky: 0x8899cc,
    ambientGround: 0x331814,
    sunColor: 0xffd2a6,
    accent: 0xff5a1f,
    accentSecondary: 0xfbbf24,
    steelTint: 0xd0d8e8,
    floorTint: 0xb8c0d0,
    trimTint: 0xff9e75,
  },
  {
    id: 'orbital_cathedral',
    name: 'ORBITAL CATHEDRAL',
    sky: 0x070b18,
    fog: 0x0a1024,
    fogDensity: 0.01,
    ambientSky: 0x99ccff,
    ambientGround: 0x1c1438,
    sunColor: 0xdbeafe,
    accent: 0x00e5ff,
    accentSecondary: 0xc084fc,
    steelTint: 0xcbd5e1,
    floorTint: 0x94a3b8,
    trimTint: 0x7dd3fc,
  },
  {
    id: 'toxic_foundry',
    name: 'TOXIC FOUNDRY',
    sky: 0x07120c,
    fog: 0x0a1a10,
    fogDensity: 0.012,
    ambientSky: 0x86efac,
    ambientGround: 0x142618,
    sunColor: 0xd9f99d,
    accent: 0x4ade80,
    accentSecondary: 0xfacc15,
    steelTint: 0xc4d4c8,
    floorTint: 0x9cb8a4,
    trimTint: 0x86efac,
  },
  {
    id: 'cyber_spire',
    name: 'CYBER SPIRE',
    sky: 0x100718,
    fog: 0x180a26,
    fogDensity: 0.0105,
    ambientSky: 0xf0abfc,
    ambientGround: 0x1e1035,
    sunColor: 0xfbcfe8,
    accent: 0xec4899,
    accentSecondary: 0x38bdf8,
    steelTint: 0xd8c8e8,
    floorTint: 0xb4a4cc,
    trimTint: 0xf472b6,
  },
];

export function pickTheme(seed: string, stage: number): ArenaTheme {
  const rng = new SeededRNG(`${seed}-THEME-${stage}`);
  return ARENA_THEMES[rng.int(0, ARENA_THEMES.length - 1)];
}
