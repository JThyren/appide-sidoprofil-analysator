// En bild i helskärm: nyp, dra, dubbeltryck och svep ned för att stänga, som i Foton på iPhone.
import { Stage, mul } from './stage.js';

const $ = (id) => document.getElementById(id), W = 1000; // bildens bredd i världskoordinater
const sizeOf = (i) => [i.naturalWidth || i.width, i.naturalHeight || i.height];
const sceneOf = (image) => { const k = W / sizeOf(image)[0]; return { image, m: [k, 0, 0, k, 0, 0], points: [] }; };
let stage = null, live = null; // live: { node, back, sealed }

function make() {
  stage = new Stage($('viewer-pic'), {
    // Svep ned (eller upp) när hela bilden syns stänger, precis som i Foton.
    flick(dx, dy) { const z = stage.zoom; if (z.s > z.min * 1.02 || Math.abs(dy) < 80 || Math.abs(dy) < 1.4 * Math.abs(dx)) return false; close(); return true; },
  });
  $('viewer-close').onclick = close;
  addEventListener('keydown', (e) => {
    if (!live) return;
    const z = stage.zoom, c = { x: stage.w / 2, y: stage.h / 2 }, d = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key];
    if (e.key === 'Escape') close(); else if (e.key === '+' || e.key === '=') z.by(c, 1.4); else if (e.key === '-') z.by(c, 1 / 1.4); else if (e.key === '0') z.glide(z.home); else if (d) z.shift(...d); else return;
    e.preventDefault(); e.stopPropagation();
  }, true);
}

// Resten av sidan går inte att nå medan bilden är öppen.
function seal() { if (!live || live.sealed) return; live.sealed = [...$('viewer').parentElement.children].filter((n) => n !== $('viewer') && !n.inert); for (const n of live.sealed) n.inert = true; $('viewer-close').focus({ preventScroll: true }); }
function close() {
  if (!live) return;
  const { back, sealed } = live; live = null; for (const n of sealed || []) n.inert = false;
  $('viewer').hidden = true; stage.zoom.stop(); stage.scene = null; back?.focus({ preventScroll: true });
}

// node: bilden på sidan. source(): originalet, om det på sidan är en miniatyr. sharp(): en skarpare
// version med samma form, som får ta lite tid. scene(): i stället för en bild, en scen för bildytan med
// utsnittet i rect. Då finns hela fotot med, även det som inte syns på sidan. fingers: två pekhändelser som redan är nere.
function open(node, { source, sharp, scene, back }, fingers) {
  if (!stage) make();
  const host = node.closest('dialog') || document.body; if ($('viewer').parentElement !== host) host.append($('viewer'));
  $('viewer').hidden = false; $('viewer-pic').setAttribute('aria-label', node.getAttribute('aria-label') || node.alt || 'Bild'); live = { node, back };
  // En kopia, så att bilden finns kvar även om sidan ritar om sig.
  let image = source?.(), H = 0; const own = scene?.();
  if (!image && !own) { const [w, h] = sizeOf(node); image = document.createElement('canvas'); image.width = w; image.height = h; image.getContext('2d').drawImage(node, 0, 0, w, h); }
  stage.size();
  if (own) {
    const [w, h] = sizeOf(node), r = own.rect, k = W / (w / Math.min(w / r.w, h / r.h)), at = [k, 0, 0, k, W / 2 - (r.x + r.w / 2) * k, 0]; H = (W * h) / w; at[5] = H / 2 - (r.y + r.h / 2) * k;
    stage.scene = { ...own, m: mul(at, own.m), under: { ...own.under, m: mul(at, own.under.m) }, overlay: (g, view) => own.overlay(g, mul(view, at)) };
  } else { const [w, h] = sizeOf(image); H = (W * h) / w; stage.scene = sceneOf(image); }
  // Höga bilder, som kortet, börjar i full bredd. Övriga visas hela.
  const tall = H / W > (1.15 * stage.h) / stage.w; stage.fit({ x: 0, y: 0, w: W, h: tall ? (W * stage.h) / stage.w : H }, 'whole');
  const b = node.getBoundingClientRect(), s = Math.min(b.width / W, b.height / H), o = $('viewer-pic').getBoundingClientRect(), home = stage.zoom.home;
  stage.zoom.put({ s, x: b.left + (b.width - W * s) / 2 - o.left, y: b.top + (b.height - H * s) / 2 - o.top });
  if (fingers) { for (const e of fingers) stage.down(e); addEventListener('touchend', function up(e) { if (e.touches.length) return; removeEventListener('touchend', up, true); seal(); }, true); } else { stage.zoom.glide(home); seal(); }
  // Den skarpa versionen ritas först när fingrarna vilar, så att rörelsen inte hackar.
  const mine = live, later = () => { if (live !== mine) return; if (stage.touch.size || stage.zoom.raf) setTimeout(later, 150); else stage.set(sceneOf(sharp())); };
  if (sharp) setTimeout(later, 350);
}

// Gör en bild på sidan möjlig att öppna: tryck på den, nyp i den eller använd knappen i hörnet.
export function zoomable(node, { source, sharp, scene } = {}) {
  const box = document.createElement('div'), more = document.createElement('button'), at = new Map(), o = { source, sharp, scene, back: more };
  box.className = 'zoomy'; more.type = 'button'; more.className = 'grow'; more.setAttribute('aria-label', 'Visa bilden i helskärm'); more.append($('i-grow').content.cloneNode(true));
  if (node.isConnected) node.replaceWith(box); box.append(node, more);
  node.onclick = more.onclick = () => { if (!live) open(node, o); };
  node.addEventListener('pointerdown', (e) => { if (e.isPrimary) at.clear(); at.set(e.pointerId, e); if (at.size === 2 && !live) open(node, o, [...at.values()]); });
  // Fingrarna hör till bilden på sidan tills de lyfts, i de webbläsare som inte låter helskärmen ta över dem.
  node.addEventListener('pointermove', (e) => { if (!at.has(e.pointerId)) return; at.set(e.pointerId, e); if (live?.node === node) stage.move(e); });
  for (const t of ['pointerup', 'pointercancel']) node.addEventListener(t, (e) => { if (at.delete(e.pointerId) && live?.node === node) stage.up(e); });
  for (const t of ['touchstart', 'touchmove']) node.addEventListener(t, (e) => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); }, { passive: false });
  return box;
}
