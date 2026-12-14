/**
 * Gespeicherte Wahl der Scanmappe: Kamera (Stufe B, automatisch auslösen, Doppelseiten teilen) und
 * Texterkennung (Stufe E, Zeilen zu Absätzen fügen, Seitenzahl dazuschreiben). Steht in den Einstellungen des Geräts,
 * gilt also für alle Mappen.
 */
export interface ScanWahl {
  /** Löst aus, sobald eine Seite still liegt, und wartet dann auf die nächste. */
  automatisch: boolean;
  /** Eine aufgenommene Doppelseite wird am Falz in zwei Seiten geteilt. */
  doppelseite: boolean;
  /** Gelesene Zeilen werden zu Absätzen gefügt. */
  absaetze: boolean;
  /** Beim Übernehmen steht vor dem Text jeder Seite ihre Seitenzahl als Überschrift. */
  seitenzahl: boolean;
}

export const SCAN_VORGABE: ScanWahl = { automatisch: true, doppelseite: false, absaetze: true, seitenzahl: false };

/** Gespeicherte Wahl über der Vorgabe; was kein Schalter ist, gilt als Vorgabe. */
export function scanWahlLesen(gelesen: unknown): ScanWahl {
  const g = gelesen && typeof gelesen === 'object' ? (gelesen as Partial<Record<keyof ScanWahl, unknown>>) : {};
  const schalter = (s: keyof ScanWahl) => (typeof g[s] === 'boolean' ? (g[s] as boolean) : SCAN_VORGABE[s]);
  return { automatisch: schalter('automatisch'), doppelseite: schalter('doppelseite'), absaetze: schalter('absaetze'), seitenzahl: schalter('seitenzahl') };
}
