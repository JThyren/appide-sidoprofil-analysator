// Flödet: start → foto → vågrät → punkter → analys → testa → kort.
import {
  apply, invert, similarity, levelRotation, headPitch, dirOf, analyse, measure, measureJaw, faceLengthPx,
} from './geometry.js';
import { detect } from './detect.js';
import { makeField, makeMorpher, morphPoints, toPx, moves, CONTROLS, START } from './morph.js';
import { Stage } from './stage.js';
import { drawLines, makePen, COLORS, fmt, plain } from './overlay.js';
import { compareSclera, complete, LEVEL_MAX } from './sclera.js';
import { CALIB, POINTS, EYE_POINTS, EYE_SHOTS, scleraText, GROUPS, CONTEXT, MORPH_TABS, MORPH_ROWS, MORPH_LABELS, MORPH_SHORT, explain, posture, questions } from './text.js';
import { focal35 } from './exif.js';
import { demoPhoto, drawHead, DEMO_TRUTH } from './demo.js';
import { cameraPossible, openCamera } from './camera.js';
import { layoutCard, valueText, refText, PHOTO, MORPH } from './card.js';
import { pdfDoc, canvasDoc } from './pdf.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const STEPS = [['photo', 'Foto'], ['level', 'Vågrät'], ['points', 'Punkter'], ['analysis', 'Analys'], ['morph', 'Testa'], ['card', 'Kort']];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
// Artefaktkopian (scripts/artifact.mjs) saknar kamera, service worker och vanliga nedladdningar.
const hosted = 'hosted' in document.documentElement.dataset;

const fresh = () => ({
  src: null, demo: null, levelKnown: false, note: '',
  calib: null, set: { por: false, or: false }, sel: 'por',
  pts: null, soft: {}, touched: new Set(), ok: new Set(), contour: null, key: '', quality: '',
  psel: 'n', group: 'bl', raw: false, faceMm: null,
  eye: { shot: 'relaxed', sel: 'por', src: {}, pts: { relaxed: {}, level: {} } },
  amt: { ...START }, tab: 'upper', ctx: {}, off: new Set(), notes: '', withMorph: false, undo: [],
});
let S = fresh(), step = 'start', morph = null;

// ---------- Bild in ----------

