/**
 * Erkannte Wörter im Schreibfeld: aus der Antwort des Dienstes handschrift-erkennen (Schnittstelle im Repo
 * Handschrift, docs/SCHNITTSTELLE.md) werden Vorschauwörter mit Rahmen, Kandidaten und Zuverlässigkeit; Korrekturen
 * (löschen, trennen, verbinden, ersetzen) und der fertige Text sind reine Funktionen darüber.
 */
import type { Einfuegung } from '../../editor/vertrag';
import { neueKennung } from '../modell';
import type { ErkanntesZeichenfeld } from './zeichen';

export interface Rahmen {
  x: number;
  y: number;
  breite: number;
  hoehe: number;
}

/** Antwort des Dienstes, soweit MarkdownCraft sie braucht (Sync-Dienst: markdowncraft_sync/anbindungen/handschrift.py). */
export interface Lesarten {
  system?: string | null;
  bildmodell?: string | null;
}
export interface ErkanntesWort {
  text: string;
  rahmen: Rahmen;
  striche: string[];
  zuverlaessigkeit: number | null;
  lesarten?: Lesarten;
}
export interface ErkannteZeile {
  text: string;
  rahmen: Rahmen;
  striche: string[];
  woerter: ErkanntesWort[];
  woerter_zugeordnet?: boolean;
}
export interface Erkannt {
  text: string;
  zeilen: ErkannteZeile[];
  /** Je Eingabefeld des Auftrags (`zeichen.ts`); ohne Eingabefelder leer. */
  zeichen?: ErkanntesZeichenfeld[];
  erkenner?: string[];
  hinweise?: string[];
  ms?: number;
}

/** Ein Wort der Vorschau. `zeile` zählt die Zeilen des Abschnitts von oben. */
export interface VorschauWort {
  id: string;
  text: string;
  rahmen: Rahmen;
  zeile: number;
  zuverlaessigkeit: number | null;
  /** Andere Lesarten der Erkenner, ohne den Text selbst und ohne Doppelte. */
  kandidaten: string[];
}

/** Kennung eines neuen Vorschauworts. */
export function wortId(): string {
  return neueKennung('w');
}

function kandidatenAus(text: string, lesarten: Lesarten | undefined): string[] {
  const alle = [lesarten?.system, lesarten?.bildmodell].map((l) => (l ?? '').trim()).filter((l) => l && l !== text);
  return [...new Set(alle)];
}

/**
 * Wörter einer Zeile, deren Zuordnung der Dienst nicht sicher fand (`woerter_zugeordnet: false`), tragen alle den Rahmen
 * der Zeile; damit sie nicht übereinander liegen, teilt diese Funktion die Zeile nach der Länge der Wörter auf.
 */
export function rahmenVerteilen(zeile: Rahmen, texte: readonly string[]): Rahmen[] {
  const gewichte = texte.map((t) => Math.max(1, t.length) + 1);
  const summe = gewichte.reduce((a, b) => a + b, 0);
  let x = zeile.x;
  return gewichte.map((g) => {
    const breite = (zeile.breite * g) / summe;
    const r = { x, y: zeile.y, breite, hoehe: zeile.hoehe };
    x += breite;
    return r;
  });
}

/** Vorschauwörter aus einer Antwort des Dienstes, Zeile für Zeile von oben. */
export function vorschauAus(erkannt: Erkannt, neueId: () => string = wortId): VorschauWort[] {
  const woerter: VorschauWort[] = [];
  erkannt.zeilen.forEach((zeile, nummer) => {
    const liste = zeile.woerter.filter((w) => w.text.trim());
    const rahmen = zeile.woerter_zugeordnet === false ? rahmenVerteilen(zeile.rahmen, liste.map((w) => w.text)) : liste.map((w) => w.rahmen);
    liste.forEach((w, i) => {
      const text = w.text.trim();
      woerter.push({
        id: neueId(),
        text,
        rahmen: { ...rahmen[i] },
        zeile: nummer,
        zuverlaessigkeit: typeof w.zuverlaessigkeit === 'number' ? w.zuverlaessigkeit : null,
        kandidaten: kandidatenAus(text, w.lesarten),
      });
    });
  });
  return woerter;
}

