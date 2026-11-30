// Six shallow data vaults in the command deck. Each is sealed by two or three glowing conduit blocks
// set into the chamber wall; cutting them all opens the seal and the cache crystal becomes
// collectible. The hints are generous on purpose: a conduit breaking the surface above the vault, a
// pale glow through the hull, sparkle drifting up, and a five-bar signal meter that fills as the
// player closes in.
import { AIR, CACHE, CONDUIT, WORLD } from './config.js';

export function createVaults(world) {
  const state = { nearest: null, nearestDistance: Infinity, bars: 0, hintTimer: 0 };

  function cacheWorld(vault) {
    const [lx, ly, lz] = vault.cacheLocal;
    return [lx + 0.5 + vault.island.offset[0], ly + 0.5 + vault.island.offset[1], lz + 0.5 + vault.island.offset[2]];
  }

  function surfaceWorld(vault) {
    const [lx, ly, lz] = vault.surfaceLocal;
    return [lx + 0.5 + vault.island.offset[0], ly + 1.1 + vault.island.offset[1], lz + 0.5 + vault.island.offset[2]];
  }

  /** True while this cache still sits behind a sealed chamber wall. */
  function isLockedCache(island, local) {
    for (const vault of world.vaults) {
      if (vault.collected || !vault.sealed) continue;
      if (vault.island !== island) continue;
      const [cx, cy, cz] = vault.cacheLocal;
      if (local[0] === cx && local[1] === cy && local[2] === cz) return vault;
    }
    return null;
  }

  function update(dt, game) {
    // Seals break when their conduit block is gone.
    for (const vault of world.vaults) {
      if (vault.collected) continue;
      let broken = 0;
      for (let i = 0; i < vault.seals.length; i += 1) {
        const [sx, sy, sz] = vault.seals[i];
        const id = game.api.blockAtLocal(vault.island, sx, sy, sz);
        if (id !== CONDUIT) {
          if (!vault.brokenSeals) vault.brokenSeals = new Set();
          if (!vault.brokenSeals.has(i)) {
            vault.brokenSeals.add(i);
            const pos = [sx + 0.5 + vault.island.offset[0], sy + 0.5 + vault.island.offset[1], sz + 0.5 + vault.island.offset[2]];
            game.particles.burst(pos, 14, { speed: 1.8, color: [0.1, 1.0, 1.0], life: 0.7, size: 0.1 });
            game.audio.seal();
            game.toast('SEAL CONDUIT CUT', `${vault.sealCount - vault.brokenSeals.size} left`);
          }
        }
        if (vault.brokenSeals?.has(i)) broken += 1;
      }
      if (vault.sealed && broken >= vault.seals.length) {
        vault.sealed = false;
        game.toast('SEAL BROKEN', 'the cache crystal is exposed');
        game.audio.unlock();
        const pos = surfaceWorld(vault);
        game.particles.burst(pos, 20, { speed: 1.4, color: [1.0, 0.8, 0.25], life: 0.9, size: 0.11, lift: 1.6 });
      }
      // Collect the crystal as soon as it is gone from the chamber.
      const cacheId = game.api.blockAtLocal(vault.island, ...vault.cacheLocal);
      if (cacheId !== CACHE && !vault.collected) {
        vault.collected = true;
        const pos = cacheWorld(vault);
        game.cores += 1;
        game.caches += 1;
        game.score.add('cache', 500, game);
        game.audio.cache();
        game.particles.burst(pos, 26, { speed: 2.2, color: [1.0, 0.85, 0.3], life: 1.0, size: 0.12, lift: 1.5 });
        game.toast('DATA CACHE RECOVERED', '+1 Stabilizer Core  ·  the signal clears');
      }
    }

    // Signal meter: distance to the nearest cache the player has not recovered yet.
    const p = game.player.pos;
    let nearest = null;
    let best = Infinity;
    for (const vault of world.vaults) {
      if (vault.collected) continue;
      const pos = cacheWorld(vault);
      const d = Math.hypot(pos[0] - p[0], pos[1] - p[1], pos[2] - p[2]);
      if (d < best) {
        best = d;
        nearest = vault;
      }
    }
    state.nearest = nearest;
    state.nearestDistance = best;
    const t = 1 - (best - WORLD.vaultBarsNear) / (WORLD.vaultBarsFar - WORLD.vaultBarsNear);
    state.bars = best === Infinity ? 0 : Math.max(1, Math.min(5, Math.ceil(t * 5)));

    // Sparkles rising from every unopened vault's surface conduit.
    state.hintTimer -= dt;
    if (state.hintTimer <= 0) {
      state.hintTimer = 0.22;
      for (const vault of world.vaults) {
        if (vault.collected) continue;
        const pos = surfaceWorld(vault);
        const d = Math.hypot(pos[0] - p[0], pos[1] - p[1], pos[2] - p[2]);
        if (d < 46) {
          game.particles.spawn([pos[0] + (Math.random() - 0.5) * 1.4, pos[1] + Math.random() * 0.4, pos[2] + (Math.random() - 0.5) * 1.4], {
            vel: [0, 0.6 + Math.random() * 0.5, 0],
            life: 1.1 + Math.random() * 0.5,
            color: [1.0, 0.78, 0.25],
            size: 0.09,
            drag: 0.2,
          });
        }
      }
    }
  }

  /** Pulsing glow sprites for the HUD-less world hints (drawn as particles by the renderer). */
  function glowSprites() {
    const out = [];
    for (const vault of world.vaults) {
      if (vault.collected) continue;
      out.push({ pos: surfaceWorld(vault), color: [1.0, 0.72, 0.2], alpha: 0.35, size: 0.9 });
      if (!vault.sealed) out.push({ pos: cacheWorld(vault), color: [1.0, 0.9, 0.4], alpha: 0.3, size: 0.7 });
    }
    return out;
  }

  return { state, update, isLockedCache, glowSprites, cacheWorld, surfaceWorld };
}
