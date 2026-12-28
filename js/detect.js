// Föreslår mätpunkter utifrån profilens ytterkontur. Allt räknas lokalt på pixlarna.
//
// 1. Lär en färgmodell för ansiktet (området mellan öra, öga och käke) och en för
//    bakgrunden (remsan längst fram i bilden).
// 2. Hittar den sammanhängande kant som bäst skiljer dem åt, rad för rad, med dynamisk
//    programmering. Det är robustare än att leta kanter lokalt.
// 3. Läser av punkterna som toppar och dalar på konturen.
//
// Halsen spåras för sig, från haktippen och nedåt, eftersom konturen där går bakåt i stället
// för nedåt och kragen ofta stör.
//
// Punkter inne i ansiktet (hornhinna, kind, näsvinge, käkvinkel) syns inte på konturen och placeras
// därför bara ungefärligt. De markeras som 'guess'.

// Genomsnittligt läge relativt öronpunkten, i enheter av avståndet öra–ögonhåla.
// x framåt, y nedåt.
export const TEMPLATE = {
  n: [1.23, -0.33], rh: [1.38, -0.06], st: [1.49, 0.15], pn: [1.55, 0.27], it: [1.53, 0.33], cm: [1.45, 0.36], sn: [1.33, 0.39], al: [1.2, 0.27],
  ls: [1.35, 0.57], li: [1.31, 0.74], sm: [1.23, 0.86], pog: [1.25, 1.03],
  co: [1.08, -0.24], ch: [1.06, 0.06],
  me: [1.1, 1.22], sub: [0.87, 1.37], c: [0.62, 1.5], nk: [0.57, 1.76], go: [0.22, 0.86],
};

export function templatePoints(por, or, dir) {
  const L = Math.abs(or.x - por.x), out = {};
  for (const k in TEMPLATE) out[k] = { x: por.x + dir * TEMPLATE[k][0] * L, y: por.y + TEMPLATE[k][1] * L };
  return out;
}

function kmeans(samples, k, iters = 8) {
  const n = samples.length / 3;
  if (n < k) return null;
  const c = [];
  for (let i = 0; i < k; i++) {
    const j = Math.floor(((i + 0.5) / k) * n) * 3;
    c.push([samples[j], samples[j + 1], samples[j + 2]]);
  }
  for (let it = 0; it < iters; it++) {
    const s = c.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) {
      const a = samples[i * 3], b = samples[i * 3 + 1], d = samples[i * 3 + 2];
      let best = 0, bd = Infinity;
      for (let q = 0; q < k; q++) {
        const e = (a - c[q][0]) ** 2 + (b - c[q][1]) ** 2 + (d - c[q][2]) ** 2;
        if (e < bd) { bd = e; best = q; }
      }
      const t = s[best]; t[0] += a; t[1] += b; t[2] += d; t[3]++;
    }
    s.forEach((t, q) => { if (t[3]) c[q] = [t[0] / t[3], t[1] / t[3], t[2] / t[3]]; });
  }
  return c;
}

const lerp = (a, b, t) => a + (b - a) * t;
const nearest = (c, a, b, d) => {
  let m = Infinity;
  for (const q of c) {
    const e = (a - q[0]) ** 2 + (b - q[1]) ** 2 + (d - q[2]) ** 2;
    if (e < m) m = e;
  }
  return Math.sqrt(m);
};

