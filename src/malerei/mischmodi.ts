/** Mischmodi der Ebenen: Name in der Datei und Nummer im Shader (die Stelle in der Liste). */
export const MISCHMODI = [
  'normal', 'multiplizieren', 'negativ', 'ueberlagern', 'weichlicht', 'hartlicht', 'abdunkeln', 'aufhellen', 'abwedeln', 'nachbelichten',
  'addieren', 'differenz', 'ausschluss', 'farbton', 'saettigung', 'farbe', 'leuchtkraft',
] as const;
export type Mischmodus = (typeof MISCHMODI)[number];

export const istMischmodus = (w: unknown): w is Mischmodus => (MISCHMODI as readonly unknown[]).includes(w);
export const modusNummer = (m: Mischmodus): number => MISCHMODI.indexOf(m);

/** Gleichnamiger Modus beim Zeichnen auf eine 2D-Fläche und im Austauschformat mit Ebenen. */
export const MODUS_SVG: Record<Mischmodus, string> = {
  normal: 'src-over', multiplizieren: 'multiply', negativ: 'screen', ueberlagern: 'overlay', weichlicht: 'soft-light', hartlicht: 'hard-light',
  abdunkeln: 'darken', aufhellen: 'lighten', abwedeln: 'color-dodge', nachbelichten: 'color-burn', addieren: 'plus', differenz: 'difference',
  ausschluss: 'exclusion', farbton: 'hue', saettigung: 'saturation', farbe: 'color', leuchtkraft: 'luminosity',
};
