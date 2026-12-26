// Geometrin för en 3D-skanning av huvudet. Ren beräkning utan DOM.
//
// Koordinater när huvudet är inpassat, i mm:
//   x  åt personens vänster, 0 i mittplanet
//   y  uppåt, 0 i linjen öra–ögonhåla
//   z  framåt, 0 vid öronen
// Punkter är [x, y, z]. R och L är personens egen höger och vänster.
import { landmarksFromContour } from './detect.js';
import { aheadOfLine, ASSUMED_FACE_MM } from './geometry.js';

const S = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const mid = (a, b) => a.map((v, i) => (v + b[i]) / 2);

// Stel transform: { r: tre rader, t }. ut = r · p + t
export const IDENTITY = { r: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0] };
export const move = (T, p) => T.r.map((row, i) => dot(row, p) + T.t[i]);
export const back = (T, q) => { const d = sub(q, T.t); return [0, 1, 2].map((i) => T.r[0][i] * d[0] + T.r[1][i] * d[1] + T.r[2][i] * d[2]); };
export const chain = (A, B) => ({ r: B.r.map((row) => [0, 1, 2].map((c) => row[0] * A.r[0][c] + row[1] * A.r[1][c] + row[2] * A.r[2][c])), t: move(B, A.t) });
export function moveAll(T, pos, out = new Float32Array(pos.length)) {
  const [a, b, c] = T.r, t = T.t;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    out[i] = a[0] * x + a[1] * y + a[2] * z + t[0]; out[i + 1] = b[0] * x + b[1] * y + b[2] * z + t[1]; out[i + 2] = c[0] * x + c[1] * y + c[2] * z + t[2];
  }
  return out;
}

export function bounds(pos) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i++) { const k = i % 3; if (pos[i] < lo[k]) lo[k] = pos[i]; if (pos[i] > hi[k]) hi[k] = pos[i]; }
  return { lo, hi, size: Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) };
}

// Filer anger sällan enhet. Ett huvud är 15–60 cm, så storleken avslöjar den.
export const unitScale = (size) => (size < 3 ? 1000 : size < 90 ? 10 : size < 3000 ? 1 : 0.001);

// ---------- Djupkarta ----------

// Rutnät med det yttersta värdet sett längs en axel. axes: [u, v, w] som index, sign: tecknet på w.
export function depthMap(pos, idx, [u, v, w], sign, box, cell) {
  const W = Math.round((box.u1 - box.u0) / cell) + 1, H = Math.round((box.v1 - box.v0) / cell) + 1, d = new Float32Array(W * H).fill(-Infinity), k = 1 / cell;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ax = (pos[a + u] - box.u0) * k, ay = (pos[a + v] - box.v0) * k, bx = (pos[b + u] - box.u0) * k, by = (pos[b + v] - box.v0) * k, cx = (pos[c + u] - box.u0) * k, cy = (pos[c + v] - box.v0) * k;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))), y1 = Math.min(H - 1, Math.floor(Math.max(ay, by, cy)));
    if (x0 > x1 || y0 > y1) continue;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(area) < 1e-9) continue;
    const za = pos[a + w] * sign, zb = pos[b + w] * sign, zc = pos[c + w] * sign;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const p = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area, q = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area, r = 1 - p - q;
      if (p < -1e-6 || q < -1e-6 || r < -1e-6) continue;
      const z = p * za + q * zb + r * zc, i = y * W + x; if (z > d[i]) d[i] = z;
    }
  }
  // Bilinjärt värde, -Infinity utanför ytan.
  const at = (x, y) => {
    const fx = (x - box.u0) * k, fy = (y - box.v0) * k, i = Math.floor(fx), j = Math.floor(fy);
    if (i < 0 || j < 0 || i >= W - 1 || j >= H - 1) return -Infinity;
    const s = fx - i, r = fy - j, n = j * W + i, A = d[n], B = d[n + 1], C = d[n + W], D = d[n + W + 1];
    if (A === -Infinity || B === -Infinity || C === -Infinity || D === -Infinity) return -Infinity;
    return (A * (1 - s) + B * s) * (1 - r) + (C * (1 - s) + D * s) * r;
  };
  return { at, W, H, d, box, cell };
}
const FRONT = [0, 1, 2], SIDE = [2, 1, 0];
export const frontMap = (pos, idx, cell = 1) => depthMap(pos, idx, FRONT, 1, { u0: -100, u1: 100, v0: -170, v1: 140 }, cell);

