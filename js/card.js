// Konsultationskortet. Layouten skrivs en gång och ritas antingen till PDF eller PNG.
import { explain, posture, scleraText, sidesText, changesText, GROUPS, SOURCES, MORPH_SHORT, FULL, changeKeys, SIDES_NOTE, ASYM3, asymText } from './text.js';
import { COLORS, fmt, plain } from './overlay.js';
import { ASSUMED_FACE_MM, REF } from './geometry.js';
import { SIDE } from './sides.js';
import { CONTROLS, moves } from './morph.js';

const INK = '#2b0f14', SOFT = '#6d555a', RULE = '#e3d3d0';

export const wrap = (d, s, w, size, bold) => {
  const out = [];
  for (const para of String(s).split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/)) {
      const t = line ? `${line} ${word}` : word;
      if (line && d.measure(t, size, bold) > w) { out.push(line); line = word; } else line = t;
    }
    out.push(line);
  }
  return out;
};

const refText = (r) => (r.ref ? `${fmtRef(r.ref[0])} till ${fmtRef(r.ref[1])}${r.unit.trim() === '°' ? '°' : ''}` : '');
const fmtRef = (v) => (v < 0 ? `−${-v}` : String(v));
const plusMinus = (err) => `± ${Math.max(1, Math.round(err))}`;
const isAngle = (key) => ['nla', 'gonial', 'neck'].includes(key);
export const unitOf = (key) => (isAngle(key) ? '°' : ' mm');
// Avstånd skrivs utan tecken, lägen mot en linje med.
const numText = (key, v) => (isAngle(key) || ['throat', 'sag', 'fold'].includes(key) ? plain(v) : fmt(v));
export const valueText = (r) => `${numText(r.key, r.value)} ${plusMinus(r.err)}${r.unit}`;
export const diffText = (q) => `${plain(q.diff)} ${plusMinus(q.err)}${unitOf(q.key)}`;
export const oneText = (key, v) => `${numText(key, v)}${unitOf(key)}`;
// Före och efter reglagen. arrow: Helvetica i PDF:en saknar pil, så kortet skriver "till".
export const stepText = (key, from, to, arrow = '→') => {
  const a = numText(key, from), b = numText(key, to);
  return a === b ? `${b}${unitOf(key)}` : `${a} ${arrow} ${b}${unitOf(key)}`;
};
export const SAME = 'Oförändrad';
export const amtText = (v, unit = ' mm') => (v ? `${v > 0 ? '+' : '−'}${String(Math.abs(v)).replace('.', ',')}${unit}` : SAME);
// Reglagen som är ändrade på någon av sidorna: [namn, text per sida]. list: [{ amt }].
export const changeRows = (list) => Object.keys(MORPH_SHORT).filter((k) => list.some((s) => moves(s.amt).includes(k)))
  .map((k) => [MORPH_SHORT[k], list.map((s) => amtText(s.amt[k], CONTROLS[k][3]))]);
export { refText };

// c: { sides, diffs, changed, date, questions: [text], notes }
// sides: en eller två { side, a, amt, from, after, photo, before, changed }, där from och after är måtten före och efter reglagen
// och bilderna är canvas med proportionerna i PHOTO (en sida) eller PAIR.
// scan: { before, after, map, rows, asym, changes, scaled } från 3D-läget, eller null. Minst ett av sides och scan finns.
export const PHOTO = { w: 286, h: 330 };
export const PAIR = { w: 254, h: 226 };
// Bilderna av 3D-skanningen, tre i bredd.
export const SHOT = { w: 168, h: 196 };
export const asymCell = (r) => (r.key === 'chin' ? (Math.round(r.value) ? `${plain(r.value)} ± ${r.err} mm åt ${r.value > 0 ? 'vänster' : 'höger'}` : `0 ± ${r.err} mm`)
  : Math.round(r.value) ? `${plain(r.value)} ± ${r.err} mm mer på ${r.value > 0 ? 'höger' : 'vänster'} sida` : `0 ± ${r.err} mm`);
const M = 36;

