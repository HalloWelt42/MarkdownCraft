/**
 * Striche für den Dienst handschrift-erkennen: ungedünnte Punkte aller Kanäle wie InkML (X, Y, T,
 * F, OA, OE), Zeit in Sekunden ab Beginn des Strichs, gerundet auf die Stellen, die der Dienst braucht. Gemeinsam für
 * das Schreibfeld der Textseite und die Schreibfläche der Formel-Werkstatt.
 */
import type { ErkennenStrich } from '../../kern/anbindungen.svelte';
import type { Strich } from '../modell';

export function dienstStrich(s: Strich): ErkennenStrich {
  const r = (w: number, stellen: number) => Math.round(w * 10 ** stellen) / 10 ** stellen;
  return {
    id: s.id,
    punkte: s.punkte.map((p) => [r(p.x, 2), r(p.y, 2), r(Math.max(0, p.t) / 1000, 4), r(p.druck, 3), r(p.azimut, 3), r(p.hoehe, 3)]),
  };
}
