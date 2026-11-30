// Rogue sentinels: five hovering defense drones, one per guarded fragment. They start dormant, waking
// one at a time as relays come online, then patrol, lock on, chase (never faster than a sprint) and
// knock the drone back on contact. Their glowing underside core is the weak point: three cuts with the
// mining tool disable one, and it respawns sixty seconds later so the pressure returns.
import { WORLD } from './config.js';

export function createSentinels(world) {
  const list = world.sentinels.map((spec, i) => ({
    index: i,
    island: spec.island,
    center: spec.center,
    radius: spec.radius,
    phase: spec.phase,
    pos: [0, 0, 0],
    state: 'dormant',
    hp: WORLD.sentinelCharge,
    aim: [0, 0, 0],
    spin: 0,
    ringAngle: 0,
    alertTimer: 0,
    hitFlash: 0,
    cooldown: 0,
    respawnAt: -1,
    hidden: false,
    spinPhase: spec.phase,
  }));

  function homePosition(s, clock) {
    const island = s.island;
    const a = s.phase + clock * 0.22;
    return [
      s.center[0] + Math.cos(a) * s.radius + island.offset[0],
      s.center[1] + Math.sin(clock * 0.8 + s.phase) * 0.4 + island.offset[1],
      s.center[2] + Math.sin(a) * s.radius + island.offset[2],
    ];
  }

  function islandDistance(island, pos) {
    return Math.hypot(pos[0] - island.offset[0], pos[2] - island.offset[2]);
  }

  function reset(s) {
    s.state = 'dormant';
    s.hp = WORLD.sentinelCharge;
    s.hidden = false;
    s.respawnAt = -1;
    s.cooldown = 0;
    s.hitFlash = 0;
  }

  function update(dt, game) {
    const clock = game.drift.state.clock;
    const awake = game.awakeSentinels;
    for (const s of list) {
      s.spin += dt * 0.8;
      s.ringAngle += dt * (s.state === 'chase' ? 3.4 : 1.1);
      s.hitFlash = Math.max(0, s.hitFlash - dt * 4);
      s.cooldown = Math.max(0, s.cooldown - dt);

      if (s.state === 'disabled') {
        s.pos[1] -= dt * 5.5;
        s.spin += dt * 4;
        if (s.pos[1] < s.island.offset[1] - 26) s.hidden = true;
        if (clock >= s.respawnAt) {
          reset(s);
          const home = homePosition(s, clock);
          s.pos = home;
          game.toast('SENTINEL REBOOTED', 'the wreck is guarding its fragment again');
        }
        continue;
      }

      const home = homePosition(s, clock);
      if (s.state === 'dormant') {
        s.pos = home;
        s.aim = [0, 0, -1];
        if (s.index < awake) {
          const d = Math.hypot(game.player.pos[0] - s.pos[0], game.player.pos[1] - s.pos[1], game.player.pos[2] - s.pos[2]);
          if (d < WORLD.sentinelRange && islandDistance(s.island, game.player.pos) < s.island.radius + 3) {
            s.state = 'alert';
            s.alertTimer = 0.55;
            game.audio.chirp();
          }
        }
        continue;
      }

      const player = game.player.pos;
      const dx = player[0] - s.pos[0];
      const dy = player[1] + 1.3 - s.pos[1];
      const dz = player[2] - s.pos[2];
      const dist = Math.hypot(dx, dy, dz);
      const len = Math.max(0.001, Math.hypot(dx, dy, dz));
      s.aim = [dx / len, dy / len, dz / len];

      if (s.state === 'alert') {
        s.alertTimer -= dt;
        s.pos[1] += Math.sin(clock * 10) * dt * 0.3;
        if (s.alertTimer <= 0) s.state = 'chase';
        continue;
      }

      if (s.state === 'chase') {
        // Sentinels guard their own fragment. They break off at its edge and never chase onto a bridge.
        const edge = islandDistance(s.island, player) > s.island.radius + 2.5;
        const tooFar = dist > WORLD.sentinelRange * 2.6;
        if (edge || tooFar) {
          s.state = 'return';
          continue;
        }
        const speed = WORLD.sentinelSpeed;
        const step = Math.min(speed * dt, Math.max(0, dist - 1.0));
        s.pos[0] += (dx / len) * step;
        s.pos[1] += (dy / len) * step * 0.7;
        s.pos[2] += (dz / len) * step;
        const islandOut = islandDistance(s.island, s.pos);
        if (islandOut > s.island.radius + 2.5) {
          const k = (s.island.radius + 2.5) / islandOut;
          s.pos[0] = s.island.offset[0] + (s.pos[0] - s.island.offset[0]) * k;
          s.pos[2] = s.island.offset[2] + (s.pos[2] - s.island.offset[2]) * k;
        }
        if (dist < 1.45 && s.cooldown <= 0) {
          s.cooldown = 2.2;
          game.knockback(s);
        }
        continue;
      }

      // returning to the patrol loop
      const hx = home[0] - s.pos[0];
      const hy = home[1] - s.pos[1];
      const hz = home[2] - s.pos[2];
      const hd = Math.hypot(hx, hy, hz);
      if (hd < 0.2) {
        s.state = 'dormant';
      } else {
        const step = Math.min(3.2 * dt, hd);
        s.pos[0] += (hx / hd) * step;
        s.pos[1] += (hy / hd) * step;
        s.pos[2] += (hz / hd) * step;
      }
    }
  }

  /** A mining-tool hit on a sentinel's underside core. */
  function hit(s, game) {
    if (s.state === 'disabled' || s.hidden) return false;
    s.hp -= 1;
    s.hitFlash = 1;
    game.audio.hit();
    game.particles.burst([s.pos[0], s.pos[1] - 0.4, s.pos[2]], 10, { speed: 2, color: [0.4, 0.95, 1.0], life: 0.5, size: 0.1 });
    if (s.hp <= 0) {
      s.state = 'disabled';
      s.respawnAt = game.drift.state.clock + WORLD.sentinelRespawn;
      game.cores += 1;
      game.sentinelsDisabled += 1;
      game.score.add('sentinel', 250, game);
      game.audio.disabled();
      game.particles.burst([s.pos[0], s.pos[1], s.pos[2]], 34, { speed: 3.2, color: [1.0, 0.55, 0.15], life: 0.9, size: 0.12, gravity: 6 });
      game.toast('SENTINEL DISABLED', '+1 Stabilizer Core');
      return true;
    }
    return false;
  }

  /** Which sentinel the player is aiming at, if any (short reach, core only). */
  function aimed(game) {
    const body = game.player.pos;
    const cp = Math.cos(game.player.pitch);
    const pos = [body[0], body[1] + 1.62, body[2]];
    const dir = [Math.sin(game.player.yaw) * cp, Math.sin(game.player.pitch), -Math.cos(game.player.yaw) * cp];
    let best = null;
    let bestT = Infinity;
    for (const s of list) {
      if (s.state === 'disabled' || s.hidden) continue;
      const cx = s.pos[0] - pos[0];
      const cy = s.pos[1] - 0.35 - pos[1];
      const cz = s.pos[2] - pos[2];
      const t = cx * dir[0] + cy * dir[1] + cz * dir[2];
      if (t < 0 || t > game.reach()) continue;
      const px = cx - dir[0] * t;
      const py = cy - dir[1] * t;
      const pz = cz - dir[2] * t;
      const dist = Math.hypot(px, py, pz);
      if (dist < 0.7 && t < bestT) {
        best = s;
        bestT = t;
      }
    }
    return best;
  }

  function resetAll(clock) {
    for (const s of list) {
      reset(s);
      s.pos = homePosition(s, clock);
    }
  }

  return { list, update, hit, aimed, resetAll };
}
