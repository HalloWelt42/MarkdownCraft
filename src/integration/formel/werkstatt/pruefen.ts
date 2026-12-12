/**
 * Hinweis der Formel-Werkstatt zur Vorschau: der erste Fehler aus der Prüfung der Formel (`../pruefen.ts`), dazu,
 * dass die Formel als Text erhalten bleibt. Die Vorschau selbst zeichnet `integration/formel/katex.ts`.
 */
import { TEXTE_WERKSTATT } from '../../../texte/formel-werkstatt';
import { formelBefund } from '../pruefen';

/** null = setzt fehlerfrei (oder der Formelsatz lässt sich nicht laden, dann meldet die Vorschau). */
export async function formelPruefen(latex: string, abgesetzt: boolean): Promise<string | null> {
  const befund = await formelBefund(latex, abgesetzt);
  return befund ? TEXTE_WERKSTATT.pruefHinweis(befund.meldung) : null;
}