// Färgmodell för ansikte och bakgrund. img: {data, width, height} (RGBA), skallen vågrät.
function colourModel(img, por, or, dir) {
  const { data, width: W, height: H } = img;
  const L = Math.abs(or.x - por.x);
  const y0 = Math.max(0, Math.round(por.y - 0.75 * L)), y1 = Math.min(H - 1, Math.round(por.y + 1.45 * L));
  // u = framåtavstånd från örat i pixlar
  const uMax = Math.floor(dir > 0 ? W - 1 - por.x : por.x);
  const idx = (u, y) => (y * W + Math.round(por.x + dir * u)) * 4;
  const u0 = Math.round(0.62 * L);
  let u1 = Math.min(uMax, Math.round(2.1 * L));
  // Slutar fotot strax framför näsan ligger bakgrundsremsan annars utanför bildkanten.
  const seen = (u) => { let k = 0, n = 0; for (let y = y0; y <= y1; y += 8, n++) if (data[idx(u, y) + 3] > 200) k++; return k > 0.8 * n; };
  while (u1 - u0 >= 0.7 * L && !seen(u1)) u1--;
  if (y1 - y0 < L || u1 - u0 < 0.7 * L) return null;

  // Opponentfärger: ljushet vägs ned så att skuggor stör mindre.
  const feat = (i) => {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    return [(r + g + b) / 3 * 0.8, (r - g) * 1.3, (g - b) * 0.9];
  };
  const face = [], bg = [];
  const st = Math.max(1, Math.round(L / 60));
  for (let y = Math.round(por.y - 0.25 * L); y < por.y + 0.85 * L; y += st) {
    // Ansiktsprovet smalnar av nedåt där käken går inåt.
    const t = Math.max(0, (y - por.y) / L), end = (1.12 - 0.12 * t) * L;
    for (let u = Math.round((0.35 + 0.3 * t) * L); u < end; u += st) {
      if (y < 0 || y >= H || u > uMax) continue;
      const i = idx(u, y); if (data[i + 3] > 200) face.push(...feat(i));
    }
  }
  const strip = Math.max(4, Math.round((u1 - u0) * 0.12));
  for (let y = y0; y <= y1; y += st) for (let u = u1 - strip; u <= u1; u += st) {
    const i = idx(u, y); if (data[i + 3] > 200) bg.push(...feat(i));
  }
  if (face.length < 150 || bg.length < 60) return null;
  const cf = kmeans(face, 5), cb = kmeans(bg, 4);
  return cf && cb ? { data, H, L, y0, y1, u0, u1, idx, feat, cf, cb } : null;
}

// Bästa sammanhängande kant i rutan, rad för rad. jump(r) = [största hopp, kostnad per pixel].
// start: kolumn som första raden måste börja i, eller null.
function seam({ data, L, idx, feat, cf, cb }, { y0, y1, u0, u1, jump, start = null }) {
  const rows = y1 - y0 + 1, cols = u1 - u0 + 1;
  // Kumulativ kostnad: allt bakom kanten ska likna ansikte, allt framför bakgrund.
  const cost = new Float32Array(rows * cols);
  for (let r = 0; r < rows; r++) {
    const y = y0 + r, base = r * cols;
    let back = 0;
    const s = new Float32Array(cols);
    for (let c = 0; c < cols; c++) {
      const i = idx(u0 + c, y);
      if (data[i + 3] < 200) { s[c] = 0.6; continue; }
      const [a, b, d] = feat(i);
      const df = nearest(cf, a, b, d), db = nearest(cb, a, b, d);
      s[c] = Math.max(-1, Math.min(1, (df - db) / (df + db + 6) * 1.6)); // >0 = bakgrund
    }
    for (let c = 0; c < cols; c++) back += Math.max(0, -s[c]); // ansikte framför kanten kostar
    let front = back, behind = 0;
    for (let c = 0; c < cols; c++) {
      front -= Math.max(0, -s[c]);
      behind += Math.max(0, s[c]);
      const i = idx(u0 + c, y), j = idx(Math.min(cols - 1, c + 1) + u0, y), h = idx(Math.max(0, c - 1) + u0, y);
      const g = Math.abs(data[j] - data[h]) + Math.abs(data[j + 1] - data[h + 1]) + Math.abs(data[j + 2] - data[h + 2]);
      cost[base + c] = behind + front - Math.min(g, 160) / 160 * 2.5;
    }
  }
  if (start != null) for (let c = 0; c < cols; c++) if (Math.abs(c + u0 - start) > 0.03 * L) cost[c] += 1e6;
  // Viterbi.
  let prev = cost.slice(0, cols);
  const from = new Int16Array(rows * cols);
  for (let r = 1; r < rows; r++) {
    const [J, pen] = jump(r);
    const cur = new Float32Array(cols);
    for (let c = 0; c < cols; c++) {
      let m = Infinity, mi = c;
      for (let q = Math.max(0, c - J), e = Math.min(cols - 1, c + J); q <= e; q++) {
        const k = prev[q] + pen * Math.abs(q - c);
        if (k < m) { m = k; mi = q; }
      }
      cur[c] = m + cost[r * cols + c];
      from[r * cols + c] = mi;
    }
    prev = cur;
  }
  let c = 0;
  for (let q = 1; q < cols; q++) if (prev[q] < prev[c]) c = q;
  const path = new Int16Array(rows);
  for (let r = rows - 1; r >= 0; r--) { path[r] = c; c = from[r * cols + c]; }

  // Delpixelläge via gradientens tyngdpunkt, och ett mått på hur tydlig kanten är.
  const f = new Float32Array(rows), edge = new Float32Array(rows);
  for (let r = 0; r < rows; r++) {
    const y = y0 + r;
    let sw = 0, sx = 0;
    for (let q = Math.max(1, path[r] - 2); q <= Math.min(cols - 2, path[r] + 2); q++) {
      const a = idx(u0 + q - 1, y), b = idx(u0 + q + 1, y);
      const g = Math.abs(data[a] - data[b]) + Math.abs(data[a + 1] - data[b + 1]) + Math.abs(data[a + 2] - data[b + 2]);
      sw += g; sx += g * q;
    }
    f[r] = u0 + (sw > 12 ? sx / sw : path[r]);
    edge[r] = Math.min(1, sw / 200);
  }
  return { f, y0, edge, L };
}

