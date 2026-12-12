/**
 * Tabellen im Markdown: immer GFM mit Spaltenausrichtung. Was GFM nicht fasst (Zellfarben, verbundene
 * Zellen, Kopfspalte, Tabelle ohne Kopfzeile), steht als unsichtbarer Kommentar direkt unter der Tabelle
 * (`<!-- kt:tabelle {...} -->`, die Notiz); andere Programme zeigen eine normale Tabelle. Eine Zelle hält genau einen
 * Absatz: Text, Auszeichnung, Links, Formeln und Bilder im Text, Zeilenumbrüche als `<br>`.
 * Alte HTML-Tabellen `<table class="kt-tabelle">` werden weiter gelesen; Blöcke ihrer Zellen werden dabei zu Text
 * der Zelle, und gespeichert wird GFM.
 */
import type { JSONContent, MarkdownLexerConfiguration, MarkdownParseHelpers, MarkdownRendererHelpers, MarkdownToken } from '@tiptap/core';
import { htmlInneresLesen } from '../../../../markdown/htmlblock';
import { innereBloecke } from '../../../../markdown/marked';

export const ZELL_FARBEN = ['grau', 'braun', 'orange', 'gelb', 'gruen', 'blau', 'lila', 'pink', 'rot'] as const;
export type ZellFarbe = (typeof ZELL_FARBEN)[number];
export type Ausrichtung = 'left' | 'center' | 'right';

export const TABELLEN_KLASSE = 'kt-tabelle';
export const ZELL_KLASSE = 'kt-zelle-';

export function istZellFarbe(wert: unknown): wert is ZellFarbe {
  return typeof wert === 'string' && (ZELL_FARBEN as readonly string[]).includes(wert);
}

function istAusrichtung(wert: unknown): wert is Ausrichtung {
  return wert === 'left' || wert === 'center' || wert === 'right';
}

/** Farbname aus einer Klassenliste (`kt-zelle-blau`). */
export function farbeAusKlasse(klassen: string | null | undefined): ZellFarbe | null {
  for (const klasse of (klassen ?? '').split(/\s+/)) {
    if (klasse.startsWith(ZELL_KLASSE) && istZellFarbe(klasse.slice(ZELL_KLASSE.length))) return klasse.slice(ZELL_KLASSE.length) as ZellFarbe;
  }
  return null;
}

// ---------- Raster ----------

type Zeile = JSONContent[];

function zeilenVon(tabelle: JSONContent): Zeile[] {
  return (tabelle.content ?? []).map((zeile) => zeile.content ?? []);
}

function istKopf(zelle: JSONContent): boolean {
  return zelle.type === 'tableHeader';
}

function spanne(wert: unknown): number {
  return typeof wert === 'number' && wert > 1 ? wert : 1;
}

function ausrichtungVon(zelle: JSONContent | undefined): Ausrichtung | null {
  const wert = zelle?.attrs?.align;
  return istAusrichtung(wert) ? wert : null;
}

/** Platz im Raster: die Zelle, die dort beginnt, oder die Zelle, die ihn überdeckt. */
interface Platz {
  zelle: JSONContent;
  beginnt: boolean;
}

/** Raster der Tabelle (Zeilen x Spalten) aus Zellen mit Verbindungen über Zeilen und Spalten. */
export function rasterVon(tabelle: JSONContent): Platz[][] {
  const raster: Platz[][] = [];
  zeilenVon(tabelle).forEach((zeile, z) => {
    raster[z] ??= [];
    let s = 0;
    for (const zelle of zeile) {
      while (raster[z][s]) s++;
      const zeilen = spanne(zelle.attrs?.rowspan);
      const spalten = spanne(zelle.attrs?.colspan);
      for (let dz = 0; dz < zeilen; dz++) {
        for (let ds = 0; ds < spalten; ds++) (raster[z + dz] ??= [])[s + ds] = { zelle, beginnt: dz === 0 && ds === 0 };
      }
      s += spalten;
    }
  });
  const breite = Math.max(0, ...raster.map((zeile) => zeile.length));
  // Lücken (ungleich lange Zeilen aus alten Dateien) bleiben leere Zellen.
  return raster.map((zeile) => Array.from({ length: breite }, (_, s) => zeile[s] ?? { zelle: { type: 'tableCell' }, beginnt: true }));
}

