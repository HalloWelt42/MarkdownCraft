/**
 * Schreibweisen des Formelfeldes, die KaTeX im Dokument nicht kennt, in gleichwertiges LaTeX übertragen.
 * Gilt nur für LaTeX, das das Feld selbst geschrieben hat; Text aus der LaTeX-Ansicht bleibt unberührt.
 */

const ERSATZ: readonly [RegExp, string][] = [
  [/\\imaginaryI(?![A-Za-z])/g, '\\mathrm{i}'],
  [/\\imaginaryJ(?![A-Za-z])/g, '\\mathrm{j}'],
  [/\\exponentialE(?![A-Za-z])/g, '\\mathrm{e}'],
  [/\\differentialD(?![A-Za-z])/g, '\\mathrm{d}'],
  [/\\capitalDifferentialD(?![A-Za-z])/g, '\\mathrm{D}'],
  [/\\doubleprime(?![A-Za-z])/g, "''"],
  [/\\mleft(?![A-Za-z])/g, '\\left'],
  [/\\mright(?![A-Za-z])/g, '\\right'],
  [/\\placeholder(?:\[[^\]]*\])?\{\}/g, ''],
];

export function katexTauglich(latex: string): string {
  return ERSATZ.reduce((text, [muster, ersatz]) => text.replace(muster, ersatz), latex);
}
