/**
 * Breite je Seite: Jede Seite merkt sich ihre Breite, "Normal" (die Textbreite aus der Darstellung), "Voll"
 * oder "Angepasst" mit eigener Zahl von Zeichen je Zeile. Seiten ohne eigene Wahl folgen der Textbreite aus der
 * Darstellung (Schmal, Normal, Breit oder Voll). Die Wahl liegt im Speicher des Browsers bzw. der App, je Bereich und
 * Seite ein Eintrag, wie der Klappzustand; die Datei bleibt unverändert. Umbenennen, Verschieben, Speichern
 * unter und das erste Speichern eines Entwurfs nehmen sie mit (`seitenzustand.ts`).
 *
 * Maßeinheit ist "Zeichen je Zeile": Sie hängt nicht an Fenster, Schriftgröße oder Schriftart und sagt, wie sich die
 * Seite liest. In Pixel rechnet erst die Oberfläche mit der gemessenen mittleren Zeichenbreite der Textschrift um.
 *
 * Grenzen: Der Regler reicht von einer Mindestbreite bis zur vollen Breite, die die Seite gerade haben kann
 * (Fenster ohne offene Seitenleiste und Gliederung), unabhängig vom Inhalt. Die gewählte Zahl bleibt gespeichert und
 * wird nur gezeigt begrenzt: Schließt sich die Gliederung wieder, steht die Seite wieder in ihrer gewählten Breite.
 */
import type { RelPfad } from '../ablage/schnittstelle';
import type { Textbreite } from '../themen/darstellung';
import { lokalerSpeicher, seitenEintrag, seitenSchluessel, type SeitenAblage } from './seitenzustand';

/** Breite einer Seite: die Textbreite der Darstellung (`grund`, ohne Voll), Voll oder angepasst. */
export type BreitenArt = 'grund' | 'voll' | 'angepasst';

export type BreitenWahl =
  | { art: 'grund' | 'voll' }
  | {
    art: 'angepasst';
    /** Gewählte Breite in Zeichen je Zeile; bleibt stehen, auch wenn die Grenze gerade darunter liegt. */
    zeichen: number;
  };

/** Grenzen des Reglers in Zeichen je Zeile. */
export interface BreitenGrenzen {
  min: number;
  max: number;
}

/** Was die Oberfläche misst, alles in CSS-Pixeln. */
export interface BreitenMessung {
  /** Platz für den Text, wenn die Seite so breit wird wie das Fenster erlaubt (die Breite von "Voll"). */
  verfuegbarPx: number;
  /** Mittlere Breite eines Zeichens der Textschrift. */
  zeichenPx: number;
}

/**
 * Untergrenze: 40 Zeichen. Gut lesbar gelten 45 bis 75 Zeichen (Bringhurst); darunter bricht fast jede Zeile mitten im
 * Gedanken. Etwas Luft unter 45 bleibt für Gedichte, Listen und schmale Notizen.
 */
export const MINDEST_ZEICHEN = 40;

/**
 * Vorgabe der gut lesbaren Zeilenlänge: 80 Zeichen, die Obergrenze der Barrierefreiheitsrichtlinien (WCAG 1.4.8) und
 * das obere Ende der typografischen Empfehlungen. Darauf stellt ein Doppelklick auf einen Griff zurück. Einstellbar
 * (Einstellungen, Darstellung).
 */
export const LESBAR_VORGABE = 80;

/** Wählbare Stufen der lesbaren Zeilenlänge. */
export const LESBAR_STUFEN = [60, 70, 80, 90, 100, 120] as const;

/**
 * Wirkt die angepasste Breite erst ab dieser Spanne zwischen Mindest- und Höchstbreite. Auf dem Telefon ist die Seite
 * ohnehin voll breit; ein Regler über wenige Zeichen bewirkt dort nichts.
 */
export const MINDEST_SPANNE = 15;

/** Schritte der Tastatur: Pfeil und Bild auf/ab. */
export const SCHRITT_KLEIN = 2;
export const SCHRITT_GROSS = 10;

/** Grenzen aus der Messung; Werte ohne gültige Zeichenbreite ergeben einen leeren Bereich. */
export function grenzenBerechnen(m: BreitenMessung, mindestZeichen = MINDEST_ZEICHEN): BreitenGrenzen {
  if (!(m.zeichenPx > 0) || !(m.verfuegbarPx > 0)) return { min: mindestZeichen, max: mindestZeichen };
  const max = Math.floor(m.verfuegbarPx / m.zeichenPx);
  return { min: Math.min(mindestZeichen, max), max };
}

