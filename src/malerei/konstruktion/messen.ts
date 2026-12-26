/** Messen ohne zu zeichnen: Strecken, Winkel und Flächen zwischen Punkten oder an vorhandenen Formen. */
import { inhaltVon, maschenFinden } from './anordnung';
import { mascheAn } from './bezuege';
import { weit, winkelVon } from './geometrie';
import { messungAn } from './masse';
import type { Objekt, Ort } from './modell';

export interface Messwerte {
  /** Länge jeder Strecke, beim geschlossenen Zug auch die letzte zurück zum Anfang. */
  strecken: number[];
  /** Winkel an den Ecken in Grad, 0 bis 180; `null` an offenen Enden. */
  winkel: (number | null)[];
  laenge: number;
  /** Nur beim geschlossenen Zug. */
  flaeche: number | null;
}

export function winkelZwischen(a: Ort, ecke: Ort, b: Ort): number {
  const d = Math.abs(winkelVon(ecke, a) - winkelVon(ecke, b));
  return d > 180 ? 360 - d : d;
}

export function zugMessen(punkte: readonly Ort[], zu: boolean): Messwerte {
  const n = punkte.length;
  const strecken = punkte.slice(1).map((p, i) => weit(punkte[i], p));
  if (zu && n > 2) strecken.push(weit(punkte[n - 1], punkte[0]));
  const winkel = punkte.map((p, i) => (n < 3 || (!zu && (i === 0 || i === n - 1)) ? null : winkelZwischen(punkte[(i + n - 1) % n], p, punkte[(i + 1) % n])));
  return { strecken, winkel, laenge: strecken.reduce((s, l) => s + l, 0), flaeche: zu && n > 2 ? eingeschlossen(punkte) : null };
}
/** Kreuzt sich der Umriss, zählen alle Felder darin; die einfache Rechnung zöge sie voneinander ab. */
function eingeschlossen(punkte: readonly Ort[]): number {
  const einfach = Math.abs(inhaltVon(punkte));
  if (punkte.length < 4) return einfach;
  const felder = maschenFinden([{ punkte: [...punkte], zu: true, quelle: 'zug' }]).reduce((s, m) => s + m.inhalt, 0);
  return felder > einfach * 1.001 ? felder : einfach;
}

export type Formmessung = { art: 'strecke' | 'durchmesser'; a: Ort; b: Ort; laenge: number } | { art: 'flaeche'; ringe: Ort[][]; flaeche: number; umfang: number };

/** Was unter dem Punkt liegt: eine Kante, ein Kreis oder die Fläche zwischen Linien. */
export function formMessen(objekte: readonly Objekt[], p: Ort, toleranz: number): Formmessung | null {
  const kante = messungAn(objekte, p, toleranz);
  if (kante) return { art: kante.durchmesser ? 'durchmesser' : 'strecke', a: kante.a, b: kante.b, laenge: weit(kante.a, kante.b) };
  const m = mascheAn(objekte, p);
  if (!m) return null;
  const ringe = [m.ring, ...m.loecher];
  return { art: 'flaeche', ringe, flaeche: Math.abs(m.inhalt), umfang: ringe.reduce((s, r) => s + zugMessen(r, true).laenge, 0) };
}
