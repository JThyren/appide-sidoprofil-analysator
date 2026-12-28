// Bildytan: visar en bild, låter användaren dra punkter med förstoringsglas och zooma.
import { apply, invert } from './geometry.js';
import { makePen, COLORS } from './overlay.js';

const mul = (a, b) => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
];

export class Stage {
  constructor(canvas, cb) {
    this.c = canvas; this.g = canvas.getContext('2d'); this.cb = cb;
    this.view = [1, 0, 0, 1, 0, 0]; this.rect = null;
    this.scene = null; this.touch = new Map(); this.drag = null; this.showLoupe = false;
    this.ro = new ResizeObserver(() => { this.size(); this.refit(); });
    this.ro.observe(canvas.parentElement);
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, (e) => this.up(e));
    canvas.addEventListener('wheel', (e) => { if (!this.scene) return; e.preventDefault(); this.zoomAt(this.pos(e), Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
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

  // rect i världskoordinater: {x, y, w, h}
  fit(rect) { this.rect = rect; this.refit(); }

  refit() {
    if (!this.rect || !this.w) return;
    const q = this.rect, s = Math.min(this.w / q.w, this.h / q.h);
    this.view = [s, 0, 0, s, this.w / 2 - (q.x + q.w / 2) * s, this.h / 2 - (q.y + q.h / 2) * s];
    this.base = s; this.home = [...this.view]; this.draw();
  }

  zoomAt(p, f) {
    const s = this.view[0], t = Math.max(this.base * 0.8, Math.min(this.base * 8, s * f)), k = t / s;
    this.view = [t, 0, 0, t, p.x - (p.x - this.view[4]) * k, p.y - (p.y - this.view[5]) * k];
    this.draw();
  }

  // scene: { image, m (bild→värld), points:[{id, p, label, soft}], selected, movable, overlay(g, view) }
  // grab: punkterna flyttas bara när man träffar dem, annars flyttas bilden. Talet är punkternas storlek.
  set(scene) { this.scene = scene; this.draw(); }

  pos(e) { const b = this.c.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; }
  world(p) { return apply(invert(this.view), p); }

  down(e) {
    if (!this.scene) return;
    this.c.setPointerCapture(e.pointerId);
    const p = this.pos(e); this.touch.set(e.pointerId, p);
    if (this.touch.size === 2) { this.drag = null; this.showLoupe = false; this.pinch = this.span(); return; }
    if (this.touch.size > 2) return;
    let hit = null;
    const now = this.scene.points?.find((q) => q.id === this.scene.selected), near = now && apply(this.view, now.p);
    // sticky: tätt sittande punkter. Den valda har företräde, och en osatt punkt kan sättas intill en annan.
    if (this.scene.sticky && (!now || Math.hypot(near.x - p.x, near.y - p.y) < 30)) hit = now || null;
    else if (this.scene.movable) {
      let bd = this.scene.grab ? 24 : 30; // den valda har ett litet försprång
      for (const q of this.scene.points) { const s = apply(this.view, q.p), d = Math.hypot(s.x - p.x, s.y - p.y) - (q === now ? 8 : 0); if (d < bd) { bd = d; hit = q; } }
      if (hit && hit.id !== this.scene.selected) this.cb.select(hit.id);
    }
    const sel = this.scene.points?.find((q) => q.id === (hit?.id ?? this.scene.selected));
    // Är den valda punkten inte utplacerad än hamnar den där man trycker.
    this.drag = { start: p, moved: false, hit: !!hit, id: this.scene.grab && !hit ? null : sel?.id ?? this.scene.selected, from: sel ? { ...sel.p } : this.world(p), view: [...this.view] };
  }

  move(e) {
    if (!this.touch.has(e.pointerId)) return;
    const p = this.pos(e); this.touch.set(e.pointerId, p);
    if (this.touch.size === 2 && this.pinch) {
      const n = this.span();
      this.view[4] += n.x - this.pinch.x; this.view[5] += n.y - this.pinch.y;
      this.zoomAt(n, n.d / this.pinch.d); this.pinch = n; return;
    }
    const d = this.drag; if (!d) return;
    const dx = p.x - d.start.x, dy = p.y - d.start.y;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    if (!d.moved) { d.moved = true; if (this.scene.movable && d.id) this.cb.begin(d.id); }
    if (this.scene.movable && d.id) {
      // Relativ rörelse: punkten följer fingret utan att gömmas under det.
      const s = this.view[0]; this.showLoupe = !this.scene.grab;
      this.cb.move(d.id, { x: d.from.x + dx / s, y: d.from.y + dy / s });
    } else {
      this.view[4] = d.view[4] + dx; this.view[5] = d.view[5] + dy; this.draw();
    }
  }

  up(e) {
    if (!this.touch.delete(e.pointerId)) return;
    const d = this.drag;
    if (this.touch.size < 2) this.pinch = null;
    if (d && !d.moved && !d.hit && e.type === 'pointerup' && this.scene.movable && d.id) {
      this.cb.begin(d.id); this.cb.move(d.id, this.world(d.start)); this.cb.end?.(d.id);
    } else if (d?.moved && this.scene.movable) this.cb.end?.(d.id);
    this.drag = null; this.showLoupe = false; this.draw();
  }

  span() {
    const [a, b] = [...this.touch.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
  }

  paint(g, view) {
    const { scene: s } = this;
    g.save(); g.transform(...mul(view, s.m)); g.imageSmoothingQuality = 'high'; g.drawImage(s.image, 0, 0); g.restore();
  }

  draw() {
    const { g, scene: s } = this;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, this.w, this.h);
    if (!s) return;
    this.cb.moved(!!this.home && this.view.some((v, i) => Math.abs(v - this.home[i]) > (i < 4 ? 1e-3 : 2)));
    this.paint(g, this.view);
    s.overlay?.(g, this.view);
    const pen = makePen(g);
    for (const q of s.points || []) {
      const p = apply(this.view, q.p), on = q.id === s.selected;
      if (s.grab) pen.dot(p, on ? COLORS.level : COLORS.bl, on ? s.grab + 1.5 : s.grab);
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
