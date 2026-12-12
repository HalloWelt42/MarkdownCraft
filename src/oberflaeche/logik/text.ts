/**
 * Kleine Textauswertungen: Wörter, Zeichen und Lesezeit, Überschriften aus Markdown (für die Quelltextansicht),
 * verständliche Zeitangaben. Anker bildet die eine Regel in `markdown/anker.ts`, damit Quelltext und
 * Editor dieselben Sprungziele haben.
 */
import type { Node as PMNode } from '@tiptap/pm/model';
import { AnkerVergabe } from '../../markdown/anker';
import { findeUnterseiten, htmlZeichenLesen, UNTERSEITEN_ANFANG, ueberschriftInZeile } from '../../markdown/dialekt';
import { HTML_IM_TEXT } from '../../markdown/htmlzeichen';
import { vorspannFinden } from '../../markdown/vorspann';
import { T } from '../../texte/huelle';
import { sprache } from '../../sprachen/sprachen';

export function woerter(text: string): number {
  return text.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
}

export function zeichen(text: string): number {
  return [...text.replace(/\r?\n/g, '')].length;
}

/**
 * Text eines Bausteins im Editor beim Zählen: Formeln mit ihrem LaTeX, so wie der Quelltext sie zählt; andere Bausteine
 * (Bilder, Einbettungen) trennen nur Wörter.
 */
function bausteinText(knoten: PMNode): string {
  const latex: unknown = knoten.attrs.latex;
  return typeof latex === 'string' ? ` ${latex} ` : ' ';
}

/** Text eines Dokuments im Editor zum Zählen von Wörtern, Zeichen und Lesezeit: ohne Markdown-Zeichen, mit Code und Formeln. */
export function zaehlText(dokument: PMNode): string {
  return dokument.textBetween(0, dokument.content.size, '\n', bausteinText);
}

/** Lesezeit nach dem eingestellten Tempo, auf ganze Minuten gerundet. */
export interface Lesezeit {
  stunden: number;
  minuten: number;
  /** Es gibt Text, aber er ist in weniger als einer Minute gelesen. */
  unterEinerMinute: boolean;
}

/** Lesezeit einer Seite; null, wenn es nichts zu lesen gibt (leere Seite). */
export function lesezeit(anzahlWoerter: number, woerterJeMinute: number): Lesezeit | null {
  if (anzahlWoerter <= 0 || woerterJeMinute <= 0) return null;
  const genau = anzahlWoerter / woerterJeMinute;
  const gerundet = Math.round(genau);
  return { stunden: Math.floor(gerundet / 60), minuten: gerundet % 60, unterEinerMinute: genau < 1 };
}

export function lesezeitText(zeit: Lesezeit): string {
  if (zeit.unterEinerMinute) return T.status.lesezeitKurz;
  return T.status.lesezeit(zeit.stunden, zeit.minuten);
}

export interface TextUeberschrift {
  ebene: number;
  text: string;
  /** Inhalt der Überschrift, wie er in der Datei steht (Inline-Markdown). */
  roh: string;
  anker: string;
  /** Zeilennummer ab 1. */
  zeile: number;
}

/** Anzahl der Zeilen des Vorspanns (0 ohne), nach derselben Regel wie im Editor (`vorspannFinden`). */
function zeilenDesVorspanns(markdown: string): number {
  const vorspann = vorspannFinden(markdown);
  if (!vorspann) return 0;
  return vorspann.text.split(/\r?\n/).length - (vorspann.text.endsWith('\n') ? 1 : 0);
}

/** Zeilen des Markdowns außerhalb von Code-Zäunen und Vorspann, mit Zeilennummer ab 1. */
function textZeilen(markdown: string): { zeile: number; text: string }[] {
  const zeilen = markdown.split(/\r?\n/);
  const ergebnis: { zeile: number; text: string }[] = [];
  let zaun: string | null = null;
  const start = zeilenDesVorspanns(markdown);
  for (let i = start; i < zeilen.length; i++) {
    const z = zeilen[i];
    const zaunM = /^\s{0,3}(`{3,}|~{3,})/.exec(z);
    if (zaunM) {
      if (zaun === null) zaun = zaunM[1][0];
      else if (zaunM[1][0] === zaun) zaun = null;
      continue;
    }
    if (!zaun) ergebnis.push({ zeile: i + 1, text: z });
  }
  return ergebnis;
}

/** Überschriften außerhalb von Code-Zäunen und Vorspann: ATX und Aufklapper mit Überschrift als Titel. */
export function ueberschriftenAusMarkdown(markdown: string): TextUeberschrift[] {
  const ergebnis: TextUeberschrift[] = [];
  const anker = new AnkerVergabe();
  for (const { zeile, text: z } of textZeilen(markdown)) {
    const kopf = ueberschriftInZeile(z);
    if (!kopf) continue;
    const text = htmlZeichenLesen(kopf.text.replace(/[*_`~=]/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1'));
    ergebnis.push({ ebene: kopf.ebene, text, roh: kopf.text, anker: anker.anker(text), zeile });
  }
  return ergebnis;
}

/**
 * Enthält die Seite einen Unterseiten-Block (`<!-- kt:unterseiten -->`, FORMAT.md)? Dann zeigt sie ihre
 * Unterseiten schon im Text, und die Liste am Seitenende entfällt (keine doppelten Ansichten).
 */
