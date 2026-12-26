// Fyra avgränsade reglage. Näsroten, näsbasen, ögat och kinden är låsta: förskjutningen är exakt noll där.
// Näsan flyttas bara mellan näsrot och näsbas, de andra bara under näsbasen, så de stör aldrig varandra.
//
// Pixlar flyttas bara vågrätt, så varje bildrad kan räknas för sig och
// höjdproportionerna ändras aldrig. Förskjutningen är definierad i originalbildens
// koordinater, d(x, y) = Σ reglage · wy(y) · wx(x), vilket gör att mätpunkterna kan
// flyttas exakt lika mycket som bilden under dem.

export const LIMITS = { nose: [-6, 6], upper: [-6, 6], jaw: [-10, 10], fold: [-4, 4] };

const S = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// p: punkter i vågrätt läge (px). por: öronpunkten. U: näsrot–haktipp i px.
export function makeField(p, por, dir, U) {
  const F = (q) => dir * q.x; // framåtkoordinat
  const { n, pn, sn, ls, li, sm, pog } = p;
  const front = Math.max(F(ls), F(li), F(pog)) + 0.13 * U;
  const ahead = (f) => 1 - S(front, front + 0.4 * U, f);
  const chinBack = Math.min(F(sm), F(pog)) - 0.17 * U;
  const jawEnd = pog.y + 0.13 * U;
  return {
    y0: n.y,
    y1: jawEnd + 0.42 * U,
    // Överläpp och underkäke delar på munspringan så att läpparna aldrig går isär.
    wy: {
      // Mest vid tippen, jämnt avtagande längs näsryggen och ned mot näsbasen.
      nose: (y) => (y <= n.y || y >= sn.y ? 0 : y <= pn.y ? (y - n.y) / (pn.y - n.y) : 1 - S(pn.y, sn.y, y)),
      upper: (y) => (y <= sn.y ? 0 : S(sn.y, ls.y, y) * (1 - S(ls.y, li.y, y))),
      jaw: (y) => S(ls.y, li.y, y) * (1 - S(jawEnd, jawEnd + 0.42 * U, y)),
      fold: (y) => S(li.y, sm.y, y) * (1 - S(sm.y, pog.y, y)),
    },
    wx: {
      nose: (f) => S(F(sn) - 0.09 * U, F(sn) + 0.07 * U, f) * (1 - S(F(pn) + 0.12 * U, F(pn) + 0.5 * U, f)),
      upper: (f) => S(F(ls) - 0.42 * U, F(ls) - 0.12 * U, f) * ahead(f),
      jaw: (f) => S(F(por) + 0.02 * U, chinBack, f) * ahead(f),
      fold: (f) => S(F(sm) - 0.28 * U, F(sm) - 0.06 * U, f) * ahead(f),
    },
    dir,
  };
}

// amt i px framåt: { nose, upper, jaw, fold }. fold > 0 = djupare veck, alltså bakåt.
export function displace(field, amt, q) {
  const f = field.dir * q.x;
  const d = (amt.nose || 0) * field.wy.nose(q.y) * field.wx.nose(f)
    + amt.upper * field.wy.upper(q.y) * field.wx.upper(f)
    + amt.jaw * field.wy.jaw(q.y) * field.wx.jaw(f)
    - amt.fold * field.wy.fold(q.y) * field.wx.fold(f);
  return { x: q.x + field.dir * d, y: q.y };
}

export function morphPoints(field, amt, pts) {
  const out = {};
  for (const k in pts) out[k] = displace(field, amt, pts[k]);
  return out;
}

// Förbered en bild för snabb omritning medan reglagen dras.
export function makeMorpher(canvas, field) {
  const W = canvas.width, H = canvas.height, dir = field.dir;
  const src = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H);
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const octx = out.getContext('2d');
  const y0 = Math.max(0, Math.floor(field.y0)), y1 = Math.min(H - 1, Math.ceil(field.y1));
  const h = Math.max(1, y1 - y0 + 1);
  const buf = octx.createImageData(W, h), d8 = buf.data, s8 = src.data;
  const col = { nose: new Float32Array(W), upper: new Float32Array(W), jaw: new Float32Array(W), fold: new Float32Array(W) };
  for (const k in col) for (let x = 0; x < W; x++) col[k][x] = field.wx[k](dir * x);
  const dx = new Float32Array(W);

  return {
    canvas: out,
    render(amt) {
      octx.clearRect(0, 0, W, H);
      octx.drawImage(canvas, 0, 0);
      if (!amt.nose && !amt.upper && !amt.jaw && !amt.fold) return out;
      for (let r = 0; r < h; r++) {
        const y = y0 + r, row = y * W;
        const s = (amt.nose || 0) * field.wy.nose(y) * dir, u = amt.upper * field.wy.upper(y) * dir, j = amt.jaw * field.wy.jaw(y) * dir, v = -amt.fold * field.wy.fold(y) * dir;
        for (let x = 0; x < W; x++) dx[x] = s * col.nose[x] + u * col.upper[x] + j * col.jaw[x] + v * col.fold[x];
        for (let x = 0; x < W; x++) {
          // Lös xs + dx(xs) = x med fixpunktsiteration; |dx'| < 1 överallt.
          let xs = x;
          for (let k = 0; k < 5; k++) {
            const c = Math.max(0, Math.min(W - 1.001, xs)), i = c | 0, t = c - i;
            xs = x - (dx[i] * (1 - t) + dx[i + 1] * t);
          }
          const c = Math.max(0, Math.min(W - 1.001, xs)), i = c | 0, t = c - i;
          const a = (row + i) * 4, b = a + 4, o = (r * W + x) * 4;
          d8[o] = s8[a] + (s8[b] - s8[a]) * t;
          d8[o + 1] = s8[a + 1] + (s8[b + 1] - s8[a + 1]) * t;
          d8[o + 2] = s8[a + 2] + (s8[b + 2] - s8[a + 2]) * t;
          d8[o + 3] = s8[a + 3] + (s8[b + 3] - s8[a + 3]) * t;
        }
      }
      octx.putImageData(buf, 0, y0);
      return out;
    },
  };
}
