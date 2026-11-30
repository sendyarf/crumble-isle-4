// Sparks, dust, cache sparkle and the slow embers drifting up out of the void. One pooled list of
// billboard points the renderer paints with additive blending.

export function createParticles() {
  const list = [];
  const MAX = 2600;

  function spawn(pos, options = {}) {
    if (list.length >= MAX) return;
    list.push({
      pos: [pos[0], pos[1], pos[2]],
      vel: options.vel ? [...options.vel] : [0, 0, 0],
      life: options.life ?? 0.6,
      maxLife: options.life ?? 0.6,
      color: options.color ?? [0, 0.95, 1],
      size: options.size ?? 0.14,
      gravity: options.gravity ?? 0,
      drag: options.drag ?? 1.2,
      fade: options.fade ?? 1,
    });
  }

  function burst(pos, count, options = {}) {
    for (let i = 0; i < count; i += 1) {
      const speed = options.speed ?? 2.2;
      const dir = randomDir();
      spawn(pos, {
        ...options,
        vel: [dir[0] * speed * Math.random(), dir[1] * speed * Math.random() + (options.lift ?? 0.6), dir[2] * speed * Math.random()],
        life: (options.life ?? 0.6) * (0.6 + Math.random() * 0.7),
        size: (options.size ?? 0.13) * (0.7 + Math.random() * 0.7),
      });
    }
  }

  function randomDir() {
    const a = Math.random() * Math.PI * 2;
    const z = Math.random() * 2 - 1;
    const r = Math.sqrt(1 - z * z);
    return [Math.cos(a) * r, z, Math.sin(a) * r];
  }

  function update(dt) {
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const p = list[i];
      p.life -= dt;
      if (p.life <= 0) {
        list.splice(i, 1);
        continue;
      }
      p.vel[1] -= p.gravity * dt;
      const drag = Math.max(0, 1 - p.drag * dt);
      p.vel[0] *= drag;
      p.vel[1] *= drag;
      p.vel[2] *= drag;
      p.pos[0] += p.vel[0] * dt;
      p.pos[1] += p.vel[1] * dt;
      p.pos[2] += p.vel[2] * dt;
    }
  }

  /** The renderer's point list: alpha from remaining life. */
  function drawList() {
    const out = [];
    for (const p of list) {
      const t = p.life / p.maxLife;
      out.push({ pos: p.pos, color: p.color, alpha: Math.min(1, t * p.fade), size: p.size });
    }
    return out;
  }

  return { list, spawn, burst, update, drawList, MAX };
}
