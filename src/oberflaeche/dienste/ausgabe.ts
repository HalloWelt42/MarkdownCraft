/**
 * Fertige Exporte zum Nutzer (PDF, PNG und ZIP): in der App über den Speicherdialog des Systems, im
 * Browser Herunterladen, auf iPad und iPhone "Teilen oder Sichern" (Teilen-Menü mit Sichern in Dateien und Drucken).
 * Teilen verlangt eine frische Geste, darum ist es ein eigener Schritt nach dem Erstellen (Recherche 13, 5.8).
 */
import { ermittleUmgebung } from '../../kern/umgebung';
import { T } from '../../texte/huelle';
import { melden } from '../zustand/meldungen.svelte';
import { herunterladen } from './export';

/** Grenzen der Ausgabe; keine Nutzereinstellung, aber an einem Ort. */
export const AUSGABE_GRENZEN = {
  /** In so großen Stücken geht eine Datei in der App auf die Platte; nie liegt sie als Ganzes in einer Nachricht. */
  stueckBytes: 8 * 1024 * 1024,
} as const;

/**
 * Speichert eine Datei in der App über den Speicherdialog des Systems; liefert den Pfad, null bei Abbruch. Welche Art
 * der Dialog anbietet, folgt aus der Endung des Namens. Die Datei geht in Stücken an die App, die erst am Ende an ihren
 * Platz rückt; scheitert ein Stück, wird alles verworfen (`export_beginnen` und folgende in src-tauri/src/befehle.rs).
 */
export async function inAppSpeichern(datei: File, titel: string): Promise<string | null> {
  const { invoke } = await import('@tauri-apps/api/core');
  const kennung = await invoke<string | null>('export_beginnen', { name: datei.name, titel });
  if (kennung === null) return null;
  try {
    for (let ab = 0; ab < datei.size; ab += AUSGABE_GRENZEN.stueckBytes) {
      const stueck = new Uint8Array(await datei.slice(ab, ab + AUSGABE_GRENZEN.stueckBytes).arrayBuffer());
      await invoke('export_anhaengen', stueck, { headers: { 'kt-kennung': kennung } });
    }
    return await invoke<string>('export_abschliessen', { kennung });
  } catch (fehler) {
    await invoke('export_verwerfen', { kennung }).catch(() => undefined);
    throw fehler;
  }
}

/** Speichert diese Oberfläche über den Dialog des Systems (App) statt über den Download des Browsers? */
export function speichernMitDialog(): boolean {
  return ermittleUmgebung() === 'tauri';
}

/** Gibt eine fertige Datei aus, in der App über den Speicherdialog mit `titel`, sonst als Download, und meldet das Ergebnis. */
export async function dateiAusgeben(datei: File, titel: string): Promise<void> {
  if (!speichernMitDialog()) {
    herunterladen(datei.name, datei);
    return;
  }
  try {
    const pfad = await inAppSpeichern(datei, titel);
    if (pfad) melden(T.ausgabe.gespeichert(pfad), 'info');
  } catch {
    melden(T.ausgabe.speichernFehler, 'fehler');
  }
}

export function pdfDatei(pdf: Uint8Array, name: string): File {
  return new File([pdf as BlobPart], name, { type: 'application/pdf' });
}

/** Tablet oder Telefon (auch iPadOS, das sich als Mac ausgibt) oder App vom Home-Bildschirm. */
export function beruehrungsgeraet(): boolean {
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return standalone || window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1;
}

/** Kann dieses Gerät die Datei teilen, und ist Teilen dort der übliche Weg? */
export function teilenAngeboten(datei: File): boolean {
  try {
    return beruehrungsgeraet() && typeof navigator.share === 'function' && navigator.canShare?.({ files: [datei] }) === true;
  } catch {
    return false;
  }
}

/** Öffnet das Teilen-Menü; schließt die Nutzerin oder der Nutzer es, geschieht nichts. Scheitert es, kommt eine Meldung. */
export async function teilen(datei: File): Promise<void> {
  try {
    await navigator.share({ files: [datei], title: datei.name });
  } catch (fehler) {
    if (fehler instanceof DOMException && fehler.name === 'AbortError') return;
    melden(T.ausgabe.teilenFehler, 'fehler');
  }
}
