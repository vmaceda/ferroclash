import * as THREE from 'three';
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
  // 1. Riveted Rusted Steel Wall (256px + bump/roughness)
  const [cSteel, sCtx] = makeCanvas(256);
  const [bSteel, bsCtx] = makeCanvas(256);
  sCtx.fillStyle = '#48505e';
  sCtx.fillRect(0, 0, 256, 256);
  bsCtx.fillStyle = '#808080';
  bsCtx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 1600; i++) {
    const px = (i * 73) % 256;
    const py = (i * 139) % 256;
    sCtx.fillStyle = i % 6 === 0 ? '#784429' : i % 2 === 0 ? '#596373' : '#39404d';
    sCtx.fillRect(px, py, 3, 2);
    bsCtx.fillStyle = i % 3 === 0 ? '#686868' : '#949494';
    bsCtx.fillRect(px, py, 2, 2);
  }
  sCtx.strokeStyle = '#20242d';
  sCtx.lineWidth = 5;
  sCtx.strokeRect(3, 3, 250, 122);
  sCtx.strokeRect(3, 130, 250, 122);
  bsCtx.strokeStyle = '#262626';
  bsCtx.lineWidth = 5;
  bsCtx.strokeRect(3, 3, 250, 122);
  bsCtx.strokeRect(3, 130, 250, 122);

  for (let x = 16; x < 248; x += 36) {
    for (const ry of [12, 114, 140, 240]) {
      sCtx.fillStyle = '#9aa5b8';
      sCtx.fillRect(x, ry, 5, 5);
      bsCtx.fillStyle = '#e5e5e5';
      bsCtx.fillRect(x, ry, 5, 5);
    }
  }

  // 2. Industrial Gothic Arch Trim (256px + bump)
  const [cTrim, tCtx] = makeCanvas(256);
  const [bTrim, btCtx] = makeCanvas(256);
  tCtx.fillStyle = '#464d5a';
  tCtx.fillRect(0, 0, 256, 256);
  btCtx.fillStyle = '#909090';
  btCtx.fillRect(0, 0, 256, 256);

  for (let x = 20; x < 240; x += 72) {
    tCtx.fillStyle = '#232730';
    tCtx.fillRect(x, 44, 52, 168);
    tCtx.beginPath();
    tCtx.arc(x + 26, 44, 26, Math.PI, 0);
    tCtx.fill();

    btCtx.fillStyle = '#303030';
    btCtx.fillRect(x, 44, 52, 168);
    btCtx.beginPath();
    btCtx.arc(x + 26, 44, 26, Math.PI, 0);
    btCtx.fill();
  }
  tCtx.fillStyle = '#d97706';
  tCtx.fillRect(0, 10, 256, 10);
  tCtx.fillRect(0, 234, 256, 10);
  btCtx.fillStyle = '#dcdcdc';
  btCtx.fillRect(0, 10, 256, 10);
  btCtx.fillRect(0, 234, 256, 10);

  // 3. Weathered Hazard Stripes (256px)
  const [cHaz, hCtx] = makeCanvas(256);
  hCtx.fillStyle = '#181b22';
  hCtx.fillRect(0, 0, 256, 256);
  hCtx.fillStyle = '#eab308';
  for (let i = -256; i < 512; i += 64) {
    hCtx.beginPath();
    hCtx.moveTo(i, 0);
    hCtx.lineTo(i + 32, 0);
    hCtx.lineTo(i + 32 + 256, 256);
    hCtx.lineTo(i + 256, 256);
    hCtx.closePath();
    hCtx.fill();
  }
  // Scuff weathering
  hCtx.fillStyle = 'rgba(30, 32, 38, 0.38)';
  for (let i = 0; i < 400; i++) {
    hCtx.fillRect((i * 89) % 256, (i * 113) % 256, 4, 2);
  }

  // 4. Oxidized Grated Iron (128px + bump)
  const [cGrate, gCtx] = makeCanvas(128);
  const [bGrate, bgCtx] = makeCanvas(128);
  gCtx.fillStyle = '#24201f';
  gCtx.fillRect(0, 0, 128, 128);
  bgCtx.fillStyle = '#222222';
  bgCtx.fillRect(0, 0, 128, 128);
  gCtx.fillStyle = '#735847';
  bgCtx.fillStyle = '#c8c8c8';
  for (let y = 0; y < 128; y += 16) {
    gCtx.fillRect(0, y, 128, 6);
    gCtx.fillRect(y, 0, 6, 128);
    bgCtx.fillRect(0, y, 128, 6);
    bgCtx.fillRect(y, 0, 6, 128);
  }
  gCtx.fillStyle = '#9b8473';
  for (let y = 0; y < 128; y += 32) {
    gCtx.fillRect(0, y, 128, 2);
    gCtx.fillRect(y, 0, 2, 128);
  }

  // 5. Glowing Energy Conduits (256px)
  const [cCond, conCtx] = makeCanvas(256);
  conCtx.fillStyle = '#242a36';
  conCtx.fillRect(0, 0, 256, 256);
  conCtx.fillStyle = '#d97706';
  conCtx.fillRect(42, 0, 22, 256);
  conCtx.fillStyle = '#00e5ff';
  conCtx.fillRect(108, 0, 40, 256);
  conCtx.fillStyle = '#ccffff';
  conCtx.fillRect(120, 0, 16, 256);
  conCtx.fillStyle = '#f59e0b';
  conCtx.fillRect(192, 0, 20, 256);

  // 6. Chipped Reinforced Brutalist Concrete Floor (256px + bump)
  const [cFloor, fCtx] = makeCanvas(256);
  const [bFloor, bfCtx] = makeCanvas(256);
  fCtx.fillStyle = '#585e6a';
  fCtx.fillRect(0, 0, 256, 256);
  bfCtx.fillStyle = '#888888';
  bfCtx.fillRect(0, 0, 256, 256);

  for (let gx = 0; gx < 256; gx += 128) {
    for (let gy = 0; gy < 256; gy += 128) {
      fCtx.fillStyle = '#6a7280';
      fCtx.fillRect(gx + 8, gy + 8, 112, 112);
      bfCtx.fillStyle = '#a0a0a0';
      bfCtx.fillRect(gx + 8, gy + 8, 112, 112);
      fCtx.strokeStyle = '#343943';
      fCtx.lineWidth = 6;
      fCtx.strokeRect(gx, gy, 128, 128);
      bfCtx.strokeStyle = '#303030';
      bfCtx.lineWidth = 6;
      bfCtx.strokeRect(gx, gy, 128, 128);
    }
  }
  fCtx.strokeStyle = '#383d47';
  fCtx.lineWidth = 2;
  fCtx.beginPath();
  fCtx.moveTo(28, 36);
  fCtx.lineTo(72, 84);
  fCtx.moveTo(164, 44);
  fCtx.lineTo(214, 98);
  fCtx.stroke();

  // 7. Team Red & Blue Fortress Walls
  const [cRed, rCtx] = makeCanvas(256);
  rCtx.drawImage(cSteel, 0, 0);
  rCtx.fillStyle = 'rgba(220, 38, 38, 0.62)';
  rCtx.fillRect(0, 88, 256, 80);

  const [cBlue, bCtx] = makeCanvas(256);
  bCtx.drawImage(cSteel, 0, 0);
  bCtx.fillStyle = 'rgba(37, 99, 235, 0.62)';
  bCtx.fillRect(0, 88, 256, 80);

  // 8. Jump Pad Chevron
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

  const steelBump = toTex(bSteel, 1, 1, false);
  const trimBump = toTex(bTrim, 1, 1, false);
  const grateBump = toTex(bGrate, 2, 2, false);
  const floorBump = toTex(bFloor, 1, 1, false);

  return {
    steel: new THREE.MeshStandardMaterial({
      map: toTex(cSteel, 1, 1),
      bumpMap: steelBump,
      bumpScale: 0.08,
      roughness: 0.7,
      metalness: 0.4,
    }),
    trim: new THREE.MeshStandardMaterial({
      map: toTex(cTrim, 1, 1),
      bumpMap: trimBump,
      bumpScale: 0.09,
      roughness: 0.56,
      metalness: 0.52,
    }),
    hazard: new THREE.MeshStandardMaterial({
      map: toTex(cHaz, 1, 1),
      roughness: 0.68,
      metalness: 0.25,
    }),
    grate: new THREE.MeshStandardMaterial({
      map: toTex(cGrate, 2, 2),
      bumpMap: grateBump,
      bumpScale: 0.12,
      roughness: 0.46,
      metalness: 0.72,
    }),
    conduit: new THREE.MeshStandardMaterial({
      map: toTex(cCond, 1, 1),
      emissive: new THREE.Color(0x0088aa),
      emissiveIntensity: 0.75,
      roughness: 0.38,
    }),
    floor: new THREE.MeshStandardMaterial({
      map: toTex(cFloor, 1, 1),
      bumpMap: floorBump,
      bumpScale: 0.08,
      roughness: 0.82,
      metalness: 0.22,
    }),
    red: new THREE.MeshStandardMaterial({
      map: toTex(cRed, 1, 1),
      bumpMap: steelBump,
      bumpScale: 0.07,
      roughness: 0.62,
      metalness: 0.38,
    }),
    blue: new THREE.MeshStandardMaterial({
      map: toTex(cBlue, 1, 1),
      bumpMap: steelBump,
      bumpScale: 0.07,
      roughness: 0.62,
      metalness: 0.38,
    }),
    jumpPad: new THREE.MeshBasicMaterial({ map: toTex(cJump, 1, 1) }),
  };
}
