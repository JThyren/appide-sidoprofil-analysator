// Ansiktet framifrån. En framflyttning syns nästan inte som rörelse i en bild framifrån, bara som
// ljus och skugga. Därför läggs en ungefärlig relief över fotot, inpassad efter punkterna.
// Ljuset räknas ut på reliefen före och efter ändringen, och fotots pixlar multipliceras med
// kvoten. Hudens färg och struktur följer då med oförändrad. Breddändringar flyttar även pixlarna.
//
// Koordinater: mm med origo mitt mellan pupillerna. x åt höger i bilden, y nedåt, z mot kameran.
// R är personens egen högra sida, alltså till vänster i bilden.
import { RATIO, share, moves } from './morph.js';
import { curve, zMid, front, broad } from './head-demo.js';

export const PUPILS = 63; // mm mellan pupillerna, schablon för vuxna
const CAMERA = 1500; // mm, antaget avstånd. Ger den lilla förstoringen när något kommer närmare.

// [min, max, steg, enhet]. De parvisa finns för varje sida, med R eller L sist i namnet.
export const PAIRS = ['angleW', 'angleD', 'body', 'cheek', 'zygoma', 'infra'];
export const LIMITS = {
  jaw: [-10, 12, 0.5], shift: [-8, 8, 0.5], maxilla: [-4, 10, 0.5], chin: [-6, 10, 0.5], chinV: [-6, 8, 0.5], chinW: [-8, 12, 0.5], fold: [-4, 4, 0.5],
  angleW: [-6, 10, 0.5], angleD: [0, 10, 0.5], body: [-5, 8, 0.5], cheek: [-4, 8, 0.5], zygoma: [-6, 8, 0.5], infra: [0, 6, 0.5],
};
export const KEYS = Object.keys(LIMITS).flatMap((k) => (PAIRS.includes(k) ? [`${k}R`, `${k}L`] : [k]));
export const still = () => Object.fromEntries(KEYS.map((k) => [k, 0]));
export const limitOf = (k) => LIMITS[k] || LIMITS[k.slice(0, -1)];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const S = (a, b, x) => { const t = clamp((x - a) / Math.max(b - a, 1e-6), 0, 1); return t * t * (3 - 2 * t); };
const G = (x, y, cx, cy, rx, ry) => Math.exp(-(((x - cx) / rx) ** 2) - ((y - cy) / ry) ** 2);
const SIGN = [['R', -1], ['L', 1]];

// De fyra första punkterna sätts för hand. Resten föreslås därifrån med genomsnittliga proportioner.
export const FIRST = ['eR', 'eL', 'st', 'me'];
export const REST = ['ckR', 'ckL', 'zyR', 'zyL', 'goR', 'goL', 'jbR', 'jbL', 'moR', 'moL', 'sn', 'sm'];
export function suggestFront({ eR, eL, st, me }) {
  const dx = eL.x - eR.x, dy = eL.y - eR.y, o = { x: (eR.x + eL.x) / 2, y: (eR.y + eL.y) / 2 };
  // u: en pupillbredd åt sidan. Höjderna mäts från pupillinjen till munnen och hakan.
  const local = (p) => { const n = dx * dx + dy * dy; return { u: ((p.x - o.x) * dx + (p.y - o.y) * dy) / n, v: ((p.y - o.y) * dx - (p.x - o.x) * dy) / n }; };
  const M = local(st), C = local(me), put = (u, v) => ({ x: o.x + dx * u - dy * v, y: o.y + dy * u + dx * v });
  const mid = (v) => (v < M.v ? (M.u * v) / M.v : lerp(M.u, C.u, (v - M.v) / (C.v - M.v || 1))), low = (t) => lerp(M.v, C.v, t);
  const out = { sn: put(mid(0.7 * M.v), 0.7 * M.v), sm: put(mid(low(0.36)), low(0.36)) };
  for (const [s, k] of SIGN) for (const [id, w, v] of [['ck', 0.7, 0.47 * M.v], ['zy', 1.09, 0.38 * M.v], ['mo', 0.4, M.v], ['go', 0.88, low(0.08)], ['jb', 0.56, low(0.68)]]) out[id + s] = put(mid(v) + k * w, v);
  return out;
}