// ---------- Mittplan ----------

// Det plan där övre ansiktet speglas bäst på sig självt. Haka och mun räknas inte in, eftersom
// det är deras avvikelse som ska mätas. Nästippen ska ligga nära origo och ansiktet peka mot +z.
// Returnerar { a, b, c, rms } för planet x + a·y + b·z = c, eller null.
export function symmetryPlane(pos, idx) {
  const map = frontMap(pos, idx, 1), pts = [];
  for (let y = 8; y <= 72; y += 2) for (let x = -62; x <= 62; x += 2) {
    const z = map.at(x, y); if (z < -75) continue;
    const zx = (map.at(x + 1.5, y) - map.at(x - 1.5, y)) / 3, zy = (map.at(x, y + 1.5) - map.at(x, y - 1.5)) / 3;
    if (Number.isFinite(zx) && Number.isFinite(zy) && Math.hypot(zx, zy) < 2.5) pts.push([x, y, z, 1 / Math.hypot(1, zx, zy)]);
  }
  if (pts.length < 500) return null;
  const residuals = ([a, b, c]) => {
    const l2 = 1 + a * a + b * b;
    return pts.map(([x, y, z, w]) => {
      const d = (2 * (x + a * y + b * z - c)) / l2, m = map.at(x - d, y - a * d);
      return m === -Infinity ? null : (m - (z - b * d)) * w;
    });
  };
  // Börja med den bästa rena sidoförskjutningen, så att en snett tryckt nästipp inte spelar någon roll.
  const robust = (r) => { const v = r.filter((e) => e !== null); return v.length < pts.length * 0.5 ? Infinity : v.reduce((s, e) => s + Math.min(Math.abs(e), 6), 0) / v.length; };
  let p = [0, 0, 0], best = Infinity;
  for (let c = -12; c <= 12; c += 1.5) for (let b = -0.2; b <= 0.21; b += 0.1) { const s = robust(residuals([0, b, c])); if (s < best) { best = s; p = [0, b, c]; } }
  for (let it = 0; it < 25; it++) {
    const r0 = residuals(p), step = [0.002, 0.002, 0.05], J = step.map((h, k) => { const q = [...p]; q[k] += h; return residuals(q).map((e, i) => (e === null || r0[i] === null ? null : (e - r0[i]) / h)); });
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], g = [0, 0, 0];
    r0.forEach((e, i) => { if (e === null || J.some((j) => j[i] === null)) return; const w = 1 / (1 + (e / 1.2) ** 2); for (let m = 0; m < 3; m++) { g[m] -= w * J[m][i] * e; for (let n = 0; n < 3; n++) A[m][n] += w * J[m][i] * J[n][i]; } });
    const s = solve3(A, g); if (!s) break;
    p = p.map((v, k) => v + Math.max(-[0.05, 0.05, 3][k], Math.min([0.05, 0.05, 3][k], s[k])));
    if (Math.abs(s[0]) < 1e-5 && Math.abs(s[1]) < 1e-5 && Math.abs(s[2]) < 1e-3) break;
  }
  const r = residuals(p).filter((e) => e !== null).map(Math.abs).sort((x, y) => x - y), spread = r[Math.floor(r.length / 2)];
  if (r.length < pts.length * 0.4 || spread > 2.5 || Math.abs(p[0]) > 0.35 || Math.abs(p[1]) > 0.45) return null;
  return { a: p[0], b: p[1], c: p[2], spread };
}
function solve3(A, g) {
  const det = dot(A[0], cross(A[1], A[2])); if (Math.abs(det) < 1e-12) return null;
  const col = (k) => A.map((row, i) => row.map((v, j) => (j === k ? g[i] : v)));
  return [0, 1, 2].map((k) => { const M = col(k); return dot(M[0], cross(M[1], M[2])) / det; });
}
// Vrider och flyttar så att planet hamnar i x = 0, med så lite vridning som möjligt.
function toPlane({ a, b, c }) {
  const l = Math.hypot(1, a, b), x = [1 / l, a / l, b / l], z = unit(cross(x, [0, 1, 0])), y = cross(z, x);
  return { r: [x, y, z], t: [-c / l, 0, 0] };
}