// Returnerar kontur i framåtkoordinater: f[row] för y = y0 + row, eller null.
export function traceContour(img, por, or, dir, model = colourModel(img, por, or, dir)) {
  if (!model) return null;
  const { L, y0, y1, u0, u1 } = model;
  // Näsans undersida är nästan vågrät, så stora hopp måste vara möjliga men kosta.
  // Panna och näsrygg är däremot aldrig vågräta: där hålls kanten i strama tyglar så att
  // den inte viker in i skuggan kring ögat.
  const wide = Math.max(3, Math.round(L * 0.09)), calm = Math.round(por.y + 0.1 * L) - y0;
  return seam(model, { y0, y1, u0, u1, jump: (r) => (r < calm ? [3, 1.2] : [wide, 0.45]) });
}

// Från haktippen ned över hakans undersida till halsen. Ger punkterna me, sub, c och nk, eller null.
export function traceNeck(model, por, pog, dir) {
  const { L, H } = model, y0 = Math.round(pog.y), start = dir * (pog.x - por.x);
  const y1 = Math.min(H - 1, Math.round(por.y + 2.1 * L)), u0 = Math.round(0.1 * L), u1 = Math.min(model.u1, Math.round(start + 0.35 * L));
  if (y1 - y0 < 0.6 * L) return null;
  const wide = Math.max(4, Math.round(L * 0.16));
  const con = seam(model, { y0, y1, u0, u1, start, jump: () => [wide, 0.2] }), f = smooth(con.f, Math.max(1, L * 0.008)), N = f.length;
  // Störst avstånd bakom (+) eller framför (−) kordan mellan två rader.
  // Är rundningen flack väljs mitten av den, inte en slumpmässig ände.
  const far = (a, b, sign) => {
    const dy = b - a, dx = f[b] - f[a], len = Math.hypot(dx, dy) || 1;
    const v = (r) => (sign * ((f[a] - f[r]) * dy + (r - a) * dx)) / len;
    let m = -Infinity, lo = a, hi = a;
    for (let r = a; r <= b; r++) m = Math.max(m, v(r));
    for (lo = a; lo < b && v(lo) < 0.93 * m; lo++);
    for (hi = b; hi > lo && v(hi) < 0.93 * m; hi--);
    return [Math.round((lo + hi) / 2), m];
  };
  let me = 0, c = 0, cd = 0;
  for (let i = 0; i < 3; i++) {
    [c, cd] = far(me, N - 1, 1); if (c <= me) return null;
    // Hakans rundning, inte hela undersidan: sök bara en bit bakom haktippen.
    let e = 1; while (e < c && f[e] > f[0] - 0.42 * L) e++;
    [me] = far(0, e, -1);
  }
  const run = f[me] - f[c], drop = (c - me) / L;
  if (cd < 0.07 * L || run < 0.2 * L || run > 1.1 * L || drop > 0.6 || c > N - 0.08 * L) return null;
  const at = (r) => ({ x: por.x + dir * f[r], y: y0 + r });
  // Mitt under hakan: där huden hänger mest, annars mitt emellan. Halsens framkant: en bit ned.
  const dx = f[c] - f[me], dy = c - me, D = Math.hypot(dx, dy) || 1; let sub = me, top = -Infinity;
  for (let r = me; r <= c; r++) {
    const t = ((f[r] - f[me]) * dx + (r - me) * dy) / (D * D), out = ((r - me) * -dx + (f[r] - f[me]) * dy) / D, v = out - 0.25 * D * Math.abs(t - 0.5);
    if (t > 0.3 && t < 0.7 && v > top) { top = v; sub = r; }
  }
  return { me: at(me), sub: at(sub > me ? sub : Math.round((me + c) / 2)), c: at(c), nk: at(Math.min(N - 1, Math.round(c + 0.25 * L))), line: Array.from(f, (_, r) => at(r)) };
}

