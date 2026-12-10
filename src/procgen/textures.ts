import * as THREE from 'three';

function makeCanvas(size = 128): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function toTex(c: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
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

export function createLavaMaterial(): THREE.MeshBasicMaterial {
  const [cLava, ctx] = makeCanvas(128);
  ctx.fillStyle = '#3b120c';
  ctx.fillRect(0, 0, 128, 128);

  // Glowing molten magma veins & pools
  for (let i = 0; i < 42; i++) {
    const x = (i * 37) % 128;
    const y = (i * 73) % 128;
    const r = 10 + (i % 14);
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, '#fef08a');
    g.addColorStop(0.45, '#ff6b1a');
    g.addColorStop(1, 'rgba(124, 24, 12, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 32);
  ctx.bezierCurveTo(42, 16, 86, 48, 128, 32);
  ctx.moveTo(0, 96);
  ctx.bezierCurveTo(42, 112, 86, 80, 128, 96);
  ctx.stroke();

  const tex = toTex(cLava, 2, 2);
  return new THREE.MeshBasicMaterial({
    map: tex,
    color: new THREE.Color(0xffaa44).multiplyScalar(1.35),
    toneMapped: false,
  });
}

export function createProceduralMaterials(): TextureSet {
  // 1. Riveted Rusted Steel Wall
  const [cSteel, sCtx] = makeCanvas(128);
  sCtx.fillStyle = '#4a515e';
  sCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 700; i++) {
    sCtx.fillStyle = i % 5 === 0 ? '#7c4a2d' : i % 2 === 0 ? '#5c6473' : '#3a404c';
    sCtx.fillRect((i * 53) % 128, (i * 97) % 128, 2, 2);
  }
  sCtx.strokeStyle = '#252932';
  sCtx.lineWidth = 3;
  sCtx.strokeRect(2, 2, 124, 124);
  sCtx.strokeRect(2, 64, 124, 60);
  // Rivets along seams
  sCtx.fillStyle = '#8b95a8';
  for (let x = 10; x < 124; x += 22) {
    sCtx.fillRect(x, 7, 3, 3);
    sCtx.fillRect(x, 56, 3, 3);
    sCtx.fillRect(x, 70, 3, 3);
    sCtx.fillRect(x, 118, 3, 3);
  }

  // 2. Industrial Gothic Arch Trim
  const [cTrim, tCtx] = makeCanvas(128);
  tCtx.fillStyle = '#464c58';
  tCtx.fillRect(0, 0, 128, 128);
  for (let x = 12; x < 120; x += 36) {
    tCtx.fillStyle = '#242830';
    tCtx.fillRect(x, 22, 26, 84);
    tCtx.beginPath();
    tCtx.arc(x + 13, 22, 13, Math.PI, 0);
    tCtx.fill();
  }
  tCtx.fillStyle = '#d97706';
  tCtx.fillRect(0, 6, 128, 5);
  tCtx.fillRect(0, 116, 128, 5);

  // 3. Weathered Hazard Stripes
  const [cHaz, hCtx] = makeCanvas(128);
  hCtx.fillStyle = '#1a1d24';
  hCtx.fillRect(0, 0, 128, 128);
  hCtx.fillStyle = '#eab308';
  for (let i = -128; i < 256; i += 32) {
    hCtx.beginPath();
    hCtx.moveTo(i, 0);
    hCtx.lineTo(i + 16, 0);
    hCtx.lineTo(i + 16 + 128, 128);
    hCtx.lineTo(i + 128, 128);
    hCtx.closePath();
    hCtx.fill();
  }

  // 4. Oxidized Grated Iron
  const [cGrate, gCtx] = makeCanvas(64);
  gCtx.fillStyle = '#282423';
  gCtx.fillRect(0, 0, 64, 64);
  gCtx.fillStyle = '#6b5344';
  for (let y = 0; y < 64; y += 8) {
    gCtx.fillRect(0, y, 64, 3);
    gCtx.fillRect(y, 0, 3, 64);
  }
  gCtx.fillStyle = '#857062';
  for (let y = 0; y < 64; y += 16) {
    gCtx.fillRect(0, y, 64, 1);
    gCtx.fillRect(y, 0, 1, 64);
  }

  // 5. Glowing Energy Conduits
  const [cCond, conCtx] = makeCanvas(128);
  conCtx.fillStyle = '#262c38';
  conCtx.fillRect(0, 0, 128, 128);
  conCtx.fillStyle = '#d97706';
  conCtx.fillRect(22, 0, 12, 128);
  conCtx.fillStyle = '#00e5ff';
  conCtx.fillRect(54, 0, 20, 128);
  conCtx.fillStyle = '#b4ffff';
  conCtx.fillRect(60, 0, 8, 128);
  conCtx.fillStyle = '#f59e0b';
  conCtx.fillRect(96, 0, 10, 128);

  // 6. Chipped Reinforced Brutalist Concrete Floor
  const [cFloor, fCtx] = makeCanvas(128);
  fCtx.fillStyle = '#565c68';
  fCtx.fillRect(0, 0, 128, 128);
  fCtx.strokeStyle = '#383d47';
  fCtx.lineWidth = 4;
  fCtx.strokeRect(0, 0, 64, 64);
  fCtx.strokeRect(64, 0, 64, 64);
  fCtx.strokeRect(0, 64, 64, 64);
  fCtx.strokeRect(64, 64, 64, 64);
  fCtx.fillStyle = '#686f7c';
  fCtx.fillRect(5, 5, 54, 54);
  fCtx.fillRect(69, 69, 54, 54);
  fCtx.strokeStyle = '#383d47';
  fCtx.lineWidth = 1;
  fCtx.beginPath();
  fCtx.moveTo(14, 18);
  fCtx.lineTo(36, 40);
  fCtx.moveTo(82, 22);
  fCtx.lineTo(108, 48);
  fCtx.stroke();

  // 7. Team Red & Blue Base Walls
  const [cRed, rCtx] = makeCanvas(128);
  rCtx.drawImage(cSteel, 0, 0);
  rCtx.fillStyle = 'rgba(220, 38, 38, 0.62)';
  rCtx.fillRect(0, 44, 128, 40);

  const [cBlue, bCtx] = makeCanvas(128);
  bCtx.drawImage(cSteel, 0, 0);
  bCtx.fillStyle = 'rgba(37, 99, 235, 0.62)';
  bCtx.fillRect(0, 44, 128, 40);

  // 8. Jump Pad Chevron
  const [cJump, jCtx] = makeCanvas(64);
  jCtx.fillStyle = '#091520';
  jCtx.fillRect(0, 0, 64, 64);
  jCtx.strokeStyle = '#00ffcc';
  jCtx.lineWidth = 4;
  jCtx.strokeRect(4, 4, 56, 56);
  jCtx.fillStyle = '#00ffcc';
  jCtx.beginPath();
  jCtx.moveTo(32, 12);
  jCtx.lineTo(50, 32);
  jCtx.lineTo(42, 32);
  jCtx.lineTo(32, 22);
  jCtx.lineTo(22, 32);
  jCtx.lineTo(14, 32);
  jCtx.closePath();
  jCtx.fill();
  jCtx.beginPath();
  jCtx.moveTo(32, 30);
  jCtx.lineTo(50, 50);
  jCtx.lineTo(42, 50);
  jCtx.lineTo(32, 40);
  jCtx.lineTo(22, 50);
  jCtx.lineTo(14, 50);
  jCtx.closePath();
  jCtx.fill();

  return {
    steel: new THREE.MeshStandardMaterial({ map: toTex(cSteel, 1, 1), roughness: 0.75, metalness: 0.35 }),
    trim: new THREE.MeshStandardMaterial({ map: toTex(cTrim, 1, 1), roughness: 0.6, metalness: 0.5 }),
    hazard: new THREE.MeshStandardMaterial({ map: toTex(cHaz, 1, 1), roughness: 0.7, metalness: 0.2 }),
    grate: new THREE.MeshStandardMaterial({ map: toTex(cGrate, 2, 2), roughness: 0.5, metalness: 0.7 }),
    conduit: new THREE.MeshStandardMaterial({
      map: toTex(cCond, 1, 1),
      emissive: new THREE.Color(0x0088aa),
      emissiveIntensity: 0.7,
      roughness: 0.4,
    }),
    floor: new THREE.MeshStandardMaterial({ map: toTex(cFloor, 1, 1), roughness: 0.85, metalness: 0.2 }),
    red: new THREE.MeshStandardMaterial({ map: toTex(cRed, 1, 1), roughness: 0.65, metalness: 0.35 }),
    blue: new THREE.MeshStandardMaterial({ map: toTex(cBlue, 1, 1), roughness: 0.65, metalness: 0.35 }),
    jumpPad: new THREE.MeshBasicMaterial({ map: toTex(cJump, 1, 1) }),
  };
}