// ---------- Notiz unter der Tabelle ----------

/** Was GFM nicht fasst; jedes Feld steht nur da, wenn es gebraucht wird. */
export interface TabellenNotiz {
  /** Die erste Zeile ist keine Kopfzeile (GFM schreibt sie trotzdem als Kopf). */
  kopfzeile?: false;
  /** Die erste Spalte besteht aus Kopfzellen. */
  kopfspalte?: true;
  /** Farbe je Platz im Raster (Zeile, Spalte), am Ende gekürzt; null ohne Farbe. */
  farben?: (ZellFarbe | null)[][];
  /**
   * Plätze [Zeile, Spalte] im Raster, deren Zellart von Kopfzeile und Kopfspalte abweicht: dort steht eine Textzelle
   * statt einer Kopfzelle oder umgekehrt (etwa nach "Spalte links" vor der Kopfspalte oder aus alten HTML-Tabellen).
   */
  umgekehrt?: [number, number][];
  /** Verbundene Zellen als [Zeile, Spalte, Zeilen, Spalten] im Raster. */
  verbunden?: [number, number, number, number][];
}

/** Ist der Platz (z, s) nach Kopfzeile und Kopfspalte der Notiz eine Kopfzelle? */
function kopfNachNotiz(notiz: TabellenNotiz, z: number, s: number): boolean {
  const kopfzeile = notiz.kopfzeile !== false;
  if (z === 0 && kopfzeile) return true;
  return s === 0 && notiz.kopfspalte === true;
}

const istPlatz = (v: unknown, laenge: number): boolean => Array.isArray(v) && v.length === laenge && v.every((x) => Number.isInteger(x) && x >= 0);

const NOTIZ_ANFANG = '<!-- kt:tabelle ';
const NOTIZ_ENDE = ' -->';
/** Notiz in der Zeile direkt unter der Tabelle oder nach genau einer Leerzeile. */
const NOTIZ_MUSTER = /^\n?(?:[ \t]*\n)? {0,3}<!-- kt:tabelle (\{.*?\}) -->[ \t]*(?=\n|$)/;

/**
 * Schneller Vorabblick: Beginnt hier eine GFM-Tabelle (Kopf mit Strich, Trennzeile), und steht danach eine Notiz?
 * Nur dann liest der Tokenizer die Tabelle selbst; sonst bleibt alles beim gewohnten Weg.
 */
export function notizFolgtVielleicht(src: string): boolean {
  return /^[^\n]*\|[^\n]*\n[ \t|:]*-[ \t|:-]*(?:\n|$)/.test(src) && src.includes(NOTIZ_ANFANG);
}

export function notizSchreiben(notiz: TabellenNotiz): string {
  return Object.keys(notiz).length ? `${NOTIZ_ANFANG}${JSON.stringify(notiz)}${NOTIZ_ENDE}` : '';
}

/** Liest die Notiz aus ihrem JSON; Unbekanntes und Unpassendes fällt weg. */
export function notizLesen(json: string): TabellenNotiz {
  let roh: unknown;
  try {
    roh = JSON.parse(json);
  } catch {
    return {};
  }
  if (!roh || typeof roh !== 'object') return {};
  const r = roh as Record<string, unknown>;
  const notiz: TabellenNotiz = {};
  if (r.kopfzeile === false) notiz.kopfzeile = false;
  if (r.kopfspalte === true) notiz.kopfspalte = true;
  if (Array.isArray(r.farben)) {
    notiz.farben = r.farben.map((zeile) => (Array.isArray(zeile) ? zeile.map((f) => (istZellFarbe(f) ? f : null)) : []));
  }
  if (Array.isArray(r.umgekehrt)) notiz.umgekehrt = r.umgekehrt.filter((v): v is [number, number] => istPlatz(v, 2));
  if (Array.isArray(r.verbunden)) notiz.verbunden = r.verbunden.filter((v): v is [number, number, number, number] => istPlatz(v, 4));
  return notiz;
}

