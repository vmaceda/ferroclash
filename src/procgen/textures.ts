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

export function createProceduralMaterials(): TextureSet {
  // 1. Riveted Steel Wall
  const [cSteel, sCtx] = makeCanvas(128);
  sCtx.fillStyle = '#252932';
  sCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 600; i++) {
    sCtx.fillStyle = i % 2 === 0 ? '#2e333e' : '#1d2028';
    sCtx.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
  }
  sCtx.strokeStyle = '#14171d';
  sCtx.lineWidth = 3;
  sCtx.strokeRect(2, 2, 124, 124);
  sCtx.strokeRect(2, 64, 124, 60);
  // Rivets
  sCtx.fillStyle = '#4e586b';
  for (let x = 10; x < 124; x += 22) {
    sCtx.fillRect(x, 8, 3, 3);
    sCtx.fillRect(x, 56, 3, 3);
    sCtx.fillRect(x, 70, 3, 3);
    sCtx.fillRect(x, 118, 3, 3);
  }

  // 2. Gothic-Industrial Trim
  const [cTrim, tCtx] = makeCanvas(128);
  tCtx.fillStyle = '#1b1d24';
  tCtx.fillRect(0, 0, 128, 128);
  tCtx.fillStyle = '#383d4a';
  tCtx.fillRect(8, 8, 112, 112);
  tCtx.fillStyle = '#16181e';
  tCtx.fillRect(18, 18, 92, 92);
  tCtx.fillStyle = '#ff5a1f';
  tCtx.fillRect(18, 18, 92, 4);
  tCtx.fillRect(18, 106, 92, 4);

  // 3. Hazard Stripes
  const [cHaz, hCtx] = makeCanvas(128);
  hCtx.fillStyle = '#1a1a1a';
  hCtx.fillRect(0, 0, 128, 128);
  hCtx.fillStyle = '#e59a1a';
  for (let i = -128; i < 256; i += 32) {
    hCtx.beginPath();
    hCtx.moveTo(i, 0);
    hCtx.lineTo(i + 16, 0);
    hCtx.lineTo(i + 16 + 128, 128);
    hCtx.lineTo(i + 128, 128);
    hCtx.closePath();
    hCtx.fill();
  }

  // 4. Grated Catwalk
  const [cGrate, gCtx] = makeCanvas(64);
  gCtx.fillStyle = '#15181e';
  gCtx.fillRect(0, 0, 64, 64);
  gCtx.fillStyle = '#3c4350';
  for (let y = 0; y < 64; y += 8) {
    gCtx.fillRect(0, y, 64, 3);
    gCtx.fillRect(y, 0, 3, 64);
  }

  // 5. Glowing Energy Conduit
  const [cCond, conCtx] = makeCanvas(128);
  conCtx.fillStyle = '#191d26';
  conCtx.fillRect(0, 0, 128, 128);
  conCtx.fillStyle = '#00e5ff';
  conCtx.fillRect(54, 0, 20, 128);
  conCtx.fillStyle = '#b4ffff';
  conCtx.fillRect(60, 0, 8, 128);

  // 6. Brutalist Floor Tiles
  const [cFloor, fCtx] = makeCanvas(128);
  fCtx.fillStyle = '#1e2129';
  fCtx.fillRect(0, 0, 128, 128);
  fCtx.strokeStyle = '#12141a';
  fCtx.lineWidth = 4;
  fCtx.strokeRect(0, 0, 64, 64);
  fCtx.strokeRect(64, 0, 64, 64);
  fCtx.strokeRect(0, 64, 64, 64);
  fCtx.strokeRect(64, 64, 64, 64);
  fCtx.fillStyle = '#292e3a';
  fCtx.fillRect(6, 6, 52, 52);
  fCtx.fillRect(70, 70, 52, 52);

  // 7. Team Red & Blue Base Walls
  const [cRed, rCtx] = makeCanvas(128);
  rCtx.drawImage(cSteel, 0, 0);
  rCtx.fillStyle = 'rgba(220, 38, 38, 0.55)';
  rCtx.fillRect(0, 48, 128, 32);

  const [cBlue, bCtx] = makeCanvas(128);
  bCtx.drawImage(cSteel, 0, 0);
  bCtx.fillStyle = 'rgba(37, 99, 235, 0.55)';
  bCtx.fillRect(0, 48, 128, 32);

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
