import * as THREE from 'three';
import {
  AABB,
  ArenaProp,
  ArenaPropKind,
  EncounterHub,
  GameModeType,
  HazardPit,
  JumpPad,
  LevelData,
  MovingLift,
  PickupKind,
  PickupNode,
  PulsingVent,
  SpawnPoint,
  Team,
  Waypoint,
} from '../engine/types';
import { raycastBlocks } from '../engine/physics';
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
  maxLinkDist = 26,
  blocks?: AABB[],
  hazardPits?: HazardPit[]
): void {
  const tmpOrigin = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  for (let i = 0; i < waypoints.length; i++) {
    for (let j = i + 1; j < waypoints.length; j++) {
      const a = waypoints[i].position;
      const b = waypoints[j].position;
      const dy = Math.abs(a.y - b.y);
      const dist = a.distanceTo(b);
      if (dist <= maxLinkDist && dy <= 4.5) {
        if (hazardPits && hazardPits.length > 0) {
          const midX = (a.x + b.x) * 0.5;
          const midY = (a.y + b.y) * 0.5;
          const midZ = (a.z + b.z) * 0.5;
          let overLava = false;
          for (const pit of hazardPits) {
            if (midX >= pit.minX && midX <= pit.maxX && midZ >= pit.minZ && midZ <= pit.maxZ && midY <= pit.lavaY + 2.2) {
              overLava = true;
              break;
            }
          }
          if (overLava) continue;
        }
        if (blocks && blocks.length > 0 && dist > 1.2) {
          const yLift = dy > 1.0 ? 1.35 : 0.95;
          tmpOrigin.set(a.x, a.y + yLift, a.z);
          tmpDir.set(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
          const hit = raycastBlocks(tmpOrigin, tmpDir, dist - 0.6, blocks);
          if (hit && hit.distance < dist - 0.8) continue;
        }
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
  public movingLifts: MovingLift[] = [];
  public pulsingVents: PulsingVent[] = [];
  public encounterHubs: EncounterHub[] = [];

  addMovingLift(
    id: string,
    x: number,
    z: number,
    width: number,
    depth: number,
    minY: number,
    maxY: number,
    speed = 1.15,
    phase = 0,
    thickness = 0.7
  ) {
    const blockIndex = this.blocks.length;
    this.blocks.push({
      minX: x - width / 2,
      maxX: x + width / 2,
      minY: minY - thickness,
      maxY: minY,
      minZ: z - depth / 2,
      maxZ: z + depth / 2,
      material: 'hazard',
    });
    this.movingLifts.push({
      id,
      x,
      z,
      width,
      depth,
      thickness,
      minY,
      maxY,
      speed,
      phase,
      currentY: minY,
      prevY: minY,
      blockIndex,
    });
    this.exclusions.push({ x, z, r: Math.max(width, depth) * 0.58 });
    const lowWp = this.addWp(x, minY + 0.6, z);
    const highWp = this.addWp(x, maxY + 0.6, z);
    this.waypoints[lowWp].neighbors.push(highWp);
    this.waypoints[highWp].neighbors.push(lowWp);
  }

  addPulsingVent(
    id: string,
    x: number,
    y: number,
    z: number,
    radius = 2.6,
    period = 4.8,
    phase = 0
  ) {
    this.pulsingVents.push({
      id,
      position: new THREE.Vector3(x, y, z),
      radius,
      period,
      phase,
      telegraphDuration: 1.2,
      activeDuration: 1.4,
      damageCooldown: 0,
    });
    this.exclusions.push({ x, z, r: radius + 1.0 });
  }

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

function addSniperTower(
  b: LevelBuilder,
  cx: number,
  cz: number,
  baseY: number,
  deckY: number,
  openDirs: ('N' | 'S' | 'E' | 'W')[],
  mat: AABB['material'] = 'steel'
): number {
  const shaftH = Math.max(2.0, deckY - 0.6 - baseY);
  addBox(b.blocks, cx, baseY, cz, 7.6, shaftH, 7.6, mat);
  addBox(b.blocks, cx, deckY - 0.6, cz, 11.0, 0.6, 11.0, 'trim');
  b.addProp('tower_crown', cx, deckY - 1.5, cz, 0, 0.88, 0.72, 0.88);
  b.exclusions.push({ x: cx, z: cz, r: 7.5 });

  const open = new Set(openDirs);
  const pH = 1.15;
  // North & South parapets (Z = cz - 5.2 / cz + 5.2)
  for (const [dir, pz] of [['N', cz - 5.2], ['S', cz + 5.2]] as const) {
    if (open.has(dir)) {
      addBox(b.blocks, cx - 3.6, deckY, pz, 3.4, pH, 0.6, 'hazard');
      addBox(b.blocks, cx + 3.6, deckY, pz, 3.4, pH, 0.6, 'hazard');
    } else {
      addBox(b.blocks, cx, deckY, pz, 10.6, pH, 0.6, 'hazard');
    }
  }
  // West & East parapets (X = cx - 5.2 / cx + 5.2)
  for (const [dir, px] of [['W', cx - 5.2], ['E', cx + 5.2]] as const) {
    if (open.has(dir)) {
      addBox(b.blocks, px, deckY, cz - 3.6, 0.6, pH, 3.4, 'hazard');
      addBox(b.blocks, px, deckY, cz + 3.6, 0.6, pH, 3.4, 'hazard');
    } else {
      addBox(b.blocks, px, deckY, cz, 0.6, pH, 10.6, 'hazard');
    }
  }

  b.addPickup(cx - 2.6, deckY, cz, 'ammo');
  b.addPickup(cx + 2.6, deckY, cz, 'armor');
  return b.addWp(cx, deckY + 0.6, cz);
}

// =========================================================================
// 1. CAPTURE THE FLAG — 4 Point-Mirrored Fortress Archetypes + Live Dynamics
// =========================================================================
function buildCTFLevel(
  rng: SeededRNG,
  seedStr: string,
  stageNumber: number,
  avoidLayoutId?: string
): LevelData {
  const b = new LevelBuilder();
  const halfLen = 84;
  const ctfPool = [
    's_curve_bunker_maze',
    'reactor_chicane_labyrinth',
    'subterranean_maze',
    'labyrinth_citadel',
  ] as const;
  const ctfChoices = avoidLayoutId ? ctfPool.filter((id) => id !== avoidLayoutId) : [...ctfPool];
  const archetype = rng.pick(ctfChoices.length > 0 ? ctfChoices : ctfPool);

  // Mid-field construction (point-mirrored around (0, 0) for 100% Red/Blue fairness)
  // All CTF archetypes enforce winding S-curve / L-bend corridor shooting with zero base-to-base straight sightlines.
  if (archetype === 's_curve_bunker_maze') {
    // Solid armored corridor floor across the mid-field + side perimeter walls
    addBox(b.blocks, 0, -1, 0, 56, 1, 88, 'floor');
    for (const side of [-1, 1] as const) {
      addBox(b.blocks, side * 29, 0, 0, 2, 10, 88, 'steel');
      // Recessed magma trench under grated catwalk bypasses (bordered by hazard curbs)
      const lavaMinX = Math.min(side * 20.5, side * 26.5);
      const lavaMaxX = Math.max(side * 20.5, side * 26.5);
      b.addLavaPit(`lava_scurve_${side}`, lavaMinX, lavaMaxX, -36, 36, -3.5);
      addBox(b.blocks, side * 23.5, -0.6, 0, 5.2, 0.6, 84, 'grate');
      addBox(b.blocks, side * 20.2, 0, 0, 0.8, 1.1, 76, 'hazard');
      b.addWp(side * 23.5, 0.5, -28);
      b.addWp(side * 23.5, 0.5, -14);
      b.addWp(side * 23.5, 0.5, 0);
      b.addWp(side * 23.5, 0.5, 14);
      b.addWp(side * 23.5, 0.5, 28);
      b.addPickup(side * 23.5, 0.6, 0, side === -1 ? 'armor' : 'velocity');
    }

    // S-curve staggered corridor bulkheads (4.4m tall) blocking all straight-line sightlines
    addBox(b.blocks, -6, 0, -28, 24, 4.4, 2.4, 'steel');
    addBox(b.blocks, 6, 0, -14, 24, 4.4, 2.4, 'conduit');
    addBox(b.blocks, -6, 0, 0, 24, 4.4, 2.4, 'steel');
    addBox(b.blocks, 6, 0, 14, 24, 4.4, 2.4, 'conduit');
    addBox(b.blocks, -6, 0, 28, 24, 4.4, 2.4, 'steel');

    // Angled corridor divider ribs & arches for CQB corner-peeking
    for (const dir of [-1, 1] as const) {
      addBox(b.blocks, dir * 13, 0, dir * 21, 2.4, 4.4, 12, 'trim');
      addBox(b.blocks, -dir * 13, 0, dir * 7, 2.4, 4.4, 12, 'trim');
      b.addProp('ctf_corridor_arch', dir * 11, 0, dir * 36, 0, 1.1, 1.0, 1.0);
      b.addProp('ctf_angled_bulkhead', -dir * 18, 0, dir * 28, 0, 1.0, 1.0, 1.0);
      b.addWp(dir * 12, 0.5, dir * 36);
      b.addWp(dir * 12, 0.5, dir * 21);
      b.addWp(-dir * 12, 0.5, dir * 7);
      b.addWp(0, 0.5, dir * 21);
      b.addWp(0, 0.5, dir * 7);
    }
    // Explicit S-curve corridor opening waypoints for wall-free BFS/Dijkstra pathing
    b.addWp(12, 0.5, -36);
    b.addWp(12, 0.5, -28);
    b.addWp(12, 0.5, -21);
    b.addWp(-12, 0.5, -21);
    b.addWp(-12, 0.5, -14);
    b.addWp(-12, 0.5, -7);
    b.addWp(12, 0.5, -7);
    b.addWp(12, 0.5, 0);
    b.addWp(12, 0.5, 7);
    b.addWp(-12, 0.5, 7);
    b.addWp(-12, 0.5, 14);
    b.addWp(-12, 0.5, 21);
    b.addWp(12, 0.5, 21);
    b.addWp(12, 0.5, 28);
    b.addWp(12, 0.5, 36);
    b.addPickup(0, 0.6, 0, 'overcharge');
  } else if (archetype === 'reactor_chicane_labyrinth') {
    // Central Reactor Vault surrounded by winding L-bend corridors + upper grated catwalk ring
    addBox(b.blocks, 0, -1, 0, 56, 1, 88, 'floor');
    for (const side of [-1, 1] as const) {
      addBox(b.blocks, side * 29, 0, 0, 2, 10, 88, 'steel');
    }

    // Central Reactor Core Monolith (blocks all center sightlines)
    addBox(b.blocks, 0, 0, 0, 14, 5.0, 18, 'conduit');
    addBox(b.blocks, 0, 5.0, 0, 16, 0.6, 20, 'grate');
    b.addProp('energy_pylon', 0, 5.6, -5);
    b.addProp('energy_pylon', 0, 5.6, 5);
    b.addPickup(0, 5.6, 0, 'overcharge');
    const reactTopWp = b.addWp(0, 6.1, 0);

    // Winding L-bend corridor bulkheads around the Reactor Vault
    for (const dir of [-1, 1] as const) {
      // Entry chicane forcing left/right split immediately outside keep
      addBox(b.blocks, 0, 0, dir * 32, 18, 4.2, 2.4, 'steel');
      addBox(b.blocks, dir * 15, 0, dir * 18, 12, 4.2, 2.4, 'trim');
      addBox(b.blocks, -dir * 15, 0, dir * 8, 12, 4.2, 2.4, 'steel');
      b.addProp('ctf_corridor_arch', -dir * 14, 0, dir * 32, 0, 1.1, 1.0, 1.0);
      b.addProp('ctf_angled_bulkhead', dir * 21, 0, dir * 18, 0, 1.0, 1.0, 1.0);

      // Jump pads launching up to Reactor Roof Deck
      const jpO = new THREE.Vector3(-dir * 15, 0.1, dir * 24);
      const jpT = new THREE.Vector3(0, 6.0, dir * 5);
      b.addJumpPad(`jp_ctf_react_${dir}`, jpO, jpT, 3.0, 2.0);
      const jw = b.addWp(jpO.x, 0.5, jpO.z, true);
      b.waypoints[jw].neighbors.push(reactTopWp);
      b.waypoints[jw].jumpPadTarget = reactTopWp;

      b.addWp(-dir * 15, 0.5, dir * 36);
      b.addWp(dir * 15, 0.5, dir * 36);
      b.addWp(-dir * 15, 0.5, dir * 24);
      b.addWp(0, 0.5, dir * 18);
      b.addWp(-dir * 24, 0.5, dir * 18);
      b.addWp(dir * 24, 0.5, dir * 18);
      b.addWp(dir * 15, 0.5, dir * 8);
      b.addWp(-dir * 24, 0.5, 0);
      b.addWp(-dir * 15, 0.5, -dir * 4);
      b.addPickup(dir * 22, 0.6, dir * 16, dir === -1 ? 'armor' : 'velocity');
    }
    b.addWp(-15, 0.5, 0);
    b.addWp(15, 0.5, 0);
  } else if (archetype === 'subterranean_maze') {
    // Subterranean infiltration tunnel (z in [-35.6, 35.6], Y = -4.2) + flush stairs to keeps (z = +-44, Y = 0)
    addBox(b.blocks, 0, -5.2, 0, 36, 1.0, 71.2, 'floor');
    addSteps(b.blocks, 0, -4.2, -35.6, 0, -1, 7, 6.0, 1.2, 4.2, 'grate');
    addSteps(b.blocks, 0, -4.2, 35.6, 0, 1, 7, 6.0, 1.2, 4.2, 'grate');

    // Underground maze corridor walls (3.2m tall, leaving >= 4.5m corridors and 3.6m headroom)
    for (const dir of [-1, 1] as const) {
      addBox(b.blocks, -7.5, -4.2, dir * 20, 9, 3.2, 2.2, 'steel');
      addBox(b.blocks, 7.5, -4.2, dir * 20, 9, 3.2, 2.2, 'steel');
      addBox(b.blocks, 0, -4.2, dir * 10, 10, 3.2, 2.2, 'conduit');
      b.addWp(0, -3.7, dir * 32);
      b.addWp(0, -3.7, dir * 20);
      b.addWp(-13, -3.7, dir * 20);
      b.addWp(13, -3.7, dir * 20);
      b.addWp(0, -3.7, dir * 15);
      b.addWp(-8, -3.7, dir * 14);
      b.addWp(8, -3.7, dir * 14);
      b.addWp(-10, -3.7, dir * 6);
      b.addWp(10, -3.7, dir * 6);
      b.addWp(0, 0.5, dir * 44);
    }
    addBox(b.blocks, -9, -4.2, 0, 2.4, 3.2, 12, 'steel');
    addBox(b.blocks, 9, -4.2, 0, 2.4, 3.2, 12, 'steel');
    b.addProp('ctf_tunnel_rib', 0, -4.2, -26, 0, 1.0, 1.0, 1.0);
    b.addProp('ctf_tunnel_rib', 0, -4.2, 0, 0, 1.0, 1.0, 1.0);
    b.addProp('ctf_tunnel_rib', 0, -4.2, 26, 0, 1.0, 1.0, 1.0);
    b.addPickup(0, -3.6, 0, 'velocity');
    b.addWp(0, -3.7, 0);

    // Central ground-level overpass deck (Y = 0, z in [-24, 24]) above underground tunnel
    addBox(b.blocks, 0, -0.6, 0, 22, 0.6, 48, 'floor');
    for (const dir of [-1, 1] as const) {
      // Stair bridges connecting overpass z = +-24 to keeps z = +-44 on flanks
      addBox(b.blocks, -13, -1, dir * 34, 6, 1, 20, 'grate');
      addBox(b.blocks, 13, -1, dir * 34, 6, 1, 20, 'grate');
      b.addWp(-13, 0.5, dir * 34);
      b.addWp(13, 0.5, dir * 34);
      // Ground-level maze bunkers
      addBox(b.blocks, -5.5, 0, dir * 14, 4.0, 2.6, 3.2, 'steel');
      addBox(b.blocks, 5.5, 0, dir * 14, 4.0, 2.6, 3.2, 'steel');
      b.addWp(0, 0.5, dir * 18);
      b.addPickup(-13, 0.6, dir * 34, 'health');
      b.addPickup(13, 0.6, dir * 34, 'armor');
    }
    addBox(b.blocks, 0, 0, 0, 4.2, 2.8, 4.2, 'trim');
    b.addWp(-6, 0.5, 0);
    b.addWp(6, 0.5, 0);

    // Outer flank viaducts + upper cross-bridge platform (Y = 4.6)
    const skyMidWp = b.addWp(0, 5.1, 0);
    b.addWp(-12, 5.1, 0);
    b.addWp(12, 5.1, 0);
    for (const side of [-1, 1] as const) {
      addBox(b.blocks, side * 23, -1, 0, 8, 1, 88, 'steel');
      addBox(b.blocks, side * 28.5, 0, 0, 2, 10, 88, 'steel');
      const jpO = new THREE.Vector3(side * 23, 0.1, 0);
      const jpT = new THREE.Vector3(side * 12, 5.4, 0);
      b.addJumpPad(`jp_ctf_sub_${side}`, jpO, jpT, 3.0, 2.0);
      const jw = b.addWp(jpO.x, 0.5, jpO.z, true);
      b.waypoints[jw].neighbors.push(skyMidWp);
      b.waypoints[jw].jumpPadTarget = skyMidWp;
      b.addWp(side * 23, 0.5, -24);
      b.addWp(side * 23, 0.5, 24);
    }
    addBox(b.blocks, 0, 4.0, 0, 34, 0.6, 8, 'grate');
    b.addProp('bridge_truss', 0, 4.6, 0, Math.PI / 2, 1.1, 1.0, 2.8);
    b.addPickup(0, 4.6, 0, 'overcharge');
  } else {
    // labyrinth_citadel: dual underground stairs, bunker maze, elevated flank platforms & sky bridge
    addBox(b.blocks, 0, -4.8, 0, 30, 1.0, 71.2, 'floor');
    for (const dir of [-1, 1] as const) {
      addSteps(b.blocks, -7, -3.8, dir * 35.6, 0, dir, 7, 4.5, 1.2, 3.8, 'grate');
      addSteps(b.blocks, 7, -3.8, dir * 35.6, 0, dir, 7, 4.5, 1.2, 3.8, 'grate');
      // Underground maze partitions
      addBox(b.blocks, 0, -3.8, dir * 22, 12, 3.0, 2.2, 'steel');
      addBox(b.blocks, -9, -3.8, dir * 10, 7, 3.0, 2.2, 'conduit');
      addBox(b.blocks, 9, -3.8, dir * 10, 7, 3.0, 2.2, 'conduit');
      b.addWp(-7, -3.3, dir * 32);
      b.addWp(7, -3.3, dir * 32);
      b.addWp(-11, -3.3, dir * 16);
      b.addWp(11, -3.3, dir * 16);
      b.addWp(0, -3.3, dir * 12);
      b.addWp(-7, 0.5, dir * 44);
      b.addWp(7, 0.5, dir * 44);
    }
    addBox(b.blocks, 0, -3.8, 0, 5, 3.0, 5, 'steel');
    b.addPickup(0, -3.2, 5, 'armor');
    b.addWp(-6, -3.3, 0);
    b.addWp(6, -3.3, 0);

    // Central ground-level labyrinth deck (Y = 0, z in [-26, 26], x in [-28, 28])
    addBox(b.blocks, 0, -0.6, 0, 56, 0.6, 52, 'floor');
    for (const dir of [-1, 1] as const) {
      addBox(b.blocks, 0, -1, dir * 35, 54, 1, 18, 'floor');
      b.addWp(-13.5, 0.5, dir * 35);
      b.addWp(13.5, 0.5, dir * 35);
      // Courtyard maze walls
      addBox(b.blocks, -7, 0, dir * 16, 6, 2.8, 2.2, 'steel');
      addBox(b.blocks, 7, 0, dir * 16, 6, 2.8, 2.2, 'steel');
      addBox(b.blocks, 0, 0, dir * 7, 8, 2.8, 2.2, 'trim');
      b.addWp(0, 0.5, dir * 20);
      b.addWp(-10, 0.5, dir * 8);
      b.addWp(10, 0.5, dir * 8);
    }
    b.addWp(0, 0.5, 0);

    // Outer flank viaducts + elevated sniper platforms (Y = 4.8) + upper sky-bridge
    for (const side of [-1, 1] as const) {
      addBox(b.blocks, side * 23, -1, 0, 8, 1, 88, 'steel');
      addBox(b.blocks, side * 28.5, 0, 0, 2, 10, 88, 'steel');
      addBox(b.blocks, side * 23, 4.2, 0, 9, 0.6, 14, 'grate');
      const platWp = b.addWp(side * 23, 5.3, 0);
      for (const dir of [-1, 1] as const) {
        const jpO = new THREE.Vector3(side * 23, 0.1, dir * 18);
        const jpT = new THREE.Vector3(side * 23, 5.4, dir * 3);
        b.addJumpPad(`jp_ctf_lab_${side}_${dir}`, jpO, jpT, 3.0, 2.0);
        const jw = b.addWp(jpO.x, 0.5, jpO.z, true);
        b.waypoints[jw].neighbors.push(platWp);
        b.waypoints[jw].jumpPadTarget = platWp;
        b.addWp(side * 23, 0.5, dir * 24);
      }
      b.addPickup(side * 23, 4.8, 0, 'velocity');
    }
    addBox(b.blocks, 0, 4.2, 0, 38, 0.6, 6, 'grate');
    b.addProp('bridge_truss', 0, 4.8, 0, Math.PI / 2, 1.2, 1.0, 2.2);
    b.addPickup(0, 4.8, 0, 'overcharge');
    b.addWp(0, 5.3, 0);
  }

  // Mirrored pulsing vents on side lanes for live hazard pressure without sealing routes
  b.addPulsingVent('vent_ctf_l', -30, -3.0, -14, 2.4, 4.8, 0.0);
  b.addPulsingVent('vent_ctf_r', 30, -3.0, 14, 2.4, 4.8, 2.4);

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

    // Rear Sniper Keep (Y=7.0) + Upper Overwatch Sniper Tower (Y=12.6)
    addBox(b.blocks, 0, 0, bz + dir * 12, 22, 6.2, 12, mat);
    addBox(b.blocks, 0, 6.2, bz + dir * 12, 24, 0.8, 14, 'trim');
    b.addProp('tower_crown', 0, 5.25, bz + dir * 12, 0, 1.85, 0.95, 1.05);
    const keepSniperWp = addSniperTower(
      b,
      0,
      bz + dir * 15.5,
      7.0,
      12.6,
      dir === -1 ? ['S', 'E', 'W'] : ['N', 'E', 'W'],
      mat
    );
    const keepJpO = new THREE.Vector3(-8.0, 7.1, bz + dir * 7.5);
    const keepJpT = new THREE.Vector3(0, 12.9, bz + dir * 13.5);
    b.addJumpPad(`jp_ctf_overwatch_${team}`, keepJpO, keepJpT, 3.0, 1.9);
    const keepJpWp = b.addWp(keepJpO.x, 7.5, keepJpO.z, true);
    b.waypoints[keepJpWp].neighbors.push(keepSniperWp);
    b.waypoints[keepJpWp].jumpPadTarget = keepSniperWp;

    b.addProp('brutalist_arch', -30, -3, bz - dir * 32, 0, 1.15, 1.1, 1.0);
    b.addProp('brutalist_arch', 30, -3, bz - dir * 32, 0, 1.15, 1.1, 1.0);
    b.addProp('wall_sconce', -28.5, 4.2, bz, Math.PI / 2);
    b.addProp('wall_sconce', 28.5, 4.2, bz, -Math.PI / 2);

    // Stairs from flank viaducts up to courtyard + inner stairs ending flush at x=+-12 on Sniper Keep
    addSteps(b.blocks, -30, -3, bz - dir * 32, 0, dir, 7, 8, 1.6, 3, 'grate');
    addSteps(b.blocks, 30, -3, bz - dir * 32, 0, dir, 7, 8, 1.6, 3, 'grate');
    addSteps(b.blocks, -21.6, 0, bz + dir * 10, 1, 0, 8, 5.5, 1.2, 7.0, 'grate');
    addSteps(b.blocks, 21.6, 0, bz + dir * 10, -1, 0, 8, 5.5, 1.2, 7.0, 'grate');

    for (const s of [-1, 1]) {
      const jpOrigin = new THREE.Vector3(s * 18, 0.1, bz - dir * 6);
      const jpTarget = new THREE.Vector3(s * 5, 7.1, bz + dir * 11);
      b.addJumpPad(`jp_ctf_${team}_${s}`, jpOrigin, jpTarget, 3.6, 2.3);
      const jpWp = b.addWp(jpOrigin.x, 0.5, jpOrigin.z, true);
      const topWp = b.addWp(jpTarget.x, 7.4, jpTarget.z);
      b.waypoints[jpWp].neighbors.push(topWp);
      b.waypoints[jpWp].jumpPadTarget = topWp;
    }

    // Symmetric base-to-flank teleporter landing on solid flank corridor (x = +-23, y = 0.4)
    if (archetype === 'subterranean_maze' || archetype === 'labyrinth_citadel') {
      b.addTeleporter(
        `tp_ctf_${team}`,
        new THREE.Vector3(dir * -24, 0.2, bz - dir * 14),
        new THREE.Vector3(dir * -23, 0.4, dir * -24),
        dir === -1 ? 0xff5a1f : 0x00e5ff
      );
    }

    b.addWp(0, 0.5, bz - dir * 8);
    b.addWp(0, 0.5, bz - dir * 22);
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

  b.addProp('ctf_flag_altar', 0, 0, -64, 0, 1.0, 1.0, 1.0);
  b.addProp('ctf_flag_altar', 0, 0, 64, Math.PI, 1.0, 1.0, 1.0);

  buildWaypointGraph(b.waypoints, b.teleporters, 28, b.blocks, b.hazardPits);

  return {
    seed: seedStr,
    mode: 'ctf',
    stageNumber,
    layoutId: archetype,
    blocks: b.blocks,
    jumpPads: b.jumpPads,
    teleporters: b.teleporters,
    pickups: b.pickups,
    waypoints: b.waypoints,
    spawns: b.spawns,
    hazardPits: b.hazardPits,
    props: b.props,
    movingLifts: b.movingLifts,
    pulsingVents: b.pulsingVents,
    encounterHubs: b.encounterHubs,
    redFlagPos: new THREE.Vector3(0, 1.0, -64),
    blueFlagPos: new THREE.Vector3(0, 1.0, 64),
    bounds: { minX: -42, maxX: 42, minZ: -halfLen - 12, maxZ: halfLen + 12, killY: -16 },
  };
}

// =========================================================================
// 2. DEATHMATCH — 6 Randomized Arena Archetypes + Moving Lifts & Vents
// =========================================================================
function buildDeathmatchLevel(
  rng: SeededRNG,
  seedStr: string,
  stageNumber: number,
  avoidLayoutId?: string
): LevelData {
  const b = new LevelBuilder();
  const arenaR = 56;
  const dmPool = [
    'crucible_spire',
    'twin_tower_chasm',
    'sunken_foundry',
    'reactor_atrium',
    'orbital_lifts',
    'hyper_coliseum',
  ] as const;
  const dmChoices = avoidLayoutId ? dmPool.filter((id) => id !== avoidLayoutId) : [...dmPool];
  const archetype = rng.pick(dmChoices.length > 0 ? dmChoices : dmPool);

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
    b.addSpawn(0, 1.2, -36, Math.PI);
    b.addSpawn(0, 1.2, 38, 0);
    b.addMovingLift('lift_crucible_w', -30.25, 16, 5.5, 5.5, 0.75, 5.5, 1.1, 0.0);
    b.addMovingLift('lift_crucible_e', 30.25, -16, 5.5, 5.5, 0.75, 5.5, 1.1, Math.PI);
    b.addPulsingVent('vent_crucible_w', -28, 0.0, 0, 2.5, 4.8, 0.0);
    b.addPulsingVent('vent_crucible_e', 28, 0.0, 0, 2.5, 4.8, 2.4);

    // North Overwatch Sniper Tower (Y=12.6) with Jump Pad + Flank Teleporter
    const crucSniperWp = addSniperTower(b, 0, -45, 0, 12.6, ['S', 'E', 'W'], 'steel');
    const crucJpO = new THREE.Vector3(0, 0.1, -30);
    const crucJpT = new THREE.Vector3(0, 12.9, -43);
    b.addJumpPad('jp_crucible_sniper', crucJpO, crucJpT, 3.4, 2.1);
    const crucJpWp = b.addWp(crucJpO.x, 0.5, crucJpO.z, true);
    b.waypoints[crucJpWp].neighbors.push(crucSniperWp);
    b.waypoints[crucJpWp].jumpPadTarget = crucSniperWp;
    b.addTeleporter('tp_crucible_sniper', new THREE.Vector3(0, 0.2, 48), new THREE.Vector3(0, 13.0, -45), 0xa855f7);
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
      // Tower Base Deck (Y=6.0) & Upper Overwatch Sniper Crown (Y=12.2)
      addBox(b.blocks, tx, 0, 0, 18, 5.4, 24, 'steel');
      addBox(b.blocks, tx, 5.4, 0, 20, 0.6, 26, 'trim');
      addBox(b.blocks, tx + sx * 4, 6.0, 0, 9, 5.6, 12, 'conduit');
      addBox(b.blocks, tx + sx * 4, 11.6, 0, 11, 0.6, 14, 'hazard');
      b.addProp('tower_crown', tx + sx * 4, 10.4, 0, 0, 0.9, 0.8, 1.15);
      // Crenellated sniper parapets on Upper Crown overlooking the central chasm
      addBox(b.blocks, tx + sx * 4 - sx * 5.2, 12.2, -4.4, 0.6, 1.1, 4.4, 'hazard');
      addBox(b.blocks, tx + sx * 4 - sx * 5.2, 12.2, 4.4, 0.6, 1.1, 4.4, 'hazard');
      addBox(b.blocks, tx + sx * 4, 12.2, -6.7, 10.4, 1.1, 0.6, 'hazard');
      addBox(b.blocks, tx + sx * 4, 12.2, 6.7, 10.4, 1.1, 0.6, 'hazard');

      // Wide stairs up to Y=6.0 tower deck ending flush at z=+-13.0
      addSteps(b.blocks, tx, 0, -22.6, 0, 1, 8, 6.0, 1.2, 6.0, 'grate');
      addSteps(b.blocks, tx, 0, 22.6, 0, -1, 8, 6.0, 1.2, 6.0, 'grate');

      const deckWp = b.addWp(tx - sx * 5, 6.5, 0);
      const crownWp = b.addWp(tx + sx * 4, 12.7, 0);
      b.addPickup(tx + sx * 4, 12.2, -2.5, sx === -1 ? 'armor' : 'velocity');
      b.addPickup(tx + sx * 4, 12.2, 2.5, 'ammo');
      b.addPickup(tx, 0, -32, 'health');
      b.addPickup(tx, 0, 32, 'ammo');

      // Jump pads: ground -> tower deck, and tower deck -> upper sniper crown
      const jpGroundO = new THREE.Vector3(sx * 16, 0.1, -sx * 16);
      const jpGroundT = new THREE.Vector3(tx - sx * 5, 6.3, 0);
      b.addJumpPad(`jp_twin_deck_${sx}`, jpGroundO, jpGroundT, 3.4, 2.2);
      const jw1 = b.addWp(jpGroundO.x, 0.5, jpGroundO.z, true);
      b.waypoints[jw1].neighbors.push(deckWp);
      b.waypoints[jw1].jumpPadTarget = deckWp;

      const jpCrownO = new THREE.Vector3(tx - sx * 6, 6.1, sx * 8);
      const jpCrownT = new THREE.Vector3(tx + sx * 4, 12.5, 0);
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

    b.addTeleporter('tp_twin_1', new THREE.Vector3(-48, 0.2, 0), new THREE.Vector3(36, 12.6, 0), 0x00e5ff);
    b.addTeleporter('tp_twin_2', new THREE.Vector3(48, 0.2, 0), new THREE.Vector3(-36, 12.6, 0), 0xff5a1f);
    b.waypoints[skyMidWp].neighbors.push(b.addWp(-20, 6.5, 0), b.addWp(20, 6.5, 0));
    b.addMovingLift('lift_twin_w', -19.25, 16, 5.5, 5.5, 0.75, 6.0, 1.05, 0.0);
    b.addMovingLift('lift_twin_e', 19.25, -16, 5.5, 5.5, 0.75, 6.0, 1.05, Math.PI);
    b.addPulsingVent('vent_twin_w', -24, 0.0, 18, 2.4, 5.0, 0.0);
    b.addPulsingVent('vent_twin_e', 24, 0.0, -18, 2.4, 5.0, 2.5);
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

    // Unburied stairs ascending out of sunken pit (Y=-3.5 -> Y=0) ending flush at z=+-16.0
    addSteps(b.blocks, 0, -3.5, 7.6, 0, 1, 7, 6.0, 1.2, 3.5, 'grate');
    addSteps(b.blocks, 0, -3.5, -7.6, 0, -1, 7, 6.0, 1.2, 3.5, 'grate');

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
    b.addSpawn(0, 1.2, -36, Math.PI);
    b.addSpawn(0, 1.2, 42, 0);
    b.addMovingLift('lift_foundry_w', -28.25, 0, 5.5, 5.5, 0.75, 5.5, 1.05, 0.0);
    b.addMovingLift('lift_foundry_e', 28.25, 0, 5.5, 5.5, 0.75, 5.5, 1.05, Math.PI);
    b.addPulsingVent('vent_foundry_n', 0, 0.0, -24, 2.6, 4.6, 0.0);
    b.addPulsingVent('vent_foundry_s', 0, 0.0, 24, 2.6, 4.6, 2.3);

    // North Overwatch Sniper Tower (Y=12.6)
    const fndSniperWp = addSniperTower(b, 0, -45, 0, 12.6, ['S', 'E', 'W'], 'steel');
    const fndJpO = new THREE.Vector3(0, 0.1, -31);
    const fndJpT = new THREE.Vector3(0, 12.9, -43);
    b.addJumpPad('jp_foundry_sniper', fndJpO, fndJpT, 3.4, 2.1);
    const fndJpWp = b.addWp(fndJpO.x, 0.5, fndJpO.z, true);
    b.waypoints[fndJpWp].neighbors.push(fndSniperWp);
    b.waypoints[fndJpWp].jumpPadTarget = fndSniperWp;
    b.addTeleporter('tp_foundry_sniper', new THREE.Vector3(0, 0.2, 49), new THREE.Vector3(0, 13.0, -45), 0xa855f7);
    b.scatterCover(rng, 10, -42, 42, -42, 42, 0);
  } else if (archetype === 'reactor_atrium') {
    // reactor_atrium: Central Overwatch Sniper Reactor (Y=12.0) + inner Y=4.8 ring + 4 alcove teleporters
    addBox(b.blocks, 0, -1, 0, 112, 1, 112, 'floor');
    const reactCrownWp = addSniperTower(b, 0, 0, 0, 12.0, ['N', 'S', 'E', 'W'], 'conduit');
    b.addPickup(0, 12.0, 0, 'overcharge');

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

    // 4 Cardinal ramps/stairs ending flush at +-25.5 + 4 Jump Pads onto Reactor Sniper Crown
    addSteps(b.blocks, 0, 0, -33.9, 0, 1, 7, 6.0, 1.2, 4.8, 'grate');
    addSteps(b.blocks, 0, 0, 33.9, 0, -1, 7, 6.0, 1.2, 4.8, 'grate');
    addSteps(b.blocks, -33.9, 0, 0, 1, 0, 7, 6.0, 1.2, 4.8, 'grate');
    addSteps(b.blocks, 33.9, 0, 0, -1, 0, 7, 6.0, 1.2, 4.8, 'grate');

    for (const [sx, sz] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as [number, number][]) {
      const rx = sx * 22;
      const rz = sz * 22;
      const ringWp = b.addWp(rx, 5.2, rz);
      const jpO = new THREE.Vector3(sx * 19, 4.9, sz * 19);
      const jpT = new THREE.Vector3(sx * 3.5, 12.4, sz * 3.5);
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
    b.addTeleporter('tp_r_1', new THREE.Vector3(-46, 0.2, -46), new THREE.Vector3(0, 12.5, 0), 0x00e5ff);
    b.addTeleporter('tp_r_2', new THREE.Vector3(46, 0.2, 46), new THREE.Vector3(-22, 5.2, -22), 0xff5a1f);
    b.addPickup(0, 0, -14, 'velocity');
    b.addPickup(0, 0, 14, 'ammo');
    b.addWp(0, 0.5, -14);
    b.addWp(0, 0.5, 14);
    b.addWp(-14, 0.5, 0);
    b.addWp(14, 0.5, 0);
    b.addMovingLift('lift_atrium_w', -28.25, 14, 5.5, 5.5, 0.75, 4.8, 1.15, 0.0);
    b.addMovingLift('lift_atrium_e', 28.25, -14, 5.5, 5.5, 0.75, 4.8, 1.15, Math.PI);
    b.addPulsingVent('vent_atrium_1', -14, 0.0, -14, 2.4, 4.6, 0.0);
    b.addPulsingVent('vent_atrium_2', 14, 0.0, 14, 2.4, 4.6, 2.3);
    b.scatterCover(rng, 12, -40, 40, -40, 40, 0);
  } else if (archetype === 'orbital_lifts') {
    // orbital_lifts: Suspended central fortress sky-deck accessed by 4 hydraulic moving lifts + corner towers
    addBox(b.blocks, 0, -1, 0, 112, 1, 112, 'floor');
    addBox(b.blocks, 0, 6.2, 0, 22, 0.8, 22, 'conduit');
    b.addProp('tower_crown', 0, 5.1, 0, 0, 1.6, 0.7, 1.6);
    b.addPickup(0, 7.0, 0, 'overcharge');
    const centerSkyWp = b.addWp(0, 7.5, 0);

    for (const [lx, lz, ph] of [[0, -14, 0], [0, 14, Math.PI], [-14, 0, Math.PI * 0.5], [14, 0, Math.PI * 1.5]] as [number, number, number][]) {
      b.addMovingLift(`lift_orb_${lx}_${lz}`, lx, lz, 6.0, 6.0, 0.75, 7.0, 1.1, ph);
    }

    for (const [cx, cz] of [[-38, -38], [38, -38], [-38, 38], [38, 38]] as [number, number][]) {
      const sx = Math.sign(cx);
      addBox(b.blocks, cx, 0, cz, 14, 5.4, 14, 'steel');
      addBox(b.blocks, cx, 5.4, cz, 16, 0.6, 16, 'trim');
      addSteps(b.blocks, sx * 20.4, 0, cz, sx, 0, 8, 5.5, 1.2, 6.0, 'grate');
      b.addProp('energy_pylon', cx, 6.0, cz);
      const cw = b.addWp(cx, 6.5, cz);
      const baseApproachWp = b.addWp(sx * 19, 0.5, cz);
      b.waypoints[baseApproachWp].neighbors.push(cw);
      b.addPickup(cx, 6.0, cz, cx * cz > 0 ? 'armor' : 'health');
      const jpO = new THREE.Vector3(Math.sign(cx) * 24, 0.1, Math.sign(cz) * 24);
      const jpT = new THREE.Vector3(Math.sign(cx) * 6, 7.2, Math.sign(cz) * 6);
      b.addJumpPad(`jp_orb_${cx}_${cz}`, jpO, jpT, 3.8, 2.2);
      const jw = b.addWp(jpO.x, 0.5, jpO.z, true);
      b.waypoints[jw].neighbors.push(centerSkyWp);
      b.waypoints[jw].jumpPadTarget = centerSkyWp;
      b.addWp(cx * 0.6, 0.5, cz * 0.6);
      b.addSpawn(cx * 0.85, 1.2, cz * 0.25, Math.atan2(-cx, -cz));
      b.addPulsingVent(`vent_orb_${cx}_${cz}`, Math.sign(cx) * 26, 0.0, -Math.sign(cz) * 14, 2.4, 4.8, cx > 0 ? 0 : 2.4);
    }
    b.addTeleporter('tp_orb_1', new THREE.Vector3(-48, 0.2, 0), new THREE.Vector3(38, 6.5, 34), 0x00e5ff);
    b.addTeleporter('tp_orb_2', new THREE.Vector3(48, 0.2, 0), new THREE.Vector3(-38, 6.5, -34), 0xff5a1f);
    b.addPickup(0, 0, -28, 'velocity');
    b.addPickup(0, 0, 28, 'ammo');
    b.addSpawn(0, 1.2, -36, Math.PI);
    b.addSpawn(0, 1.2, 44, 0);

    // North Overwatch Sniper Tower (Y=12.6)
    const orbSniperWp = addSniperTower(b, 0, -45, 0, 12.6, ['S', 'E', 'W'], 'steel');
    const orbJpO = new THREE.Vector3(0, 0.1, -30);
    const orbJpT = new THREE.Vector3(0, 12.9, -43);
    b.addJumpPad('jp_orb_sniper', orbJpO, orbJpT, 3.4, 2.1);
    const orbJpWp = b.addWp(orbJpO.x, 0.5, orbJpO.z, true);
    b.waypoints[orbJpWp].neighbors.push(orbSniperWp);
    b.waypoints[orbJpWp].jumpPadTarget = orbSniperWp;
    b.addTeleporter('tp_orb_sniper', new THREE.Vector3(0, 0.2, 49), new THREE.Vector3(0, 13.0, -45), 0xa855f7);
    b.scatterCover(rng, 12, -34, 34, -34, 34, 0);
  } else {
    // hyper_coliseum: Flush floor around sunken lava pit + dual lifts + balconies + Overwatch Sniper Tower
    addBox(b.blocks, 0, -1, -34, 112, 1, 44, 'floor');
    addBox(b.blocks, 0, -1, 34, 112, 1, 44, 'floor');
    addBox(b.blocks, -34, -1, 0, 44, 1, 24, 'floor');
    addBox(b.blocks, 34, -1, 0, 44, 1, 24, 'floor');
    b.addLavaPit('lava_coli_core', -12, 12, -12, 12, -3.5);
    addBox(b.blocks, 0, -0.8, 0, 10, 0.8, 26, 'grate');
    addBox(b.blocks, 0, -0.8, 0, 26, 0.8, 10, 'grate');
    addBox(b.blocks, 0, 0, 0, 6, 1.4, 6, 'conduit');
    b.addPickup(0, 1.4, 0, 'overcharge');
    const midWp = b.addWp(0, 1.9, 0);

    for (const sx of [-1, 1]) {
      addBox(b.blocks, sx * 38, 0, 0, 14, 5.2, 68, 'trim');
      addBox(b.blocks, sx * 38, 5.2, 0, 16, 0.6, 70, 'grate');
      addSteps(b.blocks, sx * 20.4, 0, -24, sx, 0, 8, 6.0, 1.2, 5.8, 'grate');
      addSteps(b.blocks, sx * 20.4, 0, 24, sx, 0, 8, 6.0, 1.2, 5.8, 'grate');
      b.addMovingLift(`lift_coli_${sx}`, sx * 27.25, 0, 5.5, 6.0, 0.75, 5.8, 1.15, sx > 0 ? 0 : Math.PI);
      const balcWp = b.addWp(sx * 38, 6.2, 0);
      b.addPickup(sx * 38, 5.8, -22, sx > 0 ? 'armor' : 'health');
      b.addPickup(sx * 38, 5.8, 22, 'ammo');
      b.addSpawn(sx * 48, 1.2, -38, Math.atan2(-sx, 1));
      b.addSpawn(sx * 48, 1.2, 38, Math.atan2(-sx, -1));
      const jpO = new THREE.Vector3(sx * 16, 0.1, sx * 16);
      const jpT = new THREE.Vector3(sx * 35, 6.1, 0);
      b.addJumpPad(`jp_coli_${sx}`, jpO, jpT, 3.6, 2.2);
      const jw = b.addWp(jpO.x, 0.5, jpO.z, true);
      b.waypoints[jw].neighbors.push(balcWp);
      b.waypoints[jw].jumpPadTarget = balcWp;
      b.addPulsingVent(`vent_coli_${sx}`, sx * 18, 0.0, -sx * 18, 2.5, 4.4, sx > 0 ? 0.0 : 2.2);
    }
    b.addTeleporter('tp_coli_1', new THREE.Vector3(0, 0.2, -34), new THREE.Vector3(38, 6.2, -16), 0x00e5ff);
    b.addTeleporter('tp_coli_2', new THREE.Vector3(0, 0.2, 48), new THREE.Vector3(0, 13.0, -45), 0xa855f7);
    b.addWp(0, 0.5, -26);
    b.addWp(0, 0.5, 26);
    b.addWp(-18, 0.5, 0);
    b.addWp(18, 0.5, 0);
    b.waypoints[midWp].neighbors.push(b.addWp(0, 0.5, 11));
    b.addPickup(0, 0, -28, 'velocity');
    b.addSpawn(0, 1.2, -36, Math.PI);
    b.addSpawn(0, 1.2, 44, 0);

    // North Overwatch Sniper Tower (Y=12.6)
    const coliSniperWp = addSniperTower(b, 0, -45, 0, 12.6, ['S', 'E', 'W'], 'steel');
    const coliJpO = new THREE.Vector3(0, 0.1, -30);
    const coliJpT = new THREE.Vector3(0, 12.9, -43);
    b.addJumpPad('jp_coli_sniper', coliJpO, coliJpT, 3.4, 2.1);
    const coliJpWp = b.addWp(coliJpO.x, 0.5, coliJpO.z, true);
    b.waypoints[coliJpWp].neighbors.push(coliSniperWp);
    b.waypoints[coliJpWp].jumpPadTarget = coliSniperWp;
    b.scatterCover(rng, 8, -28, 28, -42, -20, 0);
    b.scatterCover(rng, 8, -28, 28, 20, 42, 0);
  }

  buildWaypointGraph(b.waypoints, b.teleporters, 26);

  return {
    seed: seedStr,
    mode: 'deathmatch',
    stageNumber,
    layoutId: archetype,
    blocks: b.blocks,
    jumpPads: b.jumpPads,
    teleporters: b.teleporters,
    pickups: b.pickups,
    waypoints: b.waypoints,
    spawns: b.spawns,
    hazardPits: b.hazardPits,
    props: b.props,
    movingLifts: b.movingLifts,
    pulsingVents: b.pulsingVents,
    encounterHubs: b.encounterHubs,
    bounds: { minX: -arenaR, maxX: arenaR, minZ: -arenaR, maxZ: arenaR, killY: -14 },
  };
}

// =========================================================================
// 3. GAUNTLET — Compositional Dynamic Forge Hubs (8 Modules + Boss Sanctum)
// =========================================================================
type GauntletRoomType =
  | 'lava_trench'
  | 'spire_chamber'
  | 'split_catwalk'
  | 'reactor_ring'
  | 'vertical_shaft'
  | 'crossfire_foundry'
  | 'teleporter_vault'
  | 'citadel_boss_sanctum';

function buildGauntletLevel(
  rng: SeededRNG,
  seedStr: string,
  stageNumber: number,
  avoidLayoutId?: string
): LevelData {
  const b = new LevelBuilder();
  const numHubs = 3 + Math.min(3, Math.floor((stageNumber - 1) / 2));
  const isBossStage = stageNumber % 3 === 0;

  const baseRoomPool: GauntletRoomType[] = [
    'lava_trench',
    'spire_chamber',
    'split_catwalk',
    'reactor_ring',
    'vertical_shaft',
    'crossfire_foundry',
    'teleporter_vault',
  ];

  // Build anti-repeat hub sequence ahead of time so variable-size rooms align flush
  const hubPlans: { hubW: number; hubD: number; roomType: GauntletRoomType }[] = [];
  let prevRoom: GauntletRoomType | undefined = undefined;
  for (let h = 0; h < numHubs; h++) {
    if (isBossStage && h === numHubs - 1) {
      hubPlans.push({ hubW: 54, hubD: 48, roomType: 'citadel_boss_sanctum' });
    } else {
      let choices = baseRoomPool.filter((r) => r !== prevRoom);
      if (h === 0 && avoidLayoutId) {
        const firstAvoid = choices.filter((r) => !avoidLayoutId.startsWith(`gauntlet_${r}_`));
        if (firstAvoid.length > 0) choices = firstAvoid;
      }
      const rt = rng.pick(choices);
      prevRoom = rt;
      const w = rt === 'vertical_shaft' ? rng.int(40, 44) : rng.int(38, 46);
      const d = rt === 'teleporter_vault' ? rng.int(40, 46) : rng.int(36, 44);
      hubPlans.push({ hubW: w, hubD: d, roomType: rt });
    }
  }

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
  let lastHubD = hubPlans[0].hubD;

  for (let h = 0; h < numHubs; h++) {
    const { hubW, hubD, roomType } = hubPlans[h];
    const platSide = h % 2 === 0 ? -1 : 1;
    const hubSpawns: THREE.Vector3[] = [];

    minBX = Math.min(minBX, curX - hubW / 2 - 15);
    maxBX = Math.max(maxBX, curX + hubW / 2 + 15);
    minBZ = Math.min(minBZ, curZ - hubD / 2 - 20);
    maxBZ = Math.max(maxBZ, curZ + hubD / 2 + 20);

    // Entry doorway is on the side we entered from (`prevDir` opposite)
    const entrySide = h === 0 ? 'NONE' : prevDir === 'N' ? 'S' : prevDir === 'W' ? 'E' : 'W';

    let nextDir: 'N' | 'W' | 'E' = 'N';
    if (h < numHubs - 1) {
      if (prevDir === 'N' && h > 0) {
        nextDir = rng.pick(['N', 'W', 'E'] as const);
      } else {
        nextDir = 'N';
      }
    }
    const exitSide = h === numHubs - 1 ? 'NONE' : nextDir;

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
      b.addSpawn(curX, curY + 1.2, curZ + hubD * 0.34, 0);
    }

    // Room Floor, Verticality & Safe Enemy Spawn Anchors per Module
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
      hubSpawns.push(
        new THREE.Vector3(platX, curY + platH + 0.8, curZ),
        new THREE.Vector3(curX, curY + 0.6, curZ - 6),
        new THREE.Vector3(wingCX, curY + 0.6, curZ - 11),
        new THREE.Vector3(curX + platSide * 5, curY + 0.6, curZ + 8)
      );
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
      hubSpawns.push(
        new THREE.Vector3(curX, curY + platH + 0.8, curZ),
        new THREE.Vector3(curX - 11, curY + 0.6, curZ - 6),
        new THREE.Vector3(curX + 11, curY + 0.6, curZ - 6),
        new THREE.Vector3(curX - 9, curY + 0.6, curZ + 8)
      );
    } else if (roomType === 'split_catwalk') {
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
      hubSpawns.push(
        new THREE.Vector3(curX - (hubW / 2 - 6), curY + 4.6, curZ),
        new THREE.Vector3(curX + (hubW / 2 - 6), curY + 4.6, curZ),
        new THREE.Vector3(curX - 8, curY + 0.6, curZ - 10),
        new THREE.Vector3(curX + 8, curY + 0.6, curZ - 10)
      );
    } else if (roomType === 'reactor_ring') {
      // Elevated central ring with hydraulic moving lift + lower floor perimeter
      addBox(b.blocks, curX, curY - 1, curZ, hubW, 1, hubD, 'floor');
      addBox(b.blocks, curX, curY, curZ, 9, 4.8, 9, 'conduit');
      addBox(b.blocks, curX, curY + 4.8, curZ, 12, 0.6, 12, 'trim');
      b.addProp('energy_pylon', curX, curY + 5.4, curZ);
      b.addMovingLift(`lift_rr_${h}`, curX + platSide * 10, curZ, 5.0, 5.0, curY + 0.75, curY + 5.1, 1.1, 0);
      addSteps(b.blocks, curX - platSide * 11, curY, curZ + 7, 0, -1, 7, 4.5, 1.1, 5.0, 'grate');
      addBox(b.blocks, curX - platSide * 11, curY + 4.8, curZ, 5.5, 0.6, 10, 'grate');
      addBox(b.blocks, curX - platSide * 6, curY + 4.8, curZ, 8, 0.6, 4.5, 'grate');
      b.addPickup(curX, curY + 5.4, curZ, h % 2 === 0 ? 'overcharge' : 'armor');
      b.addPickup(curX + 11, curY, curZ - 10, 'health');
      b.addPickup(curX - 11, curY, curZ - 10, 'ammo');
      b.addWp(curX, curY + 5.8, curZ - 4);
      b.addWp(curX - 10, curY + 0.5, curZ - 8);
      b.addWp(curX + 10, curY + 0.5, curZ + 8);
      hubSpawns.push(
        new THREE.Vector3(curX, curY + 5.6, curZ - 3.5),
        new THREE.Vector3(curX - 12, curY + 0.6, curZ - 9),
        new THREE.Vector3(curX + 12, curY + 0.6, curZ - 9),
        new THREE.Vector3(curX - platSide * 11, curY + 5.6, curZ)
      );
    } else if (roomType === 'vertical_shaft') {
      // Dual flanking hydraulic lifts + upper connecting gantry + central pulsing plasma vent
      addBox(b.blocks, curX, curY - 1, curZ, hubW, 1, hubD, 'floor');
      b.addPulsingVent(`vent_vs_${h}`, curX, curY, curZ, 2.8, 4.4, 0);
      addBox(b.blocks, curX, curY + 4.4, curZ - 4, hubW - 14, 0.6, 6.0, 'grate');
      b.addProp('bridge_truss', curX, curY + 5.0, curZ - 4, Math.PI / 2, 1.1, 1.0, 2.4);
      b.addMovingLift(`lift_vs_l_${h}`, curX - (hubW / 2 - 4.4), curZ - 4, 5.0, 5.5, curY + 0.75, curY + 4.8, 1.15, 0);
      b.addMovingLift(`lift_vs_r_${h}`, curX + (hubW / 2 - 4.4), curZ - 4, 5.0, 5.5, curY + 0.75, curY + 4.8, 1.15, Math.PI);
      const midTop = b.addWp(curX, curY + 5.3, curZ - 4);
      const jpO = new THREE.Vector3(curX, curY + 0.1, curZ + 10);
      const jpT = new THREE.Vector3(curX, curY + 5.2, curZ - 4);
      b.addJumpPad(`jp_vs_${h}`, jpO, jpT, 3.2, 2.2);
      const jw = b.addWp(jpO.x, curY + 0.5, jpO.z, true);
      b.waypoints[jw].neighbors.push(midTop);
      b.waypoints[jw].jumpPadTarget = midTop;
      b.addPickup(curX, curY + 5.0, curZ - 4, 'overcharge');
      b.addPickup(curX - 11, curY, curZ + 8, 'health');
      b.addPickup(curX + 11, curY, curZ - 11, 'armor');
      b.addWp(curX - 10, curY + 0.5, curZ + 8);
      b.addWp(curX + 10, curY + 0.5, curZ - 10);
      hubSpawns.push(
        new THREE.Vector3(curX, curY + 5.2, curZ - 4),
        new THREE.Vector3(curX - 12, curY + 0.6, curZ - 9),
        new THREE.Vector3(curX + 12, curY + 0.6, curZ - 9),
        new THREE.Vector3(curX, curY + 0.6, curZ - 12)
      );
    } else if (roomType === 'crossfire_foundry') {
      // 4-pillar industrial coliseum + 2 pulsing plasma vents + central high platform
      addBox(b.blocks, curX, curY - 1, curZ, hubW, 1, hubD, 'floor');
      for (const [px, pz] of [[-9, -8], [9, -8], [-9, 8], [9, 8]] as [number, number][]) {
        addBox(b.blocks, curX + px, curY, curZ + pz, 2.6, 7.2, 2.6, 'steel');
        b.addProp('energy_pylon', curX + px, curY + 7.2, curZ + pz, 0, 0.85, 0.85, 0.85);
      }
      b.addPulsingVent(`vent_cf_1_${h}`, curX - 12, curY, curZ, 2.4, 4.2, 0.0);
      b.addPulsingVent(`vent_cf_2_${h}`, curX + 12, curY, curZ, 2.4, 4.2, 2.1);
      addBox(b.blocks, curX, curY, curZ, 7.5, 2.6, 7.5, 'trim');
      addSteps(b.blocks, curX, curY, curZ + 7.2, 0, -1, 4, 4.5, 0.9, 2.6, 'grate');
      b.addPickup(curX, curY + 2.6, curZ, 'velocity');
      b.addPickup(curX - 14, curY, curZ - 10, 'armor');
      b.addPickup(curX + 14, curY, curZ + 10, 'health');
      b.addWp(curX, curY + 3.0, curZ);
      b.addWp(curX - 13, curY + 0.5, curZ - 9);
      b.addWp(curX + 13, curY + 0.5, curZ + 9);
      hubSpawns.push(
        new THREE.Vector3(curX, curY + 2.8, curZ),
        new THREE.Vector3(curX - 13, curY + 0.6, curZ - 11),
        new THREE.Vector3(curX + 13, curY + 0.6, curZ - 11),
        new THREE.Vector3(curX + 12, curY + 0.6, curZ + 9)
      );
    } else if (roomType === 'teleporter_vault') {
      // Dual flanking terraces + teleporter link + center pulsing conduit + lift
      addBox(b.blocks, curX, curY - 1, curZ, hubW, 1, hubD, 'floor');
      for (const s of [-1, 1]) {
        const bx = curX + s * (hubW * 0.28);
        addBox(b.blocks, bx, curY, curZ - 4, 10, 4.2, 16, 'trim');
        addBox(b.blocks, bx, curY + 4.2, curZ - 4, 11, 0.5, 17, 'grate');
        b.addWp(bx, curY + 5.0, curZ - 4);
      }
      addSteps(b.blocks, curX - hubW * 0.28, curY, curZ + 11, 0, -1, 6, 5.0, 1.1, 4.4, 'grate');
      b.addWp(curX - hubW * 0.28, curY + 2.5, curZ + 7);
      b.addMovingLift(`lift_tv_${h}`, curX + hubW * 0.28, curZ + 8, 5.0, 5.0, curY + 0.75, curY + 4.4, 1.15, 0);
      b.addTeleporter(
        `tp_tv_${h}`,
        new THREE.Vector3(curX - hubW * 0.28, curY + 4.9, curZ - 9),
        new THREE.Vector3(curX + hubW * 0.28, curY + 5.1, curZ - 9),
        0x00e5ff
      );
      b.addPulsingVent(`vent_tv_${h}`, curX, curY, curZ, 2.6, 4.6, 1.1);
      b.addPickup(curX + hubW * 0.28, curY + 4.7, curZ - 4, 'overcharge');
      b.addPickup(curX - hubW * 0.28, curY + 4.7, curZ - 4, 'armor');
      b.addPickup(curX, curY, curZ + 10, 'health');
      b.addWp(curX, curY + 0.5, curZ);
      b.addWp(curX, curY + 0.5, curZ + 10);
      hubSpawns.push(
        new THREE.Vector3(curX + hubW * 0.28, curY + 5.0, curZ - 4),
        new THREE.Vector3(curX - hubW * 0.28, curY + 5.0, curZ - 4),
        new THREE.Vector3(curX - 6, curY + 0.6, curZ - 12),
        new THREE.Vector3(curX + 6, curY + 0.6, curZ - 12)
      );
    } else {
      // citadel_boss_sanctum: Grand Champion Arena on every 3rd stage (Stage 3, 6, 9...)
      addBox(b.blocks, curX, curY - 1, curZ, hubW, 1, hubD, 'floor');
      // Raised Boss Dais (Y=2.2) at north end + twin flanking upper galleries (Y=5.2)
      addBox(b.blocks, curX, curY, curZ - 8, 16, 2.0, 14, 'conduit');
      addBox(b.blocks, curX, curY + 2.0, curZ - 8, 18, 0.5, 16, 'trim');
      addSteps(b.blocks, curX, curY, curZ + 4, 0, -1, 5, 8.0, 1.1, 2.5, 'grate');
      b.addProp('tower_crown', curX, curY + 1.0, curZ - 8, 0, 1.3, 0.7, 1.2);
      for (const s of [-1, 1]) {
        const gx = curX + s * 20;
        addBox(b.blocks, gx, curY, curZ, 8, 4.8, 28, 'steel');
        addBox(b.blocks, gx, curY + 4.8, curZ, 10, 0.6, 30, 'grate');
        b.addMovingLift(`lift_boss_${h}_${s}`, curX + s * 12.25, curZ + 8, 5.0, 5.0, curY + 0.75, curY + 5.2, 1.1, s > 0 ? 0 : Math.PI);
        b.addPickup(gx, curY + 5.4, curZ, s > 0 ? 'armor' : 'health');
        b.addWp(gx, curY + 5.8, curZ);
        b.addPulsingVent(`vent_boss_${h}_${s}`, curX + s * 11, curY, curZ - 13, 2.5, 4.2, s > 0 ? 0 : 2.1);
        b.addProp('energy_pylon', curX + s * 14, curY, curZ - 18);
      }
      b.addPickup(curX, curY + 2.5, curZ - 8, 'overcharge');
      b.addPickup(curX - 10, curY, curZ + 12, 'ammo');
      b.addPickup(curX + 10, curY, curZ + 12, 'velocity');
      b.addWp(curX, curY + 2.8, curZ - 8);
      b.addWp(curX, curY + 0.5, curZ + 10);
      hubSpawns.push(
        new THREE.Vector3(curX, curY + 2.8, curZ - 8),
        new THREE.Vector3(curX - 14, curY + 0.6, curZ - 4),
        new THREE.Vector3(curX + 14, curY + 0.6, curZ - 4),
        new THREE.Vector3(curX - 20, curY + 5.8, curZ),
        new THREE.Vector3(curX + 20, curY + 5.8, curZ)
      );
    }

    b.addProp('pipes_cluster', curX - hubW / 2 + 1.2, curY + 1.0, curZ - 6, Math.PI / 2, 1.2, 1.3, 1.2);
    b.addProp('pipes_cluster', curX + hubW / 2 - 1.2, curY + 1.0, curZ + 6, -Math.PI / 2, 1.2, 1.3, 1.2);
    b.addProp('wall_sconce', curX - hubW / 2 + 1.1, curY + 4.2, curZ + 8, Math.PI / 2);
    b.addProp('wall_sconce', curX + hubW / 2 - 1.1, curY + 4.2, curZ - 8, -Math.PI / 2);
    b.scatterCover(rng, 3, curX - hubW / 2 + 5, curX + hubW / 2 - 5, curZ - hubD / 2 + 6, curZ + hubD / 2 - 6, curY);

    lastCenterX = curX;
    lastCenterZ = curZ;
    lastHubD = hubD;

    // Exit doorway energy barrier (inactive until Encounter Director locks this hub)
    let doorBlockIndex: number | undefined;
    let doorPos: THREE.Vector3 | undefined;
    let doorRotY = 0;
    const doorWidth = 12;

    if (h < numHubs - 1) {
      if (nextDir === 'N') {
        doorPos = new THREE.Vector3(curX, curY, curZ - hubD / 2);
        doorRotY = 0;
        doorBlockIndex = b.blocks.length;
        b.blocks.push({
          minX: curX - doorWidth / 2,
          maxX: curX + doorWidth / 2,
          minY: -999,
          maxY: -998,
          minZ: curZ - hubD / 2 - 0.8,
          maxZ: curZ - hubD / 2 + 0.8,
          material: 'conduit',
        });
      } else {
        const sx = nextDir === 'E' ? 1 : -1;
        doorPos = new THREE.Vector3(curX + sx * (hubW / 2), curY, curZ);
        doorRotY = Math.PI / 2;
        doorBlockIndex = b.blocks.length;
        b.blocks.push({
          minX: curX + sx * (hubW / 2) - 0.8,
          maxX: curX + sx * (hubW / 2) + 0.8,
          minY: -999,
          maxY: -998,
          minZ: curZ - doorWidth / 2,
          maxZ: curZ + doorWidth / 2,
          material: 'conduit',
        });
      }
    }

    const isBoss = roomType === 'citadel_boss_sanctum';
    b.encounterHubs.push({
      id: `hub_${h}`,
      index: h,
      roomType,
      center: new THREE.Vector3(curX, curY, curZ),
      minX: curX - hubW / 2 + 1.5,
      maxX: curX + hubW / 2 - 1.5,
      minZ: curZ - hubD / 2 + 1.5,
      maxZ: curZ + hubD / 2 - 1.5,
      floorY: curY,
      doorBlockIndex,
      doorPos,
      doorRotY,
      doorWidth,
      spawnPoints: hubSpawns,
      state: 'pending',
      wavesTotal: isBoss ? 2 : h === 0 ? 1 : 2,
      wavesSpawned: 0,
      isBossHub: isBoss,
    });

    // Connect to next Forge Hub flush using nextHub's exact dimensions
    if (h < numHubs - 1) {
      const nextPlan = hubPlans[h + 1];
      const corrLen = rng.int(18, 24);
      const corrW = 12;
      const elevDelta = rng.chance(0.45) ? (curY > 0 ? -3.5 : 3.5) : 0;
      const nextY = curY + elevDelta;
      const lowY = Math.min(curY, nextY);

      if (nextDir === 'N') {
        const midZ = curZ - hubD / 2 - corrLen / 2;
        b.addWp(curX, curY + 0.5, curZ - hubD / 2);
        addBox(b.blocks, curX, lowY - 1, midZ, corrW, 1, corrLen + 2, 'grate');
        addBox(b.blocks, curX - corrW / 2 - 0.75, lowY, midZ, 1.5, 11 + Math.abs(elevDelta), corrLen, 'hazard');
        addBox(b.blocks, curX + corrW / 2 + 0.75, lowY, midZ, 1.5, 11 + Math.abs(elevDelta), corrLen, 'hazard');
        addBox(b.blocks, curX, Math.max(curY, nextY) + 9.5, midZ, corrW + 3, 1.2, corrLen, 'trim');
        if (elevDelta > 0) {
          const deckEdgeZ = midZ - corrLen / 2 + 6;
          addBox(b.blocks, curX, nextY - 1, midZ - corrLen / 2 + 3, corrW - 0.4, 1, 6.2, 'grate');
          addSteps(b.blocks, curX, lowY, deckEdgeZ + 8.4, 0, -1, 7, corrW - 1, 1.2, elevDelta, 'grate');
        } else if (elevDelta < 0) {
          const deckEdgeZ = midZ + corrLen / 2 - 6;
          addBox(b.blocks, curX, curY - 1, midZ + corrLen / 2 - 3, corrW - 0.4, 1, 6.2, 'grate');
          addSteps(b.blocks, curX, lowY, deckEdgeZ - 8.4, 0, 1, 7, corrW - 1, 1.2, -elevDelta, 'grate');
        }
        b.addWp(curX, (curY + nextY) / 2 + 0.5, midZ);
        b.addPickup(curX, Math.max(curY, nextY), midZ, 'ammo');
        curZ = curZ - hubD / 2 - corrLen - nextPlan.hubD / 2;
      } else {
        const sx = nextDir === 'E' ? 1 : -1;
        const midX = curX + sx * (hubW / 2 + corrLen / 2);
        b.addWp(curX + sx * (hubW / 2), curY + 0.5, curZ);
        addBox(b.blocks, midX, lowY - 1, curZ, corrLen + 2, 1, corrW, 'grate');
        addBox(b.blocks, midX, lowY, curZ - corrW / 2 - 0.75, corrLen, 11 + Math.abs(elevDelta), 1.5, 'hazard');
        addBox(b.blocks, midX, lowY, curZ + corrW / 2 + 0.75, corrLen, 11 + Math.abs(elevDelta), 1.5, 'hazard');
        addBox(b.blocks, midX, Math.max(curY, nextY) + 9.5, curZ, corrLen, 1.2, corrW + 3, 'trim');
        if (elevDelta > 0) {
          const deckEdgeX = midX + sx * (corrLen / 2 - 6);
          addBox(b.blocks, midX + sx * (corrLen / 2 - 3), nextY - 1, curZ, 6.2, 1, corrW - 0.4, 'grate');
          addSteps(b.blocks, deckEdgeX - sx * 8.4, lowY, curZ, sx, 0, 7, corrW - 1, 1.2, elevDelta, 'grate');
        } else if (elevDelta < 0) {
          const deckEdgeX = midX - sx * (corrLen / 2 - 6);
          addBox(b.blocks, midX - sx * (corrLen / 2 - 3), curY - 1, curZ, 6.2, 1, corrW - 0.4, 'grate');
          addSteps(b.blocks, deckEdgeX + sx * 8.4, lowY, curZ, -sx, 0, 7, corrW - 1, 1.2, -elevDelta, 'grate');
        }
        b.addWp(midX, (curY + nextY) / 2 + 0.5, curZ);
        b.addPickup(midX, Math.max(curY, nextY), curZ, 'ammo');
        curX = curX + sx * (hubW / 2 + corrLen + nextPlan.hubW / 2);
      }
      curY = nextY;
      prevDir = nextDir;
    }
  }

  const extractionPos = new THREE.Vector3(lastCenterX, curY + 1.2, lastCenterZ - lastHubD * 0.34);
  b.addWp(extractionPos.x, extractionPos.y, extractionPos.z);
  b.addProp('ctf_flag_altar', 0, 0, -64, 0, 1.0, 1.0, 1.0);
  b.addProp('ctf_flag_altar', 0, 0, 64, Math.PI, 1.0, 1.0, 1.0);

  buildWaypointGraph(b.waypoints, b.teleporters, 28, b.blocks, b.hazardPits);

  return {
    seed: seedStr,
    mode: 'gauntlet',
    stageNumber,
    layoutId: `gauntlet_${hubPlans.map((p) => p.roomType).join('_')}`,
    blocks: b.blocks,
    jumpPads: b.jumpPads,
    teleporters: b.teleporters,
    pickups: b.pickups,
    waypoints: b.waypoints,
    spawns: b.spawns,
    hazardPits: b.hazardPits,
    props: b.props,
    movingLifts: b.movingLifts,
    pulsingVents: b.pulsingVents,
    encounterHubs: b.encounterHubs,
    extractionPos,
    bounds: { minX: minBX, maxX: maxBX, minZ: minBZ, maxZ: maxBZ, killY: curY - 16 },
  };
}

export function generateLevel(
  mode: GameModeType,
  seedStr: string,
  stageNumber = 1,
  avoidLayoutId?: string
): LevelData {
  for (let attempt = 0; attempt < 6; attempt++) {
    const rng = new SeededRNG(`${seedStr}-S${stageNumber}-${mode}-A${attempt}`);
    const level =
      mode === 'ctf'
        ? buildCTFLevel(rng, seedStr, stageNumber, avoidLayoutId)
        : mode === 'deathmatch'
          ? buildDeathmatchLevel(rng, seedStr, stageNumber, avoidLayoutId)
          : buildGauntletLevel(rng, seedStr, stageNumber, avoidLayoutId);

    if (validateLevelPlayability(level)) {
      return level;
    }
  }

  // Deterministic final fallback
  const fallbackRng = new SeededRNG(`${seedStr}-S${stageNumber}-${mode}-SAFE`);
  return mode === 'ctf'
    ? buildCTFLevel(fallbackRng, seedStr, stageNumber, avoidLayoutId)
    : mode === 'deathmatch'
      ? buildDeathmatchLevel(fallbackRng, seedStr, stageNumber, avoidLayoutId)
      : buildGauntletLevel(fallbackRng, seedStr, stageNumber, avoidLayoutId);
}

export function validateLevelGeometry(level: LevelData): string[] {
  const errors: string[] = [];
  if (!validateLevelPlayability(level)) {
    errors.push(`Playability graph disconnected (${level.mode}/${level.layoutId})`);
  }

  const liftIndices = new Set(level.movingLifts.map((l) => l.blockIndex));
  for (const lift of level.movingLifts) {
    const minX = lift.x - lift.width / 2 + 0.05;
    const maxX = lift.x + lift.width / 2 - 0.05;
    const minZ = lift.z - lift.depth / 2 + 0.05;
    const maxZ = lift.z + lift.depth / 2 - 0.05;
    const minY = lift.minY - lift.thickness + 0.05;
    const maxY = lift.maxY - 0.05;
    for (let i = 0; i < level.blocks.length; i++) {
      if (liftIndices.has(i)) continue;
      const b = level.blocks[i];
      if (b.maxY <= -900) continue;
      if (
        maxX > b.minX &&
        minX < b.maxX &&
        maxY > b.minY &&
        minY < b.maxY &&
        maxZ > b.minZ &&
        minZ < b.maxZ
      ) {
        errors.push(`Lift ${lift.id} overlaps static block #${i} in ${level.layoutId}`);
        break;
      }
    }
  }

  for (let s = 0; s < level.spawns.length; s++) {
    const sp = level.spawns[s];
    let hasFloor = false;
    let trapped = false;
    for (let i = 0; i < level.blocks.length; i++) {
      if (liftIndices.has(i)) continue;
      const b = level.blocks[i];
      if (b.maxY <= -900) continue;
      if (
        sp.position.x >= b.minX &&
        sp.position.x <= b.maxX &&
        sp.position.z >= b.minZ &&
        sp.position.z <= b.maxZ
      ) {
        if (sp.position.y >= b.maxY - 0.1 && sp.position.y <= b.maxY + 2.5) {
          hasFloor = true;
        }
        if (sp.position.y + 0.35 < b.maxY && sp.position.y + 1.65 > b.minY) {
          trapped = true;
        }
      }
    }
    if (!hasFloor) errors.push(`Spawn #${s} has no supporting floor in ${level.layoutId}`);
    if (trapped) errors.push(`Spawn #${s} trapped inside block in ${level.layoutId}`);
  }

  if (level.mode === 'deathmatch' || level.mode === 'ctf') {
    const hasHighPerch = level.waypoints.some((w) => w.position.y >= 11.8);
    if (!hasHighPerch) {
      errors.push(`Missing high Overwatch Sniper Tower waypoint (>=11.8m) in ${level.layoutId}`);
    }
  }

  return errors;
}
