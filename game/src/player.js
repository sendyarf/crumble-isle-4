// The last repair drone: walking, sprinting, jumping, edge-catch bridging, the mining cutter with its
// short progress bar, ghost-outlined placement, the dash, and inheriting the drift of whatever
// fragment is underfoot. Collision is an axis-by-axis AABB sweep against the voxel world.
import { AIR, BLOCKS, MOORING, WORLD } from './config.js';

const HW = 0.3;
const HEIGHT = 1.8;

export function createPlayer(api, world) {
  const player = {
    pos: [0, 0, 0],
    vel: [0, 0, 0],
    yaw: 0,
    pitch: 0,
    onGround: false,
    standingIsland: null,
    walkPhase: 0,
    step: 0,
    spawn: [0, 0, 0],
    target: null,
    ghost: null,
    mining: { key: null, progress: 0, cooldown: 0 },
    placeTimer: 0,
    bob: 0,
  };

  function reset(spawn) {
    player.pos = [spawn[0], spawn[1], spawn[2]];
    player.vel = [0, 0, 0];
    player.spawn = spawn.slice();
    player.onGround = false;
    player.standingIsland = null;
    player.mining = { key: null, progress: 0, cooldown: 0 };
    player.target = null;
    player.ghost = null;
  }

  const solidAt = (x, y, z) => {
    const hit = api.blockAtWorld(x, y, z);
    return hit ? Boolean(BLOCKS[hit.id].solid) : false;
  };

  function collides(p) {
    const x0 = Math.floor(p[0] - HW);
    const x1 = Math.floor(p[0] + HW);
    const y0 = Math.floor(p[1]);
    const y1 = Math.floor(p[1] + HEIGHT);
    const z0 = Math.floor(p[2] - HW);
    const z1 = Math.floor(p[2] + HW);
    for (const island of world.islands) {
      const ox = island.offset[0];
      const oy = island.offset[1];
      const oz = island.offset[2];
      const lx0 = Math.floor(x0 - ox);
      const lx1 = Math.floor(x1 - ox);
      const ly0 = Math.floor(y0 - oy);
      const ly1 = Math.floor(y1 - oy);
      const lz0 = Math.floor(z0 - oz);
      const lz1 = Math.floor(z1 - oz);
      for (let lx = lx0; lx <= lx1; lx += 1) {
        for (let ly = ly0; ly <= ly1; ly += 1) {
          for (let lz = lz0; lz <= lz1; lz += 1) {
            const id = island.blocks.get((lx + 128) + (ly + 128) * 256 + (lz + 128) * 65536);
            if (!id) continue;
            if (!BLOCKS[id] || !BLOCKS[id].solid) continue;
            const bx = lx + ox;
            const by = ly + oy;
            const bz = lz + oz;
            if (bx + 1 <= p[0] - HW || bx >= p[0] + HW) continue;
            if (by + 1 <= p[1] || by >= p[1] + HEIGHT) continue;
            if (bz + 1 <= p[2] - HW || bz >= p[2] + HW) continue;
            return true;
          }
        }
      }
    }
    return false;
  }

  function moveAxis(axis, amount) {
    if (amount === 0) return false;
    const steps = Math.max(1, Math.ceil(Math.abs(amount) / 0.2));
    const step = amount / steps;
    let blocked = false;
    for (let i = 0; i < steps; i += 1) {
      const test = player.pos.slice();
      test[axis] += step;
      if (collides(test)) {
        blocked = true;
        break;
      }
      player.pos = test;
    }
    return blocked;
  }

  /** Find the fragment under the player's feet, so the drone can ride its drift. */
  function standCheck() {
    const below = api.blockAtWorld(player.pos[0], player.pos[1] - 0.12, player.pos[2]);
    if (below && BLOCKS[below.id].solid) {
      player.standingIsland = below.island;
      return true;
    }
    // Also accept a block barely inside the feet box (landing on a corner).
    const near = api.blockAtWorld(player.pos[0], player.pos[1] - 0.02, player.pos[2]);
    if (near && BLOCKS[near.id].solid) {
      player.standingIsland = near.island;
      return true;
    }
    player.standingIsland = null;
    return false;
  }

  /** Walking off a cliff is the one thing a bridging drone must never do by accident. */
  function supportedAt(x, z) {
    return solidAt(x, player.pos[1] - 0.12, z) || solidAt(x, player.pos[1] - 0.55, z);
  }

  /** A voxel ray march from the eye; returns the first solid block and the face it was hit on. */
  function raycast(reach) {
    const eye = [player.pos[0], player.pos[1] + WORLD.eye, player.pos[2]];
    const cp = Math.cos(player.pitch);
    const dir = [Math.sin(player.yaw) * cp, Math.sin(player.pitch), -Math.cos(player.yaw) * cp];
    const stepSize = 0.035;
    let lastCell = null;
    for (let t = 0; t <= reach; t += stepSize) {
      const x = eye[0] + dir[0] * t;
      const y = eye[1] + dir[1] * t;
      const z = eye[2] + dir[2] * t;
      const cell = [Math.floor(x), Math.floor(y), Math.floor(z)];
      if (lastCell && cell[0] === lastCell[0] && cell[1] === lastCell[1] && cell[2] === lastCell[2]) continue;
      const hit = api.blockAtWorld(x, y, z);
      if (hit && BLOCKS[hit.id].solid) {
        let normal = [0, 1, 0];
        if (lastCell) {
          normal = [lastCell[0] - cell[0], lastCell[1] - cell[1], lastCell[2] - cell[2]];
          const n = Math.hypot(...normal) || 1;
          normal = [normal[0] / n, normal[1] / n, normal[2] / n];
        }
        return { island: hit.island, id: hit.id, local: hit.local, world: cell, pos: hit.local, normal, distance: t };
      }
      lastCell = cell;
    }
    return null;
  }

  /**
   * Bridging assist: looking steeply down at the block underfoot offers the next block outward
   * instead of a block inside the drone, so holding C at the rim and clicking always extends the
   * bridge. This is the "aim at the side of the block you stand on" rule made forgiving.
   */
  function bridgeAssist() {
    if (player.pitch > -0.7) return null;
    const below = api.blockAtWorld(player.pos[0], player.pos[1] - 0.1, player.pos[2]);
    if (!below) return null;
    const fx = Math.sin(player.yaw);
    const fz = -Math.cos(player.yaw);
    if (Math.abs(fx) < 0.25 && Math.abs(fz) < 0.25) return null;
    const island = below.island;
    const lx = below.local[0] + Math.round(fx);
    const ly = below.local[1];
    const lz = below.local[2] + Math.round(fz);
    const dx = island.offset[0] + lx + 0.5;
    const dy = island.offset[1] + ly + 0.5;
    const dz = island.offset[2] + lz + 0.5;
    const reach = game_reach;
    if (Math.hypot(dx - player.pos[0], dy - (player.pos[1] + WORLD.eye), dz - player.pos[2]) > reach) return null;
    if (api.blockAtLocal(island, lx, ly, lz) !== AIR) return null;
    return { pos: [island.offset[0] + lx, island.offset[1] + ly, island.offset[2] + lz], island, local: [lx, ly, lz] };
  }

  let game_reach = WORLD.reach;

  function updateTarget(reach) {
    game_reach = reach;
    const hit = raycast(reach);
    player.target = hit
      ? {
        island: hit.island,
        local: hit.local,
        id: hit.id,
        normal: hit.normal,
        pos: [hit.island.offset[0] + hit.local[0], hit.island.offset[1] + hit.local[1], hit.island.offset[2] + hit.local[2]],
      }
      : null;
    if (player.target) {
      const g = player.target;
      const gx = g.local[0] + Math.round(g.normal[0]);
      const gy = g.local[1] + Math.round(g.normal[1]);
      const gz = g.local[2] + Math.round(g.normal[2]);
      const inside = api.blockAtLocal(g.island, gx, gy, gz) !== AIR;
      const wx = gx + g.island.offset[0];
      const wy = gy + g.island.offset[1];
      const wz = gz + g.island.offset[2];
      const overlaps = wx + 1 > player.pos[0] - HW && wx < player.pos[0] + HW
        && wy + 1 > player.pos[1] && wy < player.pos[1] + HEIGHT
        && wz + 1 > player.pos[2] - HW && wz < player.pos[2] + HW;
      player.ghost = inside || overlaps ? null : { pos: [wx, wy, wz], island: g.island, local: [gx, gy, gz] };
    } else {
      player.ghost = null;
    }
    if (!player.ghost || (player.target && player.target.local[1] < Math.floor(player.pos[1]))) {
      const assist = bridgeAssist();
      if (assist) player.ghost = assist;
    }
  }

  function update(dt, controls, game) {
    // Ride the fragment: apply its drift delta to the drone standing on it.
    if (player.standingIsland && !player.standingIsland.anchored && player.standingIsland.moored === false) {
      const island = player.standingIsland;
      player.pos[0] += island.offset[0] - island.prevOffset[0];
      player.pos[1] += island.offset[1] - island.prevOffset[1];
      player.pos[2] += island.offset[2] - island.prevOffset[2];
    }

    const forward = [Math.sin(player.yaw), 0, -Math.cos(player.yaw)];
    const right = [Math.cos(player.yaw), 0, Math.sin(player.yaw)];
    let mx = forward[0] * controls.forward + right[0] * controls.strafe;
    let mz = forward[2] * controls.forward + right[2] * controls.strafe;
    const len = Math.hypot(mx, mz);
    if (len > 1) {
      mx /= len;
      mz /= len;
    }
    const speed = controls.sprint ? WORLD.sprint : WORLD.walk;

    if (game.dashTime > 0) {
      player.vel[0] = game.dashDir[0] * 24;
      player.vel[2] = game.dashDir[2] * 24;
      player.vel[1] = Math.max(player.vel[1], 0.4);
      game.dashTime -= dt;
    } else if (player.onGround) {
      player.vel[0] = mx * speed;
      player.vel[2] = mz * speed;
    } else {
      const targetX = mx * speed;
      const targetZ = mz * speed;
      player.vel[0] += (targetX - player.vel[0]) * Math.min(1, dt * 3.5);
      player.vel[2] += (targetZ - player.vel[2]) * Math.min(1, dt * 3.5);
    }

    player.vel[1] -= WORLD.gravity * dt;
    if (controls.jump && player.onGround) {
      player.vel[1] = WORLD.jump;
      player.onGround = false;
    }
    player.vel[1] = Math.max(player.vel[1], -38);

    let dx = player.vel[0] * dt;
    let dz = player.vel[2] * dt;

    // Edge-catch: holding C refuses to walk off the block underfoot while bridging.
    if (controls.edgeCatch && player.onGround && !controls.jump) {
      if (!supportedAt(player.pos[0] + dx, player.pos[2])) dx = 0;
      if (!supportedAt(player.pos[0] + dx, player.pos[2] + dz)) dz = 0;
    }

    if (moveAxis(0, dx)) player.vel[0] = 0;
    if (moveAxis(2, dz)) player.vel[2] = 0;
    const blockedY = moveAxis(1, player.vel[1] * dt);
    if (blockedY) {
      if (player.vel[1] < 0) {
        player.onGround = true;
      }
      player.vel[1] = 0;
    } else {
      player.onGround = false;
    }
    const onSomething = standCheck();
    if (onSomething && player.vel[1] <= 0.01) player.onGround = true;
    if (!onSomething && player.vel[1] > 0.2) player.onGround = false;

    // Footstep bob and the walking sound tick.
    const horizontal = Math.hypot(player.vel[0], player.vel[2]);
    if (player.onGround && horizontal > 0.5) {
      player.walkPhase += dt * horizontal * 1.8;
      player.step += dt * horizontal;
      if (player.step > 2.2) {
        player.step = 0;
        game.audio.tick();
      }
    } else {
      player.walkPhase += dt * 0.4;
    }
    player.bob = player.onGround ? Math.sin(player.walkPhase * 3.2) * 0.035 : 0;

    if (player.pos[1] < -52) game.fallIntoVoid();
  }

  /** Mine the aimed block; `active` is the mouse button state. */
  function mine(dt, active, game) {
    if (!player.target) {
      player.mining = { key: null, progress: 0, cooldown: 0 };
      return;
    }
    const t = player.target;
    const key = `${t.island.id}:${t.local.join(',')}`;
    const def = BLOCKS[t.id];
    if (!def || !Number.isFinite(def.hard)) {
      if (active && def) game.toast('HULL TOO THICK', 'the relay pylon will not cut');
      player.mining = { key: null, progress: 0, cooldown: 0 };
      return;
    }
    if (!active) {
      player.mining.progress = Math.max(0, player.mining.progress - dt * 2.4);
      if (player.mining.key !== key) player.mining = { key, progress: 0, cooldown: 0 };
      return;
    }
    if (player.mining.key !== key) player.mining = { key, progress: 0, cooldown: 0 };
    const gripFactor = game.progression.state.grip ? 1 / 1.4 : 1;
    const hardness = Math.max(WORLD.mineBase, Math.min(WORLD.mineHard, def.hard * gripFactor));
    player.mining.progress += dt / hardness;
    player.mining.cooldown -= dt;
    if (player.mining.cooldown <= 0) {
      player.mining.cooldown = 0.11;
      game.audio.tick();
      const cx = t.pos[0] + 0.5 + (Math.random() - 0.5) * 0.8;
      const cy = t.pos[1] + 0.5 + (Math.random() - 0.5) * 0.8;
      const cz = t.pos[2] + 0.5 + (Math.random() - 0.5) * 0.8;
      game.particles.spawn([cx, cy, cz], {
        vel: [0, 0.8, 0], life: 0.35, color: [0.5, 0.85, 1.0], size: 0.08, drag: 0.4,
      });
    }
    if (player.mining.progress >= 1) {
      game.breakBlock(t);
      player.mining = { key: null, progress: 0, cooldown: 0 };
    }
  }

  /** Place the held block into the ghost cell. */
  function place(game) {
    if (!player.ghost) return false;
    const slot = game.hotbar[game.selected];
    if (!slot || !slot.item || slot.count <= 0) {
      game.toast('EMPTY SLOT', 'mine blocks to fill it');
      game.audio.error();
      return false;
    }
    const item = game.items[slot.item];
    if (!item) return false;
    const g = player.ghost;
    api.setLocal(g.island, g.local[0], g.local[1], g.local[2], item.block, true);
    slot.count -= 1;
    if (slot.count <= 0) slot.count = 0;
    game.audio.place();
    game.particles.burst([g.pos[0] + 0.5, g.pos[1] + 0.5, g.pos[2] + 0.5], 8, {
      speed: 1.2, color: [0.1, 0.95, 1.0], life: 0.4, size: 0.08,
    });
    game.vertexCount = null;
    if (item.block === MOORING) game.placeMooring(g.island, g.local);
    game.swing = 1;
    return true;
  }

  function rayDir() {
    const cp = Math.cos(player.pitch);
    return [Math.sin(player.yaw) * cp, Math.sin(player.pitch), -Math.cos(player.yaw) * cp];
  }

  return { player, reset, update, mine, place, updateTarget, raycast, rayDir, collides, supportedAt };
}
