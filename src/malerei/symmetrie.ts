/**
 * Symmetrie: Aus jedem Stempel werden mehrere, gespiegelt oder um die Mitte gedreht. Der erste Faden ist
 * immer der Strich selbst.
 */
import { MALEREI } from './vorgaben';

export const SYMMETRIEN = ['aus', 'senkrecht', 'waagrecht', 'vier', 'kreis', 'kaleidoskop'] as const;
export type SymmetrieArt = (typeof SYMMETRIEN)[number];
/** Zahl der Felder bei Kreis und Kaleidoskop. */
export const FELDER = { min: 3, max: 16, vorgabe: 6 } as const;

export interface Symmetrie {
  art: SymmetrieArt;
  felder: number;
  /** Mitte in Pixeln der Leinwand. */
  x: number;
  y: number;
}

/** Abbildung um die Mitte: erst spiegeln (an der Senkrechten), dann drehen. */
export interface Faden {
  drehung: number;
  spiegel: boolean;
}

const HIN: Faden = { drehung: 0, spiegel: false };

export function faeden(s: Symmetrie): Faden[] {
  const teil = (Math.PI * 2) / Math.max(1, s.felder);
  const kreis = Array.from({ length: s.felder }, (_, i) => ({ drehung: i * teil, spiegel: false }));
  switch (s.art) {
    case 'senkrecht': return [HIN, { drehung: 0, spiegel: true }];
    case 'waagrecht': return [HIN, { drehung: Math.PI, spiegel: true }];
    case 'vier': return [HIN, { drehung: 0, spiegel: true }, { drehung: Math.PI, spiegel: true }, { drehung: Math.PI, spiegel: false }];
    case 'kreis': return kreis;
    case 'kaleidoskop': return [...kreis, ...kreis.map((f) => ({ ...f, spiegel: true }))];
    default: return [HIN];
  }
}

const WERTE = MALEREI.stempel.werte;

/** Stempel eines Fadens: Ort, Winkel und Weg wandern mit, Größe, Deckung und Farbe bleiben. */
export function stempelWandeln(stempel: Float32Array, f: Faden, mitte: { x: number; y: number }): Float32Array {
  if (!f.drehung && !f.spiegel) return stempel;
  const aus = stempel.slice();
  const [c, s] = [Math.cos(f.drehung), Math.sin(f.drehung)];
  const m = f.spiegel ? -1 : 1;
  const drehen = (x: number, y: number): [number, number] => [c * m * x - s * y, s * m * x + c * y];
  for (let i = 0; i < aus.length; i += WERTE) {
    const [x, y] = drehen(aus[i] - mitte.x, aus[i + 1] - mitte.y);
    aus[i] = x + mitte.x;
    aus[i + 1] = y + mitte.y;
    aus[i + 3] = (f.spiegel ? Math.PI - aus[i + 3] : aus[i + 3]) + f.drehung;
    [aus[i + 10], aus[i + 11]] = drehen(aus[i + 10], aus[i + 11]);
  }
  return aus;
}
