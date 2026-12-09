import * as THREE from 'three';
import { PickupKind } from '../engine/types';

export type ArchetypeId =
  | 'trooper'
  | 'shredder'
  | 'bastion'
  | 'wraith'
  | 'gladiator_red'
  | 'gladiator_blue'
  | 'gladiator_gold';

interface Palette {
  armor: string;
  armorDark: string;
  armorLight: string;
  visor: string;
  trim: string;
  gun: string;
}

const PALETTES: Record<ArchetypeId, Palette> = {
  trooper: {
    armor: '#4a5568',
    armorDark: '#262d38',
    armorLight: '#718096',
    visor: '#ff3b1f',
    trim: '#d97706',
    gun: '#1f2937',
  },
  shredder: {
    armor: '#7f1d1d',
    armorDark: '#450a0a',
    armorLight: '#dc2626',
    visor: '#facc15',
    trim: '#9ca3af',
    gun: '#d1d5db',
  },
  bastion: {
    armor: '#3f3f46',
    armorDark: '#18181b',
    armorLight: '#71717a',
    visor: '#00ffcc',
    trim: '#eab308',
    gun: '#27272a',
  },
  wraith: {
    armor: '#312e81',
    armorDark: '#1e1b4b',
    armorLight: '#6366f1',
    visor: '#38bdf8',
    trim: '#c084fc',
    gun: '#0ea5e9',
  },
  gladiator_red: {
    armor: '#b91c1c',
    armorDark: '#7f1d1d',
    armorLight: '#ef4444',
    visor: '#fde047',
    trim: '#f59e0b',
    gun: '#334155',
  },
  gladiator_blue: {
    armor: '#1d4ed8',
    armorDark: '#1e3a8a',
    armorLight: '#3b82f6',
    visor: '#67e8f9',
    trim: '#94a3b8',
    gun: '#334155',
  },
  gladiator_gold: {
    armor: '#b45309',
    armorDark: '#78350f',
    armorLight: '#f59e0b',
    visor: '#38bdf8',
    trim: '#fef08a',
    gun: '#1e293b',
  },
};

// 5 unique angles (0=front, 1=front-side, 2=side, 3=back-side, 4=back), mirrored for 8-way facing
// 4 animation frames: 0=idle, 1=runA, 2=runB, 3=attack
const spriteCache = new Map<ArchetypeId, THREE.CanvasTexture>();

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawCharacterFrame(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  arch: ArchetypeId,
  angleIdx: number, // 0..4
  frameIdx: number  // 0..3
) {
  const pal = PALETTES[arch];
  const bob = frameIdx === 1 ? -2 : frameIdx === 2 ? 1 : 0;
  const legL = frameIdx === 1 ? -3 : frameIdx === 2 ? 3 : 0;
  const legR = frameIdx === 1 ? 3 : frameIdx === 2 ? -3 : 0;

  // Silhouetted heavy cyber-warrior (64x64 cell)
  const cx = ox + 32;
  const baseY = oy + 58 + bob;

  // Hover Wraith has thrusters instead of legs
  if (arch === 'wraith') {
    const hover = Math.sin(frameIdx * 1.5) * 3;
    // Thruster glow
    px(ctx, cx - 8, baseY - 12 + hover, 16, 8, '#0284c7');
    px(ctx, cx - 5, baseY - 8 + hover, 10, 6, '#7dd3fc');
    // Armored shell
    px(ctx, cx - 14, baseY - 38 + hover, 28, 26, pal.armorDark);
    px(ctx, cx - 12, baseY - 36 + hover, 24, 22, pal.armor);
    px(ctx, cx - 16, baseY - 32 + hover, 6, 16, pal.trim);
    px(ctx, cx + 10, baseY - 32 + hover, 6, 16, pal.trim);
    if (angleIdx <= 2) {
      const vx = angleIdx === 0 ? 0 : angleIdx === 1 ? 4 : 7;
      px(ctx, cx - 6 + vx, baseY - 28 + hover, 12, 5, pal.visor);
    }
    if (frameIdx === 3) {
      px(ctx, cx - 3, baseY - 22 + hover, 6, 6, '#ffffff');
    }
    return;
  }

  const bulk = arch === 'bastion' ? 4 : arch === 'shredder' ? -1 : 0;

  // Boots & Greaves
  if (angleIdx === 2) {
    // Side profile
    px(ctx, cx - 5 + legL, baseY - 18, 10, 18, pal.armorDark);
    px(ctx, cx - 6 + legL, baseY - 6, 13, 6, pal.armor);
    px(ctx, cx - 4 + legR, baseY - 16, 9, 16, pal.armor);
  } else {
    px(ctx, cx - 11 - bulk * 0.5, baseY - 18 + legL * 0.5, 9 + bulk * 0.5, 18, pal.armorDark);
    px(ctx, cx - 12 - bulk * 0.5, baseY - 6 + legL * 0.5, 10 + bulk * 0.5, 6, pal.armor);
    px(ctx, cx + 2, baseY - 18 + legR * 0.5, 9 + bulk * 0.5, 18, pal.armorDark);
    px(ctx, cx + 2, baseY - 6 + legR * 0.5, 10 + bulk * 0.5, 6, pal.armor);
  }

  // Torso & Chestplate
  const torsoW = (angleIdx === 2 ? 16 : 24) + bulk * 2;
  px(ctx, cx - torsoW / 2, baseY - 40, torsoW, 24, pal.armorDark);
  px(ctx, cx - torsoW / 2 + 2, baseY - 38, torsoW - 4, 20, pal.armor);
  px(ctx, cx - torsoW / 2 + 4, baseY - 36, torsoW - 8, 8, pal.armorLight);

  // Heavy Shoulder Pauldrons (Boltgun silhouette)
  if (angleIdx !== 2) {
    px(ctx, cx - torsoW / 2 - 5, baseY - 42, 8, 12, pal.trim);
    px(ctx, cx - torsoW / 2 - 4, baseY - 40, 6, 9, pal.armorLight);
    px(ctx, cx + torsoW / 2 - 3, baseY - 42, 8, 12, pal.trim);
    px(ctx, cx + torsoW / 2 - 2, baseY - 40, 6, 9, pal.armorLight);
  } else {
    px(ctx, cx - 6, baseY - 42, 12, 12, pal.trim);
  }

  // Helmet & Glowing Visor
  const headX = cx - 7 + (angleIdx === 1 ? 2 : angleIdx === 2 ? 3 : 0);
  px(ctx, headX, baseY - 52, 14, 13, pal.armorDark);
  px(ctx, headX + 2, baseY - 50, 10, 10, pal.armor);
  if (angleIdx <= 2) {
    const visorShift = angleIdx === 0 ? 0 : angleIdx === 1 ? 2 : 4;
    px(ctx, headX + 3 + visorShift, baseY - 47, angleIdx === 2 ? 6 : 8, 4, pal.visor);
  } else {
    // Back vent
    px(ctx, headX + 4, baseY - 47, 6, 5, '#111827');
  }

  // Weapon / Blades
  const gunY = baseY - 32 + (frameIdx === 3 ? -2 : 0);
  if (arch === 'shredder') {
    // Twin wrist blades
    px(ctx, cx - torsoW / 2 - 6, gunY, 5, 16, pal.gun);
    px(ctx, cx + torsoW / 2 + 1, gunY, 5, 16, pal.gun);
  } else if (angleIdx <= 2) {
    const gx = angleIdx === 0 ? cx + 6 : cx + 2;
    px(ctx, gx, gunY, 14 + bulk, 7, pal.gun);
    px(ctx, gx + 10 + bulk, gunY + 1, 6, 4, '#64748b');
    if (frameIdx === 3) {
      // Muzzle flash
      px(ctx, gx + 15 + bulk, gunY - 2, 7, 9, '#fbbf24');
      px(ctx, gx + 17 + bulk, gunY, 4, 5, '#ffffff');
    }
  }
}

