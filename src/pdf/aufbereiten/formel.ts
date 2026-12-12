/**
 * Formeln (Recherche 13, 5.4): eine Kette mit Ersatzweg, nie ein stiller Verlust.
 * 1. Übersetzer LaTeX -> Satzsprache (tex2typst). Er läuft hier, vor dem Satz.
 * 2. Lehnt der Satz die Übersetzung ab, steht die Formel als LaTeX-Quelltext da (satz.ts setzt dafür `ersatz` und
 *    meldet es). Weitere Übersetzer kommen als Glied dieser Kette hinzu.
 * Barrierefreiheit: Jede Formel braucht einen Alternativtext (PDF/UA-1). Er ist der deutsche Sprachtext der Formel
 * (Umgebung `formelSprache`); gibt es keinen, ist es der LaTeX-Quelltext, und das steht im Bericht.
 */
import { tex2typst } from 'tex2typst';
import { TEXTE_PDF } from '../../texte/pdf';
import { melden } from '../bericht';
import type { Formel } from '../modell';
import type { Arbeit } from './arbeit';
import { satzText } from './satztext';

/** Ein Glied der Kette: LaTeX in die Satzsprache, oder null, wenn es das nicht kann. */
export type FormelUebersetzer = (latex: string) => string | null;

const TEX2TYPST: FormelUebersetzer = (latex) => {
  try {
    const satz = tex2typst(latex).trim();
    return satz || null;
  } catch {
    return null;
  }
};

/** Die Übersetzer in der Reihenfolge, in der sie versucht werden. */
export const FORMEL_KETTE: readonly FormelUebersetzer[] = [TEX2TYPST];

/** Datei der Formel im Satz: Alternativtext und Formel; abgesetzt mit Leerraum innen. */
export function formelDatei(satz: string, alt: string, block: boolean): string {
  const formel = block ? `$ ${satz} $` : `$${satz}$`;
  return `#set math.equation(alt: ${satzText(alt)});${formel}`;
}

const UTF8 = new TextEncoder();

/** Alternativtext einer Formel: Sprachtext, sonst der Quelltext mit Eintrag im Bericht (nur für gesetzte Formeln). */
async function formelAlt(quelle: string, arbeit: Arbeit): Promise<{ alt: string; ersatz: boolean }> {
  const sprache = await arbeit.umgebung.formelSprache?.(quelle).catch(() => null);
  return sprache?.trim() ? { alt: TEXTE_PDF.satz.formelGesprochen(sprache.trim()), ersatz: false } : { alt: TEXTE_PDF.satz.formel(quelle), ersatz: true };
}

export async function formelAufbereiten(latex: string, block: boolean, arbeit: Arbeit): Promise<Formel> {
  const quelle = latex.trim();
  const { alt, ersatz: altErsatz } = await formelAlt(quelle, arbeit);
  let satz: string | null = null;
  for (const uebersetzer of FORMEL_KETTE) {
    satz = uebersetzer(quelle);
    if (satz) break;
  }
  const formel: Formel = { art: 'formel', block, latex: quelle, datei: '', alt, ersatz: !satz };
  if (satz) {
    formel.datei = arbeit.ablegen('formeln', 'typ', UTF8.encode(formelDatei(satz, alt, block)));
    if (altErsatz) melden(arbeit.bericht, 'formel-alt', quelle);
  } else {
    melden(arbeit.bericht, 'formel-ersatz', quelle);
  }
  return formel;
}
