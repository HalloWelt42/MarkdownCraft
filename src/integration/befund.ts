/**
 * Ein Hinweis der Prüfung zu einer Stelle im Quelltext (SVG, Diagramm aus Text). Der Code-Editor markiert die Stelle
 * und listet die Meldung; die Prüfungen selbst kennen keinen Editor.
 */
export interface Befund {
  /** Anfang und Ende als Zeichenstelle im Quelltext. */
  von: number;
  bis: number;
  /** `fehler`: so geht es nicht. `hinweis`: geht, wirkt aber nicht wie gedacht. */
  schwere: 'fehler' | 'hinweis';
  meldung: string;
}
