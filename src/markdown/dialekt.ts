/**
 * Schreibweisen des MarkdownCraft-Dialekts (siehe docs/FORMAT.md) als reine Erkennungsfunktionen.
 * Die Tiptap-Erweiterungen nutzen sie in ihren Tokenizern; hier steht keine Oberfläche.
 */
import { findeNotiz, findeSpanne, findeZeilenNotiz, notizSchreiben } from './notiz';
import { BEHAELTER_NAMEN, findeZaunzeile } from './behaelter';
import { istPalettenFarbe, type PalettenFarbe } from './palette';

// ---------- Hinweisboxen ----------

export const HINWEIS_TYPEN = ['note', 'info', 'tip', 'important', 'success', 'warning', 'caution', 'error', 'neutral'] as const;
export type HinweisTyp = (typeof HINWEIS_TYPEN)[number];

const HINWEIS_ALIASE: Record<string, HinweisTyp> = { danger: 'caution', default: 'neutral' };

export function istHinweisTyp(wert: string): wert is HinweisTyp {
  return (HINWEIS_TYPEN as readonly string[]).includes(wert);
}

/** Typ einer gelesenen Box: bekannte Typen und Aliase klein, unbekannte wörtlich. */
export function hinweisTypLesen(geschrieben: string): string {
  const klein = geschrieben.toLowerCase();
  if (istHinweisTyp(klein)) return klein;
  return HINWEIS_ALIASE[klein] ?? geschrieben;
}

/** Wie der Typ in die Datei kommt: die vorgefundene Schreibweise, solange sie denselben Typ meint. */
export function hinweisTypSchreiben(typ: string, schreibweise: string | null): string {
  return schreibweise && hinweisTypLesen(schreibweise) === typ ? schreibweise : typ;
}

export interface HinweisKopf {
  schreibweise: string;
  titel: string;
}

/** Erste Zeile einer Box: `[!typ]` mit optionalem Titel. */
export function hinweisKopfLesen(zeile: string): HinweisKopf | null {
  const treffer = /^\[!([A-Za-z][\w-]*)\](?:[ \t]+(.*?))?[ \t]*$/.exec(zeile);
  return treffer ? { schreibweise: treffer[1], titel: treffer[2] ?? '' } : null;
}

// ---------- Farben ----------

export { FARB_PALETTE, istPalettenFarbe, type PalettenFarbe } from './palette';

// ---------- Inline-Schreibweisen ----------

export interface InlineTreffer {
  raw: string;
  inhalt: string;
}

/** `^x^`: kein Leerzeichen innen (Pandoc-Regel), `\^` ist ein Zeichen. */
export function findeHochgestellt(src: string): InlineTreffer | null {
  const treffer = /^\^((?:\\.|[^\s^\\])+)\^/.exec(src);
  return treffer ? { raw: treffer[0], inhalt: treffer[1] } : null;
}

export interface MarkierungsTreffer extends InlineTreffer {
  /** Farbe aus der Notiz dahinter (`==x==<!-- kt:mark blau -->`), nur Namen der Palette; sonst null (gelb). */
  farbe: PalettenFarbe | null;
}

/**
 * `==x==`: innen kein Leerraum am Rand und kein `==`, ein einzelnes `=` ist erlaubt, `\=` ist ein Zeichen. Dieselbe
 * Regel gilt für die Maskierung (maskierung.ts), damit wörtlicher Text nie zur Markierung wird.
 */
const MARKIERUNG = /^==(?![\s=])((?:\\[\s\S]|=(?!=)|[^\\=])*?(?:\\[\s\S]|[^\s\\=]))==/;

/** Öffnet `src` eine Markierung `==x==`? */
export function istMarkierungsAnfang(src: string): boolean {
  return MARKIERUNG.test(src);
}

/**
 * Markierung am Anfang von `src`, mit der Farbnotiz direkt dahinter. Gelb ist die Vorgabe und steht ohne
 * Notiz; eine Notiz mit unbekannter Farbe gehört nicht dazu und bleibt ein Kommentar.
 */
export function findeMarkierung(src: string): MarkierungsTreffer | null {
  const treffer = MARKIERUNG.exec(src);
  if (!treffer) return null;
  const notiz = findeNotiz(src.slice(treffer[0].length), 'mark');
  const farbe = notiz && istPalettenFarbe(notiz.wert) ? notiz.wert : null;
  const raw = farbe ? treffer[0] + notiz!.raw : treffer[0];
  return { raw, inhalt: treffer[1], farbe: farbe === 'gelb' ? null : farbe };
}

