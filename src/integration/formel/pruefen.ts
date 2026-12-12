/**
 * Prüft LaTeX so, wie das Dokument die Formel setzt, und beschreibt den ersten Fehler in Klartext samt Stelle
 *. Eine Prüfung für das Formelfeld (Code-Editor) und die Formel-Werkstatt; zeichnen lässt die Vorschau
 * selbst (`katex.ts`).
 */
import type { Befund } from '../befund';
import { TEXTE_LATEX_PRUEFUNG as T } from '../../texte/code-editor';
import { katexLaden } from './katex';

/** Was der Formelsatz bei einem Fehler wirft: Meldung, und wenn bekannt, Stelle und Länge im LaTeX. */
interface SatzFehler {
  message: string;
  rawMessage?: string;
  position?: number;
  length?: number;
}

/** Meldungen des Formelsatzes und ihre Beschreibung in Klartext; die erste passende gilt. */
const BESCHREIBUNGEN: readonly [RegExp, (...teile: string[]) => string][] = [
  [/^Undefined control sequence: (\S+)/, (befehl) => T.unbekannterBefehl(befehl)],
  [/^No such environment: (\S+)/, (name) => T.unbekannteUmgebung(name)],
  [/^Expected 'EOF', got '\}'/, () => T.klammerZuViel],
  [/^Expected 'EOF', got '\\right'/, () => T.ohneLeft],
  [/^Expected 'EOF', got '&'/, () => T.spalteOhneMatrix],
  [/^Expected '\\right', got 'EOF'/, () => T.ohneRight],
  [/^Expected '\}', got 'EOF'|^Unexpected end of input in a macro argument/, () => T.fehltNoch],
  [/^Expected & or \\\\ or \\cr or \\end/, () => T.ohneEnd],
  [/^Mismatch: \\begin\{([^}]*)\} matched by \\end\{([^}]*)\}/, (anfang, ende) => T.endPasstNicht(anfang, ende)],
  [/^Expected group after '([^']+)'/, (zeichen) => T.argumentFehlt(zeichen)],
  [/^Expected group as argument to '([^']+)'/, (befehl) => T.argumentFehlt(befehl)],
  [/^Invalid delimiter .* after '([^']+)'/, (befehl) => T.keineKlammer(befehl)],
  [/^Double superscript/, () => T.doppeltHoch],
  [/^Double subscript/, () => T.doppeltTief],
  [/^Can't use function '\$'/, () => T.dollar],
];

/** Meldung des Formelsatzes (mit oder ohne Vorsatz und Stelle) in Klartext. */
export function fehlerBeschreiben(meldung: string): string {
  const kern = meldung.replace(/^KaTeX parse error:\s*/, '').replace(/ at (?:position \d+|end of input):[\s\S]*$/, '').trim();
  for (const [muster, beschreiben] of BESCHREIBUNGEN) {
    const treffer = muster.exec(kern);
    if (treffer) return beschreiben(...treffer.slice(1));
  }
  return T.allgemein;
}

/** Befund zu einem Fehler des Formelsatzes; ohne Stelle gilt die ganze Formel, eine leere Stelle wird ein Zeichen. */
export function befundAusFehler(latex: string, fehler: SatzFehler): Befund {
  const meldung = fehlerBeschreiben(fehler.rawMessage ?? fehler.message);
  if (fehler.position == null) return { von: 0, bis: latex.length, schwere: 'fehler', meldung };
  const von = Math.min(fehler.position, latex.length);
  const bis = Math.min(von + Math.max(fehler.length ?? 0, 0), latex.length);
  if (bis > von) return { von, bis, schwere: 'fehler', meldung };
  // Fehlt etwas (etwa am Ende), zeigt die Marke auf das Zeichen davor.
  return von > 0 ? { von: von - 1, bis: von, schwere: 'fehler', meldung } : { von: 0, bis: Math.min(1, latex.length), schwere: 'fehler', meldung };
}

/** Erster Fehler der Formel mit Stelle; null, wenn sie sich setzen lässt (oder der Formelsatz gerade nicht lädt). */
export async function formelBefund(latex: string, abgesetzt: boolean): Promise<Befund | null> {
  if (!latex.trim()) return null;
  let katex: Awaited<ReturnType<typeof katexLaden>>;
  try {
    katex = await katexLaden();
  } catch {
    return null;
  }
  try {
    katex.renderToString(latex, { displayMode: abgesetzt, throwOnError: true, strict: false });
    return null;
  } catch (fehler) {
    return befundAusFehler(latex, fehler instanceof Error ? (fehler as SatzFehler) : { message: String(fehler) });
  }
}
