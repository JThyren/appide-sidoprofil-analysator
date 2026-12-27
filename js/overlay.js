// Ritar referenslinjer. Samma funktion används i appen, på startsidan och på kortet.
import { apply, faceLengthPx, REF } from './geometry.js';

export const COLORS = {
  level: '#2b0f14', bl: '#1d3fd8', tvl: '#00756a', eline: '#c2185b', nla: '#b84a00', vector: '#6a2bb8',
};

export const fmt = (v) => { const r = Math.round(v); return (r < 0 ? '−' : r > 0 ? '+' : '') + Math.abs(r); };
export const plain = (v) => String(Math.abs(Math.round(v)));

export function makePen(g, k = 1) {
  const path = (pts) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); };
  const pen = {
    line(pts, color, { w = 2, dash = [], halo = 2 } = {}) {
      g.save(); g.lineCap = 'butt'; g.lineJoin = 'round';
      path(pts); g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = (w + halo) * k; g.stroke();
      g.setLineDash(dash.map((d) => d * k)); path(pts); g.strokeStyle = color; g.lineWidth = w * k; g.stroke();
      g.restore();
    },
    text(s, x, y, color, { size = 13, align = 'left', bold = true } = {}) {
      g.save();
      g.font = `${bold ? 700 : 500} ${size * k}px "Schibsted Grotesk", system-ui, sans-serif`;
      g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round';
      g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 4 * k; g.strokeText(s, x, y);
      g.fillStyle = color; g.fillText(s, x, y);
      g.restore();
    },
    dot(p, color, r = 3.5) {
      g.beginPath(); g.arc(p.x, p.y, (r + 1.5) * k, 0, 7); g.fillStyle = '#fff'; g.fill();
      g.beginPath(); g.arc(p.x, p.y, r * k, 0, 7); g.fillStyle = color; g.fill();
    },
  };
  return pen;
}

// Riktvärdena som ytor i världskoordinater, för linjer som har sådana: [{ key, pts }].
export function refZones(p, a, group) {
  const { dir, mmPerPx } = a, U = faceLengthPx(p), h = 0.034 * U, out = [];
  if (group === 'tvl') for (const [id, key] of [['ls', 'tvlLs'], ['li', 'tvlLi'], ['pog', 'tvlPog']]) {
    const [x0, x1] = REF[key].map((v) => p.sn.x + (dir * v) / mmPerPx), y = p[id].y;
    out.push({ key, pts: [{ x: x0, y: y - h }, { x: x1, y: y - h }, { x: x1, y: y + h }, { x: x0, y: y + h }] });
  }
  if (group === 'eline') {
    const dx = p.pog.x - p.pn.x, dy = p.pog.y - p.pn.y, L = Math.hypot(dx, dy), e = { x: dx / L, y: dy / L }, n = { x: dir * e.y, y: -dir * e.x }; // n pekar framåt
    for (const [id, key] of [['ls', 'eLs'], ['li', 'eLi']]) {
      const t = (p[id].x - p.pn.x) * e.x + (p[id].y - p.pn.y) * e.y, at = (v, s) => ({ x: p.pn.x + e.x * (t + s) + (n.x * v) / mmPerPx, y: p.pn.y + e.y * (t + s) + (n.y * v) / mmPerPx });
      const [lo, hi] = REF[key]; out.push({ key, pts: [at(lo, -h), at(hi, -h), at(hi, h), at(lo, h)] });
    }
  }
  if (group === 'nla') {
    const a1 = Math.atan2(p.cm.y - p.sn.y, p.cm.x - p.sn.x), [lo, hi] = REF.nla.map((v) => (dir * v * Math.PI) / 180), r = 0.27 * U, pts = [{ ...p.sn }];
    for (let i = 0; i <= 8; i++) { const t = a1 + lo + ((hi - lo) * i) / 8; pts.push({ x: p.sn.x + r * Math.cos(t), y: p.sn.y + r * Math.sin(t) }); }
    out.push({ key: 'nla', pts });
  }
  return out;
}
function drawRefs(g, view, p, a, group, k = 1) {
  for (const { pts } of refZones(p, a, group)) {
    g.beginPath(); pts.forEach((q, i) => { const s = apply(view, q); if (i) g.lineTo(s.x, s.y); else g.moveTo(s.x, s.y); }); g.closePath();
    g.save(); g.lineJoin = 'round'; g.fillStyle = 'rgba(255,255,255,.55)'; g.fill(); g.globalAlpha = 0.3; g.fillStyle = COLORS[group]; g.fill(); g.globalAlpha = 1;
    g.strokeStyle = COLORS[group]; g.lineWidth = 1.2 * k; g.stroke(); g.restore();
  }
}

// Bilden i rutan om riktvärden: linjen, fälten och små punkter så att fälten syns.
const INFO_DOTS = { bl: ['ls', 'pog'], tvl: ['ls', 'li', 'pog'], eline: ['ls', 'li'], nla: [], vector: ['ch'] };
export function drawInfo(g, view, p, a, group, k) {
  drawRefs(g, view, p, a, group, k);
  drawLines(g, view, p, a, new Set([group]), { k, values: false, names: false, dots: false });
  const pen = makePen(g, k); for (const id of INFO_DOTS[group]) pen.dot(apply(view, p[id]), '#2b0f14', 2);
}

