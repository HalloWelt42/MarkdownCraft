/** Farben der Palette (docs/FORMAT.md, "Text"): Namen für Markierung, Textfarbe und Zellfarben. */

export const FARB_PALETTE = ['grau', 'braun', 'orange', 'gelb', 'gruen', 'blau', 'lila', 'pink', 'rot'] as const;
export type PalettenFarbe = (typeof FARB_PALETTE)[number];

export function istPalettenFarbe(wert: string | null | undefined): wert is PalettenFarbe {
  return !!wert && (FARB_PALETTE as readonly string[]).includes(wert);
}
