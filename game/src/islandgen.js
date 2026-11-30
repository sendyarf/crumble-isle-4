// Builds the wreck: one shattered capital ship pulled into five hull fragments, each with its own
// silhouette and its own set of objects, plus the data vaults hidden in the command deck. Nothing
// here is bare ground — every fragment carries structures, dressing and lights.
import {
  AIR, CABLE, CARBON, CACHE, CONDUIT, CORE, CRYSTAL, DECK, ENGINE, GIRDER, GLASS, GRID,
  HAZARD, HULL, METAL, MOORING, NAVLIGHT, RELAY, SCRAP, SOLAR, VENT,
} from './config.js';
import { keyOf } from './world.js';

export function generateWreck(api, world, rng) {
  const isl = (id) => world.byId[id];

  // ---- shared helpers -------------------------------------------------------
  const put = (island, x, y, z, id) => api.setLocal(island, x, y, z, id, false);
  const clear = (island, x, y, z) => api.setLocal(island, x, y, z, AIR, false);
  const get = (island, x, y, z) => api.blockAtLocal(island, x, y, z);

  /** A disc of hull with a deck top, staggered plates and a ragged, torn rim. */
  function hullDisc(island, radius, topY, thickness, options = {}) {
    const jitter = options.jitter ?? 0.9;
    for (let x = -radius - 2; x <= radius + 2; x += 1) {
      for (let z = -radius - 2; z <= radius + 2; z += 1) {
        const dist = Math.hypot(x, z);
        const edge = radius + rng.range(-jitter, jitter);
        if (dist > edge + 0.8) continue;
        // Torn rim: some outer cells are simply gone.
        if (dist > edge - 1.2 && rng.chance(0.30)) continue;
        for (let y = 0; y < thickness; y += 1) {
          const depth = topY - y;
          let block = HULL;
          if (y === 0) block = DECK;
          else if (y === thickness - 1) block = rng.chance(0.55) ? GIRDER : HULL;
          else if (rng.chance(0.08)) block = METAL;
          if (dist < radius * 0.45 && y >= thickness - 2) block = ENGINE;
          put(island, x, depth, z, block);
        }
      }
    }
    // Exposed girder skeleton and torn plating under the rim.
    for (let i = 0; i < Math.floor(radius * 2.2); i += 1) {
      const a = rng.range(0, Math.PI * 2);
      const r = radius * rng.range(0.75, 1.02);
      const x = Math.round(Math.cos(a) * r);
      const z = Math.round(Math.sin(a) * r);
      const y = topY - thickness - rng.int(1, 3);
      put(island, x, y, z, GIRDER);
      if (rng.chance(0.35)) put(island, x + rng.int(-1, 1), y + 1, z + rng.int(-1, 1), GIRDER);
      if (rng.chance(0.30)) put(island, x, y + 1, z, CABLE);
    }
    // Denser engine mass hanging under the middle.
    for (let i = 0; i < Math.floor(radius * 1.6); i += 1) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(0, radius * 0.5);
      const x = Math.round(Math.cos(a) * r);
      const z = Math.round(Math.sin(a) * r);
      const y = topY - thickness - rng.int(1, 2);
      put(island, x, y, z, ENGINE);
    }
  }

  /** Nav lights around a fragment's rim, alternating cyan and amber. */
  function rimLights(island, radius, topY, count) {
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2 + 0.3;
      const x = Math.round(Math.cos(a) * (radius - 0.6));
      const z = Math.round(Math.sin(a) * (radius - 0.6));
      put(island, x, topY + 1, z, NAVLIGHT);
      if (rng.chance(0.45)) put(island, x + Math.sign(x || 1), topY + 1, z, NAVLIGHT);
    }
  }

  function crate(island, x, y, z) {
    put(island, x, y, z, METAL);
    put(island, x, y + 1, z, rng.chance(0.3) ? HAZARD : GRID);
    if (rng.chance(0.5)) put(island, x + 1, y, z, METAL);
    if (rng.chance(0.35)) put(island, x, y + 2, z, GRID);
  }

  function barrel(island, x, y, z) {
    put(island, x, y, z, ENGINE);
    put(island, x, y + 1, z, HAZARD);
    put(island, x, y + 2, z, ENGINE);
  }

  function lampPost(island, x, y, z) {
    put(island, x, y, z, GIRDER);
    put(island, x, y + 1, z, GIRDER);
    put(island, x, y + 2, z, NAVLIGHT);
  }

  function antennaMast(island, x, y, z, height) {
    for (let i = 0; i < height; i += 1) put(island, x, y + i, z, GIRDER);
    put(island, x, y + height, z, NAVLIGHT);
    put(island, x + 1, y + height - 2, z, METAL);
    put(island, x - 1, y + height - 2, z, METAL);
  }

  function solarArray(island, x, y, z, w, d) {
    for (let i = 0; i < w; i += 1) {
      for (let j = 0; j < d; j += 1) {
        put(island, x + i, y + 1, z + j, SOLAR);
        if (i % 2 === 0 && j % 2 === 0) put(island, x + i, y, z + j, GIRDER);
      }
    }
  }

  function scatterDebris(island, radius, topY, count) {
    for (let i = 0; i < count; i += 1) {
      const a = rng.range(0, Math.PI * 2);
      const r = Math.sqrt(rng.next()) * radius;
      const x = Math.round(Math.cos(a) * r);
      const z = Math.round(Math.sin(a) * r);
      if (get(island, x, topY + 1, z) !== AIR) continue;
      const roll = rng.next();
      if (roll < 0.42) put(island, x, topY + 1, z, SCRAP);
      else if (roll < 0.62) put(island, x, topY + 1, z, rng.chance(0.5) ? HULL : CARBON);
      else if (roll < 0.76) put(island, x, topY + 1, z, CABLE);
      else if (roll < 0.88) put(island, x, topY + 1, z, rng.chance(0.3) ? HAZARD : VENT);
      else put(island, x, topY + 1, z, NAVLIGHT);
    }
  }

  /** A tall relay pylon: base pad, column, lens. Registered with the world for the mission. */
  function relayPylon(island, x, groundY, z, height) {
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        put(island, x + dx, groundY, z + dz, METAL);
        if (dx !== 0 || dz !== 0) put(island, x + dx, groundY + 1, z + dz, GRID);
      }
    }
    for (let i = 1; i <= height; i += 1) put(island, x, groundY + i, z, RELAY);
    put(island, x, groundY + height + 1, z, NAVLIGHT);
    put(island, x + 1, groundY + height, z, NAVLIGHT);
    put(island, x - 1, groundY + height, z, NAVLIGHT);
    put(island, x, groundY + height, z + 1, NAVLIGHT);
    put(island, x, groundY + height, z - 1, NAVLIGHT);
    const relay = {
      id: `${island.id}-relay`,
      island,
      local: [x, groundY + height, z],
      base: [x, groundY, z],
      height,
      name: island.name,
      state: 'dead',      // dead | linked | online
      onlineAt: -1,
      lostAt: -1,
      flash: 0,
    };
    world.relays.push(relay);
    return relay;
  }

  function robotWreck(island, x, y, z, yaw) {
    const dx = Math.round(Math.cos(yaw));
    const dz = Math.round(Math.sin(yaw));
    put(island, x, y, z, METAL);
    put(island, x, y + 1, z, HULL);
    put(island, x + dx, y + 1, z + dz, HULL);
    put(island, x + dx, y, z + dz, GIRDER);
    put(island, x + dx * 2, y + 1, z + dz * 2, METAL);
    put(island, x - dz, y, z + dx, GIRDER);
    if (rng.chance(0.7)) put(island, x + dx * 3, y, z + dz * 3, SCRAP);
    if (rng.chance(0.5)) put(island, x + dx * 2, y + 2, z + dz * 2, NAVLIGHT);
  }

  /** The 13-block broken mech that reads as the main fragment's landmark. */
  function robotTower(island, x, baseY, z) {
    // A wide four-block foot so the thing looks planted on the deck.
    for (let dx = -2; dx <= 2; dx += 1) {
      for (let dz = -2; dz <= 2; dz += 1) {
        if (Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
        put(island, x + dx, baseY, z + dz, dx === 0 && dz === 0 ? ENGINE : METAL);
      }
    }
    // Legs: one whole, one snapped off at the knee.
    for (let y = baseY + 1; y <= baseY + 3; y += 1) {
      put(island, x - 1, y, z, HULL);
      put(island, x + 1, y, z, HULL);
      put(island, x + 1, y, z + 1, HULL);
    }
    put(island, x - 1, baseY + 3, z, SCRAP);
    put(island, x - 2, baseY + 1, z + 1, GIRDER);
    // Hips and torso: a 3-wide blocky chest, engine core showing through the plating.
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        put(island, x + dx, baseY + 4, z + dz, METAL);
        put(island, x + dx, baseY + 5, z + dz, HULL);
        put(island, x + dx, baseY + 6, z + dz, HULL);
        if (dx === 0 && dz === 0) {
          put(island, x, baseY + 5, z, ENGINE);
          put(island, x, baseY + 6, z, ENGINE);
        }
      }
    }
    // Shoulders: wide pads that make the mech silhouette read from far away.
    for (let dx = -3; dx <= 3; dx += 1) {
      put(island, x + dx, baseY + 6, z, dx === 0 ? HULL : METAL);
      if (Math.abs(dx) >= 2) put(island, x + dx, baseY + 7, z, GRID);
    }
    // Left arm hangs; right arm is torn off at the elbow.
    for (let dy = 4; dy <= 6; dy += 1) put(island, x - 3, baseY + dy, z, GIRDER);
    put(island, x - 3, baseY + 3, z, SCRAP);
    put(island, x - 4, baseY + 3, z, SCRAP);
    put(island, x + 3, baseY + 5, z, GIRDER);
    put(island, x + 4, baseY + 6, z + 1, CABLE);
    // Neck, then a head with a big glowing eye and a snapped antenna.
    put(island, x, baseY + 7, z, GIRDER);
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 0; dz += 1) {
        put(island, x + dx, baseY + 8, z + dz, METAL);
        put(island, x + dx, baseY + 9, z + dz, dx === 0 ? HULL : METAL);
      }
    }
    put(island, x, baseY + 8, z + 1, CORE);
    put(island, x, baseY + 9, z + 1, CORE);
    put(island, x + 1, baseY + 9, z + 1, HAZARD);
    put(island, x - 1, baseY + 10, z, GIRDER);
    put(island, x - 1, baseY + 11, z, GIRDER);
    put(island, x, baseY + 12, z, SCRAP);
    put(island, x + 2, baseY + 8, z - 1, CABLE);
    put(island, x - 2, baseY + 8, z - 1, CABLE);
  }

  // ---- COMMAND DECK: the anchored hub --------------------------------------
  const command = isl('command');
  hullDisc(command, 13, 2, 6, { jitter: 1.1 });
  const top = command.surfaceY;

  // Worn deck path from spawn out toward the low-isle jetty, with lamp posts beside it.
  for (let z = 1; z < 12; z += 1) {
    put(command, 0, top, z, z % 3 === 0 ? GRID : METAL);
    put(command, 1, top, z, METAL);
    if (z % 4 === 0) {
      lampPost(command, 2, top + 1, z);
      lampPost(command, -1, top + 1, z);
    }
  }
  for (let x = 1; x < 11; x += 1) {
    put(command, x, top, 0, x % 3 === 0 ? GRID : METAL);
    put(command, x, top, 1, METAL);
    if (x % 4 === 0) lampPost(command, x, top + 1, 2);
  }

  // Landing pad marking near spawn: a dark pad with hazard ticks at its corners only.
  for (let x = 3; x <= 7; x += 1) {
    for (let z = 3; z <= 7; z += 1) {
      const edge = x === 3 || x === 7 || z === 3 || z === 7;
      const corner = (x === 3 || x === 7) && (z === 3 || z === 7);
      put(command, x, top, z, corner ? HAZARD : edge ? METAL : (x === 5 && z === 5 ? NAVLIGHT : GRID));
    }
  }

  // The broken robot tower, and small wrecks around it.
  robotTower(command, 7, top + 1, -5);
  robotWreck(command, -6, top + 1, -4, 0.7);
  robotWreck(command, -8, top + 1, 3, 2.4);
  robotWreck(command, 4, top + 1, 8, 4.1);

  // The first Stabilizer Core, on a small ruin near spawn.
  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dz = -1; dz <= 1; dz += 1) put(command, -5 + dx, top + 1, 2 + dz, dx === 0 && dz === 0 ? GRID : METAL);
  }
  put(command, -5, top + 1, 2, METAL);
  put(command, -5, top + 2, 2, CORE);
  put(command, -6, top + 2, 2, GIRDER);
  put(command, -4, top + 2, 2, GIRDER);
  put(command, -6, top + 3, 2, SCRAP);

  // Antennas, solar arrays, crates, barrels, vents: the deck is never bare.
  antennaMast(command, -10, top + 1, -2, 4);
  antennaMast(command, 10, top + 1, 4, 3);
  antennaMast(command, -3, top + 1, 9, 4);
  antennaMast(command, 11, top + 1, -6, 3);
  antennaMast(command, -9, top + 1, 7, 2);
  solarArray(command, -3, top, -11, 3, 2);
  solarArray(command, 8, top, 8, 2, 3);
  solarArray(command, -11, top, 9, 2, 2);
  crate(command, 3, top + 1, -2);
  crate(command, 4, top + 1, -2);
  crate(command, -2, top + 1, 6);
  barrel(command, 5, top + 1, 5);
  barrel(command, -7, top + 1, -7);
  put(command, 9, top + 1, 0, VENT);
  put(command, -4, top + 1, -8, GLASS);
  put(command, 2, top + 1, -9, HAZARD);
  put(command, 12, top + 1, 0, SCRAP);

  // ---- SENSOR ARRAY: high satellite ---------------------------------------
  const sensor = isl('sensor');
  hullDisc(sensor, 7, 2, 6, { jitter: 0.8 });
  const stop = sensor.surfaceY;
  // A raised platform under the relay so the pylon reads as a base structure.
  for (let dx = -2; dx <= 2; dx += 1) {
    for (let dz = -2; dz <= 2; dz += 1) {
      if (Math.abs(dx) < 2 || Math.abs(dz) < 2) put(sensor, dx, stop + 1, dz, GRID);
    }
  }
  relayPylon(sensor, 0, stop + 1, 0, 3);
  // Broken pillars ringing the relay.
  const pillarAngles = [0.4, 1.9, 3.3, 4.7, 5.7];
  pillarAngles.forEach((a, i) => {
    const x = Math.round(Math.cos(a) * 3.4);
    const z = Math.round(Math.sin(a) * 3.4);
    const h = [4, 2, 5, 1, 3][i];
    for (let y = 1; y <= h; y += 1) put(sensor, x, stop + y, z, y === h ? SCRAP : GIRDER);
    if (h > 2) put(sensor, x + 1, stop + h - 1, z, METAL);
    if (h > 4) put(sensor, x, stop + h + 1, z, NAVLIGHT);
  });
  // Tilted broken dish.
  put(sensor, -4, stop + 1, -3, GIRDER);
  put(sensor, -4, stop + 2, -3, GIRDER);
  put(sensor, -4, stop + 3, -3, METAL);
  for (let dx = -1; dx <= 1; dx += 1) {
    put(sensor, -4 + dx, stop + 4, -3, dx === 0 ? GLASS : METAL);
    put(sensor, -4 + dx, stop + 5, -3, METAL);
  }
  put(sensor, -4, stop + 4, -2, METAL);
  put(sensor, -5, stop + 4, -3, SCRAP);
  // Crystal clusters, crates, a shelter ruin.
  put(sensor, 3, stop + 1, -4, CRYSTAL);
  put(sensor, 4, stop + 1, -4, CRYSTAL);
  put(sensor, 3, stop + 2, -4, CRYSTAL);
  put(sensor, -2, stop + 1, 4, CRYSTAL);
  put(sensor, 5, stop + 1, 2, CRYSTAL);
  crate(sensor, -2, stop + 1, -1);
  crate(sensor, 2, stop + 1, 3);
  // shelter: two walls and a roof slab
  for (let y = 1; y <= 2; y += 1) {
    put(sensor, 4, stop + y, 4, HULL);
    put(sensor, 4, stop + y, 5, HULL);
    put(sensor, 5, stop + y, 6, HULL);
    put(sensor, 6, stop + y, 6, HULL);
  }
  for (let dx = 3; dx <= 7; dx += 1) {
    for (let dz = 4; dz <= 7; dz += 1) {
      const rim = dx === 3 || dx === 7 || dz === 4 || dz === 7;
      put(sensor, dx, stop + 3, dz, rim ? METAL : GRID);
    }
  }
  put(sensor, 3, stop + 3, 4, HAZARD);
  put(sensor, 7, stop + 3, 7, HAZARD);
  put(sensor, 5, stop + 1, 5, METAL);
  put(sensor, 6, stop + 1, 5, CORE);
  put(sensor, 6, stop + 2, 5, CORE);
  put(sensor, 3, stop + 1, 1, SOLAR);
  put(sensor, 2, stop + 1, 1, SOLAR);
  rimLights(sensor, 7, stop, 10);
  scatterDebris(sensor, 7, stop, 26);

  // ---- ENGINEERING: low satellite -----------------------------------------
  const low = isl('engineering');
  hullDisc(low, 7, 2, 6, { jitter: 0.8 });
  const lowTop = low.surfaceY;
  relayPylon(low, 0, lowTop, 0, 2);
  // Generator pillar ruin with ground pipes running off it.
  for (let y = 1; y <= 4; y += 1) put(low, 3, lowTop + y, -2, y === 2 ? HAZARD : ENGINE);
  put(low, 3, lowTop + 5, -2, SCRAP);
  put(low, 4, lowTop + 1, -2, ENGINE);
  for (let x = 1; x <= 3; x += 1) put(low, x, lowTop + 1, -2, CABLE);
  for (let z = -1; z <= 2; z += 1) put(low, 1, lowTop + 1, z, CABLE);
  put(low, 1, lowTop + 1, 3, VENT);
  // Fuel tanks with hazard stripes.
  for (let y = 1; y <= 3; y += 1) {
    put(low, -3, lowTop + y, 2, y === 2 ? HAZARD : METAL);
    put(low, -4, lowTop + y, 2, y === 2 ? HAZARD : METAL);
    put(low, -3, lowTop + y, 3, y === 2 ? HAZARD : METAL);
    put(low, -4, lowTop + y, 3, y === 2 ? HAZARD : METAL);
  }
  put(low, -3, lowTop + 4, 2, VENT);
  // Crane arm.
  for (let y = 1; y <= 4; y += 1) put(low, 3, lowTop + y, 3, GIRDER);
  put(low, 2, lowTop + 5, 3, GIRDER);
  put(low, 1, lowTop + 5, 3, GIRDER);
  put(low, 0, lowTop + 5, 3, GIRDER);
  put(low, 0, lowTop + 4, 3, CABLE);
  put(low, 0, lowTop + 3, 3, CABLE);
  put(low, 0, lowTop + 2, 3, SCRAP);
  // Crates and a solar array.
  crate(low, -2, lowTop + 1, -4);
  crate(low, -1, lowTop + 1, -4);
  solarArray(low, 2, lowTop, -6, 3, 2);
  put(low, -5, lowTop + 1, -1, CORE);
  put(low, 5, lowTop + 1, 4, CRYSTAL);
  put(low, 4, lowTop + 1, -5, CORE);
  rimLights(low, 7, lowTop, 10);
  scatterDebris(low, 7, lowTop, 26);

  // ---- REACTOR SECTION: the foundry ---------------------------------------
  const foundry = isl('reactor');
  hullDisc(foundry, 6, 2, 6, { jitter: 0.7 });
  const fTop = foundry.surfaceY;
  relayPylon(foundry, 0, fTop, 0, 3);
  // Forge: furnace stack with a glowing mouth and a chimney.
  for (let y = 1; y <= 3; y += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      put(foundry, 3 + dx, fTop + y, 2, y === 1 ? ENGINE : METAL);
      put(foundry, 3 + dx, fTop + y, 3, y === 1 ? ENGINE : HULL);
    }
  }
  put(foundry, 3, fTop + 1, 2, CORE);
  put(foundry, 2, fTop + 1, 2, CORE);
  put(foundry, 4, fTop + 1, 2, HAZARD);
  for (let y = 4; y <= 6; y += 1) put(foundry, 3, fTop + y, 2, y === 5 ? VENT : ENGINE);
  put(foundry, 3, fTop + 7, 2, NAVLIGHT);
  // Ingot stacks and a workbench.
  for (let x = -4; x <= -2; x += 1) {
    put(foundry, x, fTop + 1, -3, METAL);
    put(foundry, x, fTop + 1, -4, METAL);
  }
  put(foundry, -5, fTop + 2, -3, METAL);
  put(foundry, 1, fTop + 1, 4, METAL);
  put(foundry, 2, fTop + 1, 4, VENT);
  put(foundry, 1, fTop + 2, 4, HAZARD);
  // Conveyor segments: flat dark tiles with edge lights.
  for (let x = -1; x <= 4; x += 1) {
    put(foundry, x, fTop, -1, CARBON);
    put(foundry, x, fTop, -2, METAL);
    if (x % 2 === 0) put(foundry, x, fTop + 1, -3, NAVLIGHT);
  }
  // Cores visibly embedded in the hull, waiting to be cut out.
  put(foundry, -3, fTop + 1, 3, CORE);
  put(foundry, 5, fTop + 1, 0, CORE);
  put(foundry, -1, fTop + 1, -5, CORE);
  put(foundry, 4, fTop + 1, 4, CRYSTAL);
  put(foundry, -4, fTop + 1, 1, HAZARD);
  rimLights(foundry, 6, fTop, 9);
  scatterDebris(foundry, 6, fTop, 22);

  // ---- MAST: the tall thin fragment ---------------------------------------
  const mast = isl('mast');
  // Tapering column, 16 blocks tall, with a small deck at the base.
  for (let x = -4; x <= 4; x += 1) {
    for (let z = -4; z <= 4; z += 1) {
      if (Math.hypot(x, z) > 4.2) continue;
      put(mast, x, 2, z, DECK);
      put(mast, x, 1, z, HULL);
      put(mast, x, 0, z, HULL);
      put(mast, x, -1, z, GIRDER);
    }
  }
  let mastTop = 2;
  for (let y = 3; y <= 10; y += 1) {
    const r = y < 6 ? 3 : y < 9 ? 2 : 1;
    for (let x = -r; x <= r; x += 1) {
      for (let z = -r; z <= r; z += 1) {
        if (Math.abs(x) === r && Math.abs(z) === r) continue;
        put(mast, x, y, z, y % 3 === 0 ? GIRDER : HULL);
      }
    }
    mastTop = y;
  }
  for (let y = 11; y <= 14; y += 1) {
    put(mast, 0, y, 0, GIRDER);
    if (y === 12) put(mast, 1, y, 0, GIRDER);
    mastTop = y;
  }
  // Partial spiral stair: every other step is missing; the player finishes the climb.
  for (let i = 0; i < 12; i += 1) {
    if (i % 3 === 2) continue;
    const a = i * 0.9;
    const r = 3.4 - i * 0.12;
    const x = Math.round(Math.cos(a) * r);
    const z = Math.round(Math.sin(a) * r);
    put(mast, x, 3 + i, z, GRID);
  }
  // The relay at the very top, reached by building upward.
  relayPylon(mast, 0, mastTop + 1, 0, 1);
  // Hanging cables down the side.
  for (let y = 4; y <= 12; y += 2) {
    put(mast, 2, y, 2, CABLE);
    put(mast, -2, y - 1, 1, CABLE);
  }
  // Antenna shrine at mid height.
  put(mast, 2, 9, -1, METAL);
  put(mast, 2, 10, -1, GIRDER);
  put(mast, 2, 11, -1, NAVLIGHT);
  put(mast, -2, 7, -2, CORE);
  // Slow ring of floating debris blocks around the spire.
  for (let i = 0; i < 14; i += 1) {
    const a = (i / 14) * Math.PI * 2;
    const r = 6.5 + rng.range(-1, 1);
    const x = Math.round(Math.cos(a) * r);
    const z = Math.round(Math.sin(a) * r);
    const y = rng.int(3, 12);
    put(mast, x, y, z, rng.chance(0.5) ? SCRAP : (rng.chance(0.5) ? HULL : GIRDER));
  }
  scatterDebris(mast, 4, 2, 14);

  // ---- Drift stepping stones toward ENGINEERING (anchored debris, not an isle) ----
  const debris = world.byId.debris;
  const stones = [
    [0, 6, 18, 3],
    [1, 4, 22, 2],
    [0, 2, 25, 3],
    [-1, 0, 28, 2],
  ];
  stones.forEach(([x, y, z, w], i) => {
    for (let dx = -Math.floor(w / 2); dx <= Math.floor(w / 2); dx += 1) {
      for (let dz = -Math.floor(w / 2); dz <= Math.floor(w / 2); dz += 1) {
        put(debris, x + dx, y, z + dz, i === 0 ? DECK : HULL);
        if (i !== 0) put(debris, x + dx, y - 1, z + dz, GIRDER);
      }
    }
    put(debris, x, y + 1, z, i % 2 === 0 ? NAVLIGHT : SCRAP);
    put(debris, x + 2, y + 1, z - 1, CABLE);
  });

  // The hub relay: the command deck's own link, online from the first second.
  const hubRelay = relayPylon(command, -8, top + 1, -8, 4);
  hubRelay.isHub = true;

  // ---- Rogue sentinels: one over each fragment's business -------------------
  world.sentinels = [
    { island: command, center: [2, 7, -2], radius: 3.4, phase: 0.2 },
    { island: sensor, center: [0, stop + 5, 2], radius: 3.0, phase: 1.5 },
    { island: low, center: [0, lowTop + 4.5, -2], radius: 2.7, phase: 2.7 },
    { island: foundry, center: [1, fTop + 4.5, 3], radius: 2.6, phase: 3.9 },
    { island: mast, center: [0, 9, 6], radius: 4.6, phase: 5.2 },
  ];

  // ---- DATA VAULTS under the command deck ---------------------------------
  makeVaults(api, world, rng, command, 6);

  // Keep the spawn pad clear whatever the scatter threw down.
  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dz = -1; dz <= 1; dz += 1) {
      for (let dy = 3; dy <= 5; dy += 1) clear(command, dx, dy, dz);
    }
  }
  world.spawn = [0.5, top + 1.02, 0.5];
}