// ---------- Punktförslag ----------

export const MID = ['n', 'pn', 'sn', 'ls', 'li', 'sm', 'pog'];
export const PAIR = ['por', 'or', 'co', 'ch', 'zy', 'go'];
export const MARKS = [...PAIR.flatMap((k) => [`${k}R`, `${k}L`]), ...MID];

const pitch = (deg) => { const s = Math.sin(deg), c = Math.cos(deg); return { r: [[1, 0, 0], [0, c, -s], [0, s, c]], t: [0, 0, 0] }; };

// Profilen i mittplanet, avläst med samma metod som i foton.
function midline(pos, idx, L = 74) {
  const cell = 0.5, map = depthMap(pos, idx, FRONT, 1, { u0: -4, u1: 4, v0: -170, v1: 140 }, cell);
  // Bildkoordinater: y nedåt i steg om cell, framåt i samma steg. Nästippen ligger i origo.
  const por = { x: 0, y: (140 - 0.27 * L) / cell }, zPor = -1.55 * L, l = L / cell, y0 = Math.round(por.y - 0.75 * l), rows = Math.round(2.2 * l), f = new Float32Array(rows);
  let last = 0;
  for (let r = 0; r < rows; r++) {
    const y = 140 - (y0 + r) * cell, v = [-1.5, 0, 1.5].map((x) => map.at(x, y)).filter((z) => z > -140);
    if (v.length) last = (Math.max(...v) - zPor) / cell;
    f[r] = last;
  }
  const got = landmarksFromContour({ f, y0, L: l }, por, { x: l, y: por.y }, 1); if (!got) return null;
  const pts = {}; for (const k of MID) pts[k] = [0, 140 - got.pts[k].y * cell, got.pts[k].x * cell + zPor];
  return { pts, found: new Set(got.found) };
}

// Näsan är det som sticker ut mest jämfört med båda sidorna om sig. Returnerar { tip, score } eller null.
function findNose(pos, idx) {
  const { lo, hi } = bounds(pos), cell = 2.5, box = { u0: lo[0] - cell, u1: hi[0] + cell, v0: lo[1] - cell, v1: hi[1] + cell };
  if ((box.u1 - box.u0) * (box.v1 - box.v0) > 4e6) return null;
  const map = depthMap(pos, idx, FRONT, 1, box, cell); let best = null;
  for (let j = 1; j < map.H - 1; j++) for (let i = 1; i < map.W - 1; i++) {
    const z = map.d[j * map.W + i]; if (z === -Infinity) continue;
    const x = box.u0 + i * cell, y = box.v0 + j * cell, at = (dx, dy) => map.at(x + dx + 1e-3, y + dy + 1e-3), l = z - at(-20, 2), r = z - at(20, 2);
    if (!(l > 11 && r > 11 && l < 45 && r < 45)) continue;
    const under = z - at(0, -14), over = z - at(0, 44), chin = z - at(0, -58), wide = Math.max(z - at(-45, 18), z - at(45, 18));
    if (!(under > 5 && under < 40 && over > 8 && over < 60 && chin > -15 && chin < 60 && wide < 90)) continue;
    const score = Math.min(l, r) + 0.5 * Math.min(under, 16) - 0.7 * Math.abs(l - r) - 0.12 * Math.abs(chin - 25);
    if (!best || score > best.score) best = { tip: [x, y, z], score };
  }
  return best;
}
// Letar upp ansiktet i en modell som kan vara vriden åt vilket håll som helst runt lodlinjen, med y eller z uppåt.
// Returnerar en lista { r, tip }, bäst först: vridningen till framifrån, och nästippen i modellens egna koordinater.
// UPS: y uppåt, z uppåt åt båda hållen, och upp och ned.
export const UPS = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[1, 0, 0], [0, 0, 1], [0, -1, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, -1, 0], [0, 0, 1]]];
export function findFace(pos, idx, ups = UPS) {
  const hits = [];
  for (const up of ups) for (let deg = 0; deg < 360; deg += 30) {
    const s = Math.sin((deg * Math.PI) / 180), c = Math.cos((deg * Math.PI) / 180), T = chain({ r: up, t: [0, 0, 0] }, { r: [[c, 0, s], [0, 1, 0], [-s, 0, c]], t: [0, 0, 0] });
    const hit = findNose(moveAll(T, pos), idx); if (hit) hits.push({ r: T.r, tip: back(T, hit.tip), score: hit.score });
  }
  return hits.sort((a, b) => b.score - a.score);
}

