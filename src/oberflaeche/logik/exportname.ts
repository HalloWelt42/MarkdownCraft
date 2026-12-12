/**
 * Name einer Seite beim Export, für Dateinamen und Dokumenttitel von HTML, PDF, Druck und Download.
 *
 * Vorrang: der Titel aus dem Vorspann, dann der Name der Seite. Trägt sie noch den vorgegebenen Namen ("Ohne Titel",
 * "Ohne Titel 2"), ist sie neu und unbenannt; dann nimmt der Export ihre erste Überschrift, mit dem Text, den man im
 * Editor sieht (`UeberschriftLesen`). Ohne Überschrift bleibt es beim vorgegebenen Namen. Wörtlicher Text und
 * Handschrift haben keine Überschriften.
 */
import type { DokumentArt } from '../../kern/pfade';
import { seitenMeta } from '../../kern/seitenbaum';
import { ueberschriftenAusMarkdown } from './text';
import { sprache } from '../../sprachen/sprachen';

/** Längster Name aus einer Überschrift in Zeichen, damit er lesbar bleibt. */
export const NAME_AUS_UEBERSCHRIFT_HOECHSTENS = 100;

/**
 * Längster Dateiname ohne Endung in Bytes (UTF-8). Dateisysteme erlauben 255 Bytes; ein Zeichen braucht bis zu vier,
 * Zeichen mit Verbinder (Emoji-Familien) noch mehr. Der Rest bleibt für Endung und Zusätze wie " (2)".
 */
export const DATEINAME_HOECHSTENS_BYTES = 200;

const zerleger = new Intl.Segmenter(sprache(), { granularity: 'grapheme' });

/** Ganze Zeichen (Graphem-Cluster), so wie man sie sieht: "e" mit Akzent und Emoji-Familien bleiben beisammen. */
function ganzeZeichen(text: string): string[] {
  return [...zerleger.segment(text)].map((s) => s.segment);
}

/** Kürzt auf höchstens `zeichen` ganze Zeichen und `bytes` Bytes, nie mitten in einem Zeichen. */
function kuerzen(text: string, zeichen: number, bytes = Infinity): string {
  const kodierer = new TextEncoder();
  let ergebnis = '';
  let groesse = 0;
  for (const [i, z] of ganzeZeichen(text).entries()) {
    groesse += kodierer.encode(z).length;
    if (i >= zeichen || groesse > bytes) break;
    ergebnis += z;
  }
  return ergebnis;
}

/**
 * Sichtbarer Text einer Überschrift aus ihrem Inline-Markdown, so wie der Editor sie zeigt: Wiki-Links mit ihrem Text,
 * Auszeichnung ohne ihre Zeichen, "_" im Wort bleibt. Die Hülle liest dafür mit dem Editor (`dienste/exportname.ts`).
 */
export type UeberschriftLesen = (inline: string) => string;

export interface ExportSeite {
  titel: string;
  art: DokumentArt;
  text: string;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Name, den MarkdownCraft einer neuen Seite gibt, solange niemand sie benennt: `vorgabe` oder `vorgabe 2`, `vorgabe 3` ... */
export function istVorgabeName(name: string, vorgabe: string): boolean {
  return new RegExp(`^${escapeRegExp(vorgabe)}(?: \\d+)?$`).test(name.trim());
}

function ersteUeberschrift(markdown: string, lesen: UeberschriftLesen): string {
  for (const u of ueberschriftenAusMarkdown(markdown)) {
    const text = lesen(u.roh).replace(/\s+/g, ' ').trim();
    if (text) return kuerzen(text, NAME_AUS_UEBERSCHRIFT_HOECHSTENS).trim();
  }
  return '';
}

export function exportTitel(seite: ExportSeite, vorgabe: string, lesen: UeberschriftLesen): string {
  if (seite.art !== 'markdown') return seite.titel.trim() || vorgabe;
  const ausVorspann = seitenMeta(seite.text).titel?.trim();
  if (ausVorspann) return ausVorspann;
  const name = seite.titel.trim();
  if (name && !istVorgabeName(name, vorgabe)) return name;
  return ersteUeberschrift(seite.text, lesen) || name || vorgabe;
}

/** Zeichen, die Dateisysteme ablehnen, und Steuerzeichen; sie werden ein Strich. */
const VERBOTEN = /[/\\:*?"<>|\p{Cc}]/gu;

/**
 * Name ohne Zeichen, die Dateisysteme ablehnen, Leerraum zusammengefasst, nicht länger als sie erlauben. Leerraum
 * zuerst: Tabulator und Zeilenumbruch werden ein Leerzeichen, die übrigen Steuerzeichen ein Strich. Ein Punkt am
 * Anfang machte die Datei unsichtbar und wird ebenfalls ein Strich.
 */
export function alsDateiname(titel: string, vorgabe: string): string {
  const sauber = titel.replace(/\s+/g, ' ').trim().replace(VERBOTEN, '-').replace(/^\./, '-');
  return kuerzen(sauber, Infinity, DATEINAME_HOECHSTENS_BYTES).trim() || vorgabe;
}