/** Notiz der Tabelle: nur, was die GFM-Tabelle selbst nicht zeigt. */
export function notizVon(tabelle: JSONContent): TabellenNotiz {
  const raster = rasterVon(tabelle);
  const notiz: TabellenNotiz = {};
  if (!raster.length) return notiz;
  const kopfzeile = raster[0].every((p) => istKopf(p.zelle));
  if (!kopfzeile) notiz.kopfzeile = false;
  const rumpf = raster.slice(kopfzeile ? 1 : 0);
  if (rumpf.length && rumpf.every((zeile) => istKopf(zeile[0].zelle))) notiz.kopfspalte = true;
  const farben = raster.map((zeile) => zeile.map((p) => (p.beginnt && istZellFarbe(p.zelle.attrs?.farbe) ? (p.zelle.attrs!.farbe as ZellFarbe) : null)));
  const gekuerzt = farben.map((zeile) => {
    let ende = zeile.length;
    while (ende > 0 && zeile[ende - 1] === null) ende--;
    return zeile.slice(0, ende);
  });
  while (gekuerzt.length && !gekuerzt.at(-1)!.length) gekuerzt.pop();
  if (gekuerzt.length) notiz.farben = gekuerzt;
  const umgekehrt: [number, number][] = [];
  raster.forEach((zeile, z) => zeile.forEach((p, s) => {
    if (p.beginnt && istKopf(p.zelle) !== kopfNachNotiz(notiz, z, s)) umgekehrt.push([z, s]);
  }));
  if (umgekehrt.length) notiz.umgekehrt = umgekehrt;
  const verbunden: [number, number, number, number][] = [];
  raster.forEach((zeile, z) => zeile.forEach((p, s) => {
    const zeilen = spanne(p.zelle.attrs?.rowspan);
    const spalten = spanne(p.zelle.attrs?.colspan);
    if (p.beginnt && (zeilen > 1 || spalten > 1)) verbunden.push([z, s, zeilen, spalten]);
  }));
  if (verbunden.length) notiz.verbunden = verbunden;
  return notiz;
}

function leer(zelle: JSONContent): boolean {
  return (zelle.content ?? []).every((block) => !block.content?.length);
}

/**
 * Wendet die Notiz auf eine gelesene GFM-Tabelle an (ein Raster ohne Verbindungen). Was nicht mehr passt, etwa weil
 * ein anderes Programm Zeilen entfernt oder in verdeckte Zellen geschrieben hat, bleibt ungenutzt: Kein Inhalt geht
 * verloren.
 */
