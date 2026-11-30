// Keyboard and mouse: pointer lock for the look, WASD/space/shift, hotbar keys and wheel, held mouse
// buttons for mining and building, and the one-shot presses the game reads by name (dash, insert,
// craft, pause). Everything is a plain DOM event so a test can drive the real handlers.

export const KEYS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  jump: ['Space'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  edgeCatch: ['KeyC'],
  dash: ['KeyF'],
  insert: ['KeyE'],
  craft: ['KeyQ'],
  pause: ['Escape'],
};

export function createInput(canvas) {
  const state = {
    keys: new Set(),
    pressed: new Set(),
    dx: 0,
    dy: 0,
    wheel: 0,
    mineHeld: false,
    placeHeld: false,
    locked: false,
    lastShiftTap: -1,
  };

  const listeners = { lockChange: [], wheel: [], confirm: [] };

  function onKeyDown(event) {
    if (event.code === 'Tab') event.preventDefault();
    if (KEYS.pause.includes(event.code)) event.preventDefault();
    if (!event.repeat) {
      state.pressed.add(event.code);
      if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
        const now = performance.now();
        if (now - state.lastShiftTap < 260) state.pressed.add('DashTap');
        state.lastShiftTap = now;
      }
      if (event.code === 'Space') state.pressed.add('ConfirmJump');
    }
    state.keys.add(event.code);
  }

  function onKeyUp(event) {
    state.keys.delete(event.code);
  }

  function onMouseMove(event) {
    if (!state.locked) return;
    state.dx += event.movementX ?? 0;
    state.dy += event.movementY ?? 0;
  }

  function onMouseDown(event) {
    if (event.button === 0) {
      state.mineHeld = true;
      if (!state.locked) listeners.confirm.forEach((fn) => fn());
    }
    if (event.button === 2) state.placeHeld = true;
  }

  function onMouseUp(event) {
    if (event.button === 0) state.mineHeld = false;
    if (event.button === 2) state.placeHeld = false;
  }

  function onWheel(event) {
    if (!state.locked) return;
    state.wheel += Math.sign(event.deltaY);
    event.preventDefault();
  }

  function onContextMenu(event) {
    event.preventDefault();
  }

  function onLockChange() {
    state.locked = document.pointerLockElement === canvas;
    if (!state.locked) {
      state.mineHeld = false;
      state.placeHeld = false;
    }
    listeners.lockChange.forEach((fn) => fn(state.locked));
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', onContextMenu);
  document.addEventListener('pointerlockchange', onLockChange);

  const held = (codes) => codes.some((code) => state.keys.has(code));

  return {
    state,
    listeners,
    held,
    move() {
      return {
        forward: (held(KEYS.forward) ? 1 : 0) - (held(KEYS.back) ? 1 : 0),
        strafe: (held(KEYS.right) ? 1 : 0) - (held(KEYS.left) ? 1 : 0),
        sprint: held(KEYS.sprint),
        jump: held(KEYS.jump),
        edgeCatch: held(KEYS.edgeCatch),
      };
    },
    pressed(code) {
      if (Array.isArray(code)) return code.some((c) => state.pressed.has(c));
      return state.pressed.has(code);
    },
    /** Read and clear this frame's mouse look, wheel and one-shot presses. */
    consume() {
      const out = {
        forward: (held(KEYS.forward) ? 1 : 0) - (held(KEYS.back) ? 1 : 0),
        strafe: (held(KEYS.right) ? 1 : 0) - (held(KEYS.left) ? 1 : 0),
        sprint: held(KEYS.sprint),
        jump: held(KEYS.jump),
        edgeCatch: held(KEYS.edgeCatch),
        dx: state.dx,
        dy: state.dy,
        wheel: state.wheel,
        mine: state.mineHeld,
        place: state.placeHeld,
        pressed: new Set(state.pressed),
        dashTap: state.pressed.has('DashTap'),
      };
      state.dx = 0;
      state.dy = 0;
      state.wheel = 0;
      state.pressed.clear();
      return out;
    },
    lock() {
      if (!state.locked) canvas.requestPointerLock?.();
    },
    unlock() {
      if (document.pointerLockElement) document.exitPointerLock();
    },
    on(event, fn) {
      listeners[event]?.push(fn);
    },
  };
}
