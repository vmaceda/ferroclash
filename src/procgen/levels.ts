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
 * Industry-standard ballistic jump-pad solver.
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

function buildWaypointGraph(waypoints: Waypoint[], maxLinkDist = 26): void {
  for (let i = 0; i < waypoints.length; i++) {
    for (let j = i + 1; j < waypoints.length; j++) {
      const a = waypoints[i].position;
      const b = waypoints[j].position;
      const dy = Math.abs(a.y - b.y);
      const dist = a.distanceTo(b);
      if (dist <= maxLinkDist && dy <= 4.2) {
        waypoints[i].neighbors.push(j);
        waypoints[j].neighbors.push(i);
      }
    }
  }
}

export function generateLevel(mode: GameModeType, seedStr: string, stageNumber = 1): LevelData {
  const rng = new SeededRNG(`${seedStr}-S${stageNumber}-${mode}`);
  const blocks: AABB[] = [];
  const jumpPads: JumpPad[] = [];
  const teleporters: LevelData['teleporters'] = [];
  const pickups: PickupNode[] = [];
  const waypoints: Waypoint[] = [];
  const spawns: SpawnPoint[] = [];
  const hazardPits: HazardPit[] = [];
  const props: ArenaProp[] = [];

  const addProp = (kind: ArenaPropKind, x: number, y: number, z: number, rotY = 0, sx = 1, sy = 1, sz = 1) => {
    props.push({
      kind,
      position: new THREE.Vector3(x, y, z),
      rotationY: rotY,
      scale: sx !== 1 || sy !== 1 || sz !== 1 ? new THREE.Vector3(sx, sy, sz) : undefined,
    });
  };

  const addLavaPit = (id: string, minX: number, maxX: number, minZ: number, maxZ: number, lavaY: number) => {
    hazardPits.push({ id, minX, maxX, minZ, maxZ, lavaY });
    const w = maxX - minX;
    const d = maxZ - minZ;
    addBox(blocks, (minX + maxX) / 2, lavaY - 0.8, (minZ + maxZ) / 2, w + 1.2, 0.8, d + 1.2, 'steel');
  };

  const addWp = (x: number, y: number, z: number, isJumpPad = false): number => {
    const id = waypoints.length;
    waypoints.push({ id, position: new THREE.Vector3(x, y, z), neighbors: [], isJumpPad });
    return id;
  };

  const addPickup = (x: number, y: number, z: number, kind: PickupKind) => {
    pickups.push({
      id: `pk_${pickups.length}`,
      position: new THREE.Vector3(x, y + 0.9, z),
      kind,
      respawnTime: kind === 'overcharge' || kind === 'velocity' ? 25 : 12,
      cooldown: 0,
    });
    addProp('powerup_pod', x, y, z);
  };

  // =========================================================================
  // 1. CAPTURE THE FLAG — Epic Dual-Fortress Arena (168m x 76m)
  // =========================================================================
  if (mode === 'ctf') {
    const halfLen = 84;

    // Central armored bridge (20m wide x 88m long)
    addBox(blocks, 0, -1, 0, 20, 1, 88, 'floor');
    // Bridge low cover parapets (gaps for side-dropping onto flank bridges)
    addBox(blocks, -9.2, 0, -20, 1.2, 1.3, 28, 'hazard');
    addBox(blocks, 9.2, 0, -20, 1.2, 1.3, 28, 'hazard');
    addBox(blocks, -9.2, 0, 20, 1.2, 1.3, 28, 'hazard');
    addBox(blocks, 9.2, 0, 20, 1.2, 1.3, 28, 'hazard');
    // Cover bunkers on bridge
    addBox(blocks, -4.5, 0, -16, 2.8, 2.2, 1.8, 'trim');
    addBox(blocks, 4.5, 0, 16, 2.8, 2.2, 1.8, 'trim');

    // Center Overcharge shrine pedestal
    addBox(blocks, 0, 0, 0, 6, 1.1, 6, 'conduit');
    addPickup(0, 1.1, 0, 'overcharge');
    addWp(0, 1.0, 0);
    addWp(0, 0.5, -24);
    addWp(0, 0.5, 24);

    // Outer flanking viaduct tunnels (-30 and +30)
    for (const side of [-1, 1]) {
      const fx = side * 30;
      addBox(blocks, fx, -4, 0, 11, 1, 108, 'grate');
      addBox(blocks, fx + side * 6.0, -3, 0, 1.5, 14, 108, 'steel');
      // Grate cross-bridges connecting central bridge to flanking viaducts across the lava chasm
      addBox(blocks, side * 17, -0.8, 0, 15, 0.8, 5, 'grate');
      addWp(fx, -2.5, 0);
      addWp(fx, -2.5, -30);
      addWp(fx, -2.5, 30);
      addPickup(fx, -3, 0, side === -1 ? 'armor' : 'velocity');
    }

    // Twin Deep Molten Lava Chasms flanking central bridge
    addLavaPit('lava_ctf_l', -24.5, -10.0, -42, 42, -4.5);
    addLavaPit('lava_ctf_r', 10.0, 24.5, -42, 42, -4.5);

    // Brutalist Arches & Pipe Clusters
    addProp('brutalist_arch', 0, 0, -36, 0, 1.65, 1.2, 1.1);
    addProp('brutalist_arch', 0, 0, 36, 0, 1.65, 1.2, 1.1);
    addProp('pipes_cluster', -24.2, -3.0, -14, Math.PI / 2, 1.2, 1.2, 1.2);
    addProp('pipes_cluster', 24.2, -3.0, 14, -Math.PI / 2, 1.2, 1.2, 1.2);
    addProp('wall_sconce', -8.6, 3.2, -20, Math.PI / 2);
    addProp('wall_sconce', 8.6, 3.2, 20, -Math.PI / 2);

    // Mirrored Red (-1) & Blue (+1) Fortress Keeps (bz = +-64)
    for (const dir of [-1, 1]) {
      const team: Team = dir === -1 ? 'red' : 'blue';
      const mat: AABB['material'] = dir === -1 ? 'red' : 'blue';
      const bz = dir * 64;

      // Grand base courtyard floor (58m x 40m)
      addBox(blocks, 0, -1, bz, 58, 1, 40, 'floor');
      // High fortress perimeter walls (18m tall)
      addBox(blocks, 0, 0, bz + dir * 20, 62, 18, 2, mat);
      addBox(blocks, -30, 0, bz, 2, 18, 40, mat);
      addBox(blocks, 30, 0, bz, 2, 18, 40, mat);

      // Rear Sniper Keep (22m x 12m, deck Y=6.8)
      addBox(blocks, 0, 0, bz + dir * 12, 22, 6.2, 12, mat);
      addBox(blocks, 0, 6.2, bz + dir * 12, 24, 0.8, 14, 'trim');
      addProp('tower_crown', 0, 5.25, bz + dir * 12, 0, 1.85, 0.95, 1.05);
      addProp('brutalist_arch', -30, -3, bz - dir * 32, 0, 1.15, 1.1, 1.0);
      addProp('brutalist_arch', 30, -3, bz - dir * 32, 0, 1.15, 1.1, 1.0);
      addProp('wall_sconce', -28.5, 4.2, bz, Math.PI / 2);
      addProp('wall_sconce', 28.5, 4.2, bz, -Math.PI / 2);

      // Twin wide staircases rising from flank viaducts (bz - dir*32) up to base courtyard (bz - dir*20.8)
      addSteps(blocks, -30, -3, bz - dir * 32, 0, dir, 7, 8, 1.6, 3, 'grate');
      addSteps(blocks, 30, -3, bz - dir * 32, 0, dir, 7, 8, 1.6, 3, 'grate');
      // Twin staircases inside courtyard climbing inward onto the Rear Sniper Keep!
      addSteps(blocks, -21, 0, bz + dir * 10, 1, 0, 8, 5.5, 1.2, 6.8, 'grate');
      addSteps(blocks, 21, 0, bz + dir * 10, -1, 0, 8, 5.5, 1.2, 6.8, 'grate');

      // Dual Validated Courtyard Jump Pads -> Rear Keep Deck & Midfield Launch
      for (const s of [-1, 1]) {
        const jpOrigin = new THREE.Vector3(s * 18, 0.1, bz - dir * 6);
        const jpTarget = new THREE.Vector3(s * 5, 7.1, bz + dir * 11);
        const jp = createValidatedJumpPad(`jp_ctf_${team}_${s}`, jpOrigin, jpTarget, 3.6, blocks, 2.3);
        jumpPads.push(jp);

        const jpWp = addWp(jpOrigin.x, 0.5, jpOrigin.z, true);
        const topWp = addWp(jpTarget.x, 7.4, jpTarget.z);
        waypoints[jpWp].neighbors.push(topWp);
        waypoints[jpWp].jumpPadTarget = topWp;
      }

      // Base courtyard & keep pickups/waypoints
      addWp(0, 0.5, bz - dir * 8);
      addWp(-16, 0.5, bz);
      addWp(16, 0.5, bz);
      addPickup(-18, 0, bz + dir * 10, 'health');
      addPickup(18, 0, bz + dir * 10, 'ammo');
      addPickup(0, 7.0, bz + dir * 12, 'armor');

      spawns.push({ position: new THREE.Vector3(-10, 1.2, bz + dir * 3), yaw: dir === -1 ? Math.PI : 0, team });
      spawns.push({ position: new THREE.Vector3(10, 1.2, bz + dir * 3), yaw: dir === -1 ? Math.PI : 0, team });
      spawns.push({ position: new THREE.Vector3(0, 1.2, bz - dir * 7), yaw: dir === -1 ? Math.PI : 0, team });
    }

    buildWaypointGraph(waypoints, 28);

    return {
      seed: seedStr,
      mode,
      stageNumber,
      blocks,
      jumpPads,
      teleporters,
      pickups,
      waypoints,
      spawns,
      hazardPits,
      props,
      redFlagPos: new THREE.Vector3(0, 1.0, -64),
      blueFlagPos: new THREE.Vector3(0, 1.0, 64),
      bounds: { minX: -42, maxX: 42, minZ: -halfLen - 12, maxZ: halfLen + 12, killY: -16 },
    };
  }

  // =========================================================================
  // 2. DEATHMATCH — Grand 3-Tier Crucible (112m x 112m, arenaR = 56)
  // =========================================================================
  if (mode === 'deathmatch') {
    const arenaR = 56;

    // Main arena floor split around twin molten lava channels ([-20,-14] & [14,20], z in [-15,15])
    addBox(blocks, 0, -1, -35.5, 112, 1, 41, 'floor');
    addBox(blocks, 0, -1, 35.5, 112, 1, 41, 'floor');
    addBox(blocks, -38, -1, 0, 36, 1, 30, 'floor');
    addBox(blocks, 38, -1, 0, 36, 1, 30, 'floor');
    addBox(blocks, 0, -1, 0, 28, 1, 30, 'floor');

    addLavaPit('lava_dm_l', -20, -14, -15, 15, -2.2);
    addLavaPit('lava_dm_r', 14, 20, -15, 15, -2.2);
    // Wide walkable iron-grate bridges over both lava channels
    for (const bz of [-8, 0, 8]) {
      addBox(blocks, -17, -0.8, bz, 7, 0.8, 4.0, 'grate');
      addBox(blocks, 17, -0.8, bz, 7, 0.8, 4.0, 'grate');
    }

    // Outer 22m tall brutalist fortress walls (open sky above!)
    addBox(blocks, 0, 0, -arenaR, arenaR * 2 + 4, 22, 2.5, 'steel');
    addBox(blocks, 0, 0, arenaR, arenaR * 2 + 4, 22, 2.5, 'steel');
    addBox(blocks, -arenaR, 0, 0, 2.5, 22, arenaR * 2, 'steel');
    addBox(blocks, arenaR, 0, 0, 2.5, 22, arenaR * 2, 'steel');

    // Central 3-Tier Spire: Tier 1 (Y=0..5.5), Tier 2 (Y=5.5..6.3, 20x20), Tier 3 Crown (Y=11.0, 10x10)
    addBox(blocks, 0, 0, 0, 16, 5.5, 16, 'trim');
    addBox(blocks, 0, 5.5, 0, 20, 0.8, 20, 'grate');
    addBox(blocks, 0, 6.3, 0, 7.5, 4.7, 7.5, 'conduit');
    addBox(blocks, 0, 11.0, 0, 10.5, 0.7, 10.5, 'trim');
    addProp('tower_crown', 0, 9.95, 0, 0, 0.86, 0.82, 0.86);
    addProp('brutalist_arch', 0, 0, -24, 0, 1.35, 1.15, 1.0);
    addProp('brutalist_arch', 0, 0, 24, 0, 1.35, 1.15, 1.0);
    addProp('pipes_cluster', -53.8, 1.0, -14, Math.PI / 2, 1.3, 1.4, 1.3);
    addProp('pipes_cluster', 53.8, 1.0, 14, -Math.PI / 2, 1.3, 1.4, 1.3);
    addProp('wall_sconce', 0, 4.2, -54.0, 0);
    addProp('wall_sconce', 0, 4.2, 54.0, Math.PI);
    addProp('wall_sconce', -54.0, 4.2, 0, Math.PI / 2);
    addProp('wall_sconce', 54.0, 4.2, 0, -Math.PI / 2);

    // High-value Tier 3 Crown Overcharge + Tier 2 Waypoints
    addPickup(0, 11.7, 0, 'overcharge');
    const centerMidWp = addWp(0, 6.8, 7.2);
    const centerCrownWp = addWp(0, 12.1, 0);

    // 4 Corner Bastion Fortresses (cx = +-36, cz = +-36, deck Y=5.5)
    const corners: [number, number][] = [
      [-36, -36],
      [36, -36],
      [-36, 36],
      [36, 36],
    ];
    for (let i = 0; i < corners.length; i++) {
      const [cx, cz] = corners[i];
      const sz = Math.sign(cz);

      addBox(blocks, cx, 0, cz, 16, 4.9, 16, 'steel');
      addBox(blocks, cx, 4.9, cz, 17, 0.6, 17, 'hazard');
      addProp('tower_crown', cx, 3.75, cz, 0, 1.38, 0.85, 1.38);

      // Wide ground staircase climbing inward flush into the outer edge of each bastion
      addSteps(blocks, cx, 0, cz + sz * 17.8, 0, -sz, 7, 5.5, 1.4, 5.5, 'grate');

      addPickup(cx, 5.5, cz, i % 2 === 0 ? 'armor' : 'health');
      addPickup(cx * 0.5, 0, cz * 0.92, 'ammo');
      addWp(cx * 0.5, 0.5, cz * 0.5);
      addWp(cx, 6.0, cz);
      spawns.push({
        position: new THREE.Vector3(cx * 0.88, 1.2, cz * 0.25),
        yaw: Math.atan2(cx * 0.88, cz * 0.25),
        team: 'none',
      });
    }

    // Flush UT99-Grid Elevated Catwalk Network at Y=4.9..5.5 (100% connected!)
    // West & East Perimeter Walkways linking NW<->SW and NE<->SE Corner Bastions (x=+-36, z=+-28)
    for (const sideX of [-36, 36]) {
      addBox(blocks, sideX, 4.9, 0, 6.0, 0.6, 56, 'grate');
      addProp('catwalk_gantry', sideX, 5.5, -14, 0, 1.5, 1.0, 3.5);
      addProp('catwalk_gantry', sideX, 5.5, 14, 0, 1.5, 1.0, 3.5);
    }
    // North & South Perimeter Walkways linking NW<->NE and SW<->SE Corner Bastions (z=+-36, x=+-28)
    for (const sideZ of [-36, 36]) {
      addBox(blocks, 0, 4.9, sideZ, 56, 0.6, 6.0, 'grate');
      addProp('catwalk_gantry', -14, 5.5, sideZ, Math.PI / 2, 1.5, 1.0, 3.5);
      addProp('catwalk_gantry', 14, 5.5, sideZ, Math.PI / 2, 1.5, 1.0, 3.5);
    }
    // 4 Cardinal Bridges linking Central Tier 2 ([-10..10]) out to the Perimeter Catwalk Ring (+-33)
    for (const dir of [-1, 1]) {
      addBox(blocks, 0, 4.9, dir * 21.5, 6.0, 0.6, 23, 'grate');
      addProp('catwalk_gantry', 0, 5.5, dir * 21.5, 0, 1.5, 1.0, 2.85);
      addBox(blocks, dir * 21.5, 4.9, 0, 23, 0.6, 6.0, 'grate');
      addProp('catwalk_gantry', dir * 21.5, 5.5, 0, Math.PI / 2, 1.5, 1.0, 2.85);
    }

    // Dual Opposite Teleporters at (+-49, 0, 0) linking opposite high bastions
    teleporters.push({
      id: 'tp_1',
      position: new THREE.Vector3(-49, 0.2, 0),
      destination: new THREE.Vector3(36, 6.2, 34),
      radius: 2.2,
      color: 0x00e5ff,
    });
    teleporters.push({
      id: 'tp_2',
      position: new THREE.Vector3(49, 0.2, 0),
      destination: new THREE.Vector3(-36, 6.2, -34),
      radius: 2.2,
      color: 0xff5a1f,
    });

    // Place ALL Validated Jump Pads AFTER structural geometry is complete!
    // A) 4 Open-Sky Quadrant Jump Pads launching diagonally onto each Corner Bastion deck (Y=5.5)
    for (let i = 0; i < corners.length; i++) {
      const [cx, cz] = corners[i];
      const sx = Math.sign(cx);
      const sz = Math.sign(cz);
      const origin = new THREE.Vector3(sx * 24, 0.1, sz * 24);
      const target = new THREE.Vector3(sx * 33, 5.7, sz * 33);
      const jp = createValidatedJumpPad(`jp_dm_corner_${i}`, origin, target, 3.4, blocks, 2.2);
      jumpPads.push(jp);

      const jpWp = addWp(origin.x, 0.5, origin.z, true);
      const cTopWp = addWp(target.x, 6.0, target.z);
      waypoints[jpWp].neighbors.push(cTopWp);
      waypoints[jpWp].jumpPadTarget = cTopWp;
    }

    // B) 2 Open-Sky Ground -> Central Tier 2 Jump Pads (beside cardinal bridges, clear of catwalk ceilings!)
    for (const dir of [-1, 1]) {
      const origin = new THREE.Vector3(dir * 11, 0.1, dir * 24);
      const target = new THREE.Vector3(dir * 6.5, 6.5, dir * 7.2);
      const jp = createValidatedJumpPad(`jp_dm_mid_${dir}`, origin, target, 3.6, blocks, 2.3);
      jumpPads.push(jp);

      const jpWp = addWp(origin.x, 0.5, origin.z, true);
      waypoints[jpWp].neighbors.push(centerMidWp);
      waypoints[jpWp].jumpPadTarget = centerMidWp;
    }

    // C) 2 Tier-2 -> Tier-3 Crown Jump Pads launching cleanly up onto the Top Spire Overcharge Crown (Y=11.7)
    for (const side of [-1, 1]) {
      const origin = new THREE.Vector3(side * 7.5, 6.4, 0);
      const target = new THREE.Vector3(side * 1.5, 11.9, 0);
      const jp = createValidatedJumpPad(`jp_dm_crown_${side}`, origin, target, 2.8, blocks, 1.9);
      jumpPads.push(jp);

      const jpWp = addWp(origin.x, 6.8, origin.z, true);
      waypoints[jpWp].neighbors.push(centerCrownWp);
      waypoints[jpWp].jumpPadTarget = centerCrownWp;
    }

    // Interior cover pillars ONLY placed well clear of every jump pad flight corridor
    for (let i = 0; i < 10; i++) {
      const px = rng.range(-30, 30);
      const pz = rng.range(-30, 30);
      if (Math.hypot(px, pz) < 14) continue;
      if (!isClearOfJumpArcs(px, pz, jumpPads, 6.5)) continue;
      addBox(blocks, px, 0, pz, 3.2, rng.range(3.2, 5.8), 3.2, rng.chance(0.5) ? 'trim' : 'conduit');
    }

    addWp(0, 0.5, -22);
    addWp(0, 0.5, 22);
    addWp(-28, 0.5, 0);
    addWp(28, 0.5, 0);
    addPickup(0, 0, -24, 'velocity');
    spawns.push({ position: new THREE.Vector3(0, 1.2, -38), yaw: Math.PI, team: 'none' });
    spawns.push({ position: new THREE.Vector3(0, 1.2, 38), yaw: 0, team: 'none' });
    waypoints[centerMidWp].neighbors.push(addWp(0, 6.8, -7.2));

    buildWaypointGraph(waypoints, 26);

    return {
      seed: seedStr,
      mode,
      stageNumber,
      blocks,
      jumpPads,
      teleporters,
      pickups,
      waypoints,
      spawns,
      hazardPits,
      props,
      bounds: { minX: -arenaR, maxX: arenaR, minZ: -arenaR, maxZ: arenaR, killY: -14 },
    };
  }

  // =========================================================================
  // 3. GAUNTLET — Grand Connected Forge Halls (38-46m hubs, wide halls)
  // =========================================================================
  const numHubs = 3 + Math.min(2, Math.floor((stageNumber - 1) / 2));
  const curX = 0;
  let curZ = 0;
  const curY = 0;

  for (let h = 0; h < numHubs; h++) {
    const hubW = rng.int(38, 46);
    const hubD = rng.int(34, 42);
    const platSide = h % 2 === 0 ? -1 : 1;
    const lavaSide = -platSide;

    // Split hub floor cleanly so a recessed molten lava pit sits on the lavaSide wing
    const sideW = hubW / 2 - 6.5;
    addBox(blocks, curX + platSide * (hubW / 4 - 3.25), curY - 1, curZ, hubW / 2 + 6.5, 1, hubD, 'floor');

    const pitZ0 = curZ - 7.5;
    const pitZ1 = curZ + 7.5;
    const southD = curZ + hubD / 2 - pitZ1;
    const northD = pitZ0 - (curZ - hubD / 2);
    const wingCX = curX + lavaSide * (6.5 + sideW / 2);
    addBox(blocks, wingCX, curY - 1, pitZ1 + southD / 2, sideW, 1, southD, 'floor');
    addBox(blocks, wingCX, curY - 1, curZ - hubD / 2 + northD / 2, sideW, 1, northD, 'floor');

    const pMinX = lavaSide > 0 ? curX + 6.5 : curX - hubW / 2 + 1.2;
    const pMaxX = lavaSide > 0 ? curX + hubW / 2 - 1.2 : curX - 6.5;
    addLavaPit(`lava_g_${h}`, pMinX, pMaxX, pitZ0, pitZ1, curY - 1.8);
    // Two wide walkable iron-grate bridges over the molten trench
    addBox(blocks, wingCX, curY - 0.8, curZ - 3.6, sideW + 0.8, 0.8, 3.2, 'grate');
    addBox(blocks, wingCX, curY - 0.8, curZ + 3.6, sideW + 0.8, 0.8, 3.2, 'grate');

    // Tall 18m brutalist outer fortress walls (open skybox above!)
    addBox(blocks, curX - hubW / 2, curY, curZ, 2.0, 18, hubD, 'steel');
    addBox(blocks, curX + hubW / 2, curY, curZ, 2.0, 18, hubD, 'steel');

    if (h === 0) {
      addBox(blocks, curX, curY, curZ + hubD / 2, hubW + 2, 18, 2.0, 'trim');
      spawns.push({ position: new THREE.Vector3(curX, curY + 1.2, curZ + hubD * 0.3), yaw: 0, team: 'none' });
    }

    // Elevated Bastion Platform on platSide (12m x 14m, Y = 4.8) with wide stairs + Validated Jump Pad!
    const platX = curX + platSide * (hubW * 0.25);
    const platH = 4.8;
    addBox(blocks, platX, curY, curZ, 12, platH, 14, 'trim');
    addBox(blocks, platX, curY + platH, curZ, 13, 0.6, 15, 'grate');
    addProp('tower_crown', platX, curY + platH - 1.65, curZ, 0, 1.08, 0.8, 1.24);

    // Wide stairs climbing inward flush onto the back edge (curZ + 7) of the elevated platform
    addSteps(blocks, platX, curY, curZ + 15.4, 0, -1, 7, 5, 1.2, platH + 0.6, 'grate');

    addProp('pipes_cluster', curX - hubW / 2 + 1.2, curY + 1.0, curZ - 6, Math.PI / 2, 1.2, 1.3, 1.2);
    addProp('pipes_cluster', curX + hubW / 2 - 1.2, curY + 1.0, curZ + 6, -Math.PI / 2, 1.2, 1.3, 1.2);
    addProp('wall_sconce', curX - hubW / 2 + 1.1, curY + 4.2, curZ + 8, Math.PI / 2);
    addProp('wall_sconce', curX + hubW / 2 - 1.1, curY + 4.2, curZ - 8, -Math.PI / 2);

    // Jump Pad placed on clean central open floor (good horizontal standoff, 0 obstructions!)
    const jpOrigin = new THREE.Vector3(curX - platSide * 2.5, curY + 0.1, curZ + 9);
    const jpTarget = new THREE.Vector3(platX, curY + platH + 0.8, curZ);
    const jp = createValidatedJumpPad(`jp_g_${h}`, jpOrigin, jpTarget, 3.4, blocks, 2.2);
    jumpPads.push(jp);

    // Cover pillars well clear of jump pad arc
    if (isClearOfJumpArcs(curX - platSide * 3.5, curZ - 9, jumpPads, 5.5)) {
      addBox(blocks, curX - platSide * 3.5, curY, curZ - 9, 3.0, 4.8, 3.0, 'conduit');
    }

    const floorWp = addWp(curX, curY + 0.5, curZ);
    const platWp = addWp(platX, curY + platH + 1.2, curZ);
    const jpWp = addWp(jpOrigin.x, curY + 0.5, jpOrigin.z, true);
    waypoints[jpWp].neighbors.push(platWp);
    waypoints[jpWp].jumpPadTarget = platWp;
    waypoints[floorWp].neighbors.push(jpWp);

    addPickup(platX, curY + platH + 0.6, curZ, h === 1 ? 'overcharge' : 'armor');
    addPickup(curX - platSide * 3, curY, curZ - 5, h % 2 === 0 ? 'health' : 'ammo');

    if (h < numHubs - 1) {
      // Wide grand corridor (12m wide, 9.5m tall) connecting hubs
      const corrLen = rng.int(20, 26);
      const corrW = 12;
      const nextZ = curZ - hubD / 2 - corrLen / 2;
      addBox(blocks, curX, curY - 1, nextZ, corrW, 1, corrLen + 2, 'grate');
      addBox(blocks, curX - corrW / 2 - 0.75, curY, nextZ, 1.5, 9.5, corrLen, 'hazard');
      addBox(blocks, curX + corrW / 2 + 0.75, curY, nextZ, 1.5, 9.5, corrLen, 'hazard');
      addBox(blocks, curX, curY + 9.5, nextZ, corrW + 3, 1.2, corrLen, 'trim');

      // Seal hub front wall except corridor doorway
      const wingW = (hubW - corrW) / 2;
      addBox(blocks, curX - corrW / 2 - wingW / 2, curY, curZ - hubD / 2, wingW, 18, 2.0, 'steel');
      addBox(blocks, curX + corrW / 2 + wingW / 2, curY, curZ - hubD / 2, wingW, 18, 2.0, 'steel');
      addProp('brutalist_arch', curX, curY, curZ - hubD / 2, 0, 1.35, 1.15, 1.0);
      addProp('brutalist_arch', curX, curY, curZ - hubD / 2 - corrLen, 0, 1.35, 1.15, 1.0);
      addProp('wall_sconce', curX - corrW / 2 + 0.4, curY + 4.0, nextZ, Math.PI / 2);
      addProp('wall_sconce', curX + corrW / 2 - 0.4, curY + 4.0, nextZ, -Math.PI / 2);

      addWp(curX, curY + 0.5, nextZ);
      addPickup(curX, curY, nextZ, 'ammo');

      curZ = curZ - hubD / 2 - corrLen - hubD / 2;
    } else {
      // Final Hub Extraction Wall & Monumental Portal
      addBox(blocks, curX, curY, curZ - hubD / 2, hubW + 2, 18, 2.0, 'conduit');
    }
  }

  const extractionPos = new THREE.Vector3(curX, curY + 1.2, curZ - 9);
  buildWaypointGraph(waypoints, 28);

  return {
    seed: seedStr,
    mode,
    stageNumber,
    blocks,
    jumpPads,
    teleporters,
    pickups,
    waypoints,
    spawns,
    hazardPits,
    props,
    extractionPos,
    bounds: { minX: -55, maxX: 55, minZ: curZ - 40, maxZ: 40, killY: -14 },
  };
}
