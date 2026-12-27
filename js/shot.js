// Stor bild efter ändringarna: den nya profilen överst, originalet och en sammanfattning under.
import { canvasDoc } from './pdf.js';
import { wrap } from './card.js';

const $ = (id) => document.getElementById(id);
const INK = '#2b0f14', SOFT = '#6d555a', RULE = '#e3d3d0', W = 540, M = 20, R = W - M;
// Bildens mått i layouten. 540 enheter motsvarar ungefär en telefons bredd, så texten går att läsa utan zoom.
export const BIG = { w: W, h: 540 }, SMALL = { w: 200, h: 200 }, SCALE = 3.3;

// c: { title, date, image, original, changes: [[namn, text]], measures: [{ name, from, to, diff, ref } | { name, text }], foot: [text] }
// Returnerar höjden, så att samma funktion kan mäta först och rita sedan.
export function layoutShot(d, c) {
  const right = (t, x, y, size, o) => d.text(t, x - d.measure(t, size, o?.bold), y, size, o);
  const para = (t, x, y, w, size, color) => { for (const l of wrap(d, t, w, size)) { d.text(l, x, y, size, { color }); y += size * 1.35; } return y; };
  d.image(c.image, 0, 0, BIG.w, BIG.h);
  let y = BIG.h + 36;
  d.text(c.title, M, y, 21, { bold: true, color: INK }); right(c.date, R, y, 12, { color: SOFT });
  y = para('Egen visualisering. Den visar inte hur en behandling skulle bli.', M, y + 20, R - M, 12.5, SOFT) + 14;

  const x = M + SMALL.w + 22, top = y; let ry = top + 4;
  d.text('Original', M, top + 4, 14, { bold: true, color: INK }); d.image(c.original, M, top + 14, SMALL.w, SMALL.h);
  d.text('Det här ändrade jag', x, ry, 14, { bold: true, color: INK }); ry += 10;
  for (const [name, text] of c.changes) {
    d.line(x, ry, R, ry, RULE); ry += 18;
    const w = d.measure(text, 14, true), lines = wrap(d, name, R - x - w - 10, 14);
    right(text, R, ry, 14, { bold: true, color: INK }); lines.forEach((l, i) => d.text(l, x, ry + i * 17, 14, { color: INK })); ry += 8 + (lines.length - 1) * 17;
  }
  y = Math.max(top + 14 + SMALL.h, ry) + 34;

  if (c.measures.length) {
    const cols = [296, 356, 424, R];
    d.text('Så ändrades måtten', M, y, 14, { bold: true, color: INK });
    y += 20; ['Före', 'Efter', 'Skillnad', 'Riktvärde'].forEach((t, i) => right(t, cols[i], y, 12, { color: SOFT })); y += 8;
    for (const r of c.measures) {
      d.line(M, y, R, y, RULE); y += 18;
      d.text(r.name, M, y, 13.5, { color: INK });
      if (r.text) right(r.text, R, y, 13.5, { bold: true, color: INK });
      else [r.from, r.to, r.diff, r.ref || '–'].forEach((t, i) => right(t, cols[i], y, i === 3 ? 12.5 : 13.5, { bold: i === 2, color: i === 3 ? SOFT : INK }));
      y += 8;
    }
    d.line(M, y, R, y, RULE);
  }
  y += 22;
  for (const t of c.foot) y = para(t, M, y, R - M, 12.5, SOFT) + 4;
  return y + 8;
}

export function drawShot(c) {
  const height = Math.ceil(layoutShot(canvasDoc(1, [W, 1]), c)), d = canvasDoc(SCALE, [W, height]);
  layoutShot(d, c); return d.canvas;
}

// Sparar via delningsmenyn på telefoner, annars som en vanlig nedladdning. say visar ett meddelande.
export async function saveBlob(blob, name, say) {
  try {
    // Artefaktkopian saknar vanliga nedladdningar.
    if ('hosted' in document.documentElement.dataset) {
      const dl = await window.claude?.use('downloads');
      if (!dl) throw new Error('nosave');
      await dl.save({ filename: name, data: blob });
      return say('Filen är sparad.');
    }
    const file = new File([blob], name, { type: blob.type });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  } catch (e) {
    if (e?.name === 'AbortError' || e?.code === 'declined') return;
    say('Det gick inte att spara filen här. Öppna sidan i en vanlig webbläsare, eller ta en skärmbild.');
  }
}

// Visar den färdiga bilden. Den görs klar innan man trycker på Spara, annars hinner telefonen
// glömma trycket och vägrar öppna delningsmenyn.
let url = '';
export async function openShot(c, name) {
  const blob = await new Promise((r) => drawShot(c).toBlob(r, 'image/jpeg', 0.93)), say = (t = '') => { $('shot-msg').textContent = t; $('shot-msg').hidden = !t; };
  URL.revokeObjectURL(url); url = URL.createObjectURL(blob);
  $('shot-img').src = url; $('shot-img').alt = `${c.title}. ${c.changes.map((r) => r.join(' ')).join(', ')}.`;
  say(); $('shot-save').onclick = () => saveBlob(blob, name, say);
  $('shot').showModal(); $('shot').scrollTop = 0;
}
