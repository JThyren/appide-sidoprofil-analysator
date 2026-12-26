import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse } from '../js/geometry.js';
import { DEMO_TRUTH } from '../js/demo.js';
import { SIDE, SIDES, other, moved, sameAmt, diffSides } from '../js/sides.js';
import { questions, sidesText, changesText, DIFF_KEYS, FULL, CHANGE_KEYS, changeKeys, MORPH_SHORT } from '../js/text.js';
import { stepText, layoutCard, amtText, changeRows, SAME } from '../js/card.js';
import { pdfDoc } from '../js/pdf.js';
import { START } from '../js/morph.js';

const { por, or, ...truth } = DEMO_TRUTH;
// shift: hur många mm punkterna flyttas framåt.
const side = (name, shift = {}, extra = {}) => {
  const d = SIDE[name].dir, pts = Object.fromEntries(Object.entries(truth).map(([k, [x, y]]) => [k, { x: d * (x + (shift[k] || 0)), y }]));
  return analyse({ lvl: pts, raw: pts, dir: d, faceMm: 117, pitch: 0, ...extra });
};
const get = (list, key) => list.find((q) => q.key === key);

test('lika sidor ger ingen skillnad, trots att bilderna är spegelvända', () => {
  const d = diffSides(side('right'), side('left'), DIFF_KEYS);
  assert.equal(d.length, DIFF_KEYS.length);
  for (const q of d) { assert.ok(Math.abs(q.diff) < 1e-9, q.key); assert.equal(q.clear, false); }
  assert.match(sidesText(d), /Ingen skillnad/);
});

test('skillnaden får rätt tecken och räknas bara när den är större än osäkerheten', () => {
  const d = diffSides(side('right'), side('left', { ch: -6, pog: -2 }), DIFF_KEYS), v = get(d, 'vector'), p = get(d, 'blPog');
  assert.ok(v.diff > 5 && v.clear); assert.ok(p.diff > 1 && !p.clear);
  assert.ok(v.err > side('right').err.vector); // två foton är osäkrare än ett
  assert.match(sidesText(d), /kinden mot hornhinnan \(7 mm längre fram på höger sida\)/); // −3 mot −10, som värdena visas
  assert.equal(v.diff, Math.round(v.right) - Math.round(v.left));
  assert.match(sidesText(diffSides(side('right', { ch: -6 }), side('left'), DIFF_KEYS)), /på vänster sida/);
});

test('orbital vector jämförs inte om ena sidan saknar punkterna', () => {
  assert.equal(get(diffSides(side('right'), side('left', {}, { eyeChecked: false }), DIFF_KEYS), 'vector'), undefined);
});

test('ändringar jämförs mellan sidorna', () => {
  const none = { ...START }, jaw = { ...none, jaw: 3 }, two = (a, b) => changesText([{ side: 'right', amt: a }, { side: 'left', amt: b }]).lead;
  assert.equal(moved(none), false); assert.equal(moved({ ...none, fold: -0.5 }), true); assert.equal(sameAmt(jaw, { ...jaw }), true);
  assert.match(two(none, none), /inte ändrat något/); assert.match(two(none, jaw), /bara ändrat vänster/);
  assert.match(two(jaw, jaw), /samma ändringar/); assert.match(two(jaw, { ...none, jaw: 5 }), /olika mycket/);
  assert.match(changesText([{ side: 'left', amt: jaw }]).lead, /vänster sida/);
  assert.equal(stepText('blPog', -3.6, 1.4), '−4 → +1 mm'); assert.equal(stepText('nla', 100.2, 100.4), '100°'); assert.equal(amtText(-0.5), '−0,5 mm');
  assert.deepEqual(SIDES.map(other), ['left', 'right']);
});

test('frågor slås ihop, och en fråga som bara gäller ena sidan säger vilken', () => {
  const a = side('right'), b = side('left', { ch: 8 }), ids = (q) => q.map((x) => x.id);
  const q = questions([{ side: 'right', a }, { side: 'left', a: b }], {}, diffSides(a, b, DIFF_KEYS));
  assert.equal(new Set(ids(q)).size, q.length);
  assert.match(q.find((x) => x.id === 'vector').text, /Gäller höger sida/); assert.ok(ids(q).includes('asym'));
  const same = questions([{ side: 'right', a }, { side: 'left', a: side('left') }], {});
  assert.ok(!same.some((x) => /Gäller/.test(x.text))); assert.ok(!ids(same).includes('asym'));
  assert.ok(ids(questions([{ side: 'right', a }], { asym: true })).includes('asym'));
});

