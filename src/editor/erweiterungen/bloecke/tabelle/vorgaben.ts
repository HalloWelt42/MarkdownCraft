/**
 * Vorgaben der Tabellenbedienung an einem Ort: Raster beim Anlegen, Schwellen für Ziehen und
 * Langdruck, Mitrollen am Rand, Lage des Zellknopfs, Rückmeldung am Finger und Verweilen der Griffe. Maße in CSS-Pixeln,
 * Zeiten in Millisekunden.
 */
export const TABELLEN_VORGABEN = {
  /** Raster beim Anlegen: größte Wahl und Vorauswahl; die Kopfzeile ist vorgewählt wie bei Markdown üblich. */
  raster: { zeilen: 8, spalten: 8, startZeilen: 3, startSpalten: 3, kopfzeile: true },
  /** So weit muss sich die Maus mit gedrückter Taste bewegen, bis aus einem Klick auf den Griff ein Ziehen wird. */
  ziehSchwelle: 4,
  /**
   * So lange liegt der Finger auf dem Griff, bis Ziehen beginnt, bzw. auf einer Zelle, bis ihr Menü aufgeht
   * (wie beim Langdruck im Seitenbaum); bewegt er sich vorher weiter als die Toleranz, war es Rollen.
   */
  langdruck: { dauerMs: 500, toleranzPx: 8 },
  /** Abstand zum Rand, ab dem beim Ziehen mitgerollt wird, und Pixel je Bildschirmbild am Rand. */
  mitrollen: { rand: 40, schritt: 14 },
  /** Abstand des Zellknopfs (nur mit der Maus) zur rechten Zellkante: außerhalb der Zone für die Spaltenbreite. */
  zellknopfEinzug: 10,
  /** So lange ist eine Zelle getönt, wenn langes Drücken mit dem Finger ihr Menü öffnet. */
  toenungMs: 300,
  /** So lange bleiben die Griffe stehen, nachdem die Maus die Tabelle verlassen hat (Weg zum Griff). */
  ausblendenMs: 250,
} as const;
