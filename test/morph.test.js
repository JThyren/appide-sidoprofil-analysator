import test from 'node:test';
import assert from 'node:assert/strict';
import { makeField, morphPoints, toPx, moves, CONTROLS, START, RATIO, TWIN, share } from '../js/morph.js';
import { faceLengthPx, measureJaw, measureNose, measure } from '../js/geometry.js';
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

test('näsans, hakans och halsens delar flyttas var för sig, och draget i en punkt motsvarar reglaget', () => {
  const fixed = ['sn', 'al', 'ls', 'li', 'pog', 'co', 'ch', 'go'];
  const others = { root: ['rh', 'st', 'pn', 'it', 'cm'], hump: ['n', 'pn', 'it', 'cm'], supra: ['n', 'rh', 'pn', 'it', 'cm'], lobe: ['n', 'rh', 'st', 'pn', 'cm'], colum: ['n', 'rh', 'st', 'pn'], tipV: ['n', 'rh'], nose: ['n'],
    chin: ['n', 'pn', 'c', 'nk'], chinV: ['n', 'pn', 'c', 'nk'], fold: ['me', 'c', 'nk', 'pn'], under: ['me', 'c', 'nk', 'sm', 'pn'], neckB: ['me', 'sub', 'pn'], neckV: ['me', 'sub', 'pn'] };
  const near1 = { root: ['rh'], colum: ['pn'], chin: ['pog'], chinV: ['pog'], under: ['sm'], neckB: ['sub'], neckV: ['sub'] }; // grannar som får följa med en aning
  for (const [id, pulls] of Object.entries(F.pull)) for (const [k, [f, y]] of Object.entries(pulls)) for (const v of CONTROLS[k].slice(0, 2)) {
    const d = shift({ [k]: v }, id); near(d[0] * f + d[1] * y, v * share(k, v), 0.05, `${k} i ${id}`);
    for (const o of [...fixed, ...others[k]].filter((o) => !near1[k]?.includes(o))) near(Math.hypot(...shift({ [k]: v }, o)), 0, 0.01, `${k} flyttar ${o}:`);
  }
  const nose = (amt) => { const p = morphPoints(F, amt, pts); return { ...measureNose(p, 1, 1), nla: measure(p, 1, 1).nla }; }, was = nose({});
  near(nose({ hump: 3 }).hump - was.hump, 3, 0.02); near(nose({ hump: -3 }).hump - was.hump, -3, 0.02);
  assert.ok(nose({ tipV: 4 }).nla > was.nla + 5 && nose({ tipV: -3 }).nla < was.nla - 5, 'högre tipp ger större nasolabialvinkel');
  near(nose({ nose: 4 }).hump, was.hump, 0.3); // längden gör inte näsryggen krokig
});

test('näsor med annan form viker sig inte heller: puckel, platt, lång, uppåt och hängande', () => {
  const shapes = {
    puckel: { rh: [108, -7], st: [115.5, 11] }, platt: { pn: [113, 20], st: [108.5, 11], it: [112, 24.5], cm: [107, 28.5], rh: [100, -8] },
    lång: { pn: [128, 23], st: [120, 12], it: [126.5, 28], cm: [114, 30], rh: [108, -6] }, uppåt: { pn: [119, 15], st: [113, 7], it: [119, 20.5], cm: [110, 26] },
    hängande: { pn: [118, 27], st: [114.5, 16], it: [114.5, 31.5], cm: [108, 32.5] }, djup: { al: [87, 24], co: [89, -17], n: [96, -22] },
  }, keys = Object.keys(MORPH_TABS.nose.sliders), e = 0.05;
  let seed = 11; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const cases = keys.flatMap((k) => CONTROLS[k].slice(0, 2).map((v) => ({ [k]: v })));
  for (let i = 0; i < 40; i++) cases.push(Object.fromEntries([...keys, 'maxilla', 'rotU'].map((k) => [k, CONTROLS[k][rnd() < 0.5 ? 0 : 1]])));
  for (const [name, o] of Object.entries(shapes)) {
    const q = { ...pts, ...Object.fromEntries(Object.entries(o).map(([k, [x, y]]) => [k, { x, y }])) }, G = makeField(q, por, 1, faceLengthPx(q));
    for (const amt of cases) {
      const T = G.resolve(amt);
      for (let y = -55; y < 50; y += 2) for (let x = 75; x < 160; x += 2) {
        const o = T.map(x, y), a = T.map(x + e, y), b = T.map(x, y + e), det = ((a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)) / (e * e);
        assert.ok(det > 0.02, `${name}: vikning vid ${x},${y}: ${det.toFixed(3)} ${JSON.stringify(amt)}`);
      }
    }
  }
});

