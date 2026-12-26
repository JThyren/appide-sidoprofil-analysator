import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, invert, similarity, levelRotation, headPitch, dirOf, aheadOfLine, angleAt, measure, analyse, compare, faceLengthPx, RAD } from '../js/geometry.js';
import { makeField, displace } from '../js/morph.js';
import { DEMO_TRUTH } from '../js/demo.js';
import { explain, questions, posture, GROUPS } from '../js/text.js';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≉ ${b}`);
const P = Object.fromEntries(Object.entries(DEMO_TRUTH).map(([k, [x, y]]) => [k, { x, y }]));
const { por, or, ...pts } = P;
const mapAll = (o, f) => Object.fromEntries(Object.entries(o).map(([k, p]) => [k, f(p)]));
const mirror = (p) => ({ x: -p.x, y: p.y });

test('vågrätning ger exakt 0° åt båda hållen', () => {
  for (const d of [1, -1]) for (const tilt of [-25, -7, 0, 3, 18]) {
    const a = { x: 400, y: 500 }, b = { x: 400 + d * 200 * Math.cos(tilt * RAD), y: 500 - 200 * Math.sin(tilt * RAD) };
    near(headPitch(a, b), tilt); assert.equal(dirOf(a, b), d);
    const m = similarity(levelRotation(a, b), 1.3, a, { x: 10, y: 20 }), q = apply(m, b);
    near(q.y, 20); near(q.x, 10 + d * 260);
  }
});

test('invert är inversen', () => {
  const m = similarity(0.3, 2, { x: 5, y: 6 }, { x: 7, y: 8 }), p = { x: 11, y: -4 }, q = apply(invert(m), apply(m, p));
  near(q.x, p.x); near(q.y, p.y);
});

test('tecken: framför linjen är positivt oavsett riktning', () => {
  near(aheadOfLine({ x: 3, y: 5 }, { x: 0, y: 0 }, { x: 0, y: 10 }, 1), 3);
  near(aheadOfLine({ x: -3, y: 5 }, { x: 0, y: 0 }, { x: 0, y: 10 }, -1), 3);
  near(angleAt({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }), 90);
});

test('måtten är desamma för vänster- och högerprofil', () => {
  const a = measure(pts, 1, 1), b = measure(mapAll(pts, mirror), -1, 1);
  for (const k in a) near(a[k], b[k]);
  near(a.blPog, -3.5); near(a.tvlLs, 3.5); near(a.nose, 18.5); near(a.vector, -3);
});

test('bakåtlutat huvud flyttar hakan framåt i råbilden', () => {
  const t = (deg) => mapAll(pts, (p) => apply(similarity(-deg * RAD, 1, por, por), p));
  const a = analyse({ lvl: pts, raw: t(7), dir: 1, faceMm: null, pitch: 7 });
  assert.ok(a.postureShift > 8 && a.postureShift < 16, String(a.postureShift));
  assert.match(posture(a), /7° bakåt.*längre fram/);
});

test('egen skala ändrar mm men inte vinkeln', () => {
  const o = { lvl: pts, raw: pts, dir: 1, pitch: 0 }, a = analyse({ ...o, faceMm: 100 }), b = analyse({ ...o, faceMm: 125 });
  near(b.v.blPog / a.v.blPog, 1.25); near(a.v.nla, b.v.nla); near(a.mmPerPx * faceLengthPx(pts), 100);
});

test('jämförelsen säger bara utanför när osäkerheten tillåter', () => {
  assert.equal(compare(-3, 2, [-5, 0]), 'in'); assert.equal(compare(-6, 2, [-5, 0]), 'edge');
  assert.equal(compare(-8, 2, [-5, 0]), 'low'); assert.equal(compare(4, 2, [-5, 0]), 'high');
});

test('negativ orbital vector varnar på Barcelona Line, men bara när ögat är kontrollerat', () => {
  const o = { lvl: pts, raw: pts, dir: 1, faceMm: 117, pitch: 0 };
  const a = analyse(o); assert.equal(a.vector, 'negative'); assert.equal(explain('bl', a).warn.length, 1); assert.ok(questions([{ side: 'right', a }], {}).some((q) => q.id === 'vector'));
  const b = analyse({ ...o, eyeChecked: false }); assert.equal(b.vector, 'unknown'); assert.equal(explain('bl', b).warn.length, 0); assert.ok(!questions([{ side: 'right', a: b }], {}).some((q) => q.id === 'vector'));
  for (const g in GROUPS) for (const x of [a, b]) assert.ok(explain(g, x).lead);
});

test('E-line varnar för framträdande näsa och framåtlutade läppar', () => {
  const o = { raw: pts, dir: 1, faceMm: 107, pitch: 0 }, shift = (k, dx) => ({ ...pts, [k]: { x: pts[k].x + dx, y: pts[k].y } });
  assert.ok(analyse({ ...o, lvl: shift('pn', 8) }).eBiasNose); assert.ok(!analyse({ ...o, lvl: pts }).eBiasNose);
  assert.ok(analyse({ ...o, lvl: shift('ls', 5) }).eBiasLips);
});

test('reglagen låser övre ansiktet och varandra', () => {
  for (const d of [1, -1]) {
    const f = d > 0 ? (p) => p : mirror, p = mapAll(pts, f), U = faceLengthPx(pts), F = makeField(p, f(por), d, U);
    const go = (amt, q) => d * (displace(F, { upper: 0, jaw: 0, fold: 0, ...amt }, q).x - q.x);
    for (const amt of [{ upper: 6 }, { jaw: 10 }, { fold: 4 }]) for (const k of ['n', 'pn', 'cm', 'sn', 'co', 'ch']) near(go(amt, p[k]), 0);
    near(go({ nose: 5 }, p.pn), 5); for (const k of ['n', 'sn', 'co', 'ch', 'ls', 'li', 'pog']) near(go({ nose: 6 }, p[k]), 0);
    near(go({ upper: 5 }, p.ls), 5); near(go({ upper: 5 }, p.li), 0); near(go({ upper: 5 }, p.pog), 0);
    near(go({ jaw: 8 }, p.pog), 8); near(go({ jaw: 8 }, p.sm), 8); near(go({ jaw: 8 }, p.li), 8); near(go({ jaw: 8 }, p.ls), 0);
    near(go({ fold: 3 }, p.sm), -3); near(go({ fold: 3 }, p.pog), 0); near(go({ fold: 3 }, p.li), 0);
  }
});

test('förvrängningen viker sig aldrig, ens med alla reglage i botten', () => {
  const F = makeField(pts, por, 1, faceLengthPx(pts));
  for (const u of [-7, 7]) for (const j of [-11, 11]) for (const v of [-4.5, 4.5]) for (const s of [-7, 7]) for (let y = -40; y < 160; y += 2) {
    let last = -Infinity;
    for (let x = -100; x < 260; x += 1) { const q = displace(F, { nose: s, upper: u, jaw: j, fold: v }, { x, y }).x; assert.ok(q > last, `vikning vid ${x},${y}`); last = q; }
  }
});
