import test from 'node:test';
import assert from 'node:assert/strict';
import { demoHead, DEMO_SHIFT } from '../js/head-demo.js';
import * as H from '../js/head.js';
import { weld, normals } from '../js/mesh.js';
import { asymText, questions, SLIDERS3, MEASURES3, MARKS3 } from '../js/text.js';
import { layoutCard, asymCell } from '../js/card.js';
import { pdfDoc } from '../js/pdf.js';

const demo = demoHead(160, 180), rep = weld(demo.pos), dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const turned = (yaw, pitch) => { const a = (yaw * Math.PI) / 180, b = (pitch * Math.PI) / 180; return H.chain({ r: [[1, 0, 0], [0, Math.cos(b), -Math.sin(b)], [0, Math.sin(b), Math.cos(b)]], t: [0, 0, 0] }, { r: [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]], t: [40, -300, 15] }); };
// Samma steg som appen: leta upp ansiktet, föreslå punkter, passa in.
function fit(pos) {
  const h = H.findFace(pos, demo.idx)[0], tip = H.move({ r: h.r, t: [0, 0, 0] }, h.tip), front = { r: h.r, t: tip.map((v) => -v) }, sg = H.suggest(H.moveAll(front, pos), demo.idx);
  const T = H.chain(front, H.align(sg.marks, sg.plane && H.planeOf(sg.T)));
  return { sg, T, marks: Object.fromEntries(Object.entries(sg.marks).map(([k, p]) => [k, H.move(T, H.back(front, p))])) };
}
const known = { ...demo.truth, porR: [-76, 0, 0], porL: [76, 0, 0], orR: [-31, 0, 74], orL: [31, 0, 74], coR: [-31, 14, 81], coL: [31, 14, 81], chR: [-30, -5, 80], chL: [30, -5, 80], zyR: [-53, -8, 65], zyL: [53, -8, 65], goR: [-60, -60, 14], goL: [60, -60, 14] };

test('transformer går att vända och sätta ihop', () => {
  const A = turned(35, 12), B = turned(-80, 5), p = [3, -7, 11];
  assert.ok(dist(H.back(A, H.move(A, p)), p) < 1e-9); assert.ok(dist(H.move(H.chain(A, B), p), H.move(B, H.move(A, p))) < 1e-9);
});

test('enheten gissas från storleken', () => { assert.deepEqual([0.3, 30, 300].map(H.unitScale), [1000, 10, 1]); });

test('ansiktet hittas i en vriden modell och punkterna hamnar rätt', () => {
  for (const [yaw, pitch] of [[0, 0], [140, 8], [-65, -10]]) {
    const R = turned(yaw, pitch), pos = H.moveAll(R, demo.pos), { sg } = fit(pos);
    assert.ok(sg.read && sg.plane, `${yaw}`);
    const h = H.findFace(pos, demo.idx)[0], tip = H.move({ r: h.r, t: [0, 0, 0] }, h.tip), front = { r: h.r, t: tip.map((v) => -v) };
    // Näsrotens svacka är nästan plan i höjdled, så där är det djupet som ska stämma.
    const n = H.back(R, H.back(front, sg.marks.n)); assert.ok(Math.abs(n[2] - demo.truth.n[2]) < 1.5, `n vid ${yaw}°: djup ${n[2]}`);
    for (const [id, tol] of [['n', 6], ['pn', 3], ['sn', 4], ['ls', 4], ['pog', 5]]) { const p = H.back(R, H.back(front, sg.marks[id])); assert.ok(dist(p, demo.truth[id]) < tol, `${id} vid ${yaw}°: ${p.map(Math.round)} mot ${demo.truth[id]}`); }
  }
});

test('mittlinjen följer övre ansiktet, så den sneda hakan syns', () => {
  const { marks } = fit(H.moveAll(turned(20, 5), demo.pos)); assert.ok(Math.abs(marks.pog[0] - DEMO_SHIFT) < 1.5, `${marks.pog[0]}`); assert.ok(Math.abs(marks.n[0]) < 0.6);
});

test('asymmetrin mäts på rätt sida och är noll för ett symmetriskt huvud', () => {
  // Spegla vänster halva så att huvudet blir helt lika.
  const rows = 160, cols = 180, p = demo.pos.slice();
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols / 2; j++) { const a = (i * cols + ((cols - j) % cols)) * 3, b = (i * cols + j) * 3; if (j) { p[b] = -p[a]; p[b + 1] = p[a + 1]; p[b + 2] = p[a + 2]; } else p[b] = 0; }
  const bases = H.makeBases(p, H.makeFields(known)), diff = (amt) => { const q = H.shape(p, bases, { ...H.still(), ...amt }), map = H.asymmetry(q, normals(q, demo.idx, rep)); return Object.fromEntries(['zy', 'ch', 'go'].map((k) => [k, H.sideDiff(q, map, known, k)])); };
  const none = diff({}), right = diff({ cheekR: 4 }), left = diff({ angleL: 5 });
  for (const k in none) assert.ok(Math.abs(none[k]) < 0.05, k);
  assert.ok(right.zy > 2.4 && right.zy < 4.2, `${right.zy}`); assert.ok(left.go < -2.5 && left.go > -5.2, `${left.go}`); assert.ok(Math.abs(right.go) < 0.1);
});

