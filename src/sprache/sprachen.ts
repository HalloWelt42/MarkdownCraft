/**
 * Sprachen zum Übersetzen als Kürzel nach ISO 639-1. Dieselbe Liste kennt der Sync-Dienst
 * (markdowncraft_sync/anbindungen/uebersetzen.py, `SPRACHEN`); dienst/tests/test_uebersetzen.py prüft, dass beide gleich sind.
 * Die Namen stehen in den Texten (`T.sprache.namen`).
 */
export const SPRACHEN = ['de', 'en', 'fr', 'es', 'it', 'pt', 'nl', 'pl', 'cs', 'da', 'sv', 'tr', 'uk', 'ru', 'el', 'ja', 'zh'] as const;

export type Sprache = (typeof SPRACHEN)[number];

export function istSprache(wert: unknown): wert is Sprache {
  return typeof wert === 'string' && (SPRACHEN as readonly string[]).includes(wert);
}
