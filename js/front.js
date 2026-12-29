// Läget Framifrån: ett foto framifrån, punkter, och reglage där framflyttningar visas som ljus och skugga.
import * as F from './relief.js';
import { makeMorpher } from './morph.js';
import { apply, similarity } from './geometry.js';
import { makePen, COLORS, fmt, plain } from './overlay.js';
import { FRONT_POINTS, FRONT_TABS, FRONT_MEASURES } from './text.js';
import { amtText, SAME, PAIR } from './card.js';
import { BIG, SMALL, SCALE } from './shot.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const press = (b, on) => b.setAttribute('aria-pressed', !!on);

export const FRONT_STEPS = [['front', 'Foto'], ['fpts', 'Punkter'], ['fedit', 'Testa']];
export const isFront = (step) => ['front', 'fpts', 'fedit'].includes(step);
const ORDER = [...F.FIRST, ...F.REST];
const pairOf = (id) => /[RL]$/.test(id) && id.slice(0, -1), info = (id) => FRONT_POINTS[id] || FRONT_POINTS[pairOf(id)];
const nameOf = (id) => (FRONT_POINTS[id] ? FRONT_POINTS[id].name : `${info(id).name}, ${id.endsWith('R') ? 'höger' : 'vänster'}`);
// Hur stor del av reglaget som flyttar huden i sidled eller höjdled, så att punkten följer fingret.
const GIVES = { angleW: 0.65, angleD: 0.65, body: 0.55, zygoma: 0.85, chinV: 0.9 };
const DEMO = { file: 'img/front.jpg', pts: { eR: [355.5, 457], eL: [604.5, 457], st: [488, 721], me: [496, 896], sn: [480, 632], sm: [495, 772], ckR: [295, 543], ckL: [665, 543], zyR: [200, 600], zyL: [757, 600], goR: [276, 805], goL: [685, 805], jbR: [360, 867], jbL: [625, 866], moR: [394, 721], moL: [581, 721] } };

const freshFront = (src, extra) => ({ src, demo: false, note: '', pts: {}, soft: new Set(), ok: new Set(), touched: new Set(), sel: 'eR', undo: [], amt: F.still(), side: 'both', tab: 'jaw', light: null, pull: '', mid: false, prep: null, ...extra });

