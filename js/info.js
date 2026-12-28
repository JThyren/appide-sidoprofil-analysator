// Rutan som förklarar referenslinjerna och deras riktvärden, en linje i taget.
import { GROUPS, LINE_INFO, REF_NOTE, REF_KEYS, REF_NAMES, refWords, valueWords } from './text.js';
import { REF } from './geometry.js';
import { COLORS } from './overlay.js';
import { zoomable } from './viewer.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

export const INFO_PIC = { w: 356, h: 326 };
// src: { groups: [linje], values(linje) → { from, to } (mått före och efter), picture(linje) → canvas eller löfte }
export function openInfo(src, group) {
  let turn = 0;
  const show = (g) => {
    const mine = ++turn, info = LINE_INFO[g], { from, to } = src.values(g), keep = $('info-tabs').scrollLeft;
    $('info-tabs').replaceChildren(...src.groups.map((k) => {
      const dot = el('i'), b = el('button', { type: 'button', role: 'tab', onclick: () => { show(k); const on = $('info-tabs').querySelector('[aria-selected=true]'); on.focus({ preventScroll: true }); on.scrollIntoView({ block: 'nearest', inline: 'center' }); } }, dot, GROUPS[k]);
      dot.style.background = COLORS[k]; b.setAttribute('aria-selected', k === g); return b;
    }));
    $('info-tabs').scrollLeft = keep;
    $('info-lead').textContent = info.lead;
    $('info-rows').replaceChildren(...REF_KEYS[g].filter((k) => k in from).map((k) => {
      const a = valueWords(k, from[k]), b = valueWords(k, to[k]);
      return el('div', { className: 'row' }, el('span', { textContent: REF_NAMES[k] }), el('b', { textContent: b }),
        el('small', { textContent: `Riktvärde: ${refWords(k) || 'saknas'}${a === b ? '' : `. Före ändringen: ${a}`}` }));
    }));
    $('info-text').replaceChildren(...info.text.map((t) => el('p', { textContent: t })), el('p', { className: 'fine', textContent: REF_NOTE }));
    const zone = REF_KEYS[g].some((k) => REF[k]);
    $('info-pic').replaceChildren();
    Promise.resolve(src.picture(g)).then((c) => {
      if (mine !== turn || !c) return;
      c.setAttribute('role', 'img'); c.setAttribute('aria-label', `Din profil med ${GROUPS[g]}${zone ? ' och riktvärdena som färgade fält' : ''}`);
      $('info-pic').replaceChildren(zoomable(c), el('figcaption', { className: 'fine', textContent: g === 'nla' ? 'Det färgade fältet visar riktvärdet. De två strecken är din vinkel.' : zone ? 'De färgade fälten visar riktvärdet. Punkterna visar var du ligger.' : 'Linjen har inget riktvärde att rita ut.' }));
    });
  };
  show(src.groups.includes(group) ? group : src.groups[0]);
  $('info').showModal(); $('info').scrollTop = 0;
  $('info-tabs').querySelector('[aria-selected=true]').scrollIntoView({ block: 'nearest', inline: 'center' });
}
