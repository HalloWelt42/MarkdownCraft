/**
 * Reine Pfadlogik für relative POSIX-Pfade im Arbeitsbereich (ohne führenden Schrägstrich, ohne "..").
 * Dazu Dateinamen aus Titeln und natürliche Sortierung. Anker nach GitHub-Regel stehen in `markdown/anker.ts`.
 */
import type { RelPfad } from '../ablage/schnittstelle';
import { sprache } from '../sprachen/sprachen';

export const MARKDOWN_ENDUNGEN = ['.md', '.markdown'] as const;
/**
 * Handschrift-Notiz (FORMAT.md): eine Endung aus zwei Teilen. `endung` und `ohneEndung` behandeln sie als
 * Ganzes, damit Stamm und Endung beim Umbenennen, Verschieben und Kopieren zusammenbleiben.
 */
export const HANDSCHRIFT_ENDUNG = '.handschrift.svg';
/** Ordner der Handschrift im Bereich (FORMAT.md, Abschnitt Handschrift); dort entstehen neue Notizen ohne Ort. */
export const HANDSCHRIFT_ORDNER = 'Handschrift';
/** Datei, die einen Ordner zum Heft der Handschrift macht (Stufe 4; FORMAT.md, Abschnitt Handschrift). */
export const HEFT_DATEI = 'heft.json';
/** Datei, die einen Ordner zur Scanmappe macht (FORMAT.md, Abschnitt Scanmappe). */
export const MAPPE_DATEI = 'mappe.json';
/** Ordner, in dem neue Scanmappen entstehen. */
export const SCAN_ORDNER = 'Scans';
/** Datei, die einen Ordner zum Notizkalender macht (FORMAT.md, Abschnitt Notizkalender). */
export const KALENDER_DATEI = 'kalender.json';
/** Ordner, in dem neue Kalender entstehen. */
export const KALENDER_ORDNER = 'Kalender';
/** Datei, die einen Ordner zum gemalten Bild macht (FORMAT.md, Abschnitt Malerei). */
export const MALEREI_DATEI = 'malerei.json';
/** Ordner, in dem neue Bilder entstehen. */
export const MALEREI_ORDNER = 'Malerei';
/** Bilddateien, die als Seite einer Scanmappe zählen. */
export const SCAN_BILD_ENDUNGEN = ['.jpg', '.jpeg', '.png', '.webp'] as const;
export const SEITEN_ENDUNGEN = ['.md', '.markdown', '.txt', HANDSCHRIFT_ENDUNG] as const;
export const ORDNERSEITEN_NAMEN = ['index', 'readme'] as const;
/**
 * Reine Textdateien: öffnen nie im Markdown-Editor, sondern im schlichten Texteditor. `.txt` ist zugleich eine Seite im
 * Baum; die übrigen zeigt der Baum nur mit "Alle Dateien zeigen".
 */
export const REINTEXT_ENDUNGEN = [
  '.txt', '.text', '.log', '.csv', '.tsv', '.json', '.jsonl', '.yaml', '.yml', '.toml', '.ini', '.cfg', '.conf', '.xml', '.env',
] as const;

/**
 * Wie ein Dokument bearbeitet wird: Markdown im Editor mit Blöcken, Text wörtlich im schlichten Texteditor,
 * Handschrift auf der Schreibseite mit Stift.
 */
export type DokumentArt = 'markdown' | 'text' | 'handschrift';

/** Endung einer neuen Datei je Dokumentart. */
export const ENDUNG_JE_ART: Record<DokumentArt, string> = { markdown: '.md', text: '.txt', handschrift: HANDSCHRIFT_ENDUNG };

/** Zerlegt und bereinigt: "." entfällt, ".." geht eine Ebene hoch; null, wenn der Pfad die Wurzel verlässt. */
export function normalisieren(pfad: string): RelPfad | null {
  const teile: string[] = [];
  for (const teil of pfad.replace(/\\/g, '/').split('/')) {
    if (teil === '' || teil === '.') continue;
    if (teil === '..') {
      if (teile.length === 0) return null;
      teile.pop();
      continue;
    }
    teile.push(teil);
  }
  return teile.join('/');
}

