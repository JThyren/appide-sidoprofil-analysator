// Reglagen i steget Testa. Varje reglage är ett eget fält som flyttar en avgränsad del av bilden.
//
// Fälten körs efter varandra, q → F1(q) → F2(q1) → …, i stället för att summeras. Inget enskilt
// fält kan vika bilden, och en kedja av sådana kan det därför inte heller, oavsett kombination.
// Mätpunkterna går genom samma kedja som pixlarna, så de ligger alltid rätt på bilden.
//
// Reglagen anger hur långt benet, tänderna eller implantatet flyttas. RATIO säger hur stor del
// av det som syns på huden. Källor och antaganden står i README under Metodval.

// [min, max, steg, enhet]. Allt räknas från 0 utom tight, som är en inställning.
export const CONTROLS = {
  nose: [-6, 6, 0.5, ' mm'], tipV: [-4, 6, 0.5, ' mm'], hump: [-5, 4, 0.5, ' mm'], supra: [-3, 3, 0.5, ' mm'],
  lobe: [-2, 2, 0.5, ' mm'], colum: [-3, 3, 0.5, ' mm'], root: [-4, 4, 0.5, ' mm'], maxilla: [-4, 10, 0.5, ' mm'], rotU: [-8, 8, 0.5, '°'], lipU: [-6, 6, 0.5, ' mm'],
  jaw: [-10, 12, 0.5, ' mm'], rot: [-8, 8, 0.5, '°'], lipL: [-5, 5, 0.5, ' mm'],
  chin: [-6, 10, 0.5, ' mm'], chinV: [-6, 6, 0.5, ' mm'], fold: [-4, 4, 0.5, ' mm'], tight: [0, 100, 5, ' %'],
  neckB: [-6, 10, 0.5, ' mm'], neckV: [-6, 8, 0.5, ' mm'], under: [-6, 5, 0.5, ' mm'],
  cheek: [0, 6, 0.5, ' mm'], angleV: [0, 10, 0.5, ' mm'], angleB: [0, 6, 0.5, ' mm'],
};
export const START = Object.fromEntries(Object.keys(CONTROLS).map((k) => [k, k === 'tight' ? 60 : 0]));
export const moves = (amt) => Object.keys(CONTROLS).filter((k) => k !== 'tight' && amt[k]);

// Stämmer bettet vrids käkarna som ett stycke: samma grader kring samma punkt.
export const TWIN = { rot: 'rotU', rotU: 'rot' };

export const RATIO = {
  tip: 0.3, tipUp: 0.1, base: 0.55, lip: 0.65, // överkäken framåt
  lowerLip: 0.55, // underkäken; hakveck och haka följer 1:1, halsvinkeln och halsen inte alls
  chinFwd: 0.9, chinBack: 0.55, chinV: 0.9, // hakplastik
  cheek: 0.85, angle: 0.65, // implantat
};

// Millimeter till bildpixlar. Grader och procent lämnas orörda.
export const toPx = (amt, mmPerPx) => Object.fromEntries(Object.entries({ ...START, ...amt })
  .map(([k, v]) => [k, CONTROLS[k][3] === ' mm' ? v / mmPerPx : v]));

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const S = (a, b, x) => { const t = clamp((x - a) / Math.max(b - a, 1e-6), 0, 1); return t * t * (3 - 2 * t); };

// Hur mycket huden under hakan buktar utanför den räta linjen hakans underkant–halsvinkel.
// Läses ur konturen. Saknas den antas en liten buktning.
function sagOf(contour, me, c, dir, U) {
  const dx = c.f - me.f, dy = c.y - me.y, D = Math.hypot(dx, dy) || 1, guess = { h: 0.02 * U, t: 0.5 };
  let h = 0, t = 0.5, hits = 0;
  for (const q of contour || []) {
    const x = dir * q.x - me.f, y = q.y - me.y, u = (x * dx + y * dy) / (D * D);
    if (u < 0.05 || u > 0.95) continue;
    const s = (y * -dx + x * dy) / D; // positivt = utåt, nedåt–framåt
    if (Math.abs(s) > 0.16 * U) continue;
    hits++;
    if (s > h) { h = s; t = u; }
  }
  return hits < 3 ? guess : { h: Math.min(h, 0.1 * U), t: h > 0.01 * U ? clamp(t, 0.35, 0.65) : 0.5 };
}

