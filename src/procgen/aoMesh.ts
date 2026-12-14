import * as THREE from 'three';
import { clonePomMaterial } from '../engine/pomMaterial';
import { AABB } from '../engine/types';
import { ArenaTheme } from './themes';
import { TextureSet } from './textures';

class VoxelGrid {
  readonly x0: number;
  readonly y0: number;
  readonly z0: number;
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  readonly data: Uint8Array;

  constructor(blocks: AABB[]) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity;
    let x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (const b of blocks) {
      x0 = Math.min(x0, b.minX);
      y0 = Math.min(y0, b.minY);
      z0 = Math.min(z0, b.minZ);
      x1 = Math.max(x1, b.maxX);
      y1 = Math.max(y1, b.maxY);
      z1 = Math.max(z1, b.maxZ);
    }
    this.x0 = Math.floor(x0) - 2;
    this.y0 = Math.floor(y0) - 2;
    this.z0 = Math.floor(z0) - 2;
    this.nx = Math.ceil(x1) - this.x0 + 3;
    this.ny = Math.ceil(y1) - this.y0 + 3;
    this.nz = Math.ceil(z1) - this.z0 + 3;
    this.data = new Uint8Array(this.nx * this.ny * this.nz);

    for (const b of blocks) {
      const ia = Math.max(0, Math.ceil(b.minX - 0.5 - this.x0));
      const ib = Math.min(this.nx - 1, Math.floor(b.maxX - 0.5 - this.x0));
      const ja = Math.max(0, Math.ceil(b.minY - 0.5 - this.y0));
      const jb = Math.min(this.ny - 1, Math.floor(b.maxY - 0.5 - this.y0));
      const ka = Math.max(0, Math.ceil(b.minZ - 0.5 - this.z0));
      const kb = Math.min(this.nz - 1, Math.floor(b.maxZ - 0.5 - this.z0));
      for (let j = ja; j <= jb; j++) {
        for (let k = ka; k <= kb; k++) {
          const row = (j * this.nz + k) * this.nx;
          for (let i = ia; i <= ib; i++) {
            this.data[row + i] = 1;
          }
        }
      }
    }
  }

  solid(x: number, y: number, z: number): boolean {
    const i = Math.floor(x - this.x0);
    const j = Math.floor(y - this.y0);
    const k = Math.floor(z - this.z0);
    if (i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz) return false;
    return this.data[(j * this.nz + k) * this.nx + i] === 1;
  }

  vertexAO(vx: number, vy: number, vz: number, nx: number, ny: number, nz: number): number {
    // Sample 4 cells in the plane 0.5m in front of the face around the vertex
    const sx = vx + nx * 0.5;
    const sy = vy + ny * 0.5;
    const sz = vz + nz * 0.5;

    let occ = 0;
    if (Math.abs(ny) > 0.5) {
      if (this.solid(sx - 0.5, sy, sz - 0.5)) occ++;
      if (this.solid(sx + 0.5, sy, sz - 0.5)) occ++;
      if (this.solid(sx - 0.5, sy, sz + 0.5)) occ++;
      if (this.solid(sx + 0.5, sy, sz + 0.5)) occ++;
    } else if (Math.abs(nx) > 0.5) {
      if (this.solid(sx, sy - 0.5, sz - 0.5)) occ++;
      if (this.solid(sx, sy + 0.5, sz - 0.5)) occ++;
      if (this.solid(sx, sy - 0.5, sz + 0.5)) occ++;
      if (this.solid(sx, sy + 0.5, sz + 0.5)) occ++;
    } else {
      if (this.solid(sx - 0.5, sy - 0.5, sz)) occ++;
      if (this.solid(sx + 0.5, sy - 0.5, sz)) occ++;
      if (this.solid(sx - 0.5, sy + 0.5, sz)) occ++;
      if (this.solid(sx + 0.5, sy + 0.5, sz)) occ++;
    }

    // Smooth AO curve: 0 -> 1.0, 1 -> 0.78, 2 -> 0.58, 3 -> 0.42, 4 -> 0.30
    const lut = [1.0, 0.78, 0.58, 0.42, 0.3];
    return lut[occ];
  }
}

interface MatBucket {
  pos: number[];
  norm: number[];
  uv: number[];
  color: number[];
  index: number[];
}