/** Markierung in Dateiform; gelb und ohne Farbe ohne Notiz. */
export function markierungSchreiben(farbe: string | null | undefined, inhalt: string): string {
  return istPalettenFarbe(farbe) && farbe !== 'gelb' ? `==${inhalt}==${notizSchreiben('mark', farbe)}` : `==${inhalt}==`;
}

/** `~x~` ist Tiefstellung, nie Durchstreichen; `~~x~~` bleibt Durchstreichen. */
export function findeTiefgestellt(src: string): InlineTreffer | null {
  const treffer = /^~((?:\\.|[^\s~\\])+)~(?!~)/.exec(src);
  return treffer ? { raw: treffer[0], inhalt: treffer[1] } : null;
}

export interface WikiTreffer {
  raw: string;
  /** Seite mit optionalem Anker, etwa `Seite#Anker` (ohne Maskierung, ohne Rand-Leerraum). */
  ziel: string;
  /** Angezeigter Text (`[[Seite|Text]]`, ohne Maskierung), sonst das Ziel. */
  text: string;
  /** Eigener Text vorhanden (`[[Seite|Text]]`). */
  mitText: boolean;
  /** Zielteil wie in der Datei (maskiert, ohne Rand-Leerraum) als [start, ende) im Treffer. */
  zielStart: number;
  zielEnde: number;
}

/** `\x` steht für das Zeichen x (Wiki-Ziel und -Text). */
export const wikiDemaskieren = (text: string): string => text.replace(/\\(.)/g, '$1');

/** Ziel eines Wiki-Links für die Datei: `\`, `[`, `]` und `|` bekommen einen Rückstrich. */
export const wikiZielMaskieren = (ziel: string): string => ziel.replace(/([\\[\]|])/g, '\\$1');

/** Text eines Wiki-Links für die Datei: `\`, `[` und `]` bekommen einen Rückstrich. */
export const wikiTextMaskieren = (text: string): string => text.replace(/([\\[\]])/g, '\\$1');

/**
 * Wiki-Link in Dateiform: `[[Ziel]]` oder `[[Ziel|Text]]`. In einer GFM-Tabellenzeile (`tabelle`) steht jedes `|`
 * als `\|`, sonst teilte es die Zelle: `[[Ziel\|Text]]`.
 */
export function wikiLinkSchreiben(ziel: string, text?: string, tabelle = false): string {
  const z = wikiZielMaskieren(ziel);
  if (text === undefined || text === ziel) return `[[${z}]]`;
  return tabelle ? `[[${z}\\|${wikiTextMaskieren(text).replace(/\|/g, '\\|')}]]` : `[[${z}|${wikiTextMaskieren(text)}]]`;
}

const WIKI_LINK = /^\[\[((?:\\.|[^[\]\n|\\])+?)(?:\|((?:\\.|[^[\]\n\\])+?))?\]\]/;

/** In einer Tabellenzeile trennt `\|` Ziel und Text; ein `|` ohne Rückstrich beendete dort die Zelle. */
const WIKI_LINK_TABELLE = /^\[\[((?:\\[^|]|[^[\]\n|\\])+?)(?:\\\|((?:\\.|[^[\]\n|\\])+?))?\]\]/;

/**
 * Wiki-Link am Anfang von `src`. `tabelle`: `src` steht in einer GFM-Tabellenzeile, wie sie in der Datei steht
 * (der Editor sieht die Zelle schon ohne die Tabellen-Maskierung und braucht das nicht).
 */
export function findeWikiLink(src: string, tabelle = false): WikiTreffer | null {
  const treffer = (tabelle ? WIKI_LINK_TABELLE : WIKI_LINK).exec(src);
  if (!treffer) return null;
  const roh = treffer[1];
  const vorne = roh.length - roh.trimStart().length;
  const zielRoh = roh.trim();
  if (!zielRoh) return null;
  const ziel = wikiDemaskieren(zielRoh);
  const text = treffer[2] === undefined ? '' : wikiDemaskieren(treffer[2].trim());
  return {
    raw: treffer[0],
    ziel,
    text: text || ziel,
    mitText: !!text,
    zielStart: 2 + vorne,
    zielEnde: 2 + vorne + zielRoh.length,
  };
}