export function notizAnwenden(tabelle: JSONContent, notiz: TabellenNotiz): JSONContent {
  const zeilen = zeilenVon(tabelle).map((zeile) => zeile.map((zelle) => ({ ...zelle, attrs: { ...zelle.attrs } })));
  if (notiz.kopfzeile === false) zeilen[0] = (zeilen[0] ?? []).map((zelle) => ({ ...zelle, type: 'tableCell' }));
  if (notiz.kopfspalte) {
    zeilen.forEach((zeile, z) => {
      if (zeile[0] && (z > 0 || notiz.kopfzeile === false)) zeile[0] = { ...zeile[0], type: 'tableHeader' };
    });
  }
  for (const [z, s] of notiz.umgekehrt ?? []) {
    const zelle = zeilen[z]?.[s];
    if (zelle) zeilen[z][s] = { ...zelle, type: kopfNachNotiz(notiz, z, s) ? 'tableCell' : 'tableHeader' };
  }
  notiz.farben?.forEach((reihe, z) => reihe.forEach((farbe, s) => {
    const zelle = zeilen[z]?.[s];
    if (zelle && farbe) zelle.attrs = { ...zelle.attrs, farbe };
  }));
  const verdeckt = new Set<string>();
  for (const [z, s, hoch, breit] of notiz.verbunden ?? []) {
    const plaetze: string[] = [];
    let passt = hoch >= 1 && breit >= 1 && (hoch > 1 || breit > 1);
    for (let dz = 0; dz < hoch && passt; dz++) {
      for (let ds = 0; ds < breit && passt; ds++) {
        const zelle = zeilen[z + dz]?.[s + ds];
        const schluessel = `${z + dz},${s + ds}`;
        if (!zelle || verdeckt.has(schluessel) || ((dz || ds) && !leer(zelle))) passt = false;
        else if (dz || ds) plaetze.push(schluessel);
      }
    }
    // Die Zelle selbst darf nicht schon verdeckt oder verbunden sein.
    if (!passt || verdeckt.has(`${z},${s}`) || spanne(zeilen[z][s].attrs?.rowspan) > 1 || spanne(zeilen[z][s].attrs?.colspan) > 1) continue;
    for (const p of plaetze) verdeckt.add(p);
    zeilen[z][s].attrs = { ...zeilen[z][s].attrs, rowspan: hoch, colspan: breit };
  }
  const content = zeilen.map((zeile, z) => ({ type: 'tableRow', content: zeile.filter((_, s) => !verdeckt.has(`${z},${s}`)) }));
  return { ...tabelle, content };
}

// ---------- Schreiben ----------

/** Senkrechte Striche maskieren, schon maskierte Zeichen bleiben. */
export function strichMaskieren(text: string): string {
  return text.replace(/\\.|\|/g, (treffer) => (treffer === '|' ? '\\|' : treffer));
}

/**
 * Text der Zelle in einer Zeile; Umbrüche als `<br>`. Ihr Absatz geht denselben Weg wie jeder Absatz (`renderChild`):
 * So sieht die Maskierung jeden Text in ihm unter seinen Geschwistern (hinter einer Formel, einer nackten Adresse, am
 * Ende der Zelle). Blockzeichen maskiert er hier nicht (basis/absatz.ts): In einer Zelle bedeuten sie nichts. Ohne
 * `renderChild` (andere Tiptap-Fassung) bleibt nur sein Inhalt ohne Elternknoten; die Rundlauftests der Zellen fallen
 * dann auf.
 */
function zellText(zelle: JSONContent, h: MarkdownRendererHelpers): string {
  const absaetze = (zelle.content ?? []).filter((block) => block.content?.length);
  const absatzSchreiben = (absatz: JSONContent, i: number) => (h.renderChild ? h.renderChild(absatz, i) : h.renderChildren(absatz.content!));
  const roh = absaetze.map(absatzSchreiben).join('\n');
  const einzeilig = roh.replace(/(?: {2,}|\\)?\r?\n[ \t]*/g, '<br>').trim();
  return strichMaskieren(einzeilig);
}

function trennzeichen(ausrichtung: Ausrichtung | null, breite: number): string {
  const striche = '-'.repeat(Math.max(3, breite));
  if (ausrichtung === 'left') return `:${striche.slice(1)}`;
  if (ausrichtung === 'right') return `${striche.slice(1)}:`;
  if (ausrichtung === 'center') return `:${striche.slice(2)}:`;
  return striche;
}

function auffuellen(text: string, breite: number): string {
  return text + ' '.repeat(Math.max(0, breite - text.length));
}

/**
 * GFM-Tabelle aus dem Raster: Eine verbundene Zelle steht an ihrem ersten Platz, die verdeckten Plätze bleiben leer.
 * Die Ausrichtung einer Spalte ist die ihrer obersten Zelle, die dort beginnt (GFM kennt sie nur je Spalte).
 */
