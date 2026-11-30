// Honest bridge checking: a flood fill over the blocks the player placed, using their current world
// positions. Two blocks are joined when their centres are within the flex tolerance, so a bridge
// flexes a little before it breaks. The command deck's natural hull is the root; natural blocks on
// the other fragments are the far shore. Nothing about a fragment is assumed — if the drift pulls
// the far end of a bridge out of reach, the fragment drops off the network.
import { WORLD } from './config.js';
import { unkey } from './world.js';

const CELL = 2;

export function createConnect(api) {
  const world = api.world;
  let last = { time: -1, links: new Map(), gap: new Map() };
  const accumulate = new Map();

  function searchRadius(island, wx, wy, wz) {
    // Nearest natural-block centre to a world point, searched in the island's own local frame.
    const px = wx - island.offset[0];
    const py = wy - island.offset[1];
    const pz = wz - island.offset[2];
    const x0 = Math.floor(px);
    const y0 = Math.floor(py);
    const z0 = Math.floor(pz);
    let best = Infinity;
    for (let dx = -2; dx <= 2; dx += 1) {
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dz = -2; dz <= 2; dz += 1) {
          const lx = x0 + dx;
          const ly = y0 + dy;
          const lz = z0 + dz;
          const key = (lx + 128) + (ly + 128) * 256 + (lz + 128) * 65536;
          const id = island.blocks.get(key);
          if (!id || island.placed.has(key)) continue;
          const cx = lx + 0.5 - px;
          const cy = ly + 0.5 - py;
          const cz = lz + 0.5 - pz;
          const d = Math.hypot(cx, cy, cz);
          if (d < best) best = d;
        }
      }
    }
    return best;
  }

  /**
   * Recompute which fragments are reached by a continuous placed-block path from the command deck.
   * Returns a Map of island id -> { reachable, gap, strain }.
   */
  function compute(now) {
    const placed = api.placedBlocks();
    const nodes = placed.length;
    const parent = new Int32Array(nodes);
    for (let i = 0; i < nodes; i += 1) parent[i] = i;
    const find = (i) => {
      let r = i;
      while (parent[r] !== r) r = parent[r];
      while (parent[i] !== r) {
        const next = parent[i];
        parent[i] = r;
        i = next;
      }
      return r;
    };
    const union = (a, b) => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent[rb] = ra;
    };

    // A hash of placed blocks by a coarse cell, to link blocks up to the flex tolerance apart.
    const bins = new Map();
    const binKey = (p) => `${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)},${Math.floor(p[2] / CELL)}`;
    placed.forEach((node, i) => {
      const k = binKey(node.pos);
      if (!bins.has(k)) bins.set(k, []);
      bins.get(k).push(i);
    });
    const tol = WORLD.linkTolerance;
    for (let i = 0; i < nodes; i += 1) {
      const a = placed[i].pos;
      const bx = Math.floor(a[0] / CELL);
      const by = Math.floor(a[1] / CELL);
      const bz = Math.floor(a[2] / CELL);
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dz = -1; dz <= 1; dz += 1) {
            const bin = bins.get(`${bx + dx},${by + dy},${bz + dz}`);
            if (!bin) continue;
            for (const j of bin) {
              if (j <= i) continue;
              const b = placed[j].pos;
              if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= tol) union(i, j);
            }
          }
        }
      }
    }

    // Which islands does each placed block touch, and how far is the nearest natural block?
    const islands = world.islands.filter((island) => island.id !== 'debris');
    const touch = islands.map(() => []);
    const gap = new Map();
    const strainMarks = [];
    islands.forEach((island, ii) => {
      if (island.anchored) {
        gap.set(island.id, 0);
        return;
      }
      let best = Infinity;
      let bestNode = -1;
      for (let i = 0; i < nodes; i += 1) {
        const node = placed[i];
        if (node.island === island) continue; // its own builds are not a bridge to itself
        const d = searchRadius(island, node.pos[0], node.pos[1], node.pos[2]);
        if (d <= tol) touch[ii].push(i);
        if (d < best) {
          best = d;
          bestNode = i;
        }
      }
      gap.set(island.id, best);
      if (best <= WORLD.linkTolerance && best > WORLD.linkStrain && bestNode >= 0) {
        strainMarks.push({ pos: placed[bestNode].pos, island });
      }
    });

    // Seed the flood only where a placed block itself sits against the command deck's hull. A bridge
    // that grows outward stops touching natural hull after its first block, so cutting it anywhere
    // along its length splits the chain and the fragment drops off the network.
    const command = world.byId.command;
    const seeds = [];
    for (let i = 0; i < nodes; i += 1) {
      if (searchRadius(command, placed[i].pos[0], placed[i].pos[1], placed[i].pos[2]) <= tol) seeds.push(i);
    }
    const seedRoots = new Set(seeds.map((i) => find(i)));
    const component = (i) => seedRoots.has(find(i));

    const links = new Map();
    islands.forEach((island, ii) => {
      let reachable = island.anchored;
      if (!island.anchored) {
        for (const node of touch[ii]) {
          if (component(node)) {
            reachable = true;
            break;
          }
        }
      }
      const g = gap.get(island.id) ?? Infinity;
      const strain = reachable && g > WORLD.linkStrain;
      links.set(island.id, {
        reachable,
        gap: g,
        strain,
        straining: g <= WORLD.linkTolerance && g > WORLD.linkStrain,
      });
    });

    // Count how long each fragment has been out of reach, for the relay grace period.
    for (const island of islands) {
      if (island.anchored) continue;
      const link = links.get(island.id);
      const current = accumulate.get(island.id) ?? 0;
      accumulate.set(island.id, link.reachable ? 0 : current);
    }

    last = { time: now, links, strainMarks, placedCount: nodes };
    return last;
  }

  function cached(now, interval = 0.15) {
    if (now - last.time >= interval || last.time < 0) return compute(now);
    return last;
  }

  return { compute, cached, get last() { return last; } };
}

/** Distance in world space between two block centres, for the strain warnings. */
export function blockDistance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** All the blocks the player placed, for the HUD and tests. */
export function placedSummary(world) {
  const out = [];
  for (const island of world.islands) {
    for (const key of island.placed) {
      out.push({ island: island.id, local: unkey(key), block: island.blocks.get(key) });
    }
  }
  return out;
}

export const BRIDGE_BLOCKS = [1, 2];
export const isBridgeBlock = (id) => BRIDGE_BLOCKS.includes(id) && Boolean(BLOCKS[id]);
