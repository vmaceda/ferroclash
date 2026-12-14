import * as THREE from 'three';
import { PickupKind } from '../engine/types';

export interface PickupVisual {
  group: THREE.Group;
  spinPart: THREE.Group;
  padRingMat: THREE.MeshBasicMaterial;
  beam?: THREE.Mesh;
}

export interface CtfFlagVisual {
  flagGroup: THREE.Group;
  pedestalGroup: THREE.Group;
  clothGeo: THREE.PlaneGeometry;
  baseClothPos: Float32Array;
}

function getPickupAccent(kind: PickupKind): number {
  switch (kind) {
    case 'health':
      return 0x22c55e;
    case 'armor':
      return 0x38bdf8;
    case 'ammo':
      return 0xfacc15;
    case 'overcharge':
      return 0xc084fc;
    case 'velocity':
      return 0x00e5ff;
  }
}

export function createPickupVisual(kind: PickupKind): PickupVisual {
  const group = new THREE.Group();
  const spinPart = new THREE.Group();
  const accent = getPickupAccent(kind);

  // Dark octagonal holo-base pad
  const padMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.78,
    roughness: 0.32,
  });
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.86, 0.14, 8), padMat);
  pad.position.y = -0.35;
  group.add(pad);

  const padRingMat = new THREE.MeshBasicMaterial({
    color: accent,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const padRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 16), padRingMat);
  padRing.rotation.x = -Math.PI / 2;
  padRing.position.y = -0.27;
  group.add(padRing);

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    metalness: 0.85,
    roughness: 0.28,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.8,
    roughness: 0.38,
  });
  const glowMat = new THREE.MeshBasicMaterial({
    color: accent,
    toneMapped: false,
  });

  let beam: THREE.Mesh | undefined;

  if (kind === 'health') {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.62, 8), steelMat);
    spinPart.add(body);
    const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.12, 8), darkMetalMat);
    capTop.position.y = 0.36;
    spinPart.add(capTop);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.44, 0.7), glowMat);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.16, 0.7), glowMat);
    spinPart.add(crossV, crossH);
  } else if (kind === 'armor') {
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.56, 0.34), steelMat);
    spinPart.add(chest);
    for (const sx of [-1, 1]) {
      const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.4), darkMetalMat);
      pauldron.position.set(sx * 0.34, 0.2, 0);
      pauldron.rotation.z = sx * -0.25;
      spinPart.add(pauldron);
    }
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.32, 0.38), glowMat);
    spinPart.add(core);
    const orbit = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.04, 8, 20), glowMat);
    orbit.rotation.x = Math.PI * 0.36;
    spinPart.add(orbit);
  } else if (kind === 'ammo') {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.46, 0.48), darkMetalMat);
    spinPart.add(crate);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.12, 0.52), glowMat);
    spinPart.add(band);
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      metalness: 0.9,
      roughness: 0.2,
    });
    for (const sx of [-0.18, 0, 0.18]) {
      const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.32, 8), brassMat);
      shell.position.set(sx, 0.32, 0);
      spinPart.add(shell);
    }
  } else if (kind === 'overcharge') {
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), glowMat);
    spinPart.add(core);
    const blade1 = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.12, 0.12), steelMat);
    const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.84, 0.12), steelMat);
    spinPart.add(blade1, blade2);
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.045, 8, 24), glowMat);
    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(0.46, 0.035, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, toneMapped: false })
    );
    ring2.rotation.y = Math.PI / 2;
    spinPart.add(ring1, ring2);
    beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.45, 6.0, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: accent,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      })
    );
    beam.position.y = 2.6;
    group.add(beam);
  } else {
    // velocity
    const hull = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.82, 8), steelMat);
    hull.rotation.x = Math.PI / 2;
    spinPart.add(hull);
    for (const sx of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.06, 0.32), glowMat);
      fin.position.set(sx * 0.28, 0, 0.08);
      fin.rotation.z = sx * 0.25;
      spinPart.add(fin);
    }
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.04, 8, 22), glowMat);
    halo.rotation.x = Math.PI / 2;
    spinPart.add(halo);
    beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.4, 5.5, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: accent,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      })
    );
    beam.position.y = 2.4;
    group.add(beam);
  }

  spinPart.position.y = 0.45;
  group.add(spinPart);

  return { group, spinPart, padRingMat, beam };
}

