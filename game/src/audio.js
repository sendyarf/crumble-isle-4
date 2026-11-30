// Small synthesized sounds for every event: mining ticks, breaks, placements, cache chimes, relay
// fanfares, seal tones, unlock stings, sentinel chirps and zaps, the surge alarm and the ambient hum.
// Nothing is loaded; every sound is built from oscillators and noise buffers.

export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  let hum = null;

  function ensure() {
    if (ctx) return ctx;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ctx.destination);
    return ctx;
  }

  function now() {
    return ctx ? ctx.currentTime : 0;
  }

  function tone(freq, duration, type = 'sine', gain = 0.2, slideTo = null, delay = 0) {
    if (!ctx || muted) return;
    const t0 = now() + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + duration);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + Math.min(0.02, duration * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + duration);
    osc.connect(g).connect(master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  }

  function noise(duration, gain = 0.2, filterFreq = 1200, type = 'lowpass', delay = 0) {
    if (!ctx || muted) return;
    const t0 = now() + delay;
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(filter).connect(g).connect(master);
    src.start(t0);
  }

  return {
    unlock() {
      const c = ensure();
      if (c && c.state === 'suspended') c.resume();
    },
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.55;
      return muted;
    },
    setMuted(value) {
      muted = value;
      if (master) master.gain.value = muted ? 0 : 0.55;
    },
    tick() {
      noise(0.05, 0.05, 2400, 'highpass');
      tone(180 + Math.random() * 60, 0.05, 'square', 0.04);
    },
    breakBlock() {
      noise(0.18, 0.22, 900);
      tone(120, 0.16, 'triangle', 0.12, 60);
    },
    place() {
      tone(150, 0.1, 'square', 0.1, 90);
      noise(0.07, 0.1, 500);
    },
    cache() {
      tone(880, 0.18, 'sine', 0.16);
      tone(1320, 0.26, 'sine', 0.12, null, 0.09);
      tone(1760, 0.34, 'triangle', 0.08, null, 0.18);
    },
    seal() {
      tone(340, 0.14, 'square', 0.09);
      tone(510, 0.16, 'square', 0.07, null, 0.07);
    },
    relay() {
      const notes = [392, 523, 659, 784];
      notes.forEach((f, i) => tone(f, 0.5, 'triangle', 0.16, null, i * 0.12));
      noise(0.5, 0.08, 300);
    },
    unlock() {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.34, 'sine', 0.16, null, i * 0.07));
    },
    moor() {
      tone(220, 0.4, 'sine', 0.16, 110);
      noise(0.35, 0.12, 700);
    },
    chirp() {
      tone(1500, 0.07, 'square', 0.08, 2400);
      tone(2400, 0.06, 'square', 0.06, 1500, 0.09);
    },
    zap() {
      noise(0.16, 0.24, 1800, 'bandpass');
      tone(90, 0.2, 'sawtooth', 0.16, 40);
    },
    hit() {
      noise(0.06, 0.14, 2600, 'highpass');
      tone(520, 0.06, 'square', 0.06, 300);
    },
    disabled() {
      noise(0.3, 0.2, 600);
      tone(400, 0.4, 'sawtooth', 0.1, 60);
    },
    fall() {
      noise(0.4, 0.3, 250);
      tone(80, 0.4, 'sine', 0.2, 40);
    },
    dash() {
      noise(0.18, 0.16, 2000, 'bandpass');
      tone(700, 0.14, 'sine', 0.1, 1400);
    },
    alarm() {
      for (let i = 0; i < 3; i += 1) {
        tone(320, 0.22, 'square', 0.13, 220, i * 0.34);
      }
    },
    error() {
      tone(180, 0.16, 'square', 0.1, 120);
    },
    win() {
      [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.7, 'triangle', 0.18, null, i * 0.13));
      noise(1.2, 0.06, 400);
    },
    lose() {
      [392, 330, 262, 196].forEach((f, i) => tone(f, 0.6, 'sine', 0.16, null, i * 0.18));
    },
    ambient(on) {
      if (!ctx) return;
      if (on && !hum) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 54;
        g.gain.value = 0.05;
        osc.connect(g).connect(master);
        osc.start();
        hum = { osc, g };
      } else if (!on && hum) {
        hum.g.kill ? null : null;
        try { hum.osc.stop(); } catch { /* already stopped */ }
        hum = null;
      }
    },
  };
}