export function teile(pfad: RelPfad): string[] {
  return pfad === '' ? [] : pfad.split('/');
}

export function verbinden(...stuecke: (string | undefined | null)[]): RelPfad {
  return stuecke.filter((s): s is string => !!s).join('/').replace(/\/+/g, '/').replace(/^\/|\/$/g, '');
}

/** Elternordner; "" für Einträge in der Wurzel. */
export function elternPfad(pfad: RelPfad): RelPfad {
  const i = pfad.lastIndexOf('/');
  return i < 0 ? '' : pfad.slice(0, i);
}

export function dateiName(pfad: RelPfad): string {
  return pfad.slice(pfad.lastIndexOf('/') + 1);
}

/** Ist der Name eine Handschrift-Notiz (`<Titel>.handschrift.svg`)? */
export function istHandschrift(name: string): boolean {
  const basis = dateiName(name).toLowerCase();
  return basis.length > HANDSCHRIFT_ENDUNG.length && basis.endsWith(HANDSCHRIFT_ENDUNG);
}

/** Stelle, an der die Endung beginnt (zweiteilig bei Handschrift); -1 ohne Endung. */
function endungsStelle(basis: string): number {
  if (istHandschrift(basis)) return basis.length - HANDSCHRIFT_ENDUNG.length;
  const i = basis.lastIndexOf('.');
  return i <= 0 ? -1 : i;
}

/** Endung klein mit Punkt, etwa ".md" oder ".handschrift.svg"; "" ohne Endung. */
export function endung(name: string): string {
  const basis = dateiName(name);
  const i = endungsStelle(basis);
  return i < 0 ? '' : basis.slice(i).toLowerCase();
}

export function ohneEndung(name: string): string {
  const basis = dateiName(name);
  const i = endungsStelle(basis);
  return i < 0 ? basis : basis.slice(0, i);
}

export function istSeitenDatei(name: string): boolean {
  return (SEITEN_ENDUNGEN as readonly string[]).includes(endung(name));
}

export function istMarkdown(name: string): boolean {
  return (MARKDOWN_ENDUNGEN as readonly string[]).includes(endung(name));
}

export function istReinText(name: string): boolean {
  return (REINTEXT_ENDUNGEN as readonly string[]).includes(endung(name));
}

/** Markdown nur mit `.md`/`.markdown`, Handschrift mit `.handschrift.svg`, alles andere ist wörtlicher Text. */
export function dokumentArt(name: string): DokumentArt {
  if (istHandschrift(name)) return 'handschrift';
  return istMarkdown(name) ? 'markdown' : 'text';
}

export function istOrdnerSeitenName(name: string): boolean {
  return istSeitenDatei(name) && !istHandschrift(name) && (ORDNERSEITEN_NAMEN as readonly string[]).includes(ohneEndung(name).toLowerCase());
}

/**
 * Verborgen ist, was in einem Teil des Pfads mit einem Punkt beginnt (`.klartext/`, `.git/`, `.DS_Store`): Es steht
 * nicht im Baum, nicht in der Suche und nicht in einem Export.
 */
export function istVerborgen(pfad: RelPfad): boolean {
  return teile(pfad).some((teil) => teil.startsWith('.'));
}

/** Liegt `pfad` in `ordner` oder ist es selbst? */
export function liegtIn(pfad: RelPfad, ordner: RelPfad): boolean {
  return ordner === '' || pfad === ordner || pfad.startsWith(`${ordner}/`);
}

/** Tiefster Ordner, in dem `a` und `b` beide liegen ("" ist die Wurzel). */
export function gemeinsamerOrdner(a: RelPfad, b: RelPfad): RelPfad {
  const ta = teile(a);
  const tb = teile(b);
  let gleich = 0;
  while (gleich < ta.length && gleich < tb.length && ta[gleich] === tb[gleich]) gleich++;
  return ta.slice(0, gleich).join('/');
}