// Hur mycket av reglaget som syns på huden, och hur ett drag i punkten räknas om till reglaget.
export const share = (k, v) => (k === 'chin' ? (v > 0 ? RATIO.chinFwd : RATIO.chinBack) : k === 'chinV' ? RATIO.chinV : 1);

// p: punkter i vågrätt läge (px). por: öronpunkten. U: näsrot–haktipp i px.
// contour: profilens kontur ned över halsen, om den finns.
export function makeField(p, por, dir, U, contour = null) {
  const P = {};
  for (const k in p) P[k] = { f: dir * p[k].x, y: p[k].y }; // f = framåt
  const { n, rh, st, pn, it, cm, sn, al, ls, li, sm, pog, me, sub, c, nk, go, co, ch } = P;

  const front = Math.max(ls.f, li.f, pog.f) + 0.13 * U;
  const ahead = (f) => 1 - S(front, front + 0.4 * U, f);
  const below = (y) => 1 - S(me.y + 0.1 * U, me.y + 0.46 * U, y);
  // Vid läpparna byter bilden käke tvärt i munspringan. Ute på kinden sker det mjukt.
  const atLips = (f) => S(ls.f - 0.36 * U, ls.f - 0.14 * U, f);
  const lower = (f, y) => lerp(S(ls.y - 0.08 * U, sm.y + 0.05 * U, y), S(ls.y, li.y, y), atLips(f));

  // Halsens framkant från halsvinkeln och nedåt. Struphuvudet får sticka ut en aning.
  const neckF = (y) => lerp(c.f, nk.f, clamp((y - c.y) / Math.max(nk.y - c.y, 0.05 * U), 0, 1.6)) + 0.05 * U * S(c.y, c.y + 0.1 * U, y);
  // Under hakan börjar rörelsen vid halsvinkeln och är full vid front. Går hakan framåt (fwd)
  // ligger även rundningen närmast halsen kvar, så att vinkeln blir skarpare i stället för att
  // följa med. Bakåt behövs hela sträckan för att huden ska få plats.
  const floor = (y, front, room, fwd) => {
    const f0 = Math.min(c.f, front - room), f1 = fwd ? lerp(f0, front, 0.28) : f0;
    return Math.min(f1 + Math.max(0, neckF(y) - f1) * S(c.y, c.y + 0.14 * U, y), Math.max(f1, front - 0.12 * U));
  };

  // Hela underkäken: full rörelse från hakan bak till hörntandsområdet, noll vid käkvinkeln
  // och i halsen. Däremellan sträcks huden.
  const plate = Math.min(sm.f, pog.f, me.f) - 0.04 * U, ramus = Math.min(go.f, plate - 0.2 * U);
  const body = (f, y, fwd) => S(lerp(ramus, floor(y, plate, 0.2 * U, fwd), S(go.y, Math.max(c.y, go.y + 0.05 * U), y)), plate, f) * ahead(f) * below(y);

  // Bara hakan: snittet slutar framför kindtänderna. Hakvecket följer med en liten bit.
  const chinTop = Math.min(lerp(li.y, sm.y, 0.4), pog.y - 0.15 * U);
  const chinPlate = Math.min(sm.f, pog.f, me.f) - 0.02 * U;
  const chinW = (f, y, fwd) => S(lerp(chinPlate - 0.26 * U, floor(y, chinPlate, 0.2 * U, fwd), S(me.y, Math.max(c.y, me.y + 0.05 * U), y)), chinPlate, f)
    * S(chinTop, pog.y, y) * ahead(f) * below(y);

  // Överkäken: näsryggens övre del och ögat är orörda.
  const noseTop = n.y + 0.35 * (pn.y - n.y), noseFront = pn.f + 0.04 * U;
  const maxTop = (f) => lerp(Math.min(Math.max(ch.y, noseTop), pn.y - 0.08 * U), noseTop, S(sn.f - 0.14 * U, sn.f - 0.02 * U, f));
  const maxW = (f, y) => S(sn.f - 0.42 * U, sn.f - 0.1 * U, f) * (1 - S(noseFront, noseFront + 0.32 * U, f)) * S(maxTop(f), pn.y, y) * (1 - lower(f, y));

  // Näsan. ridge: näsryggens kontur på höjden y. depth: 1 vid konturen, 0 inne vid ögat och
  // näsvingens bakkant, så att kinden och näsvingens fäste står still medan huden emellan sträcks.
  const at = (list, y) => { for (let i = 1; i < list.length; i++) if (y <= list[i].y) return lerp(list[i - 1].f, list[i].f, clamp((y - list[i - 1].y) / Math.max(list[i].y - list[i - 1].y, 1e-6), 0, 1)); return list[list.length - 1].f; };
  const ridge = (y) => at([n, rh, st, pn], y), wing = Math.max(pn.f - al.f, 0.15 * U), noseLen = Math.hypot(pn.f - n.f, pn.y - n.y) || 1;
  const nf = Math.max(0.5, (pn.y - n.y) / noseLen), ny = -(pn.f - n.f) / noseLen; // rakt ut från linjen näsrot–tipp
  const air = (f) => 1 - S(pn.f + 0.12 * U, pn.f + 0.5 * U, f);
  const depth = (f, y) => S(-lerp(0.11 * U, wing, clamp((y - n.y) / Math.max(pn.y - n.y, 1), 0, 1)), 0, f - ridge(y)) * air(f);
  // Undersidan sträcks jämnt mellan näsbasen, som står still, och tippen.
  const baseF = Math.min(sn.f, pn.f - 0.12 * U), lipF = Math.min(Math.max(ls.f, sn.f) + 0.01 * U, pn.f - 0.1 * U);
  const under = (f, y) => S(y < sn.y ? lerp(pn.f - wing, baseF, (y - pn.y) / Math.max(sn.y - pn.y, 1)) : lerp(baseF, lipF, clamp((y - sn.y) / (0.05 * U), 0, 1)), pn.f, f) * air(f) * (1 - S(sn.y, ls.y, y));
  const rootF = Math.min(Math.max(co.f + 0.01 * U, n.f - 0.13 * U), n.f - 0.08 * U), rootEnd = lerp(rh.y, st.y, 0.3), humpEnd = lerp(st.y, pn.y, 0.6), lobeTop = it.y - Math.max(it.y - pn.y, 0.045 * U);

  const hinge = { f: li.f - 0.085 * U, y: (ls.y + li.y) / 2 }; // framtändernas skär, ungefär
  const lidY = co.y + 0.3 * (ch.y - co.y), slope = clamp((me.y - go.y) / Math.max(me.f - go.f, 0.1 * U), 0, 0.9);

  const sag = sagOf(contour, me, c, dir, U);
  const D0 = Math.hypot(c.f - me.f, c.y - me.y) || 1, ex = (c.f - me.f) / D0, ey = (c.y - me.y) / D0;
  // Buktningen är störst vid punkten under hakan.
  const subT = clamp(((sub.f - me.f) * ex + (sub.y - me.y) * ey) / D0, 0.35, 0.65), peak = Math.log(0.5) / Math.log(subT);
  // Halsvinkeln: huden bakom och ovanför trycks ihop mjukt, framför och nedanför sträcks den.
  const cR = { back: 0.28 * U, front: Math.min(0.18 * U, 0.9 * Math.max(me.f - c.f, 0.1 * U)), up: 0.26 * U, down: 0.34 * U };

  // Var och en: vilka reglage den lyder, var den börjar och slutar i höjdled, och själva flytten.
  const end = me.y + 0.46 * U;
  const FIELDS = [
    // Huden under hakan, vinkelrätt mot linjen haka–hals. a.skin räknas fram i resolve.
    // a.under är reglaget för samma ställe.
    { on: ['skin', 'under'], top: Math.min(me.y, c.y) - 0.25 * U, bottom: Math.max(me.y, c.y) + 0.35 * U, run(q, a) {
      const x = q.f - me.f, y = q.y - me.y, t = (x * ex + y * ey) / D0;
      if (t <= 0 || t >= 1) return;
      const s = x * ey - y * ex, w = Math.sin(Math.PI * t ** peak) ** 2 * S(-0.2 * U, -0.01 * U, s) * (1 - S(sag.h + 0.03 * U, sag.h + 0.28 * U, s));
      const out = (a.skin + a.under) * w; q.f += out * ey; q.y -= out * ex; // minus = inåt
    } },
    { on: ['neckB', 'neckV'], top: c.y - cR.up, bottom: c.y + cR.down, run(q, a) {
      const x = q.f - c.f, y = q.y - c.y, r = (x / (x < 0 ? cR.back : cR.front)) ** 2 + (y / (y < 0 ? cR.up : cR.down)) ** 2;
      if (r < 1) { const w = (1 - r) ** 2; q.f -= a.neckB * w; q.y -= a.neckV * w; }
    } },
    { on: ['fold'], top: li.y, bottom: pog.y, run(q, a) {
      q.f -= a.fold * S(li.y, sm.y, q.y) * (1 - S(sm.y, pog.y, q.y)) * S(sm.f - 0.28 * U, sm.f - 0.06 * U, q.f) * ahead(q.f);
    } },
    { on: ['lipL'], top: ls.y, bottom: sm.y, run(q, a) {
      q.f += a.lipL * S(ls.y, li.y, q.y) * (1 - S(li.y, sm.y, q.y)) * S(li.f - 0.36 * U, li.f - 0.1 * U, q.f) * ahead(q.f);
    } },
    { on: ['lipU'], top: sn.y, bottom: li.y, run(q, a) {
      q.f += a.lipU * S(sn.y, ls.y, q.y) * (1 - S(ls.y, li.y, q.y)) * S(ls.f - 0.42 * U, ls.f - 0.12 * U, q.f) * ahead(q.f);
    } },
    { on: ['chin', 'chinV'], top: chinTop, bottom: end, run(q, a) {
      const { f, y } = q;
      if (a.chin) q.f += a.chin * share('chin', a.chin) * chinW(f, y, a.chin > 0);
      if (a.chinV) q.y += a.chinV * RATIO.chinV * chinW(f, y, true);
    } },
    // Implantat i käkvinkeln: följer käkens underkant framåt och bakkanten uppåt, avtagande.
    { on: ['angleV', 'angleB'], top: go.y - 0.32 * U, bottom: go.y + slope * 0.5 * U + 0.3 * U, run(q, a) {
      const over = Math.max(0, q.f - go.f), v = q.y - go.y - slope * over * S(0, 0.08 * U, over);
      const w = S(go.f - 0.18 * U, go.f - 0.02 * U, q.f) * (1 - S(go.f + 0.03 * U, go.f + 0.46 * U, q.f)) * S(-0.32 * U, -0.02 * U, v) * (1 - S(0.03 * U, 0.29 * U, v));
      q.f -= a.angleB * RATIO.angle * w; q.y += a.angleV * RATIO.angle * w;
    } },
    { on: ['cheek'], top: lidY, bottom: ch.y + 0.32 * U, run(q, a) {
      q.f += a.cheek * RATIO.cheek * S(ch.f - 0.28 * U, ch.f - 0.02 * U, q.f) * (1 - S(ch.f + 0.02 * U, ch.f + 0.17 * U, q.f))
        * S(lidY, Math.max(ch.y, lidY + 0.05 * U), q.y) * (1 - S(ch.y + 0.03 * U, ch.y + 0.32 * U, q.y));
    } },
    { on: ['jaw'], top: ls.y - 0.08 * U, bottom: end, run(q, a) {
      q.f += a.jaw * body(q.f, q.y, a.jaw > 0) * lower(q.f, q.y) * lerp(RATIO.lowerLip, 1, S(li.y, sm.y, q.y));
    } },
    // Vridning kring framtänderna: läpparna står nästan still, hakan svänger.
    { on: ['rot'], top: ls.y - 0.08 * U, bottom: end, run(q, a) {
      const w = body(q.f, q.y, a.rot > 0) * lower(q.f, q.y), r = (a.rot * Math.PI) / 180, x = q.f - hinge.f, y = q.y - hinge.y;
      q.f += w * (x * (Math.cos(r) - 1) + y * Math.sin(r)); q.y += w * (y * (Math.cos(r) - 1) - x * Math.sin(r));
    } },
    // Näsans delar, var och en kring sin punkt. Näsbasen och näsvingens bakkant står still.
    { on: ['root'], top: n.y - 0.2 * U, bottom: rootEnd, run(q, a) {
      q.f += a.root * S(n.y - 0.2 * U, n.y, q.y) * (1 - S(n.y, rootEnd, q.y)) * S(rootF, n.f - 0.005 * U, q.f) * air(q.f);
    } },
    { on: ['hump'], top: n.y, bottom: humpEnd, run(q, a) {
      q.f += (a.hump / nf) * S(n.y, rh.y, q.y) * (1 - S(rh.y, humpEnd, q.y)) * depth(q.f, q.y);
    } },
    { on: ['supra'], top: rh.y, bottom: pn.y, run(q, a) {
      q.f += (a.supra / nf) * S(rh.y, st.y, q.y) * (1 - S(st.y, pn.y, q.y)) * depth(q.f, q.y);
    } },
    { on: ['lobe'], top: lobeTop, bottom: sn.y + 0.1 * U, run(q, a) {
      q.y += a.lobe * S(lobeTop, it.y, q.y) * (1 - S(it.y, sn.y + 0.1 * U, q.y)) * S(cm.f, it.f, q.f) * (1 - S(pn.f, pn.f + 0.15 * U, q.f));
    } },
    { on: ['colum'], top: cm.y - 0.09 * U, bottom: cm.y + 0.1 * U, run(q, a) {
      q.y += a.colum * S(cm.y - 0.09 * U, cm.y, q.y) * (1 - S(cm.y, cm.y + 0.1 * U, q.y)) * S(sn.f, cm.f, q.f) * (1 - S(cm.f, it.f + 0.03 * U, q.f));
    } },
    // Tippens höjd: tippen svänger kring näsbasen, nedre delen av näsryggen följer med.
    { on: ['tipV'], top: rh.y, bottom: ls.y, run(q, a) {
      q.y -= a.tipV * S(rh.y, pn.y, q.y) * (1 - S(sn.y, ls.y, q.y)) * S(baseF, pn.f, q.f) * air(q.f);
    } },
    // Tippens längd: näsryggen avtar jämnt mot näsroten, så att den förblir lika rak.
    { on: ['nose'], top: n.y, bottom: ls.y, run(q, a) {
      q.f += a.nose * (q.y <= pn.y ? clamp((q.y - n.y) / Math.max(pn.y - n.y, 1), 0, 1) * depth(q.f, q.y) : under(q.f, q.y));
    } },
    // Överkäken. Näsbasen följer mer än tippen, som också lyfts lite.
    { on: ['maxilla'], top: noseTop, bottom: sm.y + 0.05 * U, run(q, a) {
      const w = maxW(q.f, q.y), out = S(sn.f, pn.f, q.f), lip = S(sn.y, ls.y, q.y);
      const f = lerp(lerp(RATIO.base, RATIO.tip, out), lerp(RATIO.base, RATIO.lip, lip), S(sn.y, sn.y + 0.04 * U, q.y));
      q.y -= a.maxilla * RATIO.tipUp * w * out * (1 - S(pn.y, sn.y + 0.04 * U, q.y)); q.f += a.maxilla * f * w;
    } },
    // Överkäkens vridning, kring samma punkt som underkäkens. Går hakan framåt går näsbasen bakåt och
    // lite uppåt. Huden följer med lika stor del som när hela överkäken flyttas.
    { on: ['rotU'], top: noseTop, bottom: sm.y + 0.05 * U, run(q, a) {
      const w = maxW(q.f, q.y), r = (a.rotU * Math.PI) / 180, x = q.f - hinge.f, y = q.y - hinge.y;
      const part = w * lerp(lerp(RATIO.base, RATIO.tip, S(sn.f, pn.f, q.f)), lerp(RATIO.base, RATIO.lip, S(sn.y, ls.y, q.y)), S(sn.y, sn.y + 0.04 * U, q.y));
      q.f += part * (x * (Math.cos(r) - 1) + y * Math.sin(r)); q.y += part * (y * (Math.cos(r) - 1) - x * Math.sin(r));
    } },
  ];

  // Implantat bygger också utåt, mot kameran. Det syns bara som ljus och skugga: ytan som
  // vänds uppåt blir ljusare och den som vänds nedåt mörkare. h = A·exp(−r²/2).
  const bumps = [
    { height: (a) => 0.6 * a.cheek, f: ch.f - 0.07 * U, y: ch.y + 0.04 * U, sf: 0.1 * U, sy: 0.08 * U, edge: ch.f },
    { height: (a) => 0.45 * (a.angleV + a.angleB), f: go.f + 0.1 * U, y: go.y - 0.01 * U, sf: 0.15 * U, sy: 0.08 * U, edge: 1e9 },
  ];

  // amt i px: { [reglage]: px framåt/nedåt, rot: grader, tight: procent }
  function resolve(amt) {
    const a = { ...START, ...amt, skin: 0 };
    const active = (f) => f.on.some((k) => a[k]);
    let run = FIELDS.filter(active);
    const go1 = (f, y) => { const q = { f, y }; for (const w of run) w.run(q, a); return q; };
    // Huden har ungefär samma längd före och efter. För en flack båge är längden D + 8h²/3D,
    // så när avståndet haka–hals ökar måste buktningen h minska, och tvärtom. Slack är den
    // del av längden som elasticiteten tar upp, så att stram hud inte buktar direkt.
    const m1 = go1(me.f, me.y), c1 = go1(c.f, c.y), D1 = Math.hypot(c1.f - m1.f, c1.y - m1.y);
    const slack = 0.03 * U, length = 0.6 * (a.tight / 100) * 0.375 * Math.min(D0, 0.45 * U) * (D1 - D0);
    a.skin = clamp(Math.sqrt(Math.max(0, (sag.h + slack) ** 2 - length)) - slack - sag.h, -sag.h, 0.05 * U);
    if (Math.abs(a.skin) < 0.02) a.skin = 0;
    run = FIELDS.filter(active);
    const lit = bumps.map((b) => ({ ...b, A: b.height(a) })).filter((b) => b.A);
    return {
      any: run.length > 0,
      top: Math.min(...run.map((f) => f.top)), bottom: Math.max(...run.map((f) => f.bottom)),
      sag: Math.max(0, sag.h + a.skin + a.under),
      map(x, y) { const q = go1(dir * x, y); return { x: dir * q.f, y: q.y }; },
      gain: lit.length ? (x, y) => {
        let g = 0;
        for (const b of lit) {
          const u = (dir * x - b.f) / b.sf, v = (y - b.y) / b.sy, h = b.A * Math.exp(-(u * u + v * v) / 2) * (1 - S(b.edge - 0.02 * U, b.edge + 0.1 * U, dir * x)); // inte ut på näsan
          g += h * (0.35 * (u / b.sf) - (v / b.sy)); // ljus uppifrån och lite framifrån
        }
        return 1 + (g > 0 ? 0.34 : 0.24) * g; // skuggan mjukare, eftersom rummet också lyser underifrån
      } : null,
    };
  }
  // Vilka reglage en punkt lyder när man drar i den, och åt vilket håll: [framåt, nedåt].
  const pull = { n: { root: [1, 0] }, rh: { hump: [nf, ny] }, st: { supra: [nf, ny] }, pn: { nose: [1, 0], tipV: [0, -1] }, it: { lobe: [0, 1] }, cm: { colum: [0, 1] },
    pog: { chin: [1, 0], chinV: [0, 1] }, sm: { fold: [-1, 0] }, sub: { under: [ey, -ex] }, c: { neckB: [-1, 0], neckV: [0, -1] } };
  return { dir, U, sag: sag.h, resolve, pull };
}

