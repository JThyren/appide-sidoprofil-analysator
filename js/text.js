// All förklarande text om punkter, mått och frågor. Skild från koden så att den lätt kan granskas.
import { REF } from './geometry.js';
import { plain } from './overlay.js';
import { SIDE, moved, sameAmt } from './sides.js';

export const CALIB = {
  por: { name: 'Öronpunkt', help: 'Hörselgångens övre kant. Syns den inte: ta överkanten på den lilla brosktappen framför öronöppningen.' },
  or: { name: 'Ögonhålans nederkant', help: 'Benkanten rakt under pupillen. Känn efter med ett finger på dig själv och markera samma höjd i bilden.' },
};

export const POINTS = {
  n: { name: 'Näsrot', help: 'Den djupaste punkten i svackan mellan pannan och näsryggen.' },
  rh: { name: 'Näsrygg', help: 'Där näsryggen buktar mest, ungefär mitt på. Har du en puckel sitter punkten på den.' },
  st: { name: 'Ovanför tippen', help: 'Den lilla svackan eller övergången på näsryggen, strax innan tippen rundar av.' },
  pn: { name: 'Nästipp', help: 'Näsans främsta punkt.' },
  it: { name: 'Under tippen', help: 'Där tippen rundar av nedåt, mellan nästippen och näspelaren.' },
  cm: { name: 'Näspelare', help: 'Mitt på näsans undersida, mellan tippen och näsbasen. Den ger nasolabialvinkeln rätt riktning.' },
  sn: { name: 'Näsbas', help: 'Hörnet där näsans undersida möter överläppen.' },
  al: { name: 'Näsvingens bakkant', help: 'Vecket där näsvingen möter kinden. Allt bakom punkten står still när du ändrar näsan.' },
  ls: { name: 'Överläpp', help: 'Överläppens främsta punkt.' },
  li: { name: 'Underläpp', help: 'Underläppens främsta punkt.' },
  sm: { name: 'Hakveck', help: 'Den djupaste punkten i vecket under underläppen.' },
  pog: { name: 'Haktipp', help: 'Hakans främsta punkt.' },
  co: { name: 'Hornhinna', help: 'Ögats främre yta sedd från sidan. Inte ögonfransarna eller ögonlocket.' },
  ch: { name: 'Kindens framkant', help: 'Kindens mest framträdande punkt rakt nedanför ögat, vid ögonhålans nederkant.' },
  me: { name: 'Hakans underkant', help: 'Där hakan rundar av och undersidan börjar. Används när du testar förändringar.' },
  sub: { name: 'Under hakan', help: 'Mitt på huden mellan hakans underkant och halsvinkeln. Där huden hänger mest, om den gör det.' },
  c: { name: 'Halsvinkel', help: 'Det djupaste hörnet där huden under hakan möter halsen. Är övergången rundad: ta mitten av rundningen.' },
  nk: { name: 'Halsens framkant', help: 'Framsidan av halsen, ett par centimeter nedanför halsvinkeln. Halsen bakom punkten står still när du flyttar underkäken.' },
  go: { name: 'Käkvinkel', help: 'Hörnet där käkens bakkant möter underkanten, nedanför örat. Bit ihop och känn efter med ett finger på dig själv. Används när du testar förändringar.' },
};

export const EYE_POINTS = {
  por: CALIB.por, or: CALIB.or,
  iris: { name: 'Iris nederkant', help: 'Den lägsta synliga punkten på den färgade delen av ögat.' },
  lid: { name: 'Undre ögonlockets kant', help: 'Ögonlockets kant rakt under iris. Syns ingen ögonvita däremellan sätter du punkten på samma ställe som irispunkten.' },
};
export const EYE_SHOTS = {
  relaxed: { name: 'Avslappnad', help: 'Stå som du brukar och rätta inte till hållningen. Titta på en punkt i ögonhöjd. Fota från sidan med kameran rak.' },
  level: { name: 'Rakt i ögonhöjd', help: 'Titta på samma punkt, men räta upp huvudet så att öronöppningen och ögonhålans nederkant hamnar i samma höjd. Samma avstånd och ljus.' },
};

const dec = (x) => x.toFixed(1).replace('.', ',');
// Resultatet av jämförelsen. card: true om det hör hemma på konsultationskortet.
export function scleraText(e, vector) {
  if (!e || e.kind === 'missing') return null;
  const { relaxed: a, level: b } = e, nums = `${dec(a.show)} mm avslappnad, ${dec(b.show)} mm med rak skalle`;
  if (e.kind === 'notlevel') return { lead: `Skallen lutar ${plain(b.pitch)}° i den raka bilden. Ta om den.`, body: 'Öronpunkten och ögonhålans nederkant behöver ligga nästan i samma höjd, annars går bilderna inte att jämföra.', card: false };
  if (e.kind === 'unclear') return { lead: 'Skillnaden är för liten för att avgöra.', body: `Undervita: ${nums}. Osäkerheten är minst ±${dec(Math.max(a.err, b.err))} mm. En skarpare bild kan hjälpa.`, card: false };
  if (e.kind === 'none') return { lead: 'Ingen tydlig undervita i någon av bilderna.', body: `Undervita: ${nums}.`, card: false };
  if (e.kind === 'posture') return { lead: 'Undervitan verkar bero på hållningen.', body: `Undervita: ${nums}. Huvudet lutar ${plain(e.tilt)}° mer nedåt i den avslappnade bilden. Då vrids ögat uppåt för att hålla blicken rak, och vitan under iris syns. Samma lutning får hakan att se mer tillbakadragen ut.`, card: true };
  if (e.kind === 'gaze') return { lead: 'Undervitan syns bara i den avslappnade bilden, men huvudlutningen förklarar det inte.', body: `Undervita: ${nums}. Huvudet lutar ungefär lika i båda. Kontrollera att du tittade på samma punkt i ögonhöjd och var lika avslappnad i ansiktet.`, card: false };
  const link = vector === 'negative' ? 'Det stämmer med din negativa orbital vector: ögonlocket kan ha mindre stöd av kinden.'
    : vector === 'unknown' ? 'Sätt punkterna för hornhinnan och kinden för att se om det hänger ihop med orbital vector.'
      : 'Din orbital vector är inte negativ, så det kan ha andra orsaker, till exempel ögonlockets spänst eller ögats form.';
  return { lead: 'Undervitan finns kvar när skallen är rak.', body: `Undervita: ${nums}.${e.adds ? ' Hållningen gör den tydligare men förklarar den inte helt.' : ''} ${link}`, card: true };
}

