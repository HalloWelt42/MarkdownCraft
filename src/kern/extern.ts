/**
 * Externes Öffnen. Nach außen öffnet MarkdownCraft nur Adressen mit den Schemata unter "aussen" in
 * `extern-schemata.json` (http, https, mailto): im Browser in einem neuen Tab, in der App für den Rechner im
 * Standardprogramm des Systems. Die App liest dieselbe Datei (`src-tauri/src/aussen.rs`). Eigene Anzeigeadressen
 * ("eigene": Objektadressen `blob:` und Dateien über `asset:`) öffnen in einem neuen Fenster, wenn die App sie selbst
 * gebildet hat. Alles andere, etwa file, javascript, data oder Schemata anderer Programme, öffnet MarkdownCraft nicht und
 * sagt es mit `externGesperrtMeldung`.
 */
import { KERN_TEXTE } from '../texte/kern';
import schemata from './extern-schemata.json';

export const AUSSEN_SCHEMATA: readonly string[] = schemata.aussen;
export const EIGENE_SCHEMATA: readonly string[] = schemata.eigene;

/** Schema einer Adresse klein und ohne Doppelpunkt, so wie der Browser es liest; null ohne Schema. */
export function schemaVon(adresse: string): string | null {
  try {
    return new URL(adresse).protocol.replace(/:$/, '').toLowerCase();
  } catch {
    return null;
  }
}

/** Darf ein Link aus einer Seite nach außen gehen? */
export function externErlaubt(adresse: string): boolean {
  const schema = schemaVon(adresse);
  return schema !== null && AUSSEN_SCHEMATA.includes(schema);
}

/** Darf eine Anzeigeadresse der App in einem neuen Fenster öffnen? Nach außen wie Links, dazu die eigenen. */
export function anzeigeErlaubt(adresse: string): boolean {
  const schema = schemaVon(adresse);
  return schema !== null && (AUSSEN_SCHEMATA.includes(schema) || EIGENE_SCHEMATA.includes(schema));
}

export function externGesperrtMeldung(adresse: string): string {
  return KERN_TEXTE.externGesperrt(schemaVon(adresse), AUSSEN_SCHEMATA);
}
