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
  skin: string;
  gun: string;
}

const PALETTES: Record<ArchetypeId, Palette> = {
  trooper: {
    armor: '#4b5563',
    armorDark: '#1f2937',
    armorLight: '#9ca3af',
    visor: '#ff3b1f',
    trim: '#d97706',
    skin: '#374151',
    gun: '#111827',
  },
  shredder: {
    armor: '#991b1b',
    armorDark: '#450a0a',
    armorLight: '#ef4444',
    visor: '#fde047',
    trim: '#cbd5e1',
    skin: '#7f1d1d',
    gun: '#e2e8f0',
  },
  bastion: {
    armor: '#3f3f46',
    armorDark: '#18181b',
    armorLight: '#a1a1aa',
    visor: '#00ffcc',
    trim: '#eab308',
    skin: '#27272a',
    gun: '#09090b',
  },
  wraith: {
    armor: '#3730a3',
    armorDark: '#1e1b4b',
    armorLight: '#818cf8',
    visor: '#38bdf8',
    trim: '#c084fc',
    skin: '#312e81',
    gun: '#0ea5e9',
  },
  gladiator_red: {
    armor: '#dc2626',
    armorDark: '#7f1d1d',
    armorLight: '#f87171',
    visor: '#fde047',
    trim: '#f59e0b',
    skin: '#450a0a',
    gun: '#1e293b',
  },
  gladiator_blue: {
    armor: '#2563eb',
    armorDark: '#1e3a8a',
    armorLight: '#60a5fa',
    visor: '#67e8f9',
    trim: '#cbd5e1',
    skin: '#172554',
    gun: '#1e293b',
  },
  gladiator_gold: {
    armor: '#d97706',
    armorDark: '#78350f',
    armorLight: '#fbbf24',
    visor: '#38bdf8',
    trim: '#fef08a',
    skin: '#451a03',
    gun: '#1e293b',
  },
};

const spriteCache = new Map<ArchetypeId, THREE.CanvasTexture>();

function makeGrad(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  c0: string,
  c1: string,
  c2?: string
): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, c0);
  if (c2) {
    g.addColorStop(0.5, c1);
    g.addColorStop(1, c2);
  } else {
    g.addColorStop(1, c1);
  }
  return g;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  const rad = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawLimb(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  w0: number,
  w1: number,
  fill: string | CanvasGradient,
  stroke = '#090a0f'
) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;

  ctx.beginPath();
  ctx.moveTo(x0 + nx * w0, y0 + ny * w0);
  ctx.lineTo(x1 + nx * w1, y1 + ny * w1);
  ctx.arc(x1, y1, w1, Math.atan2(ny, nx), Math.atan2(-ny, -nx), false);
  ctx.lineTo(x0 - nx * w0, y0 - ny * w0);
  ctx.arc(x0, y0, w0, Math.atan2(-ny, -nx), Math.atan2(ny, nx), false);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = stroke;
  ctx.stroke();
}

// 256x256 cell per frame! 4 cols (idle, runA, runB, attack) x 5 rows (front, front-diag, side, back-diag, back)
const CELL = 256;

