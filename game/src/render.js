// The renderer: one WebGL2 canvas, a hand-written voxel mesher, a procedural space sky, additive
// beams and points, tinted prop boxes (sentinels, gateway ring, the drone's arm) and the held block.
// No library, no texture files — every block tile is a canvas-generated layer in a 2D texture array.
import { BLOCKS, ITEMS } from './config.js';
import { identity, invert, lookDir, multiply, perspective } from './math.js';
import { buildTextureLayers, LAYER_NAMES, layerIndex } from './textures.js';

const FACE_LIGHT = { top: 1.16, bottom: 0.44, north: 0.70, south: 0.98, east: 0.88, west: 0.78 };

// Unit-cube faces: normal, four corners counter-clockwise seen from outside, and their UVs.
const FACES = [
  { key: 'top', n: [0, 1, 0], v: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], uv: [[0, 0], [0, 1], [1, 1], [1, 0]] },
  { key: 'bottom', n: [0, -1, 0], v: [[0, 0, 1], [0, 0, 0], [1, 0, 0], [1, 0, 1]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { key: 'south', n: [0, 0, 1], v: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { key: 'north', n: [0, 0, -1], v: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { key: 'east', n: [1, 0, 0], v: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { key: 'west', n: [-1, 0, 0], v: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] },
];

const CUBE_POINTS = [
  [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0],
  [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1],
];
const CUBE_EDGES = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];

const WORLD_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aUV;
layout(location=2) in float aLayer;
layout(location=3) in float aShade;
layout(location=4) in float aGlow;
uniform mat4 uProj;
uniform mat4 uView;
uniform mat4 uModel;
out vec3 vUVW;
out float vShade;
out float vGlow;
out vec3 vWorld;
void main() {
  vec4 world = uModel * vec4(aPos, 1.0);
  vWorld = world.xyz;
  vUVW = vec3(aUV, aLayer);
  vShade = aShade;
  vGlow = aGlow;
  gl_Position = uProj * uView * world;
}`;

const WORLD_FS = `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec3 vUVW;
in float vShade;
in float vGlow;
in vec3 vWorld;
uniform sampler2DArray uAtlas;
uniform vec3 uCam;
uniform vec3 uFogColor;
uniform float uFog;
uniform float uTime;
uniform float uLayerMode;
uniform vec3 uLayerSet;
out vec4 outColor;
void main() {
  float layer = vUVW.z;
  if (uLayerMode > 0.5) layer = layer < 0.5 ? uLayerSet.x : (layer < 1.5 ? uLayerSet.y : uLayerSet.z);
  vec4 tex = texture(uAtlas, vec3(vUVW.xy, layer));
  if (tex.a < 0.05) discard;
  vec3 base = tex.rgb * vShade + tex.rgb * 0.14;
  base += tex.rgb * vGlow * (1.3 + 0.3 * sin(uTime * 3.0 + vWorld.x + vWorld.z));
  float dist = length(vWorld - uCam);
  float fog = uFog * (1.0 - exp(-dist * 0.012));
  outColor = vec4(mix(base, uFogColor, clamp(fog, 0.0, 0.72)), 1.0);
}`;

const SKY_VS = `#version 300 es
layout(location=0) in vec2 aPos;
uniform mat4 uInvViewProj;
uniform vec3 uCam;
out vec3 vDir;
void main() {
  vec4 far = uInvViewProj * vec4(aPos, 1.0, 1.0);
  vDir = far.xyz / far.w - uCam;
  gl_Position = vec4(aPos, 1.0, 1.0);
}`;

const SKY_FS = `#version 300 es
precision highp float;
in vec3 vDir;
uniform float uTime;
uniform vec3 uCam;
out vec4 outColor;

float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash13(i);
  float n100 = hash13(i + vec3(1,0,0));
  float n010 = hash13(i + vec3(0,1,0));
  float n110 = hash13(i + vec3(1,1,0));
  float n001 = hash13(i + vec3(0,0,1));
  float n101 = hash13(i + vec3(1,0,1));
  float n011 = hash13(i + vec3(0,1,1));
  float n111 = hash13(i + vec3(1,1,1));
  return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
             mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
}
float fbm(vec3 p) {
  return 0.55 * noise3(p) + 0.28 * noise3(p * 2.1) + 0.17 * noise3(p * 4.3);
}

void main() {
  vec3 dir = normalize(vDir);
  float h = dir.y;

  vec3 zenith = vec3(0.016, 0.024, 0.052);
  vec3 mid = vec3(0.070, 0.100, 0.196);
  vec3 color = mix(mid, zenith, smoothstep(0.02, 0.72, h));
  color = mix(color, vec3(0.10, 0.12, 0.20), smoothstep(0.30, 0.02, h));

  // Amber horizon band: a distant planet's limb.
  float band = smoothstep(0.20, 0.015, h) * smoothstep(-0.09, 0.015, h);
  color += vec3(0.86, 0.44, 0.07) * band * 0.62;
  color += vec3(0.20, 0.10, 0.03) * smoothstep(0.02, -0.30, h);

  // Stars above the band.
  vec3 p = dir * 300.0;
  vec3 cell = floor(p);
  vec3 f = fract(p) - 0.5;
  vec3 jit = vec3(hash13(cell + 1.7), hash13(cell + 4.1), hash13(cell + 9.3)) - 0.5;
  float d = length(f - jit * 0.62);
  float rnd = hash13(cell);
  float star = smoothstep(0.11, 0.0, d) * step(0.958, rnd);
  // a faint nebula so the upper sky is not a flat gradient
  float neb = fbm(dir * 3.4 + vec3(0.0, 0.6, 1.0));
  color += vec3(0.10, 0.16, 0.34) * smoothstep(0.56, 0.9, neb) * smoothstep(0.06, 0.4, h) * 0.55;
  color += vec3(0.22, 0.10, 0.24) * smoothstep(0.62, 0.95, fbm(dir * 2.1 + 3.0)) * smoothstep(0.05, 0.5, h) * 0.4;
  float twinkle = 0.55 + 0.45 * sin(uTime * 1.7 + rnd * 40.0);
  vec3 starCol = mix(vec3(0.75, 0.95, 1.0), vec3(1.0, 0.85, 0.6), step(0.994, rnd));
  color += starCol * star * twinkle * smoothstep(0.0, 0.18, h) * 1.5;

  // Thin cyan aurora ribbons high above.
  float aur = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float bandY = 0.42 + fi * 0.13 + 0.05 * sin(dir.x * 2.2 + uTime * 0.10 + fi * 1.7);
    float ribbon = smoothstep(0.055, 0.0, abs(h - bandY));
    float shape = 0.5 + 0.5 * sin(dir.x * 7.0 + dir.z * 4.0 + uTime * 0.22 + fi * 2.1);
    aur += ribbon * shape * (0.16 - fi * 0.035);
  }
  color += vec3(0.0, 0.72, 0.85) * aur * smoothstep(0.25, 0.6, h);

  // Distant station towers, silhouetted against the horizon glow.
  float az = atan(dir.z, dir.x);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float mAz = -2.6 + fi * 0.72;
    float w = 0.014 + fi * 0.004;
    float tower = 0.09 + fi * 0.035;
    float dAz = abs(atan(sin(az - mAz), cos(az - mAz)));
    float body = smoothstep(w, w * 0.75, dAz) * step(h, tower) * step(-0.30, h);
    // a stepped cap and a thin antenna read as a station, not a floating slab
    float cap = smoothstep(w * 0.55, w * 0.3, dAz) * step(h, tower + 0.035) * step(tower - 0.005, h);
    float mast = smoothstep(w * 0.10, w * 0.04, dAz) * step(h, tower + 0.06) * step(tower, h);
    body = max(body, max(cap, mast));
    color = mix(color, vec3(0.010, 0.014, 0.024), body * 0.96);
    // sparse lit windows on the tower face
    vec2 wg = vec2(dAz / w * 5.0, h * 150.0);
    float win = step(0.72, hash13(vec3(floor(wg), fi * 7.0)));
    win *= step(abs(fract(wg.y) - 0.5), 0.18) * step(abs(fract(wg.x) - 0.5), 0.22);
    win *= step(-0.06, h) * step(h, tower * 0.95);
    color += vec3(0.0, 0.9, 1.0) * win * body * 0.55;
    color += vec3(1.0, 0.62, 0.1) * win * body * 0.8 * step(0.55, hash13(vec3(fi, h * 40.0, 3.0)));
  }

  // The large low ringed planet.
  vec3 planetDir = normalize(vec3(-0.14, 0.125, -0.98));
  float ang = acos(clamp(dot(dir, planetDir), -1.0, 1.0));
  float R = 0.155;
  float disc = smoothstep(R, R * 0.96, ang);
  if (disc > 0.0) {
    // Stable local axes so the bands stay horizontal instead of knotting at the centre.
    vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), planetDir));
    vec3 up = cross(planetDir, right);
    vec3 rel = dir - planetDir;
    float px = dot(rel, right) / R;
    float py = dot(rel, up) / R;
    float r2 = clamp(px * px + py * py, 0.0, 1.0);
    float z = sqrt(1.0 - r2);
    float bands = 0.5 + 0.5 * sin(py * 7.0 + fbm(vec3(px * 2.4, py * 2.4, 2.0)) * 2.2);
    vec3 pcol = mix(vec3(0.20, 0.11, 0.09), vec3(0.56, 0.32, 0.16), bands);
    // day/night terminator toward the upper right
    float lit = clamp(0.35 + 0.65 * (0.55 * px + 0.55 * py + 0.4), 0.0, 1.0);
    pcol *= 0.35 + 0.85 * lit;
    pcol = mix(pcol, vec3(0.07, 0.12, 0.20), (1.0 - z) * 0.25);
    float rim = smoothstep(R * 0.86, R, ang);
    pcol += vec3(1.0, 0.62, 0.18) * rim * 0.55;
    color = mix(color, pcol, disc * 0.94);
  }
  float ring = smoothstep(0.006, 0.0, abs(ang - R * 1.22) - 0.009);
  float ringGap = smoothstep(0.004, 0.0, abs(ang - R * 1.36) - 0.006);
  color += vec3(1.0, 0.75, 0.38) * (ring * 0.34 + ringGap * 0.18);

  // Cyan wireframe grid on the void floor, fading with distance.
  if (h < -0.002) {
    float t = 26.0 / max(-h, 0.02);
    vec2 p2 = dir.xz * t;
    vec2 g = abs(fract(p2 / 7.0) - 0.5);
    float line = smoothstep(0.475, 0.5, max(g.x, g.y));
    color += vec3(0.0, 0.85, 1.0) * line * exp(-t * 0.012) * 0.33;
  }

  // Clouds far below, lit from beneath by the horizon glow.
  if (h < -0.05) {
    float t = 58.0 / max(-h, 0.05);
    vec2 cp = dir.xz * t * 0.6;
    float cloud = fbm(vec3(cp * 0.9 + uTime * 0.01, uTime * 0.004));
    cloud = smoothstep(0.48, 0.78, cloud);
    vec3 cloudCol = mix(vec3(0.10, 0.09, 0.14), vec3(0.42, 0.24, 0.10), 0.55);
    color = mix(color, cloudCol, cloud * exp(-t * 0.006) * 0.85);
  }

  color += vec3(0.20, 0.09, 0.02) * smoothstep(-0.1, -0.7, h) * 0.5;
  outColor = vec4(color, 1.0);
}`;

const FLAT_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec4 aColor;
uniform mat4 uProj;
uniform mat4 uView;
uniform mat4 uModel;
out vec4 vColor;
out vec3 vNormal;
out vec3 vWorld;
void main() {
  vec4 world = uModel * vec4(aPos, 1.0);
  vWorld = world.xyz;
  vNormal = normalize(mat3(uModel) * aNormal);
  vColor = aColor;
  gl_Position = uProj * uView * world;
}`;

