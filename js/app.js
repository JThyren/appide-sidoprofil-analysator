// Flödet: start → foto → vågrät → punkter → analys → testa → jämför → kort.
// En 3D-skanning har ett eget flöde: skanning → rikta in → punkter → 3D → kort (scan.js).
// En bild framifrån har också ett eget: foto → punkter → testa (front.js).
// S är det som gäller personen, P den sida (höger eller vänster) som visas just nu.
import {
  apply, invert, similarity, levelRotation, headPitch, dirOf, analyse, measure, measureJaw, measureNose, faceLengthPx, REF,
} from './geometry.js';
import { detect } from './detect.js';
import { makeField, makeMorpher, morphPoints, toPx, moves, CONTROLS, START, TWIN, share } from './morph.js';
import { Stage } from './stage.js';
import { drawLines, drawInfo, makePen, COLORS, fmt, plain } from './overlay.js';
import { compareSclera, complete, LEVEL_MAX } from './sclera.js';
import {
  CALIB, POINTS, EYE_POINTS, EYE_SHOTS, scleraText, GROUPS, CONTEXT, FULL, DIFF_KEYS, SIDES_NOTE, MORPH_TABS, MORPH_ROWS, MORPH_LABELS,
  LINE_KEYS, REF_KEYS, LINE_INFO, REF_NOTE, lineLabel, refWords, explain, posture, questions, sidesText, changesText, changeKeys,
} from './text.js';
import { SIDE, SIDES, other, moved, sameAmt, diffSides } from './sides.js';
import { focal35 } from './exif.js';
import { demoPhoto, drawHead, DEMO_TRUTH } from './demo.js';
import { cameraPossible, openCamera } from './camera.js';
import { layoutCard, valueText, refText, diffText, oneText, stepText, amtText, unitOf, changeRows, SAME, PHOTO, PAIR } from './card.js';
import { pdfDoc, canvasDoc } from './pdf.js';
import { createScan, isScan, lineChips, SCAN_STEPS } from './scan.js';
import { createFront, isFront, FRONT_STEPS } from './front.js';
import { can3D } from './view3d.js';
import { openShot, saveBlob, BIG, SMALL, SCALE } from './shot.js';
import { zoomable } from './viewer.js';
import { openInfo, INFO_PIC } from './info.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const STEPS = [['photo', 'Foto'], ['level', 'Vågrät'], ['points', 'Punkter'], ['analysis', 'Analys'], ['morph', 'Testa'], ['both', 'Jämför'], ['card', 'Kort']];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
// Artefaktkopian (scripts/artifact.mjs) saknar kamera, service worker och vanliga nedladdningar.
const hosted = 'hosted' in document.documentElement.dataset;
let camera = cameraPossible() && !hosted;

const freshSide = () => ({
  src: null, demo: null, levelKnown: false, note: '',
  calib: null, set: { por: false, or: false }, sel: 'por',
  pts: null, soft: {}, touched: new Set(), ok: new Set(), contour: null, key: '', quality: '',
  psel: 'n', seen: new Set(), morph: null,
  eye: { shot: 'relaxed', sel: 'por', src: {}, pts: { relaxed: {}, level: {} } },
  amt: { ...START }, undo: [],
});
const fresh = () => ({
  sides: { right: null, left: null }, side: 'right', demo: false, tab: 'nose',
  group: 'bl', raw: false, before: false, faceMm: null, ctx: {}, off: new Set(), notes: '', withMorph: true,
  bite: true, scan: null, front: null, pupilMm: null, mode: 'photo', lines: new Set(['bl']), marks: true, linesOn: true, info: '',
});
let S = fresh(), P = null, step = 'start';

const have = () => SIDES.filter((s) => S.sides[s]);
function use(side) { S.side = side; P = S.sides[side]; holding = false; }

// ---------- Bild in ----------

