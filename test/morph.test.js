import test from 'node:test';
import assert from 'node:assert/strict';
import { makeField, morphPoints, toPx, moves, CONTROLS, START, RATIO } from '../js/morph.js';
import { faceLengthPx, measureJaw } from '../js/geometry.js';
import { DEMO_TRUTH } from '../js/demo.js';
import { MORPH_TABS, MORPH_ROWS, MORPH_LABELS, MORPH_SHORT, POINTS } from '../js/text.js';

const near = (a, b, e = 1e-6, msg = '') => assert.ok(Math.abs(a - b) <= e, `${msg} ${a} ≉ ${b}`);
const P = Object.fromEntries(Object.entries(DEMO_TRUTH).map(([k, [x, y]]) => [k, { x, y }]));
const { por, or, ...pts } = P;
const U = faceLengthPx(pts);
// Hals med tydlig buktning under hakan, 5 mm utanför linjen haka–halsvinkel.
const sagging = (() => {
  const { me, c } = pts, dx = c.x - me.x, dy = c.y - me.y, D = Math.hypot(dx, dy), out = [];
  for (let t = 0; t <= 1.0001; t += 0.05) { const h = 5 * Math.sin(Math.PI * t); out.push({ x: me.x + dx * t + (h * dy) / D, y: me.y + dy * t - (h * dx) / D }); }
  return out;
})();
const F = makeField(pts, por, 1, U, sagging);
const shift = (amt, id, field = F) => { const q = morphPoints(field, amt, { [id]: pts[id] })[id]; return [q.x - pts[id].x, q.y - pts[id].y]; };
const still = (amt, ids) => { for (const id of ids) { const [x, y] = shift(amt, id); near(Math.hypot(x, y), 0, 1e-6, `${JSON.stringify(amt)} flyttar ${id}:`); } };

test('överkäken tar med näsan, tippen mindre än basen, men inte ögat eller hakan', () => {
  const amt = { maxilla: 6 };
  near(shift(amt, 'sn')[0], 6 * RATIO.base, 0.01); near(shift(amt, 'pn')[0], 6 * RATIO.tip, 0.01); near(shift(amt, 'ls')[0], 6 * RATIO.lip, 0.01);
  assert.ok(shift(amt, 'pn')[1] < 0, 'tippen lyfts');
  still(amt, ['n', 'co', 'ch', 'li', 'sm', 'pog', 'me', 'c', 'go']);
});

test('näsan flyttas för sig: tippen följer helt, näsrot, näsbas, läppar och kind står still', () => {
  for (const mm of [-6, 6]) { near(shift({ nose: mm }, 'pn')[0], mm, 0.01); near(shift({ nose: mm }, 'pn')[1], 0); still({ nose: mm }, ['n', 'sn', 'ls', 'li', 'pog', 'co', 'ch', 'go']); }
});

test('underkäken är isolerad: hakan följer helt, läppen till hälften, käkvinkel och överkäke står still', () => {
  for (const mm of [-8, 8]) {
    const amt = { jaw: mm, tight: 0 };
    for (const id of ['sm', 'pog', 'me']) near(shift(amt, id)[0], mm, 0.05, id);
    near(shift(amt, 'li')[0], mm * RATIO.lowerLip, 0.01); near(shift(amt, 'c')[0], mm * RATIO.neck, 0.25);
    still(amt, ['n', 'pn', 'cm', 'sn', 'ls', 'co', 'ch', 'go']);
  }
});

test('hakan, läpparna och vecket går att flytta var för sig', () => {
  near(shift({ chin: 6 }, 'pog')[0], 6 * RATIO.chinFwd, 0.01); near(shift({ chin: -5 }, 'pog')[0], -5 * RATIO.chinBack, 0.01);
  near(shift({ chinV: 5 }, 'pog')[1], 5 * RATIO.chinV, 0.01);
  for (const amt of [{ chin: 6 }, { chinV: -5 }]) still(amt, ['n', 'pn', 'sn', 'ls', 'li', 'go', 'ch']);
  near(shift({ lipL: 3 }, 'li')[0], 3); still({ lipL: 3 }, ['ls', 'sn', 'sm', 'pog', 'me', 'go']);
  near(shift({ lipU: 3 }, 'ls')[0], 3); still({ lipU: 3 }, ['sn', 'pn', 'li', 'sm', 'pog']);
  near(shift({ fold: 3 }, 'sm')[0], -3); still({ fold: 3 }, ['li', 'ls', 'pog', 'me']);
});

test('vridning svänger hakan framåt medan läpparna nästan står still', () => {
  const up = shift({ rot: 6 }, 'pog'); assert.ok(up[0] > 2 && up[0] < 5, String(up[0]));
  assert.ok(shift({ rot: -6 }, 'pog')[0] < -2); assert.ok(Math.hypot(...shift({ rot: 6 }, 'li')) < 1.6);
  still({ rot: 6 }, ['ls', 'sn', 'pn', 'go', 'co', 'ch']);
});