// pos: mm, med nästippen i origo och ansiktet ungefär rakt mot +z.
// Returnerar { T, marks, soft, plane }: T från pos till inpassat läge, marks i pos egna koordinater.
export function suggest(pos, idx) {
  let T = IDENTITY, p = pos, plane = null;
  for (let i = 0; i < 2; i++) {
    const s = symmetryPlane(p, idx); if (!s) break;
    plane = s; T = chain(T, toPlane(s)); p = moveAll(T, pos);
  }
  // Ansikten speglas inom några tiondels mm. Är det sämre träffade trycket fel ställe.
  if (plane && plane.spread > 1.2) { plane = null; T = IDENTITY; p = pos; }
  // Skanningar är ofta tippade. Prova olika lutningar och ta den där profilen går att läsa bäst
  // och näsrot och haka hamnar nästan rakt ovanför varandra.
  const lean = (m) => { const d = sub(m.pts.n, m.pts.pog); return Math.atan2(d[2], d[1]) - 0.03; };
  const turn = (from, rad) => {
    const A = chain(from, pitch(rad)), q = moveAll(A, pos), map = depthMap(q, idx, FRONT, 1, { u0: -3, u1: 3, v0: -40, v1: 40 }, 1);
    let tip = [0, 0, -Infinity]; for (let y = -30; y <= 30; y++) { const z = map.at(0, y); if (z > tip[2]) tip = [0, y, z]; }
    if (tip[2] === -Infinity) return null;
    const shift = { r: IDENTITY.r, t: [0, -tip[1], -tip[2]] }, B = chain(A, shift), w = moveAll(shift, q), m = midline(w, idx);
    return m && { T: B, p: w, m, score: m.found.size - 6 * Math.abs(lean(m)) - 0.6 * Math.abs(rad) };
  };
  let hit = null;
  for (let deg = -40; deg <= 40; deg += 5) { const q = turn(T, (deg * Math.PI) / 180); if (q && (!hit || q.score > hit.score)) hit = q; }
  for (let i = 0; i < 3 && hit; i++) { const q = turn(hit.T, lean(hit.m)); if (!q || q.score < hit.score) break; hit = q; }
  const m = hit && hit.m.found.size >= 5 && Math.abs(lean(hit.m)) < 0.3 ? hit.m : null;
  if (m) { T = hit.T; p = hit.p; }
  const soft = new Set(MARKS), pts = {};
  if (m) for (const k of MID) { pts[k] = m.pts[k]; if (m.found.has(k)) soft.delete(k); }
  else Object.assign(pts, { n: [0, 47, -25], pn: [0, 0, 0], sn: [0, -10, -18], ls: [0, -23, -15], li: [0, -36, -19], sm: [0, -45, -28], pog: [0, -61, -28] });
  const k = Math.max(0.8, Math.min(1.25, Math.hypot(...sub(pts.n, pts.pog)) / 108)), n = pts.n;
  const front = frontMap(p, idx), lower = bounds(p).lo[1];
  const onFront = (x, y, fall) => { const z = front.at(x, y); return z > -120 ? [x, y, z] : [x, y, fall]; };
  for (const [s, side, sign] of [['R', -1, -1], ['L', 1, 1]]) {
    const map = depthMap(p, idx, SIDE, sign, { u0: -190, u1: 20, v0: Math.max(-170, lower), v1: 140 }, 1);
    const onSide = (z, y, fall) => { const x = map.at(z, y); return x > 25 ? [side * x, y, z] : [side * fall, y, z]; };
    pts[`or${s}`] = onFront(side * 31 * k, n[1] - 26 * k, n[2] - 18 * k);
    pts[`co${s}`] = onFront(side * 31 * k, n[1] - 9 * k, n[2] - 13 * k);
    pts[`ch${s}`] = onFront(side * 32 * k, n[1] - 31 * k, n[2] - 15 * k);
    // Kindbenet: det som sticker ut mest snett framåt–utåt.
    let far = -Infinity; const c = [side * 50 * k, n[1] - 36 * k]; pts[`zy${s}`] = onFront(...c, n[2] - 30 * k);
    for (let x = -9; x <= 9; x++) for (let y = -8; y <= 8; y++) { const q = [c[0] + x, c[1] + y], z = front.at(...q), v = 0.65 * side * q[0] + 0.76 * z - 0.012 * (x * x + y * y); if (z > -120 && v > far) { far = v; pts[`zy${s}`] = [...q, z]; } }
    pts[`por${s}`] = onSide(n[2] - 95.5 * k, n[1] - 26 * k, 72 * k);
    pts[`go${s}`] = onSide(n[2] - 82 * k, n[1] - 88 * k, 56 * k);
  }
  // Hakans och nästippens sidoläge: mitten av det område som sticker ut mest.
  for (const id of ['pn', 'pog']) {
    const q = pts[id], top = []; let hi = -Infinity;
    for (let x = -16; x <= 16; x++) for (let y = -4; y <= 4; y++) { const z = front.at(x, q[1] + y); if (z > -120) { top.push([x, z]); if (z > hi) hi = z; } }
    const near = top.filter((t) => t[1] > hi - 0.8); if (near.length) { const x = near.reduce((s, t) => s + t[0], 0) / near.length, z = front.at(x, q[1]); pts[id] = [x, q[1], z > -120 ? z : q[2]]; }
  }
  const marks = {}; for (const id of MARKS) marks[id] = back(T, pts[id]);
  return { T, marks, soft, plane, read: !!m };
}

