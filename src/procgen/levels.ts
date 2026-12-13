import * as THREE from 'three';
import {
  AABB,
  ArenaProp,
  ArenaPropKind,
  GameModeType,
  HazardPit,
  JumpPad,
  LevelData,
  PickupKind,
  PickupNode,
  SpawnPoint,
  Team,
  Waypoint,
} from '../engine/types';
import { SeededRNG } from './rng';

const GRAVITY = 26;

interface ExclusionZone {
  x: number;
  z: number;
  r: number;
}

function addBox(
  blocks: AABB[],
  cx: number,
  yBottom: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  material: AABB['material'] = 'steel'
) {
  blocks.push({
    minX: cx - w / 2,
    maxX: cx + w / 2,
    minY: yBottom,
    maxY: yBottom + h,
    minZ: cz - d / 2,
    maxZ: cz + d / 2,
    material,
  });
}

function addSteps(
  blocks: AABB[],
  startX: number,
  startY: number,
  startZ: number,
  dirX: number,
  dirZ: number,
  steps: number,
  stepW: number,
  stepD: number,
  totalHeight: number,
  material: AABB['material'] = 'grate'
) {
  const stepH = totalHeight / steps;
  for (let i = 0; i < steps; i++) {
    const x = startX + dirX * (i + 0.5) * stepD;
    const z = startZ + dirZ * (i + 0.5) * stepD;
    const h = (i + 1) * stepH;
    addBox(blocks, x, startY, z, dirX !== 0 ? stepD : stepW, h, dirZ !== 0 ? stepD : stepW, material);
  }
}

function aabbIntersectsCapsuleBox(
  b: AABB,
  px: number,
  py: number,
  pz: number,
  halfR = 0.65,
  h = 1.9
): boolean {
  return (
    px + halfR > b.minX &&
    px - halfR < b.maxX &&
    py + h > b.minY &&
    py + 0.05 < b.maxY &&
    pz + halfR > b.minZ &&
    pz - halfR < b.maxZ
  );
}

/**
 * Ballistic jump-pad solver.
 * Solves exact launch velocity (vx, vy, vz) to land at `target` under GRAVITY=26,
 * then sweeps the player bounding capsule along 28 sample points of the parabola
 * and raises apex clearance if needed so no wall, ledge, ceiling, or pillar is clipped.
 */
function createValidatedJumpPad(
  id: string,
  origin: THREE.Vector3,
  target: THREE.Vector3,
  minApexClearance: number,
  blocks: AABB[],
  radius = 2.2
): JumpPad {
  let bestVel = new THREE.Vector3(0, 16, 0);

  for (let extra = 0; extra <= 9; extra += 1.0) {
    const apexY = Math.max(origin.y, target.y) + minApexClearance + extra;
    const rise = Math.max(0.6, apexY - origin.y);
    const fall = Math.max(0.6, apexY - target.y);
    const vy = Math.sqrt(2 * GRAVITY * rise);
    const tUp = vy / GRAVITY;
    const tDown = Math.sqrt((2 * fall) / GRAVITY);
    const tTotal = tUp + tDown;
    const vx = (target.x - origin.x) / tTotal;
    const vz = (target.z - origin.z) / tTotal;

    let blocked = false;
    const samples = 28;
    for (let s = 1; s < samples; s++) {
      const frac = s / samples;
      const t = frac * tTotal;
      if (t < 0.08 || frac > 0.92) continue;
      const px = origin.x + vx * t;
      const py = origin.y + vy * t - 0.5 * GRAVITY * t * t;
      const pz = origin.z + vz * t;

      for (let bi = 0; bi < blocks.length; bi++) {
        if (aabbIntersectsCapsuleBox(blocks[bi], px, py, pz)) {
          blocked = true;
          break;
        }
      }
      if (blocked) break;
    }

    bestVel.set(vx, vy, vz);
    if (!blocked) break;
  }

  return {
    id,
    position: origin.clone(),
    target: target.clone(),
    radius,
    velocity: bestVel,
  };
}

function distToSegmentXZ(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-4) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

function isClearOfJumpArcs(x: number, z: number, jumpPads: JumpPad[], clearance = 5.5): boolean {
  for (const jp of jumpPads) {
    const t = jp.target ?? jp.position;
    if (distToSegmentXZ(x, z, jp.position.x, jp.position.z, t.x, t.z) < clearance) {
      return false;
    }
  }
  return true;
}

function isClearOfExclusions(x: number, z: number, zones: ExclusionZone[], extraPad = 0): boolean {
  for (const zItem of zones) {
    if (Math.hypot(x - zItem.x, z - zItem.z) < zItem.r + extraPad) {
      return false;
    }
  }
  return true;
}

function buildWaypointGraph(
  waypoints: Waypoint[],
  teleporters: LevelData['teleporters'],
  maxLinkDist = 26
): void {
  for (let i = 0; i < waypoints.length; i++) {
    for (let j = i + 1; j < waypoints.length; j++) {
      const a = waypoints[i].position;
      const b = waypoints[j].position;
      const dy = Math.abs(a.y - b.y);
      const dist = a.distanceTo(b);
      if (dist <= maxLinkDist && dy <= 4.5) {
        if (!waypoints[i].neighbors.includes(j)) waypoints[i].neighbors.push(j);
        if (!waypoints[j].neighbors.includes(i)) waypoints[j].neighbors.push(i);
      }
    }
  }

  // Link teleporter origins to closest destination waypoint so bot & validator BFS traverse portals
  for (const tp of teleporters) {
    let bestIn = -1;
    let bestInD = Infinity;
    let bestOut = -1;
    let bestOutD = Infinity;
    for (let i = 0; i < waypoints.length; i++) {
      const dIn = waypoints[i].position.distanceTo(tp.position);
      if (dIn < bestInD) {
        bestInD = dIn;
        bestIn = i;
      }
      const dOut = waypoints[i].position.distanceTo(tp.destination);
      if (dOut < bestOutD) {
        bestOutD = dOut;
        bestOut = i;
      }
    }
    if (bestIn >= 0 && bestOut >= 0 && bestIn !== bestOut) {
      if (!waypoints[bestIn].neighbors.includes(bestOut)) {
        waypoints[bestIn].neighbors.push(bestOut);
      }
    }
  }
}

function nearestWaypointIdx(waypoints: Waypoint[], pos: THREE.Vector3): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < waypoints.length; i++) {
    const d = waypoints[i].position.distanceToSquared(pos);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

function computeReachableWaypoints(waypoints: Waypoint[], startIdx: number): Set<number> {
  const visited = new Set<number>();
  if (waypoints.length === 0 || startIdx < 0 || startIdx >= waypoints.length) return visited;
  const queue: number[] = [startIdx];
  visited.add(startIdx);
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const wp = waypoints[cur];
    for (const n of wp.neighbors) {
      if (!visited.has(n)) {
        visited.add(n);
        queue.push(n);
      }
    }
    if (wp.jumpPadTarget !== undefined && !visited.has(wp.jumpPadTarget)) {
      visited.add(wp.jumpPadTarget);
      queue.push(wp.jumpPadTarget);
    }
  }
  return visited;
}

/**
 * Playability Invariant Validator:
 * Verifies waypoint reachability across all critical objectives, spawns, and jump-pad arcs.
 */
function validateLevelPlayability(level: LevelData): boolean {
  if (level.waypoints.length === 0 || level.spawns.length === 0) return false;

  const startWp = nearestWaypointIdx(level.waypoints, level.spawns[0].position);
  const reachable = computeReachableWaypoints(level.waypoints, startWp);

  // 1. All spawns must be mutually connected to the arena graph
  for (const sp of level.spawns) {
    const spWp = nearestWaypointIdx(level.waypoints, sp.position);
    if (!reachable.has(spWp)) return false;
  }

  // 2. Mode-specific objective reachability
  if (level.mode === 'gauntlet' && level.extractionPos) {
    const exWp = nearestWaypointIdx(level.waypoints, level.extractionPos);
    if (!reachable.has(exWp)) return false;
  }
  if (level.mode === 'ctf' && level.redFlagPos && level.blueFlagPos) {
    const redWp = nearestWaypointIdx(level.waypoints, level.redFlagPos);
    const blueWp = nearestWaypointIdx(level.waypoints, level.blueFlagPos);
    if (!reachable.has(redWp) || !reachable.has(blueWp)) return false;
  }

  // 3. Ensure majority of waypoints (>= 85%) are reachable (no isolated islands)
  if (reachable.size < Math.floor(level.waypoints.length * 0.85)) {
    return false;
  }

  return true;
}

