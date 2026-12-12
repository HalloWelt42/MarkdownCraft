/**
 * Folge von Blöcken derselben Ebene: was zwischen zwei Blöcken steht, gleich für die oberste Ebene (Brücke)
 * und jeden Behälter (Listenpunkt, Zitat, Hinweisbox, Aufklapper, Spalte, Zelle). Üblich ist eine Leerzeile. Bei Listen
 * entscheidet die Fuge, ob CommonMark eine oder zwei Listen liest:
 * - Zwei Listen gleicher Art (zwei Aufzählungen, zwei Aufgabenlisten, zwei nummerierte) verschmölzen zu einer; zwischen
 *   ihnen steht der Listentrenner `<!-- -->` (dialekt.ts).
 * - Aufzählung und Aufgaben direkt hintereinander sind in der Datei eine gemischte Liste (`- a` / `- [ ] b`), die der
 *   Editor in zwei Listen teilt. Sie stehen ohne Leerzeile, damit die Liste eine bleibt und nur geänderte Punkte sich
 *   ändern; mit Leerzeile würde die ganze Liste locker.
 * Knotennamen wie in Tiptap.
 */
import { LISTEN_TRENNER } from './dialekt';

const AUFZAEHLUNGEN = new Set(['bulletList', 'taskList']);
const LISTEN = new Set([...AUFZAEHLUNGEN, 'orderedList']);

/** Fuge zwischen zwei Blöcken (Knotenart davor und danach), mit `\n` als Zeilenende. */
export function blockFuge(vorher: string | undefined, nachher: string | undefined): string {
  if (vorher && nachher && LISTEN.has(vorher)) {
    if (vorher === nachher) return `\n\n${LISTEN_TRENNER}\n\n`;
    if (AUFZAEHLUNGEN.has(vorher) && AUFZAEHLUNGEN.has(nachher)) return '\n';
  }
  return '\n\n';
}

export interface GeschriebenerBlock {
  /** Knotenart, etwa `paragraph`. */
  typ?: string;
  /** Markdown des Blocks. */
  text: string;
}

/** Verbindet die Blöcke eines Behälters; Blöcke ohne Text entfallen, Leerzeilen am Ende eines Blocks ebenso. */
export function bloeckeVerbinden(bloecke: readonly GeschriebenerBlock[]): string {
  const da = bloecke.map((b) => ({ typ: b.typ, text: b.text.replace(/\n+$/, '') })).filter((b) => b.text.trim() !== '');
  return da.map((b, i) => (i === 0 ? '' : blockFuge(da[i - 1].typ, b.typ)) + b.text).join('');
}