const smooth = (a, s) => {
  const R = Math.ceil(s * 2.5), out = new Float32Array(a.length), k = [];
  for (let i = -R; i <= R; i++) k.push(Math.exp(-(i * i) / (2 * s * s)));
  for (let i = 0; i < a.length; i++) {
    let w = 0, v = 0;
    for (let j = -R; j <= R; j++) {
      const q = i + j; if (q < 0 || q >= a.length) continue;
      w += k[j + R]; v += k[j + R] * a[q];
    }
    out[i] = v / w;
  }
  return out;
};

// Läser punkter ur konturen. Returnerar { pts, found } där found är de id:n som verkligen
// lästes av; övriga kommer från mallen.
export function landmarksFromContour(con, por, or, dir) {
  const { f: raw, y0, L } = con;
  const f = smooth(raw, Math.max(1, L * 0.012));
  const N = f.length;
  const row = (rel) => Math.max(0, Math.min(N - 1, Math.round(por.y + rel * L - y0)));
  const argmax = (a, b, fn) => { let m = -Infinity, i = a; for (let r = a; r <= b; r++) { const v = fn(r); if (v > m) { m = v; i = r; } } return [i, m]; };
  // Avstånd bakom kordan mellan två rader, vinkelrätt.
  const chord = (a, b) => {
    const dy = b - a, dx = f[b] - f[a], len = Math.hypot(dx, dy) || 1;
    return (r) => ((f[a] - f[r]) * dy + (r - a) * dx) / len;
  };
  const got = {};

  const [pn] = argmax(row(-0.05), row(0.6), (r) => f[r]);
  const nose = pn > row(-0.05) + 2 && pn < row(0.6) - 2;
  if (!nose) return null;
  got.pn = pn;

  // Näsrot: djupaste punkten bakom kordan panna–nästipp.
  const top = row(-0.68);
  const [n, nd] = argmax(Math.max(top + 2, row(-0.6)), row(-0.12), chord(top, pn));
  if (nd > 0.03 * L) {
    // Välj den mest indragna raden nära vecket; det är definitionen av mjukdelsnasion.
    const [n2] = argmax(Math.max(top, n - Math.round(0.1 * L)), Math.min(N - 1, n + Math.round(0.06 * L)), (r) => -f[r] - 0.25 * Math.abs(r - n));
    got.n = n2;
  }

  // Näsbas: mest indragna hörnet mellan nästipp och överläpp.
  let lipGuess = Math.min(N - 1, pn + Math.round(0.36 * L)), sn = pn;
  for (let i = 0; i < 4; i++) {
    [sn] = argmax(pn + 1, Math.min(lipGuess, pn + Math.round(0.34 * L)), chord(pn, lipGuess));
    const [ls] = argmax(sn + Math.round(0.07 * L), Math.min(N - 1, sn + Math.round(0.3 * L)), (r) => f[r] - Math.abs(r - sn - 0.18 * L) * 0.12);
    if (ls === lipGuess) break;
    lipGuess = ls;
  }
  got.sn = sn;

  // Nedanför näsan: toppar och dalar i ordningen överläpp, munspringa, underläpp, veck, haka.
  const end = Math.min(N - 1, sn + Math.round(0.98 * L));
  const span = (rel) => Math.min(N - 1, sn + Math.round(rel * L));
  const [pogMax] = argmax(span(0.45), span(0.86), (r) => f[r]);
  const det = (r) => f[r] - (f[sn] + ((f[pogMax] - f[sn]) * (r - sn)) / (pogMax - sn || 1));
  const w = Math.max(2, Math.round(0.035 * L)), ext = [];
  for (let r = sn + w; r < end - w; r++) {
    let hi = true, lo = true;
    for (let q = r - w; q <= r + w; q++) { if (det(q) > det(r)) hi = false; if (det(q) < det(r)) lo = false; }
    if (hi) ext.push([r, 1]); else if (lo) ext.push([r, -1]);
  }
  const peaks = ext.filter((e) => e[1] > 0).map((e) => e[0]), dips = ext.filter((e) => e[1] < 0).map((e) => e[0]);
  const best = (list, a, b, fn) => list.filter((r) => r >= span(a) && r <= span(b)).sort((p, q) => fn(q) - fn(p))[0];
  const ls = best(peaks, 0.08, 0.32, det);
  if (ls != null) got.ls = ls;
  const from = ls ?? span(0.18);
  const li = peaks.filter((r) => r > from + 0.07 * L && r < from + 0.34 * L && dips.some((d) => d > from && d < r)).sort((p, q) => det(q) - det(p))[0];
  if (li != null) got.li = li;
  const after = li ?? span(0.38);
  const chinTo = Math.min(N - 1, after + Math.round(0.5 * L));
  // Vecket: djupast bakom kordan underläpp–haka.
  const [chin0] = argmax(Math.min(N - 1, after + Math.round(0.18 * L)), Math.min(N - 1, after + Math.round(0.42 * L)), (r) => f[r]);
  const [sm, sd] = argmax(after + Math.round(0.03 * L), Math.max(after + Math.round(0.03 * L), chin0 - 1), chord(after, chin0));
  if (sd > 0.012 * L) got.sm = sm;
  const [pog] = argmax((got.sm ?? after + Math.round(0.12 * L)) + Math.round(0.05 * L), chinTo, (r) => f[r]);
  if (pog < chinTo - 1) got.pog = pog;

  const tpl = templatePoints(por, or, dir), pts = {}, found = [];
  const at = (r) => ({ x: por.x + dir * f[r], y: y0 + r });
  for (const k in tpl) {
    if (got[k] != null) { pts[k] = at(got[k]); found.push(k); } else pts[k] = tpl[k];
  }
  // Näspelaren: på undersidan, en bit fram från näsbasen mätt längs konturen.
  if (sn - pn > 3) {
    let len = 0; const cum = [0];
    for (let r = sn; r > pn; r--) { len += Math.hypot(1, f[r] - f[r - 1]); cum.push(len); }
    const q = cum.findIndex((v) => v >= len * 0.42);
    pts.cm = at(sn - q); found.push('cm');
    // Under tippen: där konturen rundar av mest på vägen till näspelaren.
    if (q < sn - pn - 2) { const d = chord(pn, sn - q); pts.it = at(argmax(pn + 1, sn - q - 1, (r) => -d(r))[0]); found.push('it'); }
    else pts.it = { x: lerp(pts.pn.x, pts.cm.x, 0.3), y: lerp(pts.pn.y, pts.cm.y, 0.5) };
  }
  // Näsryggen: där den buktar mest utanför linjen näsrot–tipp, annars strax ovanför mitten.
  // Ovanför tippen: svackan innan tippen rundar av. Båda dras lätt mot sitt vanliga läge.
  if (got.n != null && pn - got.n > 0.25 * L) {
    const len = pn - got.n, mid = got.n + 0.42 * len, low = pn - 0.2 * len, a = chord(got.n, pn);
    const [rh] = argmax(Math.round(got.n + 0.22 * len), Math.round(got.n + 0.62 * len), (r) => -a(r) - 0.06 * Math.abs(r - mid)), b = chord(rh, pn);
    const [st] = argmax(Math.round(pn - 0.3 * len), Math.round(pn - 0.12 * len), (r) => b(r) - 0.1 * Math.abs(r - low));
    pts.rh = at(rh); pts.st = at(st); found.push('rh', 'st');
  }
  // Mallpunkter som saknas på konturen: behåll mallens höjd men lägg dem på kanten.
  for (const k of ['ls', 'li', 'sm', 'pog', 'n']) if (got[k] == null) {
    const r = Math.max(0, Math.min(N - 1, Math.round(pts[k].y - y0)));
    pts[k] = at(r);
  }
  if (!found.includes('rh')) for (const [k, t] of [['rh', 0.42], ['st', 0.8]]) pts[k] = { x: lerp(pts.n.x, pts.pn.x, t), y: lerp(pts.n.y, pts.pn.y, t) };
  // Näsvingen syns inte på konturen utan hänger med näsbasen.
  pts.al = { x: pts.sn.x + tpl.al.x - tpl.sn.x, y: pts.sn.y + tpl.al.y - tpl.sn.y };
  // Öga och kind följer näsrotens läge i stället för bara mallen.
  if (got.n != null) {
    const dx = pts.n.x - tpl.n.x, dy = pts.n.y - tpl.n.y;
    pts.co = { x: tpl.co.x + dx * 0.8, y: tpl.co.y + dy * 0.6 };
    pts.ch = { x: tpl.ch.x + dx * 0.6, y: tpl.ch.y };
  }
  return { pts, found };
}

