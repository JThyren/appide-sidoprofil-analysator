// Höger och vänster sida: namn, riktning och jämförelse. Ren beräkning utan DOM.
import { moves } from './morph.js';

// dir: åt vilket håll näsan pekar i en bild som inte är spegelvänd (se geometry.js).
export const SIDE = {
  right: { name: 'Höger', low: 'höger', dir: 1 },
  left: { name: 'Vänster', low: 'vänster', dir: -1 },
};
export const SIDES = Object.keys(SIDE);
export const other = (side) => (side === 'right' ? 'left' : 'right');

export const moved = (amt) => moves(amt).length > 0;
export const sameAmt = (a, b) => Object.keys(a).every((k) => a[k] === b[k]);

// right, left: resultat från analyse(). diff > 0 betyder längre fram (eller större vinkel) på höger sida.
// Bilderna mäts var för sig, så osäkerheterna läggs ihop kvadratiskt.
export function diffSides(right, left, keys) {
  return keys
    .filter((k) => k !== 'vector' || (right.vector !== 'unknown' && left.vector !== 'unknown'))
    .map((key) => {
      const a = right.v[key], b = left.v[key], raw = Math.hypot(right.err[key], left.err[key]);
      // Räknas på de avrundade talen, så att skillnaden stämmer med de värden som visas bredvid.
      const diff = Math.round(a) - Math.round(b), err = Math.max(1, Math.round(raw));
      return { key, right: a, left: b, diff, err, clear: Math.abs(diff) > err && Math.abs(a - b) > raw };
    });
}
