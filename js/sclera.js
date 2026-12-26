// Undervita (inferior scleral show): jämför en avslappnad sidobild med en där skallen är vågrät.
// Ren beräkning utan DOM.
import { dirOf, headPitch, levelRotation } from './geometry.js';

export const LEVEL_MAX = 5; // så många grader får "rak" bild avvika
export const TILT_MIN = 3; // så mycket mer nedåtlutad måste den avslappnade vara

export const complete = (p) => !!p && ['por', 'or', 'iris', 'lid'].every((k) => p[k]);

// p: { por, or, iris, lid } i bildpixlar. fhMm: avståndet öra–ögonhåla i mm, från profilbilden.
export function scleraIn(p, fhMm) {
  const mm = fhMm / Math.hypot(p.or.x - p.por.x, p.or.y - p.por.y), r = levelRotation(p.por, p.or);
  // Avståndet mäts vinkelrätt mot skallens horisontal, så lutningen i sig ändrar det inte.
  const y = (q) => Math.sin(r) * q.x + Math.cos(r) * q.y;
  // 0,5 mm fel per punkt, plus bildens upplösning.
  return { show: Math.max(0, (y(p.lid) - y(p.iris)) * mm), pitch: headPitch(p.por, p.or), err: Math.hypot(0.7, 1.5 * mm), dir: dirOf(p.por, p.or) };
}

const grade = (s) => (s.err > 1.2 ? 'edge' : s.show >= 1 ? 'yes' : s.show <= 0.5 ? 'no' : 'edge');

// kind: 'missing' | 'notlevel' | 'none' | 'posture' | 'gaze' | 'persists' | 'unclear'
export function compareSclera(relaxed, level, fhMm) {
  if (!complete(relaxed) || !complete(level)) return { kind: 'missing' };
  const a = scleraIn(relaxed, fhMm), b = scleraIn(level, fhMm), A = grade(a), B = grade(b);
  const out = { relaxed: a, level: b, tilt: b.pitch - a.pitch }; // positivt = avslappnad bild lutar mer nedåt
  if (Math.abs(b.pitch) > LEVEL_MAX) return { ...out, kind: 'notlevel' };
  if (B === 'yes') return { ...out, kind: 'persists', adds: out.tilt >= TILT_MIN && a.show - b.show >= 1 };
  if (A === 'edge' || B === 'edge') return { ...out, kind: 'unclear' };
  if (A === 'no') return { ...out, kind: 'none' };
  return { ...out, kind: out.tilt >= TILT_MIN ? 'posture' : 'gaze' };
}