// host: { get(), set(f), step(), go(step), render(), fit(), marks(), pupils(), sides(), tile(…), shot(innehåll) }
export function createFront(host) {
  const C = () => host.get(), ready = (f = C()) => !!f && ORDER.every((id) => f.pts[id]) && F.usable(f.pts);
  const changed = (f = C()) => !!f && F.KEYS.some((k) => f.amt[k]);

  // ---------- Bild och punkter ----------

  const load = (canvas, note = '') => { host.set(freshFront(canvas, { note })); host.go('fpts'); };
  async function demo() {
    const img = new Image(); img.src = DEMO.file; await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0);
    host.set(freshFront(c, { demo: true, pts: Object.fromEntries(Object.entries(DEMO.pts).map(([k, q]) => [k, { x: q[0], y: q[1] }])), ok: new Set(ORDER), touched: new Set(ORDER), sel: 'goR' })); host.go('fpts');
  }
  const snapshot = () => { const f = C(); f.undo.push(JSON.stringify({ pts: f.pts, soft: [...f.soft], ok: [...f.ok], touched: [...f.touched], sel: f.sel })); if (f.undo.length > 60) f.undo.shift(); };
  function undo() { const f = C(), u = f.undo.pop(); if (!u) return; const o = JSON.parse(u), had = !!f.pts.sn; Object.assign(f, o, { soft: new Set(o.soft), ok: new Set(o.ok), touched: new Set(o.touched) }); if (had !== !!f.pts.sn) host.fit(); host.render(); }
  function place(id, w) {
    const f = C(), s = f.src; f.pts[id] = { x: Math.max(0, Math.min(s.width, w.x)), y: Math.max(0, Math.min(s.height, w.y)) };
    f.touched.add(id); f.ok.add(id); f.soft.delete(id);
    const { eR, eL } = f.pts; if (eR && eL && eR.x > eL.x && !f.pts.sn) { f.pts.eR = eL; f.pts.eL = eR; }
    // De fyra första avgör var resten hamnar, så länge de inte är satta för hand.
    if (F.FIRST.includes(id) && F.FIRST.every((k) => f.pts[k])) { const all = F.suggestFront(f.pts); for (const k of F.REST) if (!f.touched.has(k)) { f.pts[k] = all[k]; f.soft.add(k); } }
  }
  function mirror() {
    const f = C(), c = document.createElement('canvas'), w = (c.width = f.src.width); c.height = f.src.height;
    const g = c.getContext('2d'); g.translate(w, 0); g.scale(-1, 1); g.drawImage(f.src, 0, 0); f.src = c;
    const swap = (id) => (pairOf(id) ? pairOf(id) + (id.endsWith('R') ? 'L' : 'R') : id), names = (set) => new Set([...set].map(swap));
    f.pts = Object.fromEntries(Object.entries(f.pts).map(([id, q]) => [swap(id), { x: w - q.x, y: q.y }]));
    Object.assign(f, { soft: names(f.soft), ok: names(f.ok), touched: names(f.touched), undo: [], light: null }); host.render();
  }

  // ---------- Ansiktet, rakt och i lagom storlek ----------

  function prep(f = C()) {
    const key = JSON.stringify([f.pts, host.pupils()]); if (f.prep?.key === key && f.prep.src === f.src) return f.prep;
    const { eR, eL } = f.pts, dx = eL.x - eR.x, dy = eL.y - eR.y, mm = (host.pupils() || F.PUPILS) / Math.hypot(dx, dy), s = Math.min(4.4, 1.4 / mm), mid = { x: (eR.x + eL.x) / 2, y: (eR.y + eL.y) / 2 };
    const o = { x: 108 * s, y: 104 * s }, m = similarity(-Math.atan2(dy, dx), mm * s, mid, o), pts = Object.fromEntries(Object.entries(f.pts).map(([k, q]) => { const w = apply(m, q); return [k, { x: (w.x - o.x) / s, y: (w.y - o.y) / s }]; }));
    const c = document.createElement('canvas'); c.width = Math.round(216 * s); c.height = Math.round((104 + pts.me.y + 82) * s);
    const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.setTransform(...m); g.drawImage(f.src, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0);
    const face = F.makeFace(pts), d = g.getImageData(0, 0, c.width, c.height).data, lin = (v) => (v / 255) ** 2.2;
    const rgb = (x, y) => { const px = Math.round(o.x + x * s), py = Math.round(o.y + y * s), i = (py * c.width + px) * 4; return px < 0 || py < 0 || px >= c.width || py >= c.height || d[i + 3] < 255 ? null : [d[i], d[i + 1], d[i + 2]]; };
    const read = face.readLight((x, y) => { const v = rgb(x, y); return v && 0.3 * lin(v[0]) + 0.59 * lin(v[1]) + 0.11 * lin(v[2]); }); face.readSkin(rgb);
    if (read) face.own = read;
    return (f.prep = { key, src: f.src, base: c, m, o, s, face, draw: makeMorpher(c, F.frontField(face, o, s)) });
  }
  const at = (q, P) => ({ x: P.o.x + q.x * P.s, y: P.o.y + q.y * P.s });
  const faceRect = (P, pad = 1) => { const { zyR, zyL, me } = P.face.p, a = at({ x: zyR.x - 17 * pad, y: -58 }, P), b = at({ x: zyL.x + 17 * pad, y: me.y + 30 }, P); return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }; };
  const picture = (f, amt = f.amt) => prep(f).draw.render({ amt, light: f.light });

  // Den gamla konturen, streckad där den har flyttats.
  function ghost(P, amt, pen, view) {
    for (const s of ['R', 'L']) {
      const q = P.face.side[s]; let part = [];
      for (let y = q.yz - 25 * P.face.k; ; y += 1.5) {
        const end = y > P.face.p.me.y, o = { x: P.face.axis(y) + q.s * q.half(Math.min(y, P.face.p.me.y)), y: Math.min(y, P.face.p.me.y) }, t = P.face.move(amt, o);
        if (Math.hypot(t.x - o.x, t.y - o.y) > 0.8) part.push(apply(view, at(o, P))); else { if (part.length > 2) pen.line(part, COLORS.level, { w: 1.2, dash: [4, 4], halo: 0.8 }); part = []; }
        if (end) { if (part.length > 2) pen.line(part, COLORS.level, { w: 1.2, dash: [4, 4], halo: 0.8 }); break; }
      }
    }
  }
  const midline = (P, amt, pen, view, k = 1) => { const line = (a, b) => pen.line([apply(view, at(a, P)), apply(view, at(b, P))], COLORS.bl, { w: 1.4 * k, halo: k }); line({ x: 0, y: -45 }, { x: 0, y: P.face.p.me.y + 14 }); line({ x: -44, y: 0 }, { x: 44, y: 0 }); pen.dot(apply(view, at(P.face.move(amt, P.face.p.me), P)), COLORS.bl, 3); };

  let holding = false;
  function scene(step) {
    const f = C();
    if (step === 'fpts') return { image: f.src, m: [1, 0, 0, 1, 0, 0], movable: true, selected: f.sel, points: ORDER.filter((id) => f.pts[id]).map((id) => ({ id, p: f.pts[id], label: nameOf(id), soft: f.soft.has(id) })) };
    const P = prep(f), amt = holding ? F.still() : f.amt, tab = FRONT_TABS[f.tab].sliders, base = (k) => (k in tab ? k : k.slice(0, -1));
    const grips = host.marks() && !holding ? Object.keys(P.face.pull).filter((id) => Object.keys(P.face.pull[id]).every((k) => base(k) in tab)) : [];
    return {
      image: picture(f, amt), m: [1, 0, 0, 1, 0, 0], movable: grips.length > 0, grab: 4, selected: f.pull, points: grips.map((id) => ({ id, p: at(P.face.move(amt, P.face.points[id]), P) })),
      overlay(g, view) { const pen = makePen(g); if (host.marks() && !holding && changed(f)) ghost(P, amt, pen, view); if (f.mid) midline(P, amt, pen, view); },
    };
  }

  // Dra i en punkt: utåt, nedåt eller, för det som bara syns som ljus, uppåt för framåt.
  let pull = null;
  const twins = (key) => { const f = C(), b = key.slice(0, -1); return F.PAIRS.includes(b) && f.side === 'both' ? [`${b}R`, `${b}L`] : [key]; };
  const set = (key, v) => { const [lo, hi, by] = F.limitOf(key); for (const k of twins(key)) C().amt[k] = Math.max(lo, Math.min(hi, Math.round(v / by) * by)) || 0; };
  const gives = (key) => GIVES[F.PAIRS.includes(key.slice(0, -1)) ? key.slice(0, -1) : key] || 1;
  function pick(id) {
    const f = C(); f.pull = id; if (f.side !== 'both' && pairOf(id)) f.side = id.slice(-1); host.render();
    const key = Object.keys(prep(f).face.pull[id])[0]; $(`f-${key in F.LIMITS ? key : key.slice(0, -1)}`)?.closest('.slide').scrollIntoView({ block: 'nearest' });
  }
  function drag(id, w) {
    if (pull?.id !== id) return; const P = prep(), x = (w.x - pull.at.x) / P.s, y = (w.y - pull.at.y) / P.s;
    for (const [key, [r, d]] of Object.entries(P.face.pull[id])) set(key, pull.amt[key] + (x * r + y * d) / gives(key));
  }

  const events = {
    select(id) { if (host.step() === 'fedit') pick(id); else { C().sel = id; host.render(); } },
    begin(id, points) { if (host.step() === 'fpts') snapshot(); else { const q = points.find((o) => o.id === id); pull = q && { id, at: { ...q.p }, amt: { ...C().amt } }; } },
    move(id, w) { if (host.step() === 'fpts') place(id, w); else drag(id, w); },
    end() { const f = C(); if (host.step() !== 'fpts') return; const left = F.FIRST.find((k) => !f.pts[k]); if (left) f.sel = left; else if (f.ok.size === F.FIRST.length && F.FIRST.includes(f.sel)) { f.sel = F.REST[0]; host.fit(); } host.render(); },
    abort() { if (host.step() === 'fpts') undo(); else { if (pull) C().amt = { ...pull.amt }; host.render(); } },
    nudge(dx, dy, zoom) {
      const f = C();
      if (host.step() === 'fpts') { const q = f.pts[f.sel]; if (!q) return; snapshot(); place(f.sel, { x: q.x + (dx * 0.75) / zoom, y: q.y + (dy * 0.75) / zoom }); }
      else for (const [key, [r, d]] of Object.entries(prep(f).face.pull[f.pull] || {})) { const v = dx * Math.sign(r) + dy * Math.sign(d); if (v) set(key, f.amt[key] + v * F.limitOf(key)[2]); }
      host.render();
    },
  };

  // ---------- Paneler ----------

  function panelPts() {
    const f = C(), left = F.FIRST.filter((k) => !f.pts[k]).length, all = f.ok.size >= ORDER.length, bad = !left && !F.usable(f.pts);
    $('fp-lead').textContent = left ? `Tryck i bilden där punkten ska sitta. ${left === 1 ? 'En punkt' : `${left} punkter`} kvar, sedan föreslår appen resten.`
      : bad ? 'Punkterna sitter inte som i ett ansikte framifrån. Kontrollera ögonen, munnen och hakan.' : f.soft.size ? `${f.soft.size} punkter är bara uppskattade. Dra dem till rätt ställe, särskilt käkvinklarna och kindbenen.` : 'Alla punkter är satta.';
    $('fp-name').textContent = nameOf(f.sel); $('fp-help').textContent = info(f.sel).help;
    $('fp-next').hidden = left > 0; $('fp-next').disabled = all; $('fp-next').textContent = all ? 'Alla punkter är kontrollerade' : 'Sitter rätt, nästa punkt';
    $('fp-picks').replaceChildren(...ORDER.filter((id) => f.pts[id] || F.FIRST.includes(id)).map((id) => { const b = el('button', { type: 'button', className: f.ok.has(id) ? 'ok' : '', onclick: () => { f.sel = id; host.render(); } }, el('i'), nameOf(id)); press(b, f.sel === id); return b; }));
    $('fp-note').textContent = f.note; $('fp-note').hidden = !f.note;
  }
  const keysFor = (b) => { const f = C(); return F.PAIRS.includes(b) ? (f.side === 'both' ? ['R', 'L'] : [f.side]).map((s) => b + s) : [b]; };
  const dirText = (v) => `${String(Math.abs(v)).replace('.', ',')} mm åt ${v > 0 ? 'vänster' : 'höger'}`;
  const outText = (b, v) => (!v ? '0 mm' : b === 'shift' ? dirText(v) : amtText(v));
  function slider(b, [name, lo, hi]) {
    const [min, max, by] = F.LIMITS[b], input = el('input', { type: 'range', id: `f-${b}`, min, max, step: by, oninput() { for (const k of keysFor(b)) C().amt[k] = +this.value; host.render(true); } });
    input.style.setProperty('--zero', -min / (max - min));
    return el('div', { className: 'slide' }, el('label', { htmlFor: input.id, textContent: name }), el('output', { id: `f-${b}-out` }), input, el('span', { textContent: lo }), el('span', { textContent: hi }));
  }
  function panelEdit() {
    const f = C(), tab = FRONT_TABS[f.tab], box = $('f-sliders'), P = prep(f), keep = $('f-tabs').scrollLeft;
    const used = (t) => Object.keys(t.sliders).some((b) => (F.PAIRS.includes(b) ? f.amt[`${b}R`] || f.amt[`${b}L`] : f.amt[b]));
    $('f-tabs').replaceChildren(...Object.entries(FRONT_TABS).map(([id, t]) => {
      const b = el('button', { type: 'button', role: 'tab', textContent: t.name + (used(t) ? ' •' : ''), onclick: () => { f.tab = id; f.pull = ''; host.render(); const n = $('f-tabs').querySelector('[aria-selected=true]'); n.focus({ preventScroll: true }); n.scrollIntoView({ block: 'nearest', inline: 'center' }); } });
      if (used(t)) b.setAttribute('aria-label', `${t.name}, ändrad`); b.setAttribute('aria-selected', f.tab === id); return b;
    })); $('f-tabs').scrollLeft = keep;
    const paired = Object.keys(tab.sliders).some((b) => F.PAIRS.includes(b)); $('f-side').hidden = !paired;
    for (const b of $('f-side').children) press(b, f.side === b.dataset.s);
    if (box.dataset.tab !== f.tab) { box.dataset.tab = f.tab; box.replaceChildren(...Object.entries(tab.sliders).map(([b, t]) => slider(b, t))); }
    for (const b in tab.sliders) {
      const v = keysFor(b).map((k) => f.amt[k]), short = (n) => (n ? amtText(n).replace(' mm', '') : '0');
      $(`f-${b}`).value = v.reduce((s, n) => s + n, 0) / v.length; $(`f-${b}-out`).textContent = v.length > 1 && v[0] !== v[1] ? `H ${short(v[0])}, V ${short(v[1])}` : outText(b, v[0]);
    }
    const up = Object.values(P.face.pull).some((o) => Object.entries(o).some(([k, d]) => d[1] < 0 && (k in tab.sliders || k.slice(0, -1) in tab.sliders)));
    $('f-note').textContent = tab.note; $('f-drag').textContent = `Dra i punkterna på bilden eller använd reglagen.${up ? ' Det som flyttas framåt ändras när du drar punkten uppåt.' : ''}`;
    $('f-marks').textContent = host.marks() ? 'Dölj punkter' : 'Visa punkter'; $('f-mid').textContent = f.mid ? 'Dölj mittlinje' : 'Visa mittlinje';
    const now = F.fromSide(host.sides()), src = F.KEYS.some((k) => now[k]);
    $('f-sync').hidden = !src; if (src) { $('f-pull').disabled = F.KEYS.every((k) => now[k] === f.amt[k]); $('f-pull').textContent = $('f-pull').disabled ? 'Samma som i sidobilderna' : 'Hämta från sidobilderna'; }
    $('f-big').disabled = !changed(f) && !f.light; $('f-reset').disabled = !changed(f); $('f-own').disabled = !f.light;
    const L = f.light || P.face.own; $('f-hard').value = Math.round(L.hard * 100); $('f-hard-out').textContent = `${Math.round(L.hard * 100)} %`; drawLamp(L);
    $('f-delta').replaceChildren(...measures(f).map((r) => el('div', {}, el('dt', { textContent: r.name }), el('dd', { className: r.from === r.to ? 'same' : '', textContent: r.from === r.to ? r.to : `${r.from} → ${r.to}` }))));
  }
  function measures(f) {
    const P = prep(f), a = F.measureFront(P.face.p), b = F.measureFront(Object.fromEntries(Object.entries(P.face.p).map(([k, q]) => [k, P.face.move(f.amt, q)])));
    const text = (k, v) => (k === 'ratio' ? `${Math.round(v)} %` : k === 'dev' ? (Math.round(v) ? `${plain(v)} mm åt ${v > 0 ? 'vänster' : 'höger'}` : '0 mm') : `${plain(v)} mm`);
    return Object.entries(FRONT_MEASURES).map(([k, name]) => ({ key: k, name, from: text(k, a[k]), to: text(k, b[k]), diff: k === 'ratio' ? '' : `${fmt(Math.round(b[k]) - Math.round(a[k]))} mm` }));
  }

  // ---------- Ljuset ----------

  const lamp = $('lamp');
  function drawLamp({ dir: [x, y] }) { const i = lamp.firstElementChild; i.style.left = `${50 + x * 42}%`; i.style.top = `${50 - y * 42}%`; lamp.setAttribute('aria-valuenow', Math.round((Math.atan2(y, x) * 180) / Math.PI)); lamp.setAttribute('aria-valuetext', `${Math.abs(x) < 0.2 ? 'Mitt framför' : x < 0 ? 'Från vänster i bilden' : 'Från höger i bilden'}${y > 0.2 ? ', uppifrån' : y < -0.2 ? ', underifrån' : ''}`); }
  const lightNow = () => { const f = C(), L = f.light || prep(f).face.own; return { dir: [...L.dir], hard: L.hard }; };
  const aim = (x, y) => { const r = Math.max(1, Math.hypot(x, y) / 0.94); C().light = { dir: [x / r, y / r], hard: lightNow().hard }; host.render(true); };
  const aimAt = (e) => { const b = lamp.getBoundingClientRect(); aim(((e.clientX - b.left) / b.width - 0.5) / 0.42, -((e.clientY - b.top) / b.height - 0.5) / 0.42); };
  lamp.onpointerdown = (e) => { lamp.setPointerCapture(e.pointerId); aimAt(e); }; lamp.onpointermove = (e) => { if (lamp.hasPointerCapture(e.pointerId)) aimAt(e); };
  lamp.onkeydown = (e) => { const d = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.12], ArrowDown: [0, -0.12] }[e.key]; if (d) { e.preventDefault(); const [x, y] = lightNow().dir; aim(x + d[0], y + d[1]); } };
  $('f-hard').oninput = (e) => { C().light = { ...lightNow(), hard: e.target.value / 100 }; host.render(true); };
  $('f-own').onclick = () => { C().light = null; host.render(); };

  $('fp-next').onclick = () => { const f = C(); snapshot(); f.ok.add(f.sel); f.soft.delete(f.sel); f.touched.add(f.sel); const i = ORDER.indexOf(f.sel), rest = [...ORDER.slice(i + 1), ...ORDER.slice(0, i)]; f.sel = rest.find((id) => !f.ok.has(id)) || f.sel; host.render(); };
  $('fp-mirror').onclick = mirror;
  for (const b of $('f-side').children) b.onclick = () => { C().side = b.dataset.s; host.render(); };
  $('f-mid').onclick = () => { C().mid = !C().mid; host.render(); };
  $('f-reset').onclick = () => { C().amt = F.still(); host.render(); };
  $('f-pull').onclick = () => { C().amt = F.fromSide(host.sides()); host.render(); };
  $('f-big').onclick = big;

  // ---------- Stor bild och kort ----------

  function changeRows(f) {
    const cell = (v) => (v ? amtText(v) : SAME), out = { pair: [], mid: [] };
    for (const t of Object.values(FRONT_TABS)) for (const [b, [name]] of Object.entries(t.sliders)) {
      if (F.PAIRS.includes(b)) { const r = f.amt[`${b}R`], l = f.amt[`${b}L`]; if (r || l) out.pair.push([name, [cell(r), cell(l)]]); } else if (f.amt[b]) out.mid.push([name, [outText(b, f.amt[b])]]);
    }
    return out;
  }
  const tile = (f, size, scale, after, marks) => { const P = prep(f); return host.tile(size, scale, after ? picture(f) : P.base, [1, 0, 0, 1, 0, 0], faceRect(P, 0.7), marks && f.mid ? (g, view) => midline(P, after ? f.amt : F.still(), makePen(g, scale), view) : null, [f.src, P.m]); };
  function big() {
    const f = C(), { pair, mid } = changeRows(f), one = (t) => (t === SAME ? '0' : t);
    return host.shot({
      title: 'Framifrån med ändringar', image: tile(f, BIG, SCALE, true, true), original: tile(f, SMALL, SCALE, false, true),
      changes: [...mid.map(([name, [t]]) => [name, t]), ...pair.map(([name, [r, l]]) => [name, r === l ? r : `H ${one(r)}, V ${one(l)}`]), ...(f.light ? [['Ljuset', 'Flyttat']] : [])],
      measures: measures(f).filter((r) => r.from !== r.to).map((r) => (r.key === 'dev' ? { name: r.name, text: `${r.from} till ${r.to}` } : { ...r, ref: '' })),
      foot: ['Ljus och skugga är beräknade på en ungefärlig modell av ansiktet, inte på en mätning.', ...(f.light ? ['Ljuset är flyttat i den stora bilden men inte i originalet, så en del av skillnaden kommer från ljuset.'] : []), ...(host.pupils() ? [] : ['Skala: schablon, 63 mm mellan pupillerna. Måtten kan slå fel med flera procent.'])],
    });
  }
  // Till kortet används fotots eget ljus, så att bara ändringarna skiljer bilderna åt.
  function cardPart() { const f = C(), keep = f.light; f.light = null; const part = { before: tile(f, PAIR, 3.2, false), after: tile(f, PAIR, 3.2, true), changes: changeRows(f), rows: measures(f).filter((r) => r.from !== r.to) }; f.light = keep; return part; }

  return {
    load, demo, ready, changed, scene, events, undo, cardPart,
    // Första gången hämtas ändringarna från sidobilderna av sig själva.
    enter() { const f = C(); if (host.step() === 'fedit' && !changed(f) && !f.synced) f.amt = F.fromSide(host.sides()); if (host.step() === 'fedit') f.synced = true; },
    leave() { holding = false; }, hold(v) { holding = v; },
    rect(step) { const f = C(); if (step === 'fedit') return faceRect(prep(f)); if (!f.pts.sn || !F.usable(f.pts)) return { x: 0, y: 0, w: f.src.width, h: f.src.height }; const { zyR, zyL, eR, me } = f.pts, w = Math.abs(zyL.x - zyR.x), y = Math.min(eR.y, f.pts.eL.y) - 0.3 * w; return { x: zyR.x - 0.12 * w, y, w: 1.24 * w, h: me.y + 0.14 * w - y }; },
    render(step) { if (step === 'fpts') panelPts(); else if (step === 'fedit') panelEdit(); },
  };
}