export function gfmSchreiben(tabelle: JSONContent, h: MarkdownRendererHelpers): string {
  const raster = rasterVon(tabelle);
  const texte = raster.map((zeile) => zeile.map((p) => (p.beginnt ? zellText(p.zelle, h) : '')));
  const breiten = texte[0].map((_, s) => Math.max(3, ...texte.map((zeile) => zeile[s].length)));
  const ausrichtungen = raster[0].map((_, s) => ausrichtungVon(raster.find((zeile) => zeile[s].beginnt)?.[s].zelle));
  const zeileSchreiben = (zellen: string[]) => `| ${zellen.map((t, s) => auffuellen(t, breiten[s])).join(' | ')} |`;
  const trenner = `| ${ausrichtungen.map((a, s) => trennzeichen(a, breiten[s])).join(' | ')} |`;
  return [zeileSchreiben(texte[0]), trenner, ...texte.slice(1).map(zeileSchreiben)].join('\n');
}

/** Tabelle als GFM, darunter nach einer Leerzeile die Notiz, falls nötig. */
export function tabelleSchreiben(tabelle: JSONContent, h: MarkdownRendererHelpers): string {
  if (!tabelle.content?.length || !rasterVon(tabelle)[0]?.length) return '';
  const notiz = notizSchreiben(notizVon(tabelle));
  return notiz ? `${gfmSchreiben(tabelle, h)}\n\n${notiz}` : gfmSchreiben(tabelle, h);
}

// ---------- GFM-Tabelle mit Notiz lesen ----------

export interface TabellenToken extends MarkdownToken {
  type: 'table';
  ktNotiz?: TabellenNotiz;
}

/**
 * Hängt eine Notiz direkt unter der Tabelle an deren Token: `raw` wächst um die Notiz, die dann nicht als
 * HTML-Block gelesen wird. Ohne Notiz bleibt das Token, wie es ist.
 */
export function notizAnhaengen(token: MarkdownToken | undefined, src: string): MarkdownToken | undefined {
  if (!token?.raw || token.type !== 'table') return token;
  const treffer = NOTIZ_MUSTER.exec(src.slice(token.raw.length));
  if (!treffer) return token;
  return { ...token, raw: src.slice(0, token.raw.length + treffer[0].length), ktNotiz: notizLesen(treffer[1]) } as TabellenToken;
}

// ---------- HTML-Tabelle lesen ----------

export interface HtmlZelle {
  kopf: boolean;
  colspan: number;
  rowspan: number;
  align: Ausrichtung | null;
  farbe: ZellFarbe | null;
  /** Markdown im Inneren der Zelle. */
  inhalt: string;
}

export interface HtmlTabelle {
  raw: string;
  zeilen: HtmlZelle[][];
}

const RAHMEN_TAGS = new Set(['table', 'thead', 'tbody', 'tfoot', 'tr']);
const ZELL_TAGS = new Set(['td', 'th']);

function attributeLesen(text: string): Map<string, string> | null {
  const ergebnis = new Map<string, string>();
  const muster = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let rest = text.trim().replace(/\/$/, '');
  for (const treffer of rest.matchAll(muster)) ergebnis.set(treffer[1].toLowerCase(), treffer[2] ?? treffer[3] ?? treffer[4] ?? '');
  rest = rest.replace(muster, '').trim();
  return rest ? null : ergebnis;
}

function tabellenAttributeErlaubt(attribute: Map<string, string>): boolean {
  for (const [name, wert] of attribute) {
    if (name !== 'class' || wert.trim().split(/\s+/).some((k) => k && k !== TABELLEN_KLASSE)) return false;
  }
  return true;
}

function zelleAnlegen(kopf: boolean, attribute: Map<string, string>): HtmlZelle | null {
  const zelle: HtmlZelle = { kopf, colspan: 1, rowspan: 1, align: null, farbe: null, inhalt: '' };
  for (const [name, wert] of attribute) {
    if (name === 'colspan' || name === 'rowspan') {
      const zahl = Number.parseInt(wert, 10);
      if (!(zahl >= 1)) return null;
      zelle[name] = zahl;
    } else if (name === 'align' && istAusrichtung(wert.toLowerCase())) {
      zelle.align = wert.toLowerCase() as Ausrichtung;
    } else if (name === 'style' && /^\s*text-align\s*:\s*(left|center|right)\s*;?\s*$/i.test(wert)) {
      zelle.align = /(left|center|right)/i.exec(wert)![1].toLowerCase() as Ausrichtung;
    } else if (name === 'class' && farbeAusKlasse(wert) && wert.trim().split(/\s+/).length === 1) {
      zelle.farbe = farbeAusKlasse(wert);
    } else {
      return null;
    }
  }
  return zelle;
}