/** Ist das Wort unsicher gelesen (beide Erkenner uneins)? Ohne Zuverlässigkeit (nur ein Erkenner) nie. */
export function unsicher(wort: Pick<VorschauWort, 'zuverlaessigkeit'>, grenze: number): boolean {
  return wort.zuverlaessigkeit !== null && wort.zuverlaessigkeit < grenze;
}

export function ohne(woerter: readonly VorschauWort[], ids: readonly string[]): VorschauWort[] {
  const weg = new Set(ids);
  return woerter.filter((w) => !weg.has(w.id));
}

/** Text eines Worts tauschen (Kandidat gewählt): der alte Text wird selbst zum Kandidaten. */
export function waehlen(woerter: readonly VorschauWort[], id: string, text: string): VorschauWort[] {
  return woerter.map((w) => {
    if (w.id !== id) return w;
    const kandidaten = [w.text, ...w.kandidaten].filter((k) => k !== text);
    return { ...w, text, kandidaten: [...new Set(kandidaten)], zuverlaessigkeit: null };
  });
}

/** Wort neu geschrieben: Text und Kandidaten aus der Erkennung der neuen Striche, Rahmen bleibt. */
export function ersetzen(woerter: readonly VorschauWort[], id: string, neu: readonly VorschauWort[]): VorschauWort[] {
  const i = woerter.findIndex((w) => w.id === id);
  if (i < 0) return [...woerter];
  const alt = woerter[i];
  if (neu.length === 0) return ohne(woerter, [id]);
  const text = neu.map((w) => w.text).join(' ');
  const kandidaten = neu.length === 1 ? neu[0].kandidaten : [];
  const zuverlaessigkeit = neu.length === 1 ? neu[0].zuverlaessigkeit : null;
  return [...woerter.slice(0, i), { ...alt, text, kandidaten: [...new Set([...kandidaten, alt.text])].filter((k) => k !== text), zuverlaessigkeit }, ...woerter.slice(i + 1)];
}

/** Wort an der Stelle `anteil` (0 bis 1 der Breite) in zwei teilen; nach Buchstaben gerechnet, nie leer. */
export function trennen(woerter: readonly VorschauWort[], id: string, anteil: number, neueId: () => string = wortId): VorschauWort[] {
  const i = woerter.findIndex((w) => w.id === id);
  if (i < 0) return [...woerter];
  const w = woerter[i];
  const zeichen = [...w.text];
  if (zeichen.length < 2) return [...woerter];
  const schnitt = Math.min(zeichen.length - 1, Math.max(1, Math.round(anteil * zeichen.length)));
  const linksBreite = w.rahmen.breite * (schnitt / zeichen.length);
  const links: VorschauWort = { ...w, text: zeichen.slice(0, schnitt).join(''), rahmen: { ...w.rahmen, breite: linksBreite }, kandidaten: [], zuverlaessigkeit: null };
  const rechts: VorschauWort = {
    ...w,
    id: neueId(),
    text: zeichen.slice(schnitt).join(''),
    rahmen: { ...w.rahmen, x: w.rahmen.x + linksBreite, breite: w.rahmen.breite - linksBreite },
    kandidaten: [],
    zuverlaessigkeit: null,
  };
  return [...woerter.slice(0, i), links, rechts, ...woerter.slice(i + 1)];
}

export function vereinigt(a: Rahmen, b: Rahmen): Rahmen {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, breite: Math.max(a.x + a.breite, b.x + b.breite) - x, hoehe: Math.max(a.y + a.hoehe, b.y + b.hoehe) - y };
}