// view: värld→skärm. p: punkter i världskoordinater. a: resultat från analyse().
// show: mängd av 'bl','tvl','eline','nla','vector'. values: rita ut mm-tal.
export function drawLines(g, view, p, a, show, { k = 1, values = true, names = true, dots = true, use = a.v } = {}) {
  const pen = makePen(g, k); if (!dots) pen.dot = () => {};
  const dir = a.dir, U = faceLengthPx(p);
  const S = (q) => apply(view, q);
  const at = (x, y) => S({ x, y });
  const end = dir > 0 ? 'left' : 'right';
  const v = use;
  // Tal som annars hade hamnat på varandra flyttas isär i höjdled.
  const stack = () => { let last = -Infinity; return (y) => (last = Math.max(y, last + 15 * k)); };

  // Tvärmått från en lodlinje till en punkt, med talet på bakgrundssidan.
  const ticks = (x, list, color, labelX) => {
    const free = stack();
    for (const [q, val] of list) {
      pen.line([at(x, q.y), S(q)], color, { w: 1.5 });
      pen.dot(S(q), color);
      if (values) {
        const e = at(dir * Math.max(dir * x, dir * q.x, labelX != null ? dir * labelX : -Infinity), q.y);
        pen.text(`${fmt(val)} mm`, e.x + dir * 9 * k, free(e.y), color, { align: end });
      }
    }
  };

  if (show.has('bl')) {
    const y0 = p.n.y - 0.3 * U, y1 = p.pog.y + 0.24 * U;
    pen.line([at(p.n.x, y0), at(p.n.x, y1)], COLORS.bl);
    ticks(p.n.x, [[p.sn, v.blSn], [p.pog, v.blPog]], COLORS.bl, p.sn.x);
    pen.dot(S(p.n), COLORS.bl);
    if (names) { const t = at(p.n.x, y0); pen.text('Barcelona Line', t.x + dir * 8 * k, t.y + 8 * k, COLORS.bl, { align: end }); }
  }
  if (show.has('tvl')) {
    const y0 = p.sn.y - 0.1 * U, y1 = p.pog.y + 0.2 * U;
    pen.line([at(p.sn.x, y0), at(p.sn.x, y1)], COLORS.tvl);
    ticks(p.sn.x, [[p.ls, v.tvlLs], [p.li, v.tvlLi], [p.pog, v.tvlPog]], COLORS.tvl);
    pen.dot(S(p.sn), COLORS.tvl);
    if (names) { const t = at(p.sn.x, y1); pen.text('TVL', t.x + dir * 8 * k, t.y - 6 * k, COLORS.tvl, { align: end }); }
  }
  if (show.has('eline')) {
    const dx = p.pog.x - p.pn.x, dy = p.pog.y - p.pn.y, ext = (t) => at(p.pn.x + dx * t, p.pn.y + dy * t);
    pen.line([ext(-0.12), ext(1.22)], COLORS.eline);
    const L2 = dx * dx + dy * dy, free = stack();
    for (const [q, val] of [[p.ls, v.eLs], [p.li, v.eLi]]) {
      const t = ((q.x - p.pn.x) * dx + (q.y - p.pn.y) * dy) / L2, foot = { x: p.pn.x + dx * t, y: p.pn.y + dy * t };
      pen.line([S(q), S(foot)], COLORS.eline, { w: 1.5 });
      pen.dot(S(q), COLORS.eline);
      if (values) {
        const e = S(dir * foot.x > dir * q.x ? foot : q);
        pen.text(`${fmt(val)} mm`, e.x + dir * 9 * k, free(e.y), COLORS.eline, { align: end });
      }
    }
    pen.dot(S(p.pn), COLORS.eline); pen.dot(S(p.pog), COLORS.eline);
    if (names) { const t = ext(-0.12); pen.text('E-line', t.x + dir * 8 * k, t.y - 6 * k, COLORS.eline, { align: end }); }
  }
  if (show.has('nla')) {
    const ray = (q) => { const d = Math.hypot(q.x - p.sn.x, q.y - p.sn.y) || 1, L = 0.27 * U; return S({ x: p.sn.x + ((q.x - p.sn.x) / d) * L, y: p.sn.y + ((q.y - p.sn.y) / d) * L }); };
    const c = S(p.sn), A = ray(p.cm), B = ray(p.ls);
    pen.line([A, c, B], COLORS.nla);
    const a1 = Math.atan2(A.y - c.y, A.x - c.x), a2 = Math.atan2(B.y - c.y, B.x - c.x);
    let d = a2 - a1; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    const r = Math.hypot(A.x - c.x, A.y - c.y) * 0.45, arc = [];
    for (let i = 0; i <= 16; i++) arc.push({ x: c.x + r * Math.cos(a1 + (d * i) / 16), y: c.y + r * Math.sin(a1 + (d * i) / 16) });
    pen.line(arc, COLORS.nla, { w: 1.5 });
    pen.dot(c, COLORS.nla);
    if (values) { const m = a1 + d / 2; pen.text(`${plain(v.nla)}°`, c.x + Math.cos(m) * (r + 12 * k), c.y + Math.sin(m) * (r + 12 * k), COLORS.nla, { align: end }); }
  }
  if (show.has('vector')) {
    const y0 = p.co.y - 0.12 * U, y1 = p.ch.y + 0.14 * U;
    pen.line([at(p.co.x, y0), at(p.co.x, y1)], COLORS.vector);
    pen.line([at(p.co.x, p.ch.y), S(p.ch)], COLORS.vector, { w: 1.5 });
    pen.dot(S(p.co), COLORS.vector); pen.dot(S(p.ch), COLORS.vector);
    const t = at(dir * Math.min(dir * p.co.x, dir * p.ch.x), p.ch.y), e2 = dir > 0 ? 'right' : 'left';
    if (values) pen.text(`${fmt(v.vector)} mm`, t.x - dir * 9 * k, t.y, COLORS.vector, { align: e2 });
    if (names) { const u = at(p.co.x, y1); pen.text('Orbital vector', u.x - dir * 4 * k, u.y + 9 * k, COLORS.vector, { align: e2 }); }
  }
}