test('reglagen flyttar det de ska och låser panna, ögon och öron', () => {
  const f = H.makeFields(known), len = (v) => Math.hypot(...v);
  assert.deepEqual(Object.keys(f).sort(), [...H.KEYS].sort());
  for (const key of H.KEYS) for (const [name, p] of [['panna', [0, 60, 100]], ['öga', [31, 14, 82]], ['höger öga', [-31, 14, 82]], ['ögonbryn', [30, 32, 85]], ['öra', [-80, 5, -8]]]) assert.equal(len(f[key](...p)), 0, `${key} rör ${name}`);
  assert.ok(Math.abs(f.jaw(...known.pog)[2] - 1) < 0.05); assert.ok(Math.abs(f.shift(...known.pog)[0] - 1) < 0.05); assert.ok(f.jaw(...known.ls)[2] < 0.05);
  assert.ok(f.cheekR(...known.zyR)[0] < -0.4 && f.cheekL(...known.zyL)[0] > 0.4); assert.equal(len(f.cheekR(...known.zyL)), 0); assert.ok(f.angleL(...known.goL)[0] > 0.8);
  assert.ok(Math.abs(f.nose(...known.pn)[2] - 1) < 0.01); for (const id of ['n', 'sn', 'ls', 'coR', 'chL', 'zyR']) assert.equal(len(f.nose(...known[id])), 0, id);
  // Ingen skarp kant på kinden när käken flyttas: grannar i höjdled får nästan samma förskjutning.
  for (let y = -20; y > -110; y -= 1) assert.ok(Math.abs(f.jaw(48, y, 60)[2] - f.jaw(48, y - 1, 60)[2]) < 0.05, `y ${y}`);
});

test('måtten efter reglagen stämmer med hur mycket de är dragna', () => {
  const f = H.makeFields(known), a = H.measure3(known), b = H.measure3(H.shapeMarks(known, f, { ...H.still(), jaw: 5, shift: -4, cheekR: 4, cheekL: 4 }));
  assert.ok(Math.abs(b.blPog - a.blPog - 5) < 0.3); assert.ok(Math.abs(b.chin - a.chin + 4) < 0.3); assert.ok(b.zyW - a.zyW > 4); assert.ok(Math.abs(b.goW - a.goW) < 0.5);
  const e = H.errors3(known); assert.ok(e.blPog > 3 && e.blPog < 6, `${e.blPog}`); assert.ok(e.zyW > e.vectorR);
});

test('orimlig skala rättas, rimlig lämnas i fred', () => { assert.equal(H.scaleFix(112, null), 1); assert.equal(H.scaleFix(58.5, null), 2); assert.equal(H.scaleFix(50, 110), 2.2); });

test('texterna täcker alla punkter, reglage och mått', () => {
  for (const id of H.MID) assert.ok(MARKS3[id].help); for (const id of H.PAIR) assert.ok(MARKS3[id].help);
  assert.deepEqual(Object.keys(SLIDERS3).sort(), Object.keys(H.LIMITS3).sort()); for (const k in MEASURES3) assert.ok(k in H.measure3(known), k);
  const rows = [{ key: 'chin', value: -4, err: 2, clear: true }, { key: 'zy', value: 3, err: 2, clear: true }, { key: 'go', value: 1, err: 3, clear: false }];
  assert.equal(asymText(rows).lead, 'Hakan ligger 4 mm åt höger och kindbenet sticker ut 3 mm mer på höger sida.'); assert.match(asymText([rows[2]]).lead, /Ingen skillnad/);
  assert.equal(asymCell(rows[0]), '4 ± 2 mm åt höger'); assert.equal(asymCell({ key: 'zy', value: -0.3, err: 2 }), '0 ± 2 mm');
});

test('kort med bara en skanning får egna frågor och en sida för ändringarna', () => {
  const img = { width: 16, height: 16, toDataURL: () => `data:image/jpeg;base64,${Buffer.from([255, 216, 255, 217]).toString('base64')}` }, three = [img, img, img];
  const rows = Object.entries(MEASURES3).map(([key, name]) => ({ key, name, from: '+3 mm', text: '+3 till +5 mm', changed: key === 'zyW', err: 1.4 })), asym = [{ key: 'chin', value: 3, err: 2, clear: true }];
  const qs = questions([], {}, [], { asym: true }); assert.ok(qs.some((q) => q.id === 'scan')); assert.match(qs.find((q) => q.id === 'asym').text, /3D-skanning/);
  const pages = (scan) => { const d = pdfDoc(); let n = 1; const page = d.page; d.page = () => { n++; page(); }; layoutCard(d, { sides: [], diffs: [], changed: false, date: '2026-01-01', questions: qs.map((q) => q.text), notes: '', scan }); return n; };
  const base = { before: three, after: null, map: img, rows, asym, changes: null, scaled: false };
  assert.equal(pages(base), 1); assert.equal(pages({ ...base, after: three, changes: { pair: [['Kindben', ['+2 mm', 'Oförändrad']]], mid: [['Underkäke och haka', ['+4 mm']]] } }), 2);
});

test('en tät skanning går att läsa', () => {
  const big = demoHead(420, 460); assert.ok(big.idx.length / 3 > 350000); const h = H.findFace(big.pos, big.idx, [H.UPS[0]])[0], sg = H.suggest(big.pos.map((v, i) => v - h.tip[i % 3]), big.idx); assert.ok(sg.read && sg.plane);
});