// Sitter de fyra första som i ett ansikte framifrån?
export function usable({ eR, eL, st, me }) {
  const dx = eL.x - eR.x, dy = eL.y - eR.y, n = Math.hypot(dx, dy), down = (p) => ((p.y - eR.y) * dx - (p.x - eR.x) * dy) / (n * n || 1);
  return n > 25 && down(st) > 0.45 && down(me) > down(st) + 0.25 && down(me) < 3;
}

// Jämn kurva genom [y, värde] ordnade uppifrån och ned. curve() vill ha y uppåt.
const through = (keys) => { const f = curve(keys.map(([y, v]) => [-y, v])); return (y) => f(-y); };
// Håller en stigande lista isär, så att en slarvigt satt punkt aldrig vänder kurvan.
const rising = (keys, gap) => keys.map((k, i, all) => { if (i && k[0] < all[i - 1][0] + gap) k[0] = all[i - 1][0] + gap; return k; });

// p: punkterna i mm.
export function makeFace(p) {
  const k = clamp(p.me.y / 109, 0.7, 1.4), axis = through(rising([[-60, 0], [0, 0], [p.sn.y, p.sn.x], [p.st.y, p.st.x], [p.sm.y, p.sm.x], [p.me.y, p.me.x], [p.me.y + 60 * k, p.me.x * 0.3]], 1));
  const pogY = lerp(p.sm.y, p.me.y, 0.52), li = lerp(p.st.y, p.sm.y, 0.5);
  // Höjden i exempelhuvudets koordinater, där profilkurvorna finns.
  const level = through(rising([[-95 * k, 109], [0, 14.3], [p.sn.y, -31], [p.st.y, -50.6], [p.sm.y, -66.5], [pogY, -82], [p.me.y, -95]], 1));
  // Konturen: halva bredden på varje höjd, för sidan s = ±1.
  const side = Object.fromEntries(SIGN.map(([n, s]) => {
    const w = (id) => Math.max(8 * k, s * (p[id + n].x - axis(p[id + n].y))), zy = w('zy'), go = Math.min(w('go'), 1.15 * zy), jb = Math.min(w('jb'), 0.97 * go);
    const yz = p[`zy${n}`].y, yg = Math.max(yz + 12 * k, p[`go${n}`].y), yj = clamp(p[`jb${n}`].y, yg + 5 * k, Math.max(yg + 6 * k, p.me.y - 6 * k)), H = Math.max(p.me.y - yj, 2);
    const upper = through([[Math.min(-90 * k, yz - 60), 0.62 * zy], [Math.min(-60 * k, yz - 40), 0.88 * zy], [Math.min(-25 * k, yz - 20), 0.97 * zy], [yz, zy], [yg, go], [yj, jb]]), slope = (jb - go) / (yj - yg);
    const half = (y) => { if (y <= yj) return upper(y); const v = (y - yj) / H; return v >= 1 ? 0 : Math.sqrt(1 - v * v) * Math.max(4, jb + slope * H * v * (1 - v)); };
    return [n, { s, n, zy, go, jb, yz, yg, yj, half, neck: 0.9 * go }];
  }));
  const at = (x, y) => { const X = x - axis(y), q = X < 0 ? side.R : side.L; return [Math.abs(X), q]; };

  // Reliefen: [djup, område], där området är 1 ansikte, 2 hals och 0 utanför.
  function depth(x, y) {
    const [ax, q] = at(x, y), w = q.half(y), Y = level(Math.min(y, p.me.y));
    if (ax < w && y < p.me.y) {
      const t = ax / w, u = ax / k, f = front(Y), rim = lerp(8, 76, S(q.yg, p.me.y, y) ** 0.8), c = Math.min(rim, f - 6);
      let z = c + (f - c) * (1 - t ** 2.15) ** (1 / 2.15);
      z += (zMid(Y) - f) * Math.exp(-((u / broad(Y)) ** 2.5)) + 7.5 * G(u, Y, 13, -21, 5.5, 6.5) - 2.5 * G(u, Y, 17.5, -15, 4, 7);
      z += -10 * G(u, Y, 30, 15, 15, 10) + 7.5 * G(u, Y, 31, 14, 13, 8) + 2.5 * G(u, Y, 33, 32, 18, 7) - 1.6 * G(u, Y, 30, -36, 9, 13) + 2 * G(u, Y, 44, -34, 16, 16);
      const ck = p[`ck${q.n}`]; z += 4 * G(x, y, ck.x, ck.y, 17 * k, 13 * k);
      return [z * k, 1];
    }
    if (y > q.yg && ax < q.neck) return [(41 - 40 * (ax / q.neck) ** 2.2) * k, 2];
    return [0, 0];
  }

  // Fälten. Var och en flyttar q = {x, y, z} och körs efter varandra som i morph.js, så att bilden aldrig viker sig.
  // Djupet z räknas bara på ansiktet: halsen bakom hakan står still.
  const flat = (x, y) => 1 - S(1.15 * p.me.y, p.me.y + 55 * k, y); // avtar ned över halsen
  const mouth = Math.max(16 * k, Math.abs(p.moL.x - p.moR.x) / 2);
  const jawW = (q) => {
    const [ax, s] = at(q.x, q.y), wide = 1 - S(0.42 * s.go, 1.02 * s.go, ax), cheek = S(0.8 * mouth, 1.5 * mouth, ax);
    const lip = S(p.st.y - 1.5 * k, li, q.y) * lerp(RATIO.lowerLip, 1, S(li, p.sm.y, q.y));
    return wide * lerp(lip, S(p.sn.y, p.sm.y, q.y), cheek) * flat(q.x, q.y);
  };
  const chinW = (q) => { const [ax] = at(q.x, q.y); return (1 - S(9 * k, 31 * k, ax)) * S(lerp(p.st.y, p.sm.y, 0.75), pogY, q.y) * flat(q.x, q.y); };
  const bump = (q, c, rx, up, down = up) => { const t = ((q.x - c.x) / (rx * k)) ** 2 + ((q.y - c.y) / ((q.y < c.y ? up : down) * k)) ** 2; return t >= 1 ? 0 : (1 - t) ** 2; };
  const FIELDS = [
    { on: ['fold'], run(q, a) { const [ax] = at(q.x, q.y); q.z -= a.fold * G(0, q.y, 0, p.sm.y, 1, 6 * k) * (1 - S(8 * k, 27 * k, ax)); } },
    { on: ['chin', 'chinV'], run(q, a) { const w = chinW(q); q.z += a.chin * share('chin', a.chin) * w; q.y += a.chinV * RATIO.chinV * w; } },
    // Bredden delas lika på båda sidor om hakan.
    { on: ['chinW'], run(q, a) {
      const X = q.x - axis(q.y), ax = Math.abs(X), v = S(p.sm.y - 5 * k, pogY + 4 * k, q.y) * flat(q.x, q.y);
      q.x += Math.sign(X) * (a.chinW / 2) * v * S(2 * k, 20 * k, ax) * (1 - S(24 * k, 58 * k, ax)); q.z += 0.12 * a.chinW * v * G(ax, 0, 19 * k, 0, 9 * k, 1);
    } },
    ...SIGN.flatMap(([n, s]) => {
      const go = p[`go${n}`], jb = p[`jb${n}`], ck = p[`ck${n}`], zy = p[`zy${n}`], e = p[`e${n}`], under = { x: e.x + s * 3 * k, y: e.y + 21 * k };
      const mine = (q) => S(3 * k, 22 * k, s * (q.x - axis(q.y)));
      const below = (q) => S(e.y + 7 * k, e.y + 17 * k, q.y); // ögat rörs aldrig
      return [
        { on: [`angleW${n}`, `angleD${n}`], run(q, a) { const w = bump(q, go, 48, 46, 50) * mine(q); q.x += s * a[`angleW${n}`] * RATIO.angle * w; q.y += a[`angleD${n}`] * RATIO.angle * w; q.z += 0.3 * RATIO.angle * a[`angleW${n}`] * w; } },
        { on: [`body${n}`], run(q, a) { const w = bump(q, jb, 40, 34, 40) * mine(q), v = a[`body${n}`] * RATIO.angle * w; q.x += s * 0.85 * v; q.y += 0.35 * v; q.z += 0.35 * v; } },
        { on: [`cheek${n}`], run(q, a) { const v = a[`cheek${n}`] * RATIO.cheek * bump(q, ck, 27, 22, 25) * below(q) * mine(q); q.z += v; q.x += s * 0.2 * v; } },
        { on: [`zygoma${n}`], run(q, a) { const v = a[`zygoma${n}`] * RATIO.cheek * bump(q, zy, 38, 38, 42) * mine(q) * S(10 * k, 30 * k, s * (q.x - e.x)); q.x += s * v; q.z += 0.35 * v; } },
        { on: [`infra${n}`], run(q, a) { q.z += a[`infra${n}`] * RATIO.cheek * bump(q, under, 23, 16, 21) * below(q); } },
      ];
    }),
    { on: ['jaw', 'shift'], run(q, a) { const w = jawW(q); q.z += a.jaw * w; q.x += a.shift * w; } },
    { on: ['maxilla'], run(q, a) {
      const [ax] = at(q.x, q.y), out = Math.exp(-((ax / (9 * k)) ** 2)) * (1 - S(p.sn.y - 6 * k, p.sn.y + 2 * k, q.y)), lip = S(p.sn.y, lerp(p.sn.y, p.st.y, 0.7), q.y);
      q.z += a.maxilla * S(0.4 * p.sn.y, 0.9 * p.sn.y, q.y) * (1 - S(p.st.y - 1.5 * k, li, q.y)) * (1 - S(20 * k, 46 * k, ax)) * lerp(lerp(RATIO.base, RATIO.lip, lip), RATIO.tip, out);
    } },
  ];

  function mover(amt) {
    const run = FIELDS.filter((f) => f.on.some((key) => amt[key]));
    return { any: run.length > 0, go(x, y) {
      const q = { x, y, z: 0 }; for (const f of run) f.run(q, amt);
      const m = 1 + q.z / CAMERA; q.x *= m; q.y *= m; return q;
    } };
  }

  // ---------- Ljuset ----------

  const D = 1.6 * k, x0 = -98 * k, y0 = -92 * k, nx = 124, ny = Math.ceil((p.me.y + 62 * k - y0) / D) + 1, N = nx * ny;
  const z0 = new Float32Array(N), area = new Uint8Array(N), mask = new Float32Array(N);
  for (let j = 0, i = 0; j < ny; j++) for (let c = 0; c < nx; c++, i++) {
    const x = x0 + c * D, y = y0 + j * D, [z, r] = depth(x, y); z0[i] = z; area[i] = r;
    // Tonas ut i håret ovanför pannan, vid konturen och ned över halsen.
    if (r) { const [ax, q] = at(x, y), w = q.half(y); mask[i] = r === 1 ? S(-62 * k, -34 * k, y) * (1 - S(0.86, 0.99, ax / w) * (y > q.yg ? S(0.8, 0.98, ax / q.neck) : 1)) : (1 - S(p.me.y + 22 * k, p.me.y + 58 * k, y)) * (1 - S(0.72, 1, ax / q.neck)); }
  }
  const smooth = (v, times = 1) => {
    let a = v; for (let n = 0; n < times; n++) { const b = a.slice(); for (let j = 1; j < ny - 1; j++) for (let c = 1, i = j * nx + 1; c < nx - 1; c++, i++) b[i] = 0.25 * a[i] + 0.125 * (a[i - 1] + a[i + 1] + a[i - nx] + a[i + nx]) + 0.0625 * (a[i - nx - 1] + a[i - nx + 1] + a[i + nx - 1] + a[i + nx + 1]); a = b; } return a;
  };
  let edge = smooth(mask, 2);
  // Bara hud ska ljussättas. Punkterna sitter sällan exakt på konturen, så vid kanten och i pannan
  // jämförs färgtonen med kindernas, och bakgrund och hår lämnas orörda. rgb(x, y): färgen eller null.
  function readSkin(rgb) {
    const tone = (c) => { const s = c[0] + c[1] + c[2] + 12; return [c[0] / s, c[1] / s, s]; }, list = [], mid = (i) => { const v = list.map((c) => c[i]).sort((a, b) => a - b); return v[v.length >> 1]; };
    for (const [, s] of SIGN) for (let u = 20; u <= 42; u += 2) for (let v = 0.45; v < 0.72; v += 0.04) { const c = rgb(axis(v * p.me.y * 0.75) + s * u * k, v * p.me.y * 0.75); if (c) list.push(tone(c)); }
    if (list.length < 40) return;
    const [r, g, light] = [mid(0), mid(1), mid(2)], near = Math.max(0.02, 2.2 * mid0(list.map((c) => Math.hypot(c[0] - r, c[1] - g)))), m = mask.slice();
    for (let j = 0, i = 0; j < ny; j++) for (let c = 0; c < nx; c++, i++) {
      const x = x0 + c * D, y = y0 + j * D, [ax, q] = at(x, y), rim = Math.max(area[i] === 2 ? 0.75 : S(0.6, 0.8, ax / Math.max(q.half(y), 1)), 1 - S(-34 * k, -26 * k, y)); if (!m[i] || !rim) continue;
      const v = rgb(x, y), t = v && tone(v), off = t ? S(near, 2.4 * near, Math.hypot(t[0] - r, t[1] - g)) : 1, dark = y < -26 * k && t ? 1 - S(0.3, 0.55, t[2] / light) : 0;
      m[i] *= 1 - rim * Math.max(off, dark);
    }
    edge = smooth(m, 1); ownLit = null; memo.key = '';
  }
  const mid0 = (v) => v.sort((a, b) => a - b)[v.length >> 1];

  // Ytans riktning, och hur mycket den ligger i en grop. move: ändringen, eller null.
  function surface(move) {
    const X = new Float32Array(N), Y = new Float32Array(N), Z = new Float32Array(N), n = new Float32Array(3 * N), pit = new Float32Array(N);
    for (let j = 0, i = 0; j < ny; j++) for (let c = 0; c < nx; c++, i++) {
      const x = x0 + c * D, y = y0 + j * D; if (!move || !area[i]) { X[i] = x; Y[i] = y; Z[i] = z0[i]; continue; }
      const q = move.go(x, y); X[i] = q.x; Y[i] = q.y; Z[i] = z0[i] + (area[i] === 1 ? q.z : 0);
    }
    const R = 4; // ungefär 6 mm
    for (let j = 0, i = 0; j < ny; j++) for (let c = 0; c < nx; c++, i++) {
      if (!area[i]) { n[3 * i + 2] = 1; continue; }
      const near = (d, ok) => (ok && area[i + d] === area[i] ? i + d : i), l = near(-1, c > 0), r = near(1, c < nx - 1), u = near(-nx, j > 0), d = near(nx, j < ny - 1);
      const ax = X[r] - X[l], ay = Y[r] - Y[l], az = Z[r] - Z[l], bx = X[d] - X[u], by = Y[d] - Y[u], bz = Z[d] - Z[u];
      let a = ay * bz - az * by, b = az * bx - ax * bz, e = ax * by - ay * bx; if (!(e > 1e-6)) { a = b = 0; e = 1; }
      const steep = Math.hypot(a, b) / e, m = steep > 2.2 ? 2.2 / steep : 1; a *= m; b *= m; const L = Math.hypot(a, b, e); // brantare än så syns ändå inte framifrån
      n[3 * i] = a / L; n[3 * i + 1] = b / L; n[3 * i + 2] = e / L;
      let sum = 0, cnt = 0; for (const o of [-R, R, -R * nx, R * nx, -3 * nx - 3, -3 * nx + 3, 3 * nx - 3, 3 * nx + 3]) if (area[i + o]) { sum += clamp(Z[i + o] - Z[i], -7, 9); cnt++; }
      pit[i] = cnt ? sum / cnt : 0;
    }
    return { Z, n, pit };
  }
  // light: { dir: [x, y] på ljusplattan, y uppåt, hard: 0 mjukt till 1 hårt }
  const beam = ([x, y]) => { const r = Math.min(0.97, Math.hypot(x, y)), t = Math.hypot(x, y) || 1; return [(x / t) * r, (-y / t) * r, Math.sqrt(1 - r * r)]; };
  function lit({ Z, n, pit }, light) {
    const [lx, ly, lz] = beam(light.dir), flatL = Math.hypot(lx, ly), out = new Float32Array(N), see = new Float32Array(N).fill(1), up = lz / Math.max(flatL, 0.02);
    if (flatL > 0.12) for (let j = 0, i = 0; j < ny; j++) for (let c = 0; c < nx; c++, i++) {
      if (!edge[i]) continue;
      let v = 1; // skuggan från det som sticker ut mellan stället och ljuset
      for (let d = 3; d < 90 && v > 0.02; d *= 1.32) {
        const cx = Math.round(c + (lx / flatL) * d * (k / D)), cy = Math.round(j + (ly / flatL) * d * (k / D)); if (cx < 0 || cy < 0 || cx >= nx || cy >= ny) break;
        const o = cy * nx + cx; if (!area[o]) continue;
        v = Math.min(v, 1 - S(-0.5 - 0.1 * d, 1.5 + 0.14 * d, (Z[o] - Z[i]) / k - d * up));
      }
      see[i] = v;
    }
    // På halsen är reliefen som osäkrast. En skarp skuggkant på fel ställe skulle se ut som en fläck.
    const V = smooth(see, 2), wide = smooth(see, 14), h = light.hard; for (let i = 0; i < N; i++) if (area[i] === 2) V[i] = wide[i];
    for (let i = 0; i < N; i++) {
      if (!edge[i]) { out[i] = 1; continue; }
      const dot = n[3 * i] * lx + n[3 * i + 1] * ly + n[3 * i + 2] * lz, room = clamp(1 - 0.045 * pit[i], 0.55, 1.15) * (0.86 - 0.14 * n[3 * i + 1]);
      out[i] = (1 - h) * room + h * (Math.max(0, dot + 0.22) / 1.22) * V[i];
    }
    return out;
  }

  const before = surface(null);
  let own = { dir: [0, 0.35], hard: 0.55 }, ownLit = null;
  const same = (a, b) => a.dir[0] === b.dir[0] && a.dir[1] === b.dir[1] && a.hard === b.hard;
  const mean = (v) => { let s = 0, m = 0; for (let i = 0; i < N; i++) if (area[i] === 1) { s += v[i] * edge[i]; m += edge[i]; } return s / m; };
  // Högdagrar på hud ökar mindre än skuggor mörknar, och inget får slå i taket.
  const soft = (v) => (v > 0 ? 0.3 * Math.tanh(v / 0.42) : 1.2 * Math.tanh(v / 1.2));
  const memo = { key: '', now: null };

  // Hur mycket ljusare eller mörkare varje ställe blir. light: null betyder fotots eget ljus.
  function gainMap(move, light) {
    const L = light || own; ownLit ||= lit(before, own);
    const plain = same(L, own), key = JSON.stringify([L, own]); if (!plain && memo.key !== key) { memo.key = key; memo.now = mean(lit(before, L)); }
    const bright = plain ? 1 : mean(ownLit) / memo.now, now = lit(move.any ? surface(move) : before, L), out = new Float32Array(N);
    for (let i = 0; i < N; i++) out[i] = edge[i] ? edge[i] * soft(Math.log(Math.max(0.03, now[i] * bright) / Math.max(0.03, ownLit[i])) / 2.2) : 0;
    const s = smooth(out, 2); for (let i = 0; i < N; i++) s[i] = Math.exp(s[i]);
    return s;
  }
  const sample = (v, x, y) => {
    const gx = (x - x0) / D, gy = (y - y0) / D; if (gx < 0 || gy < 0 || gx >= nx - 1 || gy >= ny - 1) return 1;
    const a = gx | 0, b = gy | 0, fx = gx - a, fy = gy - b, i = b * nx + a; return lerp(lerp(v[i], v[i + 1], fx), lerp(v[i + nx], v[i + nx + 1], fx), fy);
  };

  // Varifrån ljuset kommer i fotot: den riktning som bäst förklarar hur ljus huden är på olika ställen.
  // lum(x, y): linjär ljushet i mm-koordinater, eller null utanför bilden.
  function readLight(lum) {
    let rows = [];
    for (let j = 0, i = 0; j < ny; j++) for (let c = 0; c < nx; c++, i++) {
      const x = x0 + c * D, y = y0 + j * D, [ax, q] = at(x, y);
      if (area[i] !== 1 || y > p.me.y - 6 * k || y < -48 * k || ax > 0.9 * q.half(y)) continue;
      if ((y < -48 * k + 14 * k && ax > 26 * k) || (y > -34 * k && y < 14 * k && ax > 9 * k)) continue; // hår, ögonbryn och ögon
      if (y > p.sn.y - 10 * k && y < p.sm.y && ax < mouth + 5 * k) continue; // näsborrar och mun
      const v = lum(x, y); if (v !== null) rows.push([1, before.n[3 * i], before.n[3 * i + 1], before.n[3 * i + 2], v]);
    }
    if (rows.length < 200) return null;
    let w = null; const avg = rows.reduce((s, r) => s + r[4], 0) / rows.length;
    for (let round = 0; round < 3; round++) {
      w = solve(rows, 0.004 * rows.length); if (!w) return null;
      const off = (r) => r[4] - (w[0] * r[0] + w[1] * r[1] + w[2] * r[2] + w[3] * r[3]), sd = Math.sqrt(rows.reduce((s, r) => s + off(r) ** 2, 0) / rows.length);
      rows = rows.filter((r) => Math.abs(off(r)) < 1.8 * sd + 1e-6);
    }
    // Framifrån går det knappt att skilja ljus rakt fram från rummets eget ljus, så den delen antas.
    const sx = w[1] / avg, sy = -w[2] / avg, r = Math.hypot(sx, sy), t = clamp(r * 1.15, 0, 0.85) / (r || 1);
    return { dir: [sx * t, sy * t], hard: clamp(0.42 + 0.35 * r, 0.42, 0.75) };
  }

  const points = { ...p, pog: { x: axis(pogY), y: pogY }, inR: { x: p.eR.x - 3 * k, y: p.eR.y + 21 * k }, inL: { x: p.eL.x + 3 * k, y: p.eL.y + 21 * k } };
  for (const [n, s] of SIGN) { const y = lerp(p.sm.y, p.me.y, 0.62); points.jw = points.pog; points[`cc${n}`] = { x: axis(y) + s * Math.min(19 * k, 0.9 * side[n].half(y)), y }; }
  // Vilka reglage en punkt lyder när man drar i den: { reglage: [åt höger i bilden, nedåt] }. Framåt är uppåt i bilden.
  const pull = { pog: { chin: [0, -1] }, me: { chinV: [0, 1] }, ccR: { chinW: [-2, 0] }, ccL: { chinW: [2, 0] }, sm: { fold: [0, 1] }, jw: { jaw: [0, -1], shift: [1, 0] } };
  for (const [n, s] of SIGN) Object.assign(pull, { [`go${n}`]: { [`angleW${n}`]: [s, 0], [`angleD${n}`]: [0, 1] }, [`jb${n}`]: { [`body${n}`]: [s, 0] }, [`zy${n}`]: { [`zygoma${n}`]: [s, 0] }, [`ck${n}`]: { [`cheek${n}`]: [0, -1] }, [`in${n}`]: { [`infra${n}`]: [0, -1] } });

  return {
    k, p, points, pull, axis, depth, side, gainMap, sample, readLight, readSkin,
    get own() { return own; }, set own(v) { own = v; ownLit = null; }, mover, top: y0, bottom: y0 + (ny - 1) * D,
    move: (amt, q) => { const m = mover(amt).go(q.x, q.y); return { x: m.x, y: m.y }; },
  };
}
// Minsta kvadrat med fyra okända. rows: [a, b, c, d, värde].
function solve(rows, damp) {
  const A = Array.from({ length: 4 }, () => new Array(5).fill(0)); for (const r of rows) for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) A[i][j] += r[i] * r[j];
  for (let i = 1; i < 4; i++) A[i][i] += damp;
  for (let i = 0; i < 4; i++) {
    let b = i; for (let r = i + 1; r < 4; r++) if (Math.abs(A[r][i]) > Math.abs(A[b][i])) b = r; [A[i], A[b]] = [A[b], A[i]]; if (Math.abs(A[i][i]) < 1e-9) return null;
    for (let r = 0; r < 4; r++) if (r !== i) { const m = A[r][i] / A[i][i]; for (let j = i; j < 5; j++) A[r][j] -= m * A[i][j]; }
  }
  return A.map((r, i) => r[4] / r[i]);
}

