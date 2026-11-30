// Boot and the one loop. Builds the wreck, hands the modules their parts, and runs title, play,
// pause, win and lose. Input is read every frame and the world advances in fixed 1/60 s steps.
//
// ?seed=N fixes the wreck. ?shot=cover|relay|sentinel|title stages that screenshot scene from the
// real simulation and sets window.__shotReady.
import { BLOCKS, CACHE, CORE, HOTBAR_START, ITEMS, STORY_LINES, WORLD } from './config.js';
import { createAudio } from './audio.js';
import { createConnect } from './connect.js';
import { createDrift } from './drift.js';
import { createHud } from './hud.js';
import { createInput } from './input.js';
import { generateWreck } from './islandgen.js';
import { createParticles } from './particles.js';
import { createPlayer } from './player.js';
import { createProgression } from './progression.js';
import { createRandom } from './random.js';
import { createRelays } from './relays.js';
import { createRenderer } from './render.js';
import { createScore } from './score.js';
import { createSentinels } from './sentinels.js';
import { createVaults } from './vaults.js';
import { createWorld } from './world.js';
import { stageShot } from './shots.js';

export const MODE = { title: 'title', play: 'play', pause: 'pause', win: 'win', lose: 'lose' };

const STEP = 1 / 60;
const MAX_FRAME = 0.2;

