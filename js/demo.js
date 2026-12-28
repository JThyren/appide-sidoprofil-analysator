// Tecknad exempelprofil. Påhittad person, ritad i millimeter med öronpunkten i origo
// och skallen vågrät. Bilden lutas sedan bakåt så att vågrätningen har något att göra.
import { similarity, apply, RAD } from './geometry.js';

export const DEMO_TILT = 7;
export const DEMO_TRUTH = {
  por: [0, 0], or: [74, 0],
  n: [95.5, -26], rh: [103, -7], st: [113.6, 11.5], pn: [120, 21], it: [118.6, 25.8], cm: [109.5, 28.8], sn: [101.5, 31], al: [93.3, 20.5], ls: [105, 44.5],
  li: [100.5, 57], sm: [91.5, 66.5], pog: [92, 82], co: [83, -17], ch: [80, 5],
  me: [83.5, 95], sub: [66, 108.4], c: [45.5, 118.5], nk: [41.5, 137], go: [24, 67],
};

export const FRONT = [
  [72, -101], [86, -86], [95.5, -69], [100, -53], [100.5, -42], [98, -33], [95.5, -26], [98, -17], [104, -5], [111, 8],
  [117, 16], [120, 21], [118.6, 25.8], [114, 28], [109.5, 28.8], [105, 29.4], [101.5, 31], [101.6, 36], [104, 41], [105, 44.5],
  [103.4, 48], [98.6, 50.6], [100.2, 53.6], [100.5, 57], [97, 62], [91.5, 66.5], [90.4, 71], [91.8, 77], [92, 82], [89.6, 89],
  [83.5, 95], [77, 101], [67, 108], [55, 113.8], [46.5, 119], [42.5, 128], [41, 142], [42.5, 162], [52, 190], [70, 215],
];

function spline(g, pts, move = true) {
  if (move) g.moveTo(...pts[0]);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(pts.length - 1, i + 2)];
    // Centripetal-lik spänning håller hörnen vid näsbas och munspringa skarpa.
    const L = Math.hypot(c[0] - b[0], c[1] - b[1]), l1 = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, l2 = Math.hypot(d[0] - b[0], d[1] - b[1]) || 1;
    const k = L * 0.33;
    g.bezierCurveTo(b[0] + ((c[0] - a[0]) / l1) * k, b[1] + ((c[1] - a[1]) / l1) * k, c[0] - ((d[0] - b[0]) / l2) * k, c[1] - ((d[1] - b[1]) / l2) * k, c[0], c[1]);
  }
}

const ramp = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// Flyttar underläpp och haka jaw mm framåt, mjukt avtagande uppåt och nedåt.
const bend = ([x, y], jaw) => [x + jaw * ramp(47, 60, y) * (1 - ramp(95, 112, y)), y];