/** Six shallow data vaults, each with a glowing conduit breaking the surface above it. */
function makeVaults(api, world, rng, island, count) {
  const top = island.surfaceY;
  const angles = [0.35, 1.15, 2.05, 2.85, 3.9, 5.25];
  for (let i = 0; i < count; i += 1) {
    const angle = angles[i];
    const radius = 6.5 + (i % 3) * 1.8;
    const x = Math.round(Math.cos(angle) * radius);
    const z = Math.round(Math.sin(angle) * radius);
    // Try a few nearby spots so a vault never lands on the robot tower or the landing pad.
    let cx = x;
    let cz = z;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      let blocked = false;
      for (let dx = -2; dx <= 2 && !blocked; dx += 1) {
        for (let dz = -2; dz <= 2 && !blocked; dz += 1) {
          if (api.blockAtLocal(island, cx + dx, top + 2, cz + dz) !== AIR) blocked = true;
        }
      }
      if (!blocked) break;
      cx += 2;
      cz += 1;
    }
    const depth = 2 + (i % 3);
    const floor = top - depth;
    // Carve a 2x2 chamber, two high.
    for (let dx = 0; dx <= 1; dx += 1) {
      for (let dz = 0; dz <= 1; dz += 1) {
        for (let dy = 1; dy <= 2; dy += 1) api.setLocal(island, cx + dx, floor + dy, cz + dz, AIR, false);
      }
    }
    // Cracked warning ring on the chamber floor.
    api.setLocal(island, cx, floor, cz, SCRAP, false);
    api.setLocal(island, cx + 1, floor, cz + 1, HAZARD, false);
    // The cache crystal at the back of the chamber.
    api.setLocal(island, cx, floor + 1, cz, CONDUIT, false);
    const cache = { chunk: [cx, floor, cz] };
    void cache;
    api.setLocal(island, cx + 1, floor + 1, cz, CACHE, false);
    // Seals: 2-3 glowing conduits embedded in the chamber wall.
    const seals = [];
    const sealSpots = [
      [cx - 1, floor + 1, cz],
      [cx + 2, floor + 2, cz],
      [cx, floor + 1, cz + 2],
    ];
    const sealCount = 2 + (i % 2);
    for (let s = 0; s < sealCount; s += 1) {
      const [sx, sy, sz] = sealSpots[s];
      api.setLocal(island, sx, sy, sz, CONDUIT, false);
      seals.push([sx, sy, sz]);
    }
    // The conduit that breaks the surface: the player's hint from above.
    api.setLocal(island, cx, top, cz, CONDUIT, false);
    api.setLocal(island, cx + 1, top, cz + 1, CONDUIT, false);
    // A short trail of conduit chips on the deck around the entrance.
    api.setLocal(island, cx + 2, top, cz, GRID, false);
    api.setLocal(island, cx - 1, top, cz + 1, HAZARD, false);
    world.vaults.push({
      id: `vault-${i}`,
      island,
      x: cx,
      z: cz,
      floor,
      ceiling: floor + 2,
      cacheLocal: [cx + 1, floor + 1, cz],
      surfaceLocal: [cx, top, cz],
      seals,
      sealed: true,
      collected: false,
      sealCount,
    });
  }
}