export const GROUPS = {
  bl: 'Barcelona Line', tvl: 'TVL', eline: 'E-line', nla: 'Nasolabialvinkel', vector: 'Orbital vector',
};

const ROW = {
  blSn: 'Näsbas', blLs: 'Överläpp', blPog: 'Haktipp',
  tvlLs: 'Överläpp', tvlLi: 'Underläpp', tvlPog: 'Haktipp',
  eLs: 'Överläpp', eLi: 'Underläpp', nla: 'Vinkel', vector: 'Kind mot hornhinna',
};

// Måtten med linjen utskriven, för tabeller där båda sidorna visas.
export const FULL = {
  nose: 'Näsans längd från näsbasen', blPog: 'Hakan mot Barcelona Line', tvlLs: 'Överläppen mot TVL', tvlLi: 'Underläppen mot TVL', tvlPog: 'Hakan mot TVL',
  eLi: 'Underläppen mot E-line', nla: 'Nasolabialvinkel', vector: 'Kinden mot hornhinnan',
  tip: 'Nästippen från näsroten', gonial: 'Käkvinkel (gonial)', throat: 'Hakans underkant till halsen', neck: 'Vinkel under hakan',
};
// Linjer som går att lägga på medan reglagen dras, och måtten som hör till var och en.
export const LINE_KEYS = { bl: ['blLs', 'blPog'], tvl: ['nose', 'tvlLs', 'tvlLi', 'tvlPog'], eline: ['nose', 'eLs', 'eLi'], nla: ['nla'], vector: ['vector'] };
export const lineLabel = (k) => ({ blLs: 'Överläppen mot Barcelona Line', eLs: 'Överläppen mot E-line' })[k] || FULL[k];

// ---------- Så läses linjerna ----------

export const REF_KEYS = { bl: ['blLs', 'blPog'], tvl: ['tvlLs', 'tvlLi', 'tvlPog'], eline: ['eLs', 'eLi'], nla: ['nla'], vector: ['vector'] };
export const REF_NAMES = ROW;
const mm = (a, b) => (a === b ? a : `${a}–${b}`);
// Riktvärdet i ord, så att minus inte går att missförstå.
export function refWords(key) {
  if (!REF[key]) return '';
  const [lo, hi] = REF[key];
  if (key === 'nla') return `${lo}–${hi}°`;
  if (key === 'nose') return `${lo}–${hi} mm`;
  return hi <= 0 ? `${mm(-hi, -lo)} mm bakom linjen` : lo >= 0 ? `${mm(lo, hi)} mm framför linjen` : `från ${-lo} mm bakom till ${hi} mm framför linjen`;
}
export const valueWords = (key, v) => (key === 'nla' ? `${plain(v)}°` : key === 'nose' ? `${plain(v)} mm` : !Math.round(v) ? 'på linjen' : `${plain(v)} mm ${v < 0 ? 'bakom' : 'framför'}`);
// lead: det som oftast missförstås.
export const LINE_INFO = {
  bl: {
    lead: 'Linjen visar om käkarna ligger långt fram eller bak. Läpparna ska inte ligga på den.',
    text: [
      'Lodlinje från näsroten. Den är framtagen för överkäkens framtänder, som inte syns på ett foto. I en studie från 2023 fick profiler med tänderna 0–4 mm framför linjen bäst betyg. Läpparna ligger framför tänderna, så de hamnar normalt en bit framför linjen.',
      'För hakan finns bara en äldre tumregel: på linjen eller strax bakom.',
    ],
  },
  tvl: {
    lead: 'Överläppen ligger normalt framför linjen, underläppen nära den och hakan på eller strax bakom.',
    text: [
      'Lodlinje genom näsbasen. Det är bara näsbasen som ska ligga på linjen.',
      'Ligger överkäken långt bak följer linjen med bakåt. Då kan en tillbakadragen haka se normal ut.',
    ],
  },
  eline: {
    lead: 'Läpparna ligger normalt bakom linjen. Målet är inte att de ska nudda den.',
    text: [
      'Linje från nästippen till haktippen. Överläppen ligger oftast längre bakom linjen än underläppen.',
      'Linjen flyttas när näsan eller hakan ändras. Med en kortare näsa eller en haka längre bak hamnar läpparna närmare linjen, fast de själva inte har rört sig.',
      'I många grupper är det vanligt att läpparna når fram till linjen eller ligger framför den.',
    ],
  },
  nla: {
    lead: 'Det här är en vinkel, inte en linje att nå fram till.',
    text: ['Vinkeln mellan näsans undersida och överläppen. Den blir större om nästippen pekar mer uppåt eller om överläppen ligger längre bak, och mindre om det är tvärtom.'],
  },
  vector: {
    lead: 'Linjen visar om kinden under ögat ligger framför eller bakom ögat.',
    text: ['Lodlinje genom hornhinnan. Ligger kinden framför kallas det positiv vektor, i linje neutral och bakom negativ. Det finns inget riktvärde i millimeter.', 'En negativ vektor är inte ett fel i sig. Den kan bero på kinden, men också på att ögat är framträdande.'],
  },
};
export const REF_NOTE = 'Riktvärdena är genomsnitt från små grupper vuxna med vit bakgrund, inte mål att träffa. Att ligga utanför är inte ett fel.';