const ORDER = ['n', 'pn', 'cm', 'sn', 'ls', 'li', 'sm', 'pog'];

export function detect(img, por, or) {
  const dir = or.x >= por.x ? 1 : -1;
  const fallback = { pts: templatePoints(por, or, dir), found: [], contour: null, quality: 'none' };
  const model = colourModel(img, por, or, dir), con = traceContour(img, por, or, dir, model);
  if (!con) return fallback;
  const lm = landmarksFromContour(con, por, or, dir);
  if (!lm) return fallback;
  // Rimlighet: ordningen uppifrån och ned måste stämma, annars är konturen fel.
  for (let i = 1; i < ORDER.length; i++) if (lm.pts[ORDER[i]].y <= lm.pts[ORDER[i - 1]].y) return fallback;
  const hits = lm.found.filter((k) => ORDER.includes(k)).length; // innan hals och käkvinkel läggs till
  const contour = [], neck = lm.found.includes('pog') ? traceNeck(model, por, lm.pts.pog, dir) : null;
  const last = neck ? Math.round(lm.pts.pog.y) - con.y0 : con.f.length;
  for (let r = 0; r < last; r += 3) contour.push({ x: por.x + dir * con.f[r], y: con.y0 + r });
  const { me, c, go } = lm.pts, tpl = TEMPLATE;
  if (neck) {
    contour.push(...neck.line);
    for (const k of ['me', 'sub', 'c', 'nk']) { lm.pts[k] = neck[k]; lm.found.push(k); }
  } else {
    // Mallens hals, men upphängd i den haka som hittades.
    const dx = lm.pts.pog.x - (por.x + dir * tpl.pog[0] * con.L), dy = lm.pts.pog.y - (por.y + tpl.pog[1] * con.L);
    lm.pts.me = { x: me.x + dx, y: me.y + dy }; lm.pts.c = { x: c.x + dx * 0.5, y: c.y + dy };
    lm.pts.sub = { x: (lm.pts.me.x + lm.pts.c.x) / 2, y: (lm.pts.me.y + lm.pts.c.y) / 2 }; lm.pts.nk = { x: lm.pts.nk.x + dx * 0.5, y: lm.pts.nk.y + dy };
  }
  lm.pts.go = { x: go.x, y: por.y + 0.68 * (lm.pts.me.y - por.y) };
  // Kvaliteten avgörs av de otydligaste delarna mellan näsrot och haka, inte av snittet.
  const a = Math.max(0, Math.round(lm.pts.n.y - con.y0)), b = Math.round(lm.pts.pog.y - con.y0);
  const e = Array.from(con.edge.slice(a, b + 1)).sort((x, y) => x - y);
  const contrast = e[Math.floor(e.length * 0.15)] ?? 0;
  const quality = contrast > 0.35 && hits >= 7 ? 'good' : 'weak';
  return { ...lm, contour, quality, contrast };
}
