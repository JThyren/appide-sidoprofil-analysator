// Nyp, dra och dubbeltryck som i Foton på iPhone. Håller reda på skala och läge, hur långt
// bilden får flyttas och hur den rör sig efter att fingrarna har släppt. Ren räkning, ingen DOM
// utom tidtagningen. Skärm = värld · s + (x, y).
const GROW = 2.5, MOST = 8; // dubbeltryck och största zoom, räknat från utgångsläget
const clamp = (v, [lo, hi]) => Math.max(lo, Math.min(hi, v));
const mid = (p, q) => (q ? { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 } : p);
const gap = (p, q) => (q ? Math.hypot(p.x - q.x, p.y - q.y) || 1 : 0);

// Utanför gränsen följer bilden fingret allt trögare.
export function soft(v, range, dim) {
  const c = clamp(v, range), d = Math.abs(v - c);
  return c + Math.sign(v - c) * (1 - 1 / ((d * 0.55) / Math.max(dim, 1) + 1)) * dim;
}
const union = (a, b) => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }; };

export class Zoom {
  // paint: ritar om. calm: () => true när rörelser ska hoppas över.
  constructor(paint, calm = () => false) { Object.assign(this, { paint, calm, s: 1, x: 0, y: 0, raf: 0, to: null, hold: null, home: null }); }

  // port: ytans storlek. rect: det som syns från början. box: allt man kan panorera över.
  // mode: '' = utgångsläget är minst, 'whole' = det går att zooma ut tills hela box syns,
  // 'free' = bilden stannar där man släpper den, även mindre än ytan och vid sidan av mitten.
  fit(port, rect, box = rect, mode = '') {
    this.stop(); this.hold = null; this.port = port; this.rect = rect; this.box = union(rect, box); this.free = mode === 'free';
    const s = Math.min(port.w / rect.w, port.h / rect.h);
    this.base = s; this.max = s * MOST; this.min = mode ? Math.min(s, port.w / this.box.w, port.h / this.box.h) * (this.free ? 0.6 : 1) : s;
    this.home = { s, x: port.w / 2 - (rect.x + rect.w / 2) * s, y: port.h / 2 - (rect.y + rect.h / 2) * s };
    this.put(this.home);
  }
  reach(box) { if (this.rect) this.box = union(this.rect, box); }
  // Ytan byter storlek, t.ex. till helskärm: samma ställe mitt i och lika mycket inzoomat.
  resize(port) {
    const { away, base, port: old, rect, box } = this, { s, x, y } = this.goal, c = { x: (old.w / 2 - x) / s, y: (old.h / 2 - y) / s };
    this.fit(port, rect, box, this.free ? 'free' : this.min < base ? 'whole' : ''); if (away) this.look(c, (s / base) * this.base);
  }
  // Punkten c (i världen) mitt i ytan, i skalan s.
  look(c, s = this.s) { this.put(this.inside({ s: clamp(s, [this.min, this.max]), x: this.port.w / 2 - c.x * s, y: this.port.h / 2 - c.y * s })); }
  put({ s, x, y }) { this.s = s; this.x = x; this.y = y; this.paint(); }
  // Där bilden ligger, eller är på väg att hamna om den glider.
  get goal() { return this.to || this; }
  get away() { const h = this.home, g = this.goal; return !!h && (Math.abs(g.s / h.s - 1) > 1e-3 || Math.abs(g.x - h.x) > 2 || Math.abs(g.y - h.y) > 2); }

  // Tillåtna lägen i skalan s. Bilden ska fylla ytan om den är större, annars ligga mitt i.
  // I fritt läge räcker det att någon del av bilden finns mitt i ytan.
  limits(s = this.s) {
    if (this.free) { const { port: q, box: b } = this; return { x: [q.w / 2 - (b.x + b.w) * s, q.w / 2 - b.x * s], y: [q.h / 2 - (b.y + b.h) * s, q.h / 2 - b.y * s] }; }
    const axis = (W, a, size, r, rs) => {
      const c = W / 2 - (s < this.base * 0.999 ? a + size / 2 : r + rs / 2) * s;
      return size * s <= W + 0.5 ? [c, c] : s < this.base * 0.999 ? [W - (a + size) * s, -a * s] : [Math.min(W - (a + size) * s, c), Math.max(-a * s, c)];
    }, { port, box, rect } = this;
    return { x: axis(port.w, box.x, box.w, rect.x, rect.w), y: axis(port.h, box.y, box.h, rect.y, rect.h) };
  }
  inside(o) { const s = clamp(o.s, [this.min, this.max]), l = this.limits(s); return { s, x: clamp(o.x, l.x), y: clamp(o.y, l.y) }; }
  around(p, s) { const f = s / this.s; return { s, x: p.x - (p.x - this.x) * f, y: p.y - (p.y - this.y) * f }; }