/** Ersetzt den Anfang `alt` durch `neu`, falls `pfad` darin liegt; sonst null. */
export function praefixTauschen(pfad: RelPfad, alt: RelPfad, neu: RelPfad): RelPfad | null {
  if (pfad === alt) return neu;
  if (alt !== '' && pfad.startsWith(`${alt}/`)) return verbinden(neu, pfad.slice(alt.length + 1));
  return null;
}

/** Relativer Weg von der Datei `von` zum Ziel `nach`, etwa "../Ordner/Seite.md". */
export function relativerPfad(von: RelPfad, nach: RelPfad): string {
  const basis = teile(elternPfad(von));
  const ziel = teile(nach);
  let gemeinsam = 0;
  while (gemeinsam < basis.length && gemeinsam < ziel.length - 1 && basis[gemeinsam] === ziel[gemeinsam]) gemeinsam++;
  const hoch = basis.length - gemeinsam;
  return [...Array<string>(hoch).fill('..'), ...ziel.slice(gemeinsam)].join('/') || dateiName(nach);
}

/** Löst einen relativen Verweis der Datei `basis` auf; null, wenn er die Wurzel verlässt. */
export function aufloesen(basis: RelPfad, verweis: string): RelPfad | null {
  if (verweis.startsWith('/')) return normalisieren(verweis);
  return normalisieren(verbinden(elternPfad(basis), verweis));
}

/** Zeichen, die in Dateinamen auf gängigen Systemen verboten oder heikel sind. */
const VERBOTEN = /[/\\:*?"<>|#^[\]\u0000-\u001f\u007f]/g;
const RESERVIERT = /^(con|prn|aux|nul|com\d|lpt\d)$/i;
export const NAME_HOECHSTLAENGE = 120;

/** Dateiname (ohne Endung) aus einem Titel; verbotene Zeichen werden zu "-". */
export function dateinameAusTitel(titel: string, ersatz: string): string {
  let name = titel.normalize('NFC').replace(VERBOTEN, '-').replace(/\s+/g, ' ').trim();
  name = name.replace(/^[.\s]+|[.\s]+$/g, '');
  if (name.length > NAME_HOECHSTLAENGE) name = ganzeZeichenBis(name, NAME_HOECHSTLAENGE).trim();
  if (!name || RESERVIERT.test(name)) return ersatz;
  return name;
}

/** Der Anfang eines Textes mit höchstens `laenge` UTF-16-Einheiten, ohne ein Zeichen aus zwei Einheiten zu teilen. */
function ganzeZeichenBis(text: string, laenge: number): string {
  let aus = '';
  for (const zeichen of text) {
    if (aus.length + zeichen.length > laenge) break;
    aus += zeichen;
  }
  return aus;
}

/** Erster freier Name: "Name", dann "Name 2", "Name 3" (Groß- und Kleinschreibung zählt nicht). */
export function eindeutigerName(stamm: string, endungMitPunkt: string, belegt: Iterable<string>, trenner = ' ', start = 2): string {
  const vergeben = new Set([...belegt].map((n) => n.toLowerCase()));
  const frei = (name: string) => !vergeben.has(name.toLowerCase());
  if (frei(stamm + endungMitPunkt)) return stamm + endungMitPunkt;
  for (let n = start; ; n++) {
    const versuch = `${stamm}${trenner}${n}${endungMitPunkt}`;
    if (frei(versuch)) return versuch;
  }
}

export const natuerlich = new Intl.Collator(sprache(), { numeric: true, sensitivity: 'base' });

/** Prüft einen einzelnen Namensbestandteil. */
export function gueltigerName(name: string): boolean {
  return name !== '' && name !== '.' && name !== '..' && !/[/\\\u0000]/.test(name);
}
