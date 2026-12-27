// Minimal PDF-skrivare: A4-sidor med text (inbyggd Helvetica), linjer, ytor och JPEG-bilder.
// Skriven för hand så att appen slipper externa bibliotek.
import { REGULAR, BOLD } from './helvetica.js';

const A4 = [595, 842];
const SPECIAL = { '−': '–', '≈': 'ca', '→': '-', '\u00a0': ' ', '\t': ' ' };
const CP = { 0x20ac: 128, 0x2026: 133, 0x2018: 145, 0x2019: 146, 0x201c: 147, 0x201d: 148, 0x2022: 149, 0x2013: 150, 0x2014: 151 };

function encode(s) {
  const out = [];
  for (let ch of s) {
    ch = SPECIAL[ch] ?? ch;
    for (const c of ch) {
      const u = c.codePointAt(0);
      if ((u >= 32 && u < 127) || (u >= 160 && u < 256)) out.push(u);
      else if (CP[u]) out.push(CP[u]);
      else if (u > 32) out.push(63); // tecken som Helvetica saknar
    }
  }
  return out;
}

const rgb = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
const n = (v) => +v.toFixed(2);

export function pdfDoc() {
  const pages = [[]], images = [];
  let ops = pages[0];
  const Y = (y) => n(A4[1] - y);
  return {
    width: A4[0], height: A4[1],
    measure(s, size, bold) {
      const w = bold ? BOLD : REGULAR;
      return encode(s).reduce((t, c) => t + w[c - 32], 0) * size / 1000;
    },
    text(s, x, y, size, { bold = false, color = '#000000' } = {}) {
      const str = encode(s).map((c) => (c === 40 || c === 41 || c === 92 ? '\\' + String.fromCharCode(c) : String.fromCharCode(c))).join('');
      ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${rgb(color)} rg ${n(x)} ${Y(y)} Td (${str}) Tj ET`);
    },
    rect(x, y, w, h, color) { ops.push(`${rgb(color)} rg ${n(x)} ${Y(y + h)} ${n(w)} ${n(h)} re f`); },
    line(x1, y1, x2, y2, color, w = 0.75) { ops.push(`${rgb(color)} RG ${w} w ${n(x1)} ${Y(y1)} m ${n(x2)} ${Y(y2)} l S`); },
    image(canvas, x, y, w, h) {
      const bin = atob(canvas.toDataURL('image/jpeg', 0.9).split(',')[1]);
      images.push({ bin, w: canvas.width, h: canvas.height });
      ops.push(`q ${n(w)} 0 0 ${n(h)} ${n(x)} ${Y(y + h)} cm /I${images.length} Do Q`);
    },
    page() { ops = []; pages.push(ops); },
    blob(title) {
      const objs = [];
      const first = 6; // objekt 1–5 är struktur och typsnitt, därefter bilder och till sist sidorna
      const page = (i) => first + images.length + i * 2;
      const xobj = images.map((_, i) => `/I${i + 1} ${first + i} 0 R`).join(' ');
      objs.push('<< /Type /Catalog /Pages 2 0 R /Lang (sv-SE) >>');
      objs.push(`<< /Type /Pages /Kids [${pages.map((_, i) => `${page(i)} 0 R`).join(' ')}] /Count ${pages.length} >>`);
      const font = (b) => `<< /Type /Font /Subtype /Type1 /BaseFont /${b} /Encoding /WinAnsiEncoding >>`;
      const t = String.fromCharCode(...encode(title)).replace(/[()\\]/g, '');
      objs.push(`<< /Title (${t}) >>`);
      objs.push(font('Helvetica'), font('Helvetica-Bold'));
      for (const im of images) {
        objs.push(`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bin.length} >>\nstream\n${im.bin}\nendstream`);
      }
      pages.forEach((list, i) => {
        const body = list.join('\n');
        objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4.join(' ')}] /Contents ${page(i) + 1} 0 R /Resources << /Font << /F1 4 0 R /F2 5 0 R >> /XObject << ${xobj} >> >> >>`);
        objs.push(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
      });
      let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
      const off = [];
      objs.forEach((o, i) => { off.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
      const xref = out.length;
      out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${off.map((v) => String(v).padStart(10, '0') + ' 00000 n \n').join('')}`;
      out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
      const bytes = new Uint8Array(out.length);
      for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i);
      return new Blob([bytes], { type: 'application/pdf' });
    },
  };
}

// Samma gränssnitt, men ritar på en canvas. Används för PNG-exporten och förhandsvisningen.
export function canvasDoc(scale = 2.5, size = A4) {
  const pages = [];
  let g;
  const page = () => {
    const c = document.createElement('canvas');
    c.width = size[0] * scale; c.height = size[1] * scale;
    g = c.getContext('2d'); g.scale(scale, scale);
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, ...size);
    pages.push(c);
  };
  page();
  const font = (size, bold) => { g.font = `${bold ? 700 : 400} ${size}px "Schibsted Grotesk", Helvetica, Arial, sans-serif`; };
  return {
    // Alla sidor under varandra i en bild.
    get canvas() {
      if (pages.length === 1) return pages[0];
      const c = document.createElement('canvas'), gap = Math.round(8 * scale), h = pages[0].height;
      c.width = pages[0].width; c.height = pages.length * (h + gap) - gap;
      const o = c.getContext('2d'); o.fillStyle = '#d9cfcd'; o.fillRect(0, 0, c.width, c.height);
      pages.forEach((p, i) => o.drawImage(p, 0, i * (h + gap)));
      return c;
    },
    page, width: size[0], height: size[1],
    measure(s, size, bold) { font(size, bold); return g.measureText(s).width; },
    text(s, x, y, size, { bold = false, color = '#000000' } = {}) { font(size, bold); g.fillStyle = color; g.fillText(s, x, y); },
    rect(x, y, w, h, color) { g.fillStyle = color; g.fillRect(x, y, w, h); },
    line(x1, y1, x2, y2, color, w = 0.75) { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); },
    image(img, x, y, w, h) { g.drawImage(img, x, y, w, h); },
  };
}
