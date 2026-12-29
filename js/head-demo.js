// Påhittat huvud i 3D, så att det går att prova utan egen skanning och testa med facit.
// Samma sidoprofil som exempelbilderna. Hakan är förskjuten åt vänster och höger kindben är plattare.
import { FRONT, DEMO_TRUTH } from './demo.js';

export const DEMO_SHIFT = 4, DEMO_CHEEK = 3.5;

const S = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const G = (x, y, cx, cy, rx, ry) => Math.exp(-(((x - cx) / rx) ** 2) - ((y - cy) / ry) ** 2);
// Mjuk kurva genom stödpunkter [y, värde…], ordnade uppifrån och ned (y uppåt).
export function curve(keys, col = 1) {
  const n = keys.length, m = keys.map((k, i) => { const a = keys[Math.max(0, i - 1)], b = keys[Math.min(n - 1, i + 1)]; return (b[col] - a[col]) / (b[0] - a[0]); });
  return (y) => {
    if (y >= keys[0][0]) return keys[0][col]; if (y <= keys[n - 1][0]) return keys[n - 1][col];
    let i = 0; while (keys[i + 1][0] > y) i++;
    const h = keys[i + 1][0] - keys[i][0], t = (y - keys[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * keys[i][col] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * keys[i + 1][col] + (t3 - t2) * h * m[i + 1];
  };
}
const TOP = [[127, -6], [125, 18], [120, 40], [112, 57]];
const PROFILE = [...TOP, ...FRONT.map(([z, y]) => [-y, z])];
// [y, halva bredden, bakkant, framkant utan näsa, läppar och haka, bredd på det som sticker ut]
const FORM = [
  [127, 1, -8, -6, 40], [125, 25, -38, 18, 40], [120, 41, -58, 40, 40], [112, 53, -73, 57, 40], [101, 62, -84, 72, 40], [86, 69, -93, 86, 40], [69, 73, -99, 95.5, 40],
  [53, 75, -101, 100, 40], [42, 75.5, -100, 100.5, 30], [33, 75, -98, 97, 16], [26, 74.5, -96, 92.5, 10], [10, 73, -92, 91, 9.5], [-8, 71.5, -87, 92, 12], [-21, 70, -83, 93, 12.5],
  [-29, 69, -80, 94, 11], [-36, 67.5, -78, 95, 15], [-45, 65, -75, 94.5, 24], [-57, 61.5, -71, 92, 23], [-66.5, 58.5, -68, 87.5, 20], [-77, 55, -66, 86.5, 19], [-82, 53.5, -65, 86, 19],
  [-89, 52, -64, 84, 20], [-95, 51.5, -64, 79, 24], [-98, 51.5, -63, 68, 30], [-101, 51.5, -63, 55.5, 30], [-106, 52, -63, 47, 30], [-115, 53, -63, 43, 30], [-135, 55, -64, 41, 30], [-160, 60, -66, 42, 30], [-185, 74, -70, 50, 30],
];
export const zMid = curve(PROFILE), front = curve(FORM, 3), broad = curve(FORM, 4); // även grunden för reliefen i relief.js
const half = curve(FORM, 1), rear = curve(FORM, 2);

const slide = (y, z) => S(-33, -72, y) * (1 - S(-96, -140, y)) * S(5, 60, z); // hakans förskjutning i sidled

function surface(y, th) {
  const w = half(y), f = front(y), b = rear(y), c = Math.min(8, (f + b) / 2 + 4), s = Math.sin(th), k = Math.cos(th), e = 2 / 2.15;
  let x = w * Math.sign(s) * Math.abs(s) ** e, z = c + (k > 0 ? f - c : c - b) * Math.sign(k) * Math.abs(k) ** e;
  const ax = Math.abs(x), side = Math.sign(x), ahead = S(8, 45, z);
  // Näsa, läppar och haka: det som profilen har utöver ansiktets grundform.
  let out = (zMid(y) - f) * Math.exp(-((ax / broad(y)) ** 2.5));
  out += 7.5 * G(ax, y, 13, -21, 5.5, 6.5) - 2.5 * G(ax, y, 17.5, -15, 4, 7); // näsvingar
  out += -10 * G(ax, y, 30, 15, 15, 10) + 7.5 * G(ax, y, 31, 14, 13, 8) + 2.5 * G(ax, y, 33, 32, 18, 7); // ögonhåla, öga, ögonbrynsbåge
  out += -1.6 * G(ax, y, 30, -36, 9, 13) + 2 * G(ax, y, 44, -34, 16, 16); // fåran näsa–mun, kinden
  z += out * ahead;
  const cheek = (side < 0 ? 5 - DEMO_CHEEK : 5) * G(ax, y, 53, -8, 17, 13) * ahead;
  x += side * 0.65 * cheek; z += 0.76 * cheek;
  x += side * (3.5 * G(z, y, 14, -66, 24, 22) - 3 * G(z, y, 30, -100, 26, 9) - 2.5 * G(z, y, 60, 38, 18, 16)); // käkvinkel, under käken, tinning
  // Ytteröra
  const u = (z + 11) / 15.5, v = (y - 1 - 0.15 * (z + 11)) / 30, r = Math.hypot(u, v * (v < 0 ? 1.08 : 1));
  if (r < 1.25) x += side * ((1 - S(0.8, 1.24, r)) * (4 + 9 * S(12, -26, z)) - 6.5 * G(z, y, -7, 0, 6, 9) - 3 * G(z, y, -14, 13, 5, 10));
  // Käken smalnar av framåt, och dess nederkant stiger bakåt mot käkvinkeln.
  x *= 1 - 0.3 * S(15, 88, z) * S(-42, -84, y) * (1 - S(-96, -116, y));
  const up = 24 * S(88, 0, z) * S(4, 40, ax) * S(-8, -96, y) * (1 - S(-100, -180, y));
  x += DEMO_SHIFT * slide(y, z);
  return { p: [x, y + up, z], q: [x - DEMO_SHIFT * slide(y, z), y, z], ear: 1 - S(1, 1.24, r), dent: G(z, y, -7, 0, 5, 7) * (r < 1 ? 1 : 0) };
}

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
function paint([x, y, z], ear, dent) {
  const ax = Math.abs(x);
  let c = mix([217, 162, 131], [206, 138, 116], 0.7 * G(ax, y, 42, -22, 22, 16) * S(20, 50, z) + 0.6 * G(ax, y, 0, -21, 13, 9) * S(60, 100, z));
  if (z > 60) {
    const top = -42.6 - 0.011 * (ax - 5) ** 2, low = -60 + 0.014 * ax * ax, slit = -50.6 - 0.002 * ax * ax;
    if (ax < 27) { c = mix(c, [190, 112, 100], S(25, 20, ax) * S(top + 1.4, top - 1, y) * S(low - 1.6, low + 1.2, y)); c = mix(c, [96, 38, 42], 0.85 * S(26, 20, ax) * Math.exp(-(((y - slit) / 0.9) ** 2))); }
    // Ögon: vita, iris, pupill och lockens kant
    const u = (ax - 31) / 14.5, lid = 1 - u * u, up = 14.5 + 5.2 * lid, lo = 13.5 - 4.4 * lid;
    if (lid > -0.1) { const r = Math.hypot(ax - 31, y - 14.3), eye = mix(mix([26, 16, 18], [92, 66, 48], S(1.6, 3, r)), [240, 232, 226], S(4.6, 6, r)); c = mix(c, eye, S(-0.6, 0.6, Math.min(up - y, y - lo)) * S(-0.1, 0.1, lid)); }
    if (Math.abs(u) < 1.08) c = mix(c, [82, 42, 40], 0.85 * Math.exp(-(((y - 14.5 - 5.2 * Math.max(0, lid)) / 1.1) ** 2)));
    c = mix(c, [74, 34, 40], 0.9 * S(13, 17, ax) * S(51, 40, ax) * Math.exp(-(((y - 31.5 + 0.006 * (ax - 36) ** 2) / 2.6) ** 2)));
    c = mix(c, [110, 60, 52], 0.9 * G(ax, y, 6.5, -26.5, 3.4, 1.8));
  }
  // Kort hår
  const line = 74 - 0.006 * Math.min(ax, 70) ** 2 - 34 * S(48, 14, z) - 78 * S(-14, -58, z);
  return mix(mix(c, [74, 34, 40], S(line - 4, line + 5, y) * (1 - ear)), [150, 84, 72], 0.6 * dent);
}

export function demoHead(rows = 260, cols = 300) {
  // Raderna läggs tätt där profilen är brant, till exempel under näsan och hakan.
  const steps = [], lo = -178, hi = 127; let len = 0;
  for (let y = hi; y >= lo; y -= 0.25) { len += Math.hypot(0.25, 0.8 * (zMid(y) - zMid(y - 0.25))); steps.push([len, y]); }
  const pos = new Float32Array(rows * cols * 3), col = new Uint8Array(rows * cols * 3), idx = new Uint32Array((rows - 1) * cols * 6);
  let at = 0;
  for (let i = 0; i < rows; i++) {
    const want = (len * i) / (rows - 1); while (at < steps.length - 1 && steps[at][0] < want) at++;
    for (let j = 0; j < cols; j++) {
      const u = (2 * j) / cols - 1, s = surface(steps[at][1], Math.PI * u * (0.55 + 0.45 * u * u)), k = (i * cols + j) * 3;
      pos.set(s.p, k); col.set(paint(s.q, s.ear, s.dent).map(Math.round), k);
    }
  }
  for (let i = 0, t = 0; i < rows - 1; i++) for (let j = 0; j < cols; j++) { const a = i * cols + j, b = i * cols + ((j + 1) % cols); idx.set([a, a + cols, b, b, a + cols, b + cols], t); t += 6; }
  const truth = {};
  for (const id of ['n', 'pn', 'sn', 'ls', 'li', 'sm', 'pog']) { const [z, y] = DEMO_TRUTH[id]; truth[id] = [DEMO_SHIFT * slide(-y, z), -y, z]; }
  return { name: 'exempelhuvud', pos, idx, uv: null, col, groups: [{ start: 0, count: idx.length, image: null, color: null }], truth };
}