// Slutlig inpassning. marks i pos koordinater. axis: mittplanets riktning och läge från suggest(), eller null.
export function align(marks, plane) {
  const por = mid(marks.porR, marks.porL), or = mid(marks.orR, marks.orL), side = sub(marks.orL, marks.orR);
  let x = plane ? plane.x : unit(unit(side).map((v, i) => v + unit(sub(marks.porL, marks.porR))[i]));
  if (dot(x, side) < 0) x = x.map((v) => -v);
  const f = sub(or, por), z = unit(f.map((v, i) => v - dot(f, x) * x[i])), y = cross(z, x), r = [x, y, z];
  return { r, t: [plane ? -dot(x, plane.at) : -dot(x, marks.n), -dot(y, por), -dot(z, por)] };
}
// Mittplanet i pos koordinater, från transformen T som lade det i x = 0.
export const planeOf = (T) => ({ x: T.r[0], at: back(T, [0, 0, 0]) });

// ---------- Mått ----------

export function measure3(m) {
  const q = (p) => ({ x: p[2], y: -p[1] });
  return {
    nose: m.pn[2] - m.sn[2],
    blPog: m.pog[2] - m.n[2], tvlLs: m.ls[2] - m.sn[2], tvlPog: m.pog[2] - m.sn[2],
    eLi: aheadOfLine(q(m.li), q(m.pn), q(m.pog), 1),
    vectorR: m.chR[2] - m.coR[2], vectorL: m.chL[2] - m.coL[2],
    chin: m.pog[0], zyW: m.zyL[0] - m.zyR[0], goW: m.goL[0] - m.goR[0],
  };
}
// Effekten av 1 mm fel i varje punkt och 2° fel i vågrätningen, hoplagt kvadratiskt.
// Kindben och käkvinkel ligger på mjukt rundade ytor och är svårare att pricka: 2,5 mm.
export function errors3(m) {
  const base = measure3(m), sum = Object.fromEntries(Object.keys(base).map((k) => [k, 0]));
  const add = (q) => { const v = measure3(q); for (const k in sum) sum[k] += (v[k] - base[k]) ** 2; };
  for (const id in m) for (let i = 0; i < 3; i++) add({ ...m, [id]: m[id].map((v, j) => v + (i === j ? (/^(zy|go)/.test(id) ? 2.5 : 1) : 0)) });
  const R = pitch((2 * Math.PI) / 180); add(Object.fromEntries(Object.entries(m).map(([id, q]) => [id, move(R, q)])));
  const out = {}; for (const k in sum) out[k] = Math.sqrt(sum[k]);
  return { ...out, chin: ASYM_ERR.chin };
}
export const faceLength = (m) => Math.hypot(...sub(m.n, m.pog));
// Skalan stämmer om avståndet näsrot–haktipp är rimligt. Annars räknas den om.
export const scaleFix = (length, own) => (length >= 85 && length <= 150 ? 1 : (own || ASSUMED_FACE_MM) / length);