export function layoutCard(d, c) {
  const R = d.width - M, W = R - M, pair = c.sides.length > 1, only3 = !c.sides.length, first = c.sides[0]?.a;
  const right = (t, x, y, size, o) => d.text(t, x - d.measure(t, size, o?.bold), y, size, o);
  const head = (title) => { d.text(title, M, 50, 19, { bold: true, color: INK }); right(c.date, R, 50, 9.5, { color: SOFT }); };

  head('Sidoprofil inför konsultation');
  d.text(`Egen mätning på ${only3 ? 'en 3D-skanning' : pair ? 'två foton, ett från varje sida' : 'ett foto'}. Ett underlag för samtal, inte en diagnos eller behandlingsplan.`, M, 66, 9.5, { color: SOFT });

  const scale = first?.scaleKnown ? 'Skala: egen mätning näsrot–haktipp.' : `Skala: schablon, ${ASSUMED_FACE_MM} mm näsrot–haktipp. Kan slå fel med cirka 10 %.`;
  const units = `mm räknas vågrätt från linjen, + är framåt. ${scale}`;
  let y = only3 ? scanTop(88) : pair ? pairTop() : singleTop();

  function singleTop() {
    const top = 80, x = M + PHOTO.w + 18, w = R - x;
    d.image(c.sides[0].photo, M, top, PHOTO.w, PHOTO.h);
    let ry = top + 9;
    d.text(`Mått, ${SIDE[c.sides[0].side].low} sida`, x, ry, 8, { color: SOFT }); right('Riktvärde', R, ry, 8, { color: SOFT });
    ry += 7;
    for (const g of Object.keys(GROUPS)) {
      const e = explain(g, first);
      d.line(x, ry, R, ry, RULE); ry += 14;
      d.text(GROUPS[g], x, ry, 10.5, { bold: true, color: COLORS[g] }); ry += 14;
      if (!e.rows.length) { d.text('Punkterna är inte satta', x, ry, 9.5, { color: SOFT }); ry += 13.5; }
      for (const r of e.rows) {
        d.text(r.label, x, ry, 9.5, { color: INK });
        right(valueText(r), x + w * 0.69, ry, 9.5, { bold: true, color: INK });
        right(refText(r) || '–', R, ry, 9, { color: SOFT });
        ry += 13.5;
      }
      ry += 2.5;
    }
    d.line(x, ry, R, ry, RULE); ry += 12;
    for (const l of wrap(d, units, w, 8)) { d.text(l, x, ry, 8, { color: SOFT }); ry += 10; }
    return Math.max(top + PHOTO.h, ry) + 20;
  }

  function pairTop() {
    let ry = 86;
    c.sides.forEach((s, i) => {
      const x = i ? R - PAIR.w : M;
      d.text(`${SIDE[s.side].name} sida`, x, ry, 10.5, { bold: true, color: INK });
      d.image(s.photo, x, ry + 6, PAIR.w, PAIR.h);
    });
    ry += 6 + PAIR.h + 15;
    const xs = { m: M + 100, r: M + 252, l: M + 334, d: M + 424 };
    for (const [t, x] of [['Höger', xs.r], ['Vänster', xs.l], ['Skillnad', xs.d], ['Riktvärde', R]]) right(t, x, ry, 8, { color: SOFT });
    ry += 5;
    for (const g of Object.keys(GROUPS)) {
      const es = c.sides.map((s) => explain(g, s.a)), rows = es.map((e) => new Map(e.rows.map((r) => [r.key, r])));
      const list = [...new Map([...rows[0], ...rows[1]]).values()];
      d.line(M, ry, R, ry, RULE); ry += 11.5;
      d.text(GROUPS[g], M, ry, 9.5, { bold: true, color: COLORS[g] });
      if (!list.length) { d.text('Punkterna är inte satta', xs.m, ry, 9.5, { color: SOFT }); ry += 12; }
      for (const r of list) {
        const [a, b] = rows.map((m) => m.get(r.key)), diff = c.diffs.find((q) => q.key === r.key);
        d.text(r.label, xs.m, ry, 9.5, { color: INK });
        right(a ? valueText(a) : '–', xs.r, ry, 9.5, { bold: true, color: INK });
        right(b ? valueText(b) : '–', xs.l, ry, 9.5, { bold: true, color: INK });
        right(diff ? diffText(diff) : '–', xs.d, ry, 9.5, { bold: diff?.clear, color: diff?.clear ? INK : SOFT });
        right(refText(r) || '–', R, ry, 9, { color: SOFT });
        ry += 12;
      }
      ry -= 6.5;
    }
    d.line(M, ry, R, ry, RULE); ry += 11;
    for (const l of wrap(d, `${units} Skillnaden är fetstilt när den är större än osäkerheten.`, W, 8)) { d.text(l, M, ry, 8, { color: SOFT }); ry += 10; }
    return ry + 6;
  }

  // Bilder och mått från 3D-skanningen.
  function shots(list, top, title) {
    d.text(title, M, top, 10.5, { bold: true, color: INK });
    list.forEach((img, i) => d.image(img, M + i * ((W - SHOT.w) / 2), top + 6, SHOT.w, SHOT.h));
    return top + SHOT.h + 22;
  }
  function scanTop(top) {
    const q = c.scan; let ry = shots(q.before, top, 'Skanningen: snett från höger, framifrån och snett från vänster');
    const x = M + 128, mh = 128 * (SHOT.h / SHOT.w), t = asymText(q.asym);
    d.image(q.map, M, ry - 2, 128 - 14, mh * (114 / 128));
    let ty = ry + 7; d.text('Höger mot vänster', x, ty, 10.5, { bold: true, color: INK }); ty += 6;
    for (const r of q.asym) { d.line(x, ty, R, ty, RULE); ty += 12.5; d.text(ASYM3[r.key].name, x, ty, 9.5, { color: INK }); right(asymCell(r), R, ty, 9.5, { bold: r.clear, color: r.clear ? INK : SOFT }); ty += 4.5; }
    d.line(x, ty, R, ty, RULE); ty += 12;
    for (const l of wrap(d, `${t.body} På kartan sticker orange ut mer än den andra sidan och blått mindre. Fetstil: större än osäkerheten.`, R - x, 8)) { d.text(l, x, ty, 8, { color: SOFT }); ty += 10; }
    ry = Math.max(ty, ry + mh * (114 / 128)) + 10;
    for (const [s, at] of [['Mått', M], ['Värde', R - 90], ['Riktvärde', R]]) (at === M ? d.text(s, M, ry, 8, { color: SOFT }) : right(s, at, ry, 8, { color: SOFT })); ry += 5;
    for (const r of q.rows.filter((o) => o.key !== 'chin')) {
      d.line(M, ry, R, ry, RULE); ry += 11.5; d.text(r.name, M, ry, 9.5, { color: INK });
      right(r.from.replace(' mm', ` ${plusMinus(r.err)} mm`), R - 90, ry, 9.5, { bold: true, color: INK });
      right(REF[r.key] ? refText({ ref: REF[r.key], unit: ' mm' }) : '–', R, ry, 9, { color: SOFT }); ry += 4;
    }
    d.line(M, ry, R, ry, RULE); ry += 11;
    d.text(`mm räknas vågrätt från linjen, + är framåt. ${q.scaled ? 'Filens skala var orimlig och är omräknad, så måtten kan slå fel med cirka 10 %.' : 'Skalan kommer från skanningen.'}`, M, ry, 8, { color: SOFT });
    return ry + 14;
  }

  // Fotnot nederst, resten får utrymmet däremellan
  const footer = (texts) => {
    const lines = texts.flatMap((s) => wrap(d, s, W, 7)), top = d.height - 26 - lines.length * 9;
    d.line(M, top - 6, R, top - 6, RULE);
    lines.forEach((l, i) => d.text(l, M, top + 5 + i * 9, 7, { color: SOFT }));
    return top;
  };
  let end = footer([
    'Alla mått utgår från linjen öra–ögonhåla (Frankfurtplanet). Den avviker från naturlig huvudhållning med flera grader mellan personer, så värdena ska bekräftas kliniskt.',
    `Riktvärdena gäller vuxna och bygger på små, ensidiga urval. ${only3 ? `${SOURCES[0]} ${SOURCES[2].split(' Orbital')[0]}` : SOURCES.join(' ')}`,
  ]);

  // Välj den största textstorlek som får plats. Räcker inte det fortsätter texten på nästa sida.
  const named = (s, t) => (pair ? `${SIDE[s.side].name} sida: ${t}` : t);
  const blocks = (s) => {
    const o = [], lh = s * 1.36;
    const title = (t) => o.push({ t, bold: true, s: s + 1.5, dy: lh + 3, x: 0, keep: lh * 2 });
    const para = (t) => wrap(d, t, W, s).forEach((l) => o.push({ t: l, s, dy: lh, x: 0 }));
    const gap = () => o.push({ gap: s * 0.8 });
    if (pair) { title('Höger mot vänster'); para(`${sidesText(c.diffs)} ${SIDES_NOTE}`); gap(); }
    if (!only3) { title('Huvudhållning'); c.sides.forEach((q) => para(named(q, posture(q.a)))); gap(); }
    const eyes = c.sides.map((q) => [q, scleraText(q.a.eye, q.a.vector)]).filter(([, t]) => t?.card);
    if (eyes.length) { title('Undervita och huvudlutning'); eyes.forEach(([q, t]) => para(named(q, `${t.lead} ${t.body}`))); gap(); }
    if (c.questions.length) {
      title('Frågor att ta med');
      c.questions.forEach((q, i) => wrap(d, q, W - 16, s).forEach((t, j) => o.push({ t, s, dy: lh + (j ? 0 : 2.5), x: 16, n: j ? null : `${i + 1}.` })));
      gap();
    }
    if (c.notes.trim()) { title('Egna anteckningar'); para(c.notes.trim()); }
    return o;
  };
  const tall = (o) => o.reduce((h, b) => h + (b.gap ?? b.dy), 0);
  let list = null;
  for (const s of [10.5, 10, 9.5, 9, 8.5]) { list = blocks(s); if (tall(list) <= end - 8 - y) break; }
  for (const b of list) {
    if (b.gap) { y += b.gap; continue; }
    if (y + b.dy + (b.keep || 0) > end - 8) { d.page(); head('Sidoprofil, fortsättning'); y = 66; end = d.height - 26; }
    y += b.dy;
    if (b.n) d.text(b.n, M, y - 3, b.s, { bold: true, color: COLORS.bl });
    d.text(b.t, M + b.x, y - 3, b.s, { bold: b.bold, color: INK });
  }

  let cols = [R], heads = [];
  // Ny sida när höjden h inte får plats. cont: mitt i en tabell, så kolumnrubrikerna upprepas.
  const room = (h, cont) => {
    if (y + h <= d.height - 26) return;
    d.line(M, y, R, y, RULE); d.page(); head('Mina ändringar, fortsättning'); y = 72;
    if (cont && heads.length) { heads.forEach((t, i) => right(t, cols[i], y, 9, { color: SOFT })); y += 6; }
  };
  const row = (label, cells) => {
    room(16, true);
    d.line(M, y, R, y, RULE); y += 10.5;
    d.text(label, M, y, 10, { color: INK });
    cells.forEach((t, i) => right(t, cells.length === 1 ? R : cols[i], y, 10, { bold: t !== SAME, color: t === SAME ? SOFT : INK })); y += 3.5;
  };
  const section = (title) => { room(54); y += 12; d.text(title, M, y, 11, { bold: true, color: INK }); heads.forEach((t, i) => right(t, cols[i], y, 9, { color: SOFT })); y += 6; };

  if (c.changed) photoChanges();
  if (c.front) frontChanges();
  if (c.scan && !only3) { d.page(); head('3D-skanning av huvudet'); scanTop(72); }
  if (c.scan?.after) scanChanges();

  function scanChanges() {
    d.page(); head('Mina ändringar i 3D');
    d.text('Egen visualisering. Hudytan är flyttad och visar inte hur en behandling skulle bli.', M, 66, 9.5, { color: SOFT });
    y = shots(c.scan.before, 88, 'Original'); y = shots(c.scan.after, y, 'Med ändringar. Den blå linjen är originalets kontur') - 8;
    const { pair: p3, mid } = c.scan.changes; cols = [M + 390, R];
    if (p3.length) { heads = ['Höger', 'Vänster']; section('Kind och käkvinkel'); for (const [name, cells] of p3) row(name, cells); y += 6; }
    heads = []; if (mid.length) { section('Näsa, läpp och käke'); for (const [name, cells] of mid) row(name, cells); y += 6; }
    const moved3 = c.scan.rows.filter((r) => r.changed);
    if (moved3.length) { section('Måtten före och efter'); for (const r of moved3) row(r.name, [r.text]); }
    d.line(M, y, R, y, RULE);
  }

  // front: { before, after, changes: { pair, mid }, rows } från läget Framifrån.
  function frontChanges() {
    d.page(); head('Mina ändringar framifrån');
    d.text('Egen visualisering. Ljus och skugga är beräknade på en ungefärlig modell av ansiktet.', M, 66, 9.5, { color: SOFT });
    y = 88; [[c.front.before, 'Original', M], [c.front.after, 'Med ändringar', R - PAIR.w]].forEach(([img, label, x]) => { d.text(label, x, y, 10.5, { bold: true, color: INK }); d.image(img, x, y + 6, PAIR.w, PAIR.h); });
    y += PAIR.h + 26; const { pair: p2, mid } = c.front.changes; cols = [M + 390, R];
    if (p2.length) { heads = ['Höger', 'Vänster']; section('Kindben och käkvinkel'); for (const [name, cells] of p2) row(name, cells); y += 6; }
    heads = []; if (mid.length) { section('Käke och haka'); for (const [name, cells] of mid) row(name, cells); y += 6; }
    if (c.front.rows.length) { section('Måtten före och efter'); for (const r of c.front.rows) row(r.name, [`${r.from} till ${r.to}`]); }
    d.line(M, y, R, y, RULE);
  }

  // Egen sida med ändringarna: original och ändrad bild för varje sida, och vad som är flyttat.
  function photoChanges() {
    d.page(); head('Mina ändringar på bilderna');
    d.text('Egen visualisering. Reglagen flyttar bilden och visar inte hur en behandling skulle bli.', M, 66, 9.5, { color: SOFT });
    y = 88;
    const tile = (img, label, x, top) => { d.text(label, x, top, 10.5, { bold: true, color: INK }); d.image(img, x, top + 6, PAIR.w, PAIR.h); };
    if (pair) {
      c.sides.forEach((s, i) => {
        const x = i ? R - PAIR.w : M, name = `${SIDE[s.side].name} sida`;
        tile(s.before, `${name}, original`, x, y); tile(s.changed, `${name}, med ändringar`, x, y + PAIR.h + 24);
      });
      y += 2 * (PAIR.h + 24) + 2;
    } else { tile(c.sides[0].before, 'Original', M, y); tile(c.sides[0].changed, 'Med ändringar', R - PAIR.w, y); y += PAIR.h + 26; }

    cols = pair ? [M + 390, R] : [R]; heads = pair ? c.sides.map((s) => SIDE[s.side].name) : [];
    section('Reglagen');
    for (const [name, cells] of changeRows(c.sides)) row(name, cells);
    y += 6; section('Måtten före och efter');
    for (const k of changeKeys(c.sides)) row(FULL[k], c.sides.map((s) => stepText(k, s.from[k], s.after[k], 'till')));
    d.line(M, y, R, y, RULE); y += 16;
    if (!pair) return;
    const t = changesText(c.sides); room(39);
    for (const l of wrap(d, `${t.lead} ${t.body}`, W, 9.5)) { d.text(l, M, y, 9.5, { color: INK }); y += 13; }
  }
}
