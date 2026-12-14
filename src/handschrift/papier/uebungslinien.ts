/**
 * Übungslinien für Kalligrafie: die Vorlage "kalligrafie" mit Maßen aus der Federbreite. Wie in Schreibheften
 * für Breitfedern ist die x-Höhe fünf Federbreiten hoch, Ober- und Unterlänge je drei; die Schräglinien stehen im
 * Neigungswinkel einer Kursive. Reicht der größte Zeilenabstand der Vorlage nicht, wird der Anteil der x-Höhe größer.
 */
import { REGLER, type ZahlRegler } from './katalog';
import { papierMitVorlage, papierNormal, type Papier } from './papier';

export const UEBUNG_VORLAGE = 'kalligrafie';
/** Federbreiten je Bereich der Zeile: Oberlänge, x-Höhe, Unterlänge. */
export const FEDERBREITEN = { oben: 3, x: 5, unten: 3 } as const;
/** Neigung der Schräglinien in Grad (90 wäre senkrecht), wie bei einer Kursive. */
export const UEBUNG_NEIGUNG = 83;

const klemme = (wert: number, r: ZahlRegler): number => Math.min(r.max, Math.max(r.min, Math.round(wert / r.schritt) * r.schritt));

/** Papier mit Übungslinien für eine Feder dieser Breite (mm); Sorte und Oberfläche bleiben. */
export function uebungsPapier(bisher: Papier, federMm: number): Papier {
  const abstandR = REGLER.abstand as ZahlRegler;
  const anteilR = REGLER.anteil as ZahlRegler;
  const x = FEDERBREITEN.x * federMm;
  const zeile = (FEDERBREITEN.oben + FEDERBREITEN.x + FEDERBREITEN.unten) * federMm;
  const abstand = klemme(zeile, abstandR);
  const anteil = klemme((x / abstand) * 100, anteilR);
  const p = papierMitVorlage(bisher, UEBUNG_VORLAGE);
  return papierNormal({ ...p, werte: { abstand, anteil, neigung: UEBUNG_NEIGUNG } });
}
