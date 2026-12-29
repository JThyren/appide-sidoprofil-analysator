import test from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../js/relief.js';
import { START, RATIO } from '../js/morph.js';
import { FRONT_TABS, FRONT_POINTS } from '../js/text.js';

const near = (a, b, e, msg = '') => assert.ok(Math.abs(a - b) <= e, `${msg} ${a} ≉ ${b}`);
// Genomsnittligt ansikte i mm, med origo mellan pupillerna.
const FOUR = { eR: { x: -31.5, y: 0 }, eL: { x: 31.5, y: 0 }, st: { x: 0, y: 65 }, me: { x: 0, y: 109 } };
const P = { ...FOUR, ...F.suggestFront(FOUR) }, face = F.makeFace(P);
const amt = (o) => ({ ...F.still(), ...o });
const both = (k, v) => ({ [`${k}R`]: v, [`${k}L`]: v });
const TOP = { dir: [0, 0.6], hard: 0.6 };
const gain = (o, x, y, light = null) => face.sample(face.gainMap(face.mover(amt(o)), light), x, y);

test('de fyra första punkterna ger ett symmetriskt förslag, även när huvudet lutar', () => {
  for (const k of ['ck', 'zy', 'go', 'jb', 'mo']) { near(P[`${k}R`].x, -P[`${k}L`].x, 1e-9); assert.ok(P[`${k}R`].x < 0); }
  assert.ok(P.sn.y < P.st.y && P.st.y < P.sm.y && P.sm.y < P.me.y);
  const turn = ({ x, y }) => ({ x: 300 + 4 * (x * Math.cos(0.2) - y * Math.sin(0.2)), y: 400 + 4 * (x * Math.sin(0.2) + y * Math.cos(0.2)) });
  const tilted = F.suggestFront(Object.fromEntries(Object.entries(FOUR).map(([k, q]) => [k, turn(q)])));
  for (const k in tilted) { const q = turn(P[k]); near(tilted[k].x, q.x, 1e-6, k); near(tilted[k].y, q.y, 1e-6, k); }
  assert.ok(F.usable(FOUR)); assert.ok(!F.usable({ ...FOUR, me: { x: 0, y: 40 } }));
});

test('utan ändring är bilden orörd', () => {
  const m = face.mover(F.still()); assert.equal(m.any, false);
  for (const v of face.gainMap(m, null)) near(v, 1, 1e-6);
});

test('bilden viker sig aldrig, inte ens med alla reglage i ändlägena', () => {
  const ends = [0, 1].map((i) => Object.fromEntries(F.KEYS.map((k) => [k, F.limitOf(k)[i]])));
  const cases = [...ends, ...F.KEYS.flatMap((k) => [0, 1].map((i) => ({ [k]: F.limitOf(k)[i] })))];
  for (let n = 0; n < 40; n++) cases.push(Object.fromEntries(F.KEYS.map((k, i) => [k, F.limitOf(k)[(n * 7 + i * i * 3 + ((n >> (i % 5)) & 1)) % 2]])));
  for (const c of cases) {
    const m = face.mover(amt(c)), h = 0.5;
    for (let y = -90; y < 170; y += 4) for (let x = -96; x < 96; x += 4) {
      const a = m.go(x, y), b = m.go(x + h, y), d = m.go(x, y + h), det = ((b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x)) / (h * h);
      assert.ok(det > 0.05, `viker sig vid ${x}, ${y}: ${det} ${JSON.stringify(c)}`);
    }
  }
});

test('ögonen står still och varje reglage når sin punkt', () => {
  for (const k of F.KEYS) for (const v of F.limitOf(k).slice(0, 2)) for (const e of ['eR', 'eL']) { const q = face.move(amt({ [k]: v }), P[e]); near(Math.hypot(q.x - P[e].x, q.y - P[e].y), 0, 0.01, `${k} flyttar ${e}`); }
  near(face.move(amt({ angleWL: 10 }), P.goL).x - P.goL.x, 10 * RATIO.angle, 0.3); near(face.move(amt({ angleWL: 10 }), P.goR).x, P.goR.x, 1e-6);
  near(face.move(amt({ angleWR: 10 }), P.goR).x - P.goR.x, -10 * RATIO.angle, 0.3);
  near(face.move(amt({ shift: 5 }), P.me).x, 5, 0.05); near(face.move(amt({ chinV: 5 }), P.me).y - P.me.y, 5 * RATIO.chinV, 0.3);
  near(face.mover(amt({ jaw: 8 })).go(0, P.sm.y + 14).z, 8, 0.05); near(face.mover(amt({ jaw: 8 })).go(0, P.sn.y).z, 0, 0.01);
});

