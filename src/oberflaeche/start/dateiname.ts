/**
 * Dateinamen für "Speichern unter" eines Einzeldokuments, ohne Oberfläche.
 * Vorschlag aus der ersten Zeile mit lesbarem Text; die Endung folgt der Art, sofern die Eingabe keine Seitenendung trägt.
 */
import { dateinameAusTitel, ENDUNG_JE_ART, istSeitenDatei, NAME_HOECHSTLAENGE, ohneEndung, endung, type DokumentArt } from '../../kern/pfade';
import { seiteAnalysieren } from '../../kern/suche';

/** Gültiger Dateiname aus einer Eingabe: verbotene Zeichen ersetzt, Endung `.md`/`.txt` nach Art ergänzt. */
export function dateinameFuer(eingabe: string, art: DokumentArt, ersatz: string): string {
  const roh = eingabe.trim();
  const eigene = istSeitenDatei(roh) ? roh.slice(roh.length - endung(roh).length) : '';
  const stamm = dateinameAusTitel(eigene ? ohneEndung(roh) : roh, ersatz);
  return stamm + (eigene || ENDUNG_JE_ART[art]);
}

/** Zeile mit lesbarem Text: mindestens ein Buchstabe oder eine Ziffer (keine Trennzeile einer Tabelle, kein Strich). */
const LESBAR = /[\p{L}\p{N}]/u;

/**
 * HTML-Auszeichnung, auch über mehrere Zeilen (`<table\n  class="kt-tabelle">`) und als Zeichenreferenz geschrieben
 * (`&lt;table&gt;`, das die Zerlegung erst zu `<table>` macht). Für den Namen zählt nur der Text dazwischen.
 */
const AUSZEICHNUNG = /<\/?[a-z][^<>]*>/gi;

/**
 * Vorschlag aus der ersten Zeile mit lesbarem Text. Markdown geht durch dieselbe Zerlegung wie die Suche: ohne Vorspann,
 * Code-Zäune, HTML-Auszeichnung (etwa Tabellen als HTML), Link- und Schriftzeichen; Text wörtlich.
 */
export function namensVorschlag(text: string, art: DokumentArt, ersatz: string): string {
  const markdown = art === 'markdown';
  const inhalt = markdown ? seiteAnalysieren(text.replace(AUSZEICHNUNG, ' '), { mitCode: false }).klartext : text.replace(/^\uFEFF/, '');
  const zeile = inhalt
    .split(/\r\n|\r|\n/)
    .map((z) => (markdown ? z.replace(AUSZEICHNUNG, ' ') : z).replace(/\s+/g, ' ').trim())
    .find((z) => (art === 'markdown' ? LESBAR.test(z) : z !== ''));
  const kurz = (zeile ?? '').slice(0, Math.min(60, NAME_HOECHSTLAENGE));
  return dateinameFuer(kurz, art, ersatz);
}
