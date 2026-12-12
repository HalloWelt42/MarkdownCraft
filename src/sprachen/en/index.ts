/**
 * Alle Kataloge auf Englisch als eigener Baustein: `sprachen/katalog.ts` lädt ihn, wenn die Sitzung diese
 * Sprache spricht. Bereich ist der Name der Datei ohne Endung.
 */
import type { Katalog } from '../katalog';

const dateien = import.meta.glob<Katalog>('./*.json', { import: 'default', eager: true });

export const kataloge: Readonly<Record<string, Katalog>> = Object.fromEntries(
  Object.entries(dateien).map(([pfad, katalog]) => [pfad.slice(2, -'.json'.length), katalog]),
);
