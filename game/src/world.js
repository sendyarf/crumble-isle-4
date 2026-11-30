// The wreck as data. Five hull fragments ("islands") each own a map of local blocks; a block's
// world position is its local cell plus that island's live drift offset. Every block belongs to
// exactly one island, and a block the player places joins the island of the block it was set
// against — that is why a bridge grows outward from an island and moves with it.
import { AIR, BLOCKS, ISLANDS, ISLAND_DRIFT } from './config.js';

const KEY_SPAN = 256;
const KEY_BIAS = 128;

export const keyOf = (x, y, z) => (x + KEY_BIAS) + (y + KEY_BIAS) * KEY_SPAN + (z + KEY_BIAS) * KEY_SPAN * KEY_SPAN;
export const unkey = (key) => [
  (key % KEY_SPAN) - KEY_BIAS,
  (Math.floor(key / KEY_SPAN) % KEY_SPAN) - KEY_BIAS,
  (Math.floor(key / (KEY_SPAN * KEY_SPAN)) % KEY_SPAN) - KEY_BIAS,
];

export function createWorld() {
  const islands = ISLANDS.map((def, index) => {
    const drift = ISLAND_DRIFT[def.id];
    return {
      index,
      id: def.id,
      name: def.name,
      short: def.short,
      base: def.base.slice(),
      radius: def.radius,
      surfaceY: def.surface,
      anchored: def.anchored,
      blocks: new Map(),
      placed: new Set(),
      offset: def.base.slice(),
      prevOffset: def.base.slice(),
      drift: { amp: drift.amp, period: drift.period, phase: drift.phase, baseAmp: drift.amp },
      moored: def.anchored,
      moorTime: 0,
      dirty: true,
      mesh: null,
    };
  });

  // A small anchored debris field (the stepping stones toward the low isle). It is not one of
  // the five fragments: it holds no relay and never drifts.
  islands.push({
    index: islands.length,
    id: 'debris',
    name: 'DEBRIS FIELD',
    short: 'DBR',
    base: [0, 0, 0],
    radius: 6,
    surfaceY: 2,
    anchored: true,
    blocks: new Map(),
    placed: new Set(),
    offset: [0, 0, 0],
    prevOffset: [0, 0, 0],
    drift: { amp: 0, period: 0, phase: 0, baseAmp: 0 },
    moored: true,
    moorTime: 0,
    dirty: true,
    mesh: null,
  });

  const world = {
    seed: 0,
    islands,
    byId: Object.fromEntries(islands.map((island) => [island.id, island])),
    relays: [],
    vaults: [],
    sentinels: [],
    spawn: [0.5, 0, 0.5],
    changed: 0,
    strainMarks: [],
  };

  return {
    world,
    keyOf,
    unkey,
    spawnSet: (x, y, z) => { world.spawn = [x, y, z]; },
    islandAt: (id) => world.byId[id],
    offsetOf: (island) => island.offset,

    blockAtLocal(island, lx, ly, lz) {
      return island.blocks.get(keyOf(lx, ly, lz)) ?? AIR;
    },

    /** The block that owns this world cell, searched across islands. */
    blockAtWorld(wx, wy, wz) {
      for (const island of islands) {
        const lx = Math.floor(wx - island.offset[0]);
        const ly = Math.floor(wy - island.offset[1]);
        const lz = Math.floor(wz - island.offset[2]);
        const id = island.blocks.get(keyOf(lx, ly, lz));
        if (id) return { island, id, local: [lx, ly, lz] };
      }
      return null;
    },

    blockAtWorldIn(island, wx, wy, wz) {
      const lx = Math.floor(wx - island.offset[0]);
      const ly = Math.floor(wy - island.offset[1]);
      const lz = Math.floor(wz - island.offset[2]);
      return island.blocks.get(keyOf(lx, ly, lz)) ?? AIR;
    },

    solidAtWorld(wx, wy, wz) {
      const hit = this.blockAtWorld(wx, wy, wz);
      return hit ? Boolean(BLOCKS[hit.id].solid) : false;
    },

    /** Set a local cell. `placed` marks a block the player set (bridges, moorings, build). */
    setLocal(island, lx, ly, lz, id, placed = false) {
      const key = keyOf(lx, ly, lz);
      if (id === AIR) {
        island.blocks.delete(key);
        island.placed.delete(key);
      } else {
        island.blocks.set(key, id);
        if (placed) island.placed.add(key);
        else island.placed.delete(key);
      }
      island.dirty = true;
      world.changed += 1;
    },

    removeLocal(island, lx, ly, lz) {
      this.setLocal(island, lx, ly, lz, AIR, false);
    },

    removeAtWorld(wx, wy, wz) {
      const hit = this.blockAtWorld(wx, wy, wz);
      if (!hit) return null;
      this.removeLocal(hit.island, ...hit.local);
      return hit;
    },

    /** World-space centre of a local cell. */
    cellCentre(island, lx, ly, lz) {
      return [lx + 0.5 + island.offset[0], ly + 0.5 + island.offset[1], lz + 0.5 + island.offset[2]];
    },

    /** Iterate every placed block as world centres (used by the connectivity flood fill). */
    placedBlocks() {
      const out = [];
      for (const island of islands) {
        for (const key of island.placed) {
          const [lx, ly, lz] = unkey(key);
          out.push({ island, lx, ly, lz, key, pos: this.cellCentre(island, lx, ly, lz) });
        }
      }
      return out;
    },

    totalPlaced() {
      let n = 0;
      for (const island of islands) n += island.placed.size;
      return n;
    },
  };
}
