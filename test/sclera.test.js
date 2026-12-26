import test from 'node:test';
import assert from 'node:assert/strict';
import { compareSclera, scleraIn } from '../js/sclera.js';
import { similarity, apply, RAD } from '../js/geometry.js';
import { scleraText } from '../js/text.js';

// Öra–ögonhåla 75 mm, 6 px/mm. pitch > 0 = bakåt.
const shot = (pitch, show, d = 1, k = 6) => {
  const m = similarity(-d * pitch * RAD, k, { x: 0, y: 0 }, { x: 900, y: 900 }), P = (x, y) => apply(m, { x: d * x, y });
  return { por: P(0, 0), or: P(75, 0), iris: P(80, -12 - show), lid: P(80, -12) };
};
const kind = (a, b) => compareSclera(a, b, 75).kind;

test('måttet påverkas inte av lutning, riktning eller bildstorlek', () => {
  for (const d of [1, -1]) for (const p of [-15, 0, 8]) for (const k of [6, 12]) {
    const r = scleraIn(shot(p, 2, d, k), 75);
    assert.ok(Math.abs(r.show - 2) < 1e-6); assert.ok(Math.abs(r.pitch - p) < 1e-6);
  }
});
test('skiljer hållning från kvarstående undervita', () => {
  assert.equal(kind(shot(-10, 2.5), shot(0, 0)), 'posture');
  assert.equal(kind(shot(-10, 3), shot(1, 1.6)), 'persists');
  assert.equal(kind(shot(0, 2), shot(0, 0)), 'gaze');
  assert.equal(kind(shot(-10, 0.2), shot(0, 0)), 'none');
  assert.equal(kind(shot(-10, 2), shot(0, 0.8)), 'unclear');
  assert.equal(kind(shot(-10, 2), shot(-8, 2)), 'notlevel');
  assert.equal(kind(shot(-10, 2, 1, 1), shot(0, 0, 1, 1)), 'unclear');
  assert.equal(kind({}, shot(0, 0)), 'missing');
});
test('kortet får en notis bara när jämförelsen säger något', () => {
  const t = (a, b, v) => scleraText(compareSclera(a, b, 75), v);
  assert.ok(t(shot(-10, 2.5), shot(0, 0), 'negative').card);
  assert.match(t(shot(-5, 2), shot(0, 2), 'negative').body, /negativa orbital vector/);
  assert.match(t(shot(-5, 2), shot(0, 2), 'neutral').body, /andra orsaker/);
  assert.equal(t(shot(0, 0), shot(0, 0), 'negative').card, false);
  assert.equal(scleraText({ kind: 'missing' }, 'negative'), null);
});
