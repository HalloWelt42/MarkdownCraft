/**
 * Gemerkte Umzüge eines Bereichs in `.klartext/umzuege.json` (FORMAT.md): Jedes Umbenennen und Verschieben,
 * aus der App wie über den Programmweg, hängt seine Schritte an. Findet eine Adresse ihre Seite nicht mehr, folgt sie
 * diesen Schritten der Reihe nach (`pfadNachUmzuegen`), so führen Links aus anderen Programmen nach einem Umbau weiter.
 * Gemerkt werden die neuesten `UMZUEGE_HOECHSTENS`. Zwilling: dienst/markdowncraft_sync/seiten/umzuege.py, gemeinsame Probe
 * dienst/tests/gleich_umzuege.json.
 */
import type { RelPfad } from '../ablage/schnittstelle';
import type { Umzug } from './ereignisse';

export const UMZUEGE_DATEI: RelPfad = '.klartext/umzuege.json';

/** So viele Schritte bleiben gemerkt, die ältesten fallen heraus. */
export const UMZUEGE_HOECHSTENS = 500;

/** Liest die Datei; Unlesbares und fremde Einträge zählen nicht. */
export function umzuegeLesen(text: string | null | undefined): Umzug[] {
  if (!text) return [];
  let roh: unknown;
  try {
    roh = JSON.parse(text);
  } catch {
    return [];
  }
  const liste = roh && typeof roh === 'object' && !Array.isArray(roh) ? (roh as { umzuege?: unknown }).umzuege : undefined;
  if (!Array.isArray(liste)) return [];
  const umzuege: Umzug[] = [];
  for (const e of liste) {
    if (!e || typeof e !== 'object') continue;
    const { alt, neu, seiteMitDatei } = e as Record<string, unknown>;
    if (typeof alt !== 'string' || typeof neu !== 'string' || !alt || !neu || alt === neu) continue;
    umzuege.push(seiteMitDatei === true ? { alt, neu, seiteMitDatei: true } : { alt, neu });
  }
  return umzuege;
}

/** Hängt die Schritte einer Handlung an; nur die neuesten `hoechstens` bleiben. */
export function umzuegeAnhaengen(liste: readonly Umzug[], neue: readonly Umzug[], hoechstens = UMZUEGE_HOECHSTENS): Umzug[] {
  const sauber = neue.filter((u) => u.alt && u.neu && u.alt !== u.neu).map((u) => (u.seiteMitDatei ? { alt: u.alt, neu: u.neu, seiteMitDatei: true } : { alt: u.alt, neu: u.neu }));
  return [...liste, ...sauber].slice(-hoechstens);
}

export function umzuegeText(liste: readonly Umzug[]): string {
  return `${JSON.stringify({ umzuege: liste }, null, 2)}\n`;
}
