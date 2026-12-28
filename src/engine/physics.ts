import * as THREE from 'three';
import { AABB } from './types';

export interface RayHit {
  distance: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  block?: AABB;
}

const MAX_STEP_HEIGHT = 0.95;

function canStandAt(
  x: number,
  y: number,
  z: number,
  radius: number,
  height: number,
  blocks: AABB[]
): boolean {
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (
      y + height > b.minY + 0.02 &&
      y < b.maxY - 0.02 &&
      x + radius > b.minX + 0.01 &&
      x - radius < b.maxX - 0.01 &&
      z + radius > b.minZ + 0.01 &&
      z - radius < b.maxZ - 0.01
    ) {
      return false;
    }
  }
  return true;
}

export function moveAndSlide(
  pos: THREE.Vector3,
  vel: THREE.Vector3,
  radius: number,
  height: number,
  dt: number,
  blocks: AABB[]
): { grounded: boolean; wallNormal: THREE.Vector3 | null } {
  let grounded = false;
  let wallNormal: THREE.Vector3 | null = null;

  // Sub-step to prevent tunneling at high dodge/rocket-jump speeds
  const speed = vel.length();
  const steps = Math.max(1, Math.min(4, Math.ceil((speed * dt) / (radius * 0.45))));
  const subDt = dt / steps;

  for (let s = 0; s < steps; s++) {
    // Horizontal X
    pos.x += vel.x * subDt;
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (
        pos.y + height > b.minY + 0.02 &&
        pos.y < b.maxY - 0.02 &&
        pos.z + radius > b.minZ &&
        pos.z - radius < b.maxZ &&
        pos.x + radius > b.minX &&
        pos.x - radius < b.maxX
      ) {
        // Step-up support for low ledges / stairs (<= 0.95m) with headroom clearance check
        const stepHeight = b.maxY - pos.y;
        if (
          stepHeight > 0 &&
          stepHeight <= MAX_STEP_HEIGHT &&
          vel.y <= 2.5 &&
          canStandAt(pos.x, b.maxY + 0.001, pos.z, radius, height, blocks)
        ) {
          pos.y = b.maxY;
          grounded = true;
          continue;
        }
        if (vel.x > 0) {
          pos.x = b.minX - radius;
          wallNormal = new THREE.Vector3(-1, 0, 0);
        } else if (vel.x < 0) {
          pos.x = b.maxX + radius;
          wallNormal = new THREE.Vector3(1, 0, 0);
        }
        vel.x = 0;
      }
    }

    // Horizontal Z
    pos.z += vel.z * subDt;
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (
        pos.y + height > b.minY + 0.02 &&
        pos.y < b.maxY - 0.02 &&
        pos.x + radius > b.minX &&
        pos.x - radius < b.maxX &&
        pos.z + radius > b.minZ &&
        pos.z - radius < b.maxZ
      ) {
        const stepHeight = b.maxY - pos.y;
        if (
          stepHeight > 0 &&
          stepHeight <= MAX_STEP_HEIGHT &&
          vel.y <= 2.5 &&
          canStandAt(pos.x, b.maxY + 0.001, pos.z, radius, height, blocks)
        ) {
          pos.y = b.maxY;
          grounded = true;
          continue;
        }
        if (vel.z > 0) {
          pos.z = b.minZ - radius;
          wallNormal = new THREE.Vector3(0, 0, -1);
        } else if (vel.z < 0) {
          pos.z = b.maxZ + radius;
          wallNormal = new THREE.Vector3(0, 0, 1);
        }
        vel.z = 0;
      }
    }

    // Vertical Y
    pos.y += vel.y * subDt;
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (
        pos.x + radius > b.minX + 0.01 &&
        pos.x - radius < b.maxX - 0.01 &&
        pos.z + radius > b.minZ + 0.01 &&
        pos.z - radius < b.maxZ - 0.01 &&
        pos.y + height > b.minY &&
        pos.y < b.maxY
      ) {
        if (vel.y <= 0) {
          pos.y = b.maxY;
          vel.y = 0;
          grounded = true;
        } else {
          pos.y = b.minY - height;
          vel.y = 0;
        }
      }
    }
  }

  return { grounded, wallNormal };
}

export function raycastBlocks(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  maxDist: number,
  blocks: AABB[]
): RayHit | null {
  let closestDist = maxDist;
  let hitBlock: AABB | undefined;
  const hitNormal = new THREE.Vector3();

  const invX = dir.x !== 0 ? 1 / dir.x : 1e12;
  const invY = dir.y !== 0 ? 1 / dir.y : 1e12;
  const invZ = dir.z !== 0 ? 1 / dir.z : 1e12;

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const tx1 = (b.minX - origin.x) * invX;
    const tx2 = (b.maxX - origin.x) * invX;
    let tmin = Math.min(tx1, tx2);
    let tmax = Math.max(tx1, tx2);
    let nx = tx1 < tx2 ? -1 : 1;
    let ny = 0;
    let nz = 0;

    const ty1 = (b.minY - origin.y) * invY;
    const ty2 = (b.maxY - origin.y) * invY;
    const tymin = Math.min(ty1, ty2);
    const tymax = Math.max(ty1, ty2);

    if (tmin > tymax || tymin > tmax) continue;
    if (tymin > tmin) {
      tmin = tymin;
      nx = 0;
      ny = ty1 < ty2 ? -1 : 1;
      nz = 0;
    }
    if (tymax < tmax) tmax = tymax;

    const tz1 = (b.minZ - origin.z) * invZ;
    const tz2 = (b.maxZ - origin.z) * invZ;
    const tzmin = Math.min(tz1, tz2);
    const tzmax = Math.max(tz1, tz2);

    if (tmin > tzmax || tzmin > tmax) continue;
    if (tzmin > tmin) {
      tmin = tzmin;
      nx = 0;
      ny = 0;
      nz = tz1 < tz2 ? -1 : 1;
    }
    if (tzmax < tmax) tmax = tzmax;

    if (tmin >= 0 && tmin < closestDist) {
      closestDist = tmin;
      hitBlock = b;
      hitNormal.set(nx, ny, nz);
    }
  }

  if (!hitBlock) return null;
  return {
    distance: closestDist,
    point: origin.clone().addScaledVector(dir, closestDist),
    normal: hitNormal,
    block: hitBlock,
  };
}

export function sphereVsBlocks(
  center: THREE.Vector3,
  radius: number,
  blocks: AABB[]
): { normal: THREE.Vector3; penetration: number } | null {
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const cx = Math.max(b.minX, Math.min(center.x, b.maxX));
    const cy = Math.max(b.minY, Math.min(center.y, b.maxY));
    const cz = Math.max(b.minZ, Math.min(center.z, b.maxZ));

    const dx = center.x - cx;
    const dy = center.y - cy;
    const dz = center.z - cz;
    const distSq = dx * dx + dy * dy + dz * dz;

    if (distSq < radius * radius) {
      const dist = Math.sqrt(distSq);
      if (dist > 1e-5) {
        return {
          normal: new THREE.Vector3(dx / dist, dy / dist, dz / dist),
          penetration: radius - dist,
        };
      }
      return {
        normal: new THREE.Vector3(0, 1, 0),
        penetration: radius,
      };
    }
  }
  return null;
}
