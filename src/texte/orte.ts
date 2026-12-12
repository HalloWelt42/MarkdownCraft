/**
 * Der Ort beim Namen: Texte sagen, wo etwas wirklich liegt, nie "auf diesem Gerät". Der lokale Speicher heißt
 * überall "Dieser Browser", in der App für den Rechner "Dieser Rechner"; was darin liegt, liegt "in diesem
 * Browser" bzw. "auf diesem Rechner". Ordner und Dateien liegen "auf dem Rechner",
 * Cloud und NAS "auf allen Geräten". "Gerät" steht nur, wo ein Gerät gemeint ist (Geräteliste, Anmeldung der
 * App als Gerät, andere Geräte beim Abgleich). Alle Texte, die je Plattform verschieden sind, stehen hier.
 */
import { jeUmgebung, type JeUmgebung } from '../kern/umgebung';
import { katalog } from '../sprachen/katalog';

/** Wortlaut aus den Katalogen src/sprachen/<sprache>/orte.json (tools/sprachen/herausziehen.mjs). */
const { m } = katalog('orte');

export interface OrtTexte {
  /** Name des lokalen Speichers, überall gleich: Startseite, Seitenleiste, Einstellungen, Meldungen. */
  name: string;
  /** Derselbe Ort mitten im Satz ("bleibt in diesem Browser"). */
  hier: string;
  /** Info in den Einstellungen, wenn es nur den lokalen Speicher gibt. */
  allesBleibt: string;
}

export const ORT_TEXTE: JeUmgebung<OrtTexte> = {
  browser: {
    name: m('ORT_TEXTE.browser.name'),
    hier: m('ORT_TEXTE.browser.hier'),
    allesBleibt: m('ORT_TEXTE.browser.allesBleibt'),
  },
  tauri: {
    name: m('ORT_TEXTE.tauri.name'),
    hier: m('ORT_TEXTE.tauri.hier'),
    allesBleibt: m('ORT_TEXTE.tauri.allesBleibt'),
  },
};

/** Die Ortstexte der Plattform, auf der MarkdownCraft gerade läuft. */
export const ORT: OrtTexte = jeUmgebung(ORT_TEXTE);

/** Name des Speichers, der in diesem Browser bzw. auf diesem Rechner liegt. */
export const LOKAL_NAME = ORT.name;

/**
 * Unterzeile der Speicher auf der Startseite und im Wechsler; "hier" ist der Browser bzw. Rechner aus dem
 * Namen darüber.
 */
export const SPEICHER_ORT = { lokal: m('SPEICHER_ORT.lokal'), zentral: m('SPEICHER_ORT.zentral') } as const;
