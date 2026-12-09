import * as THREE from 'three';
import { WeaponId } from '../engine/types';

const weaponTexCache = new Map<WeaponId, THREE.CanvasTexture>();

function grad(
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

function drawArmoredHand(ctx: CanvasRenderingContext2D, x: number, y: number) {
  // Armored cyber-gauntlet gripping the weapon from lower-right
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x - 36, y + 120);
  ctx.quadraticCurveTo(x - 42, y + 20, x - 14, y - 10);
  ctx.quadraticCurveTo(x + 28, y - 22, x + 52, y + 10);
  ctx.lineTo(x + 76, y + 120);
  ctx.closePath();
  ctx.fillStyle = grad(ctx, x - 30, y, x + 60, y + 80, '#64748b', '#334155', '#0f172a');
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#090a0f';
  ctx.stroke();

  // Knuckle armor plates
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.ellipse(x - 6 + i * 16, y + 6 + i * 4, 10, 14, -0.3, 0, Math.PI * 2);
    ctx.fillStyle = '#94a3b8';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  ctx.restore();
}

export function getWeaponSpriteTexture(id: WeaponId): THREE.CanvasTexture {
  const cached = weaponTexCache.get(id);
  if (cached) return cached;

  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  const steelGrad = grad(ctx, 140, 140, 380, 440, '#94a3b8', '#475569', '#1e293b');
  const darkMetal = grad(ctx, 160, 160, 380, 460, '#475569', '#1e293b', '#090a0f');

  if (id === 'hydra') {
    // HYDRA-6 BARRAGE: Heavy rotary 6-barrel rocket launcher in perspective
    // Main curved barrel shroud
    ctx.beginPath();
    ctx.moveTo(210, 170);
    ctx.lineTo(310, 170);
    ctx.lineTo(420, 460);
    ctx.lineTo(190, 460);
    ctx.closePath();
    ctx.fillStyle = steelGrad;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#090a0f';
    ctx.stroke();

    // Rotary 6-rocket drum face
    ctx.beginPath();
    ctx.ellipse(260, 215, 62, 54, 0, 0, Math.PI * 2);
    ctx.fillStyle = darkMetal;
    ctx.fill();
    ctx.stroke();

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const bx = 260 + Math.cos(a) * 34;
      const by = 215 + Math.sin(a) * 28;
      ctx.beginPath();
      ctx.arc(bx, by, 14, 0, Math.PI * 2);
      ctx.fillStyle = '#090a0f';
      ctx.fill();
      // Warhead tip
      ctx.beginPath();
      ctx.arc(bx, by, 8, 0, Math.PI * 2);
      ctx.fillStyle = '#ff5a1f';
      ctx.fill();
    }

    // Reflex sight on top
    ctx.beginPath();
    ctx.arc(260, 148, 22, Math.PI, 0);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = '#ff5a1f';
    ctx.beginPath();
    ctx.arc(260, 144, 5, 0, Math.PI * 2);
    ctx.fill();

    drawArmoredHand(ctx, 290, 395);
  } else if (id === 'shredder') {
    // SHRAPNEL SHREDDER: Twin-barrel industrial flak cannon with glowing molten slag core
    // Twin heavy ribbed barrels
    for (const bx of [215, 295]) {
      ctx.beginPath();
      ctx.ellipse(bx, 185, 34, 28, 0, 0, Math.PI * 2);
      ctx.fillStyle = darkMetal;
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#090a0f';
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(bx, 185, 22, 18, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#050508';
      ctx.fill();
    }

    // Beveled weapon chassis
    ctx.beginPath();
    ctx.moveTo(175, 200);
    ctx.lineTo(335, 200);
    ctx.lineTo(400, 470);
    ctx.lineTo(170, 470);
    ctx.closePath();
    ctx.fillStyle = steelGrad;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#090a0f';
    ctx.stroke();

    // Glowing molten furnace vents
    for (let y = 240; y <= 320; y += 26) {
      ctx.beginPath();
      roundRectPath(ctx, 215, y, 80, 12, 6);
      ctx.fillStyle = '#fbbf24';
      ctx.fill();
    }

    drawArmoredHand(ctx, 295, 405);
  } else if (id === 'prism') {
    // PRISM RESONANCE LANCE: Sleek curved energy rifle with floating accelerator rings
    ctx.beginPath();
    ctx.moveTo(240, 160);
    ctx.quadraticCurveTo(320, 260, 390, 480);
    ctx.lineTo(220, 480);
    ctx.quadraticCurveTo(210, 290, 240, 160);
    ctx.closePath();
    ctx.fillStyle = darkMetal;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#090a0f';
    ctx.stroke();

    // Floating glowing cyan accelerator rings
    for (const [ry, rx] of [
      [185, 36],
      [225, 46],
      [270, 56],
    ]) {
      ctx.beginPath();
      ctx.ellipse(260, ry, rx, rx * 0.45, 0, 0, Math.PI * 2);
      ctx.strokeStyle = '#00e5ff';
      ctx.lineWidth = 7;
      ctx.stroke();
    }

    // Central plasma beam core
    ctx.beginPath();
    ctx.moveTo(256, 155);
    ctx.lineTo(264, 155);
    ctx.lineTo(290, 420);
    ctx.lineTo(260, 420);
    ctx.closePath();
    ctx.fillStyle = '#a5f3fc';
    ctx.fill();

    drawArmoredHand(ctx, 305, 400);
  } else if (id === 'cleaver') {
    // RICOCHET CLEAVER: Heavy industrial sawblade launcher with visible serrated disc
    // Open feed jaws
    ctx.beginPath();
    ctx.moveTo(175, 225);
    ctx.lineTo(355, 225);
    ctx.lineTo(410, 475);
    ctx.lineTo(185, 475);
    ctx.closePath();
    ctx.fillStyle = steelGrad;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#090a0f';
    ctx.stroke();

    // Serrated spinning steel sawblade protruding from jaws
    ctx.save();
    ctx.translate(265, 215);
    ctx.scale(1, 0.42);
    ctx.beginPath();
    const teeth = 16;
    for (let i = 0; i < teeth; i++) {
      const a0 = (i / teeth) * Math.PI * 2;
      const a1 = ((i + 0.5) / teeth) * Math.PI * 2;
      ctx.lineTo(Math.cos(a0) * 95, Math.sin(a0) * 95);
      ctx.lineTo(Math.cos(a1) * 72, Math.sin(a1) * 72);
    }
    ctx.closePath();
    ctx.fillStyle = grad(ctx, -90, -90, 90, 90, '#f8fafc', '#94a3b8', '#475569');
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();
    ctx.restore();

    drawArmoredHand(ctx, 295, 405);
  } else if (id === 'sludge') {
    // CAUSTIC SLUDGE LOBBER: Pressurized bio-tank mortar
    // Curved nozzle
    ctx.beginPath();
    ctx.ellipse(260, 180, 44, 32, 0, 0, Math.PI * 2);
    ctx.fillStyle = darkMetal;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#090a0f';
    ctx.stroke();

    // Translucent glowing green bio-tank
    ctx.beginPath();
    roundRectPath(ctx, 195, 210, 130, 175, 28);
    ctx.fillStyle = grad(ctx, 195, 210, 325, 385, '#86efac', '#22c55e', '#14532d');
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#1e293b';
    ctx.stroke();

    // Acid bubbles
    for (const [bx, by, br] of [
      [235, 260, 12],
      [275, 295, 16],
      [245, 330, 10],
    ]) {
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fillStyle = '#dcfce7';
      ctx.fill();
    }

    drawArmoredHand(ctx, 300, 410);
  } else if (id === 'railgun') {
    // VOID-PIERCER RAILGUN: Long precision electromagnetic sniper with scope
    // Long dual magnetic rails
    ctx.beginPath();
    ctx.moveTo(240, 125);
    ctx.lineTo(280, 125);
    ctx.lineTo(395, 480);
    ctx.lineTo(210, 480);
    ctx.closePath();
    ctx.fillStyle = darkMetal;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#090a0f';
    ctx.stroke();

    // Glowing violet rail channels
    ctx.strokeStyle = '#a855f7';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(248, 135);
    ctx.lineTo(240, 400);
    ctx.moveTo(272, 135);
    ctx.lineTo(335, 400);
    ctx.stroke();

    // Tactical Scope on top-left
    ctx.beginPath();
    ctx.ellipse(225, 200, 26, 22, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#1e293b';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#090a0f';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(225, 200, 13, 0, Math.PI * 2);
    ctx.fillStyle = '#c084fc';
    ctx.fill();

    drawArmoredHand(ctx, 295, 410);
  } else {
    // SINGULARITY COLLAPSE CANNON: Curved containment claws cradling a miniature black hole
    // Containment chassis
    ctx.beginPath();
    ctx.moveTo(195, 260);
    ctx.lineTo(325, 260);
    ctx.lineTo(405, 480);
    ctx.lineTo(185, 480);
    ctx.closePath();
    ctx.fillStyle = darkMetal;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#090a0f';
    ctx.stroke();

    // Curved containment claws
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(260 + s * 65, 265);
      ctx.quadraticCurveTo(260 + s * 98, 195, 260 + s * 36, 145);
      ctx.lineWidth = 14;
      ctx.strokeStyle = '#64748b';
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // Swirling Black Hole Singularity Core
    const bh = ctx.createRadialGradient(260, 195, 8, 260, 195, 52);
    bh.addColorStop(0, '#000000');
    bh.addColorStop(0.45, '#1e0028');
    bh.addColorStop(0.7, '#ec4899');
    bh.addColorStop(1, 'rgba(236,72,153,0)');
    ctx.fillStyle = bh;
    ctx.beginPath();
    ctx.arc(260, 195, 52, 0, Math.PI * 2);
    ctx.fill();

    drawArmoredHand(ctx, 295, 410);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  weaponTexCache.set(id, tex);
  return tex;
}
