/**
 * Eigene Pinselspitze: ein quadratisches Graustufenbild, das im Pinsel selbst steckt. So reist sie mit, wenn
 * der Pinsel als Datei weitergegeben wird.
 */
import type { Umfang } from '../auswahl';

export const EIGENE_SPITZE = { seite: 128, /** Leerer Rand, damit am Rand des Stempels nichts verschmiert. */ rand: 2, /** So viele eigene Spitzen fasst die Sammlung. */ hoechstens: 24 } as const;

export function spitzeBytes(bild: string): Uint8Array {
  return Uint8Array.from(atob(bild), (z) => z.charCodeAt(0));
}
export function spitzePruefen(w: unknown): string | null {
  if (typeof w !== 'string' || w.length > 30_000) return null;
  try {
    return atob(w).length === EIGENE_SPITZE.seite ** 2 ? w : null;
  } catch {
    return null;
  }
}

/** Ausschnitt `u` einer Deckung, mittig ins Quadrat gesetzt. */
export function spitzeAus(deckung: Uint8Array, breite: number, u: Umfang): string {
  const { seite, rand } = EIGENE_SPITZE;
  const k = Math.max(u.b, u.h) / (seite - rand * 2);
  const [ox, oy] = [u.x + u.b / 2 - (seite / 2) * k, u.y + u.h / 2 - (seite / 2) * k];
  let aus = '';
  for (let y = 0; y < seite; y++) {
    for (let x = 0; x < seite; x++) {
      const [x0, y0] = [Math.floor(ox + x * k), Math.floor(oy + y * k)];
      const [x1, y1] = [Math.max(x0 + 1, Math.floor(ox + (x + 1) * k)), Math.max(y0 + 1, Math.floor(oy + (y + 1) * k))];
      let summe = 0;
      for (let j = Math.max(u.y, y0); j < Math.min(u.y + u.h, y1); j++) for (let i = Math.max(u.x, x0); i < Math.min(u.x + u.b, x1); i++) summe += deckung[j * breite + i];
      aus += String.fromCharCode(Math.round(summe / ((x1 - x0) * (y1 - y0))));
    }
  }
  return btoa(aus);
}

/** Deckung eines Bilds (RGBA): Hat es durchsichtige Stellen, zählen sie, sonst zählt Dunkles als Farbe. */
export function deckungAus(rgba: Uint8ClampedArray): Uint8Array {
  const aus = new Uint8Array(rgba.length / 4);
  let durchsichtig = false;
  for (let i = 3; i < rgba.length && !durchsichtig; i += 4) durchsichtig = rgba[i] < 250;
  for (let i = 0; i < aus.length; i++) {
    const [r, g, b, a] = rgba.subarray(i * 4, i * 4 + 4);
    aus[i] = durchsichtig ? a : 255 - Math.round(0.299 * r + 0.587 * g + 0.114 * b);
  }
  return aus;
}
