// Ritar en 3D-modell med WebGL: hudtextur, lera eller höjdlinjer, rörligt ljus med skuggor,
// originalets kontur som linje och färgkarta för asymmetri. Kameran är utan perspektiv, så att
// konturerna går att jämföra med profilfoton tagna på avstånd.

const COMMON = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;
`;
const VERT = `${COMMON}
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUv; layout(location=3) in vec3 aCol; layout(location=4) in float aHeat;
uniform mat3 uRot; uniform vec3 uTarget; uniform vec4 uProj; uniform float uDepth; uniform mat3 uLightRot; uniform float uRadius;
out vec3 vN, vPos, vCol, vShadow; out vec2 vUv; out float vHeat;
void main() {
  vec3 p = uRot * (aPos - uTarget); vPos = p; vN = uRot * aNrm; vUv = aUv; vCol = aCol; vHeat = aHeat;
  vec3 n = vN.z < 0. ? -vN : vN;
  vShadow = uLightRot * (p + n * uRadius * .006) / uRadius * .5 + .5;
  gl_Position = vec4(p.xy * uProj.xy + uProj.zw, -p.z / uDepth, 1.);
}`;
const FRAG = `${COMMON}
in vec3 vN, vPos, vCol, vShadow; in vec2 vUv; in float vHeat;
uniform sampler2D uTex; uniform sampler2DShadow uShadow; uniform bool uHasTex, uHasCol; uniform vec3 uBase, uLight; uniform int uMode; uniform float uBand, uHeatMax;
out vec4 outColor;
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
void main() {
  // Baksidor syns genom hål i skanningen. I konturen kan den utjämnade normalen peka lite bort från betraktaren.
  vec3 n = normalize(gl_FrontFacing ? vN : -vN); n = normalize(vec3(n.xy, max(n.z, .02)));
  vec3 a = lin(uBase);
  if (uMode == 0) { if (uHasTex) a = lin(texture(uTex, vUv).rgb); else if (uHasCol) a = lin(vCol); }
  if (uMode == 3) {
    // Blått: ligger innanför andra sidan. Orange: sticker ut mer. Grått: lika.
    a = lin(vec3(.80, .78, .77));
    if (vHeat == vHeat) { float t = clamp(vHeat / uHeatMax, -1., 1.); a = mix(a, t < 0. ? lin(vec3(.11, .25, .85)) : lin(vec3(.80, .33, .0)), smoothstep(.12, 1., abs(t))); }
    else a = lin(vec3(.62, .60, .60));
  }
  float d = dot(n, uLight), shade = 0.;
  // Mjuk skuggkant: medelvärdet av flera prov runt punkten.
  vec3 s = vShadow; s.z = 1. - s.z;
  for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) shade += texture(uShadow, vec3(s.xy + vec2(i, j) * .0011, s.z - .0015));
  shade /= 25.;
  if (any(lessThan(s.xy, vec2(0.))) || any(greaterThan(s.xy, vec2(1.)))) shade = 1.;
  // Huden släpper igenom lite ljus vid skuggkanten, mest rött.
  vec3 wrap = uMode == 0 ? vec3(.24, .12, .09) : vec3(.10);
  vec3 lit = max(vec3(0.), (vec3(d) + wrap) / (1. + wrap)) * shade;
  float sky = .5 + .5 * n.y, rim = .5 + .5 * n.z;
  vec3 c = a * (lit * 1.05 + vec3(.13, .14, .16) * (.45 + .55 * sky) * (.6 + .4 * rim) * 1.5);
  vec3 h = normalize(uLight + vec3(0., 0., 1.));
  c += vec3(.045) * pow(max(dot(n, h), 0.), 26.) * shade * step(0., d);
  if (uMode == 2) {
    float v = vPos.z / uBand, w = fwidth(v), f = abs(fract(v - .5) - .5) / max(w, 1e-5), big = abs(fract(v / 5. - .5) - .5) / max(w / 5., 1e-5);
    float fade = 1. - smoothstep(.35, .8, w);
    c = mix(c, vec3(.012, .045, .55), max((1. - smoothstep(.4, 1.3, f)) * .75, (1. - smoothstep(1., 2.2, big))) * fade);
  }
  outColor = vec4(pow(c, vec3(1. / 2.2)), 1.);
}`;
const FLAT = `${COMMON} uniform vec4 uFlat; out vec4 o; void main() { o = uFlat; }`;
const LIGHT_VERT = `${COMMON}
layout(location=0) in vec3 aPos; uniform mat3 uRot; uniform vec3 uTarget; uniform mat3 uLightRot; uniform float uRadius;
void main() { vec3 p = uLightRot * (uRot * (aPos - uTarget)) / uRadius; gl_Position = vec4(p.xy, -p.z, 1.); }`;
const MASK_VERT = `${COMMON}
layout(location=0) in vec3 aPos; uniform mat3 uRot; uniform vec3 uTarget; uniform vec4 uProj; uniform float uDepth;
void main() { vec3 p = uRot * (aPos - uTarget); gl_Position = vec4(p.xy * uProj.xy + uProj.zw, -p.z / uDepth, 1.); }`;
const SCREEN = `${COMMON} out vec2 vAt; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vAt = p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
// Originalets ytterkant, bara där den skiljer sig från den ändrade formens.
const OUTLINE = `${COMMON}
in vec2 vAt; uniform sampler2D uMask; uniform vec2 uPx; uniform vec3 uInk; out vec4 o;
void main() {
  float lo = 1., hi = 0., lo2 = 1., hi2 = 0., diff = 0.;
  for (int i = -4; i <= 4; i++) for (int j = -4; j <= 4; j++) {
    vec2 q = vec2(i, j), m = texture(uMask, vAt + q * uPx).rg; float r = length(q);
    if (r < 1.5) { lo = min(lo, m.r); hi = max(hi, m.r); }
    if (r < 3.) { lo2 = min(lo2, m.r); hi2 = max(hi2, m.r); }
    diff += abs(m.r - m.g);
  }
  if (diff < 6. || hi2 - lo2 < .5) discard;
  o = hi - lo > .5 ? vec4(uInk, 1.) : vec4(uInk.r > .5 ? vec3(.14, .11, .12) : vec3(1.), .8);
}`;

