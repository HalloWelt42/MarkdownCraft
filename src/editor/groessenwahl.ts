/**
 * Größenwahl für Medien und Grafiken: feste Stufen in Prozent der Spalte (Zelle, Spalte oder Textbreite) und,
 * wo es sie gibt, die Größe ohne Breitenangabe (Originalgröße, beim Bild im Text die Textgröße). Welche Größe gilt und
 * wie eine Wahl gespeichert wird (Prozent im Bildtitel, Pixel bei SVG), sagt die Ansicht; hier stehen nur die Stufen
 * und die Einträge des Menüs. Bild, Bild im Text, Video und SVG nutzen dieselbe Wahl, damit sie überall gleich aussieht
 * und gleich heißt.
 */
import { TEXTE_MEDIEN } from '../texte/editor-medien';

export const GROESSEN_STUFEN: readonly number[] = [25, 50, 75, 100];

/** Gewählte Größe: Prozent der Spalte oder keine Breitenangabe (`ohne`: eigene Größe bzw. Textgröße). */
export type Groesse = number | 'ohne';

/**
 * Eintrag für "keine Breitenangabe": die Originalgröße (Bild, SVG) oder die Textgröße (Bild im Text). Ohne ihn füllt
 * der Inhalt von sich aus die Spalte (Video).
 */
export type OhneBreite = 'originalgroesse' | 'textgroesse';

export interface GroessenAngaben {
  /** Die geltende Größe; null, wenn keine Stufe passt (etwa eine gezogene Breite oder Pixel aus `<img width>`). */
  aktuell(): Groesse | null;
  setzen(groesse: Groesse): void;
  ohneBreite: OhneBreite | null;
}

export interface GroessenEintrag {
  titel: string;
  aktiv: boolean;
  aktion: () => void;
}

export const GROESSE_SYMBOL = 'fa-solid fa-up-right-and-down-left-from-center';
export const GROESSE_TITEL = TEXTE_MEDIEN.leiste.groesse;

export function groessenEintraege(angaben: GroessenAngaben): GroessenEintrag[] {
  const aktuell = angaben.aktuell();
  const { ohneBreite } = angaben;
  const stufen: Groesse[] = [...GROESSEN_STUFEN, ...(ohneBreite ? (['ohne'] as const) : [])];
  return stufen.map((stufe) => ({
    titel: stufe === 'ohne' ? TEXTE_MEDIEN.leiste[ohneBreite ?? 'originalgroesse'] : TEXTE_MEDIEN.leiste.prozent(stufe),
    aktiv: stufe === aktuell,
    aktion: () => angaben.setzen(stufe),
  }));
}

/** Stufe zu einer Breite in Pixeln bei gegebener Bezugsbreite (auf ein Pixel genau); null, wenn keine passt. */
export function stufeZuPixeln(pixel: number, bezug: number): number | null {
  if (!(bezug > 0)) return null;
  return GROESSEN_STUFEN.find((stufe) => Math.abs(Math.round((bezug * stufe) / 100) - pixel) <= 1) ?? null;
}