export function hatUnterseitenBlock(markdown: string): boolean {
  const zeilen = textZeilen(markdown).map((z) => z.text);
  // Dieselbe Regel wie beim Lesen: Nur ein vollständiger Block mit Anfangs- und Endmarke zählt.
  return zeilen.some((z, i) => z.trimStart().startsWith(UNTERSEITEN_ANFANG) && findeUnterseiten(zeilen.slice(i).join('\n')) !== null);
}

/** So weit darf ein Zeitpunkt in der Zukunft liegen (Uhren gehen auseinander) und gilt noch als "gerade eben". */
const ZUKUNFT_TOLERANZ_MS = 5 * 60_000;

/** Lässt sich der Zeitpunkt als Datum zeigen? Sonst zeigen die Zeitangaben nichts statt "Invalid Date". */
function gueltig(zeitpunkt: number): boolean {
  return Number.isFinite(zeitpunkt) && !Number.isNaN(new Date(zeitpunkt).getTime());
}

/**
 * Wie lange her, solange es weniger als ein Tag ist: "gerade eben", "vor 5 Minuten", "vor 2 Stunden". Liegt der
 * Zeitpunkt mehr als die Toleranz in der Zukunft (falsche Uhr), gilt er nicht als kürzlich; dann steht das Datum da.
 */
function vorKurzem(zeitpunkt: number, jetzt: number): string | undefined {
  if (zeitpunkt - jetzt > ZUKUNFT_TOLERANZ_MS) return undefined;
  const sekunden = Math.round((jetzt - zeitpunkt) / 1000);
  if (sekunden < 60) return T.zeit.gerade;
  const minuten = Math.floor(sekunden / 60);
  if (minuten < 60) return T.zeit.minuten(minuten);
  const stunden = Math.floor(minuten / 60);
  if (stunden < 24) return T.zeit.stunden(stunden);
  return undefined;
}

/** "gerade eben", "vor 5 Minuten", "vor 2 Stunden", sonst "am 3. Dezember 2026, 14:05"; ungültig leer. */
export function wannText(zeitpunkt: number, jetzt = Date.now()): string {
  if (!gueltig(zeitpunkt)) return '';
  const kurz = vorKurzem(zeitpunkt, jetzt);
  if (kurz) return kurz;
  const datum = new Date(zeitpunkt).toLocaleString(sprache(), { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  return T.zeit.am(datum);
}

/**
 * Kurz für eine enge Spalte (Liste der Startseite): bis zu einem Tag wie `wannText`, danach nur das Datum,
 * "30.09." im laufenden Jahr, sonst "30.09.2025". Die volle Angabe (`wannText`) gehört dann in Titel und Bildschirmleser.
 */
export function wannKurz(zeitpunkt: number, jetzt = Date.now()): string {
  if (!gueltig(zeitpunkt)) return '';
  const kurz = vorKurzem(zeitpunkt, jetzt);
  if (kurz) return kurz;
  const datum = new Date(zeitpunkt);
  const imJahr = datum.getFullYear() === new Date(jetzt).getFullYear();
  return datum.toLocaleDateString(sprache(), imJahr ? { day: '2-digit', month: '2-digit' } : { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** Uhrzeit eines Zeitpunkts, an einem anderen Tag mit Datum: "22:41", "1.12. 22:41", im Vorjahr "1.12.2025 22:41". */
export function uhrzeitText(zeitpunkt: number, jetzt = Date.now()): string {
  const d = new Date(zeitpunkt);
  const heute = new Date(jetzt);
  const uhr = d.toLocaleTimeString(sprache(), { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === heute.toDateString()) return uhr;
  const jahr = d.getFullYear() === heute.getFullYear() ? '' : String(d.getFullYear());
  return `${d.getDate()}.${d.getMonth() + 1}.${jahr} ${uhr}`;
}

/**
 * Erste Zeilen einer Seite als schlichter Text für die Vorschaukarte: ohne Vorspann, Überschriften, Code-Zäune
 * und Markdown-Zeichen; mit `anker` ab dem Abschnitt dieser Überschrift.
 */
export function vorschauText(markdown: string, anker?: string, hoechstens = 240): string {
  const zeilen = markdown.split(/\r?\n/);
  let ab = zeilenDesVorspanns(markdown);
  if (anker) {
    const treffer = ueberschriftenAusMarkdown(markdown).find((u) => u.anker === anker);
    if (treffer) ab = treffer.zeile;
  }
  const teile: string[] = [];
  let laenge = 0;
  let zaun = false;
  for (const roh of zeilen.slice(ab)) {
    if (/^\s{0,3}(`{3,}|~{3,})/.test(roh)) {
      zaun = !zaun;
      continue;
    }
    if (zaun || /^\s{0,3}#{1,6}\s/.test(roh) || /^\s*(<!--.*-->|\[TOC\]|-{3,}|\|.*\|)\s*$/.test(roh)) continue;
    const text = textOhneZeichen(roh);
    if (!text) continue;
    teile.push(text);
    laenge += text.length + 1;
    if (laenge >= hoechstens) break;
  }
  const alles = teile.join(' ');
  return alles.length > hoechstens ? `${alles.slice(0, hoechstens - 4).trimEnd()} ...` : alles;
}

function textOhneZeichen(zeile: string): string {
  return zeile
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2')
    .replace(/\[\[([^\]]*)\]\]/g, (_, ziel: string) => ziel.split('#')[0].split('/').pop() ?? ziel)
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(HTML_IM_TEXT, '')
    .replace(/^\s*(>\s*)+(\[![a-z]+\]\s*)?/i, '')
    .replace(/^\s*([-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?/, '')
    .replace(/(\*\*|__|==|~~|\*|`|\^)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
