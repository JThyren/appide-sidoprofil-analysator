// Ren profilgeometri. Inga DOM-beroenden, så allt här går att enhetstesta i Node.
//
// Koordinater: bildpixlar med y nedåt. "Framåt" är den riktning näsan pekar.
// dir = +1 om ansiktet tittar åt höger i bilden, -1 om det tittar åt vänster.

// Schablon för avståndet näsrot–haktipp när användaren inte har mätt själv.
export const ASSUMED_FACE_MM = 117;

export const RAD = Math.PI / 180;

export const dirOf = (por, or) => (or.x >= por.x ? 1 : -1);

// Skallens lutning i originalbilden, i grader. Positivt = bakåtlutat huvud (hakan uppåt).
export function headPitch(por, or) {
  return Math.atan2(por.y - or.y, Math.abs(or.x - por.x)) / RAD;
}

// Rotation (radianer, medurs positivt på skärmen) som gör linjen öra–ögonhåla vågrät.
export function levelRotation(por, or) {
  const d = dirOf(por, or);
  return -d * Math.atan2(or.y - por.y, d * (or.x - por.x));
}

// --- Affina transformer: [a, b, c, d, e, f] som i canvas setTransform ---

export const apply = (m, p) => ({
  x: m[0] * p.x + m[2] * p.y + m[4],
  y: m[1] * p.x + m[3] * p.y + m[5],
});

export function invert(m) {
  const det = m[0] * m[3] - m[1] * m[2];
  return [
    m[3] / det, -m[1] / det, -m[2] / det, m[0] / det,
    (m[2] * m[5] - m[3] * m[4]) / det,
    (m[1] * m[4] - m[0] * m[5]) / det,
  ];
}

// Roterar kring pivot, skalar och lägger pivot i target.
export function similarity(rot, scale, pivot, target) {
  const c = Math.cos(rot) * scale, s = Math.sin(rot) * scale;
  return [c, s, -s, c, target.x - c * pivot.x + s * pivot.y, target.y - s * pivot.x - c * pivot.y];
}

// --- Mätning ---

const hyp = Math.hypot;

export const faceLengthPx = (p) => hyp(p.n.x - p.pog.x, p.n.y - p.pog.y);

// Signerat avstånd från linjen a→b. Positivt = framför linjen (i ansiktets riktning).
export function aheadOfLine(p, a, b, dir) {
  const dx = b.x - a.x, dy = b.y - a.y;
  // a ska ligga ovanför b; normalen pekar då åt höger i bilden.
  return (dir * ((p.x - a.x) * dy - (p.y - a.y) * dx)) / hyp(dx, dy);
}

export function angleAt(v, a, b) {
  const a1 = Math.atan2(a.y - v.y, a.x - v.x), a2 = Math.atan2(b.y - v.y, b.x - v.x);
  let d = Math.abs(a1 - a2) / RAD;
  if (d > 180) d = 360 - d;
  return d;
}

// p: punkter i ett koordinatsystem där den valda horisontalen är vågrät.
export function measure(p, dir, mmPerPx) {
  const ahead = (a, ref) => dir * (a.x - ref.x) * mmPerPx;
  return {
    blSn: ahead(p.sn, p.n),
    blLs: ahead(p.ls, p.n),
    blPog: ahead(p.pog, p.n),
    tvlLs: ahead(p.ls, p.sn),
    tvlLi: ahead(p.li, p.sn),
    tvlPog: ahead(p.pog, p.sn),
    nose: ahead(p.pn, p.sn),
    tip: ahead(p.pn, p.n),
    eLs: aheadOfLine(p.ls, p.pn, p.pog, dir) * mmPerPx,
    eLi: aheadOfLine(p.li, p.pn, p.pog, dir) * mmPerPx,
    nla: angleAt(p.sn, p.cm, p.ls),
    vector: ahead(p.ch, p.co),
    fold: -aheadOfLine(p.sm, p.li, p.pog, dir) * mmPerPx,
  };
}

// Käkvinkel och hals. ramus: punkten uppe vid örat som käkens bakkant räknas från.
// neck: vinkeln mellan hakans undersida och halsens framkant. Mindre är skarpare.
export function measureJaw(p, ramus, mmPerPx) {
  return { gonial: angleAt(p.go, ramus, p.me), throat: hyp(p.me.x - p.c.x, p.me.y - p.c.y) * mmPerPx, ...(p.nk && { neck: angleAt(p.c, p.me, p.nk) }) };
}

