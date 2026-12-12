/**
 * Fußnoten in der Datei (FORMAT.md: Fußnoten bleiben als Rohblock wörtlich): Definitionen `[^id]: Text` mit
 * eingerückten Folgezeilen und Marken `[^id]` im Text. Gelesen für Drucken und PDF.
 */

export interface Fussnote {
  id: string;
  /** Text der Fußnote in Markdown, Folgezeilen mit Leerzeichen angehängt. */
  text: string;
}

const DEFINITION = /^\[\^([^\]\s]+)\]:[ \t]?(.*)$/;
const MARKE = /\[\^([^\]\s]+)\]/g;

/**
 * Liest einen Rohblock als Fußnoten (`[^id]: Text`, Folgezeilen eingerückt). Null, wenn der Block noch anderes
 * enthält; dann bleibt er, wie er ist.
 */
export function fussnotenLesen(quelle: string): Fussnote[] | null {
  const noten: Fussnote[] = [];
  for (const zeile of quelle.split('\n')) {
    const treffer = DEFINITION.exec(zeile);
    if (treffer) noten.push({ id: treffer[1], text: treffer[2] });
    else if (/^\s*$/.test(zeile)) continue;
    else if (/^( {2,}|\t)/.test(zeile) && noten.length) noten[noten.length - 1].text += ` ${zeile.trim()}`;
    else return null;
  }
  return noten.length ? noten : null;
}

/** Kennungen der Marken, wenn der Text nur aus Marken besteht (`[^a]` oder `[^a][^b]`); sonst null. */
export function nurMarken(text: string): string[] | null {
  const ids = [...text.matchAll(MARKE)].map((t) => t[1]);
  return ids.length && text.replace(MARKE, '').trim() === '' ? ids : null;
}