export const DIFF_KEYS = ['blPog', 'tvlLs', 'tvlLi', 'tvlPog', 'nla', 'vector'];
export const CHANGE_KEYS = ['blPog', 'tvlLs', 'eLi', 'nla'];
// Mått som bara tas med när reglagen har ändrat dem. list: [{ from, after }], måtten före och efter.
const EXTRA_KEYS = ['nose', 'tip', 'vector', 'gonial', 'throat', 'neck'];
export const changeKeys = (list) => [...CHANGE_KEYS, ...EXTRA_KEYS.filter((k) => list.some((s) => k in s.from && Math.round(s.from[k]) !== Math.round(s.after[k])))];

const verdict = (key, c) => {
  if (!c) return '';
  if (c === 'in') return 'inom riktvärdet';
  if (c === 'edge') return 'gränsfall';
  if (key === 'nla') return c === 'low' ? 'mindre än riktvärdet' : 'större än riktvärdet';
  return c === 'low' ? 'längre bak än riktvärdet' : 'längre fram än riktvärdet';
};

const place = (v, err, what, line) => (Math.abs(v) <= Math.max(1, err)
  ? `${what} ligger ungefär på ${line}.`
  : `${what} ligger cirka ${plain(v)} mm ${v < 0 ? 'bakom' : 'framför'} ${line}.`);

// Returnerar { lead, about, rows, warn[], notes[] } för en linje.
export function explain(group, a) {
  const { v, err, cmp } = a;
  const row = (k) => ({ key: k, label: ROW[k], value: v[k], err: err[k], ref: REF[k] || null, cmp: cmp[k], verdict: verdict(k, cmp[k]), unit: k === 'nla' ? '°' : ' mm' });
  const neg = a.vector === 'negative';

  if (group === 'bl') return {
    lead: place(v.blPog, err.blPog, 'Hakan', 'linjen från näsroten'),
    about: 'Lodlinje från näsroten. Visar hur käkarna ligger i förhållande till övre ansiktet.',
    rows: ['blSn', 'blLs', 'blPog'].map(row),
    warn: neg ? ['Din orbital vector är negativ. Då kan hela mellanansiktet ligga långt bak, och linjen från näsroten räcker inte för att bedöma käkarna. Be om en bedömning av överkäken för sig.'] : [],
    notes: [
      'Linjen är framtagen för överkäkens framtänder. I valideringsstudien från 2023 fick profiler med tänderna 0–4 mm framför linjen bäst betyg. Tänderna syns inte på ett foto, så här ser du bara mjukdelarna.',
      'För hakan finns en äldre tumregel med samma linje: hakan på linjen eller strax bakom.',
    ],
  };

  if (group === 'tvl') return {
    lead: cmp.tvlPog === 'in' ? 'Hakan ligger inom riktvärdet i förhållande till näsbasen.'
      : cmp.tvlPog === 'edge' ? 'Hakan ligger nära gränsen för riktvärdet. Osäkerheten är för stor för att säga mer.'
        : `Hakan ligger ${cmp.tvlPog === 'low' ? 'längre bak' : 'längre fram'} än riktvärdet i förhållande till näsbasen.`,
    about: 'Lodlinje från näsbasen. Visar läppstöd och hakans läge under näsan.',
    rows: ['tvlLs', 'tvlLi', 'tvlPog'].map(row),
    warn: neg ? ['Ligger överkäken långt bak följer näsbasen och den här linjen med. Då kan en tillbakadragen haka se normal ut. Din negativa orbital vector gör det värt att kontrollera.'] : [],
    notes: ['Läpparnas läge beror på tändernas lutning, läpparnas tjocklek och om du var avslappnad. Fotot kan inte skilja dem åt. Det kräver en sidoröntgen.'],
  };

  if (group === 'eline') {
    const warn = [];
    if (a.eBiasNose) warn.push(`Näsan sticker ut cirka ${plain(v.nose)} mm från näsbasen, mer än riktvärdet ${REF.nose[0]}–${REF.nose[1]} mm. Det för linjen framåt, så läpparna ser mer tillbakadragna ut än de är.`);
    if (a.eBiasNoseSmall) warn.push(`Näsan sticker ut cirka ${plain(v.nose)} mm från näsbasen, mindre än riktvärdet ${REF.nose[0]}–${REF.nose[1]} mm. Det för linjen bakåt, så läpparna ser mer framträdande ut än de är.`);
    if (a.eBiasChin === 'back') warn.push('Hakan ligger långt bak. Då lutar linjen bakåt nedtill och läpparna ser mer framträdande ut.');
    if (a.eBiasChin === 'front') warn.push('Hakan ligger långt fram. Då lutar linjen framåt nedtill och läpparna ser mer tillbakadragna ut.');
    if (a.eBiasLips) warn.push('Läpparna ligger långt fram från näsbasen räknat. Avståndet till E-line kan då bero på utåtlutande tänder snarare än på näsa och haka.');
    return {
      lead: place(v.eLi, err.eLi, 'Underläppen', 'linjen mellan nästipp och haktipp'),
      about: 'Linje från nästipp till haktipp. Visar läpparna i förhållande till näsa och haka.',
      rows: ['eLs', 'eLi'].map(row),
      warn,
      notes: ['Riktvärdena kommer från vita vuxna. I många andra grupper är det vanligt att läpparna ligger närmare eller framför linjen, och avståndet ökar under tonåren när näsan växer.'],
    };
  }

  if (group === 'nla') return {
    lead: `Vinkeln är cirka ${plain(v.nla)}°, ${cmp.nla === 'edge' ? 'nära gränsen för riktvärdet' : verdict('nla', cmp.nla)}.`,
    about: 'Vinkeln mellan näsans undersida och överläppen.',
    rows: [row('nla')],
    warn: [],
    notes: ['En stor vinkel kan bero på en uppåtriktad nästipp eller på litet läppstöd, en liten vinkel på det omvända. Titta på TVL för att se om det är läppen som avviker.'],
  };

  if (a.vector === 'unknown') return {
    lead: 'Sätt punkterna för hornhinnan och kinden först.',
    about: 'Lodlinje genom hornhinnan. Visar om kinden under ögat ligger framför eller bakom ögat.',
    rows: [], warn: [], todo: 'co',
    notes: ['De två punkterna ligger inne i ansiktet och går inte att hitta automatiskt. Vektorn påverkar hur Barcelona Line och TVL ska läsas, så den är värd att ta med.'],
  };

  return {
    lead: a.vector === 'negative' ? `Kinden ligger cirka ${plain(v.vector)} mm bakom hornhinnan: negativ vektor.`
      : a.vector === 'positive' ? `Kinden ligger cirka ${plain(v.vector)} mm framför hornhinnan: positiv vektor.`
        : 'Kinden och hornhinnan ligger ungefär i linje: neutral vektor.',
    about: 'Lodlinje genom hornhinnan. Visar om kinden under ögat ligger framför eller bakom ögat.',
    rows: [row('vector')],
    warn: neg ? ['En negativ vektor kan betyda att mellanansiktet ligger långt bak, men också att ögat är framträdande. Läs därför Barcelona Line och TVL med försiktighet.'] : [],
    notes: ['Både hornhinnan och kinden ligger inne i bilden och är svåra att hitta automatiskt. Kontrollera de två punkterna extra noga.'],
  };
}

