/**
 * Tonnotizen: Angaben einer Notiz, wie der Sync-Dienst sie aus der Vertonung durchreicht, ihr Verweis in einer
 * Seite und der Text, den MarkdownCraft daraus macht. Ton und Transkript liegen nur in der Vertonung.
 *
 * In der Datei steht eine Zeile `[Titel](~tonnotizen/<Kennung> "tonnotiz")` (FORMAT.md): lesbar ohne MarkdownCraft und ohne
 * feste Adresse eines Dienstes.
 */

import { TONNOTIZ_VORSILBE } from '../kern/links';

export type NotizArt = 'ton' | 'video' | 'text';

export interface TonVerwendung {
  app: string;
  /** Kennung der Seite bei der App, die sie nennt. */
  kennung: string;
  titel: string;
  adresse: string | null;
}

export interface Tonnotiz {
  id: string;
  name: string;
  ordner: string;
  art: NotizArt;
  dauer: number | null;
  aufgenommen: Date | null;
  /** Es gibt schon Text. */
  mitText: boolean;
  /** Anfang des Textes. */
  anfang: string;
  verwendet: TonVerwendung[];
  /** Ein Auftrag arbeitet gerade daran (Text holen, anhängen); `fortschritt` 0 bis 1, wenn bekannt. */
  arbeit: { fortschritt: number | null } | null;
}

export interface TonAbschnitt {
  start: number;
  ende: number;
  text: string;
  sprecher: string | null;
}

export interface TonOrdner {
  ordner: string;
  /** Nur was direkt darin liegt; Unterordner zählen für sich. */
  anzahl: number;
}

/**
 * Ordner zum Ansehen: ohne die, in denen nur weitere Ordner liegen. Was hier mit 0 steht, ist wirklich leer
 * und lässt sich löschen.
 */
export const ordnerMitInhalt = (alle: readonly TonOrdner[]): TonOrdner[] =>
  alle.filter((o) => o.ordner && (o.anzahl > 0 || !alle.some((u) => u.ordner.startsWith(`${o.ordner}/`))));

/** Sortierung der Ordner, je Gerät gemerkt. */
export const ORDNER_SORTIERUNGEN = ['name', 'nameAb', 'anzahl'] as const;
export type OrdnerSortierung = (typeof ORDNER_SORTIERUNGEN)[number];

const nachName = (a: TonOrdner, b: TonOrdner): number => a.ordner.localeCompare(b.ordner, 'de', { numeric: true, sensitivity: 'base' });
export function ordnerSortieren(alle: readonly TonOrdner[], art: OrdnerSortierung): TonOrdner[] {
  return [...alle].sort(art === 'anzahl' ? (a, b) => b.anzahl - a.anzahl || nachName(a, b) : art === 'nameAb' ? (a, b) => nachName(b, a) : nachName);
}

/** Ordner, deren Name alle Wörter enthält oder in denen der Dienst Notizen gefunden hat (`treffer`: Anzahl je Ordner). */
export function ordnerFinden(alle: readonly TonOrdner[], suche: string, treffer: ReadonlyMap<string, number> | null): TonOrdner[] {
  const woerter = suche.toLocaleLowerCase('de').split(/\s+/).filter(Boolean);
  return woerter.length ? alle.filter((o) => treffer?.get(o.ordner) || woerter.every((w) => o.ordner.toLocaleLowerCase('de').includes(w))) : [...alle];
}

export interface TonListe {
  gesamt: number;
  /** Alle Notizen, ohne Suche und Ordner. */
  alle: number;
  ordner: TonOrdner[];
  eintraege: Tonnotiz[];
}

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function tonnotizVerweis(id: string): string {
  return `${TONNOTIZ_VORSILBE}${id}`;
}

/** Kennung der Notiz aus einem Verweis; null, wenn er nicht auf eine Tonnotiz zeigt. */
export function tonnotizKennung(verweis: string): string | null {
  if (!verweis.startsWith(TONNOTIZ_VORSILBE)) return null;
  const id = verweis.slice(TONNOTIZ_VORSILBE.length);
  return UUID.test(id) ? id.toLowerCase() : null;
}

/** Kennungen aller Tonnotizen, auf die ein Markdown-Text zeigt, ohne Doppel. */
export function tonnotizenImText(text: string): string[] {
  if (!text.includes(TONNOTIZ_VORSILBE)) return [];
  const gefunden = text.matchAll(/~tonnotizen\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/gi);
  return [...new Set([...gefunden].map((t) => t[1].toLowerCase()))];
}

// ---------- Antworten des Dienstes ----------

type Roh = Record<string, unknown>;

function objekt(wert: unknown): Roh {
  if (!wert || typeof wert !== 'object' || Array.isArray(wert)) throw new Error('unlesbar');
  return wert as Roh;
}

const text = (wert: unknown): string => (typeof wert === 'string' ? wert : '');
const zahl = (wert: unknown): number | null => (typeof wert === 'number' && Number.isFinite(wert) ? wert : null);
const liste = (wert: unknown): unknown[] => (Array.isArray(wert) ? wert : []);