const MAX = 2400;
function toCanvas(img, w, h) {
  const k = Math.min(1, MAX / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

function restart() {
  S = fresh(); P = null;
  $('face-mm').value = $('pupil-mm').value = ''; $('notes').value = ''; $('with-morph').checked = true;
}

// Skanningen och bilden framifrån ligger kvar när fotona börjar om.
function clearPhotos() { const { scan, front, pupilMm } = S; restart(); Object.assign(S, { scan, front, pupilMm }); $('pupil-mm').value = pupilMm ?? ''; }

// Lägger in eller byter bilden för en sida. Den andra sidan påverkas inte.
function addPhoto(side, canvas, extra = {}) {
  if (S.demo && !extra.demo) clearPhotos();
  const { width: w, height: h } = canvas, at = (k) => ({ x: w * (0.5 + SIDE[side].dir * k), y: h * 0.46 });
  S.sides[side] = Object.assign(freshSide(), { src: canvas, calib: { por: at(-0.08), or: at(0.12) } }, extra);
  use(side);
}

async function loadFile(file, side) {
  say('photo-msg');
  if (!file) return;
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const f = focal35(await file.slice(0, 262144).arrayBuffer());
    const small = Math.min(img.naturalWidth, img.naturalHeight) < 500;
    const note = small ? 'Bilden har låg upplösning, så punkterna blir osäkrare. Använd originalet om du har det.'
      : f && f < 45 ? `Bilden är tagen utan zoom (${f} mm). Det går bra om kameran stod minst 1,5 meter bort. Var den närmare ser näsan större ut och hakan mindre.` : '';
    addPhoto(side, toCanvas(img, img.naturalWidth, img.naturalHeight), { note });
    showSlots();
  } catch {
    say('photo-msg', 'Bilden gick inte att öppna. Prova en JPEG eller PNG.');
  } finally { URL.revokeObjectURL(url); }
}

async function shoot(sides) {
  say('photo-msg');
  let shots;
  try { shots = await openCamera(sides.map((s, i) => ({ dir: SIDE[s].dir, title: `${SIDE[s].name} sida${sides.length > 1 ? `, bild ${i + 1} av ${sides.length}` : ''}` }))); }
  catch { camera = false; say('photo-msg', 'Kameran går inte att använda här. Ta bilderna med telefonens vanliga kamera och välj dem sedan med Välj en bild.'); render(); return; }
  shots.forEach((r, i) => addPhoto(sides[i], toCanvas(r.canvas, r.canvas.width, r.canvas.height), { levelKnown: r.levelKnown }));
  if (shots.length) showSlots();
}

function loadDemo() {
  clearPhotos(); S.demo = true;
  for (const [side, o] of [['left', { tilt: 4, jaw: -2, cheek: -5 }], ['right', {}]]) {
    const d = demoPhoto({ dir: SIDE[side].dir, ...o });
    addPhoto(side, d.canvas, { demo: d, calib: { por: d.por, or: d.or }, set: { por: true, or: true }, levelKnown: true });
  }
  go('level');
}

function say(id, text) { $(id).textContent = text || ''; $(id).hidden = !text; }

// ---------- Koordinater ----------

// Bild → värld. Världen är huvudet i lagom storlek, med skallen vågrät (eller som på fotot).
function frame(raw = false, q = P) {
  const { por, or } = q.calib, dir = dirOf(por, or), L0 = Math.max(20, Math.hypot(or.x - por.x, or.y - por.y));
  const k = Math.min(1.5, 1300 / (4 * L0)), L = L0 * k, W = Math.round(3.9 * L), H = Math.round(4 * L);
  const target = { x: dir > 0 ? 1.35 * L : W - 1.35 * L, y: 1.55 * L };
  const rot = levelRotation(por, or);
  return { dir, L, W, H, por: target, rot, at: (r) => similarity(r, k, por, target), m: similarity(raw ? 0 : rot, k, por, target) };
}
const mapPts = (m, pts = P.pts) => Object.fromEntries(Object.entries(pts).map(([k, p]) => [k, apply(m, p)]));

function levelled(q = P) {
  const f = frame(false, q), c = document.createElement('canvas'); c.width = f.W; c.height = f.H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high'; g.setTransform(...f.m); g.drawImage(q.src, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0);
  return { f, c, g };
}

function result(q = P) {
  const f = frame(false, q);
  const a = analyse({ lvl: mapPts(f.m, q.pts), raw: mapPts(frame(true, q).m, q.pts), dir: f.dir, faceMm: S.faceMm, pitch: headPitch(q.calib.por, q.calib.or), levelKnown: q.levelKnown, eyeChecked: !q.soft.co && !q.soft.ch });
  a.eye = compareSclera(q.eye.pts.relaxed, q.eye.pts.level, f.L * a.mmPerPx);
  return a;
}

// Utsnitt runt ansiktet, med plats för siffror framför profilen.
// Närbilder. Punkterna på näsan sitter för tätt för att träffas i hela profilen, och halsen syns knappt där.
const NOSE_IDS = ['n', 'rh', 'st', 'pn', 'it', 'cm', 'sn', 'al'];
function noseRect(p) {
  const U = faceLengthPx(p), xs = NOSE_IDS.map((k) => p[k].x), x0 = Math.min(...xs) - 0.12 * U, x1 = Math.max(...xs) + 0.12 * U, y0 = p.n.y - 0.12 * U;
  return { x: x0, y: y0, w: x1 - x0, h: p.ls.y + 0.04 * U - y0 };
}
// Från underläppen ned över halsen.
const NECK_IDS = ['pog', 'me', 'sub', 'c', 'nk'];
function neckRect(p, f) {
  const U = faceLengthPx(p), d = f.dir, back = Math.min(d * p.c.x, d * p.nk.x) - 0.22 * U, front = Math.max(d * p.li.x, d * p.pog.x) + 0.2 * U, y = p.ls.y - 0.04 * U;
  return { x: d > 0 ? back : -front, y, w: front - back, h: p.nk.y + 0.06 * U - y };
}
const groupOf = (id) => (NOSE_IDS.includes(id) ? 'nose' : NECK_IDS.includes(id) ? 'neck' : '');
const TAB_NEAR = { nose: 'nose', lower: 'neck', chin: 'neck' };
// Vilken närbild som visas just nu: 'nose', 'neck' eller ''.
const isNear = () => (step === 'morph' ? (S.near && TAB_NEAR[S.tab]) || '' : step === 'points' ? S.nearPts || '' : '');
function faceRect(p, f, pad = 0) {
  const U = faceLengthPx(p), back = f.dir * f.por.x - 0.12 * f.L - pad * U, front = f.dir * p.pn.x + (0.46 + pad) * U;
  const y = p.n.y - (0.42 + pad) * U, y1 = Math.max(p.pog.y + (0.33 + pad) * U, Math.min(p.c.y + (0.1 + pad) * U, p.pog.y + 0.6 * U), step === 'points' ? Math.min(p.nk.y + 0.08 * U, p.pog.y + 0.75 * U) : 0);
  return { x: f.dir > 0 ? back : -front, y, w: front - back, h: y1 - y };
}

// ---------- Punkter ----------

function findPoints(q = P) {
  const { por, or } = q.calib, key = [por.x, por.y, or.x, or.y].map((v) => v.toFixed(2)).join();
  if (q.key === key) return;
  const { f, c, g } = levelled(q), back = invert(f.m);
  const r = detect(g.getImageData(0, 0, c.width, c.height), f.por, apply(f.m, or));
  const next = q.pts ? { ...q.pts } : {};
  for (const id in r.pts) if (!q.touched.has(id)) { next[id] = apply(back, r.pts[id]); q.soft[id] = !r.found.includes(id); }
  q.pts = next; q.key = key; q.quality = r.quality; q.found = r.found.length;
  q.contour = r.contour?.map((p) => apply(back, p)) ?? null;
  if (q.demo && !q.touched.size) for (const id of ['co', 'ch', 'go', 'al']) { q.pts[id] = q.demo.at(id); q.soft[id] = false; }
  if (!q.touched.size) q.psel = Object.keys(POINTS).find((id) => q.soft[id]) || 'n';
}

const snapshot = () => { P.undo.push(JSON.stringify({ calib: P.calib, set: P.set, pts: P.pts, soft: P.soft, touched: [...P.touched], ok: [...P.ok], key: P.key, eyePts: P.eye.pts })); if (P.undo.length > 60) P.undo.shift(); };
function undo() {
  const u = P.undo.pop(); if (!u) return;
  const { eyePts, ...o } = JSON.parse(u);
  P.eye.pts = eyePts;
  Object.assign(P, o, { touched: new Set(o.touched), ok: new Set(o.ok) });
  render();
}

const FOLLOW = { c: { nk: 1, sub: 0.5 }, me: { sub: 0.5 }, sn: { al: 1 } };
function placePoint(id, w) {
  if (step === 'sclera') { P.eye.pts[P.eye.shot][id] = { x: w.x, y: w.y }; return; }
  if (step === 'level') {
    const q = apply(invert(scene.m), w);
    P.calib[id] = { x: Math.max(0, Math.min(P.src.width, q.x)), y: Math.max(0, Math.min(P.src.height, q.y)) };
    P.set[id] = true;
  } else {
    const was = P.pts[id], to = apply(invert(scene.m), w);
    P.pts[id] = to;
    // Punkter som inte är satta för hand följer med den de hänger ihop med.
    for (const [k, part] of Object.entries(FOLLOW[id] || {})) if (!P.touched.has(k)) P.pts[k] = { x: P.pts[k].x + part * (to.x - was.x), y: P.pts[k].y + part * (to.y - was.y) };
    P.touched.add(id); P.ok.add(id); P.soft[id] = false;
  }
}

let scene = null;
const stage = new Stage($('stage'), {
  select(id) { if (isFront(step)) { front.events.select(id); return; } if (step === 'morph') { pickPull(id); return; } if (step === 'sclera') P.eye.sel = id; else if (step === 'level') P.sel = id; else P.psel = id; render(); },
  begin(id) { if (isFront(step)) front.events.begin(id, scene.points); else if (step === 'morph') startPull(id); else snapshot(); },
  move(id, w) { if (isFront(step)) front.events.move(id, w); else if (step === 'morph') pullTo(id, w); else placePoint(id, w); render(true); },
  end(id) {
    if (isFront(step)) { front.events.end(); return; }
    if (step === 'sclera') {
      // Hoppa till nästa osatta punkt, och zooma in på ögat när skallen är klar.
      const p = P.eye.pts[P.eye.shot], next = Object.keys(EYE_POINTS).find((k) => !p[k]);
      if (next) { pickEye(next); return; }
    }
    if (step === 'level' && id === 'por' && !P.set.or) P.sel = 'or'; render(); },
  // Ett andra finger landade: det var ett nyp och ingen flytt.
  abort() { if (isFront(step)) front.events.abort(); else if (step === 'morph') { if (pull) P.amt = { ...pull.amt }; render(); } else undo(); },
  nudge,
  moved(v) { $('refit').hidden = !v; },
});
function nudge(dx, dy) {
  if (step === 'marks') { scan.nudge(dx, dy); return; }
  if (isFront(step)) { front.events.nudge(dx, dy, stage.view[0]); return; }
  if (step === 'morph') { stepPull(S.pull, dx, dy); return; }
  const id = step === 'sclera' ? P.eye.sel : step === 'level' ? P.sel : P.psel, q = scene.points.find((p) => p.id === id), s = 0.75 / stage.view[0];
  if (!q) return;
  snapshot(); placePoint(id, { x: q.p.x + dx * s, y: q.p.y + dy * s }); render();
}

// ---------- Rendering per steg ----------

const visible = (a, list) => new Set(list.filter((g) => g !== 'vector' || a.vector !== 'unknown'));

function buildScene() {
  if (step === 'level') {
    const { por, or } = P.calib;
    return {
      image: P.src, m: [1, 0, 0, 1, 0, 0], movable: true, selected: P.sel,
      points: ['por', 'or'].filter((id) => P.set[id]).map((id) => ({ id, p: P.calib[id], label: CALIB[id].name })),
      overlay(g, view) {
        if (!P.set.por || !P.set.or) return;
        const pen = makePen(g), dx = or.x - por.x, dy = or.y - por.y, t = (P.src.width * 2) / Math.hypot(dx, dy);
        const at = (k) => apply(view, { x: por.x + dx * k, y: por.y + dy * k }), c = apply(view, por);
        pen.line([{ x: 0, y: c.y }, { x: stage.w, y: c.y }], COLORS.level, { w: 1, dash: [4, 6], halo: 0.8 });
        pen.line([at(-t), at(t)], COLORS.bl);
      },
    };
  }
  if (step === 'sclera') {
    const E = P.eye, p = E.pts[E.shot];
    return {
      image: E.src[E.shot], m: [1, 0, 0, 1, 0, 0], movable: true, sticky: true, selected: E.sel,
      points: Object.keys(EYE_POINTS).filter((id) => p[id]).map((id) => ({ id, p: p[id], label: EYE_POINTS[id].name })),
      overlay(g, view) { if (p.por && p.or) makePen(g).line([apply(view, p.por), apply(view, p.or)], COLORS.bl, { w: 1.5 }); },
    };
  }
  const f = frame(step === 'analysis' && S.raw);
  if (step === 'points') {
    const p = mapPts(f.m);
    return { image: P.src, m: f.m, movable: true, selected: P.psel, points: Object.keys(POINTS).map((id) => ({ id, p: p[id], label: POINTS[id].name, soft: P.soft[id] })) };
  }
  if (step === 'analysis') {
    const p = mapPts(f.m), a = result(), all = S.group === 'all';
    return { image: P.src, m: f.m, points: [], overlay: (g, view) => drawLines(g, view, p, a, visible(a, all ? Object.keys(GROUPS) : [S.group]), { values: !all, use: S.raw ? a.rawV : a.v }) };
  }
  // Testa
  const M = prepMorph(), a = result(), amt = morphPx(P, a), T = M.field.resolve(amt), on = T.any && !holding, p = on ? morphPoints(M.field, amt, M.p) : M.p;
  const sliders = MORPH_TABS[S.tab].sliders, grips = S.marks && !holding ? Object.keys(M.field.pull).filter((id) => Object.keys(M.field.pull[id]).every((k) => k in sliders)).map((id) => ({ id, p: p[id] })) : [];
  return {
    image: on ? M.m.render(amt) : M.base, m: [1, 0, 0, 1, 0, 0], points: grips, movable: grips.length > 0, grab: isNear() ? 4 : 2.5, selected: S.pull,
    overlay(g, view) {
      const pen = makePen(g), at = (q) => apply(view, q), jaw = (q) => [M.f.por, q.go, q.me].map(at);
      if (S.marks && S.tab === 'implants') {
        if (on && (P.amt.angleV || P.amt.angleB)) pen.line(jaw(M.p), COLORS.level, { w: 1.2, dash: [4, 4], halo: 0.8 });
        pen.line(jaw(p), COLORS.nla, { w: 1.5 });
      }
      if (on && S.marks && !isNear()) {
        const y = at({ x: 0, y: T.top }).y;
        pen.line([{ x: 0, y }, { x: stage.w, y }], COLORS.level, { w: 1, dash: [4, 6], halo: 0.8 });
        pen.text('Oförändrat ovanför linjen', f.dir > 0 ? 12 : stage.w - 12, y - 12, COLORS.level, { align: f.dir > 0 ? 'left' : 'right' });
      }
      if (on && S.marks) drawGhost(M, T, pen, view);
      const lines = morphLines(a);
      if (lines.size) drawLines(g, view, p, a, lines, { values: lines.size === 1 && !grips.length, dots: S.marks, use: measure(p, a.dir, a.mmPerPx) });
      if (S.marks) for (const id of MORPH_DOTS[S.tab]) pen.dot(at(p[id]), COLORS.bl, 2.5);
    },
  };
}
const MORPH_DOTS = { nose: ['sn', 'al'], upper: ['pn', 'sn', 'ls'], lower: ['li', 'sm', 'pog', 'me', 'sub', 'c', 'nk'], chin: ['li', 'me', 'nk'], implants: ['ch', 'go', 'me'] };

// Dra i en punkt på näsan: draget räknas om till reglagen som punkten lyder.
let pull = null;
function pickPull(id) {
  S.pull = id; render();
  $(`sl-${Object.keys(prepMorph().field.pull[id])[0]}`).closest('.slide').scrollIntoView({ block: 'nearest' });
}
function startPull(id) { const q = scene.points.find((o) => o.id === id); pull = q && { id, at: { ...q.p }, amt: { ...P.amt }, mm: result().mmPerPx }; }
const setPull = (k, v) => { const [min, max, by] = CONTROLS[k]; P.amt[k] = Math.max(min, Math.min(max, Math.round(v / by) * by)) || 0; };
function pullTo(id, w) {
  if (pull?.id !== id) return;
  const { field } = prepMorph(), f = field.dir * (w.x - pull.at.x) * pull.mm, y = (w.y - pull.at.y) * pull.mm;
  for (const [k, [df, dy]] of Object.entries(field.pull[id])) { const was = pull.amt[k], v = was * share(k, was) + f * df + y * dy; setPull(k, v / share(k, v)); }
}
function stepPull(id, dx, dy) {
  const { field } = prepMorph();
  for (const [k, [df, down]] of Object.entries(field.pull[id] || {})) { const d = field.dir * dx * df + dy * down; if (Math.abs(d) > 0.4) setPull(k, P.amt[k] + Math.sign(d) * CONTROLS[k][2] * Math.max(1, Math.round(Math.abs(d)))); }
  render();
}

// Linjerna som är valda, och de som också syns i bilden just nu.
const chosen = (a) => visible(a, Object.keys(LINE_KEYS).filter((k) => S.lines.has(k)));
const morphLines = (a) => (S.linesOn ? chosen(a) : new Set());
function prepMorph(q = P) {
  const key = JSON.stringify([q.pts, q.calib]);
  if (q.morph?.key === key) return q.morph;
  const { f, c } = levelled(q), p = mapPts(f.m, q.pts), U = faceLengthPx(p), ghost = q.contour?.map((o) => apply(f.m, o));
  const field = makeField(p, f.por, f.dir, U, ghost);
  return (q.morph = { key, base: c, p, f, field, m: makeMorpher(c, field), ghost, mm: U / 117 });
}
const morphPx = (q, a) => toPx(q.amt, a.mmPerPx);
// Måtten före och efter reglagen, även käkvinkel, hals och buktningen under hakan.
function morphed(q, a) {
  const m = prepMorph(q), px = morphPx(q, a);
  const all = (p, sag) => ({ ...measure(p, a.dir, a.mmPerPx), ...measureNose(p, a.dir, a.mmPerPx), ...measureJaw(p, m.f.por, a.mmPerPx), sag: sag * a.mmPerPx });
  const from = all(m.p, m.field.sag), after = all(morphPoints(m.field, px, m.p), m.field.resolve(px).sag);
  if (a.vector === 'unknown') { delete from.vector; delete after.vector; }
  return { from, after };
}
// Den ursprungliga konturen, streckad, bara där den faktiskt har flyttats. T: från field.resolve().
function drawGhost(m, T, pen, view) {
  let part = [];
  for (const q of [...(m.ghost || []), null]) {
    const t = q && T.map(q.x, q.y);
    if (t && Math.hypot(t.x - q.x, t.y - q.y) > 0.3 * m.mm) part.push(apply(view, q));
    else { if (part.length > 3) pen.line(part, COLORS.level, { w: 1.2, dash: [4, 4], halo: 0.8 }); part = []; }
  }
}

let holding = false, frameReq = 0;
function render(light = false) {
  if (step === 'photo') { panelPhoto(); drawNext(); return; }
  if (isScan(step)) { scan.render(step); panelScan(); drawNext(); return; }
  if (step === 'card') { panelCard(); drawNext(); return; }
  if (step === 'front') { panelFront(); drawNext(); return; }
  if (!P && !isFront(step)) return;
  if (light) { if (!frameReq) frameReq = requestAnimationFrame(() => { frameReq = 0; render(); }); return; }
  $('lamp').hidden = step !== 'fedit';
  if (isFront(step)) {
    if (!S.front) return;
    $('undo').hidden = step !== 'fpts' || !S.front.undo.length; $('compare').hidden = step !== 'fedit' || !front.changed(); $('full').hidden = false; $('pane').classList.remove('left'); document.body.removeAttribute('data-noimg');
    front.hold(holding); scene = front.scene(step); stage.set(scene); front.render(step); drawNext(); return;
  }
  $('undo').hidden = !P.undo.length || !(['level', 'points', 'sclera'].includes(step));
  $('compare').hidden = step !== 'morph'; $('full').hidden = !['level', 'points', 'analysis', 'morph'].includes(step); $('pane').classList.toggle('left', ['points', 'analysis', 'morph'].includes(step) && dirOf(P.calib.por, P.calib.or) < 0);
  if (step === 'morph') drawTools('');
  document.body.toggleAttribute('data-noimg', step === 'sclera' && !P.eye.src[P.eye.shot]);
  drawToggle();
  if (['level', 'points', 'analysis', 'morph'].includes(step) || (step === 'sclera' && P.eye.src[P.eye.shot])) { scene = buildScene(); stage.set(scene); }
  ({ level: panelLevel, points: panelPoints, analysis: panelAnalysis, morph: panelMorph, both: panelBoth, sclera: panelSclera })[step]?.();
  drawNext();
}

// ---------- 3D ----------

const scan = createScan({ get: () => S.scan, set: (v) => { S.scan = v; scanPart = null; }, step: () => step, go: (to) => go(to), render: () => { render(); drawSteps(); }, faceMm: () => S.faceMm, lines: () => (S.linesOn ? S.lines : new Set()), chosen: () => S.lines, pickLine, marks: () => S.marks, tools: () => drawTools('3'),
  info: (src) => openInfo(src, S.info || [...S.lines][0] || 'eline'), shot: (c) => openShot({ date: shotDate(S.scan.demo), foot: shotFoot(c.measures), ...c }, `sidoprofil-3d-${stamp()}.jpg`),
});
// ---------- Framifrån ----------

const front = createFront({ get: () => S.front, set: (v) => { S.front = v; }, step: () => step, go: (to) => go(to), render: (light) => { render(light); if (!light) drawSteps(); }, fit: () => { render(); fitStage(); }, marks: () => S.marks, pupils: () => S.pupilMm,
  sides: () => (S.front && !!S.front.demo === S.demo ? Object.fromEntries(have().map((s) => [s, S.sides[s].amt])) : {}), tile: (...a) => photoTile(...a), shot: (c) => openShot({ date: shotDate(S.front.demo), ...c }, `sidoprofil-framifran-${stamp()}.jpg`),
});
function panelFront() { $('front-kept').hidden = !S.front; if (S.front) $('front-kept').textContent = `${S.front.demo ? 'Exempelbilden' : 'Din bild framifrån'} är öppen. Väljer du en ny byts den ut.`; }
async function loadFront(file) {
  say('front-msg'); if (!file) return;
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode(); const f = focal35(await file.slice(0, 262144).arrayBuffer());
    front.load(toCanvas(img, img.naturalWidth, img.naturalHeight), Math.min(img.naturalWidth, img.naturalHeight) < 500 ? 'Bilden har låg upplösning, så punkterna blir osäkrare. Använd originalet om du har det.' : f && f < 45 ? `Bilden är tagen utan zoom (${f} mm). Var kameran närmare än 1,5 meter ser näsan större ut och käken smalare.` : '');
  } catch (e) { console.error(e); say('front-msg', 'Bilden gick inte att öppna. Prova en JPEG eller PNG.'); } finally { URL.revokeObjectURL(url); }
}
const frontOnCard = () => S.withMorph && front.ready() && front.changed() && (have().length ? S.demo : S.scan?.demo) === S.front.demo;

