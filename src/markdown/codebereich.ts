/**
 * Code im Text beim Lesen nach CommonMark: Ein Zaun aus Backticks reicht bis zur nächsten Folge aus gleich
 * vielen Backticks, darin ist alles wörtlich. Folgt keine, ist der Zaun Text. marked kennt Code mit Backtick im Inhalt
 * nicht überall: im Linktext (linktext.ts) und beim Suchen der Begrenzer von Betonung und Durchstreichen (marked.ts).
 */

/** Code im Text als Stellen in der Quelle; jedes Ende ausschließlich. */
export interface CodeBereich {
  /** Erster Backtick des öffnenden Zauns. */
  anfang: number;
  inhaltAnfang: number;
  inhaltEnde: number;
  /** Hinter dem letzten Backtick des schließenden Zauns. */
  ende: number;
}

/** Zahl der Backticks ab `stelle`. */
export function backticksAb(src: string, stelle: number): number {
  let ende = stelle;
  while (src[ende] === '`') ende++;
  return ende - stelle;
}

/**
 * Code, dessen Zaun an `stelle` beginnt (dort beginnt eine Folge von Backticks, die kein Rückstrich schützt); null, wenn
 * keine gleich lange Folge folgt.
 */
export function codeAb(src: string, stelle: number): CodeBereich | null {
  const zaun = backticksAb(src, stelle);
  for (let i = src.indexOf('`', stelle + zaun); i >= 0; ) {
    const laenge = backticksAb(src, i);
    if (laenge === zaun) return { anfang: stelle, inhaltAnfang: stelle + zaun, inhaltEnde: i, ende: i + zaun };
    i = src.indexOf('`', i + laenge);
  }
  return null;
}

/**
 * Jeder Code in `src`, von vorn gelesen: Ein Rückstrich schützt außerhalb von Code das nächste Zeichen (ein Backtick
 * dahinter öffnet keinen Code), im Code ist er wörtlich (`C:\` endet am zweiten Backtick).
 */
export function codeBereiche(src: string): CodeBereich[] {
  const bereiche: CodeBereich[] = [];
  for (let i = 0; i < src.length; ) {
    if (src[i] === '\\') {
      i += 2;
    } else if (src[i] === '`') {
      const code = codeAb(src, i);
      if (code) bereiche.push(code);
      i = code ? code.ende : i + backticksAb(src, i);
    } else {
      i++;
    }
  }
  return bereiche;
}
