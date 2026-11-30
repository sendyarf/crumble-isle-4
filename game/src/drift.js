// The twist: every satellite fragment drifts on its own smooth sine path — horizontal sway plus a
// vertical bob, each with its own period and phase, predictable and readable. Amplitudes grow as the
// run goes on, a drift surge triples the speed for ten seconds, and a mooring pylon freezes an isle
// where it stands. The command deck is the anchored hub and never moves.
import { WORLD } from './config.js';

export function createDrift(world) {
  const state = {
    clock: 0,            // seconds since the run started (the mission clock)
    driftClock: 0,       // the drift's own clock, which races during a surge
    ampMul: 1,
    ampTarget: 1,
    surge: 'none',       // none | warned | active | done
    surgeAt: -1,
    surgeStart: -1,
    surgeEnd: -1,
    surgeWarnAt: -1,
    surgeUsed: false,
    surgeNotice: 0,
  };

  const baseOffset = (island, t) => {
    if (island.anchored || island.drift.period <= 0) return island.base.slice();
    const amp = island.drift.amp * state.ampMul;
    const w = (Math.PI * 2) / island.drift.period;
    const a = w * t + island.drift.phase;
    const sway = Math.cos(a) * amp;
    const swayZ = Math.sin(a * 0.83 + 0.6) * amp * 0.75;
    const bob = Math.sin(a * 0.61 + 1.3) * amp * 0.35;
    return [island.base[0] + sway, island.base[1] + bob, island.base[2] + swayZ];
  };

  /** Where an island will be at drift-clock `t`, without touching live state (used for paths). */
  function predict(island, t) {
    if (island.anchored || island.drift.period <= 0) return island.base.slice();
    if (island.moored) return island.offset.slice();
    return baseOffset(island, t);
  }

  function startSurge(game) {
    state.surge = 'active';
    state.surgeStart = state.clock;
    state.surgeEnd = state.clock + WORLD.surgeLength;
    state.ampTarget = 1.25;
    game.audio.alarm();
    game.shake = Math.max(game.shake, 0.6);
    game.toast('DRIFT SURGE', 'every unmoored isle lurches — hold on');
    game.particles.burst([game.player.pos[0], game.player.pos[1] + 1, game.player.pos[2]], 24, {
      speed: 5, color: [1.0, 0.7, 0.15], life: 1.2, gravity: 0,
    });
  }

  function update(dt, game) {
    state.clock += dt;
    // Amplitude eases toward its target so the surge's permanent increase never teleports an isle.
    if (Math.abs(state.ampMul - state.ampTarget) > 0.0005) {
      const step = Math.min(0.5 * dt, Math.abs(state.ampTarget - state.ampMul));
      state.ampMul += Math.sign(state.ampTarget - state.ampMul) * step;
    }
    // The drift slowly speeds up over the run.
    const ramp = 1 + 0.28 * Math.min(1, state.clock / WORLD.clock);

    const surgeSpeed = state.surge === 'active' ? 3 : 1;
    state.driftClock += dt * surgeSpeed * ramp;

    // Surge scheduling: not before the clock mark, and not before the player had time after relay two.
    if (!state.surgeUsed && state.surge === 'none') {
      const relayTwo = game.relays.onlineCount() >= 2 ? game.relays.secondRelayAt : -1;
      const clockReady = state.clock >= WORLD.surgeClock;
      const relayReady = relayTwo >= 0 && state.clock >= relayTwo + WORLD.surgeAfterRelay;
      if (clockReady && relayReady) {
        state.surgeAt = state.clock + WORLD.surgeWarn;
        state.surgeWarnAt = state.clock;
        state.surge = 'warned';
        game.toast('DRIFT SURGE INCOMING', `${WORLD.surgeWarn} seconds — moor something`);
        game.audio.alarm();
      }
    } else if (state.surge === 'warned' && state.clock >= state.surgeAt) {
      state.surgeUsed = true;
      startSurge(game);
    } else if (state.surge === 'active' && state.clock >= state.surgeEnd) {
      state.surge = 'done';
      game.toast('SURGE PASSED', 'the isles drift wider now');
    }

    for (const island of world.islands) {
      island.prevOffset = island.offset.slice();
      if (island.anchored) {
        island.offset = island.base.slice();
        continue;
      }
      if (island.moored) {
        continue;
      }
      island.offset = baseOffset(island, state.driftClock);
    }
  }

  /** The dotted loop each isle follows, plus a short motion trail of where it just was. */
  function paths(now) {
    const out = [];
    for (const island of world.islands) {
      if (island.anchored || island.drift.period <= 0 || island.id === 'debris') continue;
      if (island.moored) {
        out.push({
          id: island.id,
          dots: [],
          trail: [{ pos: [island.offset[0], island.offset[1] + 3, island.offset[2]], alpha: 0.12 }],
        });
        continue;
      }
      const period = island.drift.period;
      const dots = [];
      const steps = 40;
      for (let i = 0; i < steps; i += 1) {
        const t = state.driftClock + (i / steps) * period;
        const pos = predict(island, t);
        dots.push({
          pos: [pos[0], pos[1] + island.surfaceY + 4.4, pos[2]],
          alpha: i % 5 === 0 ? 0.75 : 0.28,
        });
      }
      const trail = [];
      for (let i = 1; i <= 7; i += 1) {
        const pos = predict(island, state.driftClock - i * 0.42);
        trail.push({
          pos: [pos[0], pos[1] + island.surfaceY + 4.6, pos[2]],
          alpha: (1 - i / 8) * 0.4,
        });
      }
      out.push({ id: island.id, dots, trail });
    }
    return out;
  }

  function status() {
    if (state.surge === 'warned') return { kind: 'warn', text: 'DRIFT SURGE INCOMING', seconds: Math.max(0, state.surgeAt - state.clock) };
    if (state.surge === 'active') return { kind: 'active', text: 'DRIFT SURGE', seconds: Math.max(0, state.surgeEnd - state.clock) };
    return { kind: 'none', text: '', seconds: 0 };
  }

  function moor(island, clock) {
    if (island.moored) return false;
    island.moored = true;
    island.moorTime = clock;
    return true;
  }

  return { state, update, paths, predict, status, moor };
}
