/**
 * Sprachen der Oberfläche: welche es gibt, welche gilt und woher die Wahl kommt.
 *
 * Gewählt wird je Gerät in den Einstellungen (`sprache`: System, Deutsch, English). "System" nimmt die erste Sprache aus
 * `navigator.languages`, die es gibt, sonst Englisch. Die Sprache gilt für die ganze Sitzung: Texte, Menüs und das
 * Befehlsregister lesen sie beim Laden, ein Wechsel lädt die Seite neu (`spracheWechseln`). So gibt es keinen halb
 * übersetzten Zustand.
 *
 * Eine weitere Sprache: Kennung in `SPRACHEN` und `SPRACH_NAMEN`, Ordner `src/sprachen/<kennung>/` mit denselben
 * Katalogen wie `de/`. Die Werkzeuge in `tools/sprachen` ziehen die deutschen Texte heraus (`herausziehen.mjs`) und
 * übersetzen bisher nur ins Englische (`uebersetzen.py`, Aufrufe im Kopf der Dateien).
 */

/** Die Sprachen, in denen es die Oberfläche gibt; Deutsch ist die Quelle der Kataloge. */
export const SPRACHEN = ['de', 'en'] as const;
export type Sprache = (typeof SPRACHEN)[number];

/** Wahl in den Einstellungen; "system" folgt dem Browser bzw. dem System. */
export type SprachWahl = 'system' | Sprache;
export const SPRACH_WAHLEN: readonly SprachWahl[] = ['system', ...SPRACHEN];

/** Sprache der Quelle: Daraus wird übersetzt, und sie gilt, wenn einer Übersetzung ein Text fehlt. */
export const QUELLSPRACHE: Sprache = 'de';
/** Sprache, wenn der Browser keine der angebotenen will. */
export const RUECKFALL: Sprache = 'en';

/** Jede Sprache in ihrem eigenen Namen, so findet sie jeder in der Liste. */
export const SPRACH_NAMEN: Readonly<Record<Sprache, string>> = { de: 'Deutsch', en: 'English' };

/**
 * Das Wort "Sprache" in jeder Sprache, als Suchwörter der Sprachwahl in der Befehlsleiste: Wer in einer fremden
 * Oberfläche gelandet ist, findet die Wahl mit dem Wort seiner eigenen Sprache.
 */
export const SPRACH_SUCHWORT: Readonly<Record<Sprache, string>> = { de: 'sprache', en: 'language' };

/** Hier liegen die Einstellungen (`kern/einstellungen.svelte.ts`); die Sprache wird beim Start daraus gelesen. */
export const EINSTELLUNGEN_SCHLUESSEL = 'klartext.einstellungen';

export function istSprache(wert: unknown): wert is Sprache {
  return typeof wert === 'string' && (SPRACHEN as readonly string[]).includes(wert);
}

export function istSprachWahl(wert: unknown): wert is SprachWahl {
  return wert === 'system' || istSprache(wert);
}

/** Erste angebotene Sprache aus der Liste des Browsers ("de-AT" zählt als "de"), sonst `RUECKFALL`. */
export function ausBrowser(sprachen: readonly string[]): Sprache {
  for (const kennung of sprachen) {
    const basis = kennung.toLowerCase().split(/[-_]/)[0];
    if (istSprache(basis)) return basis;
  }
  return RUECKFALL;
}

/** Die Sprache zu einer Wahl; "system" fragt die Sprachen des Browsers. */
export function spracheZu(wahl: SprachWahl, browser: readonly string[]): Sprache {
  return wahl === 'system' ? ausBrowser(browser) : wahl;
}

function browserSprachen(): readonly string[] {
  if (typeof navigator === 'undefined') return [];
  if (navigator.languages?.length) return navigator.languages;
  return navigator.language ? [navigator.language] : [];
}

/** Gespeicherte Wahl, ohne die Einstellungen zu laden (die Texte brauchen sie früher). */
export function gespeicherteWahl(): SprachWahl {
  try {
    const roh = globalThis.localStorage?.getItem(EINSTELLUNGEN_SCHLUESSEL);
    const wahl = roh ? (JSON.parse(roh) as { sprache?: unknown }).sprache : undefined;
    return istSprachWahl(wahl) ? wahl : 'system';
  } catch {
    return 'system';
  }
}

let geltend: Sprache | null = null;

/** Die Sprache dieser Sitzung, beim ersten Aufruf aus Einstellung und Browser bestimmt. */
export function sprache(): Sprache {
  geltend ??= spracheZu(gespeicherteWahl(), browserSprachen());
  return geltend;
}

/** Die Sprache, die eine Wahl auf diesem Gerät ergibt ("system" nach den Sprachen des Browsers). */
export function spracheFuer(wahl: SprachWahl): Sprache {
  return spracheZu(wahl, browserSprachen());
}