let scanPart = null;
function panelScan() {
  if (step !== 'scan') return;
  $('scan-kept').hidden = !S.scan; if (S.scan) $('scan-kept').textContent = `${S.scan.demo ? 'Exempelhuvudet' : S.scan.name} är öppet. Väljer du en ny fil byts det ut.`;
}
// Ett påhittat exempel ska inte hamna på samma kort som egna bilder.
const alike = () => !have().length || !scan.ready() || S.demo === S.scan.demo;
const onCard = () => ({ photos: have().length > 0 && have().every((k) => calibrated(S.sides[k])) && (S.mode === 'photo' || alike()), scan: scan.ready() && (S.mode === 'scan' || alike()) });
async function loadScanPart() { const p = await scan.cardPart(S.withMorph); if (step === 'card') { scanPart = p; panelCard(); } }

// ---------- Höger och vänster sida ----------

const toggles = Object.fromEntries(SIDES.map((s) => [s, $('sides').querySelector(`[data-side=${s}]`)]));
function drawToggle() {
  for (const s of SIDES) {
    const q = S.sides[s];
    toggles[s].textContent = !q ? `Lägg till ${SIDE[s].low} sida` : `${SIDE[s].name} sida${step === 'level' && calibrated(q) ? ' ✓' : ''}`;
    toggles[s].setAttribute('aria-pressed', S.side === s);
    toggles[s].classList.toggle('add', !q);
  }
}
for (const s of SIDES) toggles[s].onclick = () => { if (!S.sides[s]) go('photo'); else if (s !== S.side) { use(s); enter(); } };