// Näsryggens buktning: + är en puckel utanför linjen näsrot–tipp, − en svacka.
export const measureNose = (p, dir, mmPerPx) => ({ hump: aheadOfLine(p.rh, p.n, p.pn, dir) * mmPerPx });

const rotateAll = (p, rot, c) => {
  const m = similarity(rot, 1, c, c), out = {};
  for (const k in p) out[k] = apply(m, p[k]);
  return out;
};

// Hur mycket varje mått typiskt kan slå fel om varje punkt sitter 1 mm snett
// och skallens horisontal är 2° fel. Oberoende fel läggs ihop kvadratiskt.
export function uncertainty(p, dir, mmPerPx, { pointMm = 1, levelDeg = 2 } = {}) {
  const base = measure(p, dir, mmPerPx), sum = {};
  for (const k in base) sum[k] = 0;
  const add = (q) => {
    const m = measure(q, dir, mmPerPx);
    for (const k in base) sum[k] += (m[k] - base[k]) ** 2;
  };
  const step = pointMm / mmPerPx;
  for (const id in p) {
    add({ ...p, [id]: { x: p[id].x + step, y: p[id].y } });
    add({ ...p, [id]: { x: p[id].x, y: p[id].y + step } });
  }
  add(rotateAll(p, levelDeg * RAD, p.n));
  for (const k in sum) sum[k] = Math.sqrt(sum[k]);
  return sum;
}

// Publicerade riktvärden, mm respektive grader. Vuxna; TVL-värdena bygger på
// Arnett m.fl. 1999 (46 vita modeller med välbalanserade ansikten), sammanslagna för
// kvinnor och män till ungefär medelvärde ± 1 SD. E-line: Ricketts.
export const REF = {
  tvlLs: [2, 5],
  tvlLi: [-1, 3],
  tvlPog: [-5, 0],
  nose: [15, 19],
  eLs: [-6, -2],
  eLi: [-4, 0],
  nla: [97, 114],
};

// 'in' | 'edge' | 'low' | 'high'. Utanför bara när hela osäkerheten ligger utanför.
export function compare(value, err, ref) {
  if (!ref) return null;
  const [lo, hi] = ref;
  if (value + err < lo) return 'low';
  if (value - err > hi) return 'high';
  if (value >= lo && value <= hi) return 'in';
  return 'edge';
}

// 'negative' | 'neutral' | 'positive' för kindens läge mot hornhinnan.
export function orbitalVector(value, err) {
  const e = Math.max(err, 1);
  return value < -e ? 'negative' : value > e ? 'positive' : 'neutral';
}

// Samlar allt gränssnittet och kortet behöver.
// lvl: punkter med skallen vågrät. raw: samma punkter som de låg i originalbilden.
export function analyse({ lvl, raw, dir, faceMm, pitch, levelKnown = false, eyeChecked = true }) {
  const mmPerPx = (faceMm || ASSUMED_FACE_MM) / faceLengthPx(lvl);
  const v = measure(lvl, dir, mmPerPx);
  const err = uncertainty(lvl, dir, mmPerPx);
  const rawV = measure(raw, dir, (faceMm || ASSUMED_FACE_MM) / faceLengthPx(raw));
  const cmp = {};
  for (const k in REF) cmp[k] = compare(v[k], err[k], REF[k]);
  // Öga och kind kan inte läsas av konturen. Innan användaren har satt dem dras ingen slutsats.
  const vector = eyeChecked ? orbitalVector(v.vector, err.vector) : 'unknown';
  return {
    v, err, rawV, cmp, vector, mmPerPx, pitch, dir,
    scaleKnown: !!faceMm,
    levelKnown,
    postureShift: rawV.blPog - v.blPog,
    postureMatters: Math.abs(pitch) >= 2,
    eBiasNose: v.nose > REF.nose[1] && cmp.nose !== 'in',
    eBiasNoseSmall: cmp.nose === 'low',
    eBiasLips: v.tvlLs > REF.tvlLs[1] || v.tvlLi > REF.tvlLi[1],
    eBiasChin: cmp.tvlPog === 'low' ? 'back' : cmp.tvlPog === 'high' ? 'front' : null,
  };
}