/** Zwei benachbarte Wörter zu einem verbinden (Kandidaten: beide Lesarten mit Leerzeichen). */
export function verbinden(woerter: readonly VorschauWort[], links: string, rechts: string): VorschauWort[] {
  const i = woerter.findIndex((w) => w.id === links);
  const j = woerter.findIndex((w) => w.id === rechts);
  if (i < 0 || j !== i + 1) return [...woerter];
  const a = woerter[i];
  const b = woerter[j];
  const neu: VorschauWort = { ...a, text: a.text + b.text, rahmen: vereinigt(a.rahmen, b.rahmen), kandidaten: [`${a.text} ${b.text}`], zuverlaessigkeit: null };
  return [...woerter.slice(0, i), neu, ...woerter.slice(j + 1)];
}

const SATZZEICHEN_DANACH = /\s+([.,;:!?)\]}%])/g;
const SATZZEICHEN_DAVOR = /([(\[{])\s+/g;

/**
 * Nach diesen Wörtern ist ein Strich ein Ergänzungsstrich ("Ein- und Ausgang", "Ein- u. Ausgang", "Ein- und/oder
 * Ausgang"): Die Wörter bleiben getrennt.
 */
const NACH_ERGAENZUNGSSTRICH = new Set([
  'und', 'oder', 'sowie', 'bis', 'bzw', 'beziehungsweise', 'respektive', 'resp', 'als', 'wie', 'statt', 'anstatt',
  'u', 'o', 'noch', 'vs', 'versus', 'und/oder',
]);

/**
 * Ein Wort mit Strich am Ende (`links`) und das Wort danach (`rechts`): das ganze Wort, oder null, wenn beide Wörter
 * bleiben. `amZeilenende` sagt, ob `links` im Schreibfeld am Ende einer Zeile stand und `rechts` in der nächsten Zeile
 * begann (nach der Lage der Striche); nur dann ist ein Strich vor kleinem Buchstaben ein Trennstrich.
 * - Trennstrich am Zeilenende, er fällt weg ("Bespre-" "chung": "Besprechung").
 * - Bindestrich, er bleibt: mitten in der Zeile ("Deutsch-" "französische": "Deutsch-französische"), vor Großbuchstabe
 *   oder Ziffer ("E-" "Mail": "E-Mail", "Nord-" "Süd": "Nord-Süd"), nach einem einzelnen Zeichen, einer Ziffer oder
 *   einem Großbuchstaben ("x-" "beliebig", "3-" "fach", "pH-" "wert").
 * - Ergänzungsstrich vor "und", "oder" und ähnlichen: null ("Ein-" "und": "Ein- und").
 * - Strich nach einem Zeichen, das kein Buchstabe und keine Ziffer ist: null ("10,-" "pro": "10,- pro").
 */
export function getrenntesWort(links: string, rechts: string, amZeilenende: boolean): string | null {
  if (!/[\p{L}\p{N}]-$/u.test(links) || !/^[\p{L}\p{N}]/u.test(rechts)) return null;
  const stamm = links.slice(0, -1);
  if (!/^\p{Ll}/u.test(rechts)) return links + rechts;
  if (NACH_ERGAENZUNGSSTRICH.has(rechts.replace(/[.,;:!?]+$/, ''))) return null;
  if (!amZeilenende || [...stamm].length === 1 || /[\p{N}\p{Lu}]$/u.test(stamm)) return links + rechts;
  return stamm + rechts;
}

/**
 * Fertiger Text eines Abschnitts: Wörter einer Zeile mit Leerzeichen, Zeilen hintereinander (das Feld ist ein Strom,
 * keine Absätze); ein Wort über das Zeilenende verbindet `getrenntesWort` (die Erkennung liest die Zeilen nach der Lage
 * der Striche). Satzzeichen stehen ohne Leerzeichen am Wort.
 */
export function abschnittText(woerter: readonly VorschauWort[]): string {
  const zeilen: string[][] = [];
  for (const w of woerter) {
    (zeilen[w.zeile] ??= []).push(w.text);
  }
  let text: string[] = [];
  for (const zeile of zeilen.filter((z) => z && z.length)) {
    const verbunden = text.length ? getrenntesWort(text[text.length - 1], zeile[0], true) : null;
    text = verbunden === null ? [...text, ...zeile] : [...text.slice(0, -1), verbunden, ...zeile.slice(1)];
  }
  return text.join(' ').replace(SATZZEICHEN_DANACH, '$1').replace(SATZZEICHEN_DAVOR, '$1').trim();
}

/**
 * Wörter eines Abschnitts trennen: `oben` (etwa die oberste Zeile des Felds, sie geht in den Text) und der Rest. Geht
 * das letzte Wort von `oben` in der nächsten Zeile weiter (`getrenntesWort`, wie bei `abschnittText`), bleibt der
 * Wortteil nicht oben: Er steht vor dem ersten Wort des Rests, so geht das Wort später ganz in den Text.
 */
export function zeileAbtrennen(woerter: readonly VorschauWort[], istOben: (w: VorschauWort) => boolean): { oben: VorschauWort[]; rest: VorschauWort[] } {
  const oben = woerter.filter(istOben);
  const rest = woerter.filter((w) => !istOben(w));
  const letztes = oben.at(-1);
  const erstes = rest[0];
  const text = letztes && erstes && erstes.zeile > letztes.zeile ? getrenntesWort(letztes.text, erstes.text, true) : null;
  if (!letztes || !erstes || text === null) return { oben, rest };
  const kandidaten = erstes.kandidaten.map((k) => getrenntesWort(letztes.text, k, true) ?? `${letztes.text} ${k}`);
  const verbunden: VorschauWort = { ...erstes, text, kandidaten };
  return { oben: oben.slice(0, -1), rest: [verbunden, ...rest.slice(1)] };
}

/** Letztes Wort vor der Schreibmarke: bis zum Leerraum oder einem Baustein (`\ufffc`, etwa ein Bild). */
const WORT_DAVOR = /[^\s\ufffc]+$/;
const ERSTES_WORT = /^\S+/;

function gemeinsamerAnfang(a: string, b: string): number {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return i;
}

/**
 * Text für die Schreibmarke; `davor` ist der Text des Absatzes vor ihr. Ein Leerzeichen davor, wenn davor ein Zeichen
 * steht und der Text nicht mit einem Satzzeichen beginnt; am Anfang eines Absatzes, nach Leerraum und nach öffnender
 * Klammer keins. Endet `davor` mit einem Wort und Strich ("Schreib-"), gilt `getrenntesWort` über die Grenze:
 * Stand das Wort im Schreibfeld am Zeilenende (`amZeilenende`, nur wenn es aus dem Feld kam), fällt ein Trennstrich weg
 * ("feld" ergibt "Schreibfeld", `ersetzt` 1); sonst bleibt der Strich ohne Leerzeichen dahinter ("Deutsch-französische",
 * "E-Mail"). Nach einem Ergänzungsstrich ("Ein- und") bleibt das Leerzeichen.
 */
export function anSchreibmarke(text: string, davor: string, amZeilenende: boolean): Einfuegung {
  if (!text) return { text: '', ersetzt: 0 };
  const links = WORT_DAVOR.exec(davor)?.[0];
  const rechts = ERSTES_WORT.exec(text)?.[0];
  const verbunden = links && rechts ? getrenntesWort(links, rechts, amZeilenende) : null;
  if (links && rechts && verbunden !== null) {
    const bleibt = gemeinsamerAnfang(links, verbunden);
    return { text: verbunden.slice(bleibt) + text.slice(rechts.length), ersetzt: links.length - bleibt };
  }
  if (!davor || /[\s(\[{"']$/.test(davor)) return { text, ersetzt: 0 };
  if (/^[.,;:!?)\]}%]/.test(text)) return { text, ersetzt: 0 };
  return { text: ` ${text}`, ersetzt: 0 };
}

/** `text` hinter `davor`, wie an der Schreibmarke (`anSchreibmarke`). */
export function anfuegen(davor: string, text: string, amZeilenende: boolean): string {
  const einfuegung = anSchreibmarke(text, davor, amZeilenende);
  return davor.slice(0, davor.length - einfuegung.ersetzt) + einfuegung.text;
}