const slots = Object.fromEntries(SIDES.map((s) => {
  const { name, low, dir } = SIDE[s], ns = 'http://www.w3.org/2000/svg';
  const face = document.createElementNS(ns, 'svg'), shape = document.createElementNS(ns, 'use');
  face.setAttribute('viewBox', '0 0 300 400'); face.setAttribute('aria-hidden', 'true'); shape.setAttribute('href', '#face'); face.append(shape);
  if (dir < 0) face.classList.add('flip');
  const thumb = el('canvas', { width: 480, height: 480 }); thumb.setAttribute('role', 'img'); thumb.setAttribute('aria-label', `Din bild av ${low} sida`);
  const file = el('input', { type: 'file', accept: 'image/*', onchange(e) { loadFile(e.target.files[0], s); e.target.value = ''; } });
  file.id = `file-${s}`;
  const word = el('span'), pick = el('label', { className: 'btn' }, word, file), again = el('button', { type: 'button', textContent: 'Fota om', onclick: () => shoot([s]) });
  $('slots').append(el('div', { className: 'slot' }, el('h3', { textContent: `${name} sida` }), el('div', { className: 'thumb' }, face, zoomable(thumb, { source: () => S.sides[s]?.src })), el('p', { className: 'fine', textContent: `Näsan pekar åt ${low}` }), pick, again));
  return [s, { face, thumb, word, pick, again }];
}));
function panelPhoto() {
  const missing = SIDES.filter((s) => !S.sides[s]);
  for (const s of SIDES) {
    const q = S.sides[s], t = slots[s];
    t.face.toggleAttribute('hidden', !!q); t.thumb.hidden = !q; t.again.hidden = !q || !camera;
    t.word.textContent = q ? 'Byt bild' : 'Välj en bild'; t.pick.classList.toggle('main', !q && !camera);
    if (q) {
      const g = t.thumb.getContext('2d'), k = Math.min(480 / q.src.width, 480 / q.src.height), w = q.src.width * k, h = q.src.height * k;
      g.clearRect(0, 0, 480, 480); g.imageSmoothingQuality = 'high'; g.drawImage(q.src, (480 - w) / 2, (480 - h) / 2, w, h);
    }
  }
  $('use-camera').hidden = !camera || !missing.length;
  $('use-camera').textContent = missing.length === 1 ? `Fota ${SIDE[missing[0]].low} sida` : 'Fota båda sidorna';
  $('demo2').hidden = !missing[1]; $('restart').hidden = !!missing[1];
}
function showSlots() { go('photo'); $('slots').scrollIntoView({ block: 'center' }); }

// Näsans riktning avslöjar om bilden ligger på fel sida eller om samma sida är fotad två gånger.
function sideNote() {
  const o = S.sides[other(S.side)], now = SIDE[S.side], alt = SIDE[other(S.side)], facing = (q) => dirOf(q.calib.por, q.calib.or);
  const wrong = calibrated(P) && facing(P) !== now.dir, twice = wrong && o && calibrated(o) && facing(o) === facing(P);
  $('side-note').hidden = !wrong; if (!wrong) return;
  $('side-text').textContent = twice ? `Näsan pekar åt ${alt.low} i båda bilderna, så de ser ut att visa samma sida. Byt bilden om det inte är en spegelvänd selfie.`
    : `Näsan pekar åt ${alt.low}, så bilden ser ut att visa ${alt.low} sida. Är det en spegelvänd selfie är allt i sin ordning.`;
  $('side-fix').textContent = twice ? 'Byt bild' : o ? 'Låt bilderna byta plats' : `Flytta till ${alt.low} sida`;
  $('side-fix').onclick = twice ? showSlots : () => { S.sides = { right: S.sides.left, left: S.sides.right }; use(other(S.side)); render(); drawSteps(); };
}

function chip(name, pressed, ok, onclick) {
  const b = el('button', { type: 'button', onclick, className: ok ? 'ok' : '' }, el('i'), name);
  b.setAttribute('aria-pressed', pressed); return b;
}

function panelLevel() {
  $('calib').replaceChildren(...['por', 'or'].map((id) => chip(CALIB[id].name, P.sel === id, P.set[id], () => { P.sel = id; render(); })));
  $('calib-help').textContent = CALIB[P.sel].help;
  const both = P.set.por && P.set.or, p = headPitch(P.calib.por, P.calib.or);
  $('tilt').textContent = !both ? 'Tryck i bilden där punkten ska sitta. Dra sedan för att finjustera.'
    : Math.abs(p) > 30 ? `Lutningen blir ${plain(p)}°. Kontrollera att punkterna sitter rätt.`
      : Math.abs(p) < 1 ? 'Skallen är redan vågrät.' : `Huvudet lutar ${plain(p)}° ${p > 0 ? 'bakåt' : 'framåt'}. Appen rätar upp det i nästa steg.`;
  say('photo-note', P.note);
  sideNote();
  drawSteps();
}

const listed = (ids) => ids.map((id) => POINTS[id].name.toLowerCase()).join(', ').replace(/, ([^,]*)$/, ' och $1');
// Väljs punkten i listan zoomar bilden till näsan, eller tillbaka till hela profilen.
function pickPoint(id) {
  const near = groupOf(id), turn = near !== (S.nearPts || '');
  P.psel = id; S.nearPts = near; if (turn) fitStage(); render();
}
function panelPoints() {
  const ids = Object.keys(POINTS), soft = ids.filter((id) => P.soft[id]);
  $('found').textContent = P.quality === 'none' ? 'Konturen gick inte att hitta i den här bilden. Punkterna är utplacerade på ett ungefär, så gå igenom alla.'
    : P.quality === 'weak' ? 'Konturen är otydlig på några ställen. Gå igenom alla punkter.'
      : soft.length ? `${ids.length - soft.length} av ${ids.length} punkter är hittade eller satta. Kontrollera ${listed(soft)}, som bara är uppskattade.`
        : 'Alla punkter är hittade eller satta. Kontrollera dem gärna en gång till.';
  $('picks').replaceChildren(...ids.map((id) => chip(POINTS[id].name, P.psel === id, P.ok.has(id), () => pickPoint(id))));
  $('pt-name').textContent = POINTS[P.psel].name; $('pt-help').textContent = POINTS[P.psel].help;
  $('next-pt').textContent = P.ok.size >= ids.length ? 'Alla punkter är kontrollerade' : 'Sitter rätt, nästa punkt';
  $('next-pt').disabled = P.ok.size >= ids.length;
}

// ---------- Undervita ----------

function pickEye(id) { P.eye.sel = id; render(); fitStage(); }
function setShot(shot, src, pts = {}) {
  P.eye.shot = shot; P.eye.src[shot] = src; P.eye.pts[shot] = pts; P.undo = [];
  pickEye(Object.keys(EYE_POINTS).find((k) => !pts[k]) || 'iris');
}
function panelSclera() {
  const E = P.eye, p = E.pts[E.shot], has = !!E.src[E.shot], a = result(), t = scleraText(a.eye, a.vector);
  $('eye-result').hidden = !t;
  if (t) $('eye-result').replaceChildren(el('p', { className: 'big', textContent: t.lead }), el('p', { textContent: t.body }));
  $('eye-shots').replaceChildren(...Object.entries(EYE_SHOTS).map(([k, s]) => {
    const b = el('button', { type: 'button', textContent: s.name + (complete(E.pts[k]) ? ' ✓' : ''), onclick: () => { E.shot = k; P.undo = []; pickEye(Object.keys(EYE_POINTS).find((id) => !E.pts[k][id]) || 'iris'); } });
    b.setAttribute('aria-pressed', E.shot === k); return b;
  }));
  $('eye-get').hidden = has; $('eye-edit').hidden = !has;
  $('eye-how').textContent = EYE_SHOTS[E.shot].help;
  $('eye-demo').hidden = !P.demo; $('eye-main').hidden = !!P.demo;
  if (!has) return;
  $('eye-picks').replaceChildren(...Object.entries(EYE_POINTS).map(([id, q]) => chip(q.name, E.sel === id, !!p[id], () => pickEye(id))));
  $('eye-help').textContent = EYE_POINTS[E.sel].help;
  const tilt = p.por && p.or ? headPitch(p.por, p.or) : null;
  $('eye-tilt').textContent = tilt == null ? 'Tryck i bilden där punkten ska sitta.'
    : `Huvudet lutar ${plain(tilt)}°${Math.round(tilt) ? (tilt > 0 ? ' bakåt' : ' nedåt') : ''}.${E.shot === 'level' && Math.abs(tilt) > LEVEL_MAX ? ` Bilden behöver vara inom ${LEVEL_MAX}°.` : ''}`;
}

