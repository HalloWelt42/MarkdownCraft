/**
 * Formeln darstellen. KaTeX samt Stil wird erst bei der ersten Formel geladen.
 */
type KatexModul = typeof import('katex')['default'];

let modul: Promise<KatexModul> | null = null;

export function katexLaden(): Promise<KatexModul> {
  modul ??= Promise.all([import('katex'), import('katex/dist/katex.min.css')]).then(([m]) => m.default);
  modul.catch(() => {
    modul = null;
  });
  return modul;
}

export type DarstellErgebnis = 'dargestellt' | 'leer' | 'nicht-geladen';

/** Schreibt die Formel in `ziel`; Fehler im LaTeX zeigt KaTeX selbst rot im Ergebnis. */
export async function formelDarstellen(ziel: HTMLElement, latex: string, abgesetzt: boolean): Promise<DarstellErgebnis> {
  if (!latex.trim()) return 'leer';
  let katex: KatexModul;
  try {
    katex = await katexLaden();
  } catch {
    return 'nicht-geladen';
  }
  try {
    katex.render(latex, ziel, { displayMode: abgesetzt, throwOnError: false, output: 'htmlAndMathml', strict: false });
  } catch {
    ziel.textContent = latex;
  }
  return 'dargestellt';
}
