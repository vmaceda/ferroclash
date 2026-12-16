import * as THREE from 'three';
import { createPomMaterial } from '../engine/pomMaterial';
import { ArenaTheme } from './themes';

function makeCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function toTex(c: HTMLCanvasElement, repeatX = 1, repeatY = 1, srgb = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return tex;
}

export interface TextureSet {
  steel: THREE.MeshStandardMaterial;
  trim: THREE.MeshStandardMaterial;
  hazard: THREE.MeshStandardMaterial;
  grate: THREE.MeshStandardMaterial;
  conduit: THREE.MeshStandardMaterial;
  floor: THREE.MeshStandardMaterial;
  red: THREE.MeshStandardMaterial;
  blue: THREE.MeshStandardMaterial;
  jumpPad: THREE.MeshBasicMaterial;
}

export function createSkyboxTexture(theme: ArenaTheme): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  const skyCol = new THREE.Color(theme.sky);
  const fogCol = new THREE.Color(theme.fog);
  const accCol = new THREE.Color(theme.accent);
  const secCol = new THREE.Color(theme.accentSecondary);

  const css = (col: THREE.Color, a = 1) =>
    `rgba(${Math.round(col.r * 255)}, ${Math.round(col.g * 255)}, ${Math.round(col.b * 255)}, ${a})`;

  // Atmospheric gradient sky
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#070911');
  grad.addColorStop(0.32, css(skyCol));
  grad.addColorStop(0.49, css(fogCol));
  grad.addColorStop(0.55, css(accCol.clone().lerp(fogCol, 0.45)));
  grad.addColorStop(0.70, css(skyCol.clone().multiplyScalar(0.55)));
  grad.addColorStop(1.0, '#05060a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Horizon furnace / orbital glow clouds
  for (let i = 0; i < 18; i++) {
    const cx = ((i * 173) % w);
    const cy = h * 0.44 + ((i * 29) % 36) - 18;
    const rad = 70 + (i % 4) * 35;
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
    g.addColorStop(0, css(i % 2 === 0 ? accCol : secCol, 0.24));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Faint gritty stars / orbital satellites in upper hemisphere
  ctx.fillStyle = 'rgba(226, 232, 240, 0.45)';
  for (let i = 0; i < 120; i++) {
    const sx = (i * 97 + 13) % w;
    const sy = (i * 53 + 7) % Math.floor(h * 0.38);
    ctx.fillRect(sx, sy, i % 5 === 0 ? 2 : 1, i % 5 === 0 ? 2 : 1);
  }

  // Distant 360-degree Gothic-Industrial Megastructure Skyline
  const horizonY = h * 0.54;
  ctx.fillStyle = '#0b0e17';
  let x = 0;
  let idx = 0;
  while (x < w) {
    const bw = 24 + ((idx * 37) % 44);
    const bh = 38 + ((idx * 61) % 105);
    ctx.fillRect(x, horizonY - bh, bw, bh + h * 0.46);

    // Pointed cathedral spire or refinery smokestack silhouette on top
    if (idx % 3 === 0) {
      ctx.beginPath();
      ctx.moveTo(x + bw * 0.2, horizonY - bh);
      ctx.lineTo(x + bw * 0.5, horizonY - bh - 34 - (idx % 3) * 14);
      ctx.lineTo(x + bw * 0.8, horizonY - bh);
      ctx.closePath();
      ctx.fill();
    } else if (idx % 3 === 1) {
      // Twin crane / smokestacks
      ctx.fillRect(x + bw * 0.18, horizonY - bh - 26, 5, 26);
      ctx.fillRect(x + bw * 0.70, horizonY - bh - 20, 5, 20);
    }

    // Distant lit fortress slit windows & aviation beacons
    ctx.fillStyle = idx % 2 === 0 ? css(accCol, 0.8) : css(secCol, 0.72);
    for (let wy = horizonY - bh + 12; wy < horizonY - 10; wy += 16) {
      if ((wy + idx) % 3 !== 0) {
        ctx.fillRect(x + bw * 0.28, wy, 4, 3);
        ctx.fillRect(x + bw * 0.62, wy, 4, 3);
      }
    }
    ctx.fillStyle = '#0b0e17';
    x += bw - 2;
    idx++;
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}

export function createLavaMaterial(): THREE.MeshBasicMaterial {
  const [cLava, ctx] = makeCanvas(256);
  ctx.fillStyle = '#2d0c07';
  ctx.fillRect(0, 0, 256, 256);

  // Hot glowing magma cells
  for (let i = 0; i < 64; i++) {
    const x = (i * 59) % 256;
    const y = (i * 101) % 256;
    const r = 18 + (i % 24);
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, '#fef9c3');
    g.addColorStop(0.35, '#fb923c');
    g.addColorStop(0.75, '#dc2626');
    g.addColorStop(1, 'rgba(60, 12, 8, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Cooled dark basalt crust patches floating on magma
  ctx.fillStyle = 'rgba(26, 12, 10, 0.78)';
  for (let i = 0; i < 24; i++) {
    const cx = (i * 83 + 21) % 256;
    const cy = (i * 47 + 17) % 256;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 10 + (i % 10), 6 + (i % 7), (i * 0.6) % Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Incandescent bright yellow-white fissures
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, 64);
  ctx.bezierCurveTo(84, 32, 172, 96, 256, 64);
  ctx.moveTo(0, 192);
  ctx.bezierCurveTo(84, 224, 172, 160, 256, 192);
  ctx.stroke();

  const tex = toTex(cLava, 2, 2);
  return new THREE.MeshBasicMaterial({
    map: tex,
    color: new THREE.Color(0xffb454).multiplyScalar(1.38),
    toneMapped: false,
  });
}

export function createProceduralMaterials(): TextureSet {
  const v = '?v=20261216_1';
  const base = './textures/arena';

  // Jump Pad Chevron (canvas self-lit pad)
  const [cJump, jCtx] = makeCanvas(128);
  jCtx.fillStyle = '#091520';
  jCtx.fillRect(0, 0, 128, 128);
  jCtx.strokeStyle = '#00ffcc';
  jCtx.lineWidth = 6;
  jCtx.strokeRect(8, 8, 112, 112);
  jCtx.fillStyle = '#00ffcc';
  for (const offsetY of [24, 60]) {
    jCtx.beginPath();
    jCtx.moveTo(64, offsetY);
    jCtx.lineTo(100, offsetY + 40);
    jCtx.lineTo(84, offsetY + 40);
    jCtx.lineTo(64, offsetY + 20);
    jCtx.lineTo(44, offsetY + 40);
    jCtx.lineTo(28, offsetY + 40);
    jCtx.closePath();
    jCtx.fill();
  }

  return {
    steel: createPomMaterial({
      albedoUrl: `${base}/steel/albedo.png${v}`,
      normalUrl: `${base}/steel/normal.png${v}`,
      ormUrl: `${base}/steel/orm.png${v}`,
      depthUrl: `${base}/steel/depth.png${v}`,
      flipY: true,
      pomScale: 0.020,
      pomClamp: 0.042,
      aoMapIntensity: 0.72,
    }),
    trim: createPomMaterial({
      albedoUrl: `${base}/trim/albedo.png${v}`,
      normalUrl: `${base}/trim/normal.png${v}`,
      ormUrl: `${base}/trim/orm.png${v}`,
      depthUrl: `${base}/trim/depth.png${v}`,
      flipY: true,
      pomScale: 0.022,
      pomClamp: 0.042,
      aoMapIntensity: 0.72,
    }),
    hazard: createPomMaterial({
      albedoUrl: `${base}/hazard/albedo.png${v}`,
      normalUrl: `${base}/hazard/normal.png${v}`,
      ormUrl: `${base}/hazard/orm.png${v}`,
      depthUrl: `${base}/hazard/depth.png${v}`,
      flipY: true,
      pomScale: 0.016,
      pomClamp: 0.036,
      aoMapIntensity: 0.68,
    }),
    grate: createPomMaterial({
      albedoUrl: `${base}/grate/albedo.png${v}`,
      normalUrl: `${base}/grate/normal.png${v}`,
      ormUrl: `${base}/grate/orm.png${v}`,
      depthUrl: `${base}/grate/depth.png${v}`,
      flipY: true,
      repeat: [2, 2],
      pomScale: 0.024,
      pomClamp: 0.045,
      aoMapIntensity: 0.78,
    }),
    conduit: createPomMaterial({
      albedoUrl: `${base}/conduit/albedo.png${v}`,
      normalUrl: `${base}/conduit/normal.png${v}`,
      ormUrl: `${base}/conduit/orm.png${v}`,
      depthUrl: `${base}/conduit/depth.png${v}`,
      emissiveUrl: `${base}/conduit/emissive.png${v}`,
      flipY: true,
      pomScale: 0.020,
      pomClamp: 0.042,
      emissiveIntensity: 1.45,
    }),
    floor: createPomMaterial({
      albedoUrl: `${base}/floor/albedo.png${v}`,
      normalUrl: `${base}/floor/normal.png${v}`,
      ormUrl: `${base}/floor/orm.png${v}`,
      depthUrl: `${base}/floor/depth.png${v}`,
      flipY: true,
      pomScale: 0.020,
      pomClamp: 0.042,
      aoMapIntensity: 0.72,
    }),
    red: createPomMaterial({
      albedoUrl: `${base}/red/albedo.png${v}`,
      normalUrl: `${base}/steel/normal.png${v}`,
      ormUrl: `${base}/steel/orm.png${v}`,
      depthUrl: `${base}/steel/depth.png${v}`,
      flipY: true,
      pomScale: 0.018,
      pomClamp: 0.040,
      aoMapIntensity: 0.70,
    }),
    blue: createPomMaterial({
      albedoUrl: `${base}/blue/albedo.png${v}`,
      normalUrl: `${base}/steel/normal.png${v}`,
      ormUrl: `${base}/steel/orm.png${v}`,
      depthUrl: `${base}/steel/depth.png${v}`,
      flipY: true,
      pomScale: 0.018,
      pomClamp: 0.040,
      aoMapIntensity: 0.70,
    }),
    jumpPad: new THREE.MeshBasicMaterial({ map: toTex(cJump, 1, 1) }),
  };
}
