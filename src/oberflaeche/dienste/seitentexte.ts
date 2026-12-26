/**
 * Texte anderer Seiten für Vorschaukarten und Abschnitte (`[[Seite#`): gelesen über die Ablage, kurz
 * zwischengespeichert und bei jeder Änderung verworfen. Die offene Seite liefert immer ihren aktuellen Text.
 */
import type { RelPfad } from '../../ablage/schnittstelle';
import { ARBEITSBEREICH_GRENZEN, arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { dokumente } from '../../kern/dokument.svelte';
import { ereignisse } from '../../kern/ereignisse';
import { ueberschriftenAusMarkdown } from '../logik/text';
import { aktuellerText } from './text';

/** So viele Seiten bleiben im Zwischenspeicher; ältere fallen heraus. */
const HOECHSTENS = 200;

const zwischen = new Map<RelPfad, string>();
const laufend = new Map<RelPfad, Promise<string | null>>();

function merken(pfad: RelPfad, text: string): void {
  zwischen.delete(pfad);
  zwischen.set(pfad, text);
  while (zwischen.size > HOECHSTENS) zwischen.delete(zwischen.keys().next().value as RelPfad);
}

function vergessen(pfade?: RelPfad[]): void {
  if (!pfade) zwischen.clear();
  else pfade.forEach((p) => zwischen.delete(p));
}

ereignisse.an('gespeichert', (d) => merken(d.pfad, d.text));
ereignisse.an('dateienGeschrieben', (d) => vergessen(d.pfade));
ereignisse.an('aussenGeaendert', (d) => vergessen(d.aenderungen.map((a) => a.pfad)));
ereignisse.an('verschoben', () => vergessen());
ereignisse.an('entfernt', () => vergessen());
ereignisse.an('bereichGeschlossen', () => vergessen());

function offen(pfad: RelPfad): boolean {
  return dokumente.zustand.aktuell?.pfad === pfad;
}

/** So viel liest eine Vorschau von einer sehr großen Datei. */
const ANFANG_BYTES = 256 * 1024;

/** Text einer Seite des offenen Bereichs (von einer sehr großen ihr Anfang); null, wenn sie sich nicht lesen lässt. */
export function seitenText(pfad: RelPfad): Promise<string | null> {
  if (offen(pfad)) return Promise.resolve(aktuellerText());
  const bekannt = zwischen.get(pfad);
  if (bekannt !== undefined) return Promise.resolve(bekannt);
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich) return Promise.resolve(null);
  let lesen = laufend.get(pfad);
  if (!lesen) {
    // Vorschau und Überschriften einer sehr großen Datei kommen aus ihrem Anfang.
    const gross = (arbeitsbereich.fassungVon(pfad)?.groesse ?? 0) > ARBEITSBEREICH_GRENZEN.indexHoechstBytes;
    lesen = (gross ? bereich.leseAnfang(pfad, ANFANG_BYTES) : bereich.leseText(pfad)).then((erg) => {
      laufend.delete(pfad);
      if (!erg.ok || arbeitsbereich.zustand.bereich !== bereich) return null;
      merken(pfad, erg.wert.text);
      return erg.wert.text;
    });
    laufend.set(pfad, lesen);
  }
  return lesen;
}

/**
 * Überschriften einer Seite sofort; ist der Text noch nicht bekannt, wird er gelesen und steht beim nächsten
 * Aufruf (dem nächsten Tastendruck) bereit.
 */
export function abschnitteSofort(pfad: RelPfad): { text: string; anker: string; ebene: number }[] {
  const text = offen(pfad) ? aktuellerText() : zwischen.get(pfad);
  if (text === undefined) {
    void seitenText(pfad);
    return [];
  }
  return ueberschriftenAusMarkdown(text).map(({ text: t, anker, ebene }) => ({ text: t, anker, ebene }));
}