test('implantaten: kinden kommer fram och käkvinkeln blir mindre öppen', () => {
  near(shift({ cheek: 4 }, 'ch')[0], 4 * RATIO.cheek, 0.01); still({ cheek: 4 }, ['co', 'n', 'pn', 'sn', 'ls', 'pog', 'go']);
  const angle = (amt) => measureJaw(morphPoints(F, amt, pts), por, 1).gonial;
  assert.ok(angle({ angleV: 8 }) < angle({}) - 4); assert.ok(angle({ angleB: 4 }) < angle({}) - 1);
  still({ angleV: 8, angleB: 4 }, ['ch', 'li', 'sm', 'pog', 'n', 'co']);
});

test('huden under hakan stramas framåt, blir lösare bakåt och kan stängas av', () => {
  const sag = (amt) => F.resolve(amt).sag;
  near(sag({}), 5, 0.1);
  assert.ok(sag({ jaw: 4 }) < 4 && sag({ jaw: 4 }) > 0); assert.ok(sag({ jaw: 10 }) < sag({ jaw: 4 })); assert.ok(sag({ jaw: -6 }) > 6);
  assert.ok(sag({ chin: 8 }) < 3.5); assert.ok(sag({ jaw: 6, tight: 100 }) < sag({ jaw: 6, tight: 30 }));
  near(sag({ jaw: 10, tight: 0 }), 5, 0.1); near(sag({ maxilla: 8, cheek: 5 }), 5, 0.1);
  // Punkten mitt på buktningen flyttas in mot linjen.
  const mid = sagging[10], a = F.resolve({ jaw: 8, tight: 0 }).map(mid.x, mid.y), b = F.resolve({ jaw: 8 }).map(mid.x, mid.y);
  assert.ok(b.y < a.y - 1.5, `${a.y} → ${b.y}`);
});

test('vänsterprofil ger samma sak spegelvänt', () => {
  const m = (p) => ({ x: -p.x, y: p.y }), M = Object.fromEntries(Object.entries(pts).map(([k, p]) => [k, m(p)]));
  const G = makeField(M, m(por), -1, U, sagging.map(m)), amt = { maxilla: 5, jaw: 7, rot: -4, chin: 3, chinV: 2, cheek: 3, angleV: 6, angleB: 2 };
  const a = morphPoints(F, amt, pts), b = morphPoints(G, amt, M);
  for (const k in a) { near(a[k].x, -b[k].x, 1e-6, k); near(a[k].y, b[k].y, 1e-6, k); }
  near(F.resolve(amt).gain(80, 2), G.resolve(amt).gain(-80, 2));
});

test('bilden viker sig aldrig, oavsett kombination av reglagens ändlägen', () => {
  let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const keys = Object.keys(CONTROLS), e = 0.05;
  const cases = keys.flatMap((k) => [{ [k]: CONTROLS[k][0] }, { [k]: CONTROLS[k][1] }]);
  for (let i = 0; i < 60; i++) cases.push(Object.fromEntries(keys.map((k) => [k, CONTROLS[k][rnd() < 0.5 ? 0 : 1]])));
  for (const amt of cases) {
    const T = F.resolve(amt);
    for (let y = -30; y < 175; y += 2.5) for (let x = -60; x < 200; x += 2.5) {
      const o = T.map(x, y), a = T.map(x + e, y), b = T.map(x, y + e);
      const det = ((a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)) / (e * e);
      assert.ok(det > 0.02, `vikning vid ${x},${y}: ${det.toFixed(3)} ${JSON.stringify(amt)}`);
      if (T.gain) { const g = T.gain(x, y); assert.ok(g > 0.8 && g < 1.25, `ljus ${g}`); }
    }
  }
});

test('inget ändras utanför det område som ritas om', () => {
  for (const k in CONTROLS) if (k !== 'tight') for (const v of CONTROLS[k].slice(0, 2)) if (v) {
    const T = F.resolve({ [k]: v });
    for (let x = -60; x < 200; x += 5) for (const y of [T.top - 0.01, T.bottom + 0.01]) { const q = T.map(x, y); near(Math.hypot(q.x - x, q.y - y), 0, 0.02, `${k} vid ${x},${y}`); }
  }
});

test('varje reglage har gränser, text och kortnamn, och nolläget är noll', () => {
  const used = Object.values(MORPH_TABS).flatMap((t) => Object.keys(t.sliders));
  assert.deepEqual([...used].sort(), Object.keys(CONTROLS).sort());
  for (const k of used) if (k !== 'tight') { assert.ok(MORPH_SHORT[k], k); assert.equal(START[k], 0); }
  for (const t in MORPH_TABS) { for (const k of MORPH_ROWS[t]) assert.ok(MORPH_LABELS[k], k); for (const id of MORPH_TABS[t].need || []) assert.ok(POINTS[id], id); }
  assert.deepEqual(moves(START), []); assert.equal(F.resolve(START).any, false);
  const px = toPx({ jaw: 5, rot: 3 }, 0.25); assert.equal(px.jaw, 20); assert.equal(px.rot, 3); assert.equal(px.tight, 60);
});