// Steget Testa. Reglagens gränser ligger i CONTROLS och andelarna i RATIO, båda i morph.js.
// need: punkter som måste sitta rätt för att gruppen ska stämma.
export const MORPH_TABS = {
  nose: {
    name: 'Näsa', need: ['al', 'rh', 'st', 'it'],
    sliders: {
      nose: ['Näsans längd framåt', 'Kortare', 'Längre', ''],
      tipV: ['Nästippens höjd', 'Lägre', 'Högre', 'Tippen svänger kring näsbasen.'],
      hump: ['Näsryggen', 'Plattare', 'Mer puckel', ''],
      supra: ['Ovanför tippen', 'Mer svacka', 'Fylligare', ''],
      lobe: ['Under tippen', 'Plattare', 'Rundare', ''],
      colum: ['Näspelaren', 'Högre upp', 'Längre ned', ''],
      root: ['Näsroten', 'Djupare', 'Högre', 'Barcelona Line börjar i näsroten, så linjen flyttas med.'],
    },
    notes: ['Du kan också dra direkt i de större punkterna i bilden. Tryck på Närbild först, så är det lättare att träffa rätt.', 'Reglagen visar hur huden flyttas, inte vad en operation kan ge. Näsans bredd och näsborrarna framifrån syns inte från sidan.'],
  },
  upper: {
    name: 'Överkäke',
    sliders: {
      maxilla: ['Hela överkäken', 'Bakåt', 'Framåt', 'Näsan följer med: näsbasen drygt halva vägen, tippen ungefär en tredjedel och lite uppåt.'],
      rotU: ['Överkäkens vridning', 'Medurs', 'Moturs', 'Moturs: näsbasen går lite bakåt medan hakan går framåt. Vridningen sker kring framtänderna.'],
      lipU: ['Överläpp och framtänder', 'Bakåt', 'Framåt', 'Bara läppen. Näsan står still.'],
    },
    notes: ['Näsan blir också ofta bredare när överkäken flyttas fram. Det syns inte från sidan.'],
  },
  lower: {
    name: 'Underkäke', need: ['me', 'c', 'nk'],
    sliders: {
      jaw: ['Hela underkäken', 'Bakåt', 'Framåt', 'Hakan följer käken helt, underläppen ungefär till hälften. Käkvinkeln, halsen och överläppen står still.'],
      rot: ['Underkäkens vridning', 'Medurs', 'Moturs', 'Moturs för hakan framåt och medurs för den bakåt, räknat med ansiktet vänt åt höger. Käken vrids kring framtänderna, så läpparna står nästan still.'],
      lipL: ['Underläpp och framtänder', 'Bakåt', 'Framåt', 'Bara läppen. Hakan står still.'],
    },
    notes: ['Blir vinkeln under hakan för rundad eller för skarp? Rätta den under Haka och hals.', 'Flyttas bara underkäken ändras bettet. En riktig plan utgår från hur tänderna ska mötas.'],
  },
  chin: {
    name: 'Haka och hals', need: ['me', 'c', 'sub', 'nk'],
    sliders: {
      chin: ['Bara hakan', 'Bakåt', 'Framåt', 'Läpparna och bettet påverkas inte.'],
      chinV: ['Hakans höjd', 'Kortare', 'Längre', ''],
      neckB: ['Halsvinkeln bakåt', 'Framåt', 'Bakåt', 'Drar vinkeln mellan haka och hals bakåt. Använd den om underkäken har dragit med sig halsen.'],
      neckV: ['Halsvinkelns höjd', 'Lägre', 'Högre', ''],
      under: ['Huden under hakan', 'Stramare', 'Fylligare', ''],
      fold: ['Hakveckets djup', 'Grundare', 'Djupare', ''],
      tight: ['Hur lätt huden stramas', 'Lite', 'Mycket', 'Gäller när hakan flyttas. Hud, fett och ålder gör att det skiljer mycket mellan personer.'],
    },
    notes: ['Du kan också dra direkt i de större punkterna i bilden: haktipp, hakveck, under hakan och halsvinkel. Tryck på Närbild för att se hela halsen.', 'Flyttas hakan framåt sträcks huden mellan haka och hals. Flyttas den bakåt blir huden lösare. Hur skarp vinkeln blir skiljer mycket mellan personer.'],
  },
  implants: {
    name: 'Implantat', need: ['co', 'ch', 'me', 'go'],
    sliders: {
      cheek: ['Infraorbitalt implantat', 'Inget', 'Tjockare', 'Bygger fram kindbenet under ögat.'],
      angleV: ['Käkvinkeln nedåt', 'Inget', 'Längre ned', 'Sänker käkvinkeln, så att vinkeln blir mindre öppen.'],
      angleB: ['Käkvinkeln bakåt', 'Inget', 'Längre bak', ''],
    },
    notes: ['Käkimplantat gör oftast ansiktet bredare också. Från sidan syns det bara som ljus och skugga, så be om en bild framifrån.', 'Ett infraorbitalt implantat kan ge det undre ögonlocket mer stöd. Bilden visar inte det.'],
  },
};
export const MORPH_ROWS = {
  nose: ['nose', 'tip', 'hump', 'nla', 'eLi'],
  upper: ['tip', 'blSn', 'tvlLs', 'nla'],
  lower: ['blPog', 'tvlPog', 'eLi', 'neck', 'throat', 'sag'],
  chin: ['blPog', 'eLi', 'fold', 'neck', 'throat', 'sag'],
  implants: ['vector', 'gonial'],
};
export const MORPH_LABELS = {
  nose: 'Näsans längd från näsbasen', tip: 'Nästippen från näsroten', hump: 'Näsryggens buktning', blSn: 'Näsbasen mot Barcelona Line', tvlLs: 'Överläppen mot TVL', nla: 'Nasolabialvinkel',
  blPog: 'Hakan mot Barcelona Line', tvlPog: 'Hakan mot TVL', eLi: 'Underläppen mot E-line', fold: 'Hakveckets djup',
  throat: 'Hakans underkant till halsen', neck: 'Vinkel under hakan', sag: 'Buktning under hakan', vector: 'Kinden mot hornhinnan', gonial: 'Käkvinkel (gonial)',
};
// Reglagens namn i tabeller, där rubriken i fliken inte syns.
export const MORPH_SHORT = {
  nose: 'Näsans längd', tipV: 'Nästippens höjd', hump: 'Näsrygg', supra: 'Ovanför nästippen', lobe: 'Under nästippen', colum: 'Näspelare', root: 'Näsrot', maxilla: 'Överkäke', lipU: 'Överläpp', jaw: 'Underkäke', rotU: 'Överkäkens vridning', rot: 'Underkäkens vridning', lipL: 'Underläpp', chin: 'Haka', chinV: 'Hakans höjd', fold: 'Hakveckets djup', neckB: 'Halsvinkel bakåt', neckV: 'Halsvinkelns höjd', under: 'Huden under hakan',
  cheek: 'Infraorbitalt implantat', angleV: 'Käkvinkel nedåt', angleB: 'Käkvinkel bakåt',
};

