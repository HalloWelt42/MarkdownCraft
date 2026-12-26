/** Muster als Maske in Graustufen: Punkte, Schraffuren und eigene Kacheln. Ohne DOM. */
import { neueKennung } from '../handschrift/modell';
import { richtung } from './konstruktion/geometrie';

export const MUSTER_ARTEN = ['punkte', 'linien', 'kreuz', 'karo', 'wellen', 'ziegel', 'kachel'] as const;
export type MusterArt = (typeof MUSTER_ARTEN)[number];
export const MUSTER_GRENZEN = { abstand: { min: 4, max: 400 }, anteil: { min: 0.05, max: 0.95 }, eigene: 12, kachel: 128 } as const;

export interface MusterWahl {
  art: MusterArt;
  /** Weite einer Wiederholung in Pixeln der Leinwand. */
  abstand: number;
  /** Wie viel davon gedeckt ist, 0 bis 1. */
  anteil: number;
  /** Grad. */
  winkel: number;
  /** Kennung der eigenen Kachel. */
  kachel?: string;
}
/** Eigene Kachel in Graustufen; `daten` ist Base64, damit sie in den Einstellungen liegen kann. */
export interface Kachel {
  id: string;
  b: number;
  h: number;
  daten: string;
}
export const MUSTER_VORGABE: MusterWahl = { art: 'punkte', abstand: 40, anteil: 0.5, winkel: 0 };

const bruch = (x: number): number => x - Math.floor(x);
/** Abstand zur Mitte der Wiederholung, 0 bis 0,5. */
const zurMitte = (x: number): number => Math.abs(bruch(x) - 0.5);

/** Gedeckt, wenn positiv: Abstand zur Kante in Weiten des Musters. */
const FORMEN: Record<Exclude<MusterArt, 'kachel'>, (u: number, v: number, anteil: number) => number> = {
  // Jede zweite Reihe um eine halbe Weite versetzt.
  punkte: (u, v, a) => a * 0.6 - Math.hypot(zurMitte(u + (Math.floor(v) % 2 ? 0.5 : 0)), zurMitte(v)),
  linien: (_u, v, a) => a / 2 - zurMitte(v),
  kreuz: (u, v, a) => a / 4 - Math.min(zurMitte(u), zurMitte(v)),
  karo: (u, v, a) => {
    const d = Math.min(zurMitte(u) - 0.25, zurMitte(v) - 0.25) + (a - 0.5) / 2;
    const e = Math.min(0.25 - zurMitte(u), 0.25 - zurMitte(v)) + (a - 0.5) / 2;
    return Math.max(d, e);
  },
  wellen: (u, v, a) => a / 2 - zurMitte(v + 0.25 * Math.sin(u * Math.PI)),
  // Steine zwei Weiten breit und eine hoch; der Rest ist Fuge.
  ziegel: (u, v, a) => {
    const fuge = (1 - a) / 2;
    const x = u / 2 + (Math.floor(v) % 2 ? 0.5 : 0);
    return Math.min((0.5 - zurMitte(x)) * 2 - fuge, 0.5 - zurMitte(v) - fuge);
  },
};

export function musterMaske(breite: number, hoehe: number, w: MusterWahl, kachel?: Kachel): Uint8Array {
  const aus = new Uint8Array(breite * hoehe);
  const { x: c, y: s } = richtung(w.winkel);
  const k = 1 / Math.max(1, w.abstand);
  if (w.art === 'kachel') {
    if (!kachel) return aus;
    const daten = kachelBytes(kachel);
    // Die längere Seite füllt eine Weite.
    const f = Math.max(kachel.b, kachel.h) * k;
    for (let y = 0, i = 0; y < hoehe; y++) {
      for (let x = 0; x < breite; x++, i++) aus[i] = kachelWert(daten, kachel.b, kachel.h, (x * c + y * s) * f, (y * c - x * s) * f);
    }
    return aus;
  }
  const form = FORMEN[w.art];
  for (let y = 0, i = 0; y < hoehe; y++) {
    for (let x = 0; x < breite; x++, i++) aus[i] = Math.min(1, Math.max(0, form((x * c + y * s) * k, (y * c - x * s) * k, w.anteil) * w.abstand + 0.5)) * 255;
  }
  return aus;
}

/** Zwischen vier Punkten der endlos wiederholten Kachel gemittelt. */
function kachelWert(d: Uint8Array, b: number, h: number, u: number, v: number): number {
  const [x0, y0] = [Math.floor(u), Math.floor(v)];
  const [fx, fy] = [u - x0, v - y0];
  const an = (x: number, y: number): number => d[(((y % h) + h) % h) * b + (((x % b) + b) % b)];
  return (an(x0, y0) * (1 - fx) + an(x0 + 1, y0) * fx) * (1 - fy) + (an(x0, y0 + 1) * (1 - fx) + an(x0 + 1, y0 + 1) * fx) * fy;
}

/** Ausschnitt einer Maske als Kachel, auf höchstens 128 Pixel verkleinert. */
export function kachelAus(maske: Uint8Array, breite: number, r: { x: number; y: number; b: number; h: number }): Kachel {
  const k = Math.min(1, MUSTER_GRENZEN.kachel / Math.max(r.b, r.h));
  const [b, h] = [Math.max(1, Math.round(r.b * k)), Math.max(1, Math.round(r.h * k))];
  let daten = '';
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < b; x++) {
      const [x0, x1, y0, y1] = [Math.floor((x * r.b) / b), Math.max(1, Math.ceil(((x + 1) * r.b) / b)), Math.floor((y * r.h) / h), Math.max(1, Math.ceil(((y + 1) * r.h) / h))];
      let summe = 0;
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) summe += maske[(r.y + j) * breite + r.x + i];
      daten += String.fromCharCode(Math.round(summe / Math.max(1, (x1 - x0) * (y1 - y0))));
    }
  }
  return { id: neueKennung('kachel'), b, h, daten: btoa(daten) };
}
export const kachelBytes = (k: Kachel): Uint8Array => Uint8Array.from(atob(k.daten), (z) => z.charCodeAt(0));

export function kachelnLesen(roh: unknown): Kachel[] {
  return (Array.isArray(roh) ? roh : []).filter((k): k is Kachel => {
    if (!k || typeof k !== 'object' || typeof k.id !== 'string' || typeof k.daten !== 'string' || ![k.b, k.h].every((n) => Number.isInteger(n) && n > 0 && n <= MUSTER_GRENZEN.kachel)) return false;
    try {
      return atob(k.daten).length === k.b * k.h;
    } catch {
      return false;
    }
  }).slice(0, MUSTER_GRENZEN.eigene);
}