function bar(r) {
  const lo = Math.min(r.value - r.err, r.ref?.[0] ?? 0, r.unit === '°' ? Infinity : 0), hi = Math.max(r.value + r.err, r.ref?.[1] ?? 0, r.unit === '°' ? -Infinity : 0);
  const pad = Math.max(2, (hi - lo) * 0.14), a = lo - pad, w = hi - lo + 2 * pad, x = (v) => `${((v - a) / w) * 100}%`;
  const b = el('div', { className: 'bar' }); b.setAttribute('aria-hidden', 'true');
  const add = (cls, l, wd) => { const i = el('i', { className: cls }); i.style.left = x(l); if (wd != null) i.style.width = `${(wd / w) * 100}%`; b.append(i); };
  if (r.ref) add('ref', r.ref[0], r.ref[1] - r.ref[0]);
  if (r.unit !== '°') add('zero', 0);
  add('err', r.value - r.err, 2 * r.err); add('dot', r.value);
  return b;
}

function panelAnalysis() {
  const a = result(), tabs = { ...GROUPS, all: 'Alla' };
  const keep = $('tabs').scrollLeft;
  $('tabs').replaceChildren(...Object.entries(tabs).map(([g, name]) => {
    const dot = el('i'); dot.style.background = COLORS[g] || 'transparent';
    const b = el('button', { type: 'button', role: 'tab', onclick: () => { S.group = g; render(); $('tabs').querySelector('[aria-selected=true]').scrollIntoView({ block: 'nearest', inline: 'center' }); } }, ...(g === 'all' ? [] : [dot]), name);
    b.setAttribute('aria-selected', S.group === g); return b;
  }));
  $('tabs').scrollLeft = keep;

  const box = $('result');
  if (S.group === 'all') {
    box.replaceChildren(el('p', { textContent: 'Tryck på en linje för måtten och vad de betyder.' }), el('div', { className: 'all' }, ...Object.keys(GROUPS).map((g) => {
      const e = explain(g, a), r = e.rows.at(-1);
      if (!r) return el('button', { type: 'button', onclick: () => { S.group = g; render(); } }, el('span', { textContent: `${GROUPS[g]}: punkter saknas` }), el('b', { textContent: '–' }));
      return el('button', { type: 'button', onclick: () => { S.group = g; render(); } }, el('span', { textContent: `${GROUPS[g]}: ${r.label.toLowerCase()}` }), el('b', { textContent: valueText(r) }));
    })));
  } else {
    const e = explain(S.group, a);
    box.replaceChildren(
      el('div', {}, el('p', { className: 'big', textContent: e.lead }), el('p', { className: 'fine', textContent: e.about })),
      ...e.warn.map((t) => el('p', { className: 'note', textContent: t })),
      el('div', {}, ...e.rows.map((r) => el('div', { className: 'row' },
        el('span', { textContent: r.label }), el('b', { textContent: valueText(r) }), bar(r),
        el('small', { textContent: r.ref ? `Riktvärde ${refText(r)}${r.unit === '°' ? '' : ' mm'}: ${r.verdict}` : S.group === 'bl' ? 'Strecket är linjen. Riktvärde saknas för foto.' : 'Strecket är hornhinnan.' })))),
      ...e.notes.map((t) => el('p', { textContent: t })),
      ...(e.rows.length ? [el('div', { className: 'act' }, el('button', { type: 'button', id: 'to-info', textContent: 'Så läser du linjen', onclick: () => infoPhotos(S.group) }))] : []),
      ...(e.todo ? [el('div', { className: 'act' }, el('button', { type: 'button', textContent: 'Sätt punkterna', onclick: () => { P.psel = e.todo; S.nearPts = false; go('points'); } }))] : []),
    );
  }
  if (S.group === 'vector') {
    const t = scleraText(a.eye, a.vector);
    box.append(el('div', { className: 'box' }, el('h3', { textContent: 'Syns ögonvita under iris?' }),
      el('p', { textContent: t ? `${t.lead} ${t.body}` : 'Det kan bero på en negativ vektor, men också på att du lutar huvudet nedåt och tittar upp. Jämför två sidobilder för att skilja dem åt.' }),
      el('button', { type: 'button', id: 'to-sclera', textContent: t ? 'Visa jämförelsen' : 'Jämför två bilder', onclick: () => go('sclera') })));
  }
  $('posture').textContent = posture(a);
  $('pose-lvl').setAttribute('aria-pressed', !S.raw); $('pose-raw').setAttribute('aria-pressed', S.raw);
}

const outText = (k, unit = CONTROLS[k][3]) => (k !== 'tight' && P.amt[k] ? amtText(P.amt[k], unit) : `${P.amt[k]}${unit}`);
function slider(k, [name, lo, hi, help]) {
  const [min, max, stepBy] = CONTROLS[k];
  const input = el('input', { type: 'range', id: `sl-${k}`, min, max, step: stepBy, value: P.amt[k], oninput() { P.amt[k] = +this.value; if (S.bite && TWIN[k]) P.amt[TWIN[k]] = P.amt[k]; render(true); } });
  input.style.setProperty('--zero', (START[k] - min) / (max - min));
  const box = el('div', { className: 'slide' }, el('label', { htmlFor: input.id, textContent: name }), el('output', { id: `out-${k}` }), input, el('span', { textContent: lo }), el('span', { textContent: hi }));
  if (help) { box.append(el('p', { id: `help-${k}`, className: 'fine', textContent: help })); input.setAttribute('aria-describedby', `help-${k}`); }
  return box;
}
function panelMorph() {
  const tab = MORPH_TABS[S.tab], box = $('sliders'), keep = $('morph-tabs').scrollLeft;
  $('morph-tabs').replaceChildren(...Object.entries(MORPH_TABS).map(([id, t]) => {
    const used = moves(P.amt).some((k) => k in t.sliders);
    const b = el('button', { type: 'button', role: 'tab', textContent: t.name + (used ? ' •' : ''), onclick: () => { const near = isNear(); S.tab = id; if (near !== isNear()) fitStage(); render(); const now = $('morph-tabs').querySelector('[aria-selected=true]'); now.focus({ preventScroll: true }); now.scrollIntoView({ block: 'nearest', inline: 'center' }); } });
    if (used) b.setAttribute('aria-label', `${t.name}, ändrad`);
    b.setAttribute('aria-selected', S.tab === id); return b;
  }));
  $('morph-tabs').scrollLeft = keep;
  // Bygg bara om reglagen när fliken byts, annars tappar fingret taget.
  if (box.dataset.tab !== S.tab) { box.dataset.tab = S.tab; box.replaceChildren(...Object.entries(tab.sliders).map(([k, t]) => slider(k, t))); }
  for (const k in tab.sliders) { $(`sl-${k}`).value = P.amt[k]; $(`out-${k}`).textContent = outText(k); }

  $('bite').hidden = !Object.keys(tab.sliders).some((k) => TWIN[k]); $('bite-on').checked = S.bite;
  const a = result(), { from, after: to } = morphed(P, a), o = S.sides[other(S.side)];
  $('lines').replaceChildren(...lineChips([...visible(a, Object.keys(LINE_KEYS))], S.lines, (k, on) => { pickLine(k, on); render(); }));
  $('big').disabled = !moved(P.amt);
  // Först måtten för de valda linjerna, med riktvärde, sedan det som hör till fliken.
  const own = new Set([...chosen(a)].flatMap((g) => LINE_KEYS[g]));
  $('delta').replaceChildren(...[...new Set([...own, ...MORPH_ROWS[S.tab]])].filter((k) => k in from).map((k) => el('div', {},
    el('dt', {}, own.has(k) ? lineLabel(k) : MORPH_LABELS[k], ...(own.has(k) && REF[k] ? [el('small', { textContent: `Riktvärde ${refWords(k)}` })] : [])),
    el('dd', { textContent: stepText(k, from[k], to[k]) }))));
  const loose = (tab.need || []).filter((id) => P.soft[id]);
  $('morph-loose').hidden = !loose.length;
  if (loose.length) $('morph-loose').replaceChildren(
    el('p', { textContent: `Punkter som bara är uppskattade: ${listed(loose)}. Sätt dem först, annars hamnar förändringen fel.` }),
    el('button', { type: 'button', textContent: 'Sätt punkterna', onclick: () => { P.psel = loose[0]; S.nearPts = groupOf(loose[0]); go('points'); } }));
  $('morph-notes').replaceChildren(...tab.notes.map((t) => el('p', { textContent: t })));
  $('copy').hidden = !o; if (!o) return;
  $('copy').disabled = sameAmt(P.amt, o.amt);
  $('copy').textContent = $('copy').disabled ? 'Lika på båda sidorna' : `Kopiera till ${SIDE[other(S.side)].low} sida`;
}

// ---------- Jämför ----------

// marks, ghost, lines: rita punkterna, den gamla konturen och referenslinjerna. k: hur stora de blir.
const tile = (q, size, scale, after, { marks = true, ghost = marks, lines = null, k = 0.6, values = false } = {}) => {
  const m = prepMorph(q), a = result(q);
  return photoTile(size, scale, after ? m.m.render(morphPx(q, a)) : m.base, [1, 0, 0, 1, 0, 0], faceRect(m.p, m.f), (g, view) => {
    if (after && ghost) drawGhost(m, m.field.resolve(morphPx(q, a)), makePen(g, scale), view);
    drawLines(g, view, after ? morphPoints(m.field, morphPx(q, a), m.p) : m.p, a, lines || chosen(a), { k: scale * k, values, dots: marks, ...(values && after && { use: morphed(q, a).after }) });
  }, [q.src, m.f.m]);
};