export const displace = (field, amt, q) => field.resolve(amt).map(q.x, q.y);

export function morphPoints(field, amt, pts) {
  const T = field.resolve(amt), out = {};
  for (const k in pts) out[k] = T.map(pts[k].x, pts[k].y);
  return out;
}

// Förbered en bild för snabb omritning medan reglagen dras.
const STEP = 4;
export function makeMorpher(canvas, field) {
  const W = canvas.width, H = canvas.height;
  const s8 = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const octx = out.getContext('2d');
  const nx = Math.ceil((W - 1) / STEP) + 1;

  return {
    canvas: out,
    render(amt) {
      octx.clearRect(0, 0, W, H);
      octx.drawImage(canvas, 0, 0);
      const T = field.resolve(amt);
      if (!T.any) return out;
      const y0 = Math.floor(clamp(T.top - STEP, 0, H - 2)), y1 = Math.ceil(clamp(T.bottom + STEP, y0 + 1, H - 1));
      const h = y1 - y0 + 1, ny = Math.ceil((h - 1) / STEP) + 1, N = nx * ny;
      // 1. Vart varje rutnätspunkt flyttas.
      const dx = new Float32Array(N), dy = new Float32Array(N);
      for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
        const x = i * STEP, y = y0 + j * STEP, q = T.map(x, y);
        dx[k] = q.x - x; dy[k] = q.y - y;
      }
      // 2. Omvänt: varifrån varje rutnätspunkt ska hämta sin pixel. Newtons metod i rutnätet.
      const sx = new Float32Array(N), sy = new Float32Array(N), gain = new Float32Array(N).fill(1), still = new Uint8Array(N);
      for (let j = 0, k = 0; j < ny; j++) {
        let ux = 0, uy = 0;
        for (let i = 0; i < nx; i++, k++) {
          const tx = i, ty = j; // i rutnätsenheter
          for (let it = 0; it < 6; it++) {
            const gx = clamp(tx - ux / STEP, 0, nx - 1.001), gy = clamp(ty - uy / STEP, 0, ny - 1.001);
            const a = gx | 0, b = gy | 0, fx = gx - a, fy = gy - b, o = b * nx + a;
            const x00 = dx[o], x10 = dx[o + 1], x01 = dx[o + nx], x11 = dx[o + nx + 1];
            const y00 = dy[o], y10 = dy[o + 1], y01 = dy[o + nx], y11 = dy[o + nx + 1];
            const vx = lerp(lerp(x00, x10, fx), lerp(x01, x11, fx), fy), vy = lerp(lerp(y00, y10, fx), lerp(y01, y11, fx), fy);
            const ex = ux - vx, ey = uy - vy; // sökt: u = d(x − u)
            if (Math.abs(ex) + Math.abs(ey) < 0.02) break;
            const a11 = 1 + lerp(x10 - x00, x11 - x01, fy) / STEP, a12 = lerp(x01 - x00, x11 - x10, fx) / STEP;
            const a21 = lerp(y10 - y00, y11 - y01, fy) / STEP, a22 = 1 + lerp(y01 - y00, y11 - y10, fx) / STEP;
            const det = Math.max(0.1, a11 * a22 - a12 * a21);
            ux -= (a22 * ex - a12 * ey) / det; uy -= (a11 * ey - a21 * ex) / det;
          }
          const x = i * STEP - ux, y = y0 + j * STEP - uy;
          sx[k] = x; sy[k] = y;
          if (T.gain) gain[k] = T.gain(x, y);
          still[k] = Math.abs(ux) + Math.abs(uy) < 0.03 && Math.abs(gain[k] - 1) < 0.003 ? 1 : 0;
        }
      }
      // 3. Pixlarna, ruta för ruta. Orörda rutor behåller originalet exakt.
      const buf = octx.createImageData(W, h), d8 = buf.data, [red, blue] = T.warm ? [0.88, 1.08] : [1, 1]; // skuggor på hud drar åt rött
      d8.set(s8.subarray(y0 * W * 4, (y1 + 1) * W * 4));
      for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
        const k = j * nx + i;
        if (still[k] && still[k + 1] && still[k + nx] && still[k + nx + 1]) continue;
        const X1 = Math.min(STEP, W - i * STEP), Y1 = Math.min(STEP, h - j * STEP);
        for (let v = 0; v < Y1; v++) {
          const t = v / STEP;
          let x = lerp(sx[k], sx[k + nx], t), y = lerp(sy[k], sy[k + nx], t), g = lerp(gain[k], gain[k + nx], t);
          const px = (lerp(sx[k + 1], sx[k + nx + 1], t) - x) / STEP, py = (lerp(sy[k + 1], sy[k + nx + 1], t) - y) / STEP, pg = (lerp(gain[k + 1], gain[k + nx + 1], t) - g) / STEP;
          let o = ((j * STEP + v) * W + i * STEP) * 4;
          for (let u = 0; u < X1; u++, o += 4, x += px, y += py, g += pg) {
            const cx = clamp(x, 0, W - 1.001), cy = clamp(y, 0, H - 1.001), a = cx | 0, b = cy | 0, fx = cx - a, fy = cy - b;
            const p = (b * W + a) * 4, r = p + W * 4;
            const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
            d8[o] = (s8[p] * w00 + s8[p + 4] * w10 + s8[r] * w01 + s8[r + 4] * w11) * (1 + (g - 1) * red);
            d8[o + 1] = (s8[p + 1] * w00 + s8[p + 5] * w10 + s8[r + 1] * w01 + s8[r + 5] * w11) * g;
            d8[o + 2] = (s8[p + 2] * w00 + s8[p + 6] * w10 + s8[r + 2] * w01 + s8[r + 6] * w11) * (1 + (g - 1) * blue);
            d8[o + 3] = s8[p + 3] * w00 + s8[p + 7] * w10 + s8[r + 3] * w01 + s8[r + 7] * w11;
          }
        }
      }
      octx.putImageData(buf, 0, y0);
      return out;
    },
  };
}
