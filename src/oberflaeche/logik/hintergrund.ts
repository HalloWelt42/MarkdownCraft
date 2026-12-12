/**
 * Tipp auf den Hintergrund einer Schicht (Dialog, Schnellsuche, Seitenleiste, Gliederung, Navigation der Hilfe) schließt
 * sie: nur, wenn der Finger bzw. die Maus auf dem Hintergrund aufsetzt und dort wieder loslässt und die
 * Fläche der Schicht dazwischen still lag. Wird die Schicht gerade kürzer (eine Meldung kommt) oder länger, landet ein
 * Tipp, der ihr galt, sonst im frei gewordenen Streifen und schlösse sie. Aus demselben Grund schließt ein Tipp in den
 * Streifen unter einer Schicht, die gerade den Meldungen weicht, nie: Dort stand eben noch ihr unterer Teil.
 */

export interface TippStand {
  /** Der Zeiger liegt auf dem Hintergrund selbst, nicht auf der Fläche der Schicht. */
  aufHintergrund: boolean;
  /** Lage der Fläche (links, oben, rechts, unten in px). */
  lage: readonly number[];
  /** Der Zeiger liegt im Streifen unter der Fläche, die gerade den Meldungen weicht. */
  imStreifen?: boolean;
}

/** Abweichung, ab der die Fläche als bewegt gilt (Rundung beim Messen). */
const TOLERANZ = 0.5;

export function hintergrundTippSchliesst(druck: TippStand | null, los: TippStand): boolean {
  if (!druck?.aufHintergrund || !los.aufHintergrund) return false;
  if (druck.imStreifen || los.imStreifen) return false;
  if (druck.lage.length !== los.lage.length) return false;
  return druck.lage.every((wert, i) => Math.abs(wert - los.lage[i]) <= TOLERANZ);
}