// gaze: hur många mm iris ligger högre än när blicken är rak i förhållande till skallen.
// jaw, cheek: hur många mm haka respektive kind ligger längre fram än i DEMO_TRUTH.
export function drawHead(g, { gaze = 0, jaw = 0, cheek = 0 } = {}) {
  const front = FRONT.map((p) => bend(p, jaw));
  const skin = '#d9a283', shade = '#b97c62', deep = '#8f5546', light = '#ecc0a4', hair = '#4a2228', hairLit = '#6b3238', shirt = '#f7f1ee';
  g.lineJoin = 'round'; g.lineCap = 'round';

  // Hals, huvud
  const head = new Path2D();
  spline(head, front);
  head.lineTo(-78, 215); head.lineTo(-60, 175);
  head.bezierCurveTo(-46, 140, -44, 100, -50, 70);
  head.bezierCurveTo(-90, 30, -105, -40, -60, -96);
  head.bezierCurveTo(-20, -132, 40, -130, 72, -101);
  head.closePath();
  g.fillStyle = skin; g.fill(head);
  g.save(); g.clip(head);
  // Skugga under käken och ned över halsen
  g.fillStyle = shade; g.beginPath();
  g.moveTo(92, 92); g.bezierCurveTo(70, 98, 48, 91, 27, 71); g.bezierCurveTo(17, 61, 9, 38, 4, 22);
  g.lineTo(-60, 30); g.lineTo(-90, 215); g.lineTo(20, 215); g.bezierCurveTo(14, 170, 22, 134, 58, 126); g.lineTo(98, 112); g.closePath(); g.fill();
  // Kindens skuggplan och ljuset längs framkanten
  g.fillStyle = 'rgba(185,124,98,.45)'; g.beginPath();
  g.moveTo(10, -30); g.bezierCurveTo(40, 0, 66 + cheek, 20, 72 + cheek, 52); g.bezierCurveTo(66 + cheek, 78, 50, 90, 30, 74); g.bezierCurveTo(10, 50, 4, 20, 0, 0); g.closePath(); g.fill();
  g.strokeStyle = light; g.lineWidth = 7; g.globalAlpha = 0.75; g.beginPath(); spline(g, front.slice(0, 30)); g.stroke(); g.globalAlpha = 1;
  // Tröja
  g.fillStyle = shirt; g.beginPath(); g.moveTo(-90, 172); g.bezierCurveTo(-40, 160, 20, 172, 50, 182); g.lineTo(90, 230); g.lineTo(-100, 230); g.closePath(); g.fill();
  // Läppar
  g.fillStyle = '#b5605a'; g.beginPath();
  g.moveTo(104.6, 41); g.bezierCurveTo(98, 42, 90, 46, 82, 51.4); g.bezierCurveTo(90, 57, 95, 61, 98.5, 61); g.lineTo(112, 58); g.lineTo(112, 41); g.closePath(); g.fill();
  g.strokeStyle = '#6f2f31'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(99.5, 50.7); g.bezierCurveTo(94, 50, 88, 51, 81, 52); g.stroke();
  // Näsvinge och näsborre
  g.strokeStyle = shade; g.lineWidth = 1.8; g.beginPath(); g.moveTo(99, 12); g.bezierCurveTo(92, 16, 91.5, 27, 98, 28.5); g.stroke();
  g.fillStyle = deep; g.beginPath(); g.ellipse(106.5, 26, 4.6, 1.7, -0.12, 0, 7); g.fill();
  g.restore();

  // Öga från sidan: ögonvita, iris som smal ellips, ögonlock
  g.save();
  g.beginPath(); g.moveTo(63, -14); g.bezierCurveTo(70, -23, 78, -25, 82, -22.5); g.bezierCurveTo(83.6, -18, 83, -13.5, 80.5, -11.5); g.bezierCurveTo(74, -10.5, 68, -12, 63, -14); g.closePath();
  g.fillStyle = '#fbf6f2'; g.fill(); g.clip();
  g.fillStyle = '#4d6a4a'; g.beginPath(); g.ellipse(80.6, -17 - gaze, 2.7, 5.4, 0, 0, 7); g.fill();
  g.fillStyle = '#1d1012'; g.beginPath(); g.ellipse(81.8, -17 - gaze, 1.3, 2.7, 0, 0, 7); g.fill();
  g.restore();
  g.strokeStyle = hair; g.lineWidth = 2.2; g.beginPath(); g.moveTo(62, -14.5); g.bezierCurveTo(70, -24, 78, -26, 82.6, -23); g.lineTo(87, -25.5); g.stroke();
  g.strokeStyle = shade; g.lineWidth = 1.2; g.beginPath(); g.moveTo(66, -23); g.bezierCurveTo(72, -29, 80, -30, 85, -28); g.stroke();
  g.strokeStyle = hair; g.lineWidth = 4.2; g.beginPath(); g.moveTo(94, -41); g.bezierCurveTo(84, -47, 74, -46, 62, -39); g.stroke();

  // Hår
  const h = new Path2D();
  h.moveTo(84, -88); h.bezierCurveTo(92, -112, 56, -142, 8, -140); h.bezierCurveTo(-62, -138, -108, -84, -98, -26);
  h.bezierCurveTo(-94, 16, -76, 50, -50, 84); h.bezierCurveTo(-42, 76, -36, 58, -28, 36); h.bezierCurveTo(-30, 8, -26, -30, -2, -34);
  h.bezierCurveTo(6, -30, 12, -16, 15, 12); h.bezierCurveTo(24, -4, 26, -28, 34, -44); h.bezierCurveTo(48, -52, 62, -66, 66, -84); h.bezierCurveTo(72, -88, 78, -89, 84, -88); h.closePath();
  g.fillStyle = hair; g.fill(h);
  g.save(); g.clip(h); g.strokeStyle = hairLit; g.lineWidth = 5;
  for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(74 - i * 10, -102 - i * 5); g.bezierCurveTo(20 - i * 12, -128 + i * 8, -60 + i * 3, -96 + i * 14, -78 + i * 8, -10 + i * 12); g.stroke(); }
  g.restore();

  // Öra, hörselgångens övre kant i origo
  g.fillStyle = skin; g.beginPath(); g.moveTo(5, -8); g.bezierCurveTo(6, -30, -22, -36, -25, -12); g.bezierCurveTo(-26, 4, -16, 10, -13, 22); g.bezierCurveTo(-10, 32, 2, 30, 3, 20); g.closePath(); g.fill();
  g.strokeStyle = shade; g.lineWidth = 2.4; g.beginPath(); g.moveTo(0, -14); g.bezierCurveTo(-4, -26, -19, -26, -19.5, -11); g.bezierCurveTo(-19, 0, -11, 6, -9, 16); g.stroke();
  g.fillStyle = deep; g.beginPath(); g.ellipse(-2.5, 4.2, 3.4, 4.4, 0.2, 0, 7); g.fill();
  g.fillStyle = skin; g.beginPath(); g.ellipse(2.6, 5, 3, 4.6, 0, 0, 7); g.fill();
}

// Färdig testbild med bakgrund. Returnerar canvas och kalibreringspunkterna i bildpixlar.
// dir: 1 visar höger sida (näsan åt höger), -1 vänster sida.
export function demoPhoto({ width = 1500, height = 1500, tilt = DEMO_TILT, dir = 1, ...shape } = {}) {
  const { gaze = 0, jaw = 0, cheek = 0 } = shape;
  const c = document.createElement('canvas'); c.width = width; c.height = height;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#cfd6d2'); bg.addColorStop(1, '#aeb9b4');
  g.fillStyle = bg; g.fillRect(0, 0, width, height);
  let m = similarity(-tilt * RAD, height / 350, { x: 0, y: 0 }, { x: width * 0.44, y: height * 0.46 });
  if (dir < 0) m = [-m[0], m[1], -m[2], m[3], width - m[4], m[5]];
  g.setTransform(...m); drawHead(g, shape); g.setTransform(1, 0, 0, 1, 0, 0);
  const at = (id) => { const [x, y] = id === 'go' ? DEMO_TRUTH.go : bend(DEMO_TRUTH[id], jaw); return apply(m, { x: id === 'ch' ? x + cheek : x, y }); };
  const iris = apply(m, { x: 80.6, y: -11.6 - gaze }), lid = apply(m, { x: 80.6, y: -11.5 });
  return { canvas: c, por: at('por'), or: at('or'), iris, lid, at };
}