const card = (sides, more = {}) => ({ diffs: [], questions: ['En fråga?'], notes: '', date: '2026-01-01', changed: false, ...more, sides });
const entry = (name) => { const a = side(name); return { side: name, a, amt: { ...START, jaw: 2 }, from: a.v, after: a.v }; };
function draw(c) {
  const seen = [[]], doc = { ...pdfDoc(), text(s) { seen.at(-1).push(s); }, line() {}, image() {}, page() { seen.push([]); } };
  layoutCard(doc, c); return seen;
}

test('kortet visar båda sidorna, och ändringarna på en egen sida', () => {
  const sides = [entry('right'), entry('left')], diffs = diffSides(sides[0].a, sides[1].a, Object.keys(sides[0].a.v));
  const [one, ...none] = draw(card(sides, { diffs })); assert.equal(none.length, 0);
  for (const t of ['Höger sida', 'Vänster sida', 'Skillnad']) assert.ok(one.includes(t), t);
  const pages = draw(card(sides, { diffs, changed: true })), last = pages.at(-1);
  assert.equal(pages.length, 2); assert.equal(last.filter((t) => t === '+2 mm').length, 2);
  for (const k of CHANGE_KEYS) assert.ok(last.includes(FULL[k]), k);
  assert.ok(!draw(card([entry('left')]))[0].includes('Skillnad'));
});

test('text som inte får plats fortsätter på nästa sida', () => {
  const notes = Array.from({ length: 90 }, (_, i) => `rad${i}`).join('\n'), pages = draw(card([entry('right')], { notes }));
  assert.ok(pages.length > 1); assert.ok(pages.flat().includes('rad89'));
});

test('PDF:en får en sida per page() och giltiga hänvisningar', async () => {
  const d = pdfDoc(); d.text('ett', 10, 10, 10); d.page(); d.text('två', 10, 10, 10);
  const s = Buffer.from(await d.blob('t').arrayBuffer()).toString('latin1');
  assert.match(s, /\/Count 2/);
  const at = +s.match(/startxref\n(\d+)/)[1], offs = [...s.slice(at).matchAll(/^(\d{10}) 00000 n/gm)].map((m) => +m[1]);
  offs.forEach((o, i) => assert.ok(s.startsWith(`${i + 1} 0 obj`, o)));
  for (const m of s.match(/\/Kids \[(.*?)\]/)[1].matchAll(/(\d+) 0 R/g)) assert.match(s.slice(offs[m[1] - 1], offs[m[1] - 1] + 40), /\/Type \/Page /);
});

test('hudens stramhet räknas inte som en ändring, och bara använda reglage listas', () => {
  assert.equal(moved({ ...START, tight: 20 }), false);
  const rows = changeRows([{ amt: { ...START, jaw: 4, rot: -2 } }, { amt: { ...START, angleV: 3 } }]);
  assert.deepEqual(rows, [['Underkäke', ['+4 mm', SAME]], ['Underkäkens vridning', ['−2°', SAME]], ['Käkvinkel nedåt', [SAME, '+3 mm']]]);
  const from = { ...side('right').v, gonial: 125, throat: 45 };
  assert.deepEqual(changeKeys([{ from, after: from }]), CHANGE_KEYS);
  assert.deepEqual(changeKeys([{ from, after: { ...from, gonial: 118 } }]), [...CHANGE_KEYS, 'gonial']);
  assert.equal(stepText('gonial', 125, 118), '125 → 118°');
});

test('alla reglage samtidigt får plats på kortet', () => {
  const amt = Object.fromEntries(Object.keys(START).map((k) => [k, 2]));
  const sides = [entry('right'), entry('left')].map((s) => ({ ...s, amt, from: { ...s.a.v, gonial: 125, throat: 45 }, after: { ...s.a.v, gonial: 118, throat: 50 } }));
  const low = [], doc = { ...pdfDoc(), text(s, x, y) { low.push(y); }, line() {}, image() {}, page() {} };
  layoutCard(doc, card(sides, { changed: true }));
  assert.ok(Math.max(...low) < doc.height - 10);
  const text = draw(card(sides, { changed: true })).flat();
  for (const k in MORPH_SHORT) assert.ok(text.includes(MORPH_SHORT[k]), k);
  const last = draw(card(sides, { changed: true })).at(-1); assert.ok(last.includes('Höger') && last.includes('Vänster'));
  assert.ok(text.includes(FULL.gonial) && text.includes(FULL.throat));
});