function drawCharacterFrame(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  arch: ArchetypeId,
  angleIdx: number, // 0..4
  frameIdx: number  // 0..3
) {
  const pal = PALETTES[arch];
  ctx.save();
  ctx.translate(ox, oy);

  const bob = frameIdx === 1 ? -6 : frameIdx === 2 ? 4 : 0;
  const stride = frameIdx === 1 ? 18 : frameIdx === 2 ? -18 : 0;
  const cx = 128;
  const hipY = 148 + bob;

  // Hover Wraith: sleek organic cyber-mantis / biomechanical drone
  if (arch === 'wraith') {
    const hover = Math.sin(frameIdx * 1.6) * 10;
    const cy = 124 + hover;

    // Glowing plasma thruster plume
    const plume = ctx.createRadialGradient(cx, cy + 54, 4, cx, cy + 68, 42);
    plume.addColorStop(0, '#ffffff');
    plume.addColorStop(0.35, '#38bdf8');
    plume.addColorStop(1, 'rgba(14,165,233,0)');
    ctx.fillStyle = plume;
    ctx.beginPath();
    ctx.arc(cx, cy + 62, 42, 0, Math.PI * 2);
    ctx.fill();

    // Swept organic wing-blades
    for (const s of [-1, 1]) {
      const wingSpread = angleIdx === 2 ? 0.35 : 1.0;
      ctx.beginPath();
      ctx.moveTo(cx + s * 14, cy - 12);
      ctx.bezierCurveTo(cx + s * 78 * wingSpread, cy - 48, cx + s * 96 * wingSpread, cy + 16, cx + s * 44 * wingSpread, cy + 44);
      ctx.quadraticCurveTo(cx + s * 22 * wingSpread, cy + 20, cx + s * 14, cy + 12);
      ctx.closePath();
      ctx.fillStyle = makeGrad(ctx, cx, cy - 40, cx + s * 80, cy + 40, pal.armorLight, pal.armor, pal.armorDark);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#090a0f';
      ctx.stroke();
    }

    // Sculpted carapace
    ctx.beginPath();
    ctx.ellipse(cx, cy, angleIdx === 2 ? 24 : 34, 42, 0, 0, Math.PI * 2);
    ctx.fillStyle = makeGrad(ctx, cx - 30, cy - 40, cx + 30, cy + 40, pal.armorLight, pal.armor, pal.armorDark);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#090a0f';
    ctx.stroke();

    // Glowing cyclops visor
    if (angleIdx <= 2) {
      const vx = angleIdx === 0 ? 0 : angleIdx === 1 ? 10 : 16;
      ctx.beginPath();
      ctx.ellipse(cx + vx, cy - 8, angleIdx === 2 ? 10 : 18, 8, 0, 0, Math.PI * 2);
      ctx.fillStyle = pal.visor;
      ctx.fill();
      if (frameIdx === 3) {
        ctx.beginPath();
        ctx.arc(cx + vx, cy - 8, 14, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  const bulk = arch === 'bastion' ? 1.22 : arch === 'shredder' ? 0.92 : 1.0;
  const bodyGrad = makeGrad(ctx, cx - 45, 50, cx + 45, 220, pal.armorLight, pal.armor, pal.armorDark);
  const darkGrad = makeGrad(ctx, cx - 30, 60, cx + 30, 230, pal.armor, pal.armorDark, '#090a0f');

  // --- LEGS & BOOTS (Anatomical thigh -> knee -> shin -> boot) ---
  if (angleIdx === 2) {
    // Side profile stride
    const fFootX = cx + stride * 1.4;
    const bFootX = cx - stride * 1.4;
    drawLimb(ctx, cx, hipY, bFootX * 0.5 + cx * 0.5, hipY + 38, 12 * bulk, 9 * bulk, darkGrad);
    drawLimb(ctx, bFootX * 0.5 + cx * 0.5, hipY + 38, bFootX, 228, 9 * bulk, 8 * bulk, darkGrad);
    drawLimb(ctx, cx, hipY, fFootX * 0.5 + cx * 0.5, hipY + 38, 13 * bulk, 10 * bulk, bodyGrad);
    drawLimb(ctx, fFootX * 0.5 + cx * 0.5, hipY + 38, fFootX, 232, 10 * bulk, 9 * bulk, bodyGrad);
  } else {
    const spread = 22 * bulk;
    // Left leg
    const lKneeY = hipY + 36 - Math.max(0, stride) * 0.4;
    const lFootY = 232 - Math.max(0, stride) * 0.5;
    drawLimb(ctx, cx - spread * 0.7, hipY, cx - spread, lKneeY, 13 * bulk, 10 * bulk, bodyGrad);
    drawLimb(ctx, cx - spread, lKneeY, cx - spread - 3, lFootY, 10 * bulk, 9 * bulk, darkGrad);
    // Boot
    ctx.beginPath();
    ctx.ellipse(cx - spread - 2, lFootY + 4, 14 * bulk, 8, 0, 0, Math.PI * 2);
    ctx.fillStyle = pal.armorDark;
    ctx.fill();
    ctx.stroke();

    // Right leg
    const rKneeY = hipY + 36 - Math.max(0, -stride) * 0.4;
    const rFootY = 232 - Math.max(0, -stride) * 0.5;
    drawLimb(ctx, cx + spread * 0.7, hipY, cx + spread, rKneeY, 13 * bulk, 10 * bulk, bodyGrad);
    drawLimb(ctx, cx + spread, rKneeY, cx + spread + 3, rFootY, 10 * bulk, 9 * bulk, darkGrad);
    ctx.beginPath();
    ctx.ellipse(cx + spread + 2, rFootY + 4, 14 * bulk, 8, 0, 0, Math.PI * 2);
    ctx.fillStyle = pal.armorDark;
    ctx.fill();
    ctx.stroke();
  }

  // --- TAPERED ANATOMICAL TORSO & CHESTPLATE ---
  const shoulderY = 82 + bob;
  const chestW = (angleIdx === 2 ? 26 : 42) * bulk;
  const waistW = (angleIdx === 2 ? 18 : 26) * bulk;

  ctx.beginPath();
  ctx.moveTo(cx - chestW, shoulderY);
  ctx.bezierCurveTo(cx - chestW - 4, shoulderY + 28, cx - waistW - 4, hipY - 12, cx - waistW, hipY + 4);
  ctx.quadraticCurveTo(cx, hipY + 14, cx + waistW, hipY + 4);
  ctx.bezierCurveTo(cx + waistW + 4, hipY - 12, cx + chestW + 4, shoulderY + 28, cx + chestW, shoulderY);
  ctx.quadraticCurveTo(cx, shoulderY - 12, cx - chestW, shoulderY);
  ctx.closePath();
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#090a0f';
  ctx.stroke();

  // Pectoral / Chest armor contour & glowing core
  if (angleIdx <= 2) {
    ctx.beginPath();
    ctx.moveTo(cx - chestW * 0.7, shoulderY + 10);
    ctx.quadraticCurveTo(cx, shoulderY + 34, cx + chestW * 0.7, shoulderY + 10);
    ctx.strokeStyle = pal.trim;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // --- CURVED SHOULDER PAULDRONS ---
  if (angleIdx !== 2) {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(cx + s * (chestW + 6), shoulderY + 6, 18 * bulk, 20 * bulk, s * 0.35, 0, Math.PI * 2);
      ctx.fillStyle = makeGrad(ctx, cx, shoulderY - 16, cx + s * 60, shoulderY + 30, pal.trim, pal.armor, pal.armorDark);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#090a0f';
      ctx.stroke();
    }
  } else {
    ctx.beginPath();
    ctx.ellipse(cx, shoulderY + 8, 22 * bulk, 22 * bulk, 0, 0, Math.PI * 2);
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.stroke();
  }

  // --- SCULPTED HELMET / HEAD ---
  const headX = cx + (angleIdx === 1 ? 6 : angleIdx === 2 ? 10 : 0);
  const headY = shoulderY - 22;
  ctx.beginPath();
  ctx.ellipse(headX, headY, 20 * bulk, 23 * bulk, 0, 0, Math.PI * 2);
  ctx.fillStyle = makeGrad(ctx, headX - 18, headY - 24, headX + 18, headY + 20, pal.armorLight, pal.armor, pal.armorDark);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#090a0f';
  ctx.stroke();

  if (angleIdx <= 2) {
    // Aggressive angled visor
    const vx = angleIdx === 0 ? 0 : angleIdx === 1 ? 7 : 12;
    ctx.beginPath();
    ctx.moveTo(headX - 12 + vx, headY - 6);
    ctx.lineTo(headX + vx, headY - 2);
    ctx.lineTo(headX + 12 + vx, headY - 6);
    ctx.lineTo(headX + 10 + vx, headY + 3);
    ctx.lineTo(headX + vx, headY + 6);
    ctx.lineTo(headX - 10 + vx, headY + 3);
    ctx.closePath();
    ctx.fillStyle = pal.visor;
    ctx.fill();

    // Respirator grille
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.moveTo(headX - 8 + vx, headY + 10);
    ctx.lineTo(headX + 8 + vx, headY + 10);
    ctx.lineTo(headX + 5 + vx, headY + 20);
    ctx.lineTo(headX - 5 + vx, headY + 20);
    ctx.closePath();
    ctx.fill();
  } else {
    // Back helmet power cables
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(headX, headY + 6, 12, 0.2, Math.PI - 0.2);
    ctx.stroke();
  }

  // --- ARMS & REALISTIC WEAPONS ---
  const armY = shoulderY + 14;
  if (arch === 'shredder') {
    // Curved forearm mantis-blades
    for (const s of [-1, 1]) {
      const handX = cx + s * (chestW + 14);
      const handY = armY + 36 + (frameIdx === 3 ? -16 : 0);
      drawLimb(ctx, cx + s * chestW, armY, handX, handY, 10, 8, bodyGrad);
      ctx.beginPath();
      ctx.moveTo(handX, handY);
      ctx.quadraticCurveTo(handX + s * 18, handY + 28, handX - s * 4, handY + 54);
      ctx.lineTo(handX - s * 6, handY + 12);
      ctx.closePath();
      ctx.fillStyle = '#e2e8f0';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#090a0f';
      ctx.stroke();
    }
  } else {
    // Two-handed rifle / heavy cannon pose
    const gunX = angleIdx === 0 ? cx + 18 : angleIdx === 1 ? cx + 26 : cx + 22;
    const gunY = armY + 26 + (frameIdx === 3 ? -6 : 0);
    drawLimb(ctx, cx - chestW + 4, armY, gunX - 10, gunY + 6, 10, 8, darkGrad);
    drawLimb(ctx, cx + chestW - 4, armY, gunX, gunY + 4, 11, 8, bodyGrad);

    if (angleIdx <= 2) {
      // Curved rifle receiver & barrel
      ctx.beginPath();
      roundRectPath(ctx, gunX - 14, gunY - 8, 52 * bulk, 16, 4);
      ctx.fillStyle = makeGrad(ctx, gunX, gunY - 8, gunX, gunY + 10, '#475569', pal.gun);
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#090a0f';
      ctx.stroke();

      // Barrel shroud + glowing muzzle
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(gunX + 36 * bulk, gunY - 4, 16, 7);
      if (frameIdx === 3) {
        const mf = ctx.createRadialGradient(gunX + 56 * bulk, gunY, 2, gunX + 56 * bulk, gunY, 28);
        mf.addColorStop(0, '#ffffff');
        mf.addColorStop(0.4, '#fbbf24');
        mf.addColorStop(1, 'rgba(255,90,31,0)');
        ctx.fillStyle = mf;
        ctx.beginPath();
        ctx.arc(gunX + 56 * bulk, gunY, 28, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.restore();
}

export function getArchetypeTexture(arch: ArchetypeId): THREE.CanvasTexture {
  const existing = spriteCache.get(arch);
  if (existing) return existing;

  // 4 cols x 5 rows of 256x256 = 1024x1280
  const canvas = document.createElement('canvas');
  canvas.width = CELL * 4;
  canvas.height = CELL * 5;
  const ctx = canvas.getContext('2d')!;

  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 4; col++) {
      drawCharacterFrame(ctx, col * CELL, row * CELL, arch, row, col);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  spriteCache.set(arch, tex);
  return tex;
}

const pickupCache = new Map<PickupKind, THREE.CanvasTexture>();

export function getPickupTexture(kind: PickupKind): THREE.CanvasTexture {
  const cached = pickupCache.get(kind);
  if (cached) return cached;

  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  if (kind === 'health') {
    // Curved Medkit with metallic latches & glowing red cross
    ctx.beginPath();
    roundRectPath(ctx, 16, 28, 96, 74, 14);
    ctx.fillStyle = makeGrad(ctx, 16, 28, 112, 102, '#ffffff', '#cbd5e1');
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    roundRectPath(ctx, 54, 42, 20, 46, 4);
    ctx.fill();
    ctx.beginPath();
    roundRectPath(ctx, 41, 55, 46, 20, 4);
    ctx.fill();
  } else if (kind === 'armor') {
    // Sculpted Tactical Chestplate
    ctx.beginPath();
    ctx.moveTo(28, 26);
    ctx.lineTo(100, 26);
    ctx.quadraticCurveTo(108, 66, 86, 104);
    ctx.lineTo(42, 104);
    ctx.quadraticCurveTo(20, 66, 28, 26);
    ctx.closePath();
    ctx.fillStyle = makeGrad(ctx, 24, 24, 104, 104, '#7dd3fc', '#0284c7', '#0f172a');
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(64, 58, 14, 0, Math.PI * 2);
    ctx.fillStyle = '#e0f2fe';
    ctx.fill();
  } else if (kind === 'ammo') {
    // Heavy Brass-Belted Ammo Case
    ctx.beginPath();
    roundRectPath(ctx, 18, 34, 92, 64, 10);
    ctx.fillStyle = makeGrad(ctx, 18, 34, 110, 98, '#52525b', '#27272a');
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#09090b';
    ctx.stroke();

    for (let x = 34; x <= 84; x += 22) {
      ctx.beginPath();
      roundRectPath(ctx, x, 46, 12, 38, 5);
      ctx.fillStyle = makeGrad(ctx, x, 46, x + 12, 84, '#fef08a', '#ca8a04');
      ctx.fill();
    }
  } else if (kind === 'overcharge') {
    // Swirling Violet Overcharge Sphere
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 48);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.35, '#e879f9');
    g.addColorStop(0.75, '#7e22ce');
    g.addColorStop(1, 'rgba(126,34,206,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(64, 64, 48, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Winged Velocity Boots
    ctx.beginPath();
    ctx.moveTo(36, 26);
    ctx.lineTo(68, 26);
    ctx.lineTo(74, 78);
    ctx.lineTo(104, 86);
    ctx.quadraticCurveTo(108, 104, 88, 104);
    ctx.lineTo(36, 104);
    ctx.closePath();
    ctx.fillStyle = makeGrad(ctx, 36, 26, 104, 104, '#34d399', '#059669', '#064e3b');
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#022c22';
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  pickupCache.set(kind, tex);
  return tex;
}

let gibTextures: THREE.CanvasTexture[] | null = null;

export function getGibTextures(): THREE.CanvasTexture[] {
  if (gibTextures) return gibTextures;
  gibTextures = [0, 1, 2].map((kind) => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;

    if (kind === 0) {
      // Organic meat & bone chunk
      ctx.beginPath();
      ctx.moveTo(32, 48);
      ctx.bezierCurveTo(22, 18, 86, 16, 98, 52);
      ctx.bezierCurveTo(112, 88, 54, 112, 30, 84);
      ctx.closePath();
      ctx.fillStyle = makeGrad(ctx, 24, 24, 100, 100, '#ef4444', '#991b1b', '#450a0a');
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#280505';
      ctx.stroke();
      // Bone tip
      ctx.beginPath();
      ctx.ellipse(86, 46, 12, 8, 0.5, 0, Math.PI * 2);
      ctx.fillStyle = '#fef3c7';
      ctx.fill();
    } else if (kind === 1) {
      // Cracked armor pauldron shard
      ctx.beginPath();
      ctx.moveTo(24, 34);
      ctx.quadraticCurveTo(78, 16, 106, 64);
      ctx.lineTo(74, 102);
      ctx.lineTo(28, 76);
      ctx.closePath();
      ctx.fillStyle = makeGrad(ctx, 24, 24, 104, 104, '#94a3b8', '#334155');
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();
    } else {
      // Cybernetic visor / skull fragment
      ctx.beginPath();
      ctx.arc(64, 64, 34, 0.2, Math.PI * 1.6);
      ctx.lineTo(64, 64);
      ctx.closePath();
      ctx.fillStyle = makeGrad(ctx, 30, 30, 96, 96, '#dc2626', '#450a0a');
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.fillRect(46, 52, 18, 8);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  });
  return gibTextures;
}
