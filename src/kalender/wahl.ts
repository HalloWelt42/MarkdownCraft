/**
 * Gespeicherte Wahl des Notizkalenders: das Werkzeug der Kalenderseite (nur Füller, Textmarker, Radierer
 * und Lasso), die Farben von Tinte und Marker, und das Kennwort, ohne das sich kein Kalender löschen lässt (nur sein
 * Fingerabdruck, `kennwort.ts`). Steht in den Einstellungen des Geräts und gilt für alle Kalender.
 */
import { MARKER_FARBEN } from '../handschrift/vorgaben';

export const KALENDER_WERKZEUGE = ['fueller', 'marker', 'radierer', 'lasso'] as const;
export type KalenderWerkzeug = (typeof KALENDER_WERKZEUGE)[number];

/** Die vier Tinten des Kalenders (Palette der Handschrift). */
export const KALENDER_TINTEN = ['text', 'farbe-blau', 'farbe-rot', 'farbe-gruen'] as const;

export interface KennwortAbdruck {
  /** Salz in Base64. */
  salz: string;
  /** Abgeleiteter Schlüssel (PBKDF2 mit SHA-256) in Base64. */
  abdruck: string;
  runden: number;
}

export interface KalenderEinstellung {
  werkzeug: KalenderWerkzeug;
  tinte: string;
  marker: string;
  /** Ohne Kennwort lässt sich kein Kalender löschen; erst festlegen. */
  kennwort: KennwortAbdruck | null;
  /** Erinnerungen zusätzlich als Mitteilung des Systems (nur mit Erlaubnis des Browsers). */
  mitteilung: boolean;
  /** Werkzeugleiste eingeklappt: nur eine runde Taste am Rand, der Kalender hat den Platz. */
  werkzeugeZu: boolean;
}

export const KALENDER_EINSTELLUNG_VORGABE: KalenderEinstellung = { werkzeug: 'fueller', tinte: 'text', marker: MARKER_FARBEN[0].id, kennwort: null, mitteilung: false, werkzeugeZu: false };

function istAbdruck(x: unknown): x is KennwortAbdruck {
  if (!x || typeof x !== 'object') return false;
  const k = x as Record<string, unknown>;
  return typeof k.salz === 'string' && typeof k.abdruck === 'string' && typeof k.runden === 'number' && k.runden > 0;
}

/** Gespeicherte Wahl über der Vorgabe; Unbekanntes gilt als Vorgabe. */
export function kalenderEinstellungLesen(gelesen: unknown): KalenderEinstellung {
  const g = gelesen && typeof gelesen === 'object' ? (gelesen as Record<string, unknown>) : {};
  const v = KALENDER_EINSTELLUNG_VORGABE;
  return {
    werkzeug: (KALENDER_WERKZEUGE as readonly string[]).includes(g.werkzeug as string) ? (g.werkzeug as KalenderWerkzeug) : v.werkzeug,
    tinte: (KALENDER_TINTEN as readonly string[]).includes(g.tinte as string) ? (g.tinte as string) : v.tinte,
    marker: MARKER_FARBEN.some((f) => f.id === g.marker) ? (g.marker as string) : v.marker,
    kennwort: istAbdruck(g.kennwort) ? { salz: g.kennwort.salz, abdruck: g.kennwort.abdruck, runden: g.kennwort.runden } : null,
    mitteilung: g.mitteilung === true,
    werkzeugeZu: g.werkzeugeZu === true,
  };
}
