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

/** Data-Adressen, die als Quelle eines Mediums taugen: Bilder, Ton, Video und PDF, nie HTML oder Skript. */
const DATA_QUELLE = /^data:(image\/(png|jpe?g|gif|webp|avif|bmp|x-icon|vnd\.microsoft\.icon|apng)|audio\/[a-z0-9.+-]+|video\/[a-z0-9.+-]+|application\/pdf)[;,]/i;

/**
 * Darf eine Adresse aus dem Inhalt einer Seite Quelle eines Mediums sein (Bild, Ton, Video, PDF-Rahmen, Anhang)?
 * Nur Adressen im Netz und Data-Adressen von Medien. `javascript:` liefe im Rahmen einer PDF-Ansicht im Ursprung der
 * App, darum ist alles andere gesperrt.
 */
export function quelleErlaubt(adresse: string): boolean {
  const schema = schemaVon(adresse);
  if (schema === 'http' || schema === 'https') return true;
  return schema === 'data' && DATA_QUELLE.test(adresse);
}

/** Endungen, die ein Browser ohne Skript anzeigt: Bilder außer SVG, PDF, Ton, Video, reiner Text. */
const SICHER_ANZEIGBAR = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'ico', 'apng',
  'pdf',
  'mp4', 'm4v', 'webm', 'ogv', 'mov',
  'mp3', 'wav', 'ogg', 'oga', 'm4a', 'aac', 'flac', 'opus', 'weba',
  'txt', 'md', 'markdown',
]);

/**
 * Darf eine Datei des Bereichs über eine eigene Objektadresse in einem neuen Fenster öffnen? HTML, SVG, XML und
 * Unbekanntes nicht: Die Objektadresse erbt den Ursprung der App, ein Skript darin hätte Zugriff auf alles.
 * Solche Dateien lädt MarkdownCraft stattdessen herunter.
 */
export function sicherAnzeigbar(pfad: string): boolean {
  const name = pfad.split(/[?#]/)[0].toLowerCase();
  const punkt = name.lastIndexOf('.');
  return punkt > name.lastIndexOf('/') && SICHER_ANZEIGBAR.has(name.slice(punkt + 1));
}