// ---------- Kvaternioner: [x, y, z, w], vrider modell till vy ----------

export const axisQ = (x, y, z, a) => { const s = Math.sin(a / 2); return [x * s, y * s, z * s, Math.cos(a / 2)]; };
export const mulQ = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const normQ = (q) => { const l = Math.hypot(...q); return q.map((v) => v / l); };
export const rowsQ = ([x, y, z, w]) => [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]];
function slerp(a, b, t) {
  let d = a.reduce((s, v, i) => s + v * b[i], 0); if (d < 0) { b = b.map((v) => -v); d = -d; }
  if (d > 0.9995) return normQ(a.map((v, i) => v + (b[i] - v) * t));
  const o = Math.acos(d), s = Math.sin(o); return a.map((v, i) => (Math.sin((1 - t) * o) * v + Math.sin(t * o) * b[i]) / s);
}
// yaw: grader åt personens höger (positivt visar höger sida). pitch: positivt ser uppifrån.
export function quatOf([a, b, c]) {
  const t = a[0] + b[1] + c[2]; let q;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(c[1] - b[2]) / s, (a[2] - c[0]) / s, (b[0] - a[1]) / s, s / 4]; }
  else if (a[0] > b[1] && a[0] > c[2]) { const s = Math.sqrt(1 + a[0] - b[1] - c[2]) * 2; q = [s / 4, (a[1] + b[0]) / s, (a[2] + c[0]) / s, (c[1] - b[2]) / s]; }
  else if (b[1] > c[2]) { const s = Math.sqrt(1 + b[1] - a[0] - c[2]) * 2; q = [(a[1] + b[0]) / s, s / 4, (b[2] + c[1]) / s, (a[2] - c[0]) / s]; }
  else { const s = Math.sqrt(1 + c[2] - a[0] - b[1]) * 2; q = [(a[2] + c[0]) / s, (b[2] + c[1]) / s, s / 4, (b[0] - a[1]) / s]; }
  return normQ(q);
}
export const viewQ = (yaw, pitch = 0) => mulQ(axisQ(1, 0, 0, (pitch * Math.PI) / 180), axisQ(0, 1, 0, (yaw * Math.PI) / 180));
const mat3 = (r) => [r[0][0], r[1][0], r[2][0], r[0][1], r[1][1], r[2][1], r[0][2], r[1][2], r[2][2]];

