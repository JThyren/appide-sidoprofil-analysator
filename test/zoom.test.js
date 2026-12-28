import test from 'node:test';
import assert from 'node:assert/strict';
import { Zoom, soft } from '../js/zoom.js';

const near = (a, b, e = 1e-6, msg = '') => assert.ok(Math.abs(a - b) <= e, `${msg} ${a} ≉ ${b}`);
// Rörelserna drivs för hand: varje steg är en ritad bild.
let queue = [], clock = 0;
globalThis.requestAnimationFrame = (f) => queue.push(f); globalThis.cancelAnimationFrame = () => { queue = []; };
const run = (n = 400) => { for (let i = 0; i < n && queue.length; i++) { const f = queue; queue = []; clock += 16; f.forEach((g) => g(clock)); } return !queue.length; };
const port = { w: 400, h: 200 }, rect = { x: 50, y: 0, w: 100, h: 100 }, box = { x: 0, y: -50, w: 200, h: 200 };
const make = (...more) => { const z = new Zoom(() => {}); z.fit(port, rect, ...more); return z; };
const at = (z, p) => ({ x: (p.x - z.x) / z.s, y: (p.y - z.y) / z.s });

test('utgångsläget visar det valda utsnittet mitt i ytan', () => {
  const z = make(box); near(z.s, 2); near(z.x, 200 - 100 * 2); near(z.y, 100 - 50 * 2); assert.equal(z.away, false);
});

test('nyp zoomar kring fingrarna, och punkten mellan dem följer med', () => {
  const z = make(box), was = at(z, { x: 180, y: 90 });
  z.grab({ x: 160, y: 90 }, { x: 200, y: 90 }); z.follow({ x: 130, y: 100 }, { x: 250, y: 100 });
  near(z.s, 6); const now = at(z, { x: 190, y: 100 }); near(now.x, was.x, 1e-6); near(now.y, was.y, 1e-6); assert.ok(z.away);
});

test('bilden går att dra inom kanten, trögt utanför, och studsar tillbaka', () => {
  const z = make(box); z.by({ x: 200, y: 100 }, 2); const l = z.limits();
  z.grab({ x: 200, y: 100 }, null, 0); z.follow({ x: 240, y: 100 }, null, 16); near(z.x, 200 - 100 * 4 + 40);
  z.follow({ x: 3000, y: 100 }, null, 32); assert.ok(z.x > l.x[1] && z.x < l.x[1] + port.w, 'trögt');
  z.release(500); assert.ok(run(), 'rörelsen tar slut'); near(z.x, l.x[1], 0.5);
});

test('ett svep glider vidare och stannar innanför kanten', () => {
  const z = make(box); z.by({ x: 200, y: 100 }, 4); const x0 = z.x;
  z.grab({ x: 200, y: 100 }, null, 0); for (let i = 1; i <= 5; i++) z.follow({ x: 200 - 6 * i, y: 100 }, null, i * 16);
  const dropped = z.x; z.release(82); assert.ok(run()); assert.ok(z.x < dropped - 40, `${x0} ${dropped} → ${z.x}`); assert.ok(z.x >= z.limits().x[0] - 0.5);
  const y = z.x; z.grab({ x: 200, y: 100 }, null, 1000); z.follow({ x: 190, y: 100 }, null, 1016); z.release(1400); run(); near(z.x, y - 10, 0.5); // höll stilla före släppet
});

test('för mycket in eller ut fjädrar tillbaka', () => {
  const z = make(box), pinch = (from, to) => { z.grab({ x: 200 - from, y: 100 }, { x: 200 + from, y: 100 }); z.follow({ x: 200 - to, y: 100 }, { x: 200 + to, y: 100 }, 16); };
  pinch(100, 20); assert.ok(z.s < z.min && z.s > z.min * 0.3); z.release(20); run(); near(z.s, z.min); assert.equal(z.away, false);
  pinch(5, 190); assert.ok(z.s > z.max); z.release(20); run(); near(z.s, z.max);
});

test('dubbeltryck zoomar in mot punkten och nästa går tillbaka', () => {
  const z = make(box), p = { x: 230, y: 120 }, was = at(z, p);
  z.double(p); run(); near(z.s, 5); near(at(z, p).x, was.x, 1e-6); near(at(z, p).y, was.y, 1e-6); z.double(p); run(); assert.equal(z.away, false);
});

test('en hög bild börjar i full bredd och går att zooma ut till hela', () => {
  const z = new Zoom(() => {}), page = { x: 0, y: 0, w: 100, h: 300 }; z.fit({ w: 100, h: 150 }, { x: 0, y: 0, w: 100, h: 150 }, page, true);
  near(z.s, 1); near(z.y, 0); near(z.min, 0.5); z.shift(0, -500); near(z.y, -150); z.by({ x: 50, y: 75 }, 0.1); near(z.s, 0.5); near(z.x, 25); near(z.y, 0);
});

test('motståndet börjar mjukt och når aldrig förbi ytan', () => {
  near(soft(5, [0, 10], 100), 5); near(soft(11, [0, 10], 100), 10.55, 0.01); assert.ok(soft(1e6, [0, 10], 100) < 110 && soft(-1e6, [0, 10], 100) > -100);
});
