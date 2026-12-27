// 3D-läget: öppna en skanning, rikta in den, sätt punkter och ändra formen med ljus och skuggor.
import { loadModel, weld, normals, ModelError } from './mesh.js';
import * as H from './head.js';
import { View3D, viewQ, quatOf, rowsQ, mulQ, axisQ, can3D } from './view3d.js';
import { makePen, drawLines, drawInfo, COLORS, fmt, plain } from './overlay.js';
import { measure, REF } from './geometry.js';
import { GROUPS, MARKS3, SLIDERS3, MEASURES3, ASYM3, asymText } from './text.js';
import { SAME, SHOT, amtText, asymCell, refText } from './card.js';
import { BIG, SMALL, SCALE } from './shot.js';
import { INFO_PIC } from './info.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const press = (b, on) => b.setAttribute('aria-pressed', !!on);

export const SCAN_STEPS = [['scan', 'Skanning'], ['turn', 'Rikta in'], ['marks', 'Punkter'], ['form', '3D'], ['card', 'Kort']];
export const isScan = (step) => ['scan', 'turn', 'marks', 'form'].includes(step);

// Vyerna i förhållande till ansiktet: [namn, vridning, lutning]. Ordnade som när man går runt huvudet.
export const lineChips = (keys, on, change) => keys.map((k) => {
  const dot = el('i', { className: 'hue' }), b = el('button', { type: 'button', onclick: () => { on.has(k) ? on.delete(k) : on.add(k); change(k, on.has(k)); } }, dot, GROUPS[k]);
  dot.style.background = COLORS[k]; press(b, on.has(k)); return b;
});
// Nasolabialvinkeln saknas i 3D, eftersom näspelaren inte är en av punkterna där.
const LINES3 = ['bl', 'tvl', 'eline', 'vector'];
const VIEWS = [['Höger', 90, 0, 'Från höger sida'], ['Snett', 45, 0, 'Snett från höger'], ['Fram', 0, 0, 'Rakt framifrån'], ['Snett', -45, 0, 'Snett från vänster'], ['Vänster', -90, 0, 'Från vänster sida'], ['Under', 0, -55, 'Snett underifrån']];
const FACE = { target: [0, -18, 45], fit: 122 };
// Jämnt ljus när det är färgen eller punkterna som ska synas.
const SOFT_LIGHT = [-0.3, 0.4];
const MODES = [['Hud', 0], ['Lera', 1], ['Höjdlinjer', 2]];
// Varifrån varje punkt syns bäst. Sidopunkterna speglas för vänster sida.
const CAMERA = { por: [88, 0, 48], or: [18, 0, 42], co: [62, 0, 34], ch: [38, 0, 42], zy: [38, 0, 48], go: [70, 0, 58], n: [58, 0, 42], pn: [28, 0, 42], sn: [58, -12, 38], ls: [58, 0, 38], li: [58, 0, 38], sm: [58, 0, 38], pog: [24, 0, 48] };
const ORDER = ['por', 'or', 'co', 'ch', 'zy', 'go'].flatMap((k) => [`${k}R`, `${k}L`]).concat(H.MID);

function freshScan(model) {
  return { name: model.name, demo: false, mesh: model, turn: null, face: null, marks: null, normals: {}, soft: new Set(), ok: new Set(), sel: 'porR', undo: [], fit: null, amt: H.still(), side: 'both', tab: 'edit', mode: 0, yaw: 1, light: [-0.6, 0.42] };
}

