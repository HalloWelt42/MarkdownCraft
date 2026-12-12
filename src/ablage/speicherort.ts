/**
 * Wo ein Bereich liegt, für Regeln je Speicher wie "Automatisch speichern": im Speicher des Browsers, als
 * Ordner auf dem Gerät, im Speicher der App oder bei einem zentralen Speicher des Sync-Dienstes (dann dessen Kennung,
 * etwa 'cloud' oder 'nas'). Einzige Stelle, die das aus einem Bereich ableitet.
 */
import type { Arbeitsbereich } from './schnittstelle';

/** Orte auf diesem Gerät. */
export type LokalerOrt = 'browser' | 'ordner' | 'app';

/** Lokaler Ort oder Kennung eines zentralen Speichers. */
export type SpeicherOrt = LokalerOrt | (string & {});

export const LOKALE_ORTE: readonly LokalerOrt[] = ['browser', 'ordner', 'app'];

export function istLokalerOrt(ort: SpeicherOrt): ort is LokalerOrt {
  return (LOKALE_ORTE as readonly string[]).includes(ort);
}

/** Bereiche, die ihren Ort selbst kennen (zentral: der Speicher, App: Ordner oder Speicher der App). */
export interface MitSpeicherOrt {
  readonly speicherOrt: SpeicherOrt;
}

/**
 * Ort eines Bereichs: was der Bereich selbst nennt, sonst aus Art und Fähigkeiten (Speicher im Browser und
 * Einzeldokumente dort sind nicht dauerhaft, echte Ordner und Dateien schon).
 */
export function speicherOrtVon(bereich: Arbeitsbereich): SpeicherOrt {
  const eigen = (bereich as Partial<MitSpeicherOrt>).speicherOrt;
  if (typeof eigen === 'string' && eigen) return eigen;
  if (bereich.art === 'tauri') return 'ordner';
  if (bereich.art === 'browser-speicher') return 'browser';
  return bereich.faehigkeiten.dauerhaft ? 'ordner' : 'browser';
}