test('en framflyttad käke syns nästan bara som ljus och skugga', () => {
  const m = face.move(amt({ jaw: 10 }), P.me); assert.ok(Math.hypot(m.x - P.me.x, m.y - P.me.y) < 1.2);
  face.own = TOP;
  assert.ok(gain({ jaw: 10 }, 0, P.sm.y - 4) > 1.04, 'hakans ovansida vänds mot ljuset');
  assert.ok(gain({ jaw: -10 }, 0, P.sm.y - 4) < 0.97, 'och bort från det när käken går bakåt');
  assert.ok(gain(both('cheek', 8), P.ckL.x, P.ckL.y + 13) < 0.97, 'skugga under kindbenet');
  assert.ok(gain(both('cheek', 8), P.ckL.x, P.ckL.y - 8) > 1.02, 'högdager på kindbenet');
  near(gain({ jaw: 10 }, 0, -40), 1, 0.01, 'pannan');
});

test('ljuset går att flytta utan att formen ändras', () => {
  face.own = TOP; const right = { dir: [0.7, 0.2], hard: 0.6 };
  assert.ok(gain({}, 40, 40, right) > gain({}, -40, 40, right) + 0.1, 'sidan mot ljuset blir ljusare');
  near(gain({}, 0, 40, TOP), 1, 1e-6);
});

test('ljusets riktning går att läsa ur en bild', () => {
  // Ljusheten räknas här för sig, som en vanlig matt yta, på reliefens djup.
  for (const [dx, dy] of [[0.5, 0.2], [-0.4, 0.4], [0, 0.6]]) {
    const L = [dx, -dy, Math.sqrt(1 - dx * dx - dy * dy)], z = (x, y) => face.depth(x, y)[0];
    const lum = (x, y) => { const a = (z(x + 1.6, y) - z(x - 1.6, y)) / 3.2, b = (z(x, y + 1.6) - z(x, y - 1.6)) / 3.2, n = Math.hypot(a, b, 1); return 0.2 + 0.5 * Math.max(0, (-a * L[0] - b * L[1] + L[2]) / n); };
    const { dir } = face.readLight(lum); near(dir[0], dx, 0.25, 'x'); near(dir[1], dy, 0.3, 'y');
  }
});

test('bakgrund och hår ljussätts inte', () => {
  const own = F.makeFace(P); own.own = TOP;
  own.readSkin((x, y) => (y < -38 ? [60, 30, 30] : Math.abs(x) > 50 ? [200, 200, 205] : [215, 160, 130]));
  const g = own.gainMap(own.mover(F.still()), { dir: [0.8, 0], hard: 0.8 });
  near(own.sample(g, 57, 30), 1, 0.02, 'bakgrund'); near(own.sample(g, 0, -48), 1, 0.02, 'hår'); assert.ok(Math.abs(own.sample(g, 35, 45) - 1) > 0.03, 'kinden');
});

test('ändringarna från sidobilderna följer med', () => {
  const R = { ...START, jaw: 6, chin: 4, angleV: 5, cheek: 3 }, a = F.fromSide({ right: R });
  assert.deepEqual([a.jaw, a.chin, a.angleDR, a.angleDL, a.infraR], [6, 4, 5, 5, 3]);
  const b = F.fromSide({ right: R, left: { ...START, jaw: 2 } }); assert.deepEqual([b.jaw, b.angleDR, b.angleDL], [4, 5, 0]);
  assert.equal(F.fromSide({ right: R, left: START }).jaw, 6, 'en orörd sida halverar inte ändringen');
  assert.ok(F.fromSide({ right: { ...START, rot: 6 } }).chin > 3); assert.equal(F.fromSide({ right: { ...START, rotU: 6 } }).maxilla, -2); assert.deepEqual(F.fromSide({}), F.still());
});

test('varje reglage och punkt har text', () => {
  const inTabs = Object.values(FRONT_TABS).flatMap((t) => Object.keys(t.sliders)); assert.deepEqual([...inTabs].sort(), Object.keys(F.LIMITS).sort());
  for (const id of [...F.FIRST, ...F.REST]) assert.ok(FRONT_POINTS[id] || FRONT_POINTS[id.slice(0, -1)], id);
  for (const [id, o] of Object.entries(face.pull)) { assert.ok(face.points[id], id); for (const k in o) assert.ok(F.KEYS.includes(k), k); }
});
