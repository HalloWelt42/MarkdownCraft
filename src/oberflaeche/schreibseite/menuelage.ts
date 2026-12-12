/**
 * Lage der schwebenden Menüs an einer Auswahl oder einer gewählten Form, in Pixeln der Fläche: über
 * dem Rahmen, wo Platz ist, sonst darunter, nie über den Rand der Fläche. Eingeklappt schwebt oben links der Schalter
 * der Leiste; ein Menü, das ihn träfe, rückt rechts neben ihn, wo die Breite reicht, sonst unter ihn.
 */
import type { Rahmen } from '../../handschrift/modell';

/** Abstand zum Rand der Fläche und zum Schalter. */
const RAND = 8;
/** Abstand zum Rahmen, an dem das Menü steht. */
const ABSTAND = 10;

export interface Groesse {
  breite: number;
  hoehe: number;
}

function trifft(a: Rahmen, b: Rahmen): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

/** Linke obere Ecke des Menüs der Größe `menue` am Rahmen `ziel` in der Fläche `ort`; `frei` hält es vom Schalter fern. */
export function menueLage(ziel: Rahmen, menue: Groesse, ort: Groesse, frei: Rahmen | null = null): { x: number; y: number } {
  let x = Math.max(RAND, Math.min(ort.breite - menue.breite - RAND, (ziel.x0 + ziel.x1) / 2 - menue.breite / 2));
  const oben = ziel.y0 - menue.hoehe - ABSTAND;
  let y = Math.max(RAND, oben >= RAND ? oben : Math.min(ort.hoehe - menue.hoehe - RAND, ziel.y1 + ABSTAND));
  if (frei && trifft({ x0: x, y0: y, x1: x + menue.breite, y1: y + menue.hoehe }, frei)) {
    if (frei.x1 + RAND + menue.breite <= ort.breite - RAND) x = frei.x1 + RAND;
    else y = frei.y1 + RAND;
  }
  return { x, y };
}