export function buildBakedAOLevelGroup(
  blocks: AABB[],
  materials: TextureSet,
  theme: ArenaTheme
): THREE.Group {
  const group = new THREE.Group();
  const grid = new VoxelGrid(blocks);

  const buckets = new Map<NonNullable<AABB['material']>, MatBucket>();
  const getBucket = (m: NonNullable<AABB['material']>): MatBucket => {
    let b = buckets.get(m);
    if (!b) {
      b = { pos: [], norm: [], uv: [], color: [], index: [] };
      buckets.set(m, b);
    }
    return b;
  };

  const cTint = new THREE.Color();

  for (const box of blocks) {
    const matKey = box.material ?? 'steel';
    const bucket = getBucket(matKey);

    if (matKey === 'floor') cTint.setHex(theme.floorTint);
    else if (matKey === 'trim') cTint.setHex(theme.trimTint);
    else if (matKey === 'conduit') cTint.setHex(theme.steelTint);
    else if (matKey === 'steel') cTint.setHex(theme.steelTint);
    else cTint.setHex(0xffffff);

    const TESS = 2.5; // tessellate faces into ~2.5m quads for smooth vertex AO
    const faces: {
      nx: number; ny: number; nz: number;
      uAxis: 'x' | 'y' | 'z'; vAxis: 'x' | 'y' | 'z';
      fixed: number;
      u0: number; u1: number; v0: number; v1: number;
      flip: boolean;
    }[] = [
      { nx: 0, ny: 1, nz: 0, uAxis: 'x', vAxis: 'z', fixed: box.maxY, u0: box.minX, u1: box.maxX, v0: box.minZ, v1: box.maxZ, flip: true },
      { nx: 0, ny: -1, nz: 0, uAxis: 'x', vAxis: 'z', fixed: box.minY, u0: box.minX, u1: box.maxX, v0: box.minZ, v1: box.maxZ, flip: false },
      { nx: 1, ny: 0, nz: 0, uAxis: 'z', vAxis: 'y', fixed: box.maxX, u0: box.minZ, u1: box.maxZ, v0: box.minY, v1: box.maxY, flip: true },
      { nx: -1, ny: 0, nz: 0, uAxis: 'z', vAxis: 'y', fixed: box.minX, u0: box.minZ, u1: box.maxZ, v0: box.minY, v1: box.maxY, flip: false },
      { nx: 0, ny: 0, nz: 1, uAxis: 'x', vAxis: 'y', fixed: box.maxZ, u0: box.minX, u1: box.maxX, v0: box.minY, v1: box.maxY, flip: false },
      { nx: 0, ny: 0, nz: -1, uAxis: 'x', vAxis: 'y', fixed: box.minZ, u0: box.minX, u1: box.maxX, v0: box.minY, v1: box.maxY, flip: true },
    ];

    for (const f of faces) {
      const nu = Math.max(1, Math.min(16, Math.ceil((f.u1 - f.u0) / TESS)));
      const nv = Math.max(1, Math.min(16, Math.ceil((f.v1 - f.v0) / TESS)));

      for (let iu = 0; iu < nu; iu++) {
        const ua = f.u0 + ((f.u1 - f.u0) * iu) / nu;
        const ub = f.u0 + ((f.u1 - f.u0) * (iu + 1)) / nu;
        for (let iv = 0; iv < nv; iv++) {
          const va = f.v0 + ((f.v1 - f.v0) * iv) / nv;
          const vb = f.v0 + ((f.v1 - f.v0) * (iv + 1)) / nv;

          const corners: [number, number][] = [
            [ua, va],
            [ub, va],
            [ub, vb],
            [ua, vb],
          ];

          const baseIdx = bucket.pos.length / 3;
          for (let c = 0; c < 4; c++) {
            const [cu, cv] = corners[c];
            let x = 0, y = 0, z = 0;
            if (f.ny !== 0) { x = cu; y = f.fixed; z = cv; }
            else if (f.nx !== 0) { x = f.fixed; y = cv; z = cu; }
            else { x = cu; y = cv; z = f.fixed; }

            const ao = grid.vertexAO(x, y, z, f.nx, f.ny, f.nz);
            bucket.pos.push(x, y, z);
            bucket.norm.push(f.nx, f.ny, f.nz);
            bucket.uv.push((cu - f.u0) * 0.25, (cv - f.v0) * 0.25);
            bucket.color.push(cTint.r * ao, cTint.g * ao, cTint.b * ao);
          }

          if (f.flip) {
            bucket.index.push(baseIdx, baseIdx + 2, baseIdx + 1, baseIdx, baseIdx + 3, baseIdx + 2);
          } else {
            bucket.index.push(baseIdx, baseIdx + 1, baseIdx + 2, baseIdx, baseIdx + 2, baseIdx + 3);
          }
        }
      }
    }
  }

  for (const [matKey, b] of buckets.entries()) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(b.color, 3));
    geo.setIndex(b.index);

    const baseMat = materials[matKey];
    const cloned = clonePomMaterial(baseMat);
    if ('vertexColors' in cloned) {
      (cloned as THREE.MeshStandardMaterial).vertexColors = true;
    }
    if (matKey === 'conduit' && cloned instanceof THREE.MeshStandardMaterial) {
      cloned.emissive.setHex(theme.accent);
      cloned.emissiveIntensity = 1.45;
    }
    const mesh = new THREE.Mesh(geo, cloned);
    group.add(mesh);
  }

  return group;
}