/**
 * Inhalt einer Zelle (Text direkt nach dem Tag): ab der nächsten Zeile gelesen wie jedes Innere eines HTML-Blocks
 * (src/markdown/htmlblock.ts), führende und abschließende Leerzeilen entfallen.
 */
function inhaltSaeubern(text: string): string {
  return htmlInneresLesen(text.replace(/^[ \t]*\n/, ''))
    .replace(/^[ \t]*\n+/, '')
    .replace(/\n[ \t]*$/, '')
    .replace(/\n+$/, '')
    .replace(/^\s+$/, '');
}

interface Leser {
  zeilen: HtmlZelle[][];
  zeile: HtmlZelle[] | null;
  zelle: HtmlZelle | null;
  zellStart: number;
}

function zelleBeenden(leser: Leser, src: string, bis: number): void {
  if (!leser.zelle) return;
  leser.zelle.inhalt = inhaltSaeubern(src.slice(leser.zellStart, bis));
  leser.zeile?.push(leser.zelle);
  leser.zelle = null;
}

function zeileBeenden(leser: Leser, src: string, bis: number): void {
  zelleBeenden(leser, src, bis);
  if (leser.zeile) leser.zeilen.push(leser.zeile);
  leser.zeile = null;
}

/** Liest eine HTML-Tabelle am Anfang von `src`; null bei allem, was nicht sicher verlustfrei ist. */
export function htmlTabelleLesen(src: string): HtmlTabelle | null {
  if (!/^ {0,3}<table[\s>]/i.test(src)) return null;
  const leser: Leser = { zeilen: [], zeile: null, zelle: null, zellStart: 0 };
  const tagMuster = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g;
  let letztesEnde = 0;
  let geoeffnet = false;
  // Tabellen im Markdown einer Zelle: ihre Tags gehören zum Inhalt der Zelle, bis die innerste schließt.
  let innen = 0;
  for (let treffer = tagMuster.exec(src); treffer; treffer = tagMuster.exec(src)) {
    const [ganz, schluss, rohName, rohAttribute] = treffer;
    const name = rohName.toLowerCase();
    const zwischen = src.slice(letztesEnde, treffer.index);
    letztesEnde = treffer.index + ganz.length;
    if (!leser.zelle && zwischen.trim()) return null;
    if (leser.zelle && name === 'table' && (!schluss || innen > 0)) {
      innen += schluss ? -1 : 1;
      continue;
    }
    if (innen > 0) continue;
    if (leser.zelle && !RAHMEN_TAGS.has(name) && !ZELL_TAGS.has(name)) continue;
    if (name === 'table') {
      if (schluss) {
        zeileBeenden(leser, src, treffer.index);
        return tabelleAbschliessen(src, leser, letztesEnde);
      }
      if (geoeffnet) return null;
      const attribute = attributeLesen(rohAttribute);
      if (!attribute || !tabellenAttributeErlaubt(attribute)) return null;
      geoeffnet = true;
    } else if (name === 'tr') {
      if (rohAttribute.trim()) return null;
      zeileBeenden(leser, src, treffer.index);
      if (!schluss) leser.zeile = [];
    } else if (ZELL_TAGS.has(name)) {
      zelleBeenden(leser, src, treffer.index);
      if (schluss) continue;
      const attribute = attributeLesen(rohAttribute);
      const zelle = attribute ? zelleAnlegen(name === 'th', attribute) : null;
      if (!zelle) return null;
      leser.zeile ??= [];
      leser.zelle = zelle;
      leser.zellStart = letztesEnde;
    } else if (name === 'thead' || name === 'tbody' || name === 'tfoot') {
      if (rohAttribute.trim()) return null;
      zeileBeenden(leser, src, treffer.index);
    } else {
      return null;
    }
  }
  return null;
}