class LevelBuilder {
  public blocks: AABB[] = [];
  public jumpPads: JumpPad[] = [];
  public teleporters: LevelData['teleporters'] = [];
  public pickups: PickupNode[] = [];
  public waypoints: Waypoint[] = [];
  public spawns: SpawnPoint[] = [];
  public hazardPits: HazardPit[] = [];
  public props: ArenaProp[] = [];
  public exclusions: ExclusionZone[] = [];

  addProp(kind: ArenaPropKind, x: number, y: number, z: number, rotY = 0, sx = 1, sy = 1, sz = 1) {
    this.props.push({
      kind,
      position: new THREE.Vector3(x, y, z),
      rotationY: rotY,
      scale: sx !== 1 || sy !== 1 || sz !== 1 ? new THREE.Vector3(sx, sy, sz) : undefined,
    });
  }

  addLavaPit(id: string, minX: number, maxX: number, minZ: number, maxZ: number, lavaY: number) {
    this.hazardPits.push({ id, minX, maxX, minZ, maxZ, lavaY });
    const w = maxX - minX;
    const d = maxZ - minZ;
    addBox(this.blocks, (minX + maxX) / 2, lavaY - 0.8, (minZ + maxZ) / 2, w + 1.2, 0.8, d + 1.2, 'steel');
    this.exclusions.push({ x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, r: Math.max(w, d) * 0.5 + 1.5 });
  }

  addWp(x: number, y: number, z: number, isJumpPad = false): number {
    const id = this.waypoints.length;
    this.waypoints.push({ id, position: new THREE.Vector3(x, y, z), neighbors: [], isJumpPad });
    return id;
  }

  addPickup(x: number, y: number, z: number, kind: PickupKind) {
    this.pickups.push({
      id: `pk_${this.pickups.length}`,
      position: new THREE.Vector3(x, y + 0.9, z),
      kind,
      respawnTime: kind === 'overcharge' || kind === 'velocity' ? 25 : 12,
      cooldown: 0,
    });
    this.addProp('powerup_pod', x, y, z);
    this.exclusions.push({ x, z, r: 3.2 });
  }

  addSpawn(x: number, y: number, z: number, yaw: number, team: Team = 'none') {
    this.spawns.push({ position: new THREE.Vector3(x, y, z), yaw, team });
    this.exclusions.push({ x, z, r: 3.8 });
  }

  addTeleporter(id: string, pos: THREE.Vector3, dest: THREE.Vector3, color: number, radius = 2.2) {
    this.teleporters.push({ id, position: pos, destination: dest, radius, color });
    this.exclusions.push({ x: pos.x, z: pos.z, r: 3.8 });
    this.exclusions.push({ x: dest.x, z: dest.z, r: 3.8 });
  }

  addJumpPad(id: string, origin: THREE.Vector3, target: THREE.Vector3, minApexClearance: number, radius = 2.2): JumpPad {
    const jp = createValidatedJumpPad(id, origin, target, minApexClearance, this.blocks, radius);
    this.jumpPads.push(jp);
    this.exclusions.push({ x: origin.x, z: origin.z, r: 3.5 });
    this.exclusions.push({ x: target.x, z: target.z, r: 3.5 });
    return jp;
  }

  scatterCover(rng: SeededRNG, count: number, minX: number, maxX: number, minZ: number, maxZ: number, yBase = 0) {
    let placed = 0;
    let attempts = 0;
    while (placed < count && attempts < count * 8) {
      attempts++;
      const px = rng.range(minX, maxX);
      const pz = rng.range(minZ, maxZ);
      if (!isClearOfJumpArcs(px, pz, this.jumpPads, 6.0)) continue;
      if (!isClearOfExclusions(px, pz, this.exclusions, 2.2)) continue;
      if (rng.chance(0.45)) {
        // Sloped industrial bunker barricade
        const rot = rng.int(0, 3) * (Math.PI / 2);
        addBox(this.blocks, px, yBase, pz, rot % Math.PI === 0 ? 3.2 : 1.2, 1.45, rot % Math.PI === 0 ? 1.2 : 3.2, 'hazard');
        this.addProp('bunker_barricade', px, yBase, pz, rot);
      } else if (rng.chance(0.3)) {
        addBox(this.blocks, px, yBase, pz, 1.8, 5.2, 1.8, 'conduit');
        this.addProp('energy_pylon', px, yBase, pz);
      } else {
        addBox(this.blocks, px, yBase, pz, 3.0, rng.range(3.2, 5.4), 3.0, rng.chance(0.5) ? 'trim' : 'steel');
      }
      this.exclusions.push({ x: px, z: pz, r: 3.5 });
      placed++;
    }
  }
}