// ---------- Reglage ----------

export const MID_SLIDERS = ['nose', 'jaw', 'shift', 'upper', 'fold'];
export const PAIR_SLIDERS = ['cheek', 'under', 'angle'];
export const LIMITS3 = { nose: [-6, 6], jaw: [-10, 10], shift: [-8, 8], upper: [-6, 6], fold: [-4, 4], cheek: [-6, 6], under: [-5, 5], angle: [-6, 6] };
export const KEYS = [...MID_SLIDERS, ...PAIR_SLIDERS.flatMap((k) => [`${k}R`, `${k}L`])];
export const still = () => Object.fromEntries(KEYS.map((k) => [k, 0]));

// Vikter i sidled (wx, framåtkoordinat) och höjdled (wy, nedåt) för käke, läpp och veck. Enklare än
// fotots fält i morph.js: rörelsen är rakt framåt. Näsan rör sig bara ovanför
// näsbasen och de andra bara under den.
function profileField({ n, pn, sn, ls, li, sm, pog }, por, U) {
  const ahead = (f) => 1 - S(front, front + 0.4 * U, f), front = Math.max(ls.x, li.x, pog.x) + 0.13 * U;
  const chinBack = Math.min(sm.x, pog.x) - 0.17 * U, jawEnd = pog.y + 0.13 * U;
  return {
    // Överläpp och underkäke delar på munspringan så att läpparna aldrig går isär.
    wy: {
      nose: (y) => (y <= n.y || y >= sn.y ? 0 : y <= pn.y ? (y - n.y) / (pn.y - n.y) : 1 - S(pn.y, sn.y, y)),
      upper: (y) => (y <= sn.y ? 0 : S(sn.y, ls.y, y) * (1 - S(ls.y, li.y, y))),
      jaw: (y) => S(ls.y, li.y, y) * (1 - S(jawEnd, jawEnd + 0.42 * U, y)),
      fold: (y) => S(li.y, sm.y, y) * (1 - S(sm.y, pog.y, y)),
    },
    wx: {
      nose: (f) => S(sn.x - 0.09 * U, sn.x + 0.07 * U, f) * (1 - S(pn.x + 0.12 * U, pn.x + 0.5 * U, f)),
      upper: (f) => S(ls.x - 0.42 * U, ls.x - 0.12 * U, f) * ahead(f),
      jaw: (f) => S(por.x + 0.02 * U, chinBack, f) * ahead(f),
      fold: (f) => S(sm.x - 0.28 * U, sm.x - 0.06 * U, f) * ahead(f),
    },
  };
}