// Kopplar ansiktet till bilden: samma gränssnitt som makeField i morph.js, så att makeMorpher kan rita.
// o: origo i px, s: px per mm.
export function frontField(face, o, s) {
  return { resolve({ amt, light }) {
    const move = face.mover(amt), relit = !!light && (light.dir[0] !== face.own.dir[0] || light.dir[1] !== face.own.dir[1] || light.hard !== face.own.hard), any = move.any || relit;
    const g = any ? face.gainMap(move, light) : null;
    return { any, warm: true, top: o.y + face.top * s, bottom: o.y + face.bottom * s,
      map(x, y) { const q = move.go((x - o.x) / s, (y - o.y) / s); return { x: o.x + q.x * s, y: o.y + q.y * s }; },
      gain: g && ((x, y) => face.sample(g, (x - o.x) / s, (y - o.y) / s)) };
  } };
}

export function measureFront(p) {
  const w = (id) => p[`${id}L`].x - p[`${id}R`].x; return { zy: w('zy'), go: w('go'), ratio: (100 * w('go')) / w('zy'), low: p.me.y - p.sn.y, dev: p.me.x };
}

// Ändringarna från sidobilderna, omräknade till reglagen framifrån. sides: { right?, left? } med reglagen i amt.
// Haka och käkar är gemensamma för båda sidorna, så där räknas bara de sidor som är ändrade. Annars skulle
// en ändring som bara är testad på ena sidan bli hälften så stor.
// Nära nog för en jämförelse: käkarnas vridning blir hakans och näsbasens rörelse framåt eller bakåt.
export function fromSide(sides) {
  const R = sides.right || sides.left, L = sides.left || sides.right, out = still(), fit = (key, v) => { const [lo, hi, by] = limitOf(key); return clamp(Math.round(v / by) * by, lo, hi) || 0; };
  if (!R) return out;
  const used = [R, L].filter((a) => moves(a).length), mean = (f) => used.reduce((v, a) => v + f(a), 0) / (used.length || 1);
  for (const key of ['jaw', 'chinV', 'fold']) out[key] = fit(key, mean((a) => a[key]));
  // Vridningarna sker kring framtänderna: haktippen ligger ungefär 31 mm under dem och näsbasen 20 mm ovanför.
  const turn = (deg, mm) => mm * Math.sin((deg * Math.PI) / 180); out.maxilla = fit('maxilla', mean((a) => a.maxilla - turn(a.rotU, 20)));
  const chin = (a) => a.chin * share('chin', a.chin) + turn(a.rot, 31), c = mean(chin); out.chin = fit('chin', c / share('chin', c));
  for (const [n, a] of [['R', R], ['L', L]]) { out[`infra${n}`] = fit('infra', a.cheek); out[`angleD${n}`] = fit('angleD', a.angleV); }
  return out;
}
