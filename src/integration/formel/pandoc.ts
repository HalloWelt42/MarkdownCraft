/**
 * Formeln im Markdown nach der Pandoc-Regel (tex_math_dollars), LaTeX bleibt wörtlich:
 * - im Text `$x$`: nach dem öffnenden `$` kein Leerraum, vor dem schließenden keiner, danach keine Ziffer;
 *   `\$` ist ein Dollar; `$$x$$` im Text ist eine abgesetzte Formel in der Zeile
 * - als Block: `$$` am Zeilenanfang, Formel bis zu einer Zeile, die auf `$$` endet; keine Leerzeile dazwischen
 */

export interface FormelFund {
  /** Gelesener Quelltext samt Begrenzern. */
  raw: string;
  latex: string;
  /** `$$...$$` statt `$...$`. */
  doppelt: boolean;
}

const LEERRAUM = /\s/;
const ZIFFER = /[0-9]/;

function istMaskiert(text: string, stelle: number): boolean {
  let anzahl = 0;
  for (let i = stelle - 1; i >= 0 && text[i] === '\\'; i--) anzahl++;
  return anzahl % 2 === 1;
}

function enthaeltLeerzeile(text: string): boolean {
  return /\n[ \t]*\n/.test(text);
}

/** Sucht das schließende `$` einer Formel ab `von`; `\x` wird übersprungen. */
function einfachesEnde(src: string, von: number): number {
  for (let i = von; i < src.length; i++) {
    const zeichen = src[i];
    if (zeichen === '\\') {
      i++;
      continue;
    }
    if (zeichen !== '$') continue;
    if (src[i + 1] === '$') return -1;
    if (LEERRAUM.test(src[i - 1] ?? ' ')) continue;
    if (ZIFFER.test(src[i + 1] ?? '')) continue;
    return i;
  }
  return -1;
}

function doppeltesEnde(src: string, von: number): number {
  for (let i = von; i < src.length - 1; i++) {
    if (src[i] === '\\') {
      i++;
      continue;
    }
    if (src[i] === '$' && src[i + 1] === '$') return i;
  }
  return -1;
}

/** Formel im Text am Anfang von `src`, sonst null. */
export function textFormelLesen(src: string): FormelFund | null {
  if (src[0] !== '$') return null;
  if (src[1] === '$') {
    const ende = doppeltesEnde(src, 2);
    if (ende < 0) return null;
    const latex = src.slice(2, ende);
    if (!latex.trim() || enthaeltLeerzeile(latex)) return null;
    return { raw: src.slice(0, ende + 2), latex, doppelt: true };
  }
  if (!src[1] || LEERRAUM.test(src[1])) return null;
  const ende = einfachesEnde(src, 1);
  if (ende < 0) return null;
  const latex = src.slice(1, ende);
  if (enthaeltLeerzeile(latex)) return null;
  return { raw: src.slice(0, ende + 1), latex, doppelt: false };
}

/** Erste Stelle in `src`, an der eine Formel im Text beginnen könnte, sonst -1. */
export function textFormelStart(src: string): number {
  for (let i = src.indexOf('$'); i >= 0; i = src.indexOf('$', i + 1)) {
    if (istMaskiert(src, i)) continue;
    if (src[i - 1] === '$') continue;
    if (textFormelLesen(src.slice(i))) return i;
  }
  return -1;
}

const BLOCK_ANFANG = /^ {0,3}\$\$/;

/** Formelblock am Anfang von `src` (samt abschließendem Zeilenumbruch), sonst null. */
export function blockFormelLesen(src: string): FormelFund | null {
  if (!BLOCK_ANFANG.test(src)) return null;
  const zeilen = src.split('\n');
  const erste = zeilen[0].replace(/^ {0,3}\$\$/, '');
  if (/^[ \t]*$/.test(erste)) return mehrzeiligLesen(zeilen);
  return kompaktLesen(zeilen, erste);
}

function abschlussZeilen(zeilen: string[], bis: number): string {
  const teil = zeilen.slice(0, bis + 1).join('\n');
  return bis + 1 < zeilen.length ? `${teil}\n` : teil;
}

/** `$$` allein, Formelzeilen, `$$` allein. */
function mehrzeiligLesen(zeilen: string[]): FormelFund | null {
  for (let i = 1; i < zeilen.length; i++) {
    if (/^ {0,3}\$\$[ \t]*$/.test(zeilen[i])) {
      return { raw: abschlussZeilen(zeilen, i), latex: zeilen.slice(1, i).join('\n'), doppelt: true };
    }
    if (/^[ \t]*$/.test(zeilen[i])) return null;
  }
  return null;
}

/** `$$x$$` in einer Zeile oder `$$x` ... `y$$` über mehrere Zeilen, danach nur Leerraum. */
function kompaktLesen(zeilen: string[], erste: string): FormelFund | null {
  const teile = [erste];
  for (let i = 0; i < zeilen.length; i++) {
    if (i > 0) {
      if (/^[ \t]*$/.test(zeilen[i])) return null;
      teile.push(zeilen[i]);
    }
    const bisher = teile.join('\n');
    const ende = doppeltesEnde(bisher, 0);
    if (ende < 0) continue;
    if (!/^[ \t]*$/.test(bisher.slice(ende + 2))) return null;
    const latex = bisher.slice(0, ende);
    if (!latex.trim()) return null;
    return { raw: abschlussZeilen(zeilen, i), latex, doppelt: true };
  }
  return null;
}

/*
 * Leerzeilen beenden nach der Pandoc-Regel jede Formel. In LaTeX-Formeln haben sie keine Bedeutung
 * und entfallen beim Schreiben, damit die Formel beim erneuten Lesen eine Formel bleibt.
 */

/** Fasst Leerzeilen innerhalb des LaTeX zu einem Zeilenumbruch zusammen. */
export function leerzeilenZusammenfassen(latex: string): string {
  return latex.replace(/\n(?:[ \t]*\n)+/g, '\n');
}

/** Entfernt alle leeren Zeilen, auch am Anfang und Ende (für den Formelblock). */
export function leereZeilenEntfernen(latex: string): string {
  return latex
    .split('\n')
    .filter((zeile) => zeile.trim() !== '')
    .join('\n');
}

/**
 * Schreibweise einer Formel im Text. Bei `$x$` hebt Leerraum am Rand die Formel auf und entfällt deshalb;
 * leere Formeln entfallen.
 */
export function textFormelSchreiben(latex: string, doppelt: boolean): string {
  const sauber = leerzeilenZusammenfassen(latex);
  if (!sauber.trim()) return '';
  return doppelt ? `$$${sauber}$$` : `$${sauber.trim()}$`;
}

export function blockFormelSchreiben(latex: string): string {
  const sauber = leereZeilenEntfernen(latex);
  return sauber ? `$$\n${sauber}\n$$` : '$$\n$$';
}

/**
 * Maskiert Dollarzeichen in normalem Text, die beim erneuten Lesen eine Formel öffnen würden.
 * Für die Markdown-Brücke gedacht (Textknoten), damit `\$x\$` nicht zur Formel wird.
 */
export function dollarMaskieren(text: string): string {
  let ergebnis = '';
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '$' && !istMaskiert(text, i) && textFormelLesen(text.slice(i))) {
      ergebnis += '\\$';
      continue;
    }
    ergebnis += text[i];
  }
  return ergebnis;
}
