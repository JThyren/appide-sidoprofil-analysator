// Konsultationskortet. Layouten skrivs en gång och ritas antingen till PDF eller PNG.
import { explain, posture, scleraText, GROUPS, SOURCES } from './text.js';
import { COLORS, fmt, plain } from './overlay.js';
import { ASSUMED_FACE_MM } from './geometry.js';

const INK = '#2b0f14', SOFT = '#6d555a', RULE = '#e3d3d0';

const wrap = (d, s, w, size, bold) => {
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
export const valueText = (r) => `${r.unit === '°' ? plain(r.value) : fmt(r.value)} ± ${Math.max(1, Math.round(r.err))}${r.unit}`;
export { refText };

// c: { a, date, questions: [text], notes, photo, morph: { image, caption } | null }
// photo och morph.image är canvas med proportionerna i PHOTO respektive MORPH.
export const PHOTO = { w: 286, h: 330 };
export const MORPH = { w: 138, h: 160 };

export function layoutCard(d, c) {
  const M = 36, R = d.width - M, W = R - M;
  d.text('Sidoprofil inför konsultation', M, 50, 19, { bold: true, color: INK });
  d.text(c.date, R - d.measure(c.date, 9.5), 50, 9.5, { color: SOFT });
  d.text('Egen mätning på ett foto. Ett underlag för samtal, inte en diagnos eller behandlingsplan.', M, 66, 9.5, { color: SOFT });

  let y = 80;
  d.image(c.photo, M, y, PHOTO.w, PHOTO.h);

  // Måtten
  const x = M + PHOTO.w + 18, w = R - x;
  let ry = y + 9;
  d.text('Mått', x, ry, 8, { color: SOFT }); d.text('Riktvärde', R - d.measure('Riktvärde', 8), ry, 8, { color: SOFT });
  ry += 7;
  for (const g of Object.keys(GROUPS)) {
    const e = explain(g, c.a);
    d.line(x, ry, R, ry, RULE); ry += 14;
    d.text(GROUPS[g], x, ry, 10.5, { bold: true, color: COLORS[g] }); ry += 14;
    if (!e.rows.length) { d.text('Punkterna är inte satta', x, ry, 9.5, { color: SOFT }); ry += 13.5; }
    for (const r of e.rows) {
      d.text(r.label, x, ry, 9.5, { color: INK });
      const v = valueText(r); d.text(v, x + w * 0.69 - d.measure(v, 9.5, true), ry, 9.5, { bold: true, color: INK });
      const t = refText(r) || '–'; d.text(t, R - d.measure(t, 9), ry, 9, { color: SOFT });
      ry += 13.5;
    }
    ry += 2.5;
  }
  d.line(x, ry, R, ry, RULE); ry += 12;
  const scale = c.a.scaleKnown ? 'Skala: egen mätning näsrot–haktipp.' : `Skala: schablon, ${ASSUMED_FACE_MM} mm näsrot–haktipp. Kan slå fel med cirka 10 %.`;
  for (const l of wrap(d, `mm räknas vågrätt från linjen, + är framåt. ${scale}`, w, 8)) { d.text(l, x, ry, 8, { color: SOFT }); ry += 10; }

  y = Math.max(y + PHOTO.h, ry) + 20;

  // Fotnot nederst, resten får utrymmet däremellan
  const foot = [
    'Alla mått utgår från linjen öra–ögonhåla (Frankfurtplanet). Den avviker från naturlig huvudhållning med flera grader mellan personer, så värdena ska bekräftas kliniskt.',
    `Riktvärdena gäller vuxna och bygger på små, ensidiga urval. ${SOURCES.join(' ')}`,
  ].flatMap((s) => wrap(d, s, W, 7));
  const footY = d.height - 26 - foot.length * 9;

  const colW = c.morph ? W - MORPH.w - 18 : W;
  if (c.morph) {
    d.image(c.morph.image, R - MORPH.w, y - 4, MORPH.w, MORPH.h);
    let cy = y + MORPH.h + 7;
    for (const l of wrap(d, c.morph.caption, MORPH.w, 8)) { d.text(l, R - MORPH.w, cy, 8, { color: SOFT }); cy += 10; }
  }

  // Välj den största textstorlek som får plats
  const blocks = (s) => {
    const o = [], lh = s * 1.36;
    const head = (t) => o.push({ t, bold: true, s: s + 1.5, dy: lh + 3, x: 0 });
    head('Huvudhållning');
    wrap(d, posture(c.a), colW, s).forEach((t) => o.push({ t, s, dy: lh, x: 0 }));
    o.push({ gap: s * 0.8 });
    const eye = scleraText(c.a.eye, c.a.vector);
    if (eye?.card) {
      head('Undervita och huvudlutning');
      wrap(d, `${eye.lead} ${eye.body}`, colW, s).forEach((t) => o.push({ t, s, dy: lh, x: 0 }));
      o.push({ gap: s * 0.8 });
    }
    if (c.questions.length) {
      head('Frågor att ta med');
      c.questions.forEach((q, i) => wrap(d, q, colW - 16, s).forEach((t, j) => o.push({ t, s, dy: lh + (j ? 0 : 2.5), x: 16, n: j ? null : `${i + 1}.` })));
      o.push({ gap: s * 0.8 });
    }
    if (c.notes.trim()) { head('Egna anteckningar'); wrap(d, c.notes.trim(), colW, s).forEach((t) => o.push({ t, s, dy: lh, x: 0 })); }
    return o;
  };
  const room = footY - 14 - y, tall = (o) => o.reduce((h, b) => h + (b.gap ?? b.dy), 0);
  let list = null, cut = false;
  for (const s of [10.5, 10, 9.5, 9, 8.5, 8, 7.5]) { list = blocks(s); if (tall(list) <= room) break; }
  let yy = y;
  for (const b of list) {
    if (b.gap) { yy += b.gap; continue; }
    if (yy + b.dy > footY - 8) { cut = true; break; }
    yy += b.dy;
    if (b.n) d.text(b.n, M, yy - 3, b.s, { bold: true, color: COLORS.bl });
    d.text(b.t, M + b.x, yy - 3, b.s, { bold: b.bold, color: INK });
  }

  d.line(M, footY - 6, R, footY - 6, RULE);
  foot.forEach((l, i) => d.text(l, M, footY + 5 + i * 9, 7, { color: SOFT }));
  return { cut };
}