export function posture(a) {
  const p = Math.abs(a.pitch);
  if (p < 2) return 'Skallen var nästan vågrät i originalbilden.';
  const shift = Math.abs(a.postureShift);
  return `Huvudet lutade ${plain(p)}° ${a.pitch > 0 ? 'bakåt' : 'framåt'} i originalbilden. Utan vågrätning hade hakan sett ut att ligga ${plain(shift)} mm längre ${a.postureShift > 0 ? 'fram' : 'bak'}.${a.levelKnown ? '' : ' Det gäller om kameran hölls rakt.'}`;
}

// Skillnaden mellan originalbilderna. diffs från diffSides().
export function sidesText(diffs) {
  const clear = diffs.filter((d) => d.clear);
  if (!clear.length) return 'Ingen skillnad mellan sidorna är större än osäkerheten.';
  const list = clear.map((d) => {
    const s = SIDE[d.diff > 0 ? 'right' : 'left'].low;
    return `${FULL[d.key].toLowerCase().replace('barcelona line', 'Barcelona Line').replace('tvl', 'TVL')} (${plain(d.diff)}${d.key === 'nla' ? '° större' : ' mm längre fram'} på ${s} sida)`;
  });
  return `Större skillnad än osäkerheten: ${list.join(', ')}.`;
}
export const SIDES_NOTE = 'I en ren sidobild är konturen från panna till haka densamma från båda håll. Skiljer den sig åt beror det ofta på att huvudet var vridet eller lutat olika. Kinden och ögat kan däremot skilja sig på riktigt. Sneda käkar syns bäst rakt framifrån.';