export function createGame(seed) {
  const rng = createRandom(seed);
  const audio = createAudio();
  const particles = createParticles();
  const score = createScore();
  const progression = createProgression();

  const game = {
    seed,
    mode: MODE.title,
    timeLeft: WORLD.clock,
    frameDt: STEP,
    hotbar: [],
    selected: 0,
    items: ITEMS,
    blocks: BLOCKS,
    cores: 0,
    caches: 0,
    sentinelsDisabled: 0,
    awakeSentinels: 0,
    bestScore: 0,
    flashAmount: 0,
    shake: 0,
    swing: 0,
    dropAmount: 0,
    dashTime: 0,
    dashDir: [0, 0, 1],
    dashCooldown: 0,
    hitCooldown: 0,
    placeTimer: 0,
    camera: { pos: [0, 0, 0], dir: [0, 0, -1] },
    audio,
    particles,
    score,
    progression,
    rng,
    hook: null,
  };

  game.toast = (text, sub = '') => game.hud?.toast(text, sub);
  game.unlockBanner = (big, small) => {
    game.hud?.banner(big, small);
    game.toast(big, small);
  };
  game.storyLine = (index) => STORY_LINES[Math.max(0, Math.min(STORY_LINES.length - 1, index))];
  game.reach = () => (progression.state.grip ? WORLD.reachGrip : WORLD.reach);
  game.layerOf = (name) => game.layerIndex(name);

  function reset() {
    const built = createWorld();
    const api = built;
    const world = built.world;
    generateWreck(api, world, rng);
    game.api = api;
    game.world = world;
    game.connect = createConnect(api);
    game.relays = createRelays(world);
    game.drift = createDrift(world);
    game.vaults = createVaults(world);
    game.sentinels = createSentinels(world);
    const rig = createPlayer(api, world);
    game.playerRig = rig;
    game.player = rig.player;
    rig.reset(world.spawn);
    game.hotbar = HOTBAR_START.map((slot) => ({ ...slot }));
    game.selected = 0;
    game.timeLeft = WORLD.clock;
    game.cores = 0;
    game.caches = 0;
    game.sentinelsDisabled = 0;
    game.awakeSentinels = 0;
    game.flashAmount = 0;
    game.shake = 0;
    game.swing = 0;
    game.dashTime = 0;
    game.dashCooldown = 0;
    game.hitCooldown = 0;
    game.placeTimer = 0;
    game.mining = false;
    score.reset();
    progression.reset();
    // A few embers already in the void so the first frame is alive.
    for (let i = 0; i < 90; i += 1) {
      particles.spawn(
        [world.spawn[0] + (Math.random() - 0.5) * 70, world.spawn[1] - 20 + Math.random() * 34, world.spawn[2] + (Math.random() - 0.5) * 70],
        { vel: [0, 0.25 + Math.random() * 0.5, 0], life: 3 + Math.random() * 3, color: [1.0, 0.55, 0.12], size: 0.06 + Math.random() * 0.06, drag: 0.05 },
      );
    }
    game.camera.pos = world.spawn.slice();
    game.camera.dir = [0, 0, -1];
  }

  game.reset = reset;
  game.startRun = () => {
    reset();
    game.mode = MODE.play;
    game.hud.setMode(MODE.play);
    audio.unlock();
    audio.ambient(true);
    game.hud.toast('RECONNECT THE FIVE FRAGMENTS', 'bridge to each isle and seat a core in its relay');
  };
  game.toTitle = () => {
    reset();
    game.mode = MODE.title;
    game.hud.setMode(MODE.title);
    audio.ambient(false);
  };
  game.pause = () => {
    if (game.mode !== MODE.play) return;
    game.mode = MODE.pause;
    game.hud.setMode(MODE.pause);
    audio.ambient(false);
  };
  game.resume = () => {
    if (game.mode !== MODE.pause) return;
    game.mode = MODE.play;
    game.hud.setMode(MODE.play);
    audio.ambient(true);
    game.input.lock();
  };

  game.addItem = (item, count) => {
    const existing = game.hotbar.find((slot) => slot.item === item);
    if (existing) {
      existing.count += count;
      return true;
    }
    const empty = game.hotbar.find((slot) => !slot.item);
    if (empty) {
      empty.item = item;
      empty.count = count;
      return true;
    }
    game.toast('HOTBAR FULL', `no room for ${ITEMS[item]?.name ?? item}`);
    return false;
  };

  game.breakBlock = (target) => {
    const def = BLOCKS[target.id];
    if (!def || !Number.isFinite(def.hard)) return;
    if (target.id === CACHE) {
      const locked = game.vaults.isLockedCache(target.island, target.local);
      if (locked) {
        game.toast('VAULT STILL SEALED', 'mine the glowing conduit blocks in the chamber wall');
        game.audio.error();
        return;
      }
    }
    game.api.removeLocal(target.island, ...target.local);
    const cx = target.pos[0] + 0.5;
    const cy = target.pos[1] + 0.5;
    const cz = target.pos[2] + 0.5;
    const tint = target.id === CORE ? [0.1, 1.0, 1.0] : target.id === CACHE ? [1.0, 0.8, 0.3] : [0.55, 0.7, 0.8];
    particles.burst([cx, cy, cz], 16, { speed: 2.0, color: tint, life: 0.55, size: 0.11, gravity: 4 });
    audio.breakBlock();
    game.swing = 1;
    if (def.drop === 'core') {
      game.cores += 1;
      game.toast('STABILIZER CORE', 'press Q to forge a mooring pylon');
    } else if (def.drop && def.drop !== 'none' && def.drop !== 'cache') {
      game.addItem(def.drop, 1);
    }
  };

  game.placeMooring = (island, local) => {
    if (island.anchored) {
      game.toast('NO DRIFT HERE', 'the command deck is already the anchor');
      return;
    }
    if (island.moored) {
      game.toast('ALREADY MOORED', 'this fragment is locked in place');
      return;
    }
    game.drift.moor(island, game.drift.state.clock);
    const pos = [local[0] + 0.5 + island.offset[0], local[1] + 1.2 + island.offset[1], local[2] + 0.5 + island.offset[2]];
    particles.burst(pos, 40, { speed: 2.8, color: [0.1, 1.0, 1.0], life: 1.1, size: 0.1, lift: 1.4 });
    game.shake = Math.max(game.shake, 0.35);
    audio.moor();
    game.toast('MOORING SET — ' + island.name, 'thrusters locked · this isle holds still');
    game.score.add('mooring', 250, game);
  };

  game.knockback = (sentinel) => {
    const p = game.player.pos;
    let dx = p[0] - sentinel.pos[0];
    let dz = p[2] - sentinel.pos[2];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    game.player.vel[0] = dx * 10;
    game.player.vel[2] = dz * 10;
    game.player.vel[1] = 5.2;
    game.player.onGround = false;
    game.shake = 0.9;
    game.flashAmount = 0.45;
    game.score.state.combo = 0;
    audio.zap();
    particles.burst([p[0], p[1] + 1, p[2]], 20, { speed: 3, color: [1.0, 0.4, 0.2], life: 0.5, size: 0.12 });
    game.toast('SENTINEL STRIKE', 'knocked back — the drone is hurt');
  };

  game.fallIntoVoid = () => {
    game.score.state.combo = 0;
    game.flashAmount = 0.7;
    game.shake = 0.5;
    audio.fall();
    particles.burst([game.player.pos[0], game.player.pos[1] + 1, game.player.pos[2]], 18, { speed: 2, color: [0.4, 0.7, 1.0], life: 0.8, size: 0.12 });
    game.playerRig.reset(game.world.spawn);
    game.toast('RECOVERED FROM THE VOID', 'the drone prints again at the command deck');
  };

  game.winRun = () => {
    if (game.mode !== MODE.play) return;
    game.score.addTimeBonus(game.timeLeft);
    const total = game.score.finish();
    if (total > game.bestScore) game.bestScore = total;
    game.mode = MODE.win;
    game.hud.setMode(MODE.win);
    const b = game.score.state.breakdown;
    game.hud.showWin([
      ['RELAYS ONLINE (4)', b.relays],
      ['DATA CACHES', b.caches],
      ['SENTINELS DISABLED', b.sentinels],
      ['TIME BONUS', b.time],
      ['BEST COMBO', `x${game.score.state.bestCombo}`],
    ], total, game.bestScore);
    audio.win();
    audio.ambient(false);
    game.input.unlock();
  };

  game.loseRun = () => {
    if (game.mode !== MODE.play) return;
    const total = game.score.finish();
    if (total > game.bestScore) game.bestScore = total;
    game.mode = MODE.lose;
    game.hud.setMode(MODE.lose);
    const online = game.relays.onlineCount();
    game.hud.showLose([
      ['RELAYS ONLINE', `${online} / 4`],
      ['DATA CACHES', game.caches],
      ['SENTINELS DISABLED', game.sentinelsDisabled],
      ['TIME REMAINING', '0:00'],
    ], total, game.bestScore);
    audio.lose();
    audio.ambient(false);
    game.input.unlock();
  };

  game.promptText = () => {
    if (game.mode !== MODE.play) return '';
    const p = game.player.pos;
    let best = null;
    let bestD = 5.2;
    for (const relay of game.relays.satellites) {
      const x = relay.base[0] + 0.5 + relay.island.offset[0];
      const y = relay.base[1] + relay.height * 0.5 + relay.island.offset[1];
      const z = relay.base[2] + 0.5 + relay.island.offset[2];
      const d = Math.hypot(p[0] - x, p[1] + 1 - y, p[2] - z);
      if (d < bestD) { best = relay; bestD = d; }
    }
    if (!best) {
      if (game.hotbar[game.selected]?.item === 'mooring') return 'RIGHT CLICK ON A FRAGMENT TO MOOR IT';
      return '';
    }
    if (best.hasCore) return `${best.name} — RELAY ONLINE`;
    const link = game.connect.last.links.get(best.island.id);
    if (!link?.reachable) return 'NO LINK — BRIDGE FROM THE COMMAND DECK';
    if (game.cores <= 0) return 'NEED A STABILIZER CORE';
    return 'E — INSERT STABILIZER CORE';
  };

  // ---- one fixed step of play ----
  game.step = (dt, controls) => {
    game.frameDt = dt;
    if (game.mode !== MODE.play) {
      particles.update(dt);
      return;
    }
    game.timeLeft -= dt;
    game.shake = Math.max(0, game.shake - dt * 2.4);
    game.flashAmount = Math.max(0, game.flashAmount - dt * 2.2);
    game.swing = Math.max(0, game.swing - dt * 4.5);
    game.hitCooldown = Math.max(0, game.hitCooldown - dt);
    game.dashCooldown = Math.max(0, game.dashCooldown - dt);

    if (controls.dx || controls.dy) {
      const sens = 0.0022;
      game.player.yaw += controls.dx * sens;
      game.player.pitch = Math.max(-1.52, Math.min(1.52, game.player.pitch - controls.dy * sens));
    }
    if (controls.wheel) {
      game.selected = (game.selected + (controls.wheel > 0 ? 1 : -1) + 5) % 5;
    }
    for (let i = 0; i < 5; i += 1) {
      if (controls.pressed.has(`Digit${i + 1}`)) game.selected = i;
    }

    game.drift.update(dt, game);
    game.connect.cached(game.drift.state.clock);
    game.relays.update(dt, game);
    game.vaults.update(dt, game);
    game.sentinels.update(dt, game);
    game.playerRig.update(dt, controls, game);
    game.playerRig.updateTarget(game.reach());

    // Dash: F, or a double-tap of shift once the second relay is online.
    const wantDash = controls.pressed.has('KeyF') || controls.dashTap;
    if (wantDash && progression.state.dash && game.dashCooldown <= 0) {
      const fwd = [Math.sin(game.player.yaw), 0, -Math.cos(game.player.yaw)];
      const right = [Math.cos(game.player.yaw), 0, Math.sin(game.player.yaw)];
      const mx = fwd[0] * controls.forward + right[0] * controls.strafe;
      const mz = fwd[2] * controls.forward + right[2] * controls.strafe;
      const len = Math.hypot(mx, mz);
      game.dashDir = len > 0.1 ? [mx / len, 0, mz / len] : [fwd[0], 0, fwd[2]];
      game.dashTime = 0.18;
      game.dashCooldown = 2;
      audio.dash();
      particles.burst([game.player.pos[0], game.player.pos[1] + 0.9, game.player.pos[2]], 10, { speed: 1.2, color: [0.1, 1.0, 1.0], life: 0.4, size: 0.12 });
    } else if (wantDash && progression.state.dash) {
      // still on cooldown: no dash, no punishment
    } else if (wantDash) {
      game.toast('DASH OFFLINE', 'bring the second relay online');
    }
    if (game.dashTime > 0) {
      particles.spawn([game.player.pos[0] + (Math.random() - 0.5) * 0.6, game.player.pos[1] + 0.6 + Math.random(), game.player.pos[2] + (Math.random() - 0.5) * 0.6], {
        vel: [0, 0.2, 0], life: 0.45, color: [0.1, 1.0, 1.0], size: 0.16, drag: 1.5,
      });
    }

    // Sentinel weak-point hits take priority over the block behind them.
    const aimedSentinel = game.sentinels.aimed(game);
    if (controls.mine && aimedSentinel) {
      if (game.hitCooldown <= 0) {
        game.hitCooldown = 0.33;
        game.sentinels.hit(aimedSentinel, game);
        game.swing = 1;
      }
      game.playerRig.mine(dt, false, game);
    } else {
      game.playerRig.mine(dt, controls.mine, game);
    }

    game.placeTimer -= dt;
    if (controls.place && game.placeTimer <= 0) {
      // Only a landed block starts the cooldown, so a click that arrives while the ghost is
      // momentarily blocked is retried on the next frame instead of being swallowed.
      if (game.playerRig.place(game)) game.placeTimer = 0.11;
    }

    if (controls.pressed.has('KeyE')) {
      const relay = nearestRelay();
      if (relay) game.relays.insertCore(relay, game);
      else game.toast('NO RELAY IN REACH', 'stand at a fragment relay to seat a core');
    }
    if (controls.pressed.has('KeyQ')) {
      if (game.cores > 0) {
        if (game.addItem('mooring', 1)) {
          game.cores -= 1;
          audio.place();
          game.toast('MOORING PYLON FORGED', 'right click on a fragment to lock its drift');
        }
      } else {
        game.toast('NO CORE', 'cut a Stabilizer Core out of the hull first');
        audio.error();
      }
    }
    if (controls.pressed.has('Escape') || controls.pressed.has('KeyP')) {
      game.pause();
    }

    progression.check(game);
    game.awakeSentinels = Math.max(game.awakeSentinels, game.relays.onlineCount());
    score.tick(dt, game);
    particles.update(dt);
    game.placeTimer -= 0;

    // Clock: the only way to lose.
    if (game.timeLeft <= 0) {
      game.timeLeft = 0;
      game.loseRun();
    }
  };

  function nearestRelay() {
    const p = game.player.pos;
    let best = null;
    let bestD = 5.2;
    for (const relay of game.relays.satellites) {
      const x = relay.base[0] + 0.5 + relay.island.offset[0];
      const y = relay.base[1] + relay.height * 0.5 + relay.island.offset[1];
      const z = relay.base[2] + 0.5 + relay.island.offset[2];
      const d = Math.hypot(p[0] - x, p[1] + 1 - y, p[2] - z);
      if (d < bestD) {
        best = relay;
        bestD = d;
      }
    }
    return best;
  }

  game.nearestRelay = nearestRelay;

  game.updateCamera = () => {
    const p = game.player.pos;
    const bob = game.player.bob;
    game.camera.pos = [p[0], p[1] + WORLD.eye + bob, p[2]];
    const cp = Math.cos(game.player.pitch);
    game.camera.dir = [Math.sin(game.player.yaw) * cp, Math.sin(game.player.pitch), -Math.cos(game.player.yaw) * cp];
  };

  game.renderState = (time) => {
    if (game.mode === MODE.play || game.mode === MODE.pause || game.mode === MODE.win || game.mode === MODE.lose) game.updateCamera();
    const shake = game.shake;
    const jitter = shake > 0 ? shake * 0.08 : 0;
    const camera = {
      pos: [
        game.camera.pos[0] + (Math.random() - 0.5) * jitter,
        game.camera.pos[1] + (Math.random() - 0.5) * jitter,
        game.camera.pos[2] + (Math.random() - 0.5) * jitter,
      ],
      dir: game.camera.dir,
    };
    const strain = game.connect.last.strainMarks ?? [];
    const strainParticles = strain.map((mark) => ({
      pos: [mark.pos[0], mark.pos[1] + 0.5, mark.pos[2]],
      color: [1.0, 0.6, 0.1],
      alpha: 0.55,
      size: 0.55,
    }));
    const droneGlows = [];
    for (const s of game.sentinels.list) {
      if (s.hidden) continue;
      if (s.state === 'chase' || s.state === 'alert') {
        droneGlows.push({ pos: [s.pos[0], s.pos[1] + 0.42, s.pos[2]], color: [1.0, 0.16, 0.08], alpha: 0.9, size: 1.4 });
      }
      droneGlows.push({ pos: [s.pos[0], s.pos[1] - 0.64, s.pos[2]], color: [0.1, 0.9, 1.0], alpha: 0.35, size: 0.8 });
    }
    const target = game.player.target
      ? { pos: game.player.target.pos, progress: game.playerRig.player.mining.progress }
      : null;
    return {
      camera,
      world: game.world,
      godMode: false,
      time,
      fov: 72 + (game.dashTime > 0 ? 9 : 0),
      particles: [...particles.drawList(), ...game.vaults.glowSprites(), ...strainParticles, ...droneGlows],
      sentinels: game.sentinels.list,
      paths: game.drift.paths(time),
      target,
      ghost: game.player.ghost,
      viewmodel: {
        item: game.hotbar[game.selected]?.count > 0 ? game.hotbar[game.selected].item : (game.hotbar[game.selected]?.item ?? null),
        swing: game.swing,
        drop: game.dropAmount,
      },
      timeLeft: game.timeLeft,
    };
  };

  return game;
}