const MAX = 2400;
function toCanvas(img, w, h) {
  const k = Math.min(1, MAX / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

function begin(canvas, extra = {}) {
  S = Object.assign(fresh(), { src: canvas }, extra);
  morph = null;
  const { width: w, height: h } = canvas;
  S.calib ??= { por: { x: w * 0.42, y: h * 0.46 }, or: { x: w * 0.62, y: h * 0.46 } };
  $('face-mm').value = ''; $('notes').value = ''; $('with-morph').checked = false;
  go('level');
}

async function loadFile(file) {
  say('photo-msg');
  if (!file) return;
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const f = focal35(await file.slice(0, 262144).arrayBuffer());
    const small = Math.min(img.naturalWidth, img.naturalHeight) < 500;
    const note = small ? 'Bilden har låg upplösning, så punkterna blir osäkrare. Använd originalet om du har det.'
      : f && f < 45 ? `Bilden är tagen utan zoom (${f} mm). Det går bra om kameran stod minst 1,5 meter bort. Var den närmare ser näsan större ut och hakan mindre.` : '';
    begin(toCanvas(img, img.naturalWidth, img.naturalHeight), { note });
  } catch {
    say('photo-msg', 'Bilden gick inte att öppna. Prova en JPEG eller PNG.');
  } finally { URL.revokeObjectURL(url); }
}

function loadDemo() {
  const d = demoPhoto();
  begin(d.canvas, { demo: d, calib: { por: d.por, or: d.or }, set: { por: true, or: true }, levelKnown: true });
}

function say(id, text) { $(id).textContent = text || ''; $(id).hidden = !text; }

// ---------- Koordinater ----------

// Bild → värld. Världen är huvudet i lagom storlek, med skallen vågrät (eller som på fotot).
function frame(raw = false) {
  const { por, or } = S.calib, dir = dirOf(por, or), L0 = Math.max(20, Math.hypot(or.x - por.x, or.y - por.y));
  const k = Math.min(1.5, 1300 / (4 * L0)), L = L0 * k, W = Math.round(3.9 * L), H = Math.round(4 * L);
  const target = { x: dir > 0 ? 1.35 * L : W - 1.35 * L, y: 1.55 * L };
  const rot = levelRotation(por, or);
  return { dir, L, W, H, por: target, rot, at: (r) => similarity(r, k, por, target), m: similarity(raw ? 0 : rot, k, por, target) };
}
const mapPts = (m, pts = S.pts) => Object.fromEntries(Object.entries(pts).map(([k, p]) => [k, apply(m, p)]));

function levelled() {
  const f = frame(), c = document.createElement('canvas'); c.width = f.W; c.height = f.H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high'; g.setTransform(...f.m); g.drawImage(S.src, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0);
  return { f, c, g };
}

function result() {
  const f = frame();
  const a = analyse({ lvl: mapPts(f.m), raw: mapPts(frame(true).m), dir: f.dir, faceMm: S.faceMm, pitch: headPitch(S.calib.por, S.calib.or), levelKnown: S.levelKnown, eyeChecked: !S.soft.co && !S.soft.ch });
  a.eye = compareSclera(S.eye.pts.relaxed, S.eye.pts.level, f.L * a.mmPerPx);
  return a;
}

// Utsnitt runt ansiktet, med plats för siffror framför profilen.
function faceRect(p, f, pad = 0) {
  const U = faceLengthPx(p), back = f.dir * f.por.x - 0.12 * f.L - pad * U, front = f.dir * p.pn.x + (0.46 + pad) * U;
  const y = p.n.y - (0.42 + pad) * U, y1 = Math.max(p.pog.y + (0.33 + pad) * U, Math.min(p.c.y + (0.1 + pad) * U, p.pog.y + 0.6 * U));
  return { x: f.dir > 0 ? back : -front, y, w: front - back, h: y1 - y };
}

// ---------- Punkter ----------

function findPoints() {
  const { por, or } = S.calib, key = [por.x, por.y, or.x, or.y].map((v) => v.toFixed(2)).join();
  if (S.key === key) return;
  const { f, c, g } = levelled(), back = invert(f.m);
  const r = detect(g.getImageData(0, 0, c.width, c.height), f.por, apply(f.m, or));
  const next = S.pts ? { ...S.pts } : {};
  for (const id in r.pts) if (!S.touched.has(id)) { next[id] = apply(back, r.pts[id]); S.soft[id] = !r.found.includes(id); }
  S.pts = next; S.key = key; S.quality = r.quality; S.found = r.found.length;
  S.contour = r.contour?.map((p) => apply(back, p)) ?? null;
  if (S.demo && !S.touched.size) for (const id of ['co', 'ch', 'go']) { S.pts[id] = S.demo.at(id); S.soft[id] = false; }
  if (!S.touched.size) S.psel = Object.keys(POINTS).find((id) => S.soft[id]) || 'n';
}

const snapshot = () => { S.undo.push(JSON.stringify({ calib: S.calib, set: S.set, pts: S.pts, soft: S.soft, touched: [...S.touched], ok: [...S.ok], key: S.key, eyePts: S.eye.pts })); if (S.undo.length > 60) S.undo.shift(); };
function undo() {
  const u = S.undo.pop(); if (!u) return;
  const { eyePts, ...o } = JSON.parse(u);
  S.eye.pts = eyePts;
  Object.assign(S, o, { touched: new Set(o.touched), ok: new Set(o.ok) });
  render();
}

function placePoint(id, w) {
  if (step === 'sclera') { S.eye.pts[S.eye.shot][id] = { x: w.x, y: w.y }; return; }
  if (step === 'level') {
    const q = apply(invert(scene.m), w);
    S.calib[id] = { x: Math.max(0, Math.min(S.src.width, q.x)), y: Math.max(0, Math.min(S.src.height, q.y)) };
    S.set[id] = true;
  } else {
    S.pts[id] = apply(invert(scene.m), w);
    S.touched.add(id); S.ok.add(id); S.soft[id] = false;
  }
}

let scene = null;
const stage = new Stage($('stage'), {
  select(id) { if (step === 'sclera') S.eye.sel = id; else if (step === 'level') S.sel = id; else S.psel = id; render(); },
  begin() { snapshot(); },
  move(id, w) { placePoint(id, w); render(true); },
  end(id) {
    if (step === 'sclera') {
      // Hoppa till nästa osatta punkt, och zooma in på ögat när skallen är klar.
      const p = S.eye.pts[S.eye.shot], next = Object.keys(EYE_POINTS).find((k) => !p[k]);
      if (next) { pickEye(next); return; }
    }
    if (step === 'level' && id === 'por' && !S.set.or) S.sel = 'or'; render(); },
  nudge,
  moved(v) { $('refit').hidden = !v; },
});
function nudge(dx, dy) {
  const id = step === 'sclera' ? S.eye.sel : step === 'level' ? S.sel : S.psel, q = scene.points.find((p) => p.id === id), s = 0.75 / stage.view[0];
  if (!q) return;
  snapshot(); placePoint(id, { x: q.p.x + dx * s, y: q.p.y + dy * s }); render();
}

// ---------- Rendering per steg ----------

const visible = (a, list) => new Set(list.filter((g) => g !== 'vector' || a.vector !== 'unknown'));

function buildScene() {
  if (step === 'level') {
    const { por, or } = S.calib;
    return {
      image: S.src, m: [1, 0, 0, 1, 0, 0], movable: true, selected: S.sel,
      points: ['por', 'or'].filter((id) => S.set[id]).map((id) => ({ id, p: S.calib[id], label: CALIB[id].name })),
      overlay(g, view) {
        if (!S.set.por || !S.set.or) return;
        const pen = makePen(g), dx = or.x - por.x, dy = or.y - por.y, t = (S.src.width * 2) / Math.hypot(dx, dy);
        const at = (k) => apply(view, { x: por.x + dx * k, y: por.y + dy * k }), c = apply(view, por);
        pen.line([{ x: 0, y: c.y }, { x: stage.w, y: c.y }], COLORS.level, { w: 1, dash: [4, 6], halo: 0.8 });
        pen.line([at(-t), at(t)], COLORS.bl);
      },
    };
  }
  if (step === 'sclera') {
    const E = S.eye, p = E.pts[E.shot];
    return {
      image: E.src[E.shot], m: [1, 0, 0, 1, 0, 0], movable: true, sticky: true, selected: E.sel,
      points: Object.keys(EYE_POINTS).filter((id) => p[id]).map((id) => ({ id, p: p[id], label: EYE_POINTS[id].name })),
      overlay(g, view) { if (p.por && p.or) makePen(g).line([apply(view, p.por), apply(view, p.or)], COLORS.bl, { w: 1.5 }); },
    };
  }
  const f = frame(step === 'analysis' && S.raw);
  if (step === 'points') {
    const p = mapPts(f.m);
    return { image: S.src, m: f.m, movable: true, selected: S.psel, points: Object.keys(POINTS).map((id) => ({ id, p: p[id], label: POINTS[id].name, soft: S.soft[id] })) };
  }
  if (step === 'analysis') {
    const p = mapPts(f.m), a = result(), all = S.group === 'all';
    return { image: S.src, m: f.m, points: [], overlay: (g, view) => drawLines(g, view, p, a, visible(a, all ? Object.keys(GROUPS) : [S.group]), { values: !all, use: S.raw ? a.rawV : a.v }) };
  }
  // Testa
  prepMorph();
  const amt = toPx(S.amt, result().mmPerPx), T = morph.field.resolve(amt), on = T.any && !holding;
  const p = on ? morphPoints(morph.field, amt, morph.p) : morph.p;
  return {
    image: on ? morph.m.render(amt) : morph.base, m: [1, 0, 0, 1, 0, 0], points: [],
    overlay(g, view) {
      const pen = makePen(g), at = (q) => apply(view, q), jaw = (q) => [morph.f.por, q.go, q.me].map(at);
      if (S.tab === 'implants') {
        if (on && (S.amt.angleV || S.amt.angleB)) pen.line(jaw(morph.p), COLORS.level, { w: 1.2, dash: [4, 4], halo: 0.8 });
        pen.line(jaw(p), COLORS.nla, { w: 1.5 });
      }
      if (on) {
        const y = at({ x: 0, y: T.top }).y;
        pen.line([{ x: 0, y }, { x: stage.w, y }], COLORS.level, { w: 1, dash: [4, 6], halo: 0.8 });
        pen.text('Oförändrat ovanför linjen', f.dir > 0 ? 12 : stage.w - 12, y - 12, COLORS.level, { align: f.dir > 0 ? 'left' : 'right' });
        // Ursprunglig kontur, bara där den faktiskt har flyttats.
        let part = [];
        for (const q of [...(morph.ghost || []), null]) {
          const t = q && T.map(q.x, q.y);
          if (t && Math.hypot(t.x - q.x, t.y - q.y) > 0.3 * morph.mm) part.push(at(q));
          else { if (part.length > 3) pen.line(part, COLORS.level, { w: 1.2, dash: [4, 4], halo: 0.8 }); part = []; }
        }
      }
      for (const id of MORPH_DOTS[S.tab]) pen.dot(at(p[id]), COLORS.bl, 2.5);
    },
  };
}
const MORPH_DOTS = { upper: ['pn', 'sn', 'ls'], lower: ['li', 'sm', 'pog', 'me'], chin: ['li', 'sm', 'pog', 'me', 'c'], implants: ['ch', 'go', 'me'] };

function prepMorph() {
  const key = JSON.stringify([S.pts, S.calib]);
  if (morph?.key === key) return;
  const { f, c } = levelled(), p = mapPts(f.m), ghost = S.contour?.map((q) => apply(f.m, q));
  const field = makeField(p, f.por, f.dir, faceLengthPx(p), ghost);
  morph = { key, base: c, p, f, field, m: makeMorpher(c, field), ghost, mm: faceLengthPx(p) / 117 };
}

let holding = false, frameReq = 0;
function render(light = false) {
  if (!S.src) return;
  if (light) { if (!frameReq) frameReq = requestAnimationFrame(() => { frameReq = 0; render(); }); return; }
  $('undo').hidden = !S.undo.length || !(['level', 'points', 'sclera'].includes(step));
  $('compare').hidden = step !== 'morph';
  document.body.toggleAttribute('data-noimg', step === 'sclera' && !S.eye.src[S.eye.shot]);
  if (['level', 'points', 'analysis', 'morph'].includes(step) || (step === 'sclera' && S.eye.src[S.eye.shot])) { scene = buildScene(); stage.set(scene); }
  ({ level: panelLevel, points: panelPoints, analysis: panelAnalysis, morph: panelMorph, card: panelCard, sclera: panelSclera })[step]?.();
}

const list = (ids) => ids.map((id) => POINTS[id].name.toLowerCase()).join(', ').replace(/, ([^,]*)$/, ' och $1');
function chip(name, pressed, ok, onclick) {
  const b = el('button', { type: 'button', onclick, className: ok ? 'ok' : '' }, el('i'), name);
  b.setAttribute('aria-pressed', pressed); return b;
}

function panelLevel() {
  $('calib').replaceChildren(...['por', 'or'].map((id) => chip(CALIB[id].name, S.sel === id, S.set[id], () => { S.sel = id; render(); })));
  $('calib-help').textContent = CALIB[S.sel].help;
  const both = S.set.por && S.set.or, p = headPitch(S.calib.por, S.calib.or);
  $('tilt').textContent = !both ? 'Tryck i bilden där punkten ska sitta. Dra sedan för att finjustera.'
    : Math.abs(p) > 30 ? `Lutningen blir ${plain(p)}°. Kontrollera att punkterna sitter rätt.`
      : Math.abs(p) < 1 ? 'Skallen är redan vågrät.' : `Huvudet lutar ${plain(p)}° ${p > 0 ? 'bakåt' : 'framåt'}. Appen rätar upp det i nästa steg.`;
  say('photo-note', S.note);
  $('next').disabled = !calibrated();
  drawSteps();
}

function panelPoints() {
  const ids = Object.keys(POINTS), soft = ids.filter((id) => S.soft[id]);
  $('found').textContent = S.quality === 'none' ? 'Konturen gick inte att hitta i den här bilden. Punkterna är utplacerade på ett ungefär, så gå igenom alla.'
    : S.quality === 'weak' ? 'Konturen är otydlig på några ställen. Gå igenom alla punkter.'
      : soft.length ? `${ids.length - soft.length} av ${ids.length} punkter är hittade eller satta. Kontrollera ${list(soft)}, som bara är uppskattade.`
        : 'Alla punkter är hittade eller satta. Kontrollera dem gärna en gång till.';
  $('picks').replaceChildren(...ids.map((id) => chip(POINTS[id].name, S.psel === id, S.ok.has(id), () => { S.psel = id; render(); })));
  $('pt-name').textContent = POINTS[S.psel].name; $('pt-help').textContent = POINTS[S.psel].help;
  $('next-pt').textContent = S.ok.size >= ids.length ? 'Alla punkter är kontrollerade' : 'Sitter rätt, nästa punkt';
  $('next-pt').disabled = S.ok.size >= ids.length;
}

// ---------- Undervita ----------

function pickEye(id) { S.eye.sel = id; render(); fitStage(); }
function setShot(shot, src, pts = {}) {
  S.eye.shot = shot; S.eye.src[shot] = src; S.eye.pts[shot] = pts; S.undo = [];
  pickEye(Object.keys(EYE_POINTS).find((k) => !pts[k]) || 'iris');
}
function panelSclera() {
  const E = S.eye, p = E.pts[E.shot], has = !!E.src[E.shot], a = result(), t = scleraText(a.eye, a.vector);
  $('eye-result').hidden = !t;
  if (t) $('eye-result').replaceChildren(el('p', { className: 'big', textContent: t.lead }), el('p', { textContent: t.body }));
  $('eye-shots').replaceChildren(...Object.entries(EYE_SHOTS).map(([k, s]) => {
    const b = el('button', { type: 'button', textContent: s.name + (complete(E.pts[k]) ? ' ✓' : ''), onclick: () => { E.shot = k; S.undo = []; pickEye(Object.keys(EYE_POINTS).find((id) => !E.pts[k][id]) || 'iris'); } });
    b.setAttribute('aria-pressed', E.shot === k); return b;
  }));
  $('eye-get').hidden = has; $('eye-edit').hidden = !has;
  $('eye-how').textContent = EYE_SHOTS[E.shot].help;
  $('eye-demo').hidden = !S.demo; $('eye-main').hidden = !!S.demo;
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
      ...(e.todo ? [el('div', { className: 'act' }, el('button', { type: 'button', textContent: 'Sätt punkterna', onclick: () => { S.psel = e.todo; go('points'); } }))] : []),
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

// '+4,5 mm'. Tecken bara på reglage som går åt båda hållen.
function amtText(k) {
  const v = S.amt[k], [lo, , , unit] = CONTROLS[k];
  return `${v < 0 ? '−' : v > 0 && lo < 0 ? '+' : ''}${String(Math.abs(v)).replace('.', ',')}${unit}`;
}
function slider(k, [name, lo, hi, help]) {
  const [min, max, stepBy] = CONTROLS[k];
  const input = el('input', { type: 'range', id: `sl-${k}`, min, max, step: stepBy, value: S.amt[k], oninput() { S.amt[k] = +this.value; render(true); } });
  input.style.setProperty('--zero', (START[k] - min) / (max - min));
  const box = el('div', { className: 'slide' }, el('label', { htmlFor: input.id, textContent: name }), el('output', { id: `out-${k}` }), input, el('span', { textContent: lo }), el('span', { textContent: hi }));
  if (help) { box.append(el('p', { id: `help-${k}`, className: 'fine', textContent: help })); input.setAttribute('aria-describedby', `help-${k}`); }
  return box;
}
function panelMorph() {
  const tab = MORPH_TABS[S.tab], box = $('sliders'), keep = $('morph-tabs').scrollLeft;
  $('morph-tabs').replaceChildren(...Object.entries(MORPH_TABS).map(([id, t]) => {
    const used = moves(S.amt).some((k) => k in t.sliders);
    const b = el('button', { type: 'button', role: 'tab', textContent: t.name + (used ? ' •' : ''), onclick: () => { S.tab = id; render(); const t = $('morph-tabs').querySelector('[aria-selected=true]'); t.focus({ preventScroll: true }); t.scrollIntoView({ block: 'nearest', inline: 'center' }); } });
    if (used) b.setAttribute('aria-label', `${t.name}, ändrad`);
    b.setAttribute('aria-selected', S.tab === id); return b;
  }));
  $('morph-tabs').scrollLeft = keep;
  // Bygg bara om reglagen när fliken byts, annars tappar fingret taget.
  if (box.dataset.tab !== S.tab) { box.dataset.tab = S.tab; box.replaceChildren(...Object.entries(tab.sliders).map(([k, t]) => slider(k, t))); }
  for (const k in tab.sliders) { $(`sl-${k}`).value = S.amt[k]; $(`out-${k}`).textContent = amtText(k); }

  const a = result(), amt = toPx(S.amt, a.mmPerPx), T = morph.field.resolve(amt);
  const all = (p, sag) => ({ ...measure(p, a.dir, a.mmPerPx), ...measureJaw(p, morph.f.por, a.mmPerPx), sag: sag * a.mmPerPx });
  const v0 = all(morph.p, morph.field.sag), v1 = all(morphPoints(morph.field, amt, morph.p), T.sag);
  $('delta').replaceChildren(...MORPH_ROWS[S.tab].filter((k) => k !== 'vector' || a.vector !== 'unknown').map((k) => {
    const deg = k === 'nla' || k === 'gonial', u = deg ? '°' : ' mm', t = deg || k === 'throat' || k === 'sag' || k === 'fold' ? plain : fmt;
    return el('div', {}, el('dt', { textContent: MORPH_LABELS[k] }), el('dd', { textContent: (t(v0[k]) === t(v1[k]) ? '' : `${t(v0[k])} → `) + t(v1[k]) + u }));
  }));

  const loose = (tab.need || []).filter((id) => S.soft[id]);
  $('morph-loose').hidden = !loose.length;
  if (loose.length) $('morph-loose').replaceChildren(
    el('p', { textContent: `Punkter som bara är uppskattade: ${list(loose)}. Sätt dem först, annars hamnar förändringen fel.` }),
    el('button', { type: 'button', textContent: 'Sätt punkterna', onclick: () => { S.psel = loose[0]; go('points'); } }));
  $('morph-notes').replaceChildren(...tab.notes.map((t) => el('p', { textContent: t })));
}

// ---------- Kortet ----------

function photoTile(size, scale, src, m, rect, overlay) {
  const c = document.createElement('canvas'); c.width = size.w * scale; c.height = size.h * scale;
  const g = c.getContext('2d'); g.fillStyle = '#e9e2df'; g.fillRect(0, 0, c.width, c.height);
  // Fyll rutan helt; utsnittet växer på den kortare ledden.
  const s = Math.min(c.width / rect.w, c.height / rect.h);
  const view = [s, 0, 0, s, c.width / 2 - (rect.x + rect.w / 2) * s, c.height / 2 - (rect.y + rect.h / 2) * s];
  g.save(); g.imageSmoothingQuality = 'high'; g.transform(...view); g.transform(...m); g.drawImage(src, 0, 0); g.restore();
  overlay?.(g, view);
  return c;
}

const moved = () => moves(S.amt).length > 0;
function cardData() {
  const f = frame(), p = mapPts(f.m), a = result(), rect = faceRect(p, f);
  const qs = questions(a, S.ctx);
  const photo = photoTile(PHOTO, 3.2, S.src, f.m, rect, (g, view) => drawLines(g, view, p, a, visible(a, Object.keys(GROUPS)), { k: 3.2 * 0.72, values: false }));
  let mo = null;
  if (S.withMorph && moved()) {
    prepMorph();
    mo = { image: photoTile(MORPH, 3.2, morph.m.render(toPx(S.amt, a.mmPerPx)), [1, 0, 0, 1, 0, 0], rect), caption: `Egen visualisering: ${moves(S.amt).map((k) => `${MORPH_SHORT[k]} ${amtText(k)}`).join(', ')}. Ingen prognos.` };
  }
  const demo = S.demo ? ' (exempelbild)' : '';
  return { a, photo, morph: mo, notes: S.notes, qs, questions: qs.filter((q) => !S.off.has(q.id)).map((q) => q.text), date: new Date().toLocaleDateString('sv-SE') + demo };
}

const tick = (text, checked, onchange, id) => { const i = el('input', { type: 'checkbox', checked, onchange, id }); return el('label', { className: 'tick' }, i, el('span', { textContent: text })); };
let sheetTimer = 0;
function panelCard() {
  const c = cardData();
  const fill = (id, nodes) => { const f = $(id), at = document.activeElement?.id; f.replaceChildren(f.querySelector('legend'), ...nodes); if (at && f.querySelector(`#${at}`)) $(at).focus(); };
  fill('ctx', Object.entries(CONTEXT).map(([k, t]) => tick(t, !!S.ctx[k], (e) => { S.ctx[k] = e.target.checked; render(); }, `ctx-${k}`)));
  fill('qs', c.qs.map((q) => tick(q.text, !S.off.has(q.id), (e) => { e.target.checked ? S.off.delete(q.id) : S.off.add(q.id); drawSheet(); }, `q-${q.id}`)));
  $('morph-tick').hidden = !moved();
  drawSheet(c);
}
function drawSheet(c = cardData()) {
  const d = canvasDoc(2.2), { cut } = layoutCard(d, c), s = $('sheet');
  s.width = d.canvas.width; s.height = d.canvas.height; s.getContext('2d').drawImage(d.canvas, 0, 0);
  say('save-msg', cut ? 'Allt får inte plats på en sida. Ta bort en fråga eller korta anteckningarna.' : '');
}

async function save(kind) {
  const c = cardData(), stamp = new Date().toLocaleDateString('sv-SE'), name = `sidoprofil-${stamp}.${kind}`;
  let blob;
  if (kind === 'pdf') { const d = pdfDoc(); layoutCard(d, c); blob = d.blob('Sidoprofil inför konsultation'); }
  else { const d = canvasDoc(3); layoutCard(d, c); blob = await new Promise((r) => d.canvas.toBlob(r, 'image/png')); }
  try {
    if (hosted) {
      const dl = await window.claude?.use('downloads');
      if (!dl) throw new Error('nosave');
      await dl.save({ filename: name, data: blob });
      return say('save-msg', 'Filen är sparad.');
    }
    const file = new File([blob], name, { type: blob.type });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] });
    const a = el('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  } catch (e) {
    if (e?.name === 'AbortError' || e?.code === 'declined') return;
    say('save-msg', 'Det gick inte att spara filen här. Öppna sidan i en vanlig webbläsare, eller ta en skärmbild av kortet.');
  }
}

