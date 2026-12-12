/**
 * Auswahl der Kombinationen, die Editor, Druck und PDF mit Ansicht prüfen, und ihre Teilung.
 *
 * Mit Ansicht kostet eine Kombination rund 40 ms, unter Last ein Vielfaches; alle 935 in einem Test liefen über jede
 * Frist. Deshalb prüft jede Familie (kombinationen-editor-*.test.ts, kombinationen-druck-*.test.ts) die Auswahl in
 * `TEILE` Dateien, die vitest nebeneinander ausführt, und jede Datei ihren Teil in Blöcken zu höchstens `BLOCK`
 * Kombinationen, je Block ein Test mit eigener Frist. Die Teile verteilen die Auswahl reihum, so trägt jeder Teil gleich
 * viele Kombinationen jeder Tiefe. kombinationen-teile.test.ts beweist, dass jede Kombination genau einem Block eines
 * Teils gehört und jeder Teil seine Datei hat.
 */
import { gezogen, tiefeEins, type Kombination } from './kombinationen-generator';

/** Alle Typen der Hinweisbox prüft der Rundlauf; hier genügen drei, damit der Lauf kurz bleibt. */
const WENIGER_BOXEN = /Hinweisbox (?:info|tip|important|success|caution|error)/;
export const AUSWAHL: readonly Kombination[] = [
  ...tiefeEins().filter((k) => !WENIGER_BOXEN.test(k.name)),
  ...gezogen(2, 100, 352),
  ...gezogen(3, 60, 353),
];

/** In so viele Dateien teilt sich jede Familie. */
export const TEILE = 6;

/** Höchstens so viele Kombinationen prüft ein Test. */
export const BLOCK = 20;

/** Kombinationen des Teils `teil` (1 bis `TEILE`), reihum verteilt. */
export function auswahlDesTeils(teil: number): Kombination[] {
  if (!Number.isInteger(teil) || teil < 1 || teil > TEILE) throw new Error(`Teil ${teil} gibt es nicht (1 bis ${TEILE})`);
  return AUSWAHL.filter((_, i) => i % TEILE === teil - 1);
}

/** Der Teil `teil` in Blöcken zu höchstens `BLOCK` Kombinationen, in seiner Reihenfolge. */
export function bloeckeDesTeils(teil: number): Kombination[][] {
  const auswahl = auswahlDesTeils(teil);
  return Array.from({ length: Math.ceil(auswahl.length / BLOCK) }, (_, i) => auswahl.slice(i * BLOCK, (i + 1) * BLOCK));
}