  // Ett eller två fingrar tar tag i bilden. t: tid i ms.
  grab(p, q, t = 0) { this.stop(); this.hold = { c: mid(p, q), d: gap(p, q), s: this.s, x: this.x, y: this.y }; this.trail = [{ t, ...this.hold.c }]; }
  follow(p, q, t = 0) {
    const h = this.hold; if (!h) return;
    const c = mid(p, q), raw = q && h.d ? (h.s * gap(p, q)) / h.d : h.s;
    const s = raw < this.min ? this.min * (raw / this.min) ** 0.45 : raw > this.max ? this.max * (raw / this.max) ** 0.3 : raw, f = s / h.s, l = this.limits(s);
    this.trail.push({ t, ...c }); while (this.trail.length > 2 && t - this.trail[0].t > 90) this.trail.shift();
    this.put({ s, x: soft(c.x - (h.c.x - h.x) * f, l.x, this.port.w), y: soft(c.y - (h.c.y - h.y) * f, l.y, this.port.h) });
  }
  // Fingret släpper: bilden glider vidare, bromsar och studsar tillbaka innanför kanten.
  release(t = 0) {
    const h = this.hold; this.hold = null; if (!h) return;
    if (this.s < this.min && this.min === this.base) { this.glide(this.home); return; }
    if (this.s < this.min || this.s > this.max) { this.glide(this.inside(this.around(mid(this.trail.at(-1)), clamp(this.s, [this.min, this.max])))); return; }
    const a = this.trail[0], b = this.trail.at(-1), dt = b.t - a.t, live = dt > 8 && t - b.t < 60;
    this.coast(live ? (b.x - a.x) / dt : 0, live ? (b.y - a.y) / dt : 0);
  }
  coast(vx, vy) {
    if (this.calm()) { this.put(this.inside(this)); return; }
    let last = 0;
    const axis = (pos, v, range, dt) => {
      const c = clamp(pos, range); if (pos !== c) { pos = c + (pos - c) * Math.exp(-dt / 80); v *= Math.exp(-dt / 40); }
      return [pos + v * dt, v * 0.9975 ** dt];
    };
    const tick = (now) => {
      const dt = last ? Math.min(34, now - last) : 16, l = this.limits(); last = now; let x, y;
      [x, vx] = axis(this.x, vx, l.x, dt); [y, vy] = axis(this.y, vy, l.y, dt);
      if (Math.hypot(vx, vy) < 0.02 && Math.abs(x - clamp(x, l.x)) < 0.4 && Math.abs(y - clamp(y, l.y)) < 0.4) { this.raf = 0; this.put(this.inside({ s: this.s, x, y })); return; }
      this.raf = requestAnimationFrame(tick); this.put({ s: this.s, x, y });
    };
    this.raf = requestAnimationFrame(tick);
  }
  glide(to, ms = 280) {
    this.stop(); if (this.calm()) { this.put(to); return; }
    this.to = to; const from = { s: this.s, x: this.x, y: this.y }, k = to.s / from.s, still = Math.abs(k - 1) < 1e-4; let t0 = 0;
    const tick = (now) => {
      t0 ||= now; const u = Math.min(1, (now - t0) / ms), e = 1 - (1 - u) ** 3;
      if (u >= 1) { this.raf = 0; this.to = null; this.put(to); return; }
      // Läget följer skalan, så att punkten under fingret står still på vägen.
      const s = from.s * k ** e, w = still ? e : (s - from.s) / (to.s - from.s);
      this.raf = requestAnimationFrame(tick); this.put({ s, x: from.x + (to.x - from.x) * w, y: from.y + (to.y - from.y) * w });
    };
    this.raf = requestAnimationFrame(tick);
  }
  stop() { if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; this.to = null; }

  // Dubbeltryck: in mot punkten, eller tillbaka om man redan har zoomat.
  double(p) { this.glide(this.s > this.base * 1.05 || this.s < this.base * 0.95 ? this.home : this.inside(this.around(p, this.base * GROW))); }
  // Mushjul och tangenter.
  by(p, f) { this.stop(); this.put(this.inside(this.around(p, clamp(this.s * f, [this.min, this.max])))); }
  shift(dx, dy) { this.stop(); this.put(this.inside({ s: this.s, x: this.x + dx, y: this.y + dy })); }
}
