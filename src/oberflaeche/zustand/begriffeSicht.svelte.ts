/**
 * Wunsch an die Seite Begriffe: "In Begriffe zeigen" aus der Linkvorschau öffnet sie eingegrenzt auf die
 * Mappe des Begriffs und mit seinem Namen in der Suche. Die Seite übernimmt den Wunsch beim Öffnen und leert ihn.
 */
import type { BegriffKennung } from '../../kern/vertrag';

export const begriffeSicht = $state<{ wunsch: BegriffKennung | null }>({ wunsch: null });

/** Nimmt den Wunsch und leert ihn, damit ein späteres Öffnen wieder mit allem beginnt. */
export function begriffWunschNehmen(): BegriffKennung | null {
  const w = begriffeSicht.wunsch;
  begriffeSicht.wunsch = null;
  return w;
}