// =========================================================================
// 1. CAPTURE THE FLAG — 3 Point-Mirrored Fortress Archetypes
// =========================================================================
function buildCTFLevel(rng: SeededRNG, seedStr: string, stageNumber: number): LevelData {
  const b = new LevelBuilder();
  const halfLen = 84;
  const archetype = rng.pick(['bridge_viaducts', 'sky_spire_crossing', 'split_reactor'] as const);

  // Mid-field construction (point-mirrored around (0, 0) for 100% Red/Blue fairness)
  if (archetype === 'bridge_viaducts') {
    addBox(b.blocks, 0, -1, 0, 20, 1, 88, 'floor');
    for (const sx of [-9.2, 9.2]) {
      addBox(b.blocks, sx, 0, -20, 1.2, 1.3, 28, 'hazard');
      addBox(b.blocks, sx, 0, 20, 1.2, 1.3, 28, 'hazard');
    }
    // Symmetric cover bunkers on central bridge
    const coverOff = rng.range(4.2, 6.2);
    const coverZ = rng.range(14, 22);
    addBox(b.blocks, -coverOff, 0, -coverZ, 3.2, 1.5, 1.4, 'trim');
    b.addProp('bunker_barricade', -coverOff, 0, -coverZ, 0);
    addBox(b.blocks, coverOff, 0, coverZ, 3.2, 1.5, 1.4, 'trim');
    b.addProp('bunker_barricade', coverOff, 0, coverZ, Math.PI);

    addBox(b.blocks, 0, 0, 0, 6, 1.1, 6, 'conduit');
    b.addPickup(0, 1.1, 0, 'overcharge');
    b.addWp(0, 1.0, 0);
    b.addWp(0, 0.5, -24);
    b.addWp(0, 0.5, 24);

    for (const side of [-1, 1]) {
      const fx = side * 30;
      addBox(b.blocks, fx, -4, 0, 11, 1, 108, 'grate');
      addBox(b.blocks, fx + side * 6.0, -3, 0, 1.5, 14, 108, 'steel');
      addBox(b.blocks, side * 17, -0.8, 0, 15, 0.8, 5, 'grate');
      b.addProp('bridge_truss', side * 17, 0, 0, Math.PI / 2, 0.9, 0.9, 1.5);
      b.addWp(fx, -2.5, 0);
      b.addWp(fx, -2.5, -30);
      b.addWp(fx, -2.5, 30);
      b.addPickup(fx, -3, 0, side === -1 ? 'armor' : 'velocity');
    }

    b.addLavaPit('lava_ctf_l', -24.5, -10.0, -42, 42, -4.5);
    b.addLavaPit('lava_ctf_r', 10.0, 24.5, -42, 42, -4.5);
    b.addProp('brutalist_arch', 0, 0, -36, 0, 1.65, 1.2, 1.1);
    b.addProp('brutalist_arch', 0, 0, 36, 0, 1.65, 1.2, 1.1);
  } else if (archetype === 'sky_spire_crossing') {
    // Lower armored bridge + Upper Sky-Spire Deck (Y=6.2) over twin lava canyons
    addBox(b.blocks, 0, -1, 0, 14, 1, 88, 'floor');
    addBox(b.blocks, 0, 0, 0, 12, 5.6, 16, 'trim');
    addBox(b.blocks, 0, 5.6, 0, 14, 0.6, 18, 'grate');
    b.addProp('tower_crown', 0, 4.4, 0, 0, 1.15, 0.75, 1.45);
    b.addPickup(0, 6.2, 0, 'overcharge');
    const midTopWp = b.addWp(0, 6.7, 0);
    b.addWp(0, 0.5, -24);
    b.addWp(0, 0.5, 24);

    // Side viaducts + central cross-truss
    for (const side of [-1, 1]) {
      const fx = side * 29;
      addBox(b.blocks, fx, -4, 0, 11, 1, 108, 'grate');
      addBox(b.blocks, fx + side * 6.0, -3, 0, 1.5, 14, 108, 'steel');
      addBox(b.blocks, side * 16.5, -0.8, 0, 15, 0.8, 5.5, 'grate');
      b.addProp('bridge_truss', side * 16.5, 0, 0, Math.PI / 2, 1.0, 1.0, 1.5);
      b.addWp(fx, -2.5, 0);
      b.addWp(fx, -2.5, -30);
      b.addWp(fx, -2.5, 30);
      b.addPickup(fx, -3, 0, side === -1 ? 'armor' : 'velocity');

      // Jump pads launching from mid-field up onto the Sky-Spire Overcharge deck!
      const jpO = new THREE.Vector3(0, 0.1, side * 20);
      const jpT = new THREE.Vector3(0, 6.5, side * 4);
      b.addJumpPad(`jp_ctf_sky_${side}`, jpO, jpT, 3.2, 2.2);
      const jw = b.addWp(jpO.x, 0.5, jpO.z, true);
      b.waypoints[jw].neighbors.push(midTopWp);
      b.waypoints[jw].jumpPadTarget = midTopWp;
    }

    b.addLavaPit('lava_sky_l', -23.5, -7.2, -42, 42, -4.5);
    b.addLavaPit('lava_sky_r', 7.2, 23.5, -42, 42, -4.5);
  } else {
    // split_reactor: Twin parallel 13m-wide mid-lanes divided by central energy_pylon reactor monolith
    for (const side of [-1, 1]) {
      addBox(b.blocks, side * 15, -1, 0, 13, 1, 88, 'floor');
      addBox(b.blocks, side * 30, -4, 0, 10, 1, 108, 'grate');
      addBox(b.blocks, side * 35.5, -3, 0, 1.5, 14, 108, 'steel');
      addBox(b.blocks, side * 22.5, -0.8, 0, 7, 0.8, 6, 'grate');
      b.addWp(side * 15, 0.5, 0);
      b.addWp(side * 15, 0.5, -26);
      b.addWp(side * 15, 0.5, 26);
      b.addWp(side * 30, -2.5, 0);
      b.addWp(side * 30, -2.5, -30);
      b.addWp(side * 30, -2.5, 30);
      b.addPickup(side * 30, -3, 0, side === -1 ? 'armor' : 'velocity');
    }
    // Central Reactor Monolith (Y=0..5.6) + cross-bridge deck
    addBox(b.blocks, 0, 0, 0, 10, 5.2, 24, 'conduit');
    addBox(b.blocks, 0, 5.2, 0, 14, 0.6, 26, 'grate');
    b.addProp('energy_pylon', 0, 5.8, -8);
    b.addProp('energy_pylon', 0, 5.8, 8);
    b.addPickup(0, 5.8, 0, 'overcharge');
    const reactWp = b.addWp(0, 6.2, 0);
    for (const dir of [-1, 1]) {
      const jpO = new THREE.Vector3(-dir * 15, 0.1, dir * 16);
      const jpT = new THREE.Vector3(0, 6.1, dir * 4);
      b.addJumpPad(`jp_ctf_react_${dir}`, jpO, jpT, 3.2, 2.2);
      const jw = b.addWp(jpO.x, 0.5, jpO.z, true);
      b.waypoints[jw].neighbors.push(reactWp);
      b.waypoints[jw].jumpPadTarget = reactWp;
    }
    b.addLavaPit('lava_react_n', -8.0, 8.0, -42, -13, -4.5);
    b.addLavaPit('lava_react_s', -8.0, 8.0, 13, 42, -4.5);
  }

  b.addProp('pipes_cluster', -24.2, -3.0, -14, Math.PI / 2, 1.2, 1.2, 1.2);
  b.addProp('pipes_cluster', 24.2, -3.0, 14, -Math.PI / 2, 1.2, 1.2, 1.2);
  b.addProp('wall_sconce', -8.6, 3.2, -20, Math.PI / 2);
  b.addProp('wall_sconce', 8.6, 3.2, 20, -Math.PI / 2);

  // Mirrored Red (-1) & Blue (+1) Fortress Keeps (bz = +-64)
  for (const dir of [-1, 1]) {
    const team: Team = dir === -1 ? 'red' : 'blue';
    const mat: AABB['material'] = dir === -1 ? 'red' : 'blue';
    const bz = dir * 64;

    addBox(b.blocks, 0, -1, bz, 58, 1, 40, 'floor');
    addBox(b.blocks, 0, 0, bz + dir * 20, 62, 18, 2, mat);
    addBox(b.blocks, -30, 0, bz, 2, 18, 40, mat);
    addBox(b.blocks, 30, 0, bz, 2, 18, 40, mat);

    // Rear Sniper Keep (Y=6.8)
    addBox(b.blocks, 0, 0, bz + dir * 12, 22, 6.2, 12, mat);
    addBox(b.blocks, 0, 6.2, bz + dir * 12, 24, 0.8, 14, 'trim');
    b.addProp('tower_crown', 0, 5.25, bz + dir * 12, 0, 1.85, 0.95, 1.05);
    b.addProp('brutalist_arch', -30, -3, bz - dir * 32, 0, 1.15, 1.1, 1.0);
    b.addProp('brutalist_arch', 30, -3, bz - dir * 32, 0, 1.15, 1.1, 1.0);
    b.addProp('wall_sconce', -28.5, 4.2, bz, Math.PI / 2);
    b.addProp('wall_sconce', 28.5, 4.2, bz, -Math.PI / 2);

    // Stairs from flank viaducts up to courtyard + inner stairs onto Sniper Keep
    addSteps(b.blocks, -30, -3, bz - dir * 32, 0, dir, 7, 8, 1.6, 3, 'grate');
    addSteps(b.blocks, 30, -3, bz - dir * 32, 0, dir, 7, 8, 1.6, 3, 'grate');
    addSteps(b.blocks, -21, 0, bz + dir * 10, 1, 0, 8, 5.5, 1.2, 6.8, 'grate');
    addSteps(b.blocks, 21, 0, bz + dir * 10, -1, 0, 8, 5.5, 1.2, 6.8, 'grate');

    for (const s of [-1, 1]) {
      const jpOrigin = new THREE.Vector3(s * 18, 0.1, bz - dir * 6);
      const jpTarget = new THREE.Vector3(s * 5, 7.1, bz + dir * 11);
      b.addJumpPad(`jp_ctf_${team}_${s}`, jpOrigin, jpTarget, 3.6, 2.3);
      const jpWp = b.addWp(jpOrigin.x, 0.5, jpOrigin.z, true);
      const topWp = b.addWp(jpTarget.x, 7.4, jpTarget.z);
      b.waypoints[jpWp].neighbors.push(topWp);
      b.waypoints[jpWp].jumpPadTarget = topWp;
    }

    // Optional symmetric base-to-flank teleporter on sky_spire / split_reactor
    if (archetype !== 'bridge_viaducts') {
      b.addTeleporter(
        `tp_ctf_${team}`,
        new THREE.Vector3(dir * -24, 0.2, bz - dir * 14),
        new THREE.Vector3(dir * -29, -2.2, dir * -24),
        dir === -1 ? 0xff5a1f : 0x00e5ff
      );
    }

    b.addWp(0, 0.5, bz - dir * 8);
    b.addWp(-16, 0.5, bz);
    b.addWp(16, 0.5, bz);
    b.addPickup(-18, 0, bz + dir * 10, 'health');
    b.addPickup(18, 0, bz + dir * 10, 'ammo');
    b.addPickup(0, 7.0, bz + dir * 12, 'armor');

    b.exclusions.push({ x: 0, z: bz, r: 5.0 }); // Flag pedestal
    b.addSpawn(-10, 1.2, bz + dir * 3, dir === -1 ? Math.PI : 0, team);
    b.addSpawn(10, 1.2, bz + dir * 3, dir === -1 ? Math.PI : 0, team);
    b.addSpawn(0, 1.2, bz - dir * 7, dir === -1 ? Math.PI : 0, team);
  }

  buildWaypointGraph(b.waypoints, b.teleporters, 28);

  return {
    seed: seedStr,
    mode: 'ctf',
    stageNumber,
    blocks: b.blocks,
    jumpPads: b.jumpPads,
    teleporters: b.teleporters,
    pickups: b.pickups,
    waypoints: b.waypoints,
    spawns: b.spawns,
    hazardPits: b.hazardPits,
    props: b.props,
    redFlagPos: new THREE.Vector3(0, 1.0, -64),
    blueFlagPos: new THREE.Vector3(0, 1.0, 64),
    bounds: { minX: -42, maxX: 42, minZ: -halfLen - 12, maxZ: halfLen + 12, killY: -16 },
  };
}

