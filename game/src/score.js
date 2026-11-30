// Score, combo and the session best. Caches and relays scoring inside twenty seconds of each other
// build a multiplier that drains away, so a fast risky route pays more than a slow safe one.

export function createScore() {
  const state = {
    points: 0,
    combo: 0,
    comboUntil: 0,
    bestCombo: 1,
    best: 0,
    breakdown: { relays: 0, caches: 0, time: 0, sentinels: 0 },
  };

  function multiplier(game) {
    if (state.combo <= 0) return 1;
    return Math.min(5, 1 + state.combo);
  }

  function add(kind, base, game) {
    const clock = game.drift.state.clock;
    const chainable = kind === 'cache' || kind === 'relay';
    if (chainable) {
      if (clock <= state.comboUntil) state.combo += 1;
      else state.combo = 0;
      state.comboUntil = clock + 20;
    }
    const mult = chainable ? multiplier(game) : 1;
    const gained = Math.round(base * mult);
    state.points += gained;
    if (mult > state.bestCombo) state.bestCombo = mult;
    if (kind === 'cache') state.breakdown.caches += gained;
    else if (kind === 'relay') state.breakdown.relays += gained;
    else if (kind === 'sentinel') state.breakdown.sentinels += gained;
    return gained;
  }

  function addTimeBonus(seconds) {
    const gained = Math.max(0, Math.floor(seconds * 10));
    state.breakdown.time = gained;
    state.points += gained;
    return gained;
  }

  function tick(dt, game) {
    if (state.combo > 0 && game.drift.state.clock > state.comboUntil) state.combo = 0;
  }

  function comboFraction(game) {
    if (state.combo <= 0) return 0;
    const left = state.comboUntil - game.drift.state.clock;
    return Math.max(0, Math.min(1, left / 20));
  }

  function finish() {
    if (state.points > state.best) state.best = state.points;
    return state.points;
  }

  function reset() {
    state.points = 0;
    state.combo = 0;
    state.comboUntil = 0;
    state.bestCombo = 1;
    state.breakdown = { relays: 0, caches: 0, time: 0, sentinels: 0 };
  }

  return { state, add, addTimeBonus, tick, multiplier, comboFraction, finish, reset };
}