export function getArchetypeTexture(arch: ArchetypeId): THREE.CanvasTexture {
  const existing = spriteCache.get(arch);
  if (existing) return existing;

  // 4 columns (frames) x 5 rows (angles) of 64x64 = 256x320
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 4; col++) {
      drawCharacterFrame(ctx, col * 64, row * 64, arch, row, col);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  spriteCache.set(arch, tex);
  return tex;
}

const pickupCache = new Map<PickupKind, THREE.CanvasTexture>();

export function getPickupTexture(kind: PickupKind): THREE.CanvasTexture {
  const cached = pickupCache.get(kind);
  if (cached) return cached;

  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  if (kind === 'health') {
    px(ctx, 4, 6, 24, 20, '#e2e8f0');
    px(ctx, 6, 8, 20, 16, '#ffffff');
    px(ctx, 13, 10, 6, 12, '#ef4444');
    px(ctx, 10, 13, 12, 6, '#ef4444');
  } else if (kind === 'armor') {
    px(ctx, 6, 5, 20, 22, '#0f172a');
    px(ctx, 8, 7, 16, 18, '#38bdf8');
    px(ctx, 11, 10, 10, 12, '#bae6fd');
  } else if (kind === 'ammo') {
    px(ctx, 5, 8, 22, 16, '#3f3f46');
    px(ctx, 7, 10, 18, 12, '#eab308');
    px(ctx, 10, 12, 3, 8, '#18181b');
    px(ctx, 15, 12, 3, 8, '#18181b');
    px(ctx, 20, 12, 3, 8, '#18181b');
  } else if (kind === 'overcharge') {
    px(ctx, 6, 6, 20, 20, '#7e22ce');
    px(ctx, 9, 9, 14, 14, '#d946ef');
    px(ctx, 13, 12, 6, 8, '#ffffff');
  } else {
    // velocity boots
    px(ctx, 6, 8, 20, 18, '#065f46');
    px(ctx, 8, 10, 16, 14, '#10b981');
    px(ctx, 12, 12, 8, 10, '#a7f3d0');
  }

  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  pickupCache.set(kind, tex);
  return tex;
}
