/** Anzeige der Einrichtungskarten: Symbol je Anbindung, Lampe und Zeit der letzten Prüfung. */
import { lampeVon, type AnbindungLampe, type AnbindungZustand } from '../../../kern/anbindungen.svelte';
import { dienstSymbol } from '../../../kern/dienstkarten';
import type { ZugaengeStand } from '../../../kern/zugaenge.svelte';
import { sprache } from '../../../sprachen/sprachen';

const SYMBOLE: Record<string, string> = {
  codesandbox: 'fa-solid fa-terminal',
  linkvorschau: 'fa-regular fa-newspaper',
  karte: 'fa-solid fa-map-location-dot',
  netzbild: 'fa-solid fa-cloud-arrow-down',
  pinnwand: 'fa-solid fa-thumbtack',
};
const SYMBOL_VORGABE = 'fa-solid fa-plug';

/** Symbol einer Einrichtungskarte; Dienste mit Karten tragen dasselbe wie im Menü "/" und an der Karte. */
export function anbindungSymbol(id: string): string {
  return SYMBOLE[id] ?? dienstSymbol(id) ?? SYMBOL_VORGABE;
}

/** Lampe einer Karte; ohne Verbindung zum Sync-Dienst ist keine Anbindung erreichbar. */
export function kartenLampe(a: AnbindungZustand, getrennt: boolean): AnbindungLampe {
  if (getrennt) return a.eingerichtet ? 'rot' : 'grau';
  return lampeVon(a);
}

/** Stände der Karte "Zugang für andere Programme" mit Lampe: Beim Laden zeigt die Karte statt ihr, dass sie lädt. */
export type ZugangLampenStand = Exclude<ZugaengeStand, 'unbekannt'>;

/** Lampe der Karte "Zugang für andere Programme" je Stand: Gesperrt heißt erreichbar, aber nicht bereit. */
export const ZUGANG_LAMPE: Readonly<Record<ZugangLampenStand, AnbindungLampe>> = {
  fehlt: 'grau',
  getrennt: 'rot',
  gesperrt: 'gelb',
  bereit: 'gruen',
};

const UHRZEIT = new Intl.DateTimeFormat(sprache(), { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const DATUM_UHRZEIT = new Intl.DateTimeFormat(sprache(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Heute nur die Uhrzeit, sonst Datum und Uhrzeit; null ohne Prüfung. */
export function pruefZeit(zeit: Date | null, jetzt: Date = new Date()): string | null {
  if (!zeit) return null;
  return zeit.toDateString() === jetzt.toDateString() ? UHRZEIT.format(zeit) : DATUM_UHRZEIT.format(zeit);
}