export const can3D = () => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } };

const SHADOW = 2048, MAX_TEX = 4096;

async function decode(blob, limit) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const k = Math.min(1, limit / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c;
  } catch { return null; } finally { URL.revokeObjectURL(url); }
}

export class View3D {
  // cb: { tap(träff), drag(id, träff), begin(id), end(id), marks(), overlay(g, project) }
  constructor(canvas, over, cb) {
    this.c = canvas; this.over = over; this.g2 = over.getContext('2d'); this.cb = cb;
    this.q = [0, 0, 0, 1]; this.zoom = 1; this.pan = [0, 0]; this.target = [0, 0, 0]; this.fit = 130;
    this.light = [-0.55, 0.45]; this.mode = 0; this.ghost = false; this.free = false; this.touch = new Map(); this.mesh = null; this.active = false;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.gl = null; });
    canvas.addEventListener('webglcontextrestored', () => { if (this.mesh) { this.init(); this.upload(); this.draw(); } });
    over.addEventListener('pointerdown', (e) => this.down(e)); over.addEventListener('pointermove', (e) => this.move(e));
    for (const t of ['pointerup', 'pointercancel']) over.addEventListener(t, (e) => this.up(e));
    over.addEventListener('wheel', (e) => { if (!this.mesh) return; e.preventDefault(); this.zoomAt(this.pos(e), Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
    over.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (d) { e.preventDefault(); this.turn(d[0] * 24, d[1] * 24); } else if (e.key === '+' || e.key === '-') { this.zoom *= e.key === '+' ? 1.15 : 1 / 1.15; this.draw(); }
    });
    new ResizeObserver(() => { if (this.active) this.size(); }).observe(canvas.parentElement);
  }

  init() {
    const gl = this.gl = this.c.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('webgl');
    const prog = (v, f) => {
      const p = gl.createProgram();
      for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
      gl.linkProgram(p); const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i).name; u[a] = gl.getUniformLocation(p, a); }
      return { p, u };
    };
    this.main = prog(VERT, FRAG); this.depth = prog(LIGHT_VERT, FLAT); this.maskP = prog(MASK_VERT, FLAT); this.line = prog(SCREEN, OUTLINE);
    this.empty = gl.createVertexArray();
    this.shadowTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
    for (const [k, v] of [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.shadowFb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0); gl.drawBuffers([gl.NONE]);
    this.maskTex = gl.createTexture(); this.maskFb = gl.createFramebuffer(); this.maskSize = '';
    this.blank = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.blank); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
  }

  // mesh: { pos, nrm, idx, uv, col, groups: [{ start, count, image, color }] }. Bilderna avkodas här.
  async setMesh(mesh) {
    if (!this.gl) this.init();
    for (const g of mesh.groups) if (g.image instanceof Blob) { const done = mesh.groups.find((o) => o.blob === g.image); g.blob = g.image; g.image = done ? done.image : await decode(g.image, Math.min(MAX_TEX, this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE))); }
    this.mesh = mesh; this.upload(); this.frameAll();
  }
  upload() {
    const { gl, mesh: m } = this; if (!gl) return;
    this.drop(); const buf = (data, use = gl.STATIC_DRAW) => { const b = gl.createBuffer(); this.trash.push(() => gl.deleteBuffer(b)); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, use); return b; };
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    const attr = (i, n, type = gl.FLOAT, norm = false) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, type, norm, 0, 0); };
    this.posB = buf(m.pos, gl.DYNAMIC_DRAW); attr(0, 3); this.nrmB = buf(m.nrm, gl.DYNAMIC_DRAW); attr(1, 3);
    if (m.uv) { buf(m.uv); attr(2, 2); } if (m.col) { buf(m.col); attr(3, 3, gl.UNSIGNED_BYTE, true); }
    this.heatB = buf(m.heat || new Float32Array(m.pos.length / 3), gl.DYNAMIC_DRAW); attr(4, 1);
    const ib = gl.createBuffer(); this.trash.push(() => gl.deleteBuffer(ib)); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW);
    this.vao0 = gl.createVertexArray(); gl.bindVertexArray(this.vao0); buf(m.base || m.pos); attr(0, 3); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bindVertexArray(null);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic'), made = new Map();
    this.texs = m.groups.map((g) => {
      if (!g.image) return null; if (made.has(g.image)) return made.get(g.image);
      const t = gl.createTexture(); this.trash.push(() => gl.deleteTexture(t)); made.set(g.image, t); gl.bindTexture(gl.TEXTURE_2D, t);
      if (g.image.data) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, g.image.width, g.image.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, g.image.data); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, g.image);
      gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      return t;
    });
  }
  drop() { for (const f of this.trash || []) f(); this.trash = []; }

  // Ny form på samma modell. base: originalet, för konturlinjen.
  update({ pos, nrm, base, heat }) {
    const { gl, mesh: m } = this; Object.assign(m, { pos, nrm }, base && { base }, heat && { heat });
    if (!gl) return;
    const put = (b, d) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d); };
    if (base) { this.upload(); return; }
    put(this.posB, pos); put(this.nrmB, nrm); if (heat) put(this.heatB, heat);
  }

  frameAll() {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], p = this.mesh.pos;
    for (let i = 0; i < p.length; i++) { const k = i % 3; if (p[i] < lo[k]) lo[k] = p[i]; if (p[i] > hi[k]) hi[k] = p[i]; }
    this.center = lo.map((v, i) => (v + hi[i]) / 2); this.radius = Math.hypot(...hi.map((v, i) => v - lo[i])) / 2;
  }

  size() {
    const b = this.c.parentElement.getBoundingClientRect(), r = Math.min(2.5, devicePixelRatio || 1);
    this.w = b.width; this.h = b.height; this.dpr = r;
    for (const c of [this.c, this.over]) { c.width = Math.max(1, Math.round(b.width * r)); c.height = Math.max(1, Math.round(b.height * r)); }
    this.draw(true);
  }

  // fit: halva höjden i mm som ska synas (eller halva bredden om rutan är smal).
  look({ q = this.q, target = this.target, fit = this.fit, zoom = 1 }, animate = true) {
    const from = { q: this.q, target: this.target, fit: this.fit / this.zoom, pan: this.pan }, t0 = performance.now(), run = (this.run = {});
    if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) { Object.assign(this, { q, target, fit, zoom, pan: [0, 0], run: null }); this.draw(); return; }
    this.zoom = 1;
    const step = (t) => {
      if (this.run !== run) return;
      const k = Math.min(1, (t - t0) / 380), e = k * k * (3 - 2 * k);
      this.q = slerp(from.q, q, e); this.target = target.map((v, i) => from.target[i] + (v - from.target[i]) * e); this.fit = from.fit + (fit / zoom - from.fit) * e; this.pan = from.pan.map((v) => v * (1 - e)); this.draw(true);
      if (k < 1) requestAnimationFrame(step); else this.run = null;
    };
    step(t0);
  }

  get scale() { return (Math.min(this.h, this.w * 1.12) / 2 / this.fit) * this.zoom; } // css-pixlar per mm
  view(p) { const r = rowsQ(this.q), d = p.map((v, i) => v - this.target[i]); return r.map((a) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2]); }
  project(p) { const v = this.view(p), s = this.scale; return { x: this.w / 2 + this.pan[0] + v[0] * s, y: this.h / 2 + this.pan[1] - v[1] * s, z: v[2] }; }

  // Punkten på ytan under (x, y) i css-pixlar: { p, n } eller null.
  pick(x, y) {
    const { pos, idx, nrm } = this.mesh, r = rowsQ(this.q), t = this.target, s = this.scale, n = pos.length / 3;
    const X = (x - this.w / 2 - this.pan[0]) / s, Y = -(y - this.h / 2 - this.pan[1]) / s;
    if (!this.tmp || this.tmp.length < n * 3) this.tmp = new Float32Array(n * 3);
    const v = this.tmp;
    for (let i = 0; i < n * 3; i += 3) { const a = pos[i] - t[0], b = pos[i + 1] - t[1], c = pos[i + 2] - t[2]; v[i] = r[0][0] * a + r[0][1] * b + r[0][2] * c - X; v[i + 1] = r[1][0] * a + r[1][1] * b + r[1][2] * c - Y; v[i + 2] = r[2][0] * a + r[2][1] * b + r[2][2] * c; }
    let best = -Infinity, hit = null;
    for (let k = 0; k < idx.length; k += 3) {
      const a = idx[k] * 3, b = idx[k + 1] * 3, c = idx[k + 2] * 3, w2 = v[a] * v[b + 1] - v[a + 1] * v[b], w0 = v[b] * v[c + 1] - v[b + 1] * v[c], w1 = v[c] * v[a + 1] - v[c + 1] * v[a];
      if (!((w0 >= 0 && w1 >= 0 && w2 >= 0) || (w0 <= 0 && w1 <= 0 && w2 <= 0))) continue;
      const sum = w0 + w1 + w2; if (!sum) continue;
      const z = (w0 * v[a + 2] + w1 * v[b + 2] + w2 * v[c + 2]) / sum; if (z > best) { best = z; hit = [a, b, c, w0 / sum, w1 / sum, w2 / sum]; }
    }
    if (!hit) return null;
    const [a, b, c, f, g, h] = hit, at = (d) => [0, 1, 2].map((i) => d[a + i] * f + d[b + i] * g + d[c + i] * h);
    return { p: at(pos), n: at(nrm) };
  }

  // ---------- Rörelser ----------

  pos(e) { const b = this.over.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; }
  down(e) {
    if (!this.mesh) return;
    this.over.setPointerCapture(e.pointerId); this.run = null;
    const p = this.pos(e); this.touch.set(e.pointerId, p);
    if (this.touch.size === 2) { if (this.held?.moved && this.held.mark) this.cb.end?.(this.held.mark.id); this.held = null; this.pinch = this.span(); return; }
    let mark = null, bd = 28;
    for (const m of this.cb.marks?.() || []) { if (m.hidden) continue; const s = this.project(m.p), d = Math.hypot(s.x - p.x, s.y - p.y) - (m.on ? 8 : 0); if (d < bd) { bd = d; mark = { id: m.id, dx: s.x - p.x, dy: s.y - p.y }; } }
    this.held = { start: p, last: p, mark, moved: false };
  }
  move(e) {
    if (!this.touch.has(e.pointerId)) return;
    const p = this.pos(e); this.touch.set(e.pointerId, p);
    if (this.touch.size === 2 && this.pinch) {
      const n = this.span(), o = this.pinch; this.pan = [this.pan[0] + n.x - o.x, this.pan[1] + n.y - o.y];
      if (this.free) this.q = normQ(mulQ(axisQ(0, 0, 1, o.a - n.a), this.q));
      this.zoomAt(n, n.d / o.d); this.pinch = n; return;
    }
    const h = this.held; if (!h) return;
    if (!h.moved && Math.hypot(p.x - h.start.x, p.y - h.start.y) < 5) return;
    if (!h.moved) { h.moved = true; if (h.mark) this.cb.begin?.(h.mark.id); }
    if (h.mark) { h.want = p; if (!h.req) h.req = requestAnimationFrame(() => { h.req = 0; const t = this.pick(h.want.x + h.mark.dx, h.want.y + h.mark.dy); if (t) this.cb.drag?.(h.mark.id, t); }); } else this.turn(p.x - h.last.x, p.y - h.last.y);
    h.last = p;
  }
  up(e) {
    if (!this.touch.delete(e.pointerId)) return;
    const h = this.held; if (this.touch.size < 2) this.pinch = null;
    if (h && !h.moved && e.type === 'pointerup') { if (h.mark) this.cb.pickMark?.(h.mark.id); else { const t = this.pick(h.start.x, h.start.y); if (t) this.cb.tap?.(t); } } else if (h?.moved && h.mark) this.cb.end?.(h.mark.id);
    this.held = null;
  }
  span() { const [a, b] = [...this.touch.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1, a: Math.atan2(b.y - a.y, b.x - a.x) }; }
  turn(dx, dy) {
    const k = 0.0095, X = axisQ(1, 0, 0, dy * k), Y = axisQ(0, 1, 0, dx * k);
    if (this.free) this.q = normQ(mulQ(mulQ(X, Y), this.q));
    else {
      // Huvudet snurrar kring sin egen lodlinje och går inte att vända upp och ned.
      const q = normQ(mulQ(mulQ(X, this.q), Y)); this.q = rowsQ(q)[1][1] > 0.1 ? q : normQ(mulQ(this.q, Y));
    }
    this.cb.turned?.(); this.draw();
  }
  zoomAt(p, f) {
    const t = Math.max(0.6, Math.min(9, this.zoom * f)), k = t / this.zoom, cx = p.x - this.w / 2, cy = p.y - this.h / 2;
    this.pan = [cx - (cx - this.pan[0]) * k, cy - (cy - this.pan[1]) * k]; this.zoom = t; this.draw();
  }

  // ---------- Ritning ----------

  draw(now = false) {
    if (!this.active || !this.mesh) return;
    if (!now) { if (!this.req) this.req = requestAnimationFrame(() => { this.req = 0; this.draw(true); }); return; }
    if (!this.w) return;
    this.paint(this.c.width, this.c.height, this.dpr);
    const g = this.g2; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, this.w, this.h); this.cb.overlay?.(g, (p) => this.project(p));
  }
  paint(W, H, dpr, background = [0.141, 0.11, 0.118]) {
    const { gl, mesh: m } = this; if (!gl || gl.isContextLost()) return;
    const s = this.scale * dpr, proj = [(2 * s) / W, (2 * s) / H, (2 * this.pan[0] * dpr) / W, (-2 * this.pan[1] * dpr) / H], rot = mat3(rowsQ(this.q)), R = this.radius * 1.02;
    const far = R + Math.hypot(...this.target.map((v, i) => v - this.center[i])), [lx, ly] = this.light, lz = Math.sqrt(Math.max(0.03, 1 - lx * lx - ly * ly)), len = Math.hypot(lx, ly, lz), L = [lx / len, ly / len, lz / len];
    // Ljusets eget koordinatsystem, för skuggkartan.
    const up = Math.abs(L[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0], X = [up[1] * L[2] - up[2] * L[1], up[2] * L[0] - up[0] * L[2], up[0] * L[1] - up[1] * L[0]], xl = Math.hypot(...X), x = X.map((v) => v / xl), y = [L[1] * x[2] - L[2] * x[1], L[2] * x[0] - L[0] * x[2], L[0] * x[1] - L[1] * x[0]], lrot = mat3([x, y, L]);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.depthMask(true);
    const all = m.idx.length, setup = ({ u }) => { gl.uniformMatrix3fv(u.uRot, false, rot); gl.uniform3fv(u.uTarget, this.target); if (u.uProj) gl.uniform4fv(u.uProj, proj); if (u.uDepth) gl.uniform1f(u.uDepth, far); if (u.uLightRot) gl.uniformMatrix3fv(u.uLightRot, false, lrot); if (u.uRadius) gl.uniform1f(u.uRadius, far); };

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFb); gl.viewport(0, 0, SHADOW, SHADOW); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.depth.p); setup(this.depth); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2); gl.bindVertexArray(this.vao); gl.drawElements(gl.TRIANGLES, all, gl.UNSIGNED_INT, 0); gl.disable(gl.POLYGON_OFFSET_FILL);

    const line = this.ghost && m.base;
    if (line) {
      if (this.maskSize !== `${W}x${H}`) {
        this.maskSize = `${W}x${H}`; gl.bindTexture(gl.TEXTURE_2D, this.maskTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.maskFb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.maskTex, 0);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.maskFb); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.DEPTH_TEST);
      gl.useProgram(this.maskP.p); setup(this.maskP);
      gl.colorMask(true, false, false, false); gl.uniform4f(this.maskP.u.uFlat, 1, 1, 1, 1); gl.bindVertexArray(this.vao0); gl.drawElements(gl.TRIANGLES, all, gl.UNSIGNED_INT, 0);
      gl.colorMask(false, true, false, false); gl.bindVertexArray(this.vao); gl.drawElements(gl.TRIANGLES, all, gl.UNSIGNED_INT, 0);
      gl.colorMask(true, true, true, true); gl.enable(gl.DEPTH_TEST);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.clearColor(...background, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const P = this.main, u = P.u; gl.useProgram(P.p); setup(P);
    gl.uniform3fv(u.uLight, L); gl.uniform1i(u.uMode, this.mode); gl.uniform1f(u.uBand, 2); gl.uniform1f(u.uHeatMax, 5);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.shadowTex); gl.uniform1i(u.uShadow, 1); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(u.uTex, 0);
    gl.bindVertexArray(this.vao); if (!m.col) gl.vertexAttrib3f(3, 1, 1, 1);
    m.groups.forEach((g, i) => {
      gl.bindTexture(gl.TEXTURE_2D, this.texs[i] || this.blank); gl.uniform1i(u.uHasTex, this.texs[i] ? 1 : 0); gl.uniform1i(u.uHasCol, m.col ? 1 : 0);
      gl.uniform3fv(u.uBase, this.mode === 0 && g.color ? g.color.map((v) => v / 255) : [0.82, 0.74, 0.69]); gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, g.start * 4);
    });
    if (line) {
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(this.line.p); gl.bindVertexArray(this.empty);
      gl.bindTexture(gl.TEXTURE_2D, this.maskTex); gl.uniform1i(this.line.u.uMask, 0); gl.uniform3fv(this.line.u.uInk, background[0] > 0.5 ? [0.11, 0.25, 0.85] : [1, 1, 1]); gl.uniform2f(this.line.u.uPx, Math.max(1, dpr * 0.6) / W, Math.max(1, dpr * 0.6) / H); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);
  }

  // En stillbild till kortet, utan att vyn på skärmen ändras.
  snapshot(w, h, o) {
    const keep = ['q', 'target', 'fit', 'zoom', 'pan', 'light', 'mode', 'ghost', 'w', 'h'].map((k) => [k, this[k]]), size = [this.c.width, this.c.height], out = document.createElement('canvas');
    Object.assign(this, { zoom: 1, pan: [0, 0], w, h }, o); this.c.width = out.width = w; this.c.height = out.height = h;
    this.paint(w, h, 1, o.background); const g = out.getContext('2d'); g.drawImage(this.c, 0, 0); o.overlay?.(g, (p) => this.project(p));
    for (const [k, v] of keep) this[k] = v; this.c.width = size[0]; this.c.height = size[1]; this.draw(true);
    return out;
  }
}
