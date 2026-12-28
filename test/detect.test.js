import test from 'node:test';
import assert from 'node:assert/strict';
import { detect, templatePoints } from '../js/detect.js';
import { focal35 } from '../js/exif.js';

// Kantig men anatomiskt rimlig profil i mm, öronpunkten i origo, y nedåt.
const FRONT = [[60, -110], [90, -80], [100, -50], [100, -40], [94, -26], [100, -14], [112, 8], [119, 20], [117, 26], [108, 29], [101, 31], [101, 37], [105, 44], [103, 48], [98, 51], [102, 57], [98, 62], [92, 67], [93, 74], [95, 82], [92, 90], [80, 97], [55, 103], [45, 115], [42, 160]];
const TRUE = { n: [94, -26], pn: [119, 20], sn: [101, 31], ls: [105, 44], li: [102, 57], sm: [92, 67], pog: [95, 82] };

function image(dir, noise, k = 3.6, FACE = FRONT) {
  const width = 900, height = 1100, data = new Uint8ClampedArray(width * height * 4), por = { x: dir > 0 ? 330 : 570, y: 430 };
  let seed = 5; const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5) * noise;
  const edge = (y) => { for (let i = 1; i < FACE.length; i++) if (y <= FACE[i][1]) { const [a, b] = [FACE[i - 1], FACE[i]]; return a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1] || 1); } return 42; };
  for (let y = 0; y < height; y++) {
    const my = (y - por.y) / k, e = my < -110 ? -999 : edge(my);
    for (let x = 0; x < width; x++) {
      const inside = (dir * (x - por.x)) / k < e, c = inside ? [205, 150, 125] : [190, 196, 200], i = (y * width + x) * 4, n = rnd();
      data[i] = c[0] + n; data[i + 1] = c[1] + n; data[i + 2] = c[2] + n; data[i + 3] = 255;
    }
  }
  return { img: { data, width, height }, por, or: { x: por.x + dir * 76 * k, y: por.y }, k };
}

for (const dir of [1, -1]) for (const noise of [0, 40]) test(`hittar konturpunkterna, riktning ${dir}, brus ${noise}`, () => {
  const { img, por, or, k } = image(dir, noise), r = detect(img, por, or);
  assert.equal(r.quality, 'good');
  for (const id in TRUE) {
    const mm = Math.hypot((dir * (r.pts[id].x - por.x)) / k - TRUE[id][0], (r.pts[id].y - por.y) / k - TRUE[id][1]);
    assert.ok(mm < 3.5, `${id}: ${mm.toFixed(1)} mm`);
  }
  assert.ok(!r.found.includes('co') && !r.found.includes('ch') && !r.found.includes('go'));
  // Hakans rundning och halsvinkeln är mjuka hörn, så kravet är lösare.
  for (const [id, x, y] of [['me', 84, 95], ['c', 46, 113], ['sub', 66, 102], ['nk', 44, 132]]) {
    assert.ok(r.found.includes(id), id);
    const mm = Math.hypot((dir * (r.pts[id].x - por.x)) / k - x, (r.pts[id].y - por.y) / k - y); assert.ok(mm < 6, `${id}: ${mm.toFixed(1)} mm`);
  }
});

for (const dir of [1, -1]) test(`näsryggen, tippens båda sidor och näsvingen, riktning ${dir}`, () => {
  // Puckel vid (107, −5) och en liten svacka vid (112, 10).
  const FACE = FRONT.flatMap((q) => (q[1] === -14 ? [[101, -16], [107, -5]] : q[1] === 8 ? [[112, 10]] : [q])), { img, por, or, k } = image(dir, 20, 3.6, FACE), r = detect(img, por, or);
  for (const [id, x, y, tol] of [['rh', 107, -5, 3], ['st', 112, 10, 3], ['it', 117, 26, 3]]) {
    const mm = Math.hypot((dir * (r.pts[id].x - por.x)) / k - x, (r.pts[id].y - por.y) / k - y);
    assert.ok(r.found.includes(id), id); assert.ok(mm < tol, `${id}: ${mm.toFixed(1)} mm`);
  }
  assert.ok(!r.found.includes('al')); assert.ok(dir * (r.pts.sn.x - r.pts.al.x) > 0 && r.pts.al.y < r.pts.sn.y);
  const y = ['n', 'rh', 'st', 'pn', 'it', 'cm', 'sn'].map((id) => r.pts[id].y); for (let i = 1; i < y.length; i++) assert.ok(y[i] > y[i - 1], String(i));
});

test('ett foto som slutar strax framför näsan går också att läsa', () => {
  const { img, por, or, k } = image(1, 20), cut = por.x + 1.9 * 76 * k;
  for (let y = 0; y < img.height; y++) for (let x = Math.round(cut); x < img.width; x++) img.data[(y * img.width + x) * 4 + 3] = 0;
  assert.equal(detect(img, por, or).quality, 'good');
});

test('enfärgad bild ger mallen och säger att inget hittades', () => {
  const { img, por, or } = image(1, 0); img.data.fill(180);
  const r = detect(img, por, or);
  assert.equal(r.quality === 'good', false); assert.equal(Object.keys(r.pts).length, Object.keys(templatePoints(por, or, 1)).length);
});

test('EXIF: brännvidd läses, skräp ger null', () => {
  const b = new DataView(new ArrayBuffer(80)); let o = 0;
  const u16 = (v, le) => { b.setUint16(o, v, le); o += 2; }, u32 = (v, le) => { b.setUint32(o, v, le); o += 4; };
  u16(0xffd8); u16(0xffe1); u16(70); u32(0x45786966); u16(0); // tiff börjar på 12
  u16(0x4949); u16(42, true); u32(8, true);
  u16(1, true); u16(0x8769, true); u16(4, true); u32(1, true); u32(26, true); u32(0, true);
  u16(1, true); u16(0xa405, true); u16(3, true); u32(1, true); u16(77, true); u16(0); u32(0, true);
  assert.equal(focal35(b.buffer), 77); assert.equal(focal35(new ArrayBuffer(3)), null); assert.equal(focal35(new Uint8Array(200).buffer), null);
});