const FLAT_FS = `#version 300 es
precision highp float;
in vec4 vColor;
in vec3 vNormal;
in vec3 vWorld;
uniform vec4 uTint;
uniform float uLit;
uniform vec3 uCam;
uniform float uFog;
out vec4 outColor;
void main() {
  vec3 n = normalize(vNormal);
  float light = mix(1.0, 0.52 + 0.48 * max(dot(n, normalize(vec3(0.3, 0.9, 0.2))), 0.0), uLit);
  float dist = length(vWorld - uCam);
  float fogged = uFog * (1.0 - exp(-dist * 0.012));
  vec3 col = mix(vColor.rgb * uTint.rgb * light, vec3(0.055, 0.075, 0.13), clamp(fogged, 0.0, 0.8));
  outColor = vec4(col, vColor.a * uTint.a);
}`;

const POINT_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aColor;
layout(location=2) in float aSize;
uniform mat4 uProj;
uniform mat4 uView;
uniform float uScale;
out vec4 vColor;
void main() {
  vec4 v = uView * vec4(aPos, 1.0);
  gl_Position = uProj * v;
  gl_PointSize = clamp(aSize * uScale / max(-v.z, 0.6), 1.5, 60.0);
  vColor = aColor;
}`;

const POINT_FS = `#version 300 es
precision highp float;
in vec4 vColor;
out vec4 outColor;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d);
  if (r > 0.5) discard;
  outColor = vec4(vColor.rgb, vColor.a * smoothstep(0.5, 0.04, r));
}`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(`shader: ${gl.getShaderInfoLog(shader)}`);
  return shader;
}

function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`link: ${gl.getProgramInfoLog(p)}`);
  const u = {};
  const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i += 1) {
    const info = gl.getActiveUniform(p, i);
    u[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, info.name);
  }
  return { p, u };
}

function hash3(x, y, z) {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

/** Build one island's mesh in local coordinates; its live drift offset is the model matrix. */
export function buildIslandMesh(island) {
  const verts = [];
  const indices = [];
  let vcount = 0;
  const { blocks } = island;

  for (const [key, id] of blocks) {
    const def = BLOCKS[id];
    if (!def) continue;
    const x = (key % 256) - 128;
    const y = (Math.floor(key / 256) % 256) - 128;
    const z = (Math.floor(key / 65536) % 256) - 128;
    const glow = def.light ? 1.0 : 0.0;
    const jitter = 0.92 + 0.16 * hash3(x, y, z);
    if (def.shape === 'cross') {
      addCross(verts, indices, vcount, x, y, z, layerIndex(def.tex[1]), 0.95, glow);
      vcount += 8;
      continue;
    }
    for (const face of FACES) {
      const n = face.n;
      const neighbour = blocks.get(key + n[0] + n[1] * 256 + n[2] * 65536);
      const nDef = neighbour ? BLOCKS[neighbour] : null;
      if (nDef && nDef.opaque) continue;
      if (neighbour === id && !def.opaque) continue;
      let layerName = def.tex[1];
      if (face.key === 'top') layerName = def.tex[0];
      else if (face.key === 'bottom') layerName = def.tex[2];
      const layer = layerIndex(layerName);
      let shade = FACE_LIGHT[face.key] * jitter;
      if (def.light) shade = 0.9 + 0.1 * jitter;
      const base = vcount;
      const inset = def.shape === 'post' ? 0.32 : 0;
      for (let i = 0; i < 4; i += 1) {
        const c = face.v[i];
        const cx = inset ? inset + c[0] * (1 - inset * 2) : c[0];
        const cy = inset ? inset + c[1] * (1 - inset * 2) : c[1];
        const cz = inset ? inset + c[2] * (1 - inset * 2) : c[2];
        verts.push(x + cx, y + cy, z + cz);
        verts.push(face.uv[i][0], face.uv[i][1]);
        verts.push(layer, shade, glow);
        vcount += 1;
      }
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  return { vertices: new Float32Array(verts), indices: new Uint32Array(indices), count: indices.length };
}

/** Crystal clusters: two crossed quads rather than a cube. */
function addCross(verts, indices, vcount, x, y, z, layer, shade, glow) {
  const quads = [
    [[0.5, 0.0, 0.12], [0.5, 0.0, 0.88], [0.5, 1.0, 0.88], [0.5, 1.0, 0.12]],
    [[0.12, 0.0, 0.5], [0.88, 0.0, 0.5], [0.88, 1.0, 0.5], [0.12, 1.0, 0.5]],
  ];
  let base = vcount;
  const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
  for (const quad of quads) {
    quad.forEach((c, i) => {
      verts.push(x + c[0], y + c[1], z + c[2], uvs[i][0], uvs[i][1], layer, shade, glow);
    });
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    base += 4;
  }
}

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error('WebGL2 is required');

  const atlasInfo = buildTextureLayers();
  const atlas = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, atlas);
  gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, atlasInfo.size, atlasInfo.size, atlasInfo.count, 0, gl.RGBA, gl.UNSIGNED_BYTE, atlasInfo.data);
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const worldProg = program(gl, WORLD_VS, WORLD_FS);
  const skyProg = program(gl, SKY_VS, SKY_FS);
  const flatProg = program(gl, FLAT_VS, FLAT_FS);
  const pointProg = program(gl, POINT_VS, POINT_FS);

  const proj = new Float32Array(16);
  const view = new Float32Array(16);
  const model = new Float32Array(16);
  const invViewProj = new Float32Array(16);
  let viewW = 1;
  let viewH = 1;

  // ---- sky triangle ----
  const skyVao = gl.createVertexArray();
  gl.bindVertexArray(skyVao);
  const skyBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  // ---- flat prop VAO: position, normal, colour ----
  const propVerts = (() => {
    const corners = [
      [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5],
      [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5],
    ];
    const faces = [
      [4, 5, 6, 7, [0, 0, 1]], [1, 0, 3, 2, [0, 0, -1]],
      [5, 1, 2, 6, [1, 0, 0]], [0, 4, 7, 3, [-1, 0, 0]],
      [7, 6, 2, 3, [0, 1, 0]], [0, 1, 5, 4, [0, -1, 0]],
    ];
    const out = [];
    for (const [a, b, c, d, n] of faces) {
      for (const idx of [a, b, c, a, c, d]) {
        const v = corners[idx];
        out.push(v[0], v[1], v[2], n[0], n[1], n[2], 1, 1, 1, 1);
      }
    }
    return new Float32Array(out);
  })();

  const propVao = gl.createVertexArray();
  gl.bindVertexArray(propVao);
  const propVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, propVbo);
  gl.bufferData(gl.ARRAY_BUFFER, propVerts, gl.STATIC_DRAW);
  const propStride = 10 * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, propStride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, propStride, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, propStride, 24);
  gl.bindVertexArray(null);

  // ---- line VAO (same layout, refilled per draw) ----
  const lineVao = gl.createVertexArray();
  const lineVbo = gl.createBuffer();
  gl.bindVertexArray(lineVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, lineVbo);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, propStride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, propStride, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, propStride, 24);
  gl.bindVertexArray(null);

  // ---- point VAO ----
  const pointVao = gl.createVertexArray();
  const pointVbo = gl.createBuffer();
  gl.bindVertexArray(pointVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, pointVbo);
  const pStride = 8 * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, pStride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, pStride, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, pStride, 28);
  gl.bindVertexArray(null);
  let pointData = new Float32Array(8 * 3000);

  // ---- textured cube for the held block (8-float world layout) ----
  const heldMesh = (() => {
    const verts = [];
    const idx = [];
    for (const face of FACES) {
      const base = verts.length / 8;
      for (let i = 0; i < 4; i += 1) {
        const c = face.v[i];
        const layer = face.key === 'top' ? 0 : face.key === 'bottom' ? 2 : 1;
        verts.push(c[0] - 0.5, c[1] - 0.5, c[2] - 0.5, face.uv[i][0], face.uv[i][1], layer, 1.0, 0.0);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
    const stride = 8 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 20);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 1, gl.FLOAT, false, stride, 28);
    gl.bindVertexArray(null);
    return { vao, count: idx.length, layers: [0, 1, 2] };
  })();

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    if (w !== canvas.width || h !== canvas.height) {
      canvas.width = w;
      canvas.height = h;
    }
    viewW = w;
    viewH = h;
  }

  function uploadMesh(island) {
    if (!island.dirty && island.mesh) return island.mesh;
    const data = buildIslandMesh(island);
    let mesh = island.mesh;
    if (!mesh) {
      mesh = { vao: gl.createVertexArray(), vbo: gl.createBuffer(), ibo: gl.createBuffer() };
      island.mesh = mesh;
    }
    gl.bindVertexArray(mesh.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data.vertices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);
    const stride = 8 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 20);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 1, gl.FLOAT, false, stride, 28);
    gl.bindVertexArray(null);
    mesh.count = data.count;
    island.dirty = false;
    return mesh;
  }

  function modelAt(x, y, z, yaw = 0, scale = 1) {
    const out = new Float32Array(16);
    const c = Math.cos(yaw) * scale;
    const s = Math.sin(yaw) * scale;
    out[0] = c; out[5] = scale; out[10] = c;
    out[2] = -s; out[8] = s;
    out[12] = x; out[13] = y; out[14] = z; out[15] = 1;
    return out;
  }


  function setFlatCamera(camera) {
    gl.useProgram(flatProg.p);
    gl.uniformMatrix4fv(flatProg.u.uProj, false, proj);
    gl.uniformMatrix4fv(flatProg.u.uView, false, view);
    gl.uniform1f(flatProg.u.uFog, 0);
    gl.uniform3fv(flatProg.u.uCam, camera);
    gl.uniform4f(flatProg.u.uTint, 1, 1, 1, 1);
    gl.uniform1f(flatProg.u.uLit, 1);
  }

  function drawLines(list, color, additive = true) {
    if (list.length === 0) return;
    const data = new Float32Array(list.length * 2 * 10);
    let i = 0;
    for (const [a, b] of list) {
      for (const v of [a, b]) {
        data[i++] = v[0]; data[i++] = v[1]; data[i++] = v[2];
        data[i++] = 0; data[i++] = 1; data[i++] = 0;
        data[i++] = color[0]; data[i++] = color[1]; data[i++] = color[2]; data[i++] = color[3] ?? 1;
      }
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.bindVertexArray(lineVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineVbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    identity(model);
    gl.uniformMatrix4fv(flatProg.u.uModel, false, model);
    gl.drawArrays(gl.LINES, 0, list.length * 2);
    gl.depthMask(true);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  function drawProp(pos, yaw, size, color, lit = true, additive = true) {
    gl.uniformMatrix4fv(flatProg.u.uModel, false, scaleModel(modelAt(pos[0], pos[1], pos[2], yaw), size[0], size[1], size[2]));
    gl.uniform4f(flatProg.u.uTint, color[0], color[1], color[2], color[3] ?? 1);
    gl.uniform1f(flatProg.u.uLit, lit ? 1 : 0);
    gl.bindVertexArray(propVao);
    if (additive) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 36);
    if (additive) {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.disable(gl.BLEND);
    }
  }

  function drawSky(state) {
    gl.useProgram(skyProg.p);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(skyVao);
    multiply(invViewProj, proj, view);
    invert(invViewProj, invViewProj);
    gl.uniformMatrix4fv(skyProg.u.uInvViewProj, false, invViewProj);
    gl.uniform3fv(skyProg.u.uCam, state.camera.pos);
    gl.uniform1f(skyProg.u.uTime, state.time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.enable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
  }

  function drawWorld(state) {
    gl.useProgram(worldProg.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, atlas);
    gl.uniform1i(worldProg.u.uAtlas, 0);
    gl.uniformMatrix4fv(worldProg.u.uProj, false, proj);
    gl.uniformMatrix4fv(worldProg.u.uView, false, view);
    gl.uniform3fv(worldProg.u.uCam, state.camera.pos);
    gl.uniform3fv(worldProg.u.uFogColor, [0.055, 0.07, 0.12]);
    gl.uniform1f(worldProg.u.uFog, 1);
    gl.uniform1f(worldProg.u.uTime, state.time);
    gl.uniform1f(worldProg.u.uLayerMode, 0);
    for (const island of state.world.islands) {
      const mesh = uploadMesh(island);
      if (!mesh || mesh.count === 0) continue;
      const [ox, oy, oz] = island.offset;
      gl.uniformMatrix4fv(worldProg.u.uModel, false, modelAt(ox, oy, oz));
      gl.bindVertexArray(mesh.vao);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
    }
    gl.bindVertexArray(null);
  }

  function drawBeams(state) {
    gl.useProgram(flatProg.p);
    setFlatCamera(state.camera.pos);
    const quads = [];
    for (const relay of state.world.relays) {
      if (relay.state === 'dead') continue;
      const island = relay.island;
      const base = [
        relay.local[0] + 0.5 + island.offset[0],
        relay.local[1] + 1.0 + island.offset[1],
        relay.local[2] + 0.5 + island.offset[2],
      ];
      const pulse = 0.7 + 0.3 * Math.sin(state.time * (relay.state === 'online' ? 3.2 : 7.0) + relay.height);
      const flicker = relay.flicker ? 0.35 + 0.65 * Math.abs(Math.sin(state.time * 16)) : 1;
      quads.push({
        base,
        color: relay.state === 'online' ? [0.0, 0.95, 1.0] : [1.0, 0.6, 0.0],
        alpha: (relay.state === 'online' ? 0.62 : 0.45) * pulse * flicker,
        width: relay.state === 'online' ? 0.6 : 0.42,
      });
    }
    if (quads.length === 0) return;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    const data = [];
    for (const q of quads) {
      const top = Math.min(46, 90);
      for (const [dx, dz] of [[-q.width, 0], [q.width, 0], [0, -q.width], [0, q.width]]) {
        data.push(q.base[0] + dx, q.base[1], q.base[2] + dz, 0, 1, 0, q.color[0], q.color[1], q.color[2], q.alpha);
        data.push(q.base[0] + dx, q.base[1] + top, q.base[2] + dz, 0, 1, 0, q.color[0], q.color[1], q.color[2], 0);
      }
    }
    identity(model);
    gl.uniformMatrix4fv(flatProg.u.uModel, false, model);
    gl.bindVertexArray(lineVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.LINES, 0, data.length / 10);
    gl.depthMask(true);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  function drawMoorings(state) {
    gl.useProgram(flatProg.p);
    setFlatCamera(state.camera.pos);
    const data = [];
    for (const island of state.world.islands) {
      if (!island.moored || island.anchored || island.id === 'debris') continue;
      const ox = island.offset[0];
      const oy = island.offset[1] + island.surfaceY + 0.06;
      const oz = island.offset[2];
      const r = Math.max(6, island.radius - 1.4);
      for (let i = 0; i < 48; i += 1) {
        const a0 = (i / 48) * Math.PI * 2;
        const a1 = ((i + 1) / 48) * Math.PI * 2;
        const alpha = i % 3 === 0 ? 0.7 : 0.1;
        data.push(ox + Math.cos(a0) * r, oy, oz + Math.sin(a0) * r, 0, 1, 0, 0.0, 0.95, 1.0, alpha);
        data.push(ox + Math.cos(a1) * r, oy, oz + Math.sin(a1) * r, 0, 1, 0, 0.0, 0.95, 1.0, alpha);
      }
    }
    if (data.length === 0) return;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    identity(model);
    gl.uniformMatrix4fv(flatProg.u.uModel, false, model);
    gl.bindVertexArray(lineVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.LINES, 0, data.length / 10);
    gl.depthMask(true);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  /** Sentinels: shell, spinning ring, four pods, red eye and the glowing underside core. */
  function drawSentinels(state) {
    gl.useProgram(flatProg.p);
    setFlatCamera(state.camera.pos);
    for (const s of state.sentinels) {
      if (s.hidden) continue;
      const p = s.pos;
      const alerted = s.state === 'chase' || s.state === 'alert';
      // Solid gunmetal shell so the drone reads as a machine, not a glow.
      const aim = s.aim ?? [0, 0, -1];
      drawProp(p, s.spin, [1.3, 0.8, 1.3], [0.21, 0.26, 0.32, 1], true, false);
      drawProp([p[0], p[1] + 0.46, p[2]], s.spin, [0.86, 0.22, 0.86], [0.28, 0.34, 0.41, 1], true, false);
      // The eye: a lens on the front face that switches from amber (asleep) to red (locked on).
      const eye = s.state === 'disabled' ? [0.1, 0.1, 0.12, 1] : alerted ? [1.0, 0.14, 0.07, 1] : [0.85, 0.45, 0.12, 1];
      const eyePos = [p[0] + aim[0] * 0.62, p[1] + aim[1] * 0.62 - 0.02, p[2] + aim[2] * 0.62];
      drawProp(eyePos, 0, [0.5, 0.5, 0.5], eye, false, false);
      // Thruster on the underside.
      drawProp([p[0], p[1] - 0.5, p[2]], 0, [0.3, 0.24, 0.3], [0.4, 0.85, 1.0, 1], false, true);
      for (let i = 0; i < 4; i += 1) {
        const a = s.ringAngle + (i / 4) * Math.PI * 2;
        drawProp([p[0] + Math.cos(a) * 1.16, p[1] + 0.06, p[2] + Math.sin(a) * 1.16], -a, [0.44, 0.2, 0.44], [0.19, 0.24, 0.3, 1], true, false);
        drawProp([p[0] + Math.cos(a) * 1.16, p[1] + 0.06, p[2] + Math.sin(a) * 1.16], -a, [0.08, 0.06, 0.08], alerted ? [1.0, 0.3, 0.08, 1] : [0.85, 0.55, 0.12, 1], false, true);
        const b = a + 0.78;
        drawProp([p[0] + Math.cos(b) * 0.74, p[1] - 0.46, p[2] + Math.sin(b) * 0.74], 0, [0.2, 0.26, 0.2], [0.18, 0.23, 0.29, 1], true, false);
        drawProp([p[0] + Math.cos(b) * 0.74, p[1] - 0.66, p[2] + Math.sin(b) * 0.74], 0, [0.12, 0.08, 0.12], alerted ? [1.0, 0.5, 0.12, 1] : [0.0, 0.85, 1.0, 1], false, true);
      }
      if (alerted) {
        // reticle light on the player, drawn as a small red box out in front
        drawProp([p[0] + s.aim[0] * 1.6, p[1] + s.aim[1] * 1.6, p[2] + s.aim[2] * 1.6], 0, [0.16, 0.13, 0.16], [1.0, 0.12, 0.06, 1], false, true);
      }
    }
  }

  function drawPaths(state) {
    const points = [];
    for (const path of state.paths ?? []) {
      for (const p of path.dots) points.push({ pos: p.pos, color: [0.0, 0.9, 1.0], alpha: p.alpha * 2.4, size: 0.8 });
      for (const p of path.trail) points.push({ pos: p.pos, color: [0.0, 0.9, 1.0], alpha: p.alpha, size: 0.9 });
    }
    gl.useProgram(pointProg.p);
    gl.bindVertexArray(pointVao);
    gl.uniformMatrix4fv(pointProg.u.uProj, false, proj);
    gl.uniformMatrix4fv(pointProg.u.uView, false, view);
    gl.uniform1f(pointProg.u.uScale, viewH * 0.9);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    gl.drawArrays(gl.POINTS, 0, points.length);
    gl.depthMask(true);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
    void points;
  }

  function drawPoints(list, additive = true) {
    if (!list || list.length === 0) return;
    const need = list.length * 8;
    if (pointData.length < need) pointData = new Float32Array(Math.max(need, pointData.length * 2));
    let i = 0;
    for (const p of list) {
      pointData[i++] = p.pos[0]; pointData[i++] = p.pos[1]; pointData[i++] = p.pos[2];
      pointData[i++] = p.color[0]; pointData[i++] = p.color[1]; pointData[i++] = p.color[2];
      pointData[i++] = p.alpha ?? 1;
      pointData[i++] = p.size ?? 0.2;
    }
    gl.useProgram(pointProg.p);
    gl.bindVertexArray(pointVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, pointVbo);
    gl.bufferData(gl.ARRAY_BUFFER, pointData.subarray(0, need), gl.DYNAMIC_DRAW);
    gl.uniformMatrix4fv(pointProg.u.uProj, false, proj);
    gl.uniformMatrix4fv(pointProg.u.uView, false, view);
    gl.uniform1f(pointProg.u.uScale, viewH * 0.9);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.drawArrays(gl.POINTS, 0, list.length);
    gl.depthMask(true);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  function drawBlockOutline(pos, color, grow = 0) {
    const points = CUBE_POINTS.map((c) => [pos[0] + c[0] * (1 + grow) - grow / 2, pos[1] + c[1] * (1 + grow) - grow / 2, pos[2] + c[2] * (1 + grow) - grow / 2]);
    const lines = [];
    for (const [a, b] of CUBE_EDGES) lines.push([points[a], points[b]]);
    gl.useProgram(flatProg.p);
    setFlatCamera([0, 0, 0]);
    gl.uniformMatrix4fv(flatProg.u.uProj, false, proj);
    gl.uniformMatrix4fv(flatProg.u.uView, false, view);
    drawLines(lines, color, true);
  }

  function drawGhost(state) {
    if (!state.ghost) return;
    const pos = state.ghost.pos;
    drawBlockOutline(pos, [0.1, 1.0, 1.0, 0.9], 0.02);
    gl.useProgram(flatProg.p);
    setFlatCamera(state.camera.pos);
    gl.bindVertexArray(propVao);
    gl.uniformMatrix4fv(flatProg.u.uModel, false, scaleModel(modelAt(pos[0] + 0.5, pos[1] + 0.5, pos[2] + 0.5), 0.98, 0.98, 0.98));
    gl.uniform4f(flatProg.u.uTint, 0.0, 0.9, 1.0, 0.16);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, 36);
    gl.depthMask(true);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  function drawTarget(state) {
    if (!state.target) return;
    const { pos, progress } = state.target;
    drawBlockOutline(pos, [1.0, 0.7, 0.1, 0.55 + progress * 0.45], 0.015);
    if (progress > 0.02) {
      gl.useProgram(flatProg.p);
      setFlatCamera(state.camera.pos);
      gl.bindVertexArray(propVao);
      gl.uniformMatrix4fv(flatProg.u.uModel, false, scaleModel(modelAt(pos[0] + 0.5, pos[1] + 0.5, pos[2] + 0.5), 1.005, 1.005, 1.005));
      gl.uniform4f(flatProg.u.uTint, 0.02, 0.02, 0.03, 0.15 + progress * 0.55);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.drawArrays(gl.TRIANGLES, 0, 36);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(null);
    }
  }

  /** The repair drone's segmented arm with its gripper, holding the selected block. */
  /** Scale a model matrix by (sx,sy,sz) about the pivot, keeping the pivot in place.
   *  No-op for the standard callers below. */
  function scaleModel(m, sx, sy, sz) {
    const out = new Float32Array(m);
    out[0] *= sx; out[1] *= sx; out[2] *= sx;
    out[4] *= sy; out[5] *= sy; out[6] *= sy;
    out[8] *= sz; out[9] *= sz; out[10] *= sz;
    return out;
  }

  function drawViewmodel(state) {
    const vm = state.viewmodel;
    if (!vm || !vm.item) return;
    const swing = vm.swing ?? 0;
    const bob = Math.sin(state.time * 1.9) * 0.012 + Math.sin(state.time * 0.73) * 0.007;
    const drop = vm.drop ?? 0;
    gl.clear(gl.DEPTH_BUFFER_BIT);
    perspective(proj, 58 * Math.PI / 180, viewW / viewH, 0.05, 12);
    identity(view);
    gl.useProgram(flatProg.p);
    setFlatCamera([0, 0, 0]);
    gl.uniformMatrix4fv(flatProg.u.uProj, false, proj);
    gl.uniformMatrix4fv(flatProg.u.uView, false, view);
    const base = [0.52 + bob, -0.6 + bob + drop + Math.sin(swing * Math.PI) * 0.11, -1.32 - Math.sin(swing * Math.PI) * 0.12];
    const parts = [
      { off: [-0.26, -0.06, 0.14], size: [0.19, 0.17, 0.34], tint: [0.24, 0.28, 0.35, 1] },
      { off: [-0.10, 0.03, 0.04], size: [0.14, 0.14, 0.22], tint: [0.31, 0.37, 0.46, 1] },
      { off: [0.02, 0.09, -0.02], size: [0.09, 0.09, 0.14], tint: [0.14, 0.18, 0.23, 1] },
      // gripper fingers and the cyan cutter emitter
      { off: [0.10, 0.19, -0.06], size: [0.045, 0.09, 0.16], tint: [0.55, 0.62, 0.72, 1] },
      { off: [0.10, 0.02, -0.06], size: [0.045, 0.09, 0.16], tint: [0.55, 0.62, 0.72, 1] },
      { off: [0.12, 0.10, -0.09], size: [0.035, 0.035, 0.035], tint: [0.0, 0.95, 1.0, 1] },
    ];
    // Mirror the arm across the viewmodel group's anchor (base) so the hand reads as a right hand.
    gl.bindVertexArray(propVao);
    for (const part of parts) {
      gl.uniformMatrix4fv(flatProg.u.uModel, false, modelAt(base[0] - part.off[0], base[1] + part.off[1], base[2] + part.off[2], -0.45));
      gl.uniform4f(flatProg.u.uTint, part.tint[0], part.tint[1], part.tint[2], 1);
      gl.drawArrays(gl.TRIANGLES, 0, 36);
    }
    // The held block, textured, in the mirrored gripper.
    const item = ITEMS[vm.item];
    if (item) {
      const def = BLOCKS[item.block];
      const layerTop = layerIndex(def.tex[0]);
      const layerSide = layerIndex(def.tex[1]);
      const layerBottom = layerIndex(def.tex[2]);
      gl.useProgram(worldProg.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, atlas);
      gl.uniform1i(worldProg.u.uAtlas, 0);
      gl.uniformMatrix4fv(worldProg.u.uProj, false, proj);
      gl.uniformMatrix4fv(worldProg.u.uView, false, view);
      gl.uniform3fv(worldProg.u.uCam, [0, 0, 0]);
      gl.uniform3fv(worldProg.u.uFogColor, [0.05, 0.07, 0.12]);
      gl.uniform1f(worldProg.u.uFog, 0);
      const m = modelAt(base[0] - 0.11, base[1] + 0.235, base[2] - 0.10, 0.6 + Math.sin(swing * Math.PI) * 0.8);
      gl.uniformMatrix4fv(worldProg.u.uModel, false, m);
      gl.bindVertexArray(heldMesh.vao);
      // The held cube stores face class 0/1/2 (top/side/bottom); the uniform maps it to the item's layers.
      gl.uniform1f(worldProg.u.uLayerMode, 1);
      gl.uniform3f(worldProg.u.uLayerSet, layerTop, layerSide, layerBottom);
      gl.drawElements(gl.TRIANGLES, heldMesh.count, gl.UNSIGNED_INT, 0);
      gl.bindVertexArray(null);
    }
    gl.useProgram(flatProg.p);
  }

  function draw(state) {
    resize();
    gl.viewport(0, 0, viewW, viewH);
    gl.clearColor(0.016, 0.024, 0.05, 1);
    gl.clearDepth(1);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const camera = state.camera;
    perspective(proj, (state.fov ?? 72) * Math.PI / 180, viewW / viewH, 0.08, 320);
    lookDir(view, camera.pos, camera.dir);

    drawSky(state);
    drawWorld(state);
    drawBeams(state);
    drawMoorings(state);
    drawSentinels(state);
    drawTarget(state);
    drawGhost(state);
    drawPaths(state);
    drawPoints(state.particles, true);
    drawViewmodel(state);
  }

  return { gl, draw, resize, atlasInfo, layerIndex, layerMap: Object.fromEntries(LAYER_NAMES.map((name, i) => [name, i])) };
}