// list: [{ side, amt }] för de sidor som har en bild.
export function changesText(list) {
  const hit = list.filter((s) => moved(s.amt));
  if (!hit.length) return { lead: 'Du har inte ändrat något än.', body: '' };
  if (list.length === 1) return { lead: `Dina ändringar på ${SIDE[list[0].side].low} sida.`, body: '' };
  if (hit.length === 1) return { lead: `Du har bara ändrat ${SIDE[hit[0].side].low} sida.`, body: '' };
  if (sameAmt(list[0].amt, list[1].amt)) return { lead: 'Du har gjort samma ändringar på båda sidorna.', body: '' };
  const [a, b] = list, uneven = ['maxilla', 'jaw', 'rot', 'rotU'].some((k) => a.amt[k] !== b.amt[k]);
  return { lead: 'Du har ändrat sidorna olika mycket.', body: !uneven ? (['lipU', 'lipL', 'chin', 'chinV', 'fold', 'neckB', 'neckV', 'under', ...Object.keys(MORPH_TABS.nose.sliders)].some((k) => a.amt[k] !== b.amt[k]) ? 'Näsa, läppar, haka och hals ligger mitt i ansiktet, så i verkligheten ändras de lika mycket sett från båda hållen.' : '') : 'Varje käke flyttas som ett stycke. Olika mycket på höger och vänster sida motsvarar att den vrids, och det måste planeras framifrån och med röntgen.' };
}

// ---------- 3D ----------