// =========================================================================
// 2. DEATHMATCH — 4 UT99-Inspired Randomized Arena Archetypes
// =========================================================================
function buildDeathmatchLevel(rng: SeededRNG, seedStr: string, stageNumber: number): LevelData {
  const b = new LevelBuilder();
  const arenaR = 56;
  const archetype = rng.pick(['crucible_spire', 'twin_tower_chasm', 'sunken_foundry', 'reactor_atrium'] as const);

  // Outer 22m tall brutalist fortress walls (open sky above!)
  addBox(b.blocks, 0, 0, -arenaR, arenaR * 2 + 4, 22, 2.5, 'steel');
  addBox(b.blocks, 0, 0, arenaR, arenaR * 2 + 4, 22, 2.5, 'steel');
  addBox(b.blocks, -arenaR, 0, 0, 2.5, 22, arenaR * 2, 'steel');
  addBox(b.blocks, arenaR, 0, 0, 2.5, 22, arenaR * 2, 'steel');
  b.addProp('pipes_cluster', -53.8, 1.0, -14, Math.PI / 2, 1.3, 1.4, 1.3);
  b.addProp('pipes_cluster', 53.8, 1.0, 14, -Math.PI / 2, 1.3, 1.4, 1.3);
  b.addProp('wall_sconce', 0, 4.2, -54.0, 0);
  b.addProp('wall_sconce', 0, 4.2, 54.0, Math.PI);
  b.addProp('wall_sconce', -54.0, 4.2, 0, Math.PI / 2);
  b.addProp('wall_sconce', 54.0, 4.2, 0, -Math.PI / 2);

  if (archetype === 'crucible_spire') {
    addBox(b.blocks, 0, -1, -35.5, 112, 1, 41, 'floor');
    addBox(b.blocks, 0, -1, 35.5, 112, 1, 41, 'floor');
    addBox(b.blocks, -38, -1, 0, 36, 1, 30, 'floor');
    addBox(b.blocks, 38, -1, 0, 36, 1, 30, 'floor');
    addBox(b.blocks, 0, -1, 0, 28, 1, 30, 'floor');

    b.addLavaPit('lava_dm_l', -20, -14, -15, 15, -2.2);
    b.addLavaPit('lava_dm_r', 14, 20, -15, 15, -2.2);
    for (const bz of [-8, 0, 8]) {
      addBox(b.blocks, -17, -0.8, bz, 7, 0.8, 4.0, 'grate');
      addBox(b.blocks, 17, -0.8, bz, 7, 0.8, 4.0, 'grate');
    }

    // Central 3-Tier Spire
    addBox(b.blocks, 0, 0, 0, 16, 5.5, 16, 'trim');
    addBox(b.blocks, 0, 5.5, 0, 20, 0.8, 20, 'grate');
    addBox(b.blocks, 0, 6.3, 0, 7.5, 4.7, 7.5, 'conduit');
    addBox(b.blocks, 0, 11.0, 0, 10.5, 0.7, 10.5, 'trim');
    b.addProp('tower_crown', 0, 9.95, 0, 0, 0.86, 0.82, 0.86);
    b.addProp('brutalist_arch', 0, 0, -24, 0, 1.35, 1.15, 1.0);
    b.addProp('brutalist_arch', 0, 0, 24, 0, 1.35, 1.15, 1.0);
    b.addPickup(0, 11.7, 0, 'overcharge');
    const centerMidWp = b.addWp(0, 6.8, 7.2);
    const centerCrownWp = b.addWp(0, 12.1, 0);
    b.waypoints[centerMidWp].neighbors.push(b.addWp(0, 6.8, -7.2));

    const corners: [number, number][] = [[-36, -36], [36, -36], [-36, 36], [36, 36]];
    for (let i = 0; i < corners.length; i++) {
      const [cx, cz] = corners[i];
      const sz = Math.sign(cz);
      addBox(b.blocks, cx, 0, cz, 16, 4.9, 16, 'steel');
      addBox(b.blocks, cx, 4.9, cz, 17, 0.6, 17, 'hazard');
      b.addProp('tower_crown', cx, 3.75, cz, 0, 1.38, 0.85, 1.38);
      addSteps(b.blocks, cx, 0, cz + sz * 17.8, 0, -sz, 7, 5.5, 1.4, 5.5, 'grate');
      b.addPickup(cx, 5.5, cz, i % 2 === 0 ? 'armor' : 'health');
      b.addPickup(cx * 0.5, 0, cz * 0.92, 'ammo');
      b.addWp(cx * 0.5, 0.5, cz * 0.5);
      b.addWp(cx, 6.0, cz);
      b.addSpawn(cx * 0.88, 1.2, cz * 0.25, Math.atan2(cx * 0.88, cz * 0.25));
    }

    for (const sideX of [-36, 36]) {
      addBox(b.blocks, sideX, 4.9, 0, 6.0, 0.6, 56, 'grate');
      b.addProp('catwalk_gantry', sideX, 5.5, -14, 0, 1.5, 1.0, 3.5);
      b.addProp('catwalk_gantry', sideX, 5.5, 14, 0, 1.5, 1.0, 3.5);
    }
    for (const sideZ of [-36, 36]) {
      addBox(b.blocks, 0, 4.9, sideZ, 56, 0.6, 6.0, 'grate');
      b.addProp('catwalk_gantry', -14, 5.5, sideZ, Math.PI / 2, 1.5, 1.0, 3.5);
      b.addProp('catwalk_gantry', 14, 5.5, sideZ, Math.PI / 2, 1.5, 1.0, 3.5);
    }
    for (const dir of [-1, 1]) {
      addBox(b.blocks, 0, 4.9, dir * 21.5, 6.0, 0.6, 23, 'grate');
      b.addProp('catwalk_gantry', 0, 5.5, dir * 21.5, 0, 1.5, 1.0, 2.85);
      addBox(b.blocks, dir * 21.5, 4.9, 0, 23, 0.6, 6.0, 'grate');
      b.addProp('catwalk_gantry', dir * 21.5, 5.5, 0, Math.PI / 2, 1.5, 1.0, 2.85);
    }

    b.addTeleporter('tp_1', new THREE.Vector3(-49, 0.2, 0), new THREE.Vector3(36, 6.2, 34), 0x00e5ff);
    b.addTeleporter('tp_2', new THREE.Vector3(49, 0.2, 0), new THREE.Vector3(-36, 6.2, -34), 0xff5a1f);

    for (let i = 0; i < corners.length; i++) {
      const [cx, cz] = corners[i];
      const sx = Math.sign(cx);
      const sz = Math.sign(cz);
      const origin = new THREE.Vector3(sx * 24, 0.1, sz * 24);
      const target = new THREE.Vector3(sx * 33, 5.7, sz * 33);
      b.addJumpPad(`jp_dm_corner_${i}`, origin, target, 3.4, 2.2);
      const jpWp = b.addWp(origin.x, 0.5, origin.z, true);
      const cTopWp = b.addWp(target.x, 6.0, target.z);
      b.waypoints[jpWp].neighbors.push(cTopWp);
      b.waypoints[jpWp].jumpPadTarget = cTopWp;
    }
    for (const dir of [-1, 1]) {
      const origin = new THREE.Vector3(dir * 11, 0.1, dir * 24);
      const target = new THREE.Vector3(dir * 6.5, 6.5, dir * 7.2);
      b.addJumpPad(`jp_dm_mid_${dir}`, origin, target, 3.6, 2.3);
      const jpWp = b.addWp(origin.x, 0.5, origin.z, true);
      b.waypoints[jpWp].neighbors.push(centerMidWp);
      b.waypoints[jpWp].jumpPadTarget = centerMidWp;
    }
    for (const side of [-1, 1]) {
      const origin = new THREE.Vector3(side * 7.5, 6.4, 0);
      const target = new THREE.Vector3(side * 1.5, 11.9, 0);
      b.addJumpPad(`jp_dm_crown_${side}`, origin, target, 2.8, 1.9);
      const jpWp = b.addWp(origin.x, 6.8, origin.z, true);
      b.waypoints[jpWp].neighbors.push(centerCrownWp);
      b.waypoints[jpWp].jumpPadTarget = centerCrownWp;
    }
    b.addWp(0, 0.5, -22);
    b.addWp(0, 0.5, 22);
    b.addWp(-28, 0.5, 0);
    b.addWp(28, 0.5, 0);
    b.addPickup(0, 0, -24, 'velocity');
    b.addSpawn(0, 1.2, -38, Math.PI);
    b.addSpawn(0, 1.2, 38, 0);
    b.scatterCover(rng, 10, -30, 30, -30, 30, 0);
  } else if (archetype === 'twin_tower_chasm') {
    // Twin opposing 3-tier sky towers (x = +-33) separated by a central molten chasm (x in [-12, 12])
    addBox(b.blocks, -33, -1, 0, 44, 1, 110, 'floor');
    addBox(b.blocks, 33, -1, 0, 44, 1, 110, 'floor');
    addBox(b.blocks, 0, -1, -46, 26, 1, 18, 'floor');
    addBox(b.blocks, 0, -1, 46, 26, 1, 18, 'floor');
    b.addLavaPit('lava_chasm', -11, 11, -36, 36, -3.0);

    // 2 Ground Truss Bridges + 1 High Sky-Bridge (Y=6.0) spanning the chasm
    const lowZ1 = rng.range(-24, -14);
    const lowZ2 = rng.range(14, 24);
    for (const bz of [lowZ1, lowZ2]) {
      addBox(b.blocks, 0, -0.8, bz, 24, 0.8, 6.5, 'grate');
      b.addProp('bridge_truss', 0, 0, bz, Math.PI / 2, 1.2, 1.0, 2.4);
      b.addWp(0, 0.5, bz);
    }
    // High Sky-Bridge (Y=6.0) with Overcharge in center
    addBox(b.blocks, 0, 5.4, 0, 44, 0.6, 6.5, 'grate');
    b.addProp('bridge_truss', -10, 6.0, 0, Math.PI / 2, 1.2, 1.0, 2.0);
    b.addProp('bridge_truss', 10, 6.0, 0, Math.PI / 2, 1.2, 1.0, 2.0);
    b.addPickup(0, 6.0, 0, 'overcharge');
    const skyMidWp = b.addWp(0, 6.5, 0);

    for (const sx of [-1, 1]) {
      const tx = sx * 32;
      // Tower Base Deck (Y=6.0) & Upper Crown (Y=11.5)
      addBox(b.blocks, tx, 0, 0, 18, 5.4, 24, 'steel');
      addBox(b.blocks, tx, 5.4, 0, 20, 0.6, 26, 'trim');
      addBox(b.blocks, tx + sx * 4, 6.0, 0, 9, 5.0, 12, 'conduit');
      addBox(b.blocks, tx + sx * 4, 11.0, 0, 11, 0.6, 14, 'hazard');
      b.addProp('tower_crown', tx + sx * 4, 9.8, 0, 0, 0.9, 0.8, 1.15);

      // Wide stairs up to Y=6.0 tower deck from north & south
      addSteps(b.blocks, tx, 0, -21, 0, 1, 8, 6.0, 1.2, 6.0, 'grate');
      addSteps(b.blocks, tx, 0, 21, 0, -1, 8, 6.0, 1.2, 6.0, 'grate');

      const deckWp = b.addWp(tx - sx * 5, 6.5, 0);
      const crownWp = b.addWp(tx + sx * 4, 12.1, 0);
      b.addPickup(tx + sx * 4, 11.6, 0, sx === -1 ? 'armor' : 'velocity');
      b.addPickup(tx, 0, -32, 'health');
      b.addPickup(tx, 0, 32, 'ammo');

      // Jump pads: ground -> tower deck, and tower deck -> upper crown
      const jpGroundO = new THREE.Vector3(sx * 16, 0.1, -sx * 16);
      const jpGroundT = new THREE.Vector3(tx - sx * 5, 6.3, 0);
      b.addJumpPad(`jp_twin_deck_${sx}`, jpGroundO, jpGroundT, 3.4, 2.2);
      const jw1 = b.addWp(jpGroundO.x, 0.5, jpGroundO.z, true);
      b.waypoints[jw1].neighbors.push(deckWp);
      b.waypoints[jw1].jumpPadTarget = deckWp;

      const jpCrownO = new THREE.Vector3(tx - sx * 6, 6.1, sx * 8);
      const jpCrownT = new THREE.Vector3(tx + sx * 4, 11.9, 0);
      b.addJumpPad(`jp_twin_crown_${sx}`, jpCrownO, jpCrownT, 2.8, 2.0);
      const jw2 = b.addWp(jpCrownO.x, 6.5, jpCrownO.z, true);
      b.waypoints[jw2].neighbors.push(crownWp);
      b.waypoints[jw2].jumpPadTarget = crownWp;

      b.addWp(tx, 0.5, -34);
      b.addWp(tx, 0.5, 34);
      b.addWp(sx * 16, 0.5, 0);
      b.addSpawn(sx * 44, 1.2, -32, sx * Math.PI * 0.5);
      b.addSpawn(sx * 44, 1.2, 32, sx * Math.PI * 0.5);
      b.addSpawn(0, 1.2, sx * 46, sx === -1 ? 0 : Math.PI);
    }

    b.addTeleporter('tp_twin_1', new THREE.Vector3(-48, 0.2, 0), new THREE.Vector3(32, 6.4, -8), 0x00e5ff);
    b.addTeleporter('tp_twin_2', new THREE.Vector3(48, 0.2, 0), new THREE.Vector3(-32, 6.4, 8), 0xff5a1f);
    b.waypoints[skyMidWp].neighbors.push(b.addWp(-20, 6.5, 0), b.addWp(20, 6.5, 0));
    b.scatterCover(rng, 8, -44, -15, -42, 42, 0);
    b.scatterCover(rng, 8, 15, 44, -42, 42, 0);
  } else if (archetype === 'sunken_foundry') {
    // Deep sunken central magma crucible (Y=-3.5) surrounded by stepped Y=0 main floor and Y=5.5 upper catwalk ring
    addBox(b.blocks, 0, -1, -36, 112, 1, 40, 'floor');
    addBox(b.blocks, 0, -1, 36, 112, 1, 40, 'floor');
    addBox(b.blocks, -36, -1, 0, 40, 1, 32, 'floor');
    addBox(b.blocks, 36, -1, 0, 40, 1, 32, 'floor');
    // Sunken pit walkway at Y=-3.5 around central 10x10 lava pit
    addBox(b.blocks, 0, -4.3, -11, 32, 0.8, 10, 'grate');
    addBox(b.blocks, 0, -4.3, 11, 32, 0.8, 10, 'grate');
    addBox(b.blocks, -11, -4.3, 0, 10, 0.8, 12, 'grate');
    addBox(b.blocks, 11, -4.3, 0, 10, 0.8, 12, 'grate');
    b.addLavaPit('lava_foundry_core', -5.5, 5.5, -5.5, 5.5, -4.8);
    // Walkable cross-bridge over lava core at Y=-3.5 + High Overcharge bridge at Y=5.5
    addBox(b.blocks, 0, -4.3, 0, 12, 0.8, 4.0, 'grate');
    addBox(b.blocks, 0, 4.9, 0, 36, 0.6, 5.5, 'grate');
    b.addProp('bridge_truss', 0, 5.5, 0, Math.PI / 2, 1.1, 1.0, 3.2);
    b.addPickup(0, 5.5, 0, 'overcharge');
    b.addPickup(0, -3.5, 0, 'armor');
    const pitWp = b.addWp(0, -3.0, 11);
    b.addWp(0, -3.0, -11);
    const highBridgeWp = b.addWp(0, 6.0, 0);

    // Stairs descending into sunken pit from N & S
    addSteps(b.blocks, 0, -3.5, 16, 0, 1, 6, 6.0, 1.2, 3.5, 'grate');
    addSteps(b.blocks, 0, -3.5, -16, 0, -1, 6, 6.0, 1.2, 3.5, 'grate');

    // Upper Y=5.5 perimeter catwalk ring + corner balconies
    for (const sideX of [-34, 34]) {
      addBox(b.blocks, sideX, 4.9, 0, 6.0, 0.6, 68, 'grate');
      b.addProp('catwalk_gantry', sideX, 5.5, -16, 0, 1.5, 1.0, 3.5);
      b.addProp('catwalk_gantry', sideX, 5.5, 16, 0, 1.5, 1.0, 3.5);
    }
    for (const sideZ of [-34, 34]) {
      addBox(b.blocks, 0, 4.9, sideZ, 68, 0.6, 6.0, 'grate');
      b.addProp('catwalk_gantry', -16, 5.5, sideZ, Math.PI / 2, 1.5, 1.0, 3.5);
      b.addProp('catwalk_gantry', 16, 5.5, sideZ, Math.PI / 2, 1.5, 1.0, 3.5);
    }
    for (const [cx, cz] of [[-34, -34], [34, -34], [-34, 34], [34, 34]] as [number, number][]) {
      addBox(b.blocks, cx, 0, cz, 14, 4.9, 14, 'steel');
      addBox(b.blocks, cx, 4.9, cz, 15, 0.6, 15, 'hazard');
      b.addProp('tower_crown', cx, 3.75, cz, 0, 1.22, 0.8, 1.22);
      const topWp = b.addWp(cx, 6.0, cz);
      b.addPickup(cx, 5.5, cz, cx * cz > 0 ? 'health' : 'ammo');
      const jpO = new THREE.Vector3(Math.sign(cx) * 22, 0.1, Math.sign(cz) * 22);
      const jpT = new THREE.Vector3(cx - Math.sign(cx) * 3, 5.7, cz - Math.sign(cz) * 3);
      b.addJumpPad(`jp_foundry_${cx}_${cz}`, jpO, jpT, 3.4, 2.2);
      const jw = b.addWp(jpO.x, 0.5, jpO.z, true);
      b.waypoints[jw].neighbors.push(topWp);
      b.waypoints[jw].jumpPadTarget = topWp;
      b.addSpawn(cx * 0.85, 1.2, cz * 0.35, Math.atan2(-cx, -cz));
    }

    // Jump pads out of sunken pit straight up to high Overcharge bridge!
    for (const side of [-1, 1]) {
      const jpO = new THREE.Vector3(side * 11, -3.4, 0);
      const jpT = new THREE.Vector3(side * 3, 5.8, 0);
      b.addJumpPad(`jp_pit_out_${side}`, jpO, jpT, 3.5, 2.2);
      const jw = b.addWp(jpO.x, -3.0, jpO.z, true);
      b.waypoints[jw].neighbors.push(highBridgeWp);
      b.waypoints[jw].jumpPadTarget = highBridgeWp;
      b.waypoints[pitWp].neighbors.push(jw);
    }

    b.addTeleporter('tp_f_1', new THREE.Vector3(-48, 0.2, 0), new THREE.Vector3(34, 6.0, 32), 0x00e5ff);
    b.addTeleporter('tp_f_2', new THREE.Vector3(48, 0.2, 0), new THREE.Vector3(-34, 6.0, -32), 0xff5a1f);
    b.addWp(0, 0.5, 24);
    b.addWp(0, 0.5, -24);
    b.addWp(-24, 0.5, 0);
    b.addWp(24, 0.5, 0);
    b.addPickup(0, 0, -28, 'velocity');
    b.addSpawn(0, 1.2, -42, Math.PI);
    b.addSpawn(0, 1.2, 42, 0);
    b.scatterCover(rng, 10, -42, 42, -42, 42, 0);
  } else {
    // reactor_atrium: Central reactor monolith + inner Y=4.8 elevated ring + 4 alcove teleporters
    addBox(b.blocks, 0, -1, 0, 112, 1, 112, 'floor');
    addBox(b.blocks, 0, 0, 0, 12, 9.6, 12, 'conduit');
    addBox(b.blocks, 0, 9.6, 0, 14, 0.8, 14, 'trim');
    b.addProp('tower_crown', 0, 8.5, 0, 0, 1.15, 0.8, 1.15);
    b.addProp('energy_pylon', 0, 10.4, 0);
    b.addPickup(0, 10.4, 0, 'overcharge');
    const reactCrownWp = b.addWp(0, 10.8, 0);

    // Inner elevated ring at radius ~22 (Y=4.8)
    for (const sideX of [-22, 22]) {
      addBox(b.blocks, sideX, 4.2, 0, 7.0, 0.6, 44, 'grate');
      b.addProp('catwalk_gantry', sideX, 4.8, -10, 0, 1.6, 1.0, 2.5);
      b.addProp('catwalk_gantry', sideX, 4.8, 10, 0, 1.6, 1.0, 2.5);
    }
    for (const sideZ of [-22, 22]) {
      addBox(b.blocks, 0, 4.2, sideZ, 44, 0.6, 7.0, 'grate');
      b.addProp('catwalk_gantry', -10, 4.8, sideZ, Math.PI / 2, 1.6, 1.0, 2.5);
      b.addProp('catwalk_gantry', 10, 4.8, sideZ, Math.PI / 2, 1.6, 1.0, 2.5);
    }

    // 4 Cardinal ramps/stairs up to the inner ring + 4 Jump Pads from inner ring onto Reactor Crown
    addSteps(b.blocks, 0, 0, -33, 0, 1, 7, 6.0, 1.2, 4.8, 'grate');
    addSteps(b.blocks, 0, 0, 33, 0, -1, 7, 6.0, 1.2, 4.8, 'grate');
    addSteps(b.blocks, -33, 0, 0, 1, 0, 7, 6.0, 1.2, 4.8, 'grate');
    addSteps(b.blocks, 33, 0, 0, -1, 0, 7, 6.0, 1.2, 4.8, 'grate');

    for (const [sx, sz] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as [number, number][]) {
      const rx = sx * 22;
      const rz = sz * 22;
      const ringWp = b.addWp(rx, 5.2, rz);
      const jpO = new THREE.Vector3(sx * 19, 4.9, sz * 19);
      const jpT = new THREE.Vector3(sx * 4, 10.6, sz * 4);
      b.addJumpPad(`jp_react_${sx}_${sz}`, jpO, jpT, 3.2, 2.0);
      const jw = b.addWp(jpO.x, 5.2, jpO.z, true);
      b.waypoints[jw].neighbors.push(reactCrownWp);
      b.waypoints[jw].jumpPadTarget = reactCrownWp;
      b.waypoints[ringWp].neighbors.push(jw);
    }

    const alcoves: [number, number][] = [[-40, -40], [40, -40], [-40, 40], [40, 40]];
    for (let i = 0; i < alcoves.length; i++) {
      const [ax, az] = alcoves[i];
      b.addProp('brutalist_arch', ax * 0.75, 0, az * 0.75, Math.atan2(-ax, -az), 1.1, 1.0, 1.0);
      b.addPickup(ax, 0, az, i % 2 === 0 ? 'armor' : 'health');
      b.addWp(ax, 0.5, az);
      b.addSpawn(ax * 0.85, 1.2, az * 0.45, Math.atan2(-ax, -az));
    }
    b.addTeleporter('tp_r_1', new THREE.Vector3(-46, 0.2, -46), new THREE.Vector3(22, 5.2, 22), 0x00e5ff);
    b.addTeleporter('tp_r_2', new THREE.Vector3(46, 0.2, 46), new THREE.Vector3(-22, 5.2, -22), 0xff5a1f);
    b.addPickup(0, 0, -14, 'velocity');
    b.addPickup(0, 0, 14, 'ammo');
    b.addWp(0, 0.5, -14);
    b.addWp(0, 0.5, 14);
    b.addWp(-14, 0.5, 0);
    b.addWp(14, 0.5, 0);
    b.scatterCover(rng, 12, -40, 40, -40, 40, 0);
  }

  buildWaypointGraph(b.waypoints, b.teleporters, 26);

  return {
    seed: seedStr,
    mode: 'deathmatch',
    stageNumber,
    blocks: b.blocks,
    jumpPads: b.jumpPads,
    teleporters: b.teleporters,
    pickups: b.pickups,
    waypoints: b.waypoints,
    spawns: b.spawns,
    hazardPits: b.hazardPits,
    props: b.props,
    bounds: { minX: -arenaR, maxX: arenaR, minZ: -arenaR, maxZ: arenaR, killY: -14 },
  };
}

