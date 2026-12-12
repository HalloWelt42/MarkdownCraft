/**
 * Wo das PDF gesetzt wird (Recherche 13, 5.2): die eine Regel je Plattform. Die Plattform bestimmt die
 * Reihenfolge, die Einstellung "PDF setzen" stellt eine Umsetzung nach vorn; die anderen bleiben als Ersatz. Gewählt
 * wird dann die erste, die verfügbar ist und den Auftrag annimmt (`erzeugerWaehlen`).
 *
 * - App: in der App (nativ, beide Normen, ohne Größengrenze), sonst im Browser, sonst im Sync-Dienst.
 * - Rechner im Browser: im Browser bis zur Größengrenze, darüber im Sync-Dienst.
 * - iPad, iPhone und andere Berührungsgeräte: im Sync-Dienst, wenn erreichbar (der Browser hat dort wenig Speicher),
 *   sonst im Browser bis zur Größengrenze.
 */
import type { ErzeugerKennung } from './erzeuger';

export type Plattform = 'app' | 'rechner' | 'mobil';

/** Einstellung: die Regel der Plattform oder eine Umsetzung zuerst. */
export type Satzort = 'automatisch' | ErzeugerKennung;

export const REIHENFOLGE: Readonly<Record<Plattform, readonly ErzeugerKennung[]>> = {
  app: ['typst-tauri', 'typst-wasm', 'typst-dienst'],
  rechner: ['typst-wasm', 'typst-dienst'],
  mobil: ['typst-dienst', 'typst-wasm'],
};

/** Umsetzungen, die es auf dieser Plattform gibt (die Einstellung bietet nur diese an). */
export function moeglicheOrte(plattform: Plattform): readonly ErzeugerKennung[] {
  return REIHENFOLGE[plattform];
}

/** Reihenfolge der Umsetzungen für diese Plattform und Einstellung; eine fremde Einstellung zählt nicht. */
export function reihenfolge(plattform: Plattform, satzort: Satzort): ErzeugerKennung[] {
  const liste = [...REIHENFOLGE[plattform]];
  if (satzort === 'automatisch' || !liste.includes(satzort)) return liste;
  return [satzort, ...liste.filter((k) => k !== satzort)];
}