function tabelleAbschliessen(src: string, leser: Leser, ende: number): HtmlTabelle | null {
  const zeilenRest = /^[ \t]*(?:\n|$)/.exec(src.slice(ende));
  if (!zeilenRest || leser.zeilen.length === 0) return null;
  return { raw: src.slice(0, ende + zeilenRest[0].length), zeilen: leser.zeilen };
}

// ---------- Anbindung an den Markdown-Leser ----------

export interface HtmlTabellenToken extends MarkdownToken {
  type: 'ktHtmlTabelle';
  zeilen: { zelle: Omit<HtmlZelle, 'inhalt'>; inhalt: string; tokens: MarkdownToken[] }[][];
}

export function htmlTabelleTokenisieren(src: string, lexer: MarkdownLexerConfiguration): HtmlTabellenToken | undefined {
  const tabelle = htmlTabelleLesen(src);
  if (!tabelle) return undefined;
  return {
    type: 'ktHtmlTabelle',
    raw: tabelle.raw,
    zeilen: tabelle.zeilen.map((zeile) =>
      zeile.map(({ inhalt, ...zelle }) => ({ zelle, inhalt, tokens: inhalt ? innereBloecke(lexer, inhalt) : [] })),
    ),
  };
}

const UMBRUCH: JSONContent = { type: 'hardBreak' };

/** Text mit Umbrüchen als Inhalt eines Absatzes. */
function textMitUmbruechen(text: string): JSONContent[] {
  return text.split('\n').flatMap((zeile, i) => [...(i ? [UMBRUCH] : []), ...(zeile ? [{ type: 'text', text: zeile }] : [])]);
}

/** Ein Block aus einer alten HTML-Zelle: seine Knoten und sein Markdown. */
export interface ZellBlock {
  knoten: JSONContent[];
  markdown: string;
}

/**
 * Inhalt einer alten HTML-Zelle als genau ein Absatz, Block für Block, getrennt durch Umbrüche: Ein Absatz
 * bringt seinen Text mit Auszeichnung mit; von anderen Blöcken (Liste, Code, Hinweisbox, Tabelle) wird ihr Markdown
 * zum Text der Zelle. So geht nichts verloren, und gespeichert wird eine GFM-Zelle.
 */
export function zellAbsatz(bloecke: ZellBlock[]): JSONContent {
  const teile = bloecke.map(({ knoten, markdown }) =>
    knoten.every((k) => k.type === 'paragraph')
      ? knoten.filter((k) => k.content?.length).flatMap((k, i) => [...(i ? [UMBRUCH] : []), ...k.content!])
      : textMitUmbruechen(markdown),
  ).filter((teil) => teil.length);
  const inhalt = teile.flatMap((teil, i) => [...(i ? [UMBRUCH] : []), ...teil]);
  return inhalt.length ? { type: 'paragraph', content: inhalt } : { type: 'paragraph' };
}

export function htmlTabelleZuDokument(token: HtmlTabellenToken, h: MarkdownParseHelpers): JSONContent {
  const zeilen = token.zeilen.map((zeile) =>
    h.createNode(
      'tableRow',
      {},
      zeile.map(({ zelle, tokens }) => {
        const attrs: Record<string, unknown> = { colspan: zelle.colspan, rowspan: zelle.rowspan };
        if (zelle.align) attrs.align = zelle.align;
        if (zelle.farbe) attrs.farbe = zelle.farbe;
        const bloecke = tokens.filter((t) => t.type !== 'space').map((t) => ({ knoten: h.parseChildren([t]), markdown: (t.raw ?? '').replace(/\s+$/, '') }));
        return h.createNode(zelle.kopf ? 'tableHeader' : 'tableCell', attrs, [zellAbsatz(bloecke)]);
      }),
    ),
  );
  return h.createNode('table', undefined, zeilen);
}
