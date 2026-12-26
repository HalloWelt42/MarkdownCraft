/**
 * Arten von Wegen und Seiten: Bereich, Markdown, Text, Handschrift und Datei öffnen sehen überall gleich aus,
 * auf der Startseite, im leeren Bereich und im Seitenbaum. Einzige Stelle für die Zuordnung Art zu Farbe und Symbol.
 *
 * Die Farben stehen je Farbschema als Tokens `art-<art>` in `themen/schemata.ts`; die Klasse `kt-art-<art>` aus
 * `themen/basis.css` legt sie auf `--kt-art`, die Bausteine lesen nur diese. Die Farbe steht nur an Symbol und Titel,
 * nie als Fläche: Überfahren und Fokus zeigen die neutrale Fläche der App.
 */
import type { AblageArt } from '../../ablage/schnittstelle';
import { dokumentArt, HANDSCHRIFT_ORDNER, type DokumentArt } from '../../kern/pfade';
import { istStapelKnoten } from '../../kern/handschrift';
import type { Knoten } from '../../kern/vertrag';

export const ARTEN = ['bereich', 'markdown', 'text', 'handschrift', 'scan', 'malerei', 'kalender', 'datei'] as const;
export type Art = (typeof ARTEN)[number];

/** Symbol je Art (Font Awesome). */
export const ART_SYMBOL: Record<Art, string> = {
  bereich: 'fa-solid fa-folder-plus',
  markdown: 'fa-regular fa-file-lines',
  text: 'fa-regular fa-file',
  handschrift: 'fa-solid fa-signature',
  scan: 'fa-solid fa-book-open',
  malerei: 'fa-solid fa-palette',
  kalender: 'fa-solid fa-calendar-days',
  datei: 'fa-solid fa-file-import',
};

/**
 * Symbol eines Bereichs nach seiner Ablage (Startseite, Wechsler): Speicher im Browser, zentral,
 * sonst ein Ordner; ein einzelnes Dokument als Datei. Die Farbe ist die der Art 'bereich'.
 */
export function bereichSymbol(b: { art?: AblageArt; einzeldatei?: boolean }): string {
  if (b.einzeldatei) return 'fa-regular fa-file-lines';
  switch (b.art) {
    case 'browser-speicher':
      return 'fa-solid fa-globe';
    case 'zentral':
      return 'fa-solid fa-cloud';
    default:
      return 'fa-regular fa-folder';
  }
}

/** Art eines Dokuments nach seiner Dokumentart. */
export function artVonDokument(art: DokumentArt): Exclude<Art, 'scan' | 'malerei' | 'kalender'> {
  return art;
}

/** Klasse, die die Farbe der Art setzt. */
export function artKlasse(art: Art): string {
  return `kt-art-${art}`;
}

/**
 * Art eines Knotens im Seitenbaum: Seiten nach ihrer Datei, der Ordner Handschrift/ und seine Stapel als Handschrift;
 * Ordner, Anhänge und Ordnerseiten ohne Datei haben keine Art (neutral).
 */
export function artVonKnoten(k: Knoten): Art | null {
  if (k.art !== 'seite') return null;
  if (k.mappe) return 'scan';
  if (k.malerei) return 'malerei';
  if (k.kalender) return 'kalender';
  if (k.datei) return dokumentArt(k.datei);
  return k.ordner === HANDSCHRIFT_ORDNER || istStapelKnoten(k) ? 'handschrift' : null;
}
