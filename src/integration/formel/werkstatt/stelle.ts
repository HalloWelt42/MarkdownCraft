/**
 * Stellen im Strukturfeld: Wohin wandert eine Auswahl, wenn anderswo in der Formel etwas ersetzt wird? Die
 * Stellen sind fortlaufend gezählt (wie die Offsets von MathLive); was vor dem ersetzten Bereich liegt, bleibt, was
 * dahinter liegt, rückt um den Unterschied der Länge, was darin lag, kommt ans Ende des Eingesetzten.
 */

export type Bereich = readonly [von: number, bis: number];

export function stelleVerschieben(stelle: number, ersetzt: Bereich, unterschied: number, ende: number): number {
  if (stelle <= ersetzt[0]) return stelle;
  if (stelle >= ersetzt[1]) return stelle + unterschied;
  return ende;
}

/** Bereich nach dem Ersetzen von `ersetzt` durch Inhalt, der `unterschied` Stellen mehr belegt und bei `ende` endet. */
export function bereichVerschieben(bereich: Bereich, ersetzt: Bereich, unterschied: number, ende: number): [number, number] {
  return [stelleVerschieben(bereich[0], ersetzt, unterschied, ende), stelleVerschieben(bereich[1], ersetzt, unterschied, ende)];
}
