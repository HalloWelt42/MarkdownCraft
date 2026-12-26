/**
 * Malbuch: die Anleitung zur Malfläche als eigener, fester Bereich der App, je Kapitel eine Markdown-Datei in
 * diesem Ordner. Dieselben Dateien werden PDF und EPUB (docs/MALBUCH.md). Beim Start ist nur das Verzeichnis dabei;
 * Texte und Bildmaße kommen als ein Stück nach, sobald jemand ein Kapitel öffnet oder in der Hilfe sucht.
 * `verzeichnis.json` und `bilder.json` schreibt `tools/malbuch/verzeichnis.py`.
 */
import verzeichnis from './verzeichnis.json';

/** Erste Seite des Malbuchs, zugleich Vorsilbe seiner Kapitel als Hilfe-Seiten (`malbuch-ebenen`, Adresse `/~malbuch/ebenen`). */
export const MALBUCH = 'malbuch';

export interface MalbuchKapitel {
  datei: string;
  titel: string;
  untertitel: string;
  teil: string;
  icon: string;
  /** Überschriften des Kapitels mit ihrer Ebene. */
  abschnitte: [number, string][];
}

export interface MalbuchInhalt {
  texte: Readonly<Record<string, string>>;
  /** Breite und Höhe je Bild in Pixeln der Datei. */
  bilder: Readonly<Record<string, number[]>>;
}

/** Alle Kapitel in der Reihenfolge des Buchs. */
export const MALBUCH_KAPITEL = verzeichnis as unknown as MalbuchKapitel[];

let geladen: Promise<MalbuchInhalt> | null = null;

/** Texte und Bildmaße, einmal je Sitzung; nach einem Fehler versucht es der nächste Aufruf neu. */
export function malbuchInhalt(): Promise<MalbuchInhalt> {
  geladen ??= import('./inhalt').then((m) => m.INHALT).catch((e: unknown) => {
    geladen = null;
    throw e;
  });
  return geladen;
}
