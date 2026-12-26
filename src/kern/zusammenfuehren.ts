/**
 * Dateien, deren Stände sich über ihren Inhalt ohne Verlust zusammenführen lassen (Stufe 7), statt Zeile für
 * Zeile beim Sync-Dienst oder mit einem Konfliktdialog: Handschrift über die Kennungen der Striche und Formen
 * (`handschrift/zusammenfuehren.ts`), `heft.json`, `mappe.json` und `malerei.json` je Angabe (`handschrift/heft.ts`, `scan/mappe.ts`, `malerei/modell.ts`), die eigene Reihenfolge je Ordner
 * (`seitenbaum.ts`). Eine Wahrheit für den Dokument-Kern (Ordner, App, Speicher im Browser) und den Ausgang der Ablage
 * "zentral" (Sync-Dienst).
 */
import { heftZusammenfuehren } from '../handschrift/heft';
import { handschriftZusammenfuehren } from '../handschrift/zusammenfuehren';
import { bildZusammenfuehren } from '../malerei/modell';
import { mappeZusammenfuehren } from '../scan/mappe';
import { kalenderZusammenfuehren } from '../kalender/angaben';
import { dateiName, HEFT_DATEI, istHandschrift, KALENDER_DATEI, MALEREI_DATEI, MAPPE_DATEI } from './pfade';
import { REIHENFOLGE_DATEI, reihenfolgeZusammenfuehren } from './seitenbaum';

/** Führt `eigen` (hier) und `fremd` (in der Datei) über die gemeinsame `basis` zusammen; null, wenn es nicht geht. */
export type Zusammenfuehrer = (basis: string, eigen: string, fremd: string) => string | null;

/** Zusammenführer für die Datei `pfad`; undefined für alle Dateien, die Zeile für Zeile bzw. mit Wahl zusammenkommen. */
export function zusammenfuehrerFuer(pfad: string): Zusammenfuehrer | undefined {
  if (istHandschrift(pfad)) return handschriftZusammenfuehren;
  if (dateiName(pfad).toLowerCase() === HEFT_DATEI) return heftZusammenfuehren;
  if (dateiName(pfad).toLowerCase() === MAPPE_DATEI) return mappeZusammenfuehren;
  if (dateiName(pfad).toLowerCase() === KALENDER_DATEI) return kalenderZusammenfuehren;
  if (dateiName(pfad).toLowerCase() === MALEREI_DATEI) return bildZusammenfuehren;
  if (pfad === REIHENFOLGE_DATEI) return reihenfolgeZusammenfuehren;
  return undefined;
}