/** Hat der Regler genug Spanne, um etwas zu bewirken? */
export function wirksam(g: BreitenGrenzen): boolean {
  return g.max - g.min >= MINDEST_SPANNE;
}

/** Gezeigte Breite: die gewählte, nie außerhalb der Grenzen. Die gewählte selbst bleibt unverändert gespeichert. */
export function begrenzen(zeichen: number, g: BreitenGrenzen): number {
  return Math.round(Math.min(g.max, Math.max(g.min, zeichen)));
}

/** Breite aus der Lage eines Griffs: symmetrisch zur Mitte der Spalte, der Abstand zählt doppelt. */
export function breiteAusGriff(zeigerX: number, mitteX: number, zeichenPx: number): number {
  return zeichenPx > 0 ? (2 * Math.abs(zeigerX - mitteX)) / zeichenPx : 0;
}

/**
 * Taste am Griff: Pfeile nach außen machen breiter (links am linken Griff, rechts am rechten), Pfeil hoch und runter
 * wie bei jedem Regler, Bild auf und ab in großen Schritten, Pos1 und Ende an die Grenzen. Unbekannte Tasten: null.
 */
export function breiteNachTaste(taste: string, seite: 'links' | 'rechts', jetzt: number, g: BreitenGrenzen): number | null {
  const aussen = seite === 'links' ? 'ArrowLeft' : 'ArrowRight';
  const innen = seite === 'links' ? 'ArrowRight' : 'ArrowLeft';
  const schritte: Record<string, number> = {
    [aussen]: SCHRITT_KLEIN, [innen]: -SCHRITT_KLEIN, ArrowUp: SCHRITT_KLEIN, ArrowDown: -SCHRITT_KLEIN,
    PageUp: SCHRITT_GROSS, PageDown: -SCHRITT_GROSS,
  };
  if (taste === 'Home') return g.min;
  if (taste === 'End') return g.max;
  const schritt = schritte[taste];
  return schritt === undefined ? null : begrenzen(jetzt + schritt, g);
}

/** Textbreite, für die "Normal" im Seitenmenü steht: die der Darstellung, bei Voll die Vorgabe Normal. */
export function grundBreite(textbreite: Textbreite): Exclude<Textbreite, 'voll'> {
  return textbreite === 'voll' ? 'normal' : textbreite;
}

/**
 * Breite, die für die Seite gilt: ihre eigene Wahl, sonst die Textbreite der Darstellung. Angepasst nur, wo der Regler
 * etwas bewirkt (`wirkt`); sonst gilt die Vorgabe, die Wahl bleibt gespeichert.
 */
export function geltendeArt(wahl: BreitenWahl | null, wirkt: boolean, textbreite: Textbreite): BreitenArt {
  const vorgabe: BreitenArt = textbreite === 'voll' ? 'voll' : 'grund';
  if (!wahl || (wahl.art === 'angepasst' && !wirkt)) return vorgabe;
  return wahl.art;
}

/** Breite in Pixeln für eine Zahl von Zeichen. */
export function zeichenInPx(zeichen: number, zeichenPx: number): number {
  return Math.round(zeichen * zeichenPx);
}

// ---------- Speicher je Seite ----------

export function breitenSchluessel(bereichId: string, pfad: RelPfad): string {
  return seitenSchluessel('breite', bereichId, pfad);
}

/** Gelesene Wahl prüfen; Unbrauchbares gilt als keine Wahl. */
export function breitenWahlPruefen(wert: unknown): BreitenWahl | null {
  if (!wert || typeof wert !== 'object' || Array.isArray(wert)) return null;
  const w = wert as Record<string, unknown>;
  if (w.art === 'grund' || w.art === 'voll') return { art: w.art };
  if (w.art !== 'angepasst' || typeof w.zeichen !== 'number' || !Number.isFinite(w.zeichen) || w.zeichen <= 0) return null;
  return { art: 'angepasst', zeichen: Math.round(w.zeichen) };
}

export interface BreitenSpeicher {
  lesen(): BreitenWahl | null;
  /** null entfernt den Eintrag: die Seite folgt wieder der Textbreite. */
  schreiben(wahl: BreitenWahl | null): void;
}

/** Speicher für eine Seite (Zustand je Seite, `seitenzustand.ts`); Lesen und Schreiben scheitern nie nach außen. */
export function breitenSpeicher(bereichId: string, pfad: RelPfad, speicher: SeitenAblage | null = lokalerSpeicher()): BreitenSpeicher {
  const eintrag = seitenEintrag('breite', bereichId, pfad, speicher);
  return {
    lesen: () => breitenWahlPruefen(eintrag.lesen()),
    schreiben: (wahl) => eintrag.schreiben(wahl),
  };
}
