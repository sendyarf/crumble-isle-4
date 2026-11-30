// Power growth: the second relay brings the DASH, the fourth widens the drone's grip and speeds its
// cutter. The HUD always shows the next unlock and how many relays stand between the player and it.

export function createProgression() {
  const state = { dash: false, grip: false, dashCooldown: 0 };

  function firstRelay() {
    // The first relay also wakes the first sentinel; the game reads awakeSentinels itself.
  }

  function check(game) {
    const online = game.relays.onlineCount();
    if (!state.dash && online >= 2) {
      state.dash = true;
      game.unlockBanner('DASH ONLINE', 'press F to burst forward');
      game.audio.unlock();
    }
    if (!state.grip && online >= 4) {
      state.grip = true;
      game.unlockBanner('EXTENDED GRIP', 'reach 7 · cutter 40% faster');
      game.audio.unlock();
    }
    // Pressure ramp: the first sentinel wakes at the first relay, one more per relay after it.
    game.awakeSentinels = online;
  }

  function nextUnlock(game) {
    const online = game.relays.onlineCount();
    if (!state.dash) {
      const need = Math.max(0, 2 - online);
      return `NEXT: DASH — ${need} more relay${need === 1 ? '' : 's'}`;
    }
    if (!state.grip) {
      const need = Math.max(0, 4 - online);
      return `NEXT: EXTENDED GRIP — ${need} more relay${need === 1 ? '' : 's'}`;
    }
    return 'ALL SYSTEMS ONLINE — hold the network';
  }

  function reset() {
    state.dash = false;
    state.grip = false;
    state.dashCooldown = 0;
  }

  return { state, firstRelay, check, nextUnlock, reset };
}
