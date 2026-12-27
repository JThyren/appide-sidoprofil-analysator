import test from 'node:test';
import assert from 'node:assert/strict';
import { measure, faceLengthPx, angleAt, REF } from '../js/geometry.js';
import { refZones } from '../js/overlay.js';
import { DEMO_TRUTH } from '../js/demo.js';
import { GROUPS, LINE_INFO, LINE_KEYS, REF_KEYS, REF_NAMES, refWords, valueWords } from '../js/text.js';
import { layoutShot, BIG } from '../js/shot.js';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≉ ${b}`);
const P = Object.fromEntries(Object.entries(DEMO_TRUTH).map(([k, [x, y]]) => [k, { x, y }]));

test('riktvärdesfälten ligger exakt mellan riktvärdets gränser, åt båda håll', () => {
  for (const dir of [1, -1]) {
    const p = Object.fromEntries(Object.entries(P).map(([k, q]) => [k, { x: dir * q.x, y: q.y }])), mmPerPx = 117 / faceLengthPx(p), a = { dir, mmPerPx };
    const point = { tvlLs: 'ls', tvlLi: 'li', tvlPog: 'pog', eLs: 'ls', eLi: 'li' };
    for (const group of ['tvl', 'eline']) for (const { key, pts } of refZones(p, a, group)) {
      const got = pts.map((q) => (key === 'tvlPog' ? dir * (q.x - p.sn.x) * mmPerPx : measure({ ...p, [point[key]]: q }, dir, mmPerPx)[key]));
      near(Math.min(...got), REF[key][0]); near(Math.max(...got), REF[key][1]);
    }
    const [{ pts }] = refZones(p, a, 'nla'); near(angleAt(p.sn, p.cm, pts[1]), REF.nla[0], 1e-6); near(angleAt(p.sn, p.cm, pts.at(-1)), REF.nla[1], 1e-6);
    // Fältet ligger på läppens sida av näspelaren.
    assert.ok(pts[1].y > p.sn.y);
    assert.deepEqual(refZones(p, a, 'bl'), []); assert.deepEqual(refZones(p, a, 'vector'), []);
  }
});

test('riktvärden i ord säger bakom och framför i stället för minus och plus', () => {
  assert.equal(refWords('eLs'), '2–6 mm bakom linjen'); assert.equal(refWords('eLi'), '0–4 mm bakom linjen');
  assert.equal(refWords('tvlLs'), '2–5 mm framför linjen'); assert.equal(refWords('tvlLi'), 'från 1 mm bakom till 3 mm framför linjen');
  assert.equal(refWords('nla'), '97–114°'); assert.equal(refWords('nose'), '15–19 mm'); assert.equal(refWords('blPog'), '');
  assert.equal(valueWords('eLs', -4.2), '4 mm bakom'); assert.equal(valueWords('eLi', 0.3), 'på linjen'); assert.equal(valueWords('tvlLs', 3), '3 mm framför'); assert.equal(valueWords('nla', 101), '101°');
  for (const g in GROUPS) { assert.ok(LINE_INFO[g].lead && LINE_INFO[g].text.length, g); for (const k of REF_KEYS[g]) { assert.ok(REF_NAMES[k], k); assert.ok(LINE_KEYS[g].includes(k), k); } }
});

test('den stora bilden: höjden räcker till allt och inget hamnar utanför', () => {
  const seen = [], d = { measure: (s, size) => String(s).length * size * 0.52, text: (s, x, y, size) => seen.push([String(s), x, y, String(s).length * size * 0.52]), line() {}, image: (i, x, y, w, h) => seen.push(['bild', x, y + h, w]) };
  const c = (n) => ({ title: 'Vänster sida med ändringar', date: '2026-12-27 (exempel)', image: {}, original: {}, foot: ['Fotnot '.repeat(30)],
    changes: Array.from({ length: n }, (_, i) => [`Infraorbitalt implantat ${i}`, '+5,5 mm']), measures: Array.from({ length: n }, (_, i) => (i ? { name: 'Näsans längd från näsbasen', from: '+21 mm', to: '+15 mm', diff: '−6 mm', ref: '97 till 114°' } : { name: 'Hakan mot mittlinjen', text: '2 mm åt vänster till 5 mm åt vänster' })) });
  for (const n of [0, 1, 12]) {
    seen.length = 0; const h = layoutShot(d, c(n)); assert.ok(h > BIG.h);
    for (const [s, x, y, w] of seen) { assert.ok(y <= h, `${s}: ${y} > ${h}`); assert.ok(x >= 0 && x + w <= BIG.w + 0.5, `${s}: ${x} + ${w}`); }
  }
});
