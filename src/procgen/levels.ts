import * as THREE from 'three';
import { AABB, GameModeType, JumpPad, LevelData, PickupKind, PickupNode, SpawnPoint, Team, Teleporter, Waypoint } from '../engine/types';
import { SeededRNG } from './rng';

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

function buildWaypointGraph(waypoints: Waypoint[], maxLinkDist = 18): void {
  for (let i = 0; i < waypoints.length; i++) {
    for (let j = i + 1; j < waypoints.length; j++) {
      const a = waypoints[i].position;
      const b = waypoints[j].position;
      const dy = Math.abs(a.y - b.y);
      const dist = a.distanceTo(b);
      if (dist <= maxLinkDist && dy <= 3.5) {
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
  const teleporters: Teleporter[] = [];
  const pickups: PickupNode[] = [];
  const waypoints: Waypoint[] = [];
  const spawns: SpawnPoint[] = [];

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
  };

  if (mode === 'ctf') {
    // Symmetric / Mirrored Dual-Tower CTF Arena (Red at -Z, Blue at +Z)
    const halfLen = 54;

    // Central Bridge & Lower Pit
    addBox(blocks, 0, -1, 0, 14, 1, 56, 'floor');
    // Bridge side low cover parapets
    addBox(blocks, -6.5, 0, 0, 1, 1.3, 44, 'hazard');
    addBox(blocks, 6.5, 0, 0, 1, 1.3, 44, 'hazard');
    // Center Overcharge pedestal
    addBox(blocks, 0, 0, 0, 5, 1.2, 5, 'conduit');
    addPickup(0, 1.2, 0, 'overcharge');
    addWp(0, 1.0, 0);
    addWp(0, 1.0, -16);
    addWp(0, 1.0, 16);

    // Lower flanking tunnels (-X and +X)
    for (const side of [-1, 1]) {
      const fx = side * 20;
      addBox(blocks, fx, -4, 0, 8, 1, 76, 'grate');
      addBox(blocks, fx + side * 4.5, -3, 0, 1, 7, 76, 'steel');
      addBox(blocks, fx - side * 4.5, -3, 0, 1, 7, 76, 'steel');
      addWp(fx, -2.5, 0);
      addWp(fx, -2.5, -22);
      addWp(fx, -2.5, 22);
      addPickup(fx, -3, 0, side === -1 ? 'armor' : 'velocity');
    }

    // Mirrored Red (-1) and Blue (+1) Base Towers
    for (const dir of [-1, 1]) {
      const team: Team = dir === -1 ? 'red' : 'blue';
      const mat: AABB['material'] = dir === -1 ? 'red' : 'blue';
      const bz = dir * 42;

      // Base courtyard platform
      addBox(blocks, 0, -1, bz, 36, 1, 28, 'floor');
      // Perimeter walls
      addBox(blocks, 0, 0, bz + dir * 14, 38, 10, 2, mat);
      addBox(blocks, -18, 0, bz, 2, 10, 28, mat);
      addBox(blocks, 18, 0, bz, 2, 10, 28, mat);

      // Multi-tier Tower in back of base
      addBox(blocks, 0, 0, bz + dir * 7, 16, 6, 10, mat);
      // Upper sniper deck
      addBox(blocks, 0, 6, bz + dir * 7, 14, 0.8, 8, 'trim');
      // Corner pillars
      addBox(blocks, -6, 6.8, bz + dir * 10, 2, 5, 2, 'conduit');
      addBox(blocks, 6, 6.8, bz + dir * 10, 2, 5, 2, 'conduit');

      // Stairs from flank tunnels up to base courtyard
      addSteps(blocks, -20, -3, bz - dir * 16, 0, dir, 6, 6, 1.5, 3, 'grate');
      addSteps(blocks, 20, -3, bz - dir * 16, 0, dir, 6, 6, 1.5, 3, 'grate');

      // Jump pads launching onto upper tower deck & mid-bridge
      const jpX = dir * 11;
      const jpZ = bz - dir * 4;
      jumpPads.push({
        id: `jp_ctf_${team}`,
        position: new THREE.Vector3(jpX, 0.1, jpZ),
        radius: 2.2,
        velocity: new THREE.Vector3(-jpX * 0.65, 16.5, dir * 10),
      });
      const jpWp = addWp(jpX, 0.5, jpZ, true);
      const topWp = addWp(0, 7.2, bz + dir * 7);
      waypoints[jpWp].neighbors.push(topWp);
      waypoints[jpWp].jumpPadTarget = topWp;

      // Base courtyard waypoints & pickups
      addWp(0, 0.5, bz - dir * 6);
      addWp(-11, 0.5, bz);
      addWp(11, 0.5, bz);
      addPickup(-12, 0, bz + dir * 4, 'health');
      addPickup(12, 0, bz + dir * 4, 'ammo');
      addPickup(0, 6.8, bz + dir * 7, 'armor');

      // Team spawns
      spawns.push({ position: new THREE.Vector3(-8, 1.2, bz + dir * 2), yaw: dir === -1 ? Math.PI : 0, team });
      spawns.push({ position: new THREE.Vector3(8, 1.2, bz + dir * 2), yaw: dir === -1 ? Math.PI : 0, team });
      spawns.push({ position: new THREE.Vector3(0, 1.2, bz - dir * 4), yaw: dir === -1 ? Math.PI : 0, team });
    }

    buildWaypointGraph(waypoints, 20);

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
      redFlagPos: new THREE.Vector3(0, 1.0, -42),
      blueFlagPos: new THREE.Vector3(0, 1.0, 42),
      bounds: { minX: -28, maxX: 28, minZ: -halfLen - 8, maxZ: halfLen + 8, killY: -12 },
    };
  }

  if (mode === 'deathmatch') {
    // High-connectivity loopable Multi-Tier Deathmatch Arena
    const arenaR = 36;
    // Main floor
    addBox(blocks, 0, -1, 0, arenaR * 2, 1, arenaR * 2, 'floor');
    // Outer brutalist walls
    addBox(blocks, 0, 0, -arenaR, arenaR * 2 + 2, 14, 2, 'steel');
    addBox(blocks, 0, 0, arenaR, arenaR * 2 + 2, 14, 2, 'steel');
    addBox(blocks, -arenaR, 0, 0, 2, 14, arenaR * 2, 'steel');
    addBox(blocks, arenaR, 0, 0, 2, 14, arenaR * 2, 'steel');

    // Central Multi-Tier Tower
    addBox(blocks, 0, 0, 0, 12, 5.5, 12, 'trim');
    addBox(blocks, 0, 5.5, 0, 14, 0.8, 14, 'grate');
    // Upper tower crown
    addBox(blocks, 0, 6.3, 0, 6, 4.5, 6, 'conduit');
    addPickup(0, 6.3, 4.5, 'overcharge');
    const centerTopWp = addWp(0, 6.8, 4.5);

    // 4 Corner Bastion Towers + Catwalks
    const corners = [
      [-22, -22],
      [22, -22],
      [-22, 22],
      [22, 22],
    ];
    for (let i = 0; i < corners.length; i++) {
      const [cx, cz] = corners[i];
      addBox(blocks, cx, 0, cz, 12, 4.5, 12, 'steel');
      addBox(blocks, cx, 4.5, cz, 13, 0.6, 13, 'hazard');

      // Catwalk connecting corner to center tower
      addBox(blocks, cx * 0.5, 4.5, cz * 0.5, 5, 0.6, 16, 'grate');

      // Jump pad near each corner launching to corner top
      const jx = cx * 0.65;
      const jz = cz * 0.95;
      jumpPads.push({
        id: `jp_dm_${i}`,
        position: new THREE.Vector3(jx, 0.1, jz),
        radius: 2.0,
        velocity: new THREE.Vector3((cx - jx) * 1.4, 15.5, (cz - jz) * 1.4),
      });

      const jpWp = addWp(jx, 0.5, jz, true);
      const cTopWp = addWp(cx, 5.5, cz);
      waypoints[jpWp].neighbors.push(cTopWp);
      waypoints[jpWp].jumpPadTarget = cTopWp;

      addWp(cx * 0.5, 0.5, cz * 0.5);
      addPickup(cx, 5.1, cz, i % 2 === 0 ? 'armor' : 'health');
      addPickup(cx * 0.45, 0, cz * 0.9, 'ammo');
      spawns.push({ position: new THREE.Vector3(cx * 0.85, 1.2, cz * 0.3), yaw: rng.range(0, Math.PI * 2), team: 'none' });
    }

    // Teleporters linking opposite sides
    teleporters.push({
      id: 'tp_1',
      position: new THREE.Vector3(-30, 0.2, 0),
      destination: new THREE.Vector3(26, 5.5, 22),
      radius: 2.0,
      color: 0x00e5ff,
    });
    teleporters.push({
      id: 'tp_2',
      position: new THREE.Vector3(30, 0.2, 0),
      destination: new THREE.Vector3(-26, 5.5, -22),
      radius: 2.0,
      color: 0xff5a1f,
    });

    // Randomize interior cover pillars
    for (let i = 0; i < 6; i++) {
      const px = rng.range(-16, 16);
      const pz = rng.range(-16, 16);
      if (Math.hypot(px, pz) < 10) continue;
      addBox(blocks, px, 0, pz, 3, rng.range(3, 6), 3, rng.chance(0.5) ? 'trim' : 'conduit');
    }

    addWp(0, 0.5, -14);
    addWp(0, 0.5, 14);
    addWp(-14, 0.5, 0);
    addWp(14, 0.5, 0);
    addPickup(0, 0, -14, 'velocity');
    spawns.push({ position: new THREE.Vector3(0, 1.2, -24), yaw: 0, team: 'none' });
    spawns.push({ position: new THREE.Vector3(0, 1.2, 24), yaw: Math.PI, team: 'none' });
    waypoints[centerTopWp].neighbors.push(addWp(0, 5.5, 10));

    buildWaypointGraph(waypoints, 19);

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
      bounds: { minX: -arenaR, maxX: arenaR, minZ: -arenaR, maxZ: arenaR, killY: -10 },
    };
  }

  // GAUNTLET MODE: Connected Procedural Corridors + Vertical Towers + Extraction Portal
  const numHubs = 3 + Math.min(2, Math.floor((stageNumber - 1) / 2));
  let curX = 0;
  let curZ = 0;
  let curY = 0;

  for (let h = 0; h < numHubs; h++) {
    const hubW = rng.int(22, 28);
    const hubD = rng.int(22, 28);

    // Hub floor & perimeter walls with corridor openings
    addBox(blocks, curX, curY - 1, curZ, hubW, 1, hubD, 'floor');
    addBox(blocks, curX - hubW / 2, curY, curZ, 1.5, 11, hubD, 'steel');
    addBox(blocks, curX + hubW / 2, curY, curZ, 1.5, 11, hubD, 'steel');

    if (h === 0) {
      // Back wall behind spawn
      addBox(blocks, curX, curY, curZ + hubD / 2, hubW, 11, 1.5, 'trim');
      spawns.push({ position: new THREE.Vector3(curX, curY + 1.2, curZ + hubD * 0.25), yaw: 0, team: 'none' });
    }

    // Vertical tower / elevated platform inside each hub
    const platSide = h % 2 === 0 ? -1 : 1;
    const platX = curX + platSide * (hubW * 0.24);
    const platH = 4.2;
    addBox(blocks, platX, curY, curZ, 8, platH, 10, 'trim');
    addBox(blocks, platX, curY + platH, curZ, 9, 0.5, 11, 'grate');

    // Jump pad to reach the tower platform
    const jpX = curX - platSide * (hubW * 0.22);
    const jpZ = curZ + 4;
    jumpPads.push({
      id: `jp_g_${h}`,
      position: new THREE.Vector3(jpX, curY + 0.1, jpZ),
      radius: 2.0,
      velocity: new THREE.Vector3((platX - jpX) * 1.15, 14.5, (curZ - jpZ) * 1.15),
    });

    // Cover pillars
    addBox(blocks, curX - platSide * 3, curY, curZ - 4, 2.5, 4.5, 2.5, 'conduit');

    addWp(curX, curY + 0.5, curZ);
    addWp(platX, curY + platH + 1.0, curZ);
    addPickup(platX, curY + platH + 0.5, curZ, h === 1 ? 'overcharge' : 'armor');
    addPickup(jpX, curY, jpZ - 6, h % 2 === 0 ? 'health' : 'ammo');

    if (h < numHubs - 1) {
      // Connect to next hub via a brutalist corridor (with optional slight elevation shift)
      const corrLen = rng.int(16, 22);
      const corrW = 8;
      const nextZ = curZ - hubD / 2 - corrLen / 2;
      addBox(blocks, curX, curY - 1, nextZ, corrW, 1, corrLen + 2, 'grate');
      addBox(blocks, curX - corrW / 2 - 0.5, curY, nextZ, 1, 7, corrLen, 'hazard');
      addBox(blocks, curX + corrW / 2 + 0.5, curY, nextZ, 1, 7, corrLen, 'hazard');
      // Corridor ceiling ribs
      addBox(blocks, curX, curY + 6.5, nextZ, corrW + 2, 1, corrLen, 'trim');

      // Seal hub front wall except corridor doorway
      const wingW = (hubW - corrW) / 2;
      addBox(blocks, curX - corrW / 2 - wingW / 2, curY, curZ - hubD / 2, wingW, 11, 1.5, 'steel');
      addBox(blocks, curX + corrW / 2 + wingW / 2, curY, curZ - hubD / 2, wingW, 11, 1.5, 'steel');

      addWp(curX, curY + 0.5, nextZ);
      addPickup(curX, curY, nextZ, 'ammo');

      curZ = curZ - hubD / 2 - corrLen - hubD / 2;
    } else {
      // Final Hub Extraction Wall & Portal
      addBox(blocks, curX, curY, curZ - hubD / 2, hubW, 11, 1.5, 'conduit');
    }
  }

  const extractionPos = new THREE.Vector3(curX, curY + 1.2, curZ - 6);
  buildWaypointGraph(waypoints, 22);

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
    extractionPos,
    bounds: { minX: -40, maxX: 40, minZ: curZ - 30, maxZ: 30, killY: -12 },
  };
}
