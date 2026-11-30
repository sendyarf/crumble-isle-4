// Every block texture is generated here on a 2D canvas at 16x16: circuit grids, hazard stripes,
// cracked casing, rivets. They are stacked into one texture-array atlas so the WebGL shader never
// needs an atlas offset, and a per-face brightness plus a small jitter keeps the cubes from
// reading as flat single colours.

const SIZE = 16;

// Deterministic noise so the atlas is identical every run.
let seed = 0x1a2b3c4d;
function rnd() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}

function ctxOf() {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = false;
  return ctx;
}

function rect(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function noise(ctx, count, colors, size = 1) {
  for (let i = 0; i < count; i += 1) {
    ctx.fillStyle = colors[Math.floor(rnd() * colors.length)];
    ctx.fillRect(Math.floor(rnd() * SIZE), Math.floor(rnd() * SIZE), size, size);
  }
}

function border(ctx, color, inset = 0) {
  ctx.fillStyle = color;
  ctx.fillRect(inset, inset, SIZE - inset * 2, 1);
  ctx.fillRect(inset, SIZE - 1 - inset, SIZE - inset * 2, 1);
  ctx.fillRect(inset, inset, 1, SIZE - inset * 2);
  ctx.fillRect(SIZE - 1 - inset, inset, 1, SIZE - inset * 2);
}

function glowDot(ctx, x, y, color, r) {
  const g = ctx.createRadialGradient(x + 0.5, y + 0.5, 0, x + 0.5, y + 0.5, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2 + 1, r * 2 + 1);
}

const PAINTERS = {
  grid(ctx) {
    rect(ctx, 0, 0, SIZE, SIZE, '#28313f');
    rect(ctx, 1, 1, SIZE - 2, SIZE - 2, '#303a4b');
    rect(ctx, 2, 2, 5, 5, '#242c3b');
    rect(ctx, 9, 2, 5, 5, '#38445a');
    rect(ctx, 2, 9, 5, 5, '#38445a');
    rect(ctx, 9, 9, 5, 5, '#242c3b');
    border(ctx, 'rgba(0,240,255,0.62)');
    rect(ctx, 7, 7, 2, 2, 'rgba(255,176,0,0.75)');
    noise(ctx, 22, ['#39455a', '#1b2331', '#46556c']);
  },
  carbon(ctx) {
    rect(ctx, 0, 0, SIZE, SIZE, '#0d141d');
    for (let i = 0; i < SIZE; i += 3) {
      rect(ctx, i, 0, 1, SIZE, '#16202c');
      rect(ctx, 0, i, SIZE, 1, '#16202c');
    }
    rect(ctx, 3, 3, 10, 10, '#0a1017');
    border(ctx, '#00f0ff', 0);
    ctx.fillStyle = 'rgba(0,240,255,0.25)';
    ctx.fillRect(1, 1, SIZE - 2, 1);
    ctx.fillRect(1, 1, 1, SIZE - 2);
    rect(ctx, 7, 7, 2, 2, '#ffb000');
    noise(ctx, 12, ['#1a2634', '#0b1119']);
  },
  hull(ctx) {
    rect(ctx, 0, 0, SIZE, SIZE, '#2a3242');
    rect(ctx, 1, 1, 6, 6, '#313b4d');
    rect(ctx, 9, 2, 6, 5, '#242c3a');
    rect(ctx, 2, 9, 8, 5, '#2e3748');
    noise(ctx, 60, ['#333d4f', '#232b39', '#39455a', '#1d2531']);
    // rivets
    ctx.fillStyle = '#4b5a72';
    for (const [x, y] of [[2, 2], [12, 2], [2, 13], [12, 13], [7, 8]]) ctx.fillRect(x, y, 2, 2);
    // a torn scratch
    ctx.fillStyle = '#151b26';
    for (let i = 0; i < 6; i += 1) ctx.fillRect(4 + i, 11 - i, 1, 1);
    border(ctx, 'rgba(10,14,20,0.9)');
  },
  deck(ctx) {
    rect(ctx, 0, 0, SIZE, SIZE, '#1b2434');
    rect(ctx, 1, 1, SIZE - 2, SIZE - 2, '#222d3f');
    for (let i = 0; i < SIZE; i += 8) {
      rect(ctx, i, 0, 1, SIZE, 'rgba(0,240,255,0.30)');
      rect(ctx, 0, i, SIZE, 1, 'rgba(0,240,255,0.30)');
    }
    rect(ctx, 7, 7, 2, 2, 'rgba(255,176,0,0.85)');
    noise(ctx, 26, ['#2a3648', '#182130', '#334054']);
    border(ctx, 'rgba(0,240,255,0.22)');
  },
  deckSide(ctx) {
    rect(ctx, 0, 0, SIZE, SIZE, '#1d2534');
    rect(ctx, 0, 3, SIZE, 10, '#26313f');
    rect(ctx, 0, 3, SIZE, 1, '#3c4a5e');
    noise(ctx, 40, ['#222c3a', '#171e2a', '#2c3846']);
    ctx.fillStyle = '#48576d';
    for (let x = 2; x < SIZE; x += 5) {
      ctx.fillRect(x, 6, 1, 1);
      ctx.fillRect(x, 10, 1, 1);
    }
    rect(ctx, 0, 13, SIZE, 1, 'rgba(0,240,255,0.25)');
  },
  girder(ctx) {
    rect(ctx, 0, 0, SIZE, SIZE, '#232a35');
    rect(ctx, 4, 0, 8, SIZE, '#39434f');
    rect(ctx, 5, 0, 2, SIZE, '#4a5666');
    rect(ctx, 0, 0, 2, SIZE, '#171d26');
    rect(ctx, 14, 0, 2, SIZE, '#171d26');
    for (let y = 2; y < SIZE; y += 5) {
      rect(ctx, 3, y, 1, 2, '#10151c');
      rect(ctx, 12, y, 1, 2, '#10151c');
    }
    border(ctx, 'rgba(0,0,0,0.4)');
  },
  solar(ctx) {
    rect(ctx, 0, 0, SIZE, SIZE, '#2b3442');
    rect(ctx, 1, 1, 14, 14, '#081524');
    for (let x = 1; x < 15; x += 4) rect(ctx, x, 1, 1, 14, '#123049');
    for (let y = 1; y < 15; y += 4) rect(ctx, 1, y, 14, 1, '#123049');
    ctx.fillStyle = 'rgba(0,240,255,0.55)';
    ctx.fillRect(2, 2, 3, 2);
    ctx.fillRect(9, 6, 4, 1);
    border(ctx, '#46536a');
  },
  solarSide(ctx) {
    rect(ctx, 0, 0, SIZE, SIZE, '#2b3442');
    rect(ctx, 0, 6, SIZE, 5, '#39445a');
    noise(ctx, 30, ['#333d4f', '#232b39']);
    rect(ctx, 0, 0, SIZE, 1, '#55637c');
  },
  metal(ctx) {
    rect(ctx, 0, 0, SIZE, SIZE, '#39434f');
    rect(ctx, 1, 1, 14, 6, '#414c5a');
    rect(ctx, 1, 9, 14, 6, '#323b47');
    ctx.fillStyle = '#536274';
    for (const [x, y] of [[2, 2], [12, 2], [2, 12], [12, 12]]) ctx.fillRect(x, y, 2, 2);
    ctx.fillStyle = '#78899d';
    ctx.fillRect(4, 4, 6, 1);
    noise(ctx, 34, ['#3e4957', '#2d353f', '#46525f']);
    border(ctx, 'rgba(0,0,0,0.35)');
  },
  glass(ctx) {
    rect(ctx, 0, 0, SIZE, SIZE, '#122a3a');
    rect(ctx, 1, 1, 14, 14, '#1b445c');
    ctx.fillStyle = 'rgba(150,240,255,0.42)';
    ctx.fillRect(3, 3, 6, 1);
    ctx.fillRect(2, 4, 1, 4);
    ctx.fillStyle = 'rgba(255,176,0,0.20)';
    ctx.fillRect(10, 9, 4, 1);
    border(ctx, '#5ac8e0');
    rect(ctx, 6, 6, 4, 4, 'rgba(0,240,255,0.18)');
  },
  core(ctx) {
    rect(ctx, 0, 0, SIZE, SIZE, '#14212b');
    border(ctx, '#2b4450');
    glowDot(ctx, 8, 8, 'rgba(0,240,255,0.95)', 7);
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2;
      rect(ctx, Math.round(8 + Math.cos(a) * 4), Math.round(8 + Math.sin(a) * 4), 2, 2, '#7ff8ff');
    }
    rect(ctx, 6, 6, 5, 5, '#d8ffff');
    rect(ctx, 7, 7, 3, 3, '#ffffff');
    rect(ctx, 8, 8, 1, 1, '#ffe9a8');
  },
  cache(ctx) {
    rect(ctx, 0, 0, SIZE, SIZE, '#1a1608');
    glowDot(ctx, 8, 8, 'rgba(255,176,0,0.95)', 7);
    ctx.fillStyle = '#fff2c0';
    ctx.beginPath();
    ctx.moveTo(8, 2); ctx.lineTo(12, 8); ctx.lineTo(8, 14); ctx.lineTo(4, 8);
    ctx.closePath();
    ctx.fill();
    rect(ctx, 7, 5, 2, 6, '#ffb000');
    rect(ctx, 8, 3, 1, 1, '#ffffff');
    border(ctx, 'rgba(255,200,90,0.7)');
  },
  conduit(ctx) {
    rect(ctx, 0, 0, SIZE, SIZE, '#0c1c26');
    border(ctx, '#00f0ff');
    ctx.strokeStyle = 'rgba(0,240,255,0.9)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(8, 8, 5, 0, Math.PI * 2);
    ctx.stroke();
    rect(ctx, 7, 2, 2, 12, 'rgba(0,240,255,0.5)');
    rect(ctx, 2, 7, 12, 2, 'rgba(0,240,255,0.5)');
    rect(ctx, 7, 7, 2, 2, '#fff8d0');
  },
  relay(ctx) {
    rect(ctx, 0, 0, SIZE, SIZE, '#1b2430');
    border(ctx, '#2f4152');
    rect(ctx, 3, 3, 10, 10, '#26323f');
    rect(ctx, 5, 5, 6, 6, '#3d4c5c');
    rect(ctx, 7, 7, 2, 2, '#ffb000');
    rect(ctx, 2, 2, 1, 1, 'rgba(0,240,255,0.7)');
    rect(ctx, 13, 13, 1, 1, 'rgba(0,240,255,0.7)');
  },
  relaySide(ctx) {
    rect(ctx, 0, 0, SIZE, SIZE, '#1b2430');
    rect(ctx, 0, 2, SIZE, 2, '#33414f');
    rect(ctx, 0, 11, SIZE, 2, '#33414f');
    rect(ctx, 0, 7, SIZE, 1, 'rgba(0,240,255,0.35)');
    noise(ctx, 24, ['#222c39', '#161d27', '#2b3644']);
    for (const [x, y] of [[3, 4], [12, 4], [3, 13], [12, 13]]) rect(ctx, x, y, 1, 1, '#5b6c80');
  },
  mooring(ctx) {
    rect(ctx, 0, 0, SIZE, SIZE, '#0d2028');
    border(ctx, '#00f0ff');
    for (let r = 4; r >= 2; r -= 2) {
      ctx.strokeStyle = `rgba(0,240,255,${0.4 + r * 0.1})`;
      ctx.beginPath();
      ctx.arc(8, 8, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    rect(ctx, 6, 6, 5, 5, '#c8ffff');
    rect(ctx, 7, 7, 3, 3, '#ffffff');
  },
  mooringSide(ctx) {
    rect(ctx, 0, 0, SIZE, SIZE, '#16242c');
    rect(ctx, 0, 3, SIZE, 3, '#263a44');
    rect(ctx, 0, 4, SIZE, 1, 'rgba(0,240,255,0.6)');
    rect(ctx, 0, 12, SIZE, 2, '#263a44');
    rect(ctx, 7, 0, 2, SIZE, 'rgba(0,240,255,0.25)');
    noise(ctx, 18, ['#1d2b34', '#101a21']);
  },
  nav(ctx) {
    rect(ctx, 0, 0, SIZE, SIZE, '#241505');
    glowDot(ctx, 8, 8, 'rgba(255,176,0,1)', 8);
    rect(ctx, 5, 5, 6, 6, '#fff0c0');
    rect(ctx, 7, 7, 2, 2, '#ffffff');
  },
  scrap(ctx) {
    rect(ctx, 0, 0, SIZE, SIZE, '#232b36');
    for (let i = 0; i < 9; i += 1) {
      const w = 2 + Math.floor(rnd() * 4);
      const h = 2 + Math.floor(rnd() * 4);
      rect(ctx, Math.floor(rnd() * 12), Math.floor(rnd() * 12), w, h, rnd() > 0.5 ? '#313c4a' : '#1a212b');
    }
    rect(ctx, 3, 4, 3, 1, '#4d5c70');
    rect(ctx, 10, 11, 2, 2, '#0e1319');
    border(ctx, 'rgba(0,0,0,0.4)');
  },
  hazard(ctx) {
    rect(ctx, 0, 0, SIZE, SIZE, '#231a0a');
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, SIZE, SIZE);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,176,0,0.42)';
    ctx.lineWidth = 2;
    for (let i = -SIZE; i < SIZE * 2; i += 9) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + SIZE, SIZE);
      ctx.stroke();
    }
    ctx.restore();
    noise(ctx, 30, ['rgba(0,0,0,0.45)', 'rgba(255,210,120,0.10)', '#1a1408']);
    border(ctx, 'rgba(0,0,0,0.45)');
  },
  cable(ctx) {
    rect(ctx, 0, 0, SIZE, SIZE, '#0c1118');
    rect(ctx, 4, 0, 2, SIZE, '#222c38');
    rect(ctx, 7, 0, 3, SIZE, '#161d26');
    rect(ctx, 11, 0, 1, SIZE, '#2b3542');
    rect(ctx, 4, 6, 2, 1, 'rgba(0,240,255,0.7)');
    rect(ctx, 8, 12, 2, 1, 'rgba(255,176,0,0.7)');
  },
  engine(ctx) {
    rect(ctx, 0, 0, SIZE, SIZE, '#191d24');
    rect(ctx, 1, 1, 14, 14, '#232830');
    noise(ctx, 70, ['#2c323c', '#141820', '#383f4b']);
    ctx.fillStyle = 'rgba(255,176,0,0.55)';
    ctx.fillRect(4, 5, 1, 5);
    ctx.fillRect(5, 10, 4, 1);
    ctx.fillRect(11, 3, 1, 6);
    ctx.fillStyle = 'rgba(255,120,0,0.4)';
    ctx.fillRect(9, 8, 2, 1);
    border(ctx, 'rgba(0,0,0,0.6)');
  },
  crystal(ctx) {
    rect(ctx, 0, 0, SIZE, SIZE, '#081a22');
    ctx.fillStyle = 'rgba(0,240,255,0.85)';
    ctx.beginPath();
    ctx.moveTo(8, 1); ctx.lineTo(11, 8); ctx.lineTo(8, 15); ctx.lineTo(5, 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(220,255,255,0.9)';
    ctx.beginPath();
    ctx.moveTo(8, 3); ctx.lineTo(9, 8); ctx.lineTo(8, 12); ctx.lineTo(7, 8);
    ctx.closePath();
    ctx.fill();
    rect(ctx, 3, 11, 1, 3, 'rgba(0,240,255,0.5)');
    rect(ctx, 12, 4, 1, 4, 'rgba(0,240,255,0.5)');
  },
  vent(ctx) {
    rect(ctx, 0, 0, SIZE, SIZE, '#242c37');
    border(ctx, '#3b4757');
    for (let y = 3; y < SIZE - 2; y += 3) rect(ctx, 2, y, 12, 2, '#0e131a');
    rect(ctx, 2, 3, 12, 1, 'rgba(0,240,255,0.12)');
  },
  plain(ctx) {
    rect(ctx, 0, 0, SIZE, SIZE, '#2a3242');
  },
};

export const LAYER_NAMES = Object.keys(PAINTERS);

/** Build the RGBA bytes for every layer, bottom row first (WebGL's texture origin is the corner). */
export function buildTextureLayers() {
  seed = 0x1a2b3c4d;
  const layers = LAYER_NAMES.map((name) => {
    const ctx = ctxOf();
    PAINTERS[name](ctx);
    return ctx.getImageData(0, 0, SIZE, SIZE).data;
  });
  const data = new Uint8Array(SIZE * SIZE * 4 * layers.length);
  layers.forEach((pixels, index) => {
    const base = index * SIZE * SIZE * 4;
    // Flip vertically as we copy so v=0 is the tile's bottom.
    for (let y = 0; y < SIZE; y += 1) {
      const src = y * SIZE * 4;
      const dst = base + (SIZE - 1 - y) * SIZE * 4;
      data.set(pixels.subarray(src, src + SIZE * 4), dst);
    }
  });
  return { size: SIZE, data, count: layers.length };
}

/** Index of a layer name, for the mesh builder. */
export function layerIndex(name) {
  const i = LAYER_NAMES.indexOf(name);
  return i < 0 ? 0 : i;
}
