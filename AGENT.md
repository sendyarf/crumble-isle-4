# DRIFTSTATION — build notes

A one-world voxel sandbox in a desktop browser: five hull fragments of the broken capital ship
MERIDIAN drift in orbit, and the player is its last repair drone. The twist is the drift itself —
satellite fragments move on their own readable sine paths, so a bridge is a living connection that
flexes, strains and snaps, and building outward is how you survive rather than a side activity.

## The game

- `game/` — the whole game as static files. `game/index.html` opens in Chrome and plays with no
  network request; every script is a local ES module and every block texture is generated on canvas
  at boot. No library, no build step.
- `game/src/` — one job per file: `islandgen.js` builds the wreck, `world.js` holds the block/island
  model, `drift.js` runs the twist, `connect.js` flood-fills bridges, `relays.js` the mission,
  `vaults.js` the sealed caches, `sentinels.js` the drones, `player.js` movement and building,
  `render.js` the WebGL2 renderer and sky, `hud.js` the screens, `audio.js` the synthesized sound.
- `screenshots/` — four real renders of the game (cover first by name).
- `shots.json` — the query each screenshot was taken from.
- `main.ts` — copies `game/` and `screenshots/` to the output directory and writes `dossier.json`
  with the vendored library. `node serve.ts` plays the game locally on http://localhost:8080.

## How to play

Click to lock the pointer. WASD + mouse, left click mines (hold to keep cutting), right click places
the block shown in the ghost outline, 1–5 / wheel pick a block, Space jumps, Shift sprints, C holds
edge-catch so bridging cannot walk you off the rim, F dashes (after two relays), E seats a
Stabilizer Core in a relay, Q forges a Mooring Pylon from a core, Esc pauses.

Reconnect the five fragments: bridge the void to each satellite and seat a core in its relay. Moor an
isle with a pylon to stop its drift and keep that bridge alive. Six sealed data vaults sit under the
command deck for score and extra cores; five rogue sentinels guard the fragments and wake as the
network comes back online.

## Screenshot scenes

`?shot=cover|relay|sentinel|title&seed=N` stages a scene from the real simulation and sets
`window.__shotReady` when it has painted. `?selftest=1` drives the real DOM input handlers and prints
a PASS/FAIL report in the page (used while building, not shipped).
