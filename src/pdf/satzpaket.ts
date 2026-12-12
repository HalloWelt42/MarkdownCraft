/**
 * Satzpaket: alle Dateien, die der Satz liest, unter ihren Pfaden. Die Vorlage als Hauptdatei, das Druckdokument
 * als JSON, dazu Bilder, Diagramme und Formeln. Jeder Setzer bekommt genau dieses Paket.
 */
import type { Druckdokument } from './modell';
import VORLAGE from './vorlage/markdowncraft.typ?raw';

export const HAUPTDATEI = '/main.typ';
export const DOKUMENTDATEI = '/dokument.json';

/** Pfad -> Inhalt (Text oder Bytes). */
export type Satzdateien = Map<string, string | Uint8Array>;

export function satzpaket(dokument: Druckdokument, anhaenge: ReadonlyMap<string, Uint8Array>): Satzdateien {
  const dateien: Satzdateien = new Map();
  dateien.set(HAUPTDATEI, VORLAGE);
  dateien.set(DOKUMENTDATEI, JSON.stringify(dokument));
  for (const [pfad, daten] of anhaenge) dateien.set(pfad, daten);
  return dateien;
}
