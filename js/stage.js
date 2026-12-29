// Bildytan: visar en bild, låter användaren dra punkter med förstoringsglas och zooma.
import { apply, invert } from './geometry.js';
import { makePen, COLORS } from './overlay.js';
import { Zoom } from './zoom.js';

export const mul = (a, b) => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
];

export class Stage {
  constructor(canvas, cb) {
    this.c = canvas; this.g = canvas.getContext('2d'); this.cb = cb;
    this.zoom = new Zoom(() => this.draw(), () => matchMedia('(prefers-reduced-motion: reduce)').matches); this.rect = null;
    this.scene = null; this.touch = new Map(); this.drag = null; this.showLoupe = false;
    this.ro = new ResizeObserver(() => { const { w, h } = this; this.size(); if (this.rect && this.w && (w !== this.w || h !== this.h)) { if (this.zoom.port) this.zoom.resize({ w: this.w, h: this.h }); else this.fit(this.rect); } else this.draw(); });
    this.ro.observe(canvas.parentElement);
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, (e) => this.up(e));
    canvas.addEventListener('wheel', (e) => { if (!this.scene) return; e.preventDefault(); this.zoom.by(this.pos(e), Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))); }, { passive: false });
    canvas.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!d || !this.scene?.selected) return;
      e.preventDefault(); this.cb.nudge(d[0] * (e.shiftKey ? 8 : 1), d[1] * (e.shiftKey ? 8 : 1));
    });
    this.size();
  }

  size() {
    const b = this.c.parentElement.getBoundingClientRect(), r = Math.min(3, devicePixelRatio || 1);
    this.w = b.width; this.h = b.height; this.dpr = r;
    this.c.width = Math.max(1, Math.round(b.width * r)); this.c.height = Math.max(1, Math.round(b.height * r));
  }

  // rect i världskoordinater: {x, y, w, h}. mode: se Zoom.fit. glide: glid dit i stället för att hoppa.
  fit(rect, mode = 'free', glide = false) {
    const z = this.zoom, { s, x, y } = z; this.rect = rect; if (!this.w) return;
    z.fit({ w: this.w, h: this.h }, rect, this.area(), mode); if (glide) { z.put({ s, x, y }); z.glide(z.home); }
  }
  // Flyttar bilden bara om punkten ligger utanför den.
  reveal(q) { const z = this.zoom, p = apply(this.view, q); if (p.x < 24 || p.y < 24 || p.x > this.w - 24 || p.y > this.h - 24) z.glide(z.inside({ s: z.s, x: this.w / 2 - q.x * z.s, y: this.h / 2 - q.y * z.s })); }
  // Visar ett utsnitt utan att ändra utgångsläget.
  show(rect) { const z = this.zoom, s = Math.min(this.w / rect.w, this.h / rect.h); z.glide(z.inside({ s, x: this.w / 2 - (rect.x + rect.w / 2) * s, y: this.h / 2 - (rect.y + rect.h / 2) * s })); }
  // Hela bilden i världskoordinater, så långt går det att panorera.
  area() {
    const s = this.scene && (this.scene.under || this.scene); if (!s?.image) return this.rect;
    const w = s.image.naturalWidth || s.image.width, h = s.image.naturalHeight || s.image.height, c = [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => apply(s.m, { x, y }));
    const x = Math.min(...c.map((q) => q.x)), y = Math.min(...c.map((q) => q.y));
    return { x, y, w: Math.max(...c.map((q) => q.x)) - x, h: Math.max(...c.map((q) => q.y)) - y };
  }
  get view() { const z = this.zoom; return [z.s, 0, 0, z.s, z.x, z.y]; }

  // scene: { image, m (bild→värld), points:[{id, p, label, soft}], selected, movable, overlay(g, view) }
  // grab: punkterna flyttas bara när man träffar dem, annars flyttas bilden. grab(skala) ger punkternas storlek.
  set(scene) { this.scene = scene; if (this.rect) this.zoom.reach(this.area()); this.draw(); }

  pos(e) { const b = this.c.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; }
  world(p) { return apply(invert(this.view), p); }

  down(e) {
    if (!this.scene) return;
    // Första fingret: glöm fingrar som telefonen aldrig sa hade släppt, annars slutar nypet fungera.
    if (e.isPrimary) { this.touch.clear(); this.drag = null; this.pinch = false; }
    try { this.c.setPointerCapture(e.pointerId); } catch { /* fingret har redan släppt */ }
    const p = this.pos(e), t = e.timeStamp; this.touch.set(e.pointerId, p); this.zoom.stop();
    if (this.touch.size === 2) {
      // Ett nyp ska aldrig flytta en punkt, även om det ena fingret hann före.
      if (this.drag?.moved && this.drag.id) this.cb.abort?.(this.drag.id);
      this.drag = null; this.showLoupe = false; this.pinch = true; this.zoom.grab(...this.touch.values(), t); return;
    }
    if (this.touch.size > 2) return;
    let hit = null;
    const now = this.scene.points?.find((q) => q.id === this.scene.selected), near = now && apply(this.view, now.p);
    // sticky: tätt sittande punkter. Den valda har företräde, och en osatt punkt kan sättas intill en annan.
    if (this.scene.sticky && (!now || Math.hypot(near.x - p.x, near.y - p.y) < 30)) hit = now || null;
    else if (this.scene.movable) {
      let bd = this.scene.grab ? 6 * this.scene.grab(this.view[0]) : 30; // den valda har ett litet försprång
      for (const q of this.scene.points) { const s = apply(this.view, q.p), d = Math.hypot(s.x - p.x, s.y - p.y) - (q === now ? 8 : 0); if (d < bd) { bd = d; hit = q; } }
      if (hit && hit.id !== this.scene.selected) this.cb.select(hit.id);
    }
    const sel = this.scene.points?.find((q) => q.id === (hit?.id ?? this.scene.selected));
    // Är den valda punkten inte utplacerad än hamnar den där man trycker.
    const id = !this.scene.movable || (this.scene.grab && !hit) ? null : sel?.id ?? this.scene.selected;
    this.drag = { start: p, moved: false, hit: !!hit, id, from: sel ? { ...sel.p } : this.world(p) };
  }

  move(e) {
    if (!this.touch.has(e.pointerId)) return;
    const p = this.pos(e), t = e.timeStamp; this.touch.set(e.pointerId, p);
    if (this.pinch) { if (this.touch.size === 2) this.zoom.follow(...this.touch.values(), t); return; }
    const d = this.drag; if (!d) return;
    const dx = p.x - d.start.x, dy = p.y - d.start.y;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    if (!d.moved) { d.moved = true; if (d.id) this.cb.begin(d.id); else this.zoom.grab(p, null, t); }
    if (d.id) {
      // Relativ rörelse: punkten följer fingret utan att gömmas under det.
      const s = this.zoom.s; this.showLoupe = !this.scene.grab;
      this.cb.move(d.id, { x: d.from.x + dx / s, y: d.from.y + dy / s });
    } else this.zoom.follow(p, null, t);
  }

  up(e) {
    if (!this.touch.delete(e.pointerId)) return;
    const t = e.timeStamp;
    if (this.pinch) {
      if (this.touch.size > 1) return;
      // Ett finger kvar efter nypet: det fortsätter att flytta bilden.
      if (this.touch.size === 1) { const [p] = this.touch.values(); this.pinch = false; this.zoom.grab(p, null, t); this.drag = { start: p, moved: true, id: null, rest: true }; return; }
    }
    const d = this.drag; this.drag = null; this.showLoupe = false; this.pinch = false;
    if (d && !d.moved && e.type === 'pointerup') {
      if (d.id && !d.hit) { this.cb.begin(d.id); this.cb.move(d.id, this.world(d.start)); this.cb.end?.(d.id); }
      else if (!d.id) {
        const last = this.tapped; this.tapped = { t, p: d.start };
        if (last && t - last.t < 320 && Math.hypot(last.p.x - d.start.x, last.p.y - d.start.y) < 36) { this.tapped = null; this.zoom.double(d.start); }
      }
    } else if (d?.moved && d.id) this.cb.end?.(d.id);
    else if (d?.moved) { const p = this.pos(e); if (d.rest || !this.cb.flick?.(p.x - d.start.x, p.y - d.start.y)) this.zoom.release(t); }
    this.draw();
  }

  paint(g, view) {
    const { scene: s } = this;
    // under: hela fotot, bakom en bild som bara täcker en del av det.
    for (const q of [s.under, s]) if (q) { g.save(); g.transform(...mul(view, q.m)); g.imageSmoothingQuality = 'high'; g.drawImage(q.image, 0, 0); g.restore(); }
  }

  draw() {
    const { g, scene: s } = this;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, this.w, this.h);
    if (!s) return;
    this.cb.moved?.(this.zoom.away);
    this.paint(g, this.view);
    s.overlay?.(g, this.view);
    const pen = makePen(g);
    for (const q of s.points || []) {
      const p = apply(this.view, q.p), on = q.id === s.selected;
      if (s.grab) { const r = s.grab(this.view[0]); pen.dot(p, on ? COLORS.level : COLORS.bl, on ? r + 1.5 : r); }
      else if (on) {
        g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.arc(p.x, p.y, 13, 0, 7); g.stroke();
        g.strokeStyle = COLORS.bl; g.lineWidth = 2.5; g.beginPath(); g.arc(p.x, p.y, 13, 0, 7); g.stroke();
        pen.dot(p, COLORS.bl, 2);
        if (q.label) { const right = p.x < this.w * 0.62; pen.text(q.label, p.x + (right ? 15 : -15), p.y - 21, COLORS.bl, { size: 15, align: right ? 'left' : 'right' }); }
      } else pen.dot(p, q.soft ? '#b84a00' : COLORS.level, 4);
    }
    if (this.showLoupe && s.selected) this.loupe(s.points.find((q) => q.id === s.selected));
  }

  loupe(q) {
    if (!q) return;
    const { g } = this, p = apply(this.view, q.p), R = Math.min(68, this.h * 0.24), z = 3.2;
    // I hörnet längst från fingret.
    const cx = p.x > this.w / 2 ? R + 12 : this.w - R - 12, cy = p.y > this.h / 2 ? R + 12 : this.h - R - 12;
    const s = this.view[0] * z, v = [s, 0, 0, s, cx - q.p.x * s, cy - q.p.y * s];
    g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fillStyle = '#241c1e'; g.fill(); g.clip();
    this.paint(g, v);
    for (const [c, w] of [['rgba(255,255,255,.9)', 3], [COLORS.bl, 1.2]]) {
      g.strokeStyle = c; g.lineWidth = w; g.beginPath();
      g.moveTo(cx - R, cy); g.lineTo(cx - 6, cy); g.moveTo(cx + 6, cy); g.lineTo(cx + R, cy);
      g.moveTo(cx, cy - R); g.lineTo(cx, cy - 6); g.moveTo(cx, cy + 6); g.lineTo(cx, cy + R); g.stroke();
    }
    g.restore();
    g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
  }
}
