/**
 * Handschrift zu Termin: Aus dem gelesenen Text einer Auswahl wird ein Vorschlag für einen getippten
 * Eintrag. Eine Uhrzeit ("14 Uhr", "14:30", "9.15 h") wird zur Uhrzeit des Termins und verschwindet aus dem Text; der
 * Rest bleibt, wie er gelesen wurde. Den Eintrag legt erst der Dialog an, nach Durchsicht.
 */

export interface TerminVorschlag {
  text: string;
  /** `HH:MM`, wenn eine Uhrzeit im Text stand. */
  von?: string;
}

const UHRZEIT = [
  /(?:^|\s)(?:um\s+)?([01]?\d|2[0-3])[:.]([0-5]\d)(?:\s*(?:uhr|h)\b)?/i,
  /(?:^|\s)(?:um\s+)?([01]?\d|2[0-3])\s*(?:uhr|h)\b/i,
];

function zweistellig(n: number): string {
  return String(n).padStart(2, '0');
}

export function terminAusText(gelesen: string): TerminVorschlag {
  const zeile = gelesen.replace(/\s+/g, ' ').trim();
  for (const muster of UHRZEIT) {
    const m = muster.exec(zeile);
    if (!m) continue;
    const von = `${zweistellig(Number(m[1]))}:${zweistellig(Number(m[2] ?? 0))}`;
    const text = (zeile.slice(0, m.index) + ' ' + zeile.slice(m.index + m[0].length)).replace(/\s+/g, ' ').replace(/\s+([,;.])/g, '$1').replace(/^[\s,:-]+|[\s,:-]+$/g, '');
    return { text, von };
  }
  return { text: zeile };
}