// =========================================================================
// 3. GAUNTLET — Multi-Directional & Stepped-Elevation Forge Hubs
// =========================================================================
function buildGauntletLevel(rng: SeededRNG, seedStr: string, stageNumber: number): LevelData {
  const b = new LevelBuilder();
  const numHubs = 3 + Math.min(2, Math.floor((stageNumber - 1) / 2));

  let curX = 0;
  let curY = 0;
  let curZ = 0;
  // Direction vectors: 0 = North (0, -1), 1 = West (-1, 0), 2 = East (1, 0)
  // Never go South (+Z) so hubs never backtrack or overlap!
  let prevDir: 'N' | 'W' | 'E' = 'N';
  let minBX = -55;
  let maxBX = 55;
  let minBZ = -60;
  let maxBZ = 45;

  let lastCenterX = 0;
  let lastCenterZ = 0;
  let lastHubD = 38;

  for (let h = 0; h < numHubs; h++) {
    const hubW = rng.int(38, 46);
    const hubD = rng.int(36, 44);
    const roomType = rng.pick(['lava_trench', 'spire_chamber', 'split_catwalk'] as const);
    const platSide = h % 2 === 0 ? -1 : 1;

    minBX = Math.min(minBX, curX - hubW / 2 - 15);
    maxBX = Math.max(maxBX, curX + hubW / 2 + 15);
    minBZ = Math.min(minBZ, curZ - hubD / 2 - 20);
    maxBZ = Math.max(maxBZ, curZ + hubD / 2 + 20);

    // Tall 18m brutalist outer fortress walls (open skybox above)
    // Entry doorway is on the side we entered from (`prevDir` opposite)
    const entrySide = h === 0 ? 'NONE' : prevDir === 'N' ? 'S' : prevDir === 'W' ? 'E' : 'W';

    // Choose exit direction for h < numHubs - 1 (always N, or W/E L-turn if we came from N)
    let nextDir: 'N' | 'W' | 'E' = 'N';
    if (h < numHubs - 1) {
      if (prevDir === 'N' && h > 0) {
        nextDir = rng.pick(['N', 'W', 'E'] as const);
      } else {
        nextDir = 'N';
      }
    }
    const exitSide = h === numHubs - 1 ? 'NONE' : nextDir;

    // Build perimeter walls leaving 12m doorways for entrySide and exitSide
    const buildWallWithDoor = (side: 'N' | 'S' | 'W' | 'E', hasDoor: boolean) => {
      const doorW = 12;
      if (side === 'N' || side === 'S') {
        const wz = curZ + (side === 'S' ? hubD / 2 : -hubD / 2);
        if (!hasDoor) {
          addBox(b.blocks, curX, curY, wz, hubW + 2, 18, 2.0, side === 'N' && h === numHubs - 1 ? 'conduit' : 'trim');
        } else {
          const wingW = (hubW - doorW) / 2;
          addBox(b.blocks, curX - doorW / 2 - wingW / 2, curY, wz, wingW, 18, 2.0, 'steel');
          addBox(b.blocks, curX + doorW / 2 + wingW / 2, curY, wz, wingW, 18, 2.0, 'steel');
          b.addProp('brutalist_arch', curX, curY, wz, 0, 1.35, 1.15, 1.0);
        }
      } else {
        const wx = curX + (side === 'E' ? hubW / 2 : -hubW / 2);
        if (!hasDoor) {
          addBox(b.blocks, wx, curY, curZ, 2.0, 18, hubD, 'steel');
        } else {
          const wingD = (hubD - doorW) / 2;
          addBox(b.blocks, wx, curY, curZ - doorW / 2 - wingD / 2, 2.0, 18, wingD, 'steel');
          addBox(b.blocks, wx, curY, curZ + doorW / 2 + wingD / 2, 2.0, 18, wingD, 'steel');
          b.addProp('brutalist_arch', wx, curY, curZ, Math.PI / 2, 1.35, 1.15, 1.0);
        }
      }
    };

    buildWallWithDoor('N', exitSide === 'N');
    buildWallWithDoor('S', entrySide === 'S');
    buildWallWithDoor('W', entrySide === 'W' || exitSide === 'W');
    buildWallWithDoor('E', entrySide === 'E' || exitSide === 'E');

    if (h === 0) {
      b.addSpawn(curX, curY + 1.2, curZ + hubD * 0.3, 0);
    }

    // Room Floor & Verticality by Forge Hub roomType
    if (roomType === 'lava_trench') {
      const lavaSide = -platSide;
      const sideW = hubW / 2 - 6.5;
      addBox(b.blocks, curX + platSide * (hubW / 4 - 3.25), curY - 1, curZ, hubW / 2 + 6.5, 1, hubD, 'floor');
      const pitZ0 = curZ - 7.5;
      const pitZ1 = curZ + 7.5;
      const southD = curZ + hubD / 2 - pitZ1;
      const northD = pitZ0 - (curZ - hubD / 2);
      const wingCX = curX + lavaSide * (6.5 + sideW / 2);
      addBox(b.blocks, wingCX, curY - 1, pitZ1 + southD / 2, sideW, 1, southD, 'floor');
      addBox(b.blocks, wingCX, curY - 1, curZ - hubD / 2 + northD / 2, sideW, 1, northD, 'floor');
      const pMinX = lavaSide > 0 ? curX + 6.5 : curX - hubW / 2 + 1.2;
      const pMaxX = lavaSide > 0 ? curX + hubW / 2 - 1.2 : curX - 6.5;
      b.addLavaPit(`lava_g_${h}`, pMinX, pMaxX, pitZ0, pitZ1, curY - 1.8);
      addBox(b.blocks, wingCX, curY - 0.8, curZ - 3.6, sideW + 0.8, 0.8, 3.2, 'grate');
      addBox(b.blocks, wingCX, curY - 0.8, curZ + 3.6, sideW + 0.8, 0.8, 3.2, 'grate');

      const platX = curX + platSide * (hubW * 0.25);
      const platH = 4.8;
      addBox(b.blocks, platX, curY, curZ, 12, platH, 14, 'trim');
      addBox(b.blocks, platX, curY + platH, curZ, 13, 0.6, 15, 'grate');
      b.addProp('tower_crown', platX, curY + platH - 1.65, curZ, 0, 1.08, 0.8, 1.24);
      addSteps(b.blocks, platX, curY, curZ + 15.4, 0, -1, 7, 5, 1.2, platH + 0.6, 'grate');

      const jpO = new THREE.Vector3(curX - platSide * 2.5, curY + 0.1, curZ + 9);
      const jpT = new THREE.Vector3(platX, curY + platH + 0.8, curZ);
      b.addJumpPad(`jp_g_${h}`, jpO, jpT, 3.4, 2.2);
      const floorWp = b.addWp(curX, curY + 0.5, curZ);
      const platWp = b.addWp(platX, curY + platH + 1.2, curZ);
      const jpWp = b.addWp(jpO.x, curY + 0.5, jpO.z, true);
      b.waypoints[jpWp].neighbors.push(platWp);
      b.waypoints[jpWp].jumpPadTarget = platWp;
      b.waypoints[floorWp].neighbors.push(jpWp);
      b.addPickup(platX, curY + platH + 0.6, curZ, h === 1 ? 'overcharge' : 'armor');
      b.addPickup(curX - platSide * 3, curY, curZ - 5, h % 2 === 0 ? 'health' : 'ammo');
    } else if (roomType === 'spire_chamber') {
      addBox(b.blocks, curX, curY - 1, curZ, hubW, 1, hubD, 'floor');
      const platH = 5.0;
      addBox(b.blocks, curX, curY, curZ, 11, platH, 11, 'conduit');
      addBox(b.blocks, curX, curY + platH, curZ, 13, 0.6, 13, 'trim');
      b.addProp('tower_crown', curX, curY + platH - 1.4, curZ, 0, 1.05, 0.8, 1.05);
      b.addProp('energy_pylon', curX - 11, curY, curZ - 10);
      b.addProp('energy_pylon', curX + 11, curY, curZ + 10);

      const topWp = b.addWp(curX, curY + platH + 1.2, curZ);
      for (const s of [-1, 1]) {
        const jpO = new THREE.Vector3(curX + s * 12, curY + 0.1, curZ + s * 9);
        const jpT = new THREE.Vector3(curX + s * 2, curY + platH + 0.8, curZ);
        b.addJumpPad(`jp_gs_${h}_${s}`, jpO, jpT, 3.4, 2.2);
        const jw = b.addWp(jpO.x, curY + 0.5, jpO.z, true);
        b.waypoints[jw].neighbors.push(topWp);
        b.waypoints[jw].jumpPadTarget = topWp;
        b.addWp(curX + s * 12, curY + 0.5, curZ - s * 8);
      }
      b.addPickup(curX, curY + platH + 0.6, curZ, h === 1 ? 'overcharge' : 'armor');
      b.addPickup(curX - 10, curY, curZ + 10, 'health');
      b.addPickup(curX + 10, curY, curZ - 10, 'ammo');
    } else {
      // split_catwalk: Central lava pit spanned by elevated catwalk + bridge_truss
      addBox(b.blocks, curX, curY - 1, curZ + hubD / 4 + 3, hubW, 1, hubD / 2 - 6, 'floor');
      addBox(b.blocks, curX, curY - 1, curZ - hubD / 4 - 3, hubW, 1, hubD / 2 - 6, 'floor');
      addBox(b.blocks, curX - hubW / 2 + 5, curY - 1, curZ, 10, 1, 12, 'floor');
      addBox(b.blocks, curX + hubW / 2 - 5, curY - 1, curZ, 10, 1, 12, 'floor');
      b.addLavaPit(`lava_gc_${h}`, curX - hubW / 2 + 10.2, curX + hubW / 2 - 10.2, curZ - 5.8, curZ + 5.8, curY - 1.8);
      addBox(b.blocks, curX, curY - 0.8, curZ, 5.5, 0.8, 12.5, 'grate');
      b.addProp('bridge_truss', curX, curY, curZ, 0, 1.0, 1.0, 1.25);

      for (const s of [-1, 1]) {
        const cx = curX + s * (hubW / 2 - 6);
        addBox(b.blocks, cx, curY + 3.8, curZ, 6.0, 0.6, hubD - 10, 'grate');
        b.addProp('catwalk_gantry', cx, curY + 4.4, curZ, 0, 1.5, 1.0, 2.5);
        addSteps(b.blocks, cx, curY, curZ + hubD / 2 - 11, 0, -1, 6, 5.0, 1.1, 4.4, 'grate');
        b.addWp(cx, curY + 4.8, curZ);
      }
      b.addPickup(curX, curY, curZ, h === 1 ? 'overcharge' : 'velocity');
      b.addPickup(curX - (hubW / 2 - 6), curY + 4.4, curZ, 'armor');
      b.addPickup(curX + (hubW / 2 - 6), curY + 4.4, curZ, 'health');
      b.addWp(curX, curY + 0.5, curZ);
      b.addWp(curX, curY + 0.5, curZ + 11);
      b.addWp(curX, curY + 0.5, curZ - 11);
    }

    b.addProp('pipes_cluster', curX - hubW / 2 + 1.2, curY + 1.0, curZ - 6, Math.PI / 2, 1.2, 1.3, 1.2);
    b.addProp('pipes_cluster', curX + hubW / 2 - 1.2, curY + 1.0, curZ + 6, -Math.PI / 2, 1.2, 1.3, 1.2);
    b.addProp('wall_sconce', curX - hubW / 2 + 1.1, curY + 4.2, curZ + 8, Math.PI / 2);
    b.addProp('wall_sconce', curX + hubW / 2 - 1.1, curY + 4.2, curZ - 8, -Math.PI / 2);
    b.scatterCover(rng, 3, curX - hubW / 2 + 5, curX + hubW / 2 - 5, curZ - hubD / 2 + 6, curZ + hubD / 2 - 6, curY);

    lastCenterX = curX;
    lastCenterZ = curZ;
    lastHubD = hubD;

    // Connect to next Forge Hub with optional stepped elevation change!
    if (h < numHubs - 1) {
      const corrLen = rng.int(20, 26);
      const corrW = 12;
      const elevDelta = rng.chance(0.5) ? (curY > 0 ? -3.5 : 3.5) : 0;
      const nextY = curY + elevDelta;
      const lowY = Math.min(curY, nextY);

      if (nextDir === 'N') {
        const midZ = curZ - hubD / 2 - corrLen / 2;
        addBox(b.blocks, curX, lowY - 1, midZ, corrW, 1, corrLen + 2, 'grate');
        addBox(b.blocks, curX - corrW / 2 - 0.75, lowY, midZ, 1.5, 11 + Math.abs(elevDelta), corrLen, 'hazard');
        addBox(b.blocks, curX + corrW / 2 + 0.75, lowY, midZ, 1.5, 11 + Math.abs(elevDelta), corrLen, 'hazard');
        addBox(b.blocks, curX, Math.max(curY, nextY) + 9.5, midZ, corrW + 3, 1.2, corrLen, 'trim');
        if (elevDelta !== 0) {
          addSteps(b.blocks, curX, lowY, midZ + (elevDelta > 0 ? 4 : -4), 0, elevDelta > 0 ? -1 : 1, 7, corrW - 1, 1.2, Math.abs(elevDelta), 'grate');
        }
        b.addWp(curX, (curY + nextY) / 2 + 0.5, midZ);
        b.addPickup(curX, Math.max(curY, nextY), midZ, 'ammo');
        curZ = curZ - hubD / 2 - corrLen - hubD / 2;
      } else {
        const sx = nextDir === 'E' ? 1 : -1;
        const midX = curX + sx * (hubW / 2 + corrLen / 2);
        addBox(b.blocks, midX, lowY - 1, curZ, corrLen + 2, 1, corrW, 'grate');
        addBox(b.blocks, midX, lowY, curZ - corrW / 2 - 0.75, corrLen, 11 + Math.abs(elevDelta), 1.5, 'hazard');
        addBox(b.blocks, midX, lowY, curZ + corrW / 2 + 0.75, corrLen, 11 + Math.abs(elevDelta), 1.5, 'hazard');
        addBox(b.blocks, midX, Math.max(curY, nextY) + 9.5, curZ, corrLen, 1.2, corrW + 3, 'trim');
        if (elevDelta !== 0) {
          addSteps(b.blocks, midX - sx * 4, lowY, curZ, sx * (elevDelta > 0 ? 1 : -1), 0, 7, corrW - 1, 1.2, Math.abs(elevDelta), 'grate');
        }
        b.addWp(midX, (curY + nextY) / 2 + 0.5, curZ);
        b.addPickup(midX, Math.max(curY, nextY), curZ, 'ammo');
        curX = curX + sx * (hubW / 2 + corrLen + hubW / 2);
      }
      curY = nextY;
      prevDir = nextDir;
    }
  }

  const extractionPos = new THREE.Vector3(lastCenterX, curY + 1.2, lastCenterZ - lastHubD * 0.25);
  b.addWp(extractionPos.x, extractionPos.y, extractionPos.z);
  buildWaypointGraph(b.waypoints, b.teleporters, 28);

  return {
    seed: seedStr,
    mode: 'gauntlet',
    stageNumber,
    blocks: b.blocks,
    jumpPads: b.jumpPads,
    teleporters: b.teleporters,
    pickups: b.pickups,
    waypoints: b.waypoints,
    spawns: b.spawns,
    hazardPits: b.hazardPits,
    props: b.props,
    extractionPos,
    bounds: { minX: minBX, maxX: maxBX, minZ: minBZ, maxZ: maxBZ, killY: curY - 16 },
  };
}

export function generateLevel(mode: GameModeType, seedStr: string, stageNumber = 1): LevelData {
  for (let attempt = 0; attempt < 6; attempt++) {
    const rng = new SeededRNG(`${seedStr}-S${stageNumber}-${mode}-A${attempt}`);
    const level =
      mode === 'ctf'
        ? buildCTFLevel(rng, seedStr, stageNumber)
        : mode === 'deathmatch'
          ? buildDeathmatchLevel(rng, seedStr, stageNumber)
          : buildGauntletLevel(rng, seedStr, stageNumber);

    if (validateLevelPlayability(level)) {
      return level;
    }
  }

  // Deterministic final fallback
  const fallbackRng = new SeededRNG(`${seedStr}-S${stageNumber}-${mode}-SAFE`);
  return mode === 'ctf'
    ? buildCTFLevel(fallbackRng, seedStr, stageNumber)
    : mode === 'deathmatch'
      ? buildDeathmatchLevel(fallbackRng, seedStr, stageNumber)
      : buildGauntletLevel(fallbackRng, seedStr, stageNumber);
}