test('halsar med annan form viker sig inte: kort, lång, rundad, bakåtlutad och framåtlutad', () => {
  const shapes = {
    kort: { sm: [87.5, 67], pog: [86, 80], me: [77.5, 93.5], sub: [67, 102], c: [57, 113], nk: [50.5, 132] }, mycketKort: { pog: [80, 80], sm: [84, 67], me: [72, 92], sub: [65, 103], c: [58, 116], nk: [54, 136] },
    lång: { me: [86, 97], sub: [62, 103], c: [36, 108], nk: [32, 128] }, hängande: { me: [84, 95], sub: [70, 114], c: [50, 124], nk: [44, 144] }, framåt: { c: [48, 112], nk: [56, 132] }, bakåt: { c: [44, 116], nk: [28, 134] },
  }, keys = ['jaw', 'rot', 'lipL', ...Object.keys(MORPH_TABS.chin.sliders)], e = 0.05;
  let seed = 5; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const cases = keys.flatMap((k) => CONTROLS[k].slice(0, 2).map((v) => ({ [k]: v })));
  for (let i = 0; i < 40; i++) cases.push(Object.fromEntries(keys.map((k) => [k, CONTROLS[k][rnd() < 0.5 ? 0 : 1]])));
  let least = 1;
  for (const [name, o] of Object.entries(shapes)) {
    const q = { ...pts, ...Object.fromEntries(Object.entries(o).map(([k, [x, y]]) => [k, { x, y }])) }, G = makeField(q, por, 1, faceLengthPx(q));
    for (const amt of cases) {
      const T = G.resolve(amt);
      for (let y = 40; y < 185; y += 2.5) for (let x = -20; x < 150; x += 2.5) {
        const o = T.map(x, y), a = T.map(x + e, y), b = T.map(x, y + e), det = ((a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)) / (e * e); least = Math.min(least, det);
        assert.ok(det > 0.02, `${name}: vikning vid ${x},${y}: ${det.toFixed(3)} ${JSON.stringify(amt)}`);
      }
    }
  }
});

test('underkäken är isolerad: hakan följer helt, läppen till hälften, käkvinkel och överkäke står still', () => {
  for (const mm of [-8, 8]) {
    const amt = { jaw: mm, tight: 0 };
    for (const id of ['sm', 'pog', 'me']) near(shift(amt, id)[0], mm, 0.05, id);
    near(shift(amt, 'li')[0], mm * RATIO.lowerLip, 0.01); near(Math.hypot(...shift(amt, 'c')), 0, 0.01, 'halsvinkeln'); near(Math.hypot(...shift(amt, 'nk')), 0, 0.01, 'halsen');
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

test('halsen står still när underkäken går framåt, och vinkeln under hakan blir skarpare', () => {
  // Även med kort och rundad hals, där hakan ligger nära halsvinkeln.
  const short = { ...pts, sm: { x: 87.5, y: 67 }, pog: { x: 86, y: 80 }, me: { x: 77.5, y: 93.5 }, sub: { x: 67, y: 102 }, c: { x: 57, y: 113 }, nk: { x: 50.5, y: 132 } };
  for (const [p, neck] of [[pts, [[43, 126], [41, 142], [42.5, 162]]], [short, [[54, 119], [51.5, 128], [50, 142], [50, 162]]]]) {
    const G = makeField(p, por, 1, faceLengthPx(p)), angle = (amt) => measureJaw(morphPoints(G, amt, p), por, 1).neck;
    for (const amt of [{ jaw: 12 }, { rot: 8 }, { jaw: 12, rot: 8 }, { chin: 10 }, { jaw: -10 }, { rot: -8 }]) {
      const T = G.resolve({ ...amt, tight: 0 });
      for (const [x, y] of [...neck, [p.c.x, p.c.y]]) { const q = T.map(x, y); assert.ok(Math.hypot(q.x - x, q.y - y) < (amt.jaw < 0 || amt.rot < 0 ? 1.5 : 0.3), `${JSON.stringify(amt)} flyttar halsen vid ${x},${y}: ${(q.x - x).toFixed(2)}, ${(q.y - y).toFixed(2)}`); }
    }
    assert.ok(angle({ jaw: 12 }) < angle({}) - 4, 'skarpare framåt'); assert.ok(angle({ jaw: -8 }) > angle({}) + 3, 'öppnare bakåt');
    assert.ok(angle({ jaw: 12, neckB: 6, neckV: 4 }) < angle({ jaw: 12 }) - 5, 'reglaget skärper vinkeln');
  }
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
  const G = makeField(M, m(por), -1, U, sagging.map(m)), amt = { maxilla: 5, jaw: 7, rot: -4, chin: 3, chinV: 2, cheek: 3, angleV: 6, angleB: 2, neckB: 5, neckV: 3, under: -2, nose: -3, tipV: 4, hump: -2, supra: 1, lobe: 1, colum: -1, root: 2 };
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

test('käkarna vrids som ett stycke: överkäken kring samma punkt som underkäken', () => {
  const [sf, sy] = shift({ rotU: 6 }, 'sn'); assert.ok(sf < -0.6 && sf > -2 && sy < 0, `${sf}, ${sy}`);
  assert.ok(shift({ rotU: -6 }, 'sn')[0] > 0.6); assert.ok(Math.hypot(...shift({ rotU: 6 }, 'ls')) < 1.2, 'läppen står nästan still');
  still({ rotU: 6 }, ['n', 'co', 'ch', 'li', 'sm', 'pog', 'me', 'c', 'go']);
  // Hakan hamnar på samma ställe vare sig överkäken följer med eller inte.
  near(shift({ rot: 6, rotU: 6 }, 'pog')[0], shift({ rot: 6 }, 'pog')[0], 0.05);
  for (const [a, b] of Object.entries(TWIN)) assert.deepEqual(CONTROLS[a], CONTROLS[b]);
});