// ---------------------------------------------------------------------------
// Boot: renderer, HUD, input and the loop.
// ---------------------------------------------------------------------------
export function boot({ canvas, seed, shot }) {
  const game = createGame(seed);
  const renderer = createRenderer(canvas);
  game.layerIndex = renderer.layerIndex;
  const params = new URLSearchParams(window.location.search);
  const hud = createHud({
    onPlay: () => startPlay(),
    onResume: () => game.resume(),
    onRestart: () => startPlay(),
    onTitle: () => game.toTitle(),
    onMute: () => {
      const muted = audioToggle();
      hud.muteLabel(muted);
    },
  });
  game.hud = hud;
  const input = createInput(canvas);
  game.input = input;

  function audioToggle() {
    const muted = game.audio.toggleMute();
    return muted;
  }

  input.on('lockChange', (locked) => {
    if (!locked && game.mode === MODE.play && !shot) game.pause();
  });
  // Left click on the canvas when unlocked starts the run (the title's own button does too).
  input.on('confirm', () => {
    if (game.mode === MODE.title) startPlay();
    else if (game.mode === MODE.pause) game.resume();
  });
  canvas.addEventListener('click', () => {
    if (game.mode === MODE.title) startPlay();
    else if (game.mode === MODE.play && !input.state.locked) input.lock();
  });

  function startPlay() {
    game.startRun();
    input.lock();
  }

  game.toTitle();
  hud.muteLabel(game.audio.muted);

  if (shot) {
    const prepared = stageShot(shot, game);
    let frames = 0;
    const paint = () => {
      game.frameDt = STEP;
      const state = game.renderState(performance.now() / 1000);
      if (prepared && prepared.camera) {
        state.camera = prepared.camera;
      }
      renderer.draw(state);
      hud.update(game, renderer.atlasInfo);
      frames += 1;
      if (frames < 3) requestAnimationFrame(paint);
      else {
        game.resizeHandler = null;
        window.__shotReady = true;
      }
    };
    requestAnimationFrame(paint);
    return game;
  }

  let accumulator = 0;
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    if (game.mode === MODE.play) {
      const controls = input.consume();
      while (accumulator >= STEP) {
        game.step(STEP, controls);
        accumulator -= STEP;
        if (game.mode !== MODE.play) break;
      }
    } else {
      input.consume();
      accumulator = 0;
      game.frameDt = MAX_FRAME;
      if (game.mode === MODE.title) {
        const t = now / 1000;
        const center = [0, 9, 6];
        const radius = 34;
        game.camera.pos = [center[0] + Math.cos(t * 0.06) * radius, center[1] + 10 + Math.sin(t * 0.05) * 3, center[2] + Math.sin(t * 0.06) * radius];
        const dx = center[0] - game.camera.pos[0];
        const dy = 2 - game.camera.pos[1];
        const dz = center[2] - game.camera.pos[2];
        const len = Math.hypot(dx, dy, dz);
        game.camera.dir = [dx / len, dy / len, dz / len];
      }
    }
    const state = game.renderState(now / 1000);
    renderer.draw(state);
    hud.update(game, renderer.atlasInfo);
    void params;
  }
  requestAnimationFrame(frame);
  return game;
}

// The page boots straight into the game; ?shot= picks the screenshot staging path.
const bootCanvas = document.getElementById('game');
if (bootCanvas) {
  const bootParams = new URLSearchParams(window.location.search);
  const parsedSeed = Number.parseInt(bootParams.get('seed') ?? '', 10);
  window.__driftstation = boot({
    canvas: bootCanvas,
    seed: Number.isInteger(parsedSeed) ? parsedSeed : 1337,
    shot: bootParams.get('shot'),
  });
}
