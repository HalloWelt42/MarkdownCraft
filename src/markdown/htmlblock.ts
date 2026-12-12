/**
 * Schreibt HTML-Blöcke mit verschachtelten Tags eingerückt (docs/FORMAT.md, "HTML-Blöcke"), ohne dass sich
 * die Darstellung in anderen Markdown-Programmen ändert. Nach CommonMark gilt:
 *
 * - Ein HTML-Block reicht bis zur nächsten Leerzeile; Zeilen davor dürfen beliebig eingerückt sein.
 * - Nach einer Leerzeile wird eine Zeile mit 4 oder mehr Leerzeichen zum eingerückten Codeblock, und eine
 *   Zeile mit 2 oder mehr Leerzeichen gehört noch zu einem Listenpunkt davor.
 *
 * Daher: Tags rücken je Ebene um 2 Leerzeichen ein, Markdown steht zwischen Leerzeilen an Spalte 0, und das
 * erste Tag nach Markdown steht ebenfalls an Spalte 0.
 */

/** Leerzeichen je Verschachtelungsebene. */
export const EINRUECKUNG = 2;

/** Eine Zeile mit Tags auf einer Ebene (0 = äußerstes Tag). */
export interface TagZeile {
  ebene: number;
  zeile: string;
}

/** Markdown im Inneren; es wird von Leerzeilen umgeben und beginnt an Spalte 0. */
export interface MarkdownTeil {
  markdown: string;
}

export type HtmlStueck = TagZeile | MarkdownTeil;

export const tagZeile = (ebene: number, zeile: string): TagZeile => ({ ebene, zeile });
export const markdownTeil = (markdown: string): MarkdownTeil => ({ markdown });

function istMarkdown(stueck: HtmlStueck): stueck is MarkdownTeil {
  return 'markdown' in stueck;
}

/** Leerzeilen am Rand entfallen; Einrückung der ersten Zeile bleibt. */
function ohneRandLeerzeilen(text: string): string {
  return text.replace(/^(?:[ \t]*\n)+/, '').replace(/(?:\n[ \t]*)+$/, '');
}

/** Setzt die Stücke zu einem HTML-Block zusammen; leeres Markdown ergibt eine einzelne Leerzeile. */
export function htmlBlockSchreiben(stuecke: readonly HtmlStueck[]): string {
  const zeilen: string[] = [];
  let nachMarkdown = false;
  for (const stueck of stuecke) {
    if (istMarkdown(stueck)) {
      const text = ohneRandLeerzeilen(stueck.markdown);
      zeilen.push('');
      if (text) zeilen.push(text, '');
      nachMarkdown = true;
      continue;
    }
    const einzug = nachMarkdown ? 0 : stueck.ebene * EINRUECKUNG;
    zeilen.push(' '.repeat(einzug) + stueck.zeile);
    nachMarkdown = false;
  }
  return zeilen.join('\n');
}

function einzugVon(zeile: string): number {
  return /^[ \t]*/.exec(zeile)![0].length;
}

/**
 * Liest das Innere eines HTML-Blocks (Zelle, Spalte, Aufklapper), ab der Zeile nach dem öffnenden Tag. Beginnt es
 * mit einer Leerzeile, ist es Markdown wie außerhalb und bleibt, wie es ist. Sonst gehört es für CommonMark noch
 * zum HTML-Block, und fremde Programme rücken es oft mit ein (`<td>`, Zeilenumbruch, `      Text`); dann entfällt
 * die gemeinsame Einrückung, damit kein Codeblock daraus wird.
 */
export function htmlInneresLesen(inneres: string): string {
  if (/^[ \t]*(?:\n|$)/.test(inneres)) return inneres;
  const zeilen = inneres.split('\n');
  const einzug = Math.min(...zeilen.filter((z) => z.trim()).map(einzugVon));
  if (!(einzug > 0)) return inneres;
  return zeilen.map((z) => z.slice(Math.min(einzug, einzugVon(z)))).join('\n');
}
