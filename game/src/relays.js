// The mission: reconnect the five fragments. Each satellite carries a relay that needs a Stabilizer
// Core and a bridge that still reaches the command deck. A relay reads its own state at a glance —
// dark when dead, amber when the bridge reaches it but it has no core, a cyan beam once online, and
// an amber flicker while a severed bridge burns through its grace period.
import { WORLD } from './config.js';

export function createRelays(world) {
  const satellites = world.relays.filter((relay) => !relay.island.anchored);
  const hub = world.relays.find((relay) => relay.island.anchored) ?? null;
  if (hub) {
    hub.hasCore = true;
    hub.state = 'online';
    hub.onlineAt = 0;
  }
  const state = {
    secondRelayAt: -1,
    lastStory: -1,
    links: new Map(),
    win: false,
  };

  function onlineCount() {
    let n = 0;
    for (const relay of satellites) if (relay.state === 'online' && !relay.flicker) n += 1;
    return n;
  }

  function allOnline() {
    return satellites.every((relay) => relay.state === 'online' && !relay.flicker);
  }

  function insertCore(relay, game) {
    state.links = game.connect.last.links;
    if (!relay || relay.island.anchored) {
      game.toast('HUB RELAY', 'the command deck is already online');
      return false;
    }
    if (relay.hasCore) {
      game.toast('CORE SEATED', 'this relay is already live');
      return false;
    }
    const link = state.links.get(relay.island.id);
    if (!link || !link.reachable) {
      game.toast('NO LINK', 'bridge the gap to this fragment first');
      game.audio.error();
      return false;
    }
    if (game.cores <= 0) {
      game.toast('NO STABILIZER CORE', 'cut one out of the hull, or open a data vault');
      game.audio.error();
      return false;
    }
    game.cores -= 1;
    relay.hasCore = true;
    relay.state = 'online';
    relay.onlineAt = game.drift.state.clock;
    relay.lostAt = -1;
    const count = onlineCount();
    if (count === 1) game.progression.firstRelay();
    if (count === 2 && state.secondRelayAt < 0) state.secondRelayAt = game.drift.state.clock;
    const storyIndex = Math.max(0, count - 1);
    if (storyIndex > state.lastStory) {
      state.lastStory = storyIndex;
      game.toast('RELAY ONLINE — ' + relay.name, game.storyLine(storyIndex));
    } else {
      game.toast('RELAY ONLINE — ' + relay.name, 'the network remembers this fragment');
    }
    game.audio.relay();
    game.score.add('relay', 2000, game);
    game.particles.burst(
      [relay.local[0] + 0.5 + relay.island.offset[0], relay.local[1] + 1 + relay.island.offset[1], relay.local[2] + 0.5 + relay.island.offset[2]],
      60, { speed: 4, color: [0.1, 1.0, 1.0], life: 1.4, lift: 3.2, gravity: -0.4 },
    );
    game.progression.check(game);
    return true;
  }

  function update(dt, game) {
    state.links = game.connect.last.links;
    for (const relay of satellites) {
      const link = state.links.get(relay.island.id);
      const reachable = Boolean(link?.reachable);
      if (relay.state === 'online' && !reachable) {
        if (relay.lostAt < 0) {
          relay.lostAt = game.drift.state.clock;
          game.toast('LINK FAILING', 'repair the bridge — the relay is losing power');
          game.audio.alarm();
        }
        const remaining = WORLD.linkGrace - (game.drift.state.clock - relay.lostAt);
        if (remaining <= 0) {
          relay.state = relay.hasCore ? 'lost' : 'dead';
          relay.flicker = false;
          game.toast('RELAY OFFLINE — ' + relay.name, 'the bridge no longer reaches it');
          game.audio.error();
        } else {
          relay.flicker = true;
        }
      } else if (reachable) {
        relay.lostAt = -1;
        relay.flicker = false;
        if (relay.hasCore) {
          if (relay.state !== 'online') {
            relay.state = 'online';
            relay.onlineAt = game.drift.state.clock;
            if (onlineCount() >= 1) {
              game.toast('LINK RESTORED — ' + relay.name, 'the relay is back on the network');
              game.audio.relay();
            }
          }
        } else {
          relay.state = 'linked';
        }
      } else if (!relay.hasCore) {
        relay.state = 'dead';
        relay.flicker = false;
      }
      // A relay with a core but no bridge, past its grace, sits dark until the bridge returns.
      if (relay.state === 'lost') relay.state = 'lost';
      if (relay.flicker) relay.flash = Math.max(relay.flash, 0.6);
      relay.flash = Math.max(0, (relay.flash ?? 0) - dt);
    }

    // Win: all four satellite relays live on a continuous bridge at the same time.
    const shouldWin = !state.win && allOnline() && satellites.every((relay) => state.links.get(relay.island.id)?.reachable);
    if (shouldWin) {
      state.win = true;
      game.winRun();
    }
  }

  function statusList() {
    return [
      { id: 'command', name: 'CMD', state: 'online', short: 'COMMAND' },
      ...satellites.map((relay) => ({
        id: relay.island.id,
        name: relay.island.short,
        short: relay.island.name,
        state: relay.state === 'online' && relay.flicker ? 'failing' : relay.state,
      })),
    ];
  }

  function nearestDead() {
    let best = null;
    for (const relay of satellites) {
      if (relay.state === 'online' && !relay.flicker) continue;
      best = relay;
      break;
    }
    return best;
  }

  return { satellites, hub, state, update, insertCore, onlineCount, allOnline, statusList, nearestDead };
}