// ---------- Navigering ----------

const calibrated = () => S.set.por && S.set.or && Math.abs(S.calib.or.x - S.calib.por.x) >= 25;
const reachable = (s) => s === 'photo' || (S.src && (s === 'level' || calibrated()));
function drawSteps() {
  $('steps').replaceChildren(...STEPS.map(([id, name]) => {
    const b = el('button', { type: 'button', textContent: name, disabled: !reachable(id), onclick: () => go(id) });
    if (id === (step === 'sclera' ? 'analysis' : step)) b.setAttribute('aria-current', 'step');
    return el('li', {}, b);
  }));
  $('steps').querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function go(to) {
  const from = step;
  if (['points', 'analysis', 'morph', 'card'].includes(to)) findPoints();
  step = to; holding = false; S.raw = false;
  document.body.dataset.step = to;
  $('next').disabled = to === 'photo' && !S.src;
  $('next').textContent = { level: 'Räta upp bilden', analysis: 'Testa förändringar', morph: 'Gör ett kort', card: 'Ny bild', sclera: 'Klar' }[to] || 'Vidare';
  $('panel').scrollTop = 0;
  stage.size(); render(); drawSteps(); fitStage();
  if (from === 'level' && to === 'points') swing();
}

function fitStage() {
  if (step === 'level') stage.fit({ x: 0, y: 0, w: S.src.width, h: S.src.height });
  else if (step === 'sclera') {
    const E = S.eye, src = E.src[E.shot], { por, or } = E.pts[E.shot]; if (!src) return;
    if (por && or && (E.sel === 'iris' || E.sel === 'lid')) {
      const L = Math.hypot(or.x - por.x, or.y - por.y);
      stage.fit({ x: or.x - 0.25 * L, y: or.y - 0.44 * L, w: 0.5 * L, h: 0.46 * L });
    } else stage.fit({ x: 0, y: 0, w: src.width, h: src.height });
  } else if (['points', 'analysis', 'morph'].includes(step)) { const f = frame(); stage.fit(faceRect(mapPts(f.m), f, step === 'points' ? -0.06 : 0)); }
}

// Visa att bilden rätas upp, i stället för att bara byta den.
function swing() {
  const f = frame(); if (calm.matches || Math.abs(f.rot) < 0.01) return;
  const t0 = performance.now(), final = scene;
  const tickFn = (t) => {
    if (scene !== final) return;
    const k = Math.min(1, (t - t0) / 650), e = 1 - (1 - k) ** 3;
    if (k < 1) { stage.set({ image: S.src, m: f.at(f.rot * e), points: [] }); requestAnimationFrame(tickFn); } else stage.set(final);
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
$('home').onclick = () => go('start');
$('go-photo').onclick = () => go('photo');
$('go-demo').onclick = $('demo2').onclick = loadDemo;
$('file').onchange = (e) => { loadFile(e.target.files[0]); e.target.value = ''; };
const camera = cameraPossible() && !hosted;
$('use-camera').hidden = $('eye-camera').hidden = !camera;
if (!camera) $('pick-label').classList.add('main');
$('use-camera').onclick = async () => {
  say('photo-msg');
  try { const r = await openCamera(); if (r) begin(toCanvas(r.canvas, r.canvas.width, r.canvas.height), { levelKnown: r.levelKnown }); }
  catch { say('photo-msg', 'Kameran går inte att använda här. Ta bilden med telefonens vanliga kamera och välj den sedan med Välj en bild.'); $('use-camera').hidden = true; }
};
$('eye-file').onchange = async (e) => {
  const file = e.target.files[0], shot = S.eye.shot; e.target.value = ''; say('eye-msg'); if (!file) return;
  const url = URL.createObjectURL(file);
  try { const img = new Image(); img.src = url; await img.decode(); setShot(shot, toCanvas(img, img.naturalWidth, img.naturalHeight)); } catch { say('eye-msg', 'Bilden gick inte att öppna. Prova en JPEG eller PNG.'); } finally { URL.revokeObjectURL(url); }
};
$('eye-camera').onclick = async () => {
  say('eye-msg');
  try { const r = await openCamera(); if (r) setShot(S.eye.shot, toCanvas(r.canvas, r.canvas.width, r.canvas.height)); } catch { say('eye-msg', 'Kameran går inte att använda här. Välj en bild i stället.'); $('eye-camera').hidden = true; }
};
$('eye-main').onclick = () => setShot(S.eye.shot, S.src, { por: { ...S.calib.por }, or: { ...S.calib.or } });
$('eye-demo').onclick = () => {
  for (const [shot, o] of [['level', { tilt: 1 }], ['relaxed', { tilt: -10, gaze: 2.6 }]]) { const d = demoPhoto(o); setShot(shot, d.canvas, { por: d.por, or: d.or, iris: d.iris, lid: d.lid }); }
};
$('eye-clear').onclick = () => { S.eye.src[S.eye.shot] = null; S.eye.pts[S.eye.shot] = {}; S.eye.sel = 'por'; S.undo = []; render(); };
$('undo').onclick = undo;
$('refit').onclick = fitStage;
$('next-pt').onclick = () => {
  const ids = Object.keys(POINTS); S.ok.add(S.psel); S.soft[S.psel] = false;
  const i = ids.indexOf(S.psel), rest = [...ids.slice(i + 1), ...ids.slice(0, i)];
  S.psel = rest.find((id) => S.soft[id] && !S.ok.has(id)) || rest.find((id) => !S.ok.has(id)) || S.psel; render();
};
for (const [id, raw] of [['pose-lvl', false], ['pose-raw', true]]) $(id).onclick = () => { S.raw = raw; render(); };
$('face-mm').oninput = (e) => { const v = +e.target.value; S.faceMm = v >= 80 && v <= 150 ? v : null; render(); };
$('reset').onclick = () => { S.amt = { ...START }; render(); };
const hold = (v) => () => { if (holding !== v) { holding = v; render(); } };
$('compare').onpointerdown = hold(true);
for (const t of ['onpointerup', 'onpointerleave', 'onpointercancel', 'onblur', 'onkeyup']) $('compare')[t] = hold(false);
$('compare').onkeydown = (e) => { if (e.key === ' ' || e.key === 'Enter') hold(true)(); };
$('compare').oncontextmenu = (e) => e.preventDefault();
$('notes').oninput = (e) => { S.notes = e.target.value; clearTimeout(sheetTimer); sheetTimer = setTimeout(drawSheet, 250); };
$('with-morph').onchange = (e) => { S.withMorph = e.target.checked; drawSheet(); };
$('save-pdf').onclick = () => save('pdf'); $('save-png').onclick = () => save('png');
const order = ['start', ...STEPS.map((s) => s[0])];
$('back').onclick = () => go(step === 'sclera' ? 'analysis' : order[Math.max(0, order.indexOf(step) - 1)]);
$('next').onclick = () => (step === 'sclera' ? go('analysis') : step === 'card' ? go('photo') : go(order[order.indexOf(step) + 1]));
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/')); if (f) { go('photo'); loadFile(f); } });

const heroRo = new ResizeObserver(drawHero); heroRo.observe($('hero').parentElement);
document.fonts?.ready.then(() => { drawHero(); render(); });
drawSteps();

if (!hosted && 'serviceWorker' in navigator && isSecureContext && self === top) navigator.serviceWorker.register('sw.js').catch(() => {});