export const MARKS3 = {
  por: { name: 'Öronpunkt', help: 'Hörselgångens övre kant. Syns den inte: ta överkanten på den lilla brosktappen framför öronöppningen.' },
  or: { name: 'Ögonhålans nederkant', help: 'Benkanten rakt under pupillen. Känn efter med ett finger på dig själv och markera samma höjd.' },
  co: { name: 'Hornhinna', help: 'Ögats främsta punkt, mitt på pupillen. Ögon blir ofta ojämna i en skanning, så ta en punkt på ögonlocket bredvid om ytan ser trasig ut.' },
  ch: { name: 'Under ögat', help: 'Kindens mest framträdande punkt rakt nedanför ögat, vid ögonhålans nederkant.' },
  zy: { name: 'Kindben', help: 'Där kindbenet sticker ut mest, snett nedanför ögats yttre hörn.' },
  go: { name: 'Käkvinkel', help: 'Hörnet där käkens nederkant svänger upp mot örat. Bit ihop och känn efter på dig själv.' },
  n: { name: 'Näsrot', help: 'Den djupaste punkten i svackan mellan pannan och näsryggen.' },
  pn: { name: 'Nästipp', help: 'Näsans främsta punkt.' },
  sn: { name: 'Näsbas', help: 'Hörnet där näsans undersida möter överläppen.' },
  ls: { name: 'Överläpp', help: 'Överläppens främsta punkt.' },
  li: { name: 'Underläpp', help: 'Underläppens främsta punkt.' },
  sm: { name: 'Hakveck', help: 'Den djupaste punkten i vecket under underläppen.' },
  pog: { name: 'Haktipp', help: 'Hakans främsta punkt, mitt på hakan även om den sitter lite åt sidan.' },
};
export const SLIDERS3 = {
  cheek: ['Kindben', 'Plattare', 'Mer framträdande'],
  under: ['Under ögat', 'Bakåt', 'Framåt'],
  angle: ['Käkvinkel', 'Smalare', 'Bredare'],
  nose: ['Näsans längd framåt', 'Kortare', 'Längre'],
  jaw: ['Underkäke och haka', 'Bakåt', 'Framåt'],
  shift: ['Underkäken i sidled', 'Åt höger', 'Åt vänster'],
  upper: ['Överläpp och tandlutning', 'Bakåt', 'Framåt'],
  fold: ['Hakveckets djup', 'Grundare', 'Djupare'],
};
export const MEASURES3 = {
  nose: 'Näsans längd från näsbasen', blPog: 'Hakan mot Barcelona Line', tvlLs: 'Överläppen mot TVL', eLi: 'Underläppen mot E-line', chin: 'Hakan mot mittlinjen',
  vectorR: 'Kinden mot hornhinnan, höger', vectorL: 'Kinden mot hornhinnan, vänster', zyW: 'Bredd över kindbenen', goW: 'Bredd över käkvinklarna',
};
export const ASYM3 = {
  chin: { name: 'Hakan från mittlinjen' }, zy: { name: 'Kindbenen', part: 'kindbenet' }, ch: { name: 'Under ögonen', part: 'kinden under ögat' }, go: { name: 'Käkvinklarna', part: 'käkvinkeln' },
};
const and = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} och ${list.at(-1)}` : list[0]);
// rows: [{ key, value, err, clear }]. value > 0: hakan åt vänster, annars höger sida mer framträdande.
export function asymText(rows) {
  const hit = rows.filter((r) => r.clear), body = 'Mittlinjen räknas ut från pannan, ögonen och näsroten. Käken räknas inte in, så en sned haka syns som en avvikelse.';
  if (!hit.length) return { lead: 'Ingen skillnad mellan sidorna är större än osäkerheten.', body };
  const chin = hit.find((r) => r.key === 'chin'), parts = hit.filter((r) => r.key !== 'chin').map((r) => `${ASYM3[r.key].part} sticker ut ${plain(r.value)} mm mer på ${r.value > 0 ? 'höger' : 'vänster'} sida`);
  const all = [...(chin ? [`hakan ligger ${plain(chin.value)} mm åt ${chin.value > 0 ? 'vänster' : 'höger'}`] : []), ...parts], t = and(all);
  return { lead: `${t[0].toUpperCase()}${t.slice(1)}.`, body };
}

export const CONTEXT = {
  asym: 'Tycker att ansiktets sidor är olika',
  grow: 'Jag växer fortfarande',
  bite: 'Besvär med bettet',
  tmj: 'Ont eller knäppningar i käken',
  breath: 'Andas med munnen eller sover dåligt',
  prev: 'Har haft tandställning',
  worry: 'Tänker mycket på mitt utseende',
};

// Frågor utifrån mätningen och det användaren själv kryssat i. Viktigast först.
// list: [{ side, a }] för de sidor som har en bild. diffs: från diffSides(), eller tomt.
// scan: { asym } om det finns en 3D-skanning.
export function questions(list, ctx, diffs = [], scan = null) {
  const q = [], add = (id, text) => q.push({ id, text });
  // En fråga per ämne. Gäller den bara ena sidan står det efteråt.
  const each = (id, fn) => {
    const hits = list.map((s) => ({ side: s.side, text: fn(s.a, s.a.v, s.a.cmp) })).filter((h) => h.text);
    if (hits.length) add(id, hits[0].text + (hits.length < list.length ? ` (Gäller ${SIDE[hits[0].side].low} sida.)` : ''));
  };
  each('posture', (a) => a.postureMatters && `På mitt foto lutade huvudet ${plain(a.pitch)}° ${a.pitch > 0 ? 'bakåt' : 'framåt'}. Kan jag ha vant mig vid den hållningen på grund av käkarna eller andningen?`);
  const uneven = diffs.some((d) => d.clear);
  if (ctx.asym || uneven || scan?.asym) add('asym', `${ctx.asym ? 'Jag tycker att ansiktets sidor är olika.' : scan?.asym ? 'I min 3D-skanning skiljer sig höger och vänster sida åt.' : 'Måtten skiljer sig mellan höger och vänster sida på mina foton.'} Kan ni mäta asymmetrin framifrån och på röntgen, och påverkar den vilken behandling som passar?`);
  each('vector', (a) => a.vector === 'negative' && 'Fotot antyder att mellanansiktet kan ligga långt bak. Behöver överkäken bedömas för sig, och hur görs det?');
  each('sclera', (a) => (a.eye?.kind === 'posture' ? 'Ögonvitan under iris syns bara när jag lutar huvudet nedåt. Hur skiljer ni på hållning och mellanansiktets form när ni bedömer mig?'
    : a.eye?.kind !== 'persists' ? '' : a.vector === 'negative' ? 'Ögonvita syns under iris även med rak skalle. Kan det hänga ihop med att mellanansiktet ligger långt bak, eller bör en ögonläkare titta på det?' : 'Ögonvita syns under iris även med rak skalle. Vad kan det bero på, och bör en ögonläkare titta på det?'));
  each('chin', (a, v, cmp) => (cmp.tvlPog === 'low' ? 'Hakan hamnar längre bak än riktvärdet. Beror det på underkäkens längd, på hakan i sig eller på att käken är roterad bakåt?'
    : cmp.tvlPog === 'high' ? 'Hakan hamnar längre fram än riktvärdet. Beror det på underkäken, eller på att överkäken ligger långt bak?' : ''));
  each('lips', (a, v, cmp) => (cmp.tvlLs === 'high' || cmp.tvlLi === 'high' ? 'Läpparna ligger långt fram. Hur mycket beror på tändernas lutning, och vad händer med läpparna om tänderna flyttas?'
    : cmp.tvlLs === 'low' ? 'Överläppen ligger långt bak. Kan en behandling som drar in framtänderna minska läppstödet ytterligare?' : ''));
  each('nla', (a, v, cmp) => (cmp.nla === 'low' || cmp.nla === 'high') && `Nasolabialvinkeln är cirka ${plain(v.nla)}°. Är det näsan eller överläppen som ger den vinkeln?`);
  each('eline', (a) => (a.eBiasNose || a.eBiasNoseSmall) && 'E-line påverkas av näsans storlek. Vilken analys använder ni för läpparna i mitt fall?');
  if (ctx.bite) add('bite', 'Hur hänger mina besvär med bettet ihop med profilen? Går det att behandla det ena utan det andra?');
  if (ctx.tmj) add('tmj', 'Jag har besvär från käklederna. Hur påverkar det vilka behandlingar som passar?');
  if (ctx.breath) add('breath', 'Jag andas med munnen eller sover dåligt. Bör det utredas innan ni planerar något för käkarna?');
  if (ctx.grow) add('grow', 'Jag växer fortfarande. Hur påverkar det när en behandling är lämplig, och kan profilen ändras av sig själv?');
  if (ctx.prev) add('prev', 'Jag har haft tandställning. Har den påverkat läpparnas läge, och vad går att göra nu?');
  if (ctx.worry) add('worry', 'Utseendet tar mycket av min tid och energi. Vad kan en behandling rimligen ändra, och vilket stöd finns vid sidan av?');
  if (scan) add('scan', 'Planerar ni i 3D? Kan min skanning vara till hjälp, eller gör ni en egen?');
  add('nhp', 'Hur ser min profil ut när ni mäter i naturlig huvudhållning och med röntgen, jämfört med det här kortet?');
  add('options', 'Vilka alternativ finns, inklusive att inte göra något, och vilka är riskerna med varje?');
  return q;
}

export const SOURCES = [
  'TVL och nasolabialvinkel: Arnett m.fl., Am J Orthod Dentofacial Orthop 1999 (46 vita modeller).',
  'Barcelona Line: Hernández-Alfaro m.fl., Br J Oral Maxillofac Surg 2023.',
  'E-line: Ricketts. Orbital vector: Jelks och Jelks. Huvudhållning: Madsen m.fl., Eur J Orthod 2008.',
];

// ---------- Framifrån ----------

export const FRONT_POINTS = {
  eR: { name: 'Höger pupill', help: 'Mitt i pupillen. Din högra sida är till vänster i bilden.' },
  eL: { name: 'Vänster pupill', help: 'Mitt i pupillen, till höger i bilden.' },
  st: { name: 'Munspringan', help: 'Mitt i munnen, där läpparna möts.' },
  me: { name: 'Hakans underkant', help: 'Hakans lägsta punkt, där den möter halsen.' },
  sn: { name: 'Näsbas', help: 'Mitt under näsan, där näspelaren möter överläppen.' },
  sm: { name: 'Hakveck', help: 'Den djupaste punkten mellan underläppen och hakan.' },
  ck: { name: 'Kindbenets topp', help: 'Där kindbenet sticker fram mest, snett nedanför ögats yttre hörn. Ofta den ljusaste fläcken på kinden.' },
  zy: { name: 'Ansiktets bredaste ställe', help: 'På ansiktets kontur vid kindbenet, framför örat.' },
  go: { name: 'Käkvinkel', help: 'På konturen, där käken svänger från örat in mot hakan.' },
  jb: { name: 'Käkkanten', help: 'På käkens underkant, mitt emellan käkvinkeln och hakan.' },
  mo: { name: 'Mungipa', help: 'Där läpparna slutar.' },
};
// [namn, minsta läget, största läget, hjälptext]. Nycklarna är reglagen i relief.js.
export const FRONT_TABS = {
  jaw: { name: 'Underkäke', sliders: { jaw: ['Underkäken framåt', 'Bakåt', 'Framåt'], shift: ['Underkäken åt sidan', 'Åt höger', 'Åt vänster'] },
    note: 'En framflyttad käke ser nästan likadan ut framifrån. Skillnaden syns i ljuset på hakan, skuggan under underläppen och skuggan på halsen. Dra ljuset uppåt eller åt sidan för att se den tydligare.' },
  chin: { name: 'Haka', sliders: { chin: ['Hakan framåt', 'Bakåt', 'Framåt'], chinV: ['Hakans höjd', 'Kortare', 'Längre'], chinW: ['Hakans bredd', 'Smalare', 'Bredare'], fold: ['Hakveckets djup', 'Grundare', 'Djupare'] },
    note: 'Ett hakimplantat gör ofta hakan både bredare och mer framskjuten. En hakplastik flyttar mest framåt eller nedåt.' },
  angle: { name: 'Käkvinkel', sliders: { angleW: ['Käkvinkeln utåt', 'Smalare', 'Bredare'], angleD: ['Käkvinkeln nedåt', 'Oförändrad', 'Lägre'], body: ['Käkkanten utåt', 'Smalare', 'Bredare'] },
    note: 'Käkvinkelimplantat bygger på bredd, höjd eller båda. Räkna med att ungefär två tredjedelar av implantatets tjocklek syns på huden.' },
  cheek: { name: 'Kindben', sliders: { cheek: ['Kindbenet framåt', 'Plattare', 'Fylligare'], zygoma: ['Kindbenet utåt', 'Smalare', 'Bredare'], infra: ['Under ögat', 'Oförändrad', 'Fylligare'] },
    note: 'Fylligare kindben syns som en högdager med en skugga under. Ögat rörs aldrig.' },
  upper: { name: 'Överkäke', sliders: { maxilla: ['Överkäken framåt', 'Bakåt', 'Framåt'] }, note: 'Överkäken bär upp partiet bredvid näsan och överläppen. Näsvingarna blir ofta lite bredare, men det visar inte appen.' },
};
export const FRONT_MEASURES = { zy: 'Bredd vid kindbenen', go: 'Bredd vid käkvinklarna', ratio: 'Käkens bredd mot kindbenens', low: 'Näsbas till hakans underkant', dev: 'Hakan mot mittlinjen' };