// ---------- Stor bild och riktvärden ----------

const stamp = () => new Date().toLocaleDateString('sv-SE'), shotDate = (demo) => stamp() + (demo ? ' (exempel)' : '');
const shotFoot = (rows, own) => [
  ...(rows.length ? ['Minus betyder bakom linjen och plus framför.'] : []), ...(rows.some((r) => r.key === 'eLs' || r.key === 'eLi') ? [`E-line: ${LINE_INFO.eline.lead}`] : []),
  ...(rows.some((r) => r.ref) ? [REF_NOTE] : []), ...(own === false ? ['Skala: schablon, 117 mm mellan näsrot och haktipp. Måtten kan slå fel med cirka 10 %.'] : []),
];
// Bilden sparas som den ser ut i steget Testa, med eller utan punkter och linjer.
const SHOT_KEYS = [...new Set([...Object.values(LINE_KEYS).flat(), 'tip', 'hump', 'blSn', 'fold', 'gonial', 'neck', 'throat', 'sag'])];
function bigPhoto(side) {
  const q = S.sides[side], a = result(q), { from, after } = morphed(q, a), lines = morphLines(a), look = { marks: S.marks, lines, k: 1 };
  const measures = SHOT_KEYS.filter((k) => k in from).map((k) => { const u = unitOf(k), d = Math.round(after[k]) - Math.round(from[k]); return { key: k, name: MORPH_LABELS[k] || lineLabel(k), from: oneText(k, from[k]), to: oneText(k, after[k]), d, diff: `${fmt(d)}${u}`, ref: REF[k] ? refText({ ref: REF[k], unit: u }) : '' }; }).filter((r) => r.d);
  return openShot({
    title: `${SIDE[side].name} sida med ändringar`, date: shotDate(S.demo), measures, foot: shotFoot(measures, a.scaleKnown), changes: changeRows([q]).map(([name, [text]]) => [name, text]),
    image: tile(q, BIG, SCALE, true, { ...look, values: lines.size === 1 }), original: tile(q, SMALL, SCALE, false, { ...look, k: 0.5 }),
  }, `sidoprofil-${side === 'right' ? 'hoger' : 'vanster'}-${stamp()}.jpg`);
}
function pickLine(k, on) { if (on) { S.linesOn = true; S.info = k; } else if (S.info === k) S.info = ''; }
// n: '' för fotona och '3' för 3D-läget.
function drawTools(n) {
  if (!n) { $('show-near').hidden = !TAB_NEAR[S.tab]; $('show-near').textContent = S.near ? 'Hela profilen' : 'Närbild'; }
  $(`show-marks${n}`).textContent = S.marks ? 'Dölj punkter' : 'Visa punkter';
  $(`show-lines${n}`).textContent = S.linesOn && S.lines.size ? 'Dölj linjer' : 'Visa linjer';
}
const flipLines = () => { if (S.linesOn && S.lines.size) S.linesOn = false; else { S.linesOn = true; if (!S.lines.size) S.lines.add('bl'); } };
// Utsnittet i rutan om riktvärden: det som linjen handlar om, i den profil som syns just nu.
function infoPhoto(group) {
  const m = prepMorph(), a = result(), px = morphPx(P, a), now = step === 'morph', p = now ? morphPoints(m.field, px, m.p) : m.p, U = faceLengthPx(p), d = a.dir;
  const box = (x0, x1, y, y1) => ({ x: Math.min(d * x0, d * x1), y, w: x1 - x0, h: y1 - y }), f = (k) => d * p[k].x;
  const rect = group === 'bl' ? box(f('n') - 0.7 * U, f('n') + 0.7 * U, p.n.y - 0.32 * U, p.pog.y + 0.26 * U) : group === 'vector' ? box(f('co') - 0.5 * U, f('co') + 0.5 * U, p.co.y - 0.2 * U, p.ch.y + 0.3 * U)
    : group === 'nla' ? box(f('sn') - 0.45 * U, f('sn') + 0.5 * U, p.pn.y - 0.25 * U, p.li.y + 0.14 * U) : box(f('sn') - 0.42 * U, f('sn') + 0.42 * U, p.pn.y - 0.1 * U, p.pog.y + 0.13 * U);
  return photoTile(INFO_PIC, 2.5, now ? m.m.render(px) : m.base, [1, 0, 0, 1, 0, 0], rect, (g, view) => { drawInfo(g, view, p, a, group, 2.5); }, [P.src, m.f.m]);
}
function infoPhotos(group) {
  const a = result(), v = morphed(P, a), now = step === 'morph';
  openInfo({ groups: [...visible(a, Object.keys(REF_KEYS))], values: () => ({ from: v.from, to: now ? v.after : v.from }), picture: infoPhoto }, group);
}
const table = (caption, heads, rows) => el('table', {}, el('caption', { className: 'vh', textContent: caption }),
  el('thead', {}, el('tr', {}, el('td'), ...heads.map((t) => el('th', { scope: 'col', textContent: t })))),
  el('tbody', {}, ...rows.map(([label, cells, mark]) => el('tr', { className: mark ? 'mark' : '' }, el('th', { scope: 'row', textContent: label.replace('E-line', 'E-\u2060line') }), ...cells.map((t) => el('td', { className: t === SAME ? 'same' : '', textContent: t }))))));

function panelBoth() {
  const list = have().map((side) => { const q = S.sides[side], a = result(q); return { side, q, a, amt: q.amt, ...morphed(q, a) }; });
  const any = list.some((s) => moved(s.amt)), t = changesText(list), heads = list.map((s) => SIDE[s.side].name);
  $('both-lead').textContent = t.lead;
  $('both-body').textContent = t.body; $('both-body').hidden = !t.body;
  $('both-seg').hidden = !any;
  $('show-after').setAttribute('aria-pressed', !S.before); $('show-before').setAttribute('aria-pressed', S.before);
  $('both-pics').replaceChildren(...list.map(({ side, q }) => {
    const c = tile(q, PAIR, 2.4, !S.before, { marks: S.marks, lines: morphLines(result(q)) }); c.setAttribute('role', 'img');
    c.setAttribute('aria-label', `${SIDE[side].name} sida${S.before || !moved(q.amt) ? ', original' : ', med dina ändringar'}`);
    return el('figure', {}, zoomable(c, { sharp: () => tile(q, PAIR, 6, !S.before, { marks: S.marks, lines: morphLines(result(q)) }) }), el('figcaption', { textContent: `${SIDE[side].name} sida` }), el('button', { type: 'button', textContent: moved(q.amt) ? 'Ändra' : 'Testa ändringar', onclick: () => go('morph', side) }),
      ...(moved(q.amt) ? [el('button', { type: 'button', className: 'big-one', textContent: 'Spara stor bild', onclick: () => bigPhoto(side) })] : []));
  }));
  $('both-changes').hidden = !any;
  if (any) {
    $('both-changes').replaceChildren(
      el('h3', { textContent: 'Dina ändringar' }), table('Dina ändringar per sida', heads, changeRows(list).map((r) => [...r, true])),
      el('h3', { textContent: 'Måtten före och efter' }), table('Måtten före och efter per sida', heads, changeKeys(list).map((k) => [FULL[k], list.map((s) => stepText(k, s.from[k], s.after[k]))])));
  }
  const missing = SIDES.find((s) => !S.sides[s]);
  $('both-add').hidden = !missing; $('both-diff').hidden = !!missing;
  if (missing) { $('both-add-text').textContent = `Du har bara en bild av ${SIDE[other(missing)].low} sida. Lägg till ${SIDE[missing].low} sida för att se om de skiljer sig åt.`; $('both-add-go').textContent = `Lägg till ${SIDE[missing].low} sida`; return; }
  const d = diffSides(list[0].a, list[1].a, DIFF_KEYS);
  $('both-diff').replaceChildren(el('h3', { textContent: 'Skillnad mellan sidorna på dina foton' }), el('p', { textContent: sidesText(d) }),
    table('Mått på originalbilderna', [...heads, 'Skillnad'], d.map((q) => [FULL[q.key], [oneText(q.key, q.right), oneText(q.key, q.left), diffText(q)], q.clear])),
    el('p', { className: 'fine', textContent: SIDES_NOTE }));
}

// ---------- Kortet ----------

// under: [bild, matris] som ritas först och fyller det som huvudbilden inte täcker.
function photoTile(size, scale, src, m, rect, overlay, under) {
  const c = document.createElement('canvas'); c.width = size.w * scale; c.height = size.h * scale;
  const g = c.getContext('2d'); g.fillStyle = '#e9e2df'; g.fillRect(0, 0, c.width, c.height);
  // Fyll rutan helt; utsnittet växer på den kortare ledden.
  const s = Math.min(c.width / rect.w, c.height / rect.h);
  const view = [s, 0, 0, s, c.width / 2 - (rect.x + rect.w / 2) * s, c.height / 2 - (rect.y + rect.h / 2) * s];
  for (const [img, t] of [...(under ? [under] : []), [src, m]]) { g.save(); g.imageSmoothingQuality = 'high'; g.transform(...view); g.transform(...t); g.drawImage(img, 0, 0); g.restore(); }
  overlay?.(g, view);
  return c;
}