function createBannerTexture(team: 'red' | 'blue'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 160;
  const ctx = c.getContext('2d')!;

  const primary = team === 'red' ? '#b91c1c' : '#1d4ed8';
  const dark = team === 'red' ? '#450a0a' : '#0f172a';
  const accent = team === 'red' ? '#fca5a5' : '#7dd3fc';

  const grad = ctx.createLinearGradient(0, 0, 256, 160);
  grad.addColorStop(0, dark);
  grad.addColorStop(0.5, primary);
  grad.addColorStop(1, dark);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 160);

  // Hazard border stripes
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 256, 12);
  ctx.fillRect(0, 148, 256, 12);

  // Bold industrial emblem
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.beginPath();
  if (team === 'red') {
    // Crimson diamond + skull bars
    ctx.moveTo(128, 28);
    ctx.lineTo(188, 80);
    ctx.lineTo(128, 132);
    ctx.lineTo(68, 80);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(114, 62, 28, 36);
  } else {
    // Cobalt chevron shield
    ctx.moveTo(76, 36);
    ctx.lineTo(180, 36);
    ctx.lineTo(164, 102);
    ctx.lineTo(128, 132);
    ctx.lineTo(92, 102);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(128, 48);
    ctx.lineTo(154, 94);
    ctx.lineTo(102, 94);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCtfFlagVisual(team: 'red' | 'blue'): CtfFlagVisual {
  const color = team === 'red' ? 0xef4444 : 0x3b82f6;
  const glowColor = team === 'red' ? 0xff4433 : 0x38bdf8;

  // Base pedestal
  const pedestalGroup = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.85,
    roughness: 0.3,
  });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.4, 0.32, 8), baseMat);
  base.position.y = 0.16;
  pedestalGroup.add(base);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.92, 1.18, 16),
    new THREE.MeshBasicMaterial({ color: glowColor, side: THREE.DoubleSide, toneMapped: false })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.33;
  pedestalGroup.add(ring);

  // Flag + Pole + Sky Beacon
  const flagGroup = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.9,
    roughness: 0.22,
  });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.8, 10), poleMat);
  pole.position.y = 1.9;
  flagGroup.add(pole);

  const finial = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.22, 0),
    new THREE.MeshBasicMaterial({ color: glowColor, toneMapped: false })
  );
  finial.position.y = 3.95;
  flagGroup.add(finial);

  const clothGeo = new THREE.PlaneGeometry(1.75, 1.1, 10, 5);
  const baseClothPos = new Float32Array(clothGeo.attributes.position.array);
  const bannerTex = createBannerTexture(team);
  const clothMat = new THREE.MeshStandardMaterial({
    map: bannerTex,
    emissive: new THREE.Color(color),
    emissiveIntensity: 0.35,
    roughness: 0.55,
    metalness: 0.15,
    side: THREE.DoubleSide,
  });
  const cloth = new THREE.Mesh(clothGeo, clothMat);
  cloth.position.set(0.92, 3.15, 0);
  cloth.userData.disposeMap = true;
  flagGroup.add(cloth);

  const beacon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.55, 16, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: glowColor,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    })
  );
  beacon.position.y = 8.0;
  flagGroup.add(beacon);

  return { flagGroup, pedestalGroup, clothGeo, baseClothPos };
}

export function animateFlagCloth(
  clothGeo: THREE.PlaneGeometry,
  basePos: Float32Array,
  time: number
): void {
  const pos = clothGeo.attributes.position as THREE.BufferAttribute;
  const arr = pos.array as Float32Array;
  const halfW = 1.75 * 0.5;
  for (let i = 0; i < pos.count; i++) {
    const ix = i * 3;
    const bx = basePos[ix];
    const by = basePos[ix + 1];
    // Distance from pole edge [0..1]
    const u = Math.max(0, (bx + halfW) / 1.75);
    const wave1 = Math.sin(u * 5.2 - time * 6.5 + by * 1.4) * 0.19 * u;
    const wave2 = Math.cos(u * 3.1 - time * 4.2) * 0.06 * u;
    arr[ix + 2] = basePos[ix + 2] + wave1 + wave2;
    arr[ix + 1] = by + Math.sin(u * 3.8 - time * 5.0) * 0.05 * u;
  }
  pos.needsUpdate = true;
  clothGeo.computeVertexNormals();
}