/** Wiki-Ziel in Seite und Anker zerlegen. */
export function wikiZielZerlegen(ziel: string): { seite: string; anker?: string } {
  const raute = ziel.indexOf('#');
  if (raute < 0) return { seite: ziel };
  return { seite: ziel.slice(0, raute), anker: ziel.slice(raute + 1) || undefined };
}

/** Fußnotenverweis `[^1]` im Text (nicht die Definition am Zeilenanfang). */
export function findeFussnotenVerweis(src: string): string | null {
  const treffer = /^\[\^[^\]\s]+\](?!:)/.exec(src);
  return treffer ? treffer[0] : null;
}

// ---------- HTML im Text ----------

/** Inline-HTML, das die Schemaregeln selbst lesen (Palette und übliche Auszeichnung). */
const DURCHGELASSEN = new Set(['u', 'mark', 'sub', 'sup', 'br', 'img', 'a', 'b', 'strong', 'i', 'em', 's', 'del', 'strike', 'code']);
const LEERE_ELEMENTE = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
/**
 * Öffnendes Tag wie in CommonMark und src/markdown/htmlzeichen.ts: Attributnamen `[A-Za-z_:][\w.:-]*`. Was
 * sonst wie ein Tag aussieht (`<Datei öffnen>`, `<Name (Pflicht)>`), ist Text und wird auch so geschrieben.
 */