function cardData() {
  const on = onCard(), use = on.photos ? have() : [], pair = use.length > 1, part = on.scan ? scanPart : null, size = pair ? PAIR : PHOTO, changed = S.withMorph && use.some((s) => moved(S.sides[s].amt));
  const sides = use.map((side) => {
    const q = S.sides[side], f = frame(false, q), p = mapPts(f.m, q.pts), a = result(q);
    const photo = photoTile(size, 3.2, q.src, f.m, faceRect(p, f), (g, view) => drawLines(g, view, p, a, visible(a, Object.keys(GROUPS)), { k: pair ? 1.9 : 2.3, values: false }));
    return { side, a, photo, amt: q.amt, ...(changed && { ...morphed(q, a), before: tile(q, PAIR, 3.2, false), changed: tile(q, PAIR, 3.2, true, { ghost: false }) }) };
  });
  const diffs = pair ? diffSides(sides[0].a, sides[1].a, Object.keys(sides[0].a.v).filter((k) => !['nose', 'tip', 'fold'].includes(k))) : [];
  const qs = questions(sides, S.ctx, diffs, on.scan ? { asym: scan.asymClear() } : null);
  return { sides, diffs, changed, scan: part, front: (sides.length || part) && frontOnCard() ? front.cardPart() : null, notes: S.notes, qs, questions: qs.filter((q) => !S.off.has(q.id)).map((q) => q.text), date: new Date().toLocaleDateString('sv-SE') + ((use.length ? S.demo : S.scan?.demo) ? ' (exempel)' : '') };
}

const tick = (text, checked, onchange, id) => { const i = el('input', { type: 'checkbox', checked, onchange, id }); return el('label', { className: 'tick' }, i, el('span', { textContent: text })); };
let sheetTimer = 0;
function panelCard() {
  const c = cardData();
  const fill = (id, nodes) => { const f = $(id), at = document.activeElement?.id; f.replaceChildren(f.querySelector('legend'), ...nodes); if (at && f.querySelector(`#${at}`)) $(at).focus(); };
  fill('ctx', Object.entries(CONTEXT).map(([k, t]) => tick(t, !!S.ctx[k], (e) => { S.ctx[k] = e.target.checked; render(); }, `ctx-${k}`)));
  fill('qs', c.qs.map((q) => tick(q.text, !S.off.has(q.id), (e) => { e.target.checked ? S.off.delete(q.id) : S.off.add(q.id); drawSheet(); }, `q-${q.id}`)));
  const on = onCard(); $('morph-tick').hidden = !((on.photos && have().some((s) => moved(S.sides[s].amt))) || (on.scan && scan.changed()) || (front.ready() && front.changed()));
  drawSheet(c);
}
zoomable($('sheet'), { sharp: () => { const d = canvasDoc(3); layoutCard(d, cardData()); return d.canvas; } }); zoomable($('shot-img'));
function drawSheet(c = cardData()) {
  if (!c.sides.length && !c.scan) return; // skanningens bilder är på väg
  const d = canvasDoc(2.2), s = $('sheet'); layoutCard(d, c);
  const all = d.canvas; s.width = all.width; s.height = all.height; s.getContext('2d').drawImage(all, 0, 0);
  say('save-msg');
}

async function save(kind) {
  const c = cardData(); if (!c.sides.length && !c.scan) return;
  const name = `sidoprofil-${stamp()}.${kind}`;
  let blob;
  if (kind === 'pdf') { const d = pdfDoc(); layoutCard(d, c); blob = d.blob('Sidoprofil inför konsultation'); }
  else { const d = canvasDoc(3); layoutCard(d, c); blob = await new Promise((r) => d.canvas.toBlob(r, 'image/png')); }
  await saveBlob(blob, name, (t) => say('save-msg', t));
}

// ---------- Navigering ----------