// host: { get(), set(scan), render(), faceMm(), go(step), lines() synliga linjer, chosen() valda linjer, pickLine(linje, på),
//   marks() om punkter och gammal kontur ska synas, tools(), info(källa), shot(innehåll) }
export function createScan(host) {
  let view = null, shown = '', busy = false, holding = false, lastForm = null;
  const C = () => host.get();

  // ---------- Läsa in ----------

  function start(model, demo) {
    const size = H.bounds(model.pos).size, k = H.unitScale(size);
    if (k !== 1) model.pos = model.pos.map((v) => v * k);
    model.rep = weld(model.pos); model.nrm = normals(model.pos, model.idx, model.rep);
    const s = freshScan(model); s.demo = demo;
    // Leta upp ansiktet, så att man oftast bara behöver bekräfta.
    for (const up of H.UPS) { if (s.face?.sure) break; for (const f of H.findFace(model.pos, model.idx, [up]).slice(0, 2)) { place(s, f.r, f.tip); if (s.face.sure) break; } }
    if (s.face && !s.face.sure) s.face = null;
    if (s.face) outward(s);
    if (!s.face) { const b = H.bounds(model.pos); s.turn = { q: [0, 0, 0, 1], target: b.lo.map((v, i) => (v + b.hi[i]) / 2), fit: b.size * 0.56 }; }
    host.set(s); shown = ''; host.go('turn');
  }

  // Vänder ytorna rätt om filen har dem ut och in.
  function outward({ mesh: m, face }) {
    const pos = H.moveAll(H.chain(face.T, { r: H.IDENTITY.r, t: [0, 21, 120] }), m.pos); if (!H.insideOut(pos, normals(pos, m.idx, m.rep))) return;
    for (let i = 0; i < m.idx.length; i += 3) [m.idx[i + 1], m.idx[i + 2]] = [m.idx[i + 2], m.idx[i + 1]];
    normals(m.pos, m.idx, m.rep, m.nrm);
  }

  // Ansiktet ser ut mot betraktaren med vridningen r, och nästippen är tip i modellens koordinater.
  function place(s, r, tip) {
    const m = s.mesh, turned = H.move({ r, t: [0, 0, 0] }, tip), front = { r, t: turned.map((v) => -v) }, work = H.moveAll(front, m.pos), sg = H.suggest(work, m.idx);
    const T = H.chain(front, sg.T), nose = H.back(front, sg.marks.pn);
    s.face = { sure: !!(sg.plane && sg.read), T, tip: nose, plane: !!sg.plane };
    s.turn = { q: quatOf(T.r), target: H.back(T, [0, -5, -30]), fit: 140 };
    s.marks = Object.fromEntries(H.MARKS.map((id) => [id, H.move(sg.T, sg.marks[id])])); s.soft = sg.soft; s.ok = new Set(); s.undo = []; s.work = null; s.fit = null;
  }

  async function open(files) {
    say(''); if (!files.length || busy) return;
    if (!can3D()) return say('Webbläsaren kan inte visa 3D. Uppdatera den, eller prova en annan.');
    busy = true; $('scan-busy').hidden = false; host.render();
    try { const m = await loadModel(files); await tickle(); start(m, false); } catch (e) {
      if (!(e instanceof ModelError)) console.error(e);
      say(e instanceof ModelError ? e.message : e instanceof RangeError ? 'Filen är för stor för enhetens minne. Exportera den med färre ytor.' : 'Filen gick inte att öppna.');
    } finally { busy = false; $('scan-busy').hidden = true; host.render(); }
  }
  // Släpp fram skärmen innan ett tungt steg.
  const tickle = () => new Promise((r) => { setTimeout(r, 30); });
  async function demo() {
    if (!can3D()) return say('Webbläsaren kan inte visa 3D. Uppdatera den, eller prova en annan.');
    busy = true; $('scan-busy').hidden = false; await tickle();
    try { const { demoHead } = await import('./head-demo.js'); start(demoHead(), true); } finally { busy = false; $('scan-busy').hidden = true; }
  }
  const say = (t) => { $('scan-msg').textContent = t; $('scan-msg').hidden = !t; };

  // ---------- Från punkter till inpassat huvud ----------

  function work(s = C()) {
    if (!s.work) { const m = s.mesh, pos = H.moveAll(s.face.T, m.pos); s.work = { pos, nrm: normals(pos, m.idx, m.rep), front: null }; s.normals = {}; for (const id of H.MARKS) s.normals[id] = nearNormal(s.work, s.marks[id]); }
    return s.work;
  }
  function nearNormal({ pos, nrm }, p) {
    let best = Infinity, at = 0; for (let i = 0; i < pos.length; i += 3) { const d = (pos[i] - p[0]) ** 2 + (pos[i + 1] - p[1]) ** 2 + (pos[i + 2] - p[2]) ** 2; if (d < best) { best = d; at = i; } }
    return [nrm[at], nrm[at + 1], nrm[at + 2]];
  }
  // Allt som reglagen och måtten behöver. Räknas om när punkterna har ändrats.
  function fitted(s = C()) {
    const key = JSON.stringify([s.marks, host.faceMm()]); if (s.fit?.key === key) return s.fit;
    const m = s.mesh, w = work(s), T0 = H.align(s.marks, s.face.plane ? H.planeOf(H.IDENTITY) : null), length = H.faceLength(s.marks), k = H.scaleFix(length, host.faceMm());
    const scale = (p) => p.map((v) => v * k), base = scale(H.moveAll(T0, w.pos)), marks = Object.fromEntries(H.MARKS.map((id) => [id, scale(H.move(T0, s.marks[id]))]));
    const nrm = normals(base, m.idx, m.rep), fields = H.makeFields(marks);
    s.fit = { key, base, nrm, marks, fields, bases: H.makeBases(base, fields), k, err: H.errors3(marks), v: H.measure3(marks), pos: base.slice(), now: nrm.slice(), done: '' };
    return s.fit;
  }
  function asym(s = C()) {
    const f = fitted(s);
    if (!f.asym) { const heat = H.asymmetry(f.base, f.nrm), d = Object.fromEntries(['zy', 'ch', 'go'].map((id) => [id, H.sideDiff(f.base, heat, f.marks, id)])); f.asym = { heat, rows: [['chin', f.v.chin], ...Object.entries(d)].filter(([, v]) => v !== null).map(([key, value]) => ({ key, value, err: H.ASYM_ERR[key], clear: Math.round(Math.abs(value)) > H.ASYM_ERR[key] })) }; }
    return f.asym;
  }
  function shaped(s, amt = s.amt) {
    const f = fitted(s), key = JSON.stringify(amt);
    if (f.done !== key) { H.shape(f.base, f.bases, amt, f.pos); normals(f.pos, s.mesh.idx, s.mesh.rep, f.now); f.done = key; }
    return f;
  }
  const after = (s) => { const f = fitted(s); return H.measure3(H.shapeMarks(f.marks, f.fields, s.amt)); };
  const changed = (s = C()) => !!s && H.KEYS.some((k) => s.amt[k]);

  // ---------- Visningen ----------

  function make() {
    if (view) return view;
    view = new View3D($('solid'), $('over'), {
      tap(hit) {
        const s = C(), step = host.step();
        if (step === 'turn') { place(s, rowsQ(view.q), hit.p); outward(s); shown = ''; host.render(); } else if (step === 'marks') { snapshot(s); put(s, s.sel, hit); host.render(); }
      },
      pickMark(id) { select(id, false); },
      begin() { snapshot(C()); }, drag(id, hit) { put(C(), id, hit); C().sel = id; host.render(); }, end() {},
      marks: () => (host.step() === 'marks' ? H.MARKS.map((id) => ({ id, p: C().marks[id], on: C().sel === id, hidden: C().sel !== id && !facing(id) })) : []),
      turned() { const s = C(); if (host.step() === 'form') { s.yaw = -1; drawViews(); } },
      overlay,
    });
    return view;
  }
  const facing = (id) => { const n = C().normals[id], r = rowsQ(view.q)[2]; return !n || H.dot(r, n) > 0.02; };

  function overlay(g, at) {
    const s = C(), step = host.step(), pen = makePen(g), v = view;
    if (step === 'turn' && s.face) {
      const T = s.face.T, p = (q) => at(H.back(T, q));
      pen.line([p([0, 95, 0]), p([0, -115, 0])], COLORS.level, { w: 1.4, dash: [5, 6], halo: 0.8 }); pen.dot(at(s.face.tip), COLORS.bl, 5);
    }
    if (step === 'marks') for (const id of [...H.MARKS.filter((k) => k !== s.sel), s.sel]) {
      const on = id === s.sel; if (!on && !facing(id)) continue;
      const p = at(s.marks[id]); pen.dot(p, on ? COLORS.bl : s.soft.has(id) && !s.ok.has(id) ? '#e0a100' : '#fff', on ? 5 : 3);
      if (on) { g.beginPath(); g.arc(p.x, p.y, 15, 0, 7); g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke(); g.lineWidth = 2; g.strokeStyle = COLORS.bl; g.stroke(); const name = markName(id); g.font = '700 13px "Schibsted Grotesk", system-ui, sans-serif'; const w = g.measureText(name).width / 2 + 10; pen.text(name, Math.max(w, Math.min(v.w - w, p.x)), p.y + (p.y > v.h - 60 ? -30 : 30), COLORS.bl, { align: 'center' }); }
    }
    if (step === 'form') {
      const f = fitted(s), m = f.marks, r = rowsQ(v.q)[2], line = (a, b, c, o) => pen.line([at(a), at(b)], c, { w: 1.4, halo: 0.8, ...o });
      if (s.tab === 'edit') lines3(g, at, sideOf(v.q), holding ? m : H.shapeMarks(m, f.fields, s.amt));
      if (s.tab === 'asym' && r[2] > 0.985) line([0, 80, 60], [0, m.pog[1] - 26, 60], COLORS.level, { dash: [5, 6] });
    }
  }
  // Rakt från sidan är huvudet en vanlig profil, så linjerna ritas som på fotona. dir: 1 från höger, −1 från vänster, 0 annars.
  const sideOf = (q) => { const x = rowsQ(q)[2][0]; return Math.abs(x) > 0.985 ? (x < 0 ? 1 : -1) : 0; };
  function profile(q, dir) {
    const end = dir > 0 ? 'R' : 'L', flat = (k) => ({ x: dir * k[2], y: -k[1] }), p = Object.fromEntries(H.MID.map((k) => [k, flat(q[k])]));
    return Object.assign(p, { co: flat(q[`co${end}`]), ch: flat(q[`ch${end}`]), cm: p.pn });
  }
  const flatView = (at, dir) => { const o = at([0, 0, 0]), X = at([0, 0, dir]), Y = at([0, -1, 0]); return [X.x - o.x, X.y - o.y, Y.x - o.x, Y.y - o.y, o.x, o.y]; };
  function lines3(g, at, dir, marks, k = 1, values = true) {
    const on = new Set(LINES3.filter((q) => host.lines().has(q))); if (!dir || !on.size) return;
    const p = profile(marks, dir); drawLines(g, flatView(at, dir), p, { dir, v: measure(p, dir, 1) }, on, { k, values: values && on.size === 1, dots: host.marks() });
  }
  const markName = (id) => { const pair = !H.MID.includes(id), q = MARKS3[pair ? id.slice(0, -1) : id]; return pair ? `${q.name}, ${id.endsWith('R') ? 'höger' : 'vänster'}` : q.name; };

  // Rätt modell i visningen för steget.
  let task = Promise.resolve();
  function show(step) {
    const s = C(), v = make(), m = s.mesh, part = step === 'form' ? fitted(s).key : step === 'marks' ? 'm' : 't', key = `${step}|${part}`;
    v.active = true; v.free = step === 'turn'; v.mode = step === 'form' ? (s.tab === 'asym' ? 3 : s.mode) : 0; v.light = step === 'form' ? s.light : SOFT_LIGHT; v.ghost = false;
    if (shown !== key || v.owner !== s) {
      shown = key; const fresh = v.owner !== s; v.owner = s;
      const src = step === 'form' ? fitted(s) : step === 'marks' ? work(s) : m, pos = step === 'form' ? src.pos : src.pos, nrm = step === 'form' ? src.now : src.nrm;
      if (step === 'form') { shaped(s); }
      if (fresh) { v.mesh = null; task = task.then(() => v.setMesh({ ...m, pos, nrm, base: step === 'form' ? src.base : pos, heat: null })).then(() => { v.size(); }); }
      else { task = task.then(() => { Object.assign(v.mesh, { heat: null }); v.update({ pos, nrm, base: step === 'form' ? src.base : pos }); v.frameAll(); v.size(); }); }
      if (step === 'turn') v.look({ ...s.turn }, !fresh);
      if (step === 'marks') aim(s, false);
      if (step === 'form') { if (s.yaw < 0) s.yaw = 1; v.look({ q: viewQ(VIEWS[s.yaw][1], VIEWS[s.yaw][2]), ...FACE }, false); lastForm = null; }
    }
  }
  function drawForm() {
    const s = C(), f = fitted(s), edit = s.tab === 'edit', use = holding || !edit ? H.still() : s.amt, key = JSON.stringify([use, s.tab]);
    view.mode = edit ? s.mode : 3; view.light = edit ? s.light : SOFT_LIGHT; $('light').hidden = !edit; view.ghost = edit && !holding && host.marks() && changed(s); 
    if (key !== lastForm) { lastForm = key; const now = shaped(s, use); task = task.then(() => { view.update({ pos: now.pos, nrm: now.now, ...(!edit && { heat: asym(s).heat }) }); view.draw(); }); }
    view.size();
  }

  // ---------- Punkter ----------

  const snapshot = (s) => { s.undo.push(JSON.stringify({ marks: s.marks, normals: s.normals, soft: [...s.soft], ok: [...s.ok], sel: s.sel })); if (s.undo.length > 60) s.undo.shift(); };
  function undo() { const s = C(), u = s.undo.pop(); if (!u) return; const o = JSON.parse(u); Object.assign(s, o, { soft: new Set(o.soft), ok: new Set(o.ok) }); aim(s); host.render(); }
  function put(s, id, hit) {
    const w = work(s); let p = hit.p;
    // Mittpunkterna ligger i mittplanet. Hakan och nästippen får avvika, för det är det som ska mätas.
    if (H.MID.includes(id) && id !== 'pog' && id !== 'pn') { w.front ||= H.frontMap(w.pos, s.mesh.idx); const z = w.front.at(0, p[1]); p = [0, p[1], z > -140 ? z : p[2]]; }
    s.marks[id] = p; s.normals[id] = hit.n; s.soft.delete(id); s.ok.add(id);
  }
  function aim(s, animate = true) {
    const id = s.sel, pair = !H.MID.includes(id), [yaw, pitch, fit] = CAMERA[pair ? id.slice(0, -1) : id];
    make().look({ q: viewQ(id.endsWith('L') && pair ? -yaw : yaw, pitch), target: [...s.marks[id]], fit }, animate);
  }
  function select(id, move = true) { const s = C(); s.sel = id; if (move) aim(s); host.render(); }
  function nudge(dx, dy) {
    const s = C(), p = view.project(s.marks[s.sel]), k = 0.5 * view.scale, hit = view.pick(p.x + dx * k, p.y + dy * k); if (!hit) return;
    snapshot(s); put(s, s.sel, hit); host.render();
  }

  // ---------- Paneler ----------

  function panelTurn() {
    const s = C(), f = s.face;
    $('turn-lead').textContent = !f ? 'Vrid huvudet tills du ser ansiktet rakt framifrån. Tryck sedan på nästippen.' : f.sure ? 'Ansiktet är hittat.' : 'Ansiktet gick inte att läsa av säkert.';
    $('turn-body').textContent = !f ? 'Dra med ett finger för att vrida åt alla håll, och med två för att luta och zooma.'
      : f.sure ? 'Ser du det rakt framifrån, med linjen mitt i ansiktet, kan du gå vidare. Annars vrider du det rätt och trycker på nästippen igen.'
        : 'Kontrollera att du ser ansiktet rakt framifrån och tryck på nästippen igen. Hjälper inte det kan du gå vidare och sätta punkterna själv.';
    $('turn-file').textContent = `${s.demo ? 'Exempelhuvud' : s.name}, ${(s.mesh.idx.length / 3).toLocaleString('sv-SE')} ytor${s.mesh.groups.some((g) => g.image || g.blob) || s.mesh.col ? '' : '. Filen saknar färg, så huvudet visas i en enda ton'}.`;
  }

  function panelMarks() {
    const s = C(), left = [...s.soft].filter((id) => !s.ok.has(id)).length, pair = !H.MID.includes(s.sel), q = MARKS3[pair ? s.sel.slice(0, -1) : s.sel];
    $('marks-lead').textContent = left ? `${ORDER.length - left} av ${ORDER.length} punkter är hittade eller satta. Gå igenom de andra, som bara är uppskattade.` : 'Alla punkter är hittade eller satta.';
    $('mark-name').textContent = markName(s.sel); $('mark-help').textContent = q.help;
    const all = s.ok.size >= ORDER.length; $('mark-next').textContent = all ? 'Alla punkter är kontrollerade' : 'Sitter rätt, nästa punkt'; $('mark-next').disabled = all;
    const chip = (id, text, label) => { const b = el('button', { type: 'button', className: s.ok.has(id) ? 'ok' : '', onclick: () => select(id) }, el('i'), text); press(b, s.sel === id); if (label) b.setAttribute('aria-label', label); return b; };
    $('mark-pairs').replaceChildren(...['por', 'or', 'co', 'ch', 'zy', 'go'].map((k) => el('div', {}, el('span', { textContent: MARKS3[k].name }), chip(`${k}R`, 'Höger', markName(`${k}R`)), chip(`${k}L`, 'Vänster', markName(`${k}L`)))));
    $('mark-mid').replaceChildren(...H.MID.map((id) => chip(id, MARKS3[id].name)));
    $('undo3').hidden = !s.undo.length;
  }

  const slider = (id, key, keys) => {
    const [name, a, b] = SLIDERS3[key], [lo, hi] = H.LIMITS3[key];
    const input = el('input', { type: 'range', id, min: lo, max: hi, step: 0.5, value: 0, oninput() { const s = C(); for (const k of keys(s)) s.amt[k] = +this.value; queue(); } });
    return el('div', { className: 'slide' }, el('label', { htmlFor: id, textContent: name }), el('output', { id: `${id}-out` }), input, el('span', { textContent: a }), el('span', { textContent: b }));
  };
  let req = 0; const queue = () => { if (!req) req = requestAnimationFrame(() => { req = 0; host.render(); }); };
  const sideKeys = (key) => (s) => (s.side === 'both' ? ['R', 'L'] : [s.side]).map((q) => key + q);

  function drawViews() {
    const s = C(), box = $('views');
    if (!box.children.length) box.append(...VIEWS.map(([name, yaw, pitch, label], i) => { const b = el('button', { type: 'button', textContent: name, onclick: () => { C().yaw = i; view.look({ q: viewQ(yaw, pitch), ...FACE }); drawViews(); } }); b.setAttribute('aria-label', label); return b; }));
    [...box.children].forEach((b, i) => press(b, s.yaw === i));
  }
  function drawLight() { const [x, y] = C().light, b = $('light'), i = b.firstElementChild; i.style.left = `${50 + x * 42}%`; i.style.top = `${50 - y * 42}%`; b.setAttribute('aria-valuenow', Math.round((Math.atan2(y, x) * 180) / Math.PI)); b.setAttribute('aria-valuetext', `${Math.abs(x) < 0.2 ? 'Mitt framför' : x < 0 ? 'Från vänster i bilden' : 'Från höger i bilden'}${y > 0.2 ? ', uppifrån' : y < -0.2 ? ', underifrån' : ''}`); }

  // Raderna före → efter för panelen och kortet. arrow: tecknet mellan värdena.
  function measureRows(s, arrow = '→') {
    const f = fitted(s), v = after(s), wide = (k) => ['zyW', 'goW'].includes(k), num = (k, x) => (k === 'chin' ? (Math.round(x) ? `${Math.abs(Math.round(x))} mm åt ${x > 0 ? 'vänster' : 'höger'}` : '0 mm') : `${wide(k) ? plain(x) : fmt(x)} mm`);
    return Object.entries(MEASURES3).map(([k, name]) => { const a = num(k, f.v[k]), b = num(k, v[k]); return { key: k, name, from: a, to: b, text: a === b ? a : `${k === 'chin' ? a : a.replace(' mm', '')} ${arrow} ${b}`, changed: a !== b, err: f.err[k] }; });
  }

  function panelForm() {
    const s = C(), f = fitted(s), edit = s.tab === 'edit';
    press($('tab-edit'), edit); press($('tab-asym'), !edit); $('edit3').hidden = !edit; $('asym3').hidden = edit; $('compare3').hidden = !edit || !changed(s);
    drawViews(); drawLight(); say3(f.k === 1 ? '' : `Filens storlek stämmer inte med ett ansikte. ${host.faceMm() ? 'Den är omräknad efter ditt eget mått' : 'Den är omräknad till 117 mm mellan näsrot och haktipp, vilket kan slå fel med 10 %'}. Prova att exportera filen i verklig storlek.`);
    if (edit) {
      if (!$('modes').children.length) {
        $('modes').append(...MODES.map(([name, mode]) => el('button', { type: 'button', textContent: name, onclick: () => { C().mode = mode; host.render(); } })));
        $('pair3').append(...H.PAIR_SLIDERS.map((k) => slider(`p3-${k}`, k, sideKeys(k)))); $('mid3').append(...H.MID_SLIDERS.map((k) => slider(`m3-${k}`, k, () => [k])));
      }
      MODES.forEach(([, mode], i) => press($('modes').children[i], s.mode === mode)); $('contour-help').hidden = s.mode !== 2;
      // Linjerna syns bara rakt från sidan, så huvudet vrids dit när en läggs på.
      $('lines3').replaceChildren(...lineChips(LINES3, host.chosen(), (k, on) => {
        host.pickLine(k, on); if (on) toSide(); host.render();
      }));
      for (const [id, v] of [['side-R', 'R'], ['side-both', 'both'], ['side-L', 'L']]) press($(id), s.side === v);
      for (const k of H.PAIR_SLIDERS) {
        const a = s.amt[`${k}R`], b = s.amt[`${k}L`], v = s.side === 'R' ? a : s.side === 'L' ? b : (a + b) / 2; $(`p3-${k}`).value = v;
        $(`p3-${k}-out`).textContent = s.side === 'both' && a !== b ? `H ${short(a)}, V ${short(b)}` : v ? amtText(v) : '0 mm';
      }
      for (const k of H.MID_SLIDERS) { $(`m3-${k}`).value = s.amt[k]; $(`m3-${k}-out`).textContent = s.amt[k] ? (k === 'shift' ? `${amtText(s.amt[k]).slice(1)} åt ${s.amt[k] > 0 ? 'vänster' : 'höger'}` : amtText(s.amt[k])) : '0 mm'; }
      $('delta3').replaceChildren(...measureRows(s).map((r) => el('div', {}, el('dt', { textContent: r.name }), el('dd', { className: r.changed ? '' : 'same', textContent: r.text }))));
      $('reset3').disabled = $('big3').disabled = !changed(s); host.tools();
    } else {
      const { rows } = asym(s), t = asymText(rows); $('asym-lead').textContent = t.lead; $('asym-body').textContent = t.body;
      $('asym-table').replaceChildren(el('table', {}, el('caption', { className: 'vh', textContent: 'Skillnad mellan höger och vänster sida' }), el('tbody', {}, ...rows.map((r) => el('tr', { className: r.clear ? 'mark' : '' }, el('th', { scope: 'row', textContent: ASYM3[r.key].name }), el('td', { textContent: asymCell(r) }))))));
    }
    drawForm();
  }
  function toSide() { const s = C(); if (s.yaw !== 0 && s.yaw !== 4) { s.yaw = s.side === 'L' ? 4 : 0; view.look({ q: viewQ(VIEWS[s.yaw][1]), ...FACE }); } }
  const say3 = (t) => { $('form-note').textContent = t; $('form-note').hidden = !t; };
  const short = (v) => (v ? amtText(v).replace(' mm', '') : '0');

  // ---------- Händelser ----------

  $('scan-file').onchange = (e) => { const files = [...e.target.files]; e.target.value = ''; open(files); };
  $('scan-demo').onclick = demo;
  for (const b of $('turns').querySelectorAll('button')) b.onclick = () => { const [x, y, z, deg] = b.dataset.turn.split(',').map(Number); view.look({ q: mulQ(axisQ(x, y, z, (deg * Math.PI) / 180), view.q) }); };
  $('mark-next').onclick = () => {
    const s = C(); snapshot(s); s.ok.add(s.sel); s.soft.delete(s.sel); const i = ORDER.indexOf(s.sel), rest = [...ORDER.slice(i + 1), ...ORDER.slice(0, i)];
    select(rest.find((id) => s.soft.has(id)) || rest.find((id) => !s.ok.has(id)) || s.sel);
  };
  $('undo3').onclick = undo; $('big3').onclick = big; $('ref-info3').onclick = info;
  for (const [id, tab] of [['tab-edit', 'edit'], ['tab-asym', 'asym']]) $(id).onclick = () => { const s = C(); s.tab = tab; if (tab === 'asym') { s.yaw = 2; view.look({ q: viewQ(0), ...FACE }); } host.render(); };
  for (const [id, side] of [['side-R', 'R'], ['side-both', 'both'], ['side-L', 'L']]) $(id).onclick = () => { const s = C(); s.side = side; if (side !== 'both') { s.yaw = side === 'R' ? 1 : 3; view.look({ q: viewQ(VIEWS[s.yaw][1]), ...FACE }); } host.render(); };
  $('reset3').onclick = () => { C().amt = H.still(); host.render(); };
  const hold = (v) => () => { if (holding !== v) { holding = v; drawForm(); } }, keep = $('compare3');
  keep.onpointerdown = hold(true); for (const t of ['onpointerup', 'onpointerleave', 'onpointercancel', 'onblur', 'onkeyup']) keep[t] = hold(false);
  keep.onkeydown = (e) => { if (e.key === ' ' || e.key === 'Enter') hold(true)(); }; keep.oncontextmenu = (e) => e.preventDefault();
  const lamp = $('light'), aimLight = (x, y) => { const l = Math.max(1, Math.hypot(x, y) / 0.96); C().light = view.light = [x / l, y / l]; drawLight(); view.draw(); };
  const lightAt = (e) => { const b = lamp.getBoundingClientRect(); aimLight(((e.clientX - b.left) / b.width - 0.5) / 0.42, -((e.clientY - b.top) / b.height - 0.5) / 0.42); };
  lamp.onpointerdown = (e) => { lamp.setPointerCapture(e.pointerId); lightAt(e); }; lamp.onpointermove = (e) => { if (lamp.hasPointerCapture(e.pointerId)) lightAt(e); };
  lamp.onkeydown = (e) => { const d = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, 0.15], ArrowDown: [0, -0.15] }[e.key]; if (d) { e.preventDefault(); const [x, y] = C().light; aimLight(x + d[0], y + d[1]); } };

  // ---------- Till kortet ----------

  function cardPart(withChanges) {
    const s = C(), v = make(), f = fitted(s), was = changed(s), shots = (o, n) => n.map((i) => v.snapshot(SHOT.w * 3.2, SHOT.h * 3.2, { q: viewQ(VIEWS[i][1], VIEWS[i][2]), ...FACE, fit: 118, light: SOFT_LIGHT, background: [0.914, 0.886, 0.875], ...o }));
    const put3 = (amt) => { const q = shaped(s, amt); v.update({ pos: q.pos, nrm: q.now }); };
    // Kortet kan öppnas utan att 3D-steget har visats.
    const go = () => {
      if (!v.mesh) return null; v.w ||= 300; v.h ||= 300; v.dpr ||= 1; v.frameAll();
      v.update({ pos: f.pos, nrm: f.now, base: f.base, heat: asym(s).heat }); put3(H.still());
      const list = [1, 2, 3], before = shots({ mode: 0, ghost: false }, list), map = shots({ mode: 3, ghost: false }, [2])[0];
      let now = null; if (was && withChanges) { put3(s.amt); now = shots({ mode: 0, ghost: true }, list); }
      put3(s.amt); lastForm = null; shown = '';
      return { demo: s.demo, before, after: now, map, rows: measureRows(s, 'till'), asym: asym(s).rows, scaled: f.k !== 1, changes: was ? changeRows(s) : null };
    };
    if (v.owner !== s) { v.owner = s; shown = ''; task = task.then(() => v.setMesh({ ...s.mesh, pos: f.pos, nrm: f.now, base: f.base, heat: null })); }
    return task.then(go);
  }
  // Stor bild från den vy som visas, med samma ljus och yta.
  function big() {
    const s = C(), f = fitted(s), v = view, q = [...v.q], dir = sideOf(q), v0 = f.v, v1 = after(s);
    const put3 = (amt) => { const w = shaped(s, amt); v.update({ pos: w.pos, nrm: w.now }); };
    const shoot = (o, marks, k, ghost, values) => v.snapshot(Math.round(o.w * SCALE), Math.round(o.h * SCALE), { q, ...FACE, light: s.light, mode: s.mode, ghost, background: [0.914, 0.886, 0.875], overlay: (g, at) => lines3(g, at, dir, marks, k * SCALE, values) });
    const measures = measureRows(s, 'till').filter((r) => r.changed).map((r) => {
      if (r.key === 'chin') return { key: r.key, name: r.name, text: r.text };
      return { key: r.key, name: r.name, from: r.from, to: r.to, diff: `${fmt(Math.round(v1[r.key]) - Math.round(v0[r.key]))} mm`, ref: REF[r.key] ? refText({ ref: REF[r.key], unit: ' mm' }) : '' };
    });
    const { pair, mid } = changeRows(s), one = (t) => (t === SAME ? '0' : t);
    task = task.then(() => {
      put3(H.still()); const original = shoot(SMALL, f.marks, 0.5, false, false);
      put3(s.amt); const image = shoot(BIG, H.shapeMarks(f.marks, f.fields, s.amt), 1, host.marks(), true);
      lastForm = null; drawForm();
      return host.shot({ title: 'Huvudet i 3D med ändringar', image, original, measures, changes: [...pair.map(([name, [r, l]]) => [name, r === l ? r : `H ${one(r)}, V ${one(l)}`]), ...mid.map(([name, [t]]) => [name, t])] });
    });
  }
  // Rutan om riktvärden, med huvudet från den sida som visas.
  function info() {
    const s = C(), f = fitted(s), dir = sideOf(view.q) || (s.side === 'L' ? -1 : 1), now = H.shapeMarks(f.marks, f.fields, s.amt), p = profile(now, dir), v = measure(p, dir, 1);
    host.info({
      groups: LINES3, values: () => ({ from: measure(profile(f.marks, dir), dir, 1), to: v }),
      picture: (group) => {
        const [y0, y1, z] = group === 'bl' ? [now.n[1] + 36, now.pog[1] - 30, now.n[2] - 8] : group === 'vector' ? [now.n[1] + 18, now.pn[1] - 14, now.coR[2] + 8] : [now.pn[1] + 11, now.pog[1] - 14, now.sn[2]];
        return task.then(() => view.snapshot(INFO_PIC.w * 2.5, INFO_PIC.h * 2.5, { q: viewQ(dir * 90), target: [0, (y0 + y1) / 2, z], fit: (y0 - y1) / 2, light: s.light, mode: 0, ghost: false, background: [0.914, 0.886, 0.875],
          overlay: (g, at) => { const m = flatView(at, dir), a = { dir, v, mmPerPx: 1 }; drawInfo(g, m, p, a, group, 2.5); } }));
      },
    });
  }
  const cell = (v) => (v ? amtText(v) : SAME);
  const changeRows = (s) => ({
    pair: H.PAIR_SLIDERS.filter((k) => s.amt[`${k}R`] || s.amt[`${k}L`]).map((k) => [SLIDERS3[k][0], [cell(s.amt[`${k}R`]), cell(s.amt[`${k}L`])]]),
    mid: H.MID_SLIDERS.filter((k) => s.amt[k]).map((k) => [SLIDERS3[k][0], [k === 'shift' ? `${amtText(s.amt[k]).slice(1)} åt ${s.amt[k] > 0 ? 'vänster' : 'höger'}` : cell(s.amt[k])]]),
  });

  return {
    open, demo, changed, toSide, cardPart, ready: () => !!C()?.face, asymClear: () => !!C()?.face && asym().rows.some((r) => r.clear),
    render(step) {
      const s = C(); $('views').hidden = $('light').hidden = step !== 'form'; $('undo3').hidden = $('compare3').hidden = true;
      if (step === 'scan' || !s) return;
      show(step); ({ turn: panelTurn, marks: panelMarks, form: panelForm })[step]();
      if (step !== 'form') view.draw();
    },
    leave() { if (view) view.active = false; holding = false; }, nudge,
  };
}
