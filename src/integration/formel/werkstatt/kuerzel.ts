/**
 * Eigene Tippkürzel der Formel-Werkstatt, als Daten (kein Code aus Kürzeldateien).
 * Im Formelfeld werden sie beim Tippen ersetzt (zusätzlich zu den Kürzeln des Feldes), in der LaTeX-Ansicht
 * ersetzt Tab ein Kürzel aus Buchstaben direkt vor der Schreibmarke. Platzhalter wie in den Paletten (`#?`).
 * `baustein` verbindet ein Kürzel mit der Kachel, deren Hinweis es dann nennt.
 */

export interface Kuerzel {
  kuerzel: string;
  latex: string;
  baustein?: string;
}

export const KUERZEL: readonly Kuerzel[] = [
  // Zahlenbereiche
  { kuerzel: 'NN', latex: '\\mathbb{N}', baustein: 'natuerlich' },
  { kuerzel: 'ZZ', latex: '\\mathbb{Z}', baustein: 'ganz' },
  { kuerzel: 'QQ', latex: '\\mathbb{Q}', baustein: 'rational' },
  { kuerzel: 'RR', latex: '\\mathbb{R}', baustein: 'reell' },
  { kuerzel: 'CC', latex: '\\mathbb{C}', baustein: 'komplex' },
  // Hoch und Tief
  { kuerzel: 'sr', latex: '^{2}', baustein: 'quadrat' },
  { kuerzel: 'cb', latex: '^{3}', baustein: 'kubik' },
  { kuerzel: 'inv', latex: '^{-1}', baustein: 'inverse' },
  { kuerzel: 'vec', latex: '\\vec{#?}', baustein: 'vektor' },
  { kuerzel: 'hat', latex: '\\hat{#?}', baustein: 'dach' },
  { kuerzel: 'bar', latex: '\\overline{#?}', baustein: 'querstrich' },
  // Brüche, Wurzeln, Text
  { kuerzel: 'ff', latex: '\\frac{#?}{#?}', baustein: 'bruch' },
  { kuerzel: 'sq', latex: '\\sqrt{#?}', baustein: 'wurzel' },
  { kuerzel: 'tt', latex: '\\text{#?}', baustein: 'text' },
  // Analysis
  { kuerzel: 'sum', latex: '\\sum_{#?}^{#?}', baustein: 'summe' },
  { kuerzel: 'prod', latex: '\\prod_{#?}^{#?}', baustein: 'produkt' },
  { kuerzel: 'int', latex: '\\int_{#?}^{#?}', baustein: 'integralGrenzen' },
  { kuerzel: 'lim', latex: '\\lim_{#? \\to #?}', baustein: 'grenzwert' },
  { kuerzel: 'dx', latex: '\\,\\mathrm{d}x' },
  { kuerzel: 'inf', latex: '\\infty', baustein: 'unendlich' },
  // Relationen und Logik
  { kuerzel: 'neq', latex: '\\neq', baustein: 'ungleich' },
  { kuerzel: 'leq', latex: '\\leq', baustein: 'kleinerGleich' },
  { kuerzel: 'geq', latex: '\\geq', baustein: 'groesserGleich' },
  { kuerzel: 'approx', latex: '\\approx', baustein: 'ungefaehr' },
  { kuerzel: 'pm', latex: '\\pm', baustein: 'plusminus' },
  { kuerzel: 'to', latex: '\\to', baustein: 'nach' },
  { kuerzel: '=>', latex: '\\Rightarrow', baustein: 'folgt' },
  { kuerzel: '<=>', latex: '\\Leftrightarrow', baustein: 'aequivalent' },
  // Umgebungen
  { kuerzel: 'mat', latex: '\\begin{pmatrix} #? & #? \\\\ #? & #? \\end{pmatrix}', baustein: 'matrix2' },
  { kuerzel: 'case', latex: '\\begin{cases} #? & #? \\\\ #? & #? \\end{cases}', baustein: 'faelle' },
  { kuerzel: 'ali', latex: '\\begin{aligned} #? &= #? \\\\ #? &= #? \\end{aligned}', baustein: 'gleichungen' },
];

/** Kürzel, die in der LaTeX-Ansicht per Tab gelten: nur Buchstaben, damit kein Satzzeichen zufällig auslöst. */
const NUR_BUCHSTABEN = /^[A-Za-z]+$/;

/** Kürzel als Tabelle Kürzel zu LaTeX (für das Formelfeld). */
export function kuerzelTabelle(liste: readonly Kuerzel[] = KUERZEL): Record<string, string> {
  return Object.fromEntries(liste.map((k) => [k.kuerzel, k.latex]));
}

/** Kürzel, das zur Kachel `bausteinId` gehört. */
export function kuerzelFuerBaustein(bausteinId: string, liste: readonly Kuerzel[] = KUERZEL): string | undefined {
  return liste.find((k) => k.baustein === bausteinId)?.kuerzel;
}

export interface KuerzelFund {
  von: number;
  bis: number;
  latex: string;
}

/**
 * Kürzel direkt vor `pos` im LaTeX-Text: die Buchstabenfolge vor der Schreibmarke, nicht hinter einem
 * Backslash (dort ist es ein Befehl wie `\int`). Liefert Bereich und Ersatz oder null.
 */
export function kuerzelVor(text: string, pos: number, liste: readonly Kuerzel[] = KUERZEL): KuerzelFund | null {
  const davor = text.slice(0, pos);
  const treffer = /[A-Za-z]+$/.exec(davor);
  if (!treffer) return null;
  const von = pos - treffer[0].length;
  if (von > 0 && text[von - 1] === '\\') return null;
  if (/[A-Za-z]/.test(text[pos] ?? '')) return null;
  const eintrag = liste.find((k) => k.kuerzel === treffer[0] && NUR_BUCHSTABEN.test(k.kuerzel));
  return eintrag ? { von, bis: pos, latex: eintrag.latex } : null;
}