const steps = () => (S.mode === 'scan' ? SCAN_STEPS : S.mode === 'front' ? FRONT_STEPS : STEPS);
const calibrated = (q) => q.set.por && q.set.or && Math.abs(q.calib.or.x - q.calib.por.x) >= 25;
const reachable = (s) => (s === 'photo' || s === 'scan' || s === 'front' ? true : s === 'fpts' ? !!S.front : s === 'fedit' ? front.ready() : s === 'turn' ? !!S.scan : isScan(s) || (s === 'card' && S.mode === 'scan') ? scan.ready() : reachPhoto(s));
const reachPhoto = (s) => have().length > 0 && (s === 'level' || have().every((k) => calibrated(S.sides[k])));
// Sidan som återstår i ett steg där båda ska gås igenom.
const pending = (st, not) => have().find((s) => s !== not && (st === 'level' ? !calibrated(S.sides[s]) : ['points', 'morph'].includes(st) && !S.sides[s].seen.has(st)));
function drawSteps() {
  $('steps').replaceChildren(...steps().map(([id, name]) => {
    const b = el('button', { type: 'button', textContent: name, disabled: !reachable(id), onclick: () => go(id) });
    if (id === (step === 'sclera' ? 'analysis' : step)) b.setAttribute('aria-current', 'step');
    return el('li', {}, b);
  }));
  $('steps').querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function drawNext() {
  const wait = pending(step, S.side), n = have().length;
  $('next').textContent = wait ? `Vidare till ${SIDE[wait].low} sida` : {
    photo: n === 1 ? 'Fortsätt med en sida' : 'Vidare', level: n > 1 ? 'Räta upp bilderna' : 'Räta upp bilden', analysis: 'Testa förändringar',
    morph: n > 1 ? 'Jämför sidorna' : 'Visa sammanställning', both: 'Gör ett kort', card: S.mode === 'scan' ? 'Öppna en ny skanning' : 'Byt bilder', sclera: 'Klar',
    turn: 'Vidare till punkterna', marks: 'Visa i 3D', form: 'Gör ett kort', fpts: 'Testa förändringar', fedit: have().length ? 'Till sidobilderna' : 'Lägg till sidobilder',
  }[step] || 'Vidare';
  $('next').disabled = step === 'photo' ? !n : step === 'scan' ? !S.scan : step === 'front' ? !S.front : step === 'fpts' ? !front.ready() : step === 'turn' ? !scan.ready() : step === 'level' ? !calibrated(P) : false;
}

function go(to, side = S.side) {
  setFull(false);
  const from = step;
  step = to; S.raw = false;
  if (isScan(to)) S.mode = 'scan'; else if (isFront(to)) S.mode = 'front'; else if (to !== 'card' && to !== 'start') S.mode = 'photo';
  if (!['turn', 'marks', 'form'].includes(to)) scan.leave();
  front.leave();
  use(S.sides[side] ? side : have()[0] || 'right');
  document.body.dataset.step = to;
  $('panel').scrollTop = 0;
  stage.size(); enter(from === 'level' && to === 'points');
}

// Visar steget för den valda sidan.
function enter(turn = false) {
  if (isFront(step)) { front.enter(); render(); drawSteps(); if (step !== 'front') fitStage(); return; }
  if (step === 'card') { scanPart = null; if (onCard().scan) loadScanPart(); }
  if (P) {
    if (['points', 'analysis', 'sclera', 'morph'].includes(step)) findPoints();
    if (step === 'both' || (step === 'card' && onCard().photos)) have().forEach((s) => findPoints(S.sides[s]));
    turn ||= step === 'points' && !P.seen.has(step);
    P.seen.add(step);
    S.nearPts = S.nearPts && step === 'points' && !turn ? groupOf(P.psel) : '';
  }
  render(); drawSteps(); if (P) fitStage();
  if (turn && P) swing();
}

function next() {
  if (step === 'sclera') return go('analysis');
  if (step === 'fedit') return go(have().length && reachable('morph') ? 'morph' : 'photo');
  if (step === 'card') return S.mode === 'scan' ? go('scan') : showSlots();
  const wait = pending(step, S.side), to = wait ? step : after(1);
  return go(to, wait || pending(to));
}

function fitStage() {
  if (isFront(step)) { if (S.front && step !== 'front') stage.fit(front.rect(step)); return; }
  if (step === 'level') stage.fit({ x: 0, y: 0, w: P.src.width, h: P.src.height });
  else if (step === 'sclera') {
    const E = P.eye, src = E.src[E.shot], { por, or } = E.pts[E.shot]; if (!src) return;
    if (por && or && (E.sel === 'iris' || E.sel === 'lid')) {
      const L = Math.hypot(or.x - por.x, or.y - por.y);
      stage.fit({ x: or.x - 0.25 * L, y: or.y - 0.44 * L, w: 0.5 * L, h: 0.46 * L });
    } else stage.fit({ x: 0, y: 0, w: src.width, h: src.height });
  } else if (['points', 'analysis', 'morph'].includes(step)) { const f = frame(), p = mapPts(f.m); const near = isNear(); stage.fit(near === 'nose' ? noseRect(p) : near ? neckRect(p, f) : faceRect(p, f, step === 'points' ? -0.06 : 0)); }
}

// Visa att bilden rätas upp, i stället för att bara byta den.
function swing() {
  const f = frame(); if (calm.matches || Math.abs(f.rot) < 0.01) return;
  const t0 = performance.now(), final = scene;
  const tickFn = (t) => {
    if (scene !== final) return;
    const k = Math.min(1, (t - t0) / 650), e = 1 - (1 - k) ** 3;
    if (k < 1) { stage.set({ image: P.src, m: f.at(f.rot * e), points: [] }); requestAnimationFrame(tickFn); } else stage.set(final);
  };
  tickFn(t0);
}

// ---------- Startbilden ----------

function drawHero() {
  const c = $('hero'), b = c.getBoundingClientRect(); if (!b.width) return;
  const r = Math.min(2, devicePixelRatio || 1); c.width = b.width * r; c.height = b.height * r;
  const g = c.getContext('2d'), s = Math.max(b.height / 252, Math.min(b.width / 330, b.height / 215)) * r;
  const m = similarity(0, s, { x: 28, y: 6 }, { x: c.width * 0.42, y: c.height * 0.5 });
  g.setTransform(...m); drawHead(g); g.setTransform(1, 0, 0, 1, 0, 0);
  const p = {}; for (const k in DEMO_TRUTH) p[k] = { x: DEMO_TRUTH[k][0], y: DEMO_TRUTH[k][1] };
  const { por, or, ...lvl } = p, a = analyse({ lvl, raw: lvl, dir: 1, faceMm: null, pitch: 0 });
  drawLines(g, m, lvl, a, new Set(['bl', 'tvl', 'eline']), { k: r * Math.max(1, Math.min(1.35, b.height / 420)), values: false });
}

// ---------- Händelser ----------

for (const n of document.querySelectorAll('[data-nudge]')) {
  const dirs = [['Vänster', -1, 0, 'M15 5l-7 7 7 7'], ['Höger', 1, 0, 'M9 5l7 7-7 7'], ['Upp', 0, -1, 'M5 15l7-7 7 7'], ['Ned', 0, 1, 'M5 9l7 7 7-7']];
  n.append(...dirs.map(([name, x, y, d]) => {
    const b = el('button', { type: 'button', onclick: () => nudge(x, y) }); b.setAttribute('aria-label', `Flytta punkten: ${name.toLowerCase()}`);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 24 24');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('d', d); svg.append(path); b.append(svg); return b;
  }));
}
for (const n of ['', '3']) {
  $(`show-marks${n}`).onclick = () => { S.marks = !S.marks; render(); };
  $(`show-lines${n}`).onclick = () => { flipLines(); if (n && S.linesOn) scan.toSide(); render(); };
}
$('big').onclick = () => bigPhoto(S.side);
$('ref-info').onclick = () => infoPhotos(S.info || [...S.lines][0] || 'eline');
for (const id of ['info', 'shot']) { $(`${id}-close`).onclick = () => $(id).close(); $(id).onclick = (e) => { if (e.target === $(id)) $(id).close(); }; }
$('home').onclick = () => go('start');
$('go-photo').onclick = () => go('photo');
$('go-demo').onclick = $('demo2').onclick = loadDemo;
$('restart').onclick = () => { clearPhotos(); go('photo'); };
$('go-front').onclick = $('photo-front').onclick = () => go('front');
$('front-photo').onclick = () => go('photo');
$('to-front').onclick = () => go(front.ready() ? 'fedit' : 'front');
$('front-file').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; loadFront(f); };
$('front-demo').onclick = () => front.demo().catch(() => say('front-msg', 'Exempelbilden gick inte att öppna.'));
$('f-marks').onclick = () => { S.marks = !S.marks; render(); };
$('pupil-mm').oninput = (e) => { const v = +e.target.value; S.pupilMm = v >= 50 && v <= 78 ? v : null; render(); };
$('go-scan').onclick = $('photo-scan').onclick = () => go('scan');
$('scan-photo').onclick = () => go('photo');
if (!can3D()) say('scan-msg', 'Webbläsaren kan inte visa 3D. Uppdatera den, eller prova en annan.');
$('eye-camera').hidden = !camera;
$('use-camera').onclick = () => shoot(SIDES.filter((s) => !S.sides[s]));
$('eye-file').onchange = async (e) => {
  const file = e.target.files[0], shot = P.eye.shot; e.target.value = ''; say('eye-msg'); if (!file) return;
  const url = URL.createObjectURL(file);
  try { const img = new Image(); img.src = url; await img.decode(); setShot(shot, toCanvas(img, img.naturalWidth, img.naturalHeight)); } catch { say('eye-msg', 'Bilden gick inte att öppna. Prova en JPEG eller PNG.'); } finally { URL.revokeObjectURL(url); }
};
$('eye-camera').onclick = async () => {
  say('eye-msg');
  try { const [r] = await openCamera([{ dir: SIDE[S.side].dir }]); if (r) setShot(P.eye.shot, toCanvas(r.canvas, r.canvas.width, r.canvas.height)); } catch { say('eye-msg', 'Kameran går inte att använda här. Välj en bild i stället.'); $('eye-camera').hidden = true; }
};
$('eye-main').onclick = () => setShot(P.eye.shot, P.src, { por: { ...P.calib.por }, or: { ...P.calib.or } });
$('eye-demo').onclick = () => {
  for (const [shot, o] of [['level', { tilt: 1 }], ['relaxed', { tilt: -10, gaze: 2.6 }]]) { const d = demoPhoto({ dir: SIDE[S.side].dir, ...o }); setShot(shot, d.canvas, { por: d.por, or: d.or, iris: d.iris, lid: d.lid }); }
};
$('eye-clear').onclick = () => { P.eye.src[P.eye.shot] = null; P.eye.pts[P.eye.shot] = {}; P.eye.sel = 'por'; P.undo = []; render(); };
$('undo').onclick = () => (isFront(step) ? front.undo() : undo());
$('refit').onclick = fitStage;
// Bildytan i helskärm, med samma punkter och knappar som annars.
const REST = ['header', 'footer', '#panel', '#sides'].map((q) => document.querySelector(q));
function setFull(on) {
  if (document.body.hasAttribute('data-full') === on) return;
  document.body.toggleAttribute('data-full', on); $('full').setAttribute('aria-pressed', on); $('full').setAttribute('aria-label', on ? 'Stäng helskärm' : 'Visa i helskärm');
  for (const n of REST) n.inert = on;
}
$('full').onclick = () => setFull(!document.body.hasAttribute('data-full'));
addEventListener('keydown', (e) => { if (e.key === 'Escape') setFull(false); });
$('show-near').onclick = () => { S.near = !S.near; fitStage(); render(); };
$('next-pt').onclick = () => {
  const ids = Object.keys(POINTS); P.ok.add(P.psel); P.soft[P.psel] = false;
  const i = ids.indexOf(P.psel), rest = [...ids.slice(i + 1), ...ids.slice(0, i)];
  pickPoint(rest.find((id) => P.soft[id] && !P.ok.has(id)) || rest.find((id) => !P.ok.has(id)) || P.psel);
};
for (const [id, raw] of [['pose-lvl', false], ['pose-raw', true]]) $(id).onclick = () => { S.raw = raw; render(); };
$('face-mm').oninput = (e) => { const v = +e.target.value; S.faceMm = v >= 80 && v <= 150 ? v : null; render(); };
// Slås kopplingen på får överkäken samma vridning som underkäken, på båda sidorna.
$('bite-on').onchange = (e) => { S.bite = e.target.checked; if (S.bite) for (const s of have()) S.sides[s].amt.rotU = S.sides[s].amt.rot; render(); };
$('reset').onclick = () => { P.amt = { ...START }; render(); };
$('copy').onclick = () => { S.sides[other(S.side)].amt = { ...P.amt }; render(); };
for (const [id, before] of [['show-after', false], ['show-before', true]]) $(id).onclick = () => { S.before = before; render(); };
$('both-add-go').onclick = showSlots;
const hold = (v) => () => { if (holding !== v) { holding = v; render(); } };
$('compare').onpointerdown = hold(true);
for (const t of ['onpointerup', 'onpointerleave', 'onpointercancel', 'onblur', 'onkeyup']) $('compare')[t] = hold(false);
$('compare').onkeydown = (e) => { if (e.key === ' ' || e.key === 'Enter') hold(true)(); };
$('compare').oncontextmenu = (e) => e.preventDefault();
$('notes').oninput = (e) => { S.notes = e.target.value; clearTimeout(sheetTimer); sheetTimer = setTimeout(drawSheet, 250); };
$('with-morph').onchange = (e) => { S.withMorph = e.target.checked; drawSheet(); if (onCard().scan) loadScanPart(); };
$('save-pdf').onclick = () => save('pdf'); $('save-png').onclick = () => save('png');
const after = (d) => { const order = ['start', ...steps().map((q) => q[0])]; return order[Math.max(0, order.indexOf(step) + d)]; };
$('back').onclick = () => go(step === 'sclera' ? 'analysis' : after(-1));
$('next').onclick = next;
// Två släppta bilder blir höger och vänster. En ensam hamnar på en tom plats, annars byts den sida som visas.
async function dropFiles(files) {
  const free = S.demo ? SIDES : SIDES.filter((s) => !S.sides[s]), to = files.length > 1 ? SIDES : [free[0] || S.side];
  for (const [i, f] of files.entries()) await loadFile(f, to[i]);
}
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => {
  e.preventDefault(); const files = [...(e.dataTransfer?.files || [])], pics = files.filter((x) => x.type.startsWith('image/')).slice(0, 2);
  if (files.some((f) => /\.(obj|glb|gltf|ply|stl|zip|usdz)$/i.test(f.name))) { go('scan'); scan.open(files); } else if (pics.length) { if (isFront(step)) loadFront(pics[0]); else dropFiles(pics); }
});

const heroRo = new ResizeObserver(drawHero); heroRo.observe($('hero').parentElement);
document.fonts?.ready.then(() => { drawHero(); render(); });
restart(); // nollställer även fält som webbläsaren minns från förra besöket
drawSteps();

if (!hosted && 'serviceWorker' in navigator && isSecureContext && self === top) {
  const sw = navigator.serviceWorker, had = !!sw.controller;
  // En ny version visas direkt, men bara från startsidan så att inga foton går förlorade.
  sw.addEventListener('controllerchange', () => { if (had && step === 'start') location.reload(); });
  sw.register('sw.js').then((r) => document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); })).catch(() => {});
}