export function tonnotizAus(wert: unknown): Tonnotiz {
  const r = objekt(wert);
  const id = text(r.id);
  if (!UUID.test(id)) throw new Error('unlesbar');
  // Die letzte Änderung der Datei nur, wenn die Vertonung die Aufnahmezeit noch nicht nennt: Sie rückt bei jedem Umzug weiter
  const zeit = new Date(text(r.aufgenommen_am) || text(r.geaendert_am));
  return {
    id: id.toLowerCase(),
    name: text(r.name),
    ordner: text(r.ordner),
    art: r.art === 'video' || r.art === 'text' ? r.art : 'ton',
    dauer: zahl(r.dauer_s),
    aufgenommen: Number.isNaN(zeit.getTime()) ? null : zeit,
    mitText: !!r.transkript_id,
    anfang: text(r.anfang),
    verwendet: liste(r.verwendet).map((v) => {
      const o = objekt(v);
      return { app: text(o.app), kennung: text(o.kennung), titel: text(o.titel), adresse: text(o.adresse) || null };
    }),
    arbeit: r.auftrag ? { fortschritt: zahl(objekt(r.auftrag).fortschritt) } : null,
  };
}

export function tonlisteAus(wert: unknown): TonListe {
  const r = objekt(wert);
  return {
    gesamt: zahl(r.gesamt) ?? 0,
    alle: zahl(r.alle) ?? 0,
    ordner: liste(r.ordner).map((o) => ({ ordner: text(objekt(o).ordner), anzahl: zahl(objekt(o).anzahl) ?? 0 })),
    eintraege: liste(r.eintraege).map(tonnotizAus),
  };
}

export function abschnitteAus(wert: unknown): TonAbschnitt[] {
  return liste(wert).map((a) => {
    const o = objekt(a);
    return { start: zahl(o.start) ?? 0, ende: zahl(o.ende) ?? 0, text: text(o.text).trim(), sprecher: text(o.sprecher) || null };
  }).filter((a) => a.text);
}

// ---------- Text für Seiten ----------

/** Ab dieser Pause beginnt ein neuer Absatz. */
const PAUSE_S = 1.5;
/** Ein Absatz über dieser Länge endet am nächsten Satz. */
const ABSATZ_ZEICHEN = 600;

/** Absätze aus den Abschnitten: neu nach einer Pause, bei anderem Sprecher oder wenn einer sehr lang wird. */
export function absaetzeAus(abschnitte: readonly TonAbschnitt[]): string[] {
  const mehrere = new Set(abschnitte.map((a) => a.sprecher).filter(Boolean)).size > 1;
  const absaetze: string[] = [];
  let davor: TonAbschnitt | null = null;
  for (const a of abschnitte) {
    const letzter = absaetze.at(-1);
    const neu = !davor || a.start - davor.ende >= PAUSE_S || (mehrere && a.sprecher !== davor.sprecher) || (letzter?.length ?? 0) > ABSATZ_ZEICHEN;
    if (neu) absaetze.push(mehrere && a.sprecher && a.sprecher !== davor?.sprecher ? `${a.sprecher}: ${a.text}` : a.text);
    else absaetze[absaetze.length - 1] = `${letzter} ${a.text}`;
    davor = a;
  }
  return absaetze;
}

/** Einzelne Sätze, für Aufgaben. */
export function saetzeAus(abschnitte: readonly TonAbschnitt[], sprache?: string): string[] {
  const zerleger = new Intl.Segmenter(sprache, { granularity: 'sentence' });
  return absaetzeAus(abschnitte.map((a) => ({ ...a, sprecher: null }))).flatMap((absatz) => [...zerleger.segment(absatz)].map((s) => s.segment.trim()).filter(Boolean));
}

/** Der ganze Text zum Kopieren und Vorlesen. */
export function ganzerText(abschnitte: readonly TonAbschnitt[]): string {
  return absaetzeAus(abschnitte).join('\n\n');
}

/** Zeichen, die am Anfang oder im Text in Markdown etwas bedeuten, bekommen einen Schrägstrich. */
export function alsMarkdown(wert: string): string {
  return wert.replace(/[\\`*_[\]<>~|$]/g, '\\$&').replace(/^(\s*)([#+-]|\d+[.)])(?=\s|$)/, (_ganz, leer: string, zeichen: string) => `${leer}${zeichen.slice(0, -1)}\\${zeichen.slice(-1)}`);
}

/** Zeile mit dem Verweis auf die Notiz, wie sie in einer Seite steht. */
export function tonnotizZeile(notiz: Pick<Tonnotiz, 'id' | 'name'>): string {
  return `[${notiz.name.replace(/[\\[\]]/g, '\\$&')}](${tonnotizVerweis(notiz.id)} "tonnotiz")`;
}

/** Eine Seite aus der Notiz: oben der Ton, darunter ihr Text. */
export function seiteAus(notiz: Pick<Tonnotiz, 'id' | 'name'>, abschnitte: readonly TonAbschnitt[]): string {
  return [tonnotizZeile(notiz), ...absaetzeAus(abschnitte).map(alsMarkdown)].join('\n\n') + '\n';
}

/** Dauer als mm:ss, ab einer Stunde h:mm:ss. */
export function dauerZiffern(sekunden: number): string {
  const s = Math.max(0, Math.floor(sekunden));
  const zwei = (n: number) => String(n).padStart(2, '0');
  const stunden = Math.floor(s / 3600);
  return `${stunden ? `${stunden}:` : ''}${zwei(Math.floor(s / 60) % 60)}:${zwei(s % 60)}`;
}

/** Fasst eine Wellenform auf `anzahl` Balken zusammen (je der lauteste Wert). */
export function balken(werte: readonly number[], anzahl: number): number[] {
  if (!werte.length || anzahl < 1) return [];
  return Array.from({ length: anzahl }, (_, i) => {
    const von = Math.floor((i * werte.length) / anzahl);
    const bis = Math.max(von + 1, Math.floor(((i + 1) * werte.length) / anzahl));
    return Math.max(...werte.slice(von, bis));
  });
}