const OEFFNENDES_TAG = /^<([a-zA-Z][\w-]*)((?:\s+[A-Za-z_:][\w.:-]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/;

function istDurchgelassen(name: string, attribute: string): boolean {
  if (DURCHGELASSEN.has(name)) return true;
  return name === 'span' && /\bclass\s*=\s*["']kt-/.test(attribute);
}

/**
 * HTML im Text, das MarkdownCraft nicht kennt (etwa `<kbd>`, Kommentare): wörtlich als Rohtext erhalten.
 * Liefert den rohen Ausschnitt samt schließendem Tag oder null.
 */
export function findeRohesInlineHtml(src: string): string | null {
  const kommentar = /^<!--[\s\S]*?-->/.exec(src);
  // Eine vollständige Spanne (`<!-- kt:u -->x<!-- /kt:u -->`) liest ihr eigener Leser; ein Anfang ohne Ende bleibt.
  if (kommentar) return findeSpanne(src) ? null : kommentar[0];
  const schliessend = /^<\/([a-zA-Z][\w-]*)\s*>/.exec(src);
  if (schliessend) return istDurchgelassen(schliessend[1].toLowerCase(), 'class="kt-') ? null : schliessend[0];
  const tag = OEFFNENDES_TAG.exec(src);
  if (!tag) return null;
  const name = tag[1].toLowerCase();
  if (istDurchgelassen(name, tag[2])) return null;
  if (tag[3] === '/' || LEERE_ELEMENTE.has(name)) return tag[0];
  const ende = schliessendesTag(src, name, tag[0].length);
  return ende ? src.slice(0, ende.gesamt) : tag[0];
}

interface TagEnde {
  /** Stelle vor dem schließenden Tag. */
  innen: number;
  /** Stelle nach dem schließenden Tag. */
  gesamt: number;
}

/** Sucht das passende schließende Tag; Code-Spannen und maskierte Zeichen werden übersprungen. */
function schliessendesTag(src: string, name: string, ab: number): TagEnde | null {
  const muster = new RegExp(`\\\\[\\s\\S]|\`+|<(/?)${name}(?=[\\s/>])[^>]*>`, 'gi');
  muster.lastIndex = ab;
  let tiefe = 1;
  for (let treffer = muster.exec(src); treffer; treffer = muster.exec(src)) {
    const stueck = treffer[0];
    if (stueck.startsWith('`')) {
      const spanne = new RegExp(`^${stueck}[\\s\\S]*?[^\`]${stueck}(?!\`)`).exec(src.slice(treffer.index));
      if (spanne) muster.lastIndex = treffer.index + spanne[0].length;
      continue;
    }
    if (stueck.startsWith('\\')) continue;
    if (stueck.endsWith('/>')) continue;
    tiefe += treffer[1] ? -1 : 1;
    if (tiefe === 0) return { innen: treffer.index, gesamt: treffer.index + stueck.length };
  }
  return null;
}

export interface HuellenTreffer {
  raw: string;
  /** Wert aus der Klasse, etwa `blau` aus `kt-mark-blau`. */
  wert: string;
  inhalt: string;
}

/** `<tag class="vorsilbeWERT">Inhalt</tag>`, etwa `<mark class="kt-mark-blau">`. */
export function findeHtmlHuelle(src: string, tag: string, vorsilbe: string): HuellenTreffer | null {
  const auf = new RegExp(`^<${tag}\\s+class\\s*=\\s*"${vorsilbe}([a-z]+)"\\s*>`, 'i').exec(src);
  if (!auf) return null;
  const ende = schliessendesTag(src, tag, auf[0].length);
  if (!ende) return null;
  return { raw: src.slice(0, ende.gesamt), wert: auf[1], inhalt: src.slice(auf[0].length, ende.innen) };
}

// ---------- Blöcke ----------

/** Für `start` eines Block-Tokenizers: Stelle einer Zeile, die mit `muster` beginnt (nie Stelle 0). */
export function zeilenAnfangVon(src: string, muster: RegExp): number {
  const quelle = new RegExp(`\\n(?= {0,3}${muster.source})`, muster.flags.replace('g', '') + 'g');
  const treffer = quelle.exec(src);
  return treffer ? treffer.index + 1 : -1;
}

export interface AufklapperTreffer {
  raw: string;
  offen: boolean;
  titel: string;
  inhalt: string;
}

/** `<details>` + `<summary>Titel</summary>` + Markdown + `</details>` (verschachtelt erlaubt). */
export function findeAufklapper(src: string): AufklapperTreffer | null {
  const auf = /^ {0,3}<details(\s+open(?:\s*=\s*"[^"]*")?)?\s*>[ \t]*(?:\n|(?=<summary))/i.exec(src);
  if (!auf) return null;
  const nachAuf = src.slice(auf[0].length);
  const zusammenfassung = /^[ \t]*<summary>([\s\S]*?)<\/summary>[ \t]*(?:\n|$)/i.exec(nachAuf);
  const innenStart = auf[0].length + (zusammenfassung?.[0].length ?? 0);
  const zeilen = /^ {0,3}<(\/?)details\b[^>]*>[^\n]*(?:\n|$)/gim;
  zeilen.lastIndex = innenStart;
  let tiefe = 1;
  for (let treffer = zeilen.exec(src); treffer; treffer = zeilen.exec(src)) {
    if (treffer[0] === '') break;
    tiefe += treffer[1] ? -1 : 1;
    if (tiefe > 0) continue;
    if (!/^ {0,3}<\/details>[ \t]*(?:\n|$)/i.test(treffer[0])) return null;
    return {
      raw: src.slice(0, treffer.index + treffer[0].length),
      offen: !!auf[1],
      titel: zusammenfassung?.[1] ?? '',
      inhalt: src.slice(innenStart, treffer.index),
    };
  }
  return null;
}

/**
 * Inneres von `<summary>` (docs/FORMAT.md "Aufklapper"):
 * - `zeile`: in derselben Zeile, reiner Text oder `<hN>Text</hN>` (Titel als Überschrift); `inhalt` ist Markdown
 *   im Text (MarkdownCraft liest es wie den Text einer Tabellenzelle).
 * - `bloecke`: nach einer Leerzeile Markdown an Spalte 0 (ein Absatz oder eine Überschrift `### Titel`), für Titel
 *   mit Auszeichnung; ob es genau ein solcher Block ist, prüft der Leser des Editors.
 */
export type AufklapperTitelForm = { art: 'zeile'; ebene: number | null; inhalt: string } | { art: 'bloecke'; inhalt: string };

const TITEL_UEBERSCHRIFT = /^<h([1-6])>([\s\S]*)<\/h\1>$/i;

export function aufklapperTitelZerlegen(roh: string): AufklapperTitelForm {
  if (/^[ \t]*\n/.test(roh)) return { art: 'bloecke', inhalt: roh.replace(/^(?:[ \t]*\n)+/, '').replace(/(?:\n[ \t]*)+$/, '') };
  const text = roh.trim();
  const ueberschrift = TITEL_UEBERSCHRIFT.exec(text);
  return ueberschrift ? { art: 'zeile', ebene: Number(ueberschrift[1]), inhalt: ueberschrift[2].trim() } : { art: 'zeile', ebene: null, inhalt: text };
}

/** Kurze Form des Titels in einer Zeile; `inhalt` ist schon für HTML maskiert. */
export function aufklapperTitelZeile(ebene: number | null, inhalt: string): string {
  return ebene ? `<summary><h${ebene}>${inhalt}</h${ebene}></summary>` : `<summary>${inhalt}</summary>`;
}

// ---------- Aufklapper als Behälter ----------

export interface AufklapperZaunTitel {
  /** Ebene 1 bis 6, wenn der Titel eine Überschrift ist (`:::details ## Titel`), sonst null. */
  ebene: number | null;
  /** Markdown des Titels, ohne Rauten und ohne die Notiz `offen`. */
  inhalt: string;
  /** `<!-- kt:offen -->` am Ende der Zaunzeile. */
  offen: boolean;
}

export const AUFKLAPPER_OFFEN = notizSchreiben('offen');
const OFFEN_AM_ENDE = /(?:^|[ \t]+)<!--[ \t]*kt:offen[ \t]*-->[ \t]*$/;

/** Zerlegt die Angaben hinter `:::details` in Titel, Ebene und `offen` (FORMAT.md, "Aufklapper"). */
export function aufklapperZaunTitel(angabe: string): AufklapperZaunTitel {
  const offen = OFFEN_AM_ENDE.test(angabe);
  const titel = angabe.replace(OFFEN_AM_ENDE, '').trim();
  const kopf = /^(#{1,6})(?:[ \t]+([\s\S]*))?$/.exec(titel);
  if (!kopf) return { ebene: null, inhalt: titel, offen };
  // Schließende Rauten wie bei einer ATX-Überschrift (`## Titel ##`).
  return { ebene: kopf[1].length, inhalt: (kopf[2] ?? '').replace(/(?:^|[ \t]+)#+[ \t]*$/, ''), offen };
}

/** Angaben hinter `:::details`; `inhalt` ist das schon maskierte Markdown des Titels. */
export function aufklapperZaunAngabe(ebene: number | null, inhalt: string, offen: boolean): string {
  const titel = ebene ? `${'#'.repeat(ebene)}${inhalt ? ` ${inhalt}` : ''}` : inhalt;
  return offen ? `${titel} ${AUFKLAPPER_OFFEN}`.trim() : titel;
}

/** HTML-Tags im Titel entfallen für Gliederung und Suche (`<b>x</b>` zählt als `x`). */
const ohneTags = (text: string): string => text.replace(/<\/?[a-zA-Z][^>]*>/g, '');

const HTML_ZEICHEN: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };

/**
 * Liest maskierte Zeichen (`&amp;`, `&lt;`, `&#38;`), wie der Editor sie zeigt; Unbekanntes bleibt. Für Auswertungen
 * ohne Editor (Suche, Gliederung im Quelltext), nach dem Entfernen von Tags, damit `&lt;b&gt;` Text bleibt.
 */
export function htmlZeichenLesen(text: string): string {
  return text.replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (ganz, dez?: string, hex?: string, name?: string) => {
    if (name) return HTML_ZEICHEN[name.toLowerCase()] ?? ganz;
    const code = dez ? Number(dez) : parseInt(hex!, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ganz;
  });
}

/**
 * Überschrift in einer Zeile des Markdowns (für Auswertungen ohne Editor: Gliederung im Quelltext, Abschnitte
 * anderer Seiten, Suche): ATX `## Titel` oder ein Aufklapper-Titel als Überschrift `<summary><h2>Titel</h2></summary>`.
 * Die Form mit Leerzeilen (`<summary>`, Leerzeile, `## Titel`) ist schon eine ATX-Zeile. `text` ist der rohe Text
 * (maskierte Zeichen wie `&amp;` noch nicht gelesen, siehe `htmlZeichenLesen`).
 */
export function ueberschriftInZeile(zeile: string): { ebene: number; text: string } | null {
  const atx = /^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/.exec(zeile);
  if (atx) return { ebene: atx[1].length, text: atx[2] };
  const zaun = findeZaunzeile(zeile);
  if (zaun?.name === BEHAELTER_NAMEN.aufklapper) {
    const titel = aufklapperZaunTitel(zaun.angabe);
    return titel.ebene ? { ebene: titel.ebene, text: titel.inhalt.trim() } : null;
  }
  const titel = /^\s*<summary>\s*<h([1-6])>(.*?)<\/h\1>\s*<\/summary>\s*$/i.exec(zeile);
  return titel ? { ebene: Number(titel[1]), text: ohneTags(titel[2]).trim() } : null;
}

export interface UnterseitenTreffer {
  raw: string;
  /** Markdown zwischen den Marken. */
  liste: string;
}

export const UNTERSEITEN_ANFANG = '<!-- kt:unterseiten -->';
export const UNTERSEITEN_ENDE = '<!-- /kt:unterseiten -->';

export function findeUnterseiten(src: string): UnterseitenTreffer | null {
  // Zuerst nur die erste Zeile: Die Suche unten liefe sonst für jeden Block bis ans Ende der Datei.
  if (!/^ {0,3}<!-- kt:unterseiten -->/.test(src)) return null;
  const treffer = /^ {0,3}<!-- kt:unterseiten -->[ \t]*\n([\s\S]*?)^ {0,3}<!-- \/kt:unterseiten -->[ \t]*(?:\n|$)/m.exec(src);
  if (!treffer || treffer.index !== 0) return null;
  return { raw: treffer[0], liste: treffer[1].replace(/\n$/, '') };
}

/**
 * Listentrenner: Zwei Listen gleicher Art hintereinander läse CommonMark als eine; ein leerer HTML-Kommentar
 * zwischen ihnen trennt sie (Empfehlung der CommonMark-Spezifikation, in jedem Markdown-Programm unsichtbar). MarkdownCraft
 * liest ihn zwischen zwei Listen als Abstand, nicht als Block.
 */
export const LISTEN_TRENNER = '<!-- -->';
/** Tokenart des Listentrenners; die Brücke zählt ihn zum Abstand zwischen den Blöcken. */
export const LISTEN_TRENNER_TOKEN = 'listentrenner';

/** Zeile des Listentrenners (Leerraum im Kommentar und am Rand wie in fremden Dateien erlaubt). */
const TRENNER_ZEILE = /^ {0,3}<!--[ \t]*-->[ \t]*(?:\n|$)/;
/** Beginnt eine Liste in der ersten nicht leeren Zeile von `src`? */
const LISTE_FOLGT = /^(?:[ \t]*\n)* {0,3}(?:[-+*]|\d{1,9}[.)])(?:[ \t]|\n|$)/;

/** Besteht `raw` (ein Block ohne Leerzeilen am Rand) nur aus dem Listentrenner? */
export function istListenTrenner(raw: string): boolean {
  return TRENNER_ZEILE.test(raw.trim());
}

/** Listentrenner am Anfang von `src`, wenn danach eine Liste folgt; liefert die Zeile samt Umbruch, sonst null. */
export function findeListenTrenner(src: string): string | null {
  const zeile = TRENNER_ZEILE.exec(src);
  return zeile && LISTE_FOLGT.test(src.slice(zeile[0].length)) ? zeile[0] : null;
}

/** Seitenumbruch als Notiz in einer eigenen Zeile. */
export const SEITENUMBRUCH_ART = 'seitenumbruch';
export const SEITENUMBRUCH = notizSchreiben(SEITENUMBRUCH_ART);

/** Seitenumbruch: die Notiz allein oder die ältere Hülle `<div class="kt-umbruch"></div>`. */
export function istSeitenumbruch(raw: string): boolean {
  const notiz = findeZeilenNotiz(raw.trim());
  if (notiz) return notiz.art === SEITENUMBRUCH_ART && notiz.wert === null && notiz.raw.trim() === raw.trim();
  return /^ {0,3}<div class="kt-umbruch">\s*<\/div>\s*$/.test(raw);
}

export const INHALTSVERZEICHNIS_MARKE = '[TOC]';

export function istInhaltsverzeichnis(raw: string): boolean {
  return raw.trim() === INHALTSVERZEICHNIS_MARKE;
}

/**
 * HTML-Block der MarkdownCraft-Palette oder eines Erweiterungspakets (`<details>`, `<img>`, Klassen `kt-...`), den der
 * HTML-Leser von Tiptap in Knoten übersetzt. Alles andere bleibt als Rohblock wörtlich erhalten, auch ein Block, der
 * mit einer Notiz beginnt (`<!-- kt:u -->x<!-- /kt:u -->` am Zeilenanfang ohne `&#8288;`): Der HTML-Leser
 * verwürfe ihre Kommentare und behielte nur den Text. Notizen, die selbst ein Block sind (Seitenumbruch,
 * Unterseiten-Liste), lesen ihre eigenen Leser vor dem Rohblock.
 */
export function istPalettenHtmlBlock(raw: string): boolean {
  const anfang = raw.trimStart();
  const tag = OEFFNENDES_TAG.exec(anfang);
  if (!tag) return false;
  const name = tag[1].toLowerCase();
  return name === 'details' || name === 'img' || /\bclass\s*=\s*["'][^"']*\bkt-/.test(tag[2]);
}

// ---------- Ausrichtung ----------

export const AUSRICHTUNGEN = ['left', 'center', 'right', 'justify'] as const;
export type Ausrichtung = (typeof AUSRICHTUNGEN)[number];

export interface AusrichtungsTreffer {
  raw: string;
  ausrichtung: Ausrichtung;
  /** Markdown zwischen den Leerzeilen: genau ein Block ohne Leerzeile. */
  inhalt: string;
}

/** Notizen der Ausrichtung; links ist die Vorgabe und steht ohne Notiz. */
const AUSRICHTUNG_NOTIZEN: Record<string, Ausrichtung> = { links: 'left', mitte: 'center', rechts: 'right', block: 'justify' };
const NOTIZ_DER_AUSRICHTUNG: Record<Ausrichtung, string> = { left: 'links', center: 'mitte', right: 'rechts', justify: 'block' };

export interface AusrichtungsNotiz {
  /** Notizzeile samt Leerzeilen danach. */
  raw: string;
  ausrichtung: Ausrichtung;
}

/**
 * Notiz der Ausrichtung allein in einer Zeile (`<!-- kt:mitte -->`) am Anfang von `src`, samt Leerzeilen danach;
 * der Block dahinter gehört dem Leser des Editors.
 */
export function findeAusrichtungsNotiz(src: string): AusrichtungsNotiz | null {
  const notiz = findeZeilenNotiz(src);
  const ausrichtung = notiz && notiz.wert === null ? AUSRICHTUNG_NOTIZEN[notiz.art] : undefined;
  if (!notiz || !ausrichtung || !notiz.raw.endsWith('\n')) return null;
  const leer = /^(?:[ \t]*\n)*/.exec(src.slice(notiz.raw.length))![0];
  return { raw: notiz.raw + leer, ausrichtung };
}

/**
 * Ältere Form: Absatz oder Überschrift in einer Hülle `<div align="center">`, Leerzeile, ein Block Markdown,
 * Leerzeile, `</div>`. Gelesen wird sie weiter, geschrieben wird die Notiz.
 */
export function findeAusrichtung(src: string): AusrichtungsTreffer | null {
  const treffer =
    /^ {0,3}<div\s+align\s*=\s*"(left|center|right|justify)"\s*>[ \t]*\n(?:[ \t]*\n)+((?:(?!\n[ \t]*\n)[\s\S])+?)[ \t]*\n(?:[ \t]*\n)+ {0,3}<\/div>[ \t]*(?:\n|$)/i.exec(src);
  if (!treffer) return null;
  return { raw: treffer[0], ausrichtung: treffer[1].toLowerCase() as Ausrichtung, inhalt: treffer[2] };
}

/** Ausgerichteter Block in Dateiform: die Notiz in der Zeile vor dem Markdown des Absatzes oder der Überschrift. */
export function ausrichtungSchreiben(ausrichtung: Ausrichtung, inhalt: string): string {
  if (ausrichtung === 'left') return inhalt;
  return `${notizSchreiben(NOTIZ_DER_AUSRICHTUNG[ausrichtung])}\n${inhalt}`;
}

/** Anfang einer Ausrichtung: Notiz oder ältere Hülle. */
export const AUSRICHTUNG_ANFANG = /(?:<div\s+align\s*=|<!--[ \t]*kt:(?:links|mitte|rechts|block)[ \t]*-->)/i;
