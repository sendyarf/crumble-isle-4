// The four screenshot scenes. Each one runs the real game: it builds the wreck, lays a bridge the
// same way a player would (block against block), seats cores through the relay's own code, moors a
// fragment and lets the drift and the sentinels run, then hangs a camera where the frame composes.
// No scene draws anything the game would not draw itself.
import { AIR, CARBON, MOORING } from './config.js';

const DEAD_CONTROLS = {
  forward: 0, strafe: 0, sprint: false, jump: false, edgeCatch: false,
  dx: 0, dy: 0, wheel: 0, mine: false, place: false, pressed: new Set(), dashTap: false,
};

function run(game, seconds) {
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps; i += 1) game.step(1 / 60, DEAD_CONTROLS);
}

/**
 * Lay a bridge from the command deck toward a fragment, one block against the last, easing up or
 * down to the far rim. Face-adjacent only, so the chain is exactly what a player builds.
 */
function buildBridge(game, island, tile = CARBON) {
  const main = game.world.byId.command;
  const from = [main.offset[0], main.surfaceY + 1 + main.offset[1], main.offset[2]];
  const to = [island.offset[0], island.surfaceY + 1 + island.offset[1], island.offset[2]];
  const dx = to[0] - from[0];
  const dz = to[2] - from[2];
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  let x = Math.round(ux * (main.radius - 4));
  let z = Math.round(uz * (main.radius - 4));
  let y = main.surfaceY + 1;
  const endX = Math.round(ux * (len - island.radius + 1));
  const endZ = Math.round(uz * (len - island.radius + 1));
  const endY = Math.round(to[1] - main.offset[1]);
  const place = () => {
    if (game.api.blockAtLocal(main, x, y, z) === AIR) game.api.setLocal(main, x, y, z, tile, true);
  };
  place();
  let guard = 0;
  while ((x !== endX || z !== endZ || y !== endY) && guard < 200) {
    guard += 1;
    const rx = endX - x;
    const ry = endY - y;
    const rz = endZ - z;
    // Step the axis that is furthest from its target, one block at a time.
    const ax = Math.abs(rx);
    const ay = Math.abs(ry) * 1.4;
    const az = Math.abs(rz);
    if (ay >= ax && ay >= az) y += Math.sign(ry);
    else if (ax >= az) x += Math.sign(rx);
    else z += Math.sign(rz);
    place();
  }
  main.dirty = true;
}

function activate(game, islandId) {
  game.cores = Math.max(game.cores, 3);
  game.connect.compute(game.drift.state.clock);
  const relay = game.relays.satellites.find((r) => r.island.id === islandId);
  if (!relay) return false;
  return game.relays.insertCore(relay, game);
}

function moor(game, islandId) {
  const island = game.world.byId[islandId];
  if (!island || island.moored) return;
  island.moored = true;
  const lx = Math.round(island.radius * 0.45);
  const lz = Math.round(island.radius * 0.45);
  const ly = island.surfaceY + 1;
  if (game.api.blockAtLocal(island, lx, ly, lz) === AIR) game.api.setLocal(island, lx, ly, lz, MOORING, true);
  island.dirty = true;
}

function lookAt(camera, target) {
  const dx = target[0] - camera[0];
  const dy = target[1] - camera[1];
  const dz = target[2] - camera[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  return { pos: camera, dir: [dx / len, dy / len, dz / len] };
}

function startPlay(game) {
  game.startRun();
  game.hud.setMode('play');
}

function clearOverlays() {
  const toasts = document.getElementById('toasts');
  if (toasts) toasts.innerHTML = '';
  const banner = document.getElementById('banner');
  if (banner) banner.style.display = 'none';
}

export function stageShot(name, game) {
  if (name === 'title') {
    game.toTitle();
    game.hud.setMode('title');
    clearOverlays();
    const camera = lookAt([26, 12, 30], [-3, 5, -10]);
    return { camera };
  }

  startPlay(game);
  run(game, 0.4);

  if (name === 'relay') {
    // A bridge to the high array, moored and powered: the relay's cyan beam with the way back visible.
    moor(game, 'sensor');
    buildBridge(game, game.world.byId.sensor);
    run(game, 0.3);
    activate(game, 'sensor');
    game.cores = 3;
    const sensor = game.world.byId.sensor;
    const relay = game.relays.satellites.find((r) => r.island.id === 'sensor');
    clearOverlays();
    const camera = [sensor.offset[0] - 1.5, sensor.offset[1] + sensor.surfaceY + 7.5, sensor.offset[2] + 14.5];
    const top = [sensor.offset[0] + 0.5, sensor.offset[1] + relay.local[1] + 2.5, sensor.offset[2] + 0.5];
    return { camera: lookAt(camera, top) };
  }

  if (name === 'sentinel') {
    moor(game, 'sensor');
    buildBridge(game, game.world.byId.sensor);
    run(game, 0.3);
    activate(game, 'sensor');
    const sensor = game.world.byId.sensor;
    const drone = game.sentinels.list.find((s) => s.island.id === 'sensor');
    game.awakeSentinels = 5;
    game.player.pos = [sensor.offset[0] + 0.5, sensor.offset[1] + sensor.surfaceY + 1.05, sensor.offset[2] + 6.2];
    game.player.vel = [0, 0, 0];
    drone.pos = [sensor.offset[0] + 0.6, sensor.offset[1] + sensor.surfaceY + 3.6, sensor.offset[2] + 1.9];
    drone.state = 'alert';
    drone.alertTimer = 0.02;
    run(game, 0.12);
    const relay = game.relays.satellites.find((r) => r.island.id === 'sensor');
    // Dead relay in this frame: the drone's eye is on the player, the prize behind it still dark.
    relay.hasCore = false;
    relay.state = 'dead';
    relay.flicker = false;
    clearOverlays();
    const eye = [sensor.offset[0] + 0.6, sensor.offset[1] + sensor.surfaceY + 4.2, sensor.offset[2] + 8.8];
    return { camera: lookAt(eye, [sensor.offset[0] + 0.6, sensor.offset[1] + sensor.surfaceY + 3.5, sensor.offset[2] + 1.9]) };
  }

  // The cover: the command deck underfoot, two satellites reached, a bridge going out, a sentinel on
  // patrol and the spire on the horizon.
  moor(game, 'engineering');
  moor(game, 'sensor');
  buildBridge(game, game.world.byId.engineering);
  buildBridge(game, game.world.byId.sensor);
  run(game, 0.3);
  activate(game, 'engineering');
  activate(game, 'sensor');
  game.awakeSentinels = 4;
  // A bridge in progress toward the reactor section, eight blocks short of its rim.
  for (let s = 8; s <= 18; s += 1) {
    if (game.api.blockAtLocal(game.world.byId.command, s, game.world.byId.command.surfaceY + 1, 0) === AIR) {
      game.api.setLocal(game.world.byId.command, s, game.world.byId.command.surfaceY + 1, 0, CARBON, true);
    }
  }
  game.addItem('carbon', 12);
  game.score.add('cache', 500, game);
  game.score.add('relay', 2000, game);
  game.player.pos = [4.5, 3.05, 6.5];
  game.player.yaw = -0.6;
  game.player.pitch = -0.15;
  const command = game.world.byId.command;
  const tower = [command.offset[0] + 7, command.offset[1] + 8, command.offset[2] - 5];
  clearOverlays();
  return { camera: lookAt([command.offset[0] + 6.5, command.offset[1] + 7.2, command.offset[2] + 20.5], [tower[0] - 1.5, tower[1] + 1.0, tower[2] - 6]) };
}