// Förskjutning per mm reglage i punkten (x, y, z). Kindreglagen rör aldrig ögat.
export function makeFields(m) {
  const q = (p) => ({ x: p[2], y: -p[1] }), U = faceLength(m), k = U / 108;
  const f = profileField({ n: q(m.n), pn: q(m.pn), sn: q(m.sn), ls: q(m.ls), li: q(m.li), sm: q(m.sm), pog: q(m.pog) }, q(mid(m.porR, m.porL)), U);
  const w2 = (id, y, z) => { const a = f.wy[id](-y); return a && a * f.wx[id](z); };
  // Vid läpparna delar sig rörelsen i munspringan. Ute på kinden finns ingen springa, så där
  // sträcks huden ut mjukt från näsbasen till hakvecket.
  const jaw = (x, y, z) => {
    const t = S(17 * k, 40 * k, Math.abs(x - m.li[0])), a = m.ls[1] + (m.sn[1] + 6 * k - m.ls[1]) * t, b = m.li[1] + (m.pog[1] - m.li[1]) * t;
    const w = y >= m.li[1] || t ? S(-a, -b, -y) * (y < m.pog[1] ? f.wy.jaw(-y) : 1) : f.wy.jaw(-y);
    return w && w * f.wx.jaw(z);
  };
  const lat = (x, a, b) => 1 - S(a * k, b * k, Math.abs(x));
  const bump = (c, R) => (x, y, z) => { const t = ((x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2) / (R * k) ** 2; return t >= 1 ? 0 : (1 - t) ** 2; };
  const out = {
    nose: (x, y, z) => [0, 0, w2('nose', y, z) * lat(x - m.pn[0], 9, 25)],
    jaw: (x, y, z) => [0, 0, jaw(x, y, z)],
    shift: (x, y, z) => [jaw(x, y, z), 0, 0],
    upper: (x, y, z) => [0, 0, w2('upper', y, z) * lat(x - m.ls[0], 20, 42)],
    fold: (x, y, z) => [0, 0, -w2('fold', y, z) * lat(x - m.sm[0], 14, 34)],
  };
  for (const [s, side] of [['R', -1], ['L', 1]]) {
    const or = m[`or${s}`], cheek = bump(m[`zy${s}`], 32), under = bump(m[`ch${s}`], 23), angle = bump(m[`go${s}`], 38), top = m[`por${s}`][1];
    const below = (y) => 1 - S(or[1] - 3, or[1] + 6, y), off = (x, a, b) => S(a * k, b * k, side * x);
    out[`cheek${s}`] = (x, y, z) => { const w = cheek(x, y, z) * below(y) * off(x, 12, 26); return [side * 0.65 * w, 0, 0.76 * w]; };
    out[`under${s}`] = (x, y, z) => [0, 0, under(x, y, z) * below(y) * off(x, 9, 20)];
    out[`angle${s}`] = (x, y, z) => [side * angle(x, y, z) * (1 - S(top - 26 * k, top - 8 * k, y)) * off(x, 15, 40), 0, 0];
  }
  return out;
}
// Förskjutningarna uträknade för alla hörn, bara där de är skilda från noll.
export function makeBases(pos, fields) {
  const out = {};
  for (const key in fields) {
    const at = [], d = [];
    for (let i = 0; i < pos.length; i += 3) { const v = fields[key](pos[i], pos[i + 1], pos[i + 2]); if (v[0] || v[2]) { at.push(i); d.push(v[0], v[2]); } }
    out[key] = { at: Uint32Array.from(at), d: Float32Array.from(d) };
  }
  return out;
}
export function shape(base, bases, amt, out = new Float32Array(base.length)) {
  out.set(base);
  for (const key in bases) { const a = amt[key]; if (!a) continue; const { at, d } = bases[key]; for (let i = 0; i < at.length; i++) { out[at[i]] += a * d[i * 2]; out[at[i] + 2] += a * d[i * 2 + 1]; } }
  return out;
}
export const shapeMarks = (m, fields, amt) => Object.fromEntries(Object.entries(m).map(([id, p]) => { const q = [...p]; for (const key in fields) if (amt[key]) fields[key](...p).forEach((v, i) => { q[i] += amt[key] * v; }); return [id, q]; }));

// ---------- Asymmetri ----------

// För varje hörn: hur många mm det ligger utanför den andra sidan, speglad. NaN där motsvarighet saknas.
export function asymmetry(pos, nrm, cell = 2.5) {
  const cells = new Map(), key = (i, j, k) => (i + 512) * 1048576 + (j + 512) * 1024 + k + 512, at = (v) => Math.floor(v / cell);
  // Ett medelvärde per ruta räcker och gör sökningen lika snabb för täta skanningar.
  for (let i = 0; i < pos.length; i += 3) {
    const h = key(at(pos[i]), at(pos[i + 1]), at(pos[i + 2])); let c = cells.get(h);
    if (!c) cells.set(h, (c = [0, 0, 0, 0, 0, 0, 0]));
    if (c[6] && c[3] * nrm[i] + c[4] * nrm[i + 1] + c[5] * nrm[i + 2] < 0) continue;
    for (let j = 0; j < 3; j++) { c[j] += pos[i + j]; c[3 + j] += nrm[i + j]; } c[6]++;
  }
  for (const c of cells.values()) { for (let j = 0; j < 3; j++) c[j] /= c[6]; const l = Math.hypot(c[3], c[4], c[5]) || 1; for (let j = 3; j < 6; j++) c[j] /= l; }
  const out = new Float32Array(pos.length / 3).fill(NaN);
  for (let v = 0; v < out.length; v++) {
    const x = -pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2], nx = -nrm[v * 3], ny = nrm[v * 3 + 1], nz = nrm[v * 3 + 2], I = at(x), J = at(y), K = at(z);
    let best = 144, hit = null;
    for (const R of [1, 4]) {
      for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) for (let k = -R; k <= R; k++) {
        const c = cells.get(key(I + i, J + j, K + k)); if (!c || c[3] * nx + c[4] * ny + c[5] * nz < 0.3) continue;
        const e = (c[0] - x) ** 2 + (c[1] - y) ** 2 + (c[2] - z) ** 2; if (e < best) { best = e; hit = c; }
      }
      if (hit) break;
    }
    if (hit) out[v] = (x - hit[0]) * hit[3] + (y - hit[1]) * hit[4] + (z - hit[2]) * hit[5];
  }
  return out;
}
// Medelskillnaden runt en punkt på varje sida. Positivt = höger sida sticker ut mer. null utan underlag.
export function sideDiff(pos, map, m, id, radius = 11) {
  const near = (c) => { let s = 0, n = 0; for (let v = 0; v < map.length; v++) { const d = (pos[v * 3] - c[0]) ** 2 + (pos[v * 3 + 1] - c[1]) ** 2 + (pos[v * 3 + 2] - c[2]) ** 2; if (d < radius * radius && map[v] === map[v]) { s += map[v]; n++; } } return n >= 3 ? s / n : null; };
  const a = m[`${id}R`], b = m[`${id}L`], c = [(-a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], r = near([-c[0], c[1], c[2]]), l = near(c);
  return r === null || l === null ? null : (r - l) / 2;
}
// Ungefärlig osäkerhet: skanningen cirka 1 mm, plus mittplanet som kan ligga 0,5 mm och 0,7° fel.
export const ASYM_ERR = { chin: 2, zy: 2, ch: 2, go: 3 };

// Vänder på trianglarna om filen har dem inåtvända. nrm räknas på de inpassade hörnen.
export function insideOut(pos, nrm) {
  let s = 0; for (let i = 0; i < pos.length; i += 3) s += nrm[i] * pos[i] + nrm[i + 1] * (pos[i + 1] + 20) + nrm[i + 2] * (pos[i + 2] - 15);
  return s < 0;
}
export { dot };
