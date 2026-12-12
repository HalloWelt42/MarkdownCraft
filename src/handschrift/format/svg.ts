/**
 * Speicherformat `.handschrift.svg` (docs/FORMAT.md, Abschnitt Handschrift): eine SVG, die jedes Programm als Bild
 * zeigt, mit den Rohdaten jedes Strichs am eigenen Pfad.
 *
 * - Kopf als JSON in `<metadata><kt:kopf>`: Fassung, Blattgröße, Papier, Stufen der Kanäle, Symbol.
 * - Papier als Muster und Rechtecke mit `kt:papier`, der Strich als gefüllter Umriss (`d`) in der Farbe des Schemas Hell.
 * - Je Strich eine Zeile `<path ... kt:p="...">` in der Gruppe `tinte`, neue Striche hinten angehängt: Die zeilenweise
 *   Zusammenführung des Sync-Dienstes hält gleichzeitige Striche zweier Geräte zusammen.
 * - `kt:p`: alle Rohpunkte ungedünnt mit den InkML-Kanälen X Y T F OA OE als ganze Vielfache ihrer Stufe
 *   (`KANAL_STUFEN`), der erste Punkt absolut, jeder weitere als Differenz zum vorigen; Werte durch `,`, Punkte durch `;`.
 *   `kt:t` ist der Beginn des Strichs in ms seit 1970, `kt:f` die Farbe als Name der Palette, `kt:s` die Stärke,
 *   `kt:stand` der Stand der letzten Änderung (`stand.ts`; fehlt bei nie geänderten Strichen).
 * - Formen als echte SVG-Formen in der Gruppe `formen` direkt vor der Tinte (`formen.ts`).
 * - Elemente der Tintengruppe ohne `kt:p` (von außen ergänzt) bleiben wörtlich erhalten, ebenso alle Elemente
 *   außerhalb der Tintengruppe, die MarkdownCraft nicht selbst schreibt (vor oder nach der Tinte).
 *
 * Lesen braucht `DOMParser` (Browser, jsdom); Schreiben ist reine Textarbeit.
 */
import { mittlereDeckung } from '../bleistift';
import { pfadMerken, pfadVon } from '../geometrie';
import { begrenzt, farbName, KANAL_REIHE, KANAL_STUFEN, neuesBlatt, strichArtAus, stufenZahl, symbolAus, type Blatt, type Papier, type Punkt, type Strich } from '../modell';
import { standAus } from '../stand';
import { durchscheinend, farbeLesen } from '../zeichnen/farben';
import { breiteBeimLesen, noetigeHoehe } from '../seiten';
import { PAPIERARTEN, VORGABEN, type PapierArt } from '../vorgaben';
import { FORMEN_GRUPPE, formAusElement, formInhalt, formZeile } from './formen';
import { eindeutigeKennungen } from './kennungen';
import { farbWert, fremdText, HELL, KT_NAMENSRAUM, SVG_NAMENSRAUM, xml, xmlInhalt, zahl } from './werte';

export { farbWert, KT_NAMENSRAUM, SVG_NAMENSRAUM };

export interface Kopf {
  fassung: 1;
  breite: number;
  hoehe: number;
  /** Nur bei einer festen Seite eines Hefts (Stufe 4), sonst fehlt die Angabe. */
  fest?: true;
  papier: Papier;
  kanaele: { reihe: string; stufen: Record<string, number> };
  /** Symbol vor dem Titel, als letzte Angabe; ohne Symbol fehlt sie. */
  symbol?: string;
}

export type LeseFehler = { ok: false; grund: 'kein_svg' | 'unlesbar' };
export type LeseErgebnis = { ok: true; blatt: Blatt } | LeseFehler;

// ---------- Papier ----------

/** Farben des Papiers: in der Datei Werte, in der Ansicht Variablen des Schemas. */
export interface PapierFarben {
  linie: string;
  flaeche?: string;
  /** Stärke der Linien in Blattpixeln; die Ansicht hält sie beim Zoomen bei einem Bildschirmpixel. */
  staerke?: number;
}

/** Abstand von Kästchen und Punkten: halbe Zeilenhöhe. */
export function rasterAbstand(p: Papier): number {
  return p.zeilenhoehe / 2;
}

/**
 * Papier als SVG-Elemente (Muster und Rechtecke mit `kt:papier`). Liniert beginnt unter dem Kopfraum, Kästchen und
 * Punkte füllen das ganze Blatt.
 */
export function papierSvg(b: Blatt, farben: PapierFarben, kennung = 'kt-papier'): string {
  const { breite, hoehe, papier } = b;
  const teile: string[] = [];
  const st = farben.staerke ?? 1;
  const attr = (farbe: string, art: 'fill' | 'stroke') => (farbe.startsWith('var(') ? `style="${art}:${farbe}"` : `${art}="${farbe}"`);
  if (farben.flaeche) teile.push(`<rect width="${zahl(breite)}" height="${zahl(hoehe)}" ${attr(farben.flaeche, 'fill')} kt:papier=""/>`);
  if (papier.art === 'liniert') {
    const zh = papier.zeilenhoehe;
    const oben = VORGABEN.blatt.linienOben;
    teile.push(
      `<defs><pattern id="${kennung}" width="${zahl(breite)}" height="${zahl(zh)}" y="${zahl(oben)}" patternUnits="userSpaceOnUse">`
        + `<rect width="${zahl(breite)}" height="${zahl(st)}" ${attr(farben.linie, 'fill')}/></pattern></defs>`,
      `<rect y="${zahl(oben)}" width="${zahl(breite)}" height="${zahl(Math.max(0, hoehe - oben))}" fill="url(#${kennung})" kt:papier=""/>`,
    );
  } else if (papier.art === 'kariert' || papier.art === 'punktiert') {
    const g = rasterAbstand(papier);
    const muster = papier.art === 'kariert'
      ? `<path d="M0 ${zahl(st / 2)}H${zahl(g)}M${zahl(st / 2)} 0V${zahl(g)}" ${attr(farben.linie, 'stroke')} stroke-width="${zahl(st)}"/>`
      : `<circle cx="${zahl(st * 1.5)}" cy="${zahl(st * 1.5)}" r="${zahl(st * 1.5)}" ${attr(farben.linie, 'fill')}/>`;
    teile.push(
      `<defs><pattern id="${kennung}" width="${zahl(g)}" height="${zahl(g)}" patternUnits="userSpaceOnUse">${muster}</pattern></defs>`,
      `<rect width="${zahl(breite)}" height="${zahl(hoehe)}" fill="url(#${kennung})" kt:papier=""/>`,
    );
  }
  return teile.join('');
}

// ---------- Schreiben ----------

/** Ganzzahlige Kanalwerte eines Punkts in der Reihenfolge X Y T F OA OE. */
function kanalWerte(p: Punkt): number[] {
  const s = KANAL_STUFEN;
  return [stufenZahl(p.x, s.X), stufenZahl(p.y, s.Y), stufenZahl(p.t, s.T), stufenZahl(p.druck, s.F), stufenZahl(p.azimut, s.OA), stufenZahl(p.hoehe, s.OE)];
}

/** Rohpunkte als `kt:p`: erster Punkt absolut, dann Differenzen. */
export function punkteKodieren(punkte: readonly Punkt[]): string {
  let vorher: number[] | null = null;
  const teile: string[] = [];
  for (const p of punkte) {
    const werte = kanalWerte(p);
    const v = vorher;
    teile.push((v ? werte.map((w, i) => w - v[i]) : werte).join(','));
    vorher = werte;
  }
  return teile.join(';');
}

/** Teiler der Kanäle: ganze Vielfache ihrer Stufe zurück in Werte (1/100 px, 1/10 ms, 1/1000). */
const TEILER = KANAL_REIHE.map((k) => Math.round(1 / KANAL_STUFEN[k]));

function punktAusSumme(summe: readonly number[]): Punkt {
  // Geteilt statt mit der Stufe malgenommen und gerundet: ergibt dieselbe Zahl (die nächste zur Dezimalzahl), schneller.
  return { x: summe[0] / TEILER[0], y: summe[1] / TEILER[1], t: summe[2] / TEILER[2], druck: summe[3] / TEILER[3], azimut: summe[4] / TEILER[4], hoehe: summe[5] / TEILER[5] };
}

/** Nur ganze Zahlen, durch `,` und `;` getrennt: so schreibt MarkdownCraft selbst. */
const STRENG = /^-?\d+(?:,-?\d+)*(?:;-?\d+(?:,-?\d+)*)*$/;

export function punkteDekodieren(text: string): Punkt[] {
  if (STRENG.test(text)) return punkteSchnell(text);
  const punkte: Punkt[] = [];
  let summe = [0, 0, 0, 0, 0, 0];
  let erster = true;
  for (const teil of text.split(';')) {
    if (!teil.trim()) continue;
    const werte = teil.split(',').map((w) => Number.parseInt(w, 10));
    if (werte.length < 2 || werte.some((w) => !Number.isFinite(w))) continue;
    while (werte.length < 6) werte.push(0);
    summe = erster ? werte.slice(0, 6) : summe.map((a, i) => a + werte[i]);
    erster = false;
    punkte.push(punktAusSumme(summe));
  }
  return punkte;
}

/** Dasselbe für die strenge Form ohne Zerlegen in Teiltexte (große Blätter öffnen schneller). */
function punkteSchnell(text: string): Punkt[] {
  const punkte: Punkt[] = [];
  const summe = [0, 0, 0, 0, 0, 0];
  const werte = [0, 0, 0, 0, 0, 0];
  let n = 0;
  let zahl = 0;
  let minus = false;
  let erster = true;
  const ende = text.length;
  for (let i = 0; i <= ende; i++) {
    const c = i < ende ? text.charCodeAt(i) : 59;
    if (c >= 48 && c <= 57) {
      zahl = zahl * 10 + (c - 48);
      continue;
    }
    if (c === 45) {
      minus = true;
      continue;
    }
    if (n < 6) werte[n] = minus ? -zahl : zahl;
    n++;
    zahl = 0;
    minus = false;
    if (c !== 59) continue;
    if (n >= 2) {
      for (let k = n; k < 6; k++) werte[k] = 0;
      for (let k = 0; k < 6; k++) summe[k] = erster ? werte[k] : summe[k] + werte[k];
      erster = false;
      punkte.push(punktAusSumme(summe));
    }
    n = 0;
  }
  return punkte;
}

/**
 * Füllung eines Strichs für fremde Betrachter: Marker durchscheinend im Ton, der über weißem Papier den Pastellton des
 * Schemas Hell ergibt (die Tinte davor scheint durch, auch wenn der Marker später gezogen wurde), Bleistift mit seiner
 * mittleren Deckung. MarkdownCraft selbst zeichnet aus den Rohdaten.
 */
function fuellung(s: Strich): string {
  if (s.werkzeug === 'marker') {
    const f = farbeLesen(farbWert(s.farbe));
    if (f) {
      const [r, g, b, a] = durchscheinend(f, [255, 255, 255, 1]);
      const hex = (w: number) => Math.round(Math.min(255, Math.max(0, w))).toString(16).padStart(2, '0');
      return `fill="#${hex(r)}${hex(g)}${hex(b)}" fill-opacity="${zahl(a)}"`;
    }
  }
  if (s.werkzeug === 'bleistift') return `fill="${farbWert(s.farbe)}" fill-opacity="${zahl(mittlereDeckung(s.punkte, s.ohneDruck))}"`;
  return `fill="${farbWert(s.farbe)}"`;
}

/** Strich-Objekte ändern sich nie, ihre Zeile entsteht darum je Objekt einmal (Speichern großer Blätter). */
const zeilen = new WeakMap<Strich, string>();

function strichZeile(s: Strich): string {
  let z = zeilen.get(s);
  if (z === undefined) {
    z = strichZeileBilden(s);
    zeilen.set(s, z);
  }
  return z;
}

function strichZeileBilden(s: Strich): string {
  const attrs = [
    `id="${xml(s.id)}"`,
    fuellung(s),
    `d="${pfadVon(s)}"`,
    `kt:w="${xml(s.unbekannteArt ?? s.werkzeug)}"`,
    `kt:f="${xml(s.farbe)}"`,
    `kt:s="${zahl(s.staerke)}"`,
    `kt:t="${Math.round(s.beginn)}"`,
    ...(s.stand !== undefined ? [`kt:stand="${Math.round(s.stand)}"`] : []),
    ...(s.ohneDruck ? ['kt:druck="geschaetzt"'] : []),
    `kt:p="${punkteKodieren(s.punkte)}"`,
  ];
  return `<path ${attrs.join(' ')}/>`;
}

/**
 * Alles, was einen Strich in der Datei ausmacht, außer Kennung und Stand: für abgeleitete Kennungen (`kennungen.ts`) und
 * den Gleichstand beim Zusammenführen (`stand.ts`).
 */
export function strichInhalt(s: Strich): string {
  return [s.unbekannteArt ?? s.werkzeug, s.farbe, zahl(s.staerke), Math.round(s.beginn), s.ohneDruck ? 'geschaetzt' : '', punkteKodieren(s.punkte)].join(' ');
}

export function kopfVon(b: Blatt): Kopf {
  return {
    fassung: 1,
    breite: b.breite,
    hoehe: b.hoehe,
    ...(b.fest ? { fest: true as const } : {}),
    papier: { art: b.papier.art, zeilenhoehe: b.papier.zeilenhoehe },
    kanaele: { reihe: KANAL_REIHE.join(' '), stufen: { ...KANAL_STUFEN } },
    ...(b.symbol ? { symbol: b.symbol } : {}),
  };
}

/** Gruppe der Formen, nur wenn es Formen gibt (ein Blatt ohne Formen bleibt Zeichen für Zeichen wie vor). */
function formenZeilen(b: Blatt): string[] {
  if (!b.formen.length && !b.formenFremd.length) return [];
  return [`<g id="${FORMEN_GRUPPE}">`, ...b.formenFremd, ...b.formen.map(formZeile), '</g>'];
}

/** Datei aus dem Blatt; fest eine Zeile je Strich und Form, nichts eingerückt. */
export function blattSchreiben(b: Blatt): string {
  const kopf = JSON.stringify(kopfVon(b));
  const zeilen = [
    `<svg xmlns="${SVG_NAMENSRAUM}" xmlns:kt="${KT_NAMENSRAUM}" viewBox="0 0 ${zahl(b.breite)} ${zahl(b.hoehe)}" width="${zahl(b.breite)}" height="${zahl(b.hoehe)}" kt:fassung="1">`,
    '<title>Handschrift</title>',
    `<metadata><kt:kopf>${xmlInhalt(kopf)}</kt:kopf></metadata>`,
    papierSvg(b, { linie: HELL['linie-stark'], flaeche: HELL['flaeche-inhalt'] }),
    ...b.aussen.vor,
    ...formenZeilen(b),
    '<g id="tinte" fill-rule="nonzero">',
    ...b.fremd,
    ...b.striche.map(strichZeile),
    '</g>',
    ...b.aussen.nach,
    '</svg>',
    '',
  ];
  return zeilen.filter((z) => z !== '').join('\n') + '\n';
}

/**
 * Ist `neu` dasselbe Blatt wie `alt` bis auf das Symbol? Dann genügt es, das Symbol zu übernehmen: Die
 * Schreibseite behält Verlauf und Auswahl, statt das Blatt neu zu laden.
 */
export function nurSymbolAnders(alt: Blatt, neu: Blatt): boolean {
  return blattSchreiben({ ...alt, symbol: neu.symbol }) === blattSchreiben(neu);
}

// ---------- Lesen ----------

function zahlOder(wert: unknown, ersatz: number): number {
  const n = typeof wert === 'string' ? Number(wert) : wert;
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : ersatz;
}

function papierAus(roh: unknown): Papier {
  const p = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>;
  const art = PAPIERARTEN.includes(p.art as PapierArt) ? (p.art as PapierArt) : VORGABEN.blatt.papier;
  return { art, zeilenhoehe: begrenzt(zahlOder(p.zeilenhoehe, VORGABEN.blatt.zeilenhoehe), VORGABEN.blatt.grenzen.zeilenhoehe) };
}

function kopfLesen(svg: Element): Partial<Kopf> {
  const kopf = svg.getElementsByTagNameNS(KT_NAMENSRAUM, 'kopf')[0];
  if (!kopf?.textContent) return {};
  try {
    const roh = JSON.parse(kopf.textContent) as Record<string, unknown>;
    const symbol = symbolAus(roh.symbol);
    return {
      breite: zahlOder(roh.breite, 0),
      hoehe: zahlOder(roh.hoehe, 0),
      ...(roh.fest === true ? { fest: true as const } : {}),
      papier: papierAus(roh.papier),
      ...(symbol ? { symbol } : {}),
    };
  } catch {
    return {};
  }
}

// ---------- Symbol ohne DOM ----------

/**
 * In so vielen Bytes am Anfang steht der Kopf einer Notiz, die MarkdownCraft geschrieben hat (dritte Zeile, nach `<svg>` und
 * `<title>`). So viel liest der Seitenbaum für das Symbol, nie die ganze Datei.
 */
export const KOPF_BYTES = 4096;

/** Kopf, wie MarkdownCraft ihn schreibt: Inhalt von `<kt:kopf>` am Stück. */
const KOPF_TEXT = /<kt:kopf>([^<]*)<\/kt:kopf>/;

function kopfJson(text: string): { roh: Record<string, unknown>; treffer: RegExpExecArray } | null {
  const treffer = KOPF_TEXT.exec(text);
  if (!treffer) return null;
  try {
    const roh = JSON.parse(treffer[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')) as unknown;
    return roh && typeof roh === 'object' && !Array.isArray(roh) ? { roh: roh as Record<string, unknown>, treffer } : null;
  } catch {
    return null;
  }
}

/** Symbol aus dem Kopf, ohne die Datei zu zerlegen (Seitenbaum). */
export function kopfSymbolLesen(text: string): string | undefined {
  return symbolAus(kopfJson(text)?.roh.symbol);
}

/**
 * Setzt `symbol` im Kopf (null nimmt es heraus); der Rest der Datei bleibt Zeichen für Zeichen. Das Symbol steht hinten
 * wie bei `blattSchreiben`, Setzen und Entfernen ergeben also wieder dieselbe Datei. Null ohne lesbaren Kopf.
 */
export function kopfSymbolSetzen(text: string, symbol: string | null): string | null {
  const kopf = kopfJson(text);
  if (!kopf) return null;
  const { symbol: _alt, ...rest } = kopf.roh;
  const neu = JSON.stringify(symbol ? { ...rest, symbol } : rest);
  const start = kopf.treffer.index;
  return `${text.slice(0, start)}<kt:kopf>${xmlInhalt(neu)}</kt:kopf>${text.slice(start + kopf.treffer[0].length)}`;
}

/** Strich aus seinen Angaben (`name` ohne Vorsilbe für `kt:`), gleich für den DOM und die schnelle Zeile. */
function strichAusAngaben(id: string | null, kt: (name: string) => string | null, d: string | null): Strich | null {
  const p = kt('p');
  if (p === null) return null;
  const punkte = punkteDekodieren(p);
  if (!punkte.length) return null;
  const s: Strich = {
    id: id || '',
    ...strichArtAus(kt('w')),
    farbe: farbName(kt('f')),
    staerke: zahlOder(kt('s'), VORGABEN.stift.staerke),
    beginn: Math.round(Number(kt('t')) || 0),
    ohneDruck: kt('druck') === 'geschaetzt',
    punkte,
  };
  const stand = standAus(kt('stand'));
  if (stand !== undefined) s.stand = stand;
  // Der Umriss der Datei gilt weiter, solange er zur Strichform passt: Öffnen und Speichern großer Blätter rechnen
  // ihn so nicht für jeden Strich neu.
  pfadMerken(s, d ?? '');
  return s;
}

function strichAus(el: Element): Strich | null {
  return strichAusAngaben(el.getAttribute('id'), (n) => el.getAttributeNS(KT_NAMENSRAUM, n), el.getAttribute('d'));
}

// ---------- Schneller Weg für große Blätter ----------

const TINTE_ANFANG = '<g id="tinte" fill-rule="nonzero">';
/**
 * Eine Zeile, wie MarkdownCraft einen Strich schreibt: ein `<path>` mit schlichten Angaben in doppelten Anführungszeichen,
 * ohne Steuerzeichen in den Werten (der DOM machte aus Tab und Zeilenende ein Leerzeichen oder lehnte die Datei ab).
 */
const STRICH_ZEILE = /^<path((?: [a-zA-Z][\w:.-]*="[^"<>\u0000-\u001f]*")+)\/>$/;
const ANGABE = / ([a-zA-Z][\w:.-]*)="([^"]*)"/g;
/** Namen der Angaben ohne Vorsilbe oder mit `kt:`; eine andere Vorsilbe klärt der DOM (sie braucht ihren Namensraum). */
const ANGABE_NAME = /^(?:kt:)?[a-zA-Z][\w.-]*$/;
const ZEICHEN: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
/** Platzhalter jeder schnell gelesenen Zeile im Rest: Der DOM zeigt, ob die Zeile wirklich ein Kind der Tinte war. */
const PLATZHALTER = 'zerleger-strich';

/** Zeichen, die XML in Text erlaubt. */
function xmlZeichen(c: number): boolean {
  return c === 0x9 || c === 0xa || c === 0xd || (c >= 0x20 && c <= 0xd7ff) || (c >= 0xe000 && c <= 0xfffd) || (c >= 0x10000 && c <= 0x10ffff);
}

function entmaskiert(wert: string): string | null {
  if (!wert.includes('&')) return wert;
  let unbekannt = false;
  const text = wert.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (_, e: string) => {
    if (e[0] === '#') {
      const c = e[1] === 'x' || e[1] === 'X' ? Number.parseInt(e.slice(2), 16) : Number(e.slice(1));
      if (xmlZeichen(c)) return String.fromCodePoint(c);
    } else if (Object.hasOwn(ZEICHEN, e)) return ZEICHEN[e];
    unbekannt = true;
    return '';
  });
  return unbekannt || text.includes('&') ? null : text;
}

/**
 * Striche großer Blätter ohne DOM lesen: MarkdownCraft schreibt je Strich eine Zeile in der Tintengruppe. Solche Zeilen
 * liest ein einfacher Zerleger, der Rest der Datei geht wie immer an den DOMParser (der für 5000 Striche sonst den
 * größten Teil der Zeit bis zum ersten Bild bräuchte). Jede Zeile bleibt als Zeile des Strichs gemerkt: Unveränderte
 * Striche stehen beim Speichern Zeichen für Zeichen wie vorher in der Datei. Passt etwas nicht genau (anderer
 * Namensraum, verschachtelte Gruppe, Zeile in anderer Form), gilt der Weg über den DOM für die ganze Datei.
 */
function stricheVorab(text: string): { rest: string; striche: Strich[] } | null {
  const anfang = text.indexOf(`\n${TINTE_ANFANG}\n`);
  if (anfang < 0 || !/^<svg [^>]*xmlns:kt="urn:klartext:handschrift"/.test(text)) return null;
  const von = anfang + TINTE_ANFANG.length + 2;
  const bis = text.indexOf('\n</g>\n', von - 1);
  if (bis < 0) return null;
  const zeilenText = text.slice(von, bis + 1);
  const striche: Strich[] = [];
  // Fehlt eine Kennung oder steht sie doppelt, vergibt der Weg über den DOM eigene (`kennungen.ts`); die gemerkte Zeile
  // eines Strichs trüge sonst die alte.
  const kennungen = new Set<string>();
  // Jede Strichzeile wird im Rest ein Platzhalter an ihrer Stelle: Steht sie in einem Kommentar, in CDATA oder in einem
  // fremden Element, findet der DOM den Platzhalter nicht als Kind der Tinte, und alles geht über den DOM.
  const rest: string[] = [];
  for (const zeile of zeilenText.split('\n')) {
    if (!zeile) continue;
    if (zeile.startsWith('<g') || zeile.includes('xmlns')) return null;
    if (!zeile.includes(' kt:p="')) {
      rest.push(zeile);
      continue;
    }
    const m = STRICH_ZEILE.exec(zeile);
    if (!m) return null;
    const angaben = new Map<string, string>();
    for (const a of m[1].matchAll(ANGABE)) {
      const wert = entmaskiert(a[2]);
      if (wert === null || angaben.has(a[1]) || !ANGABE_NAME.test(a[1])) return null;
      angaben.set(a[1], wert);
    }
    const s = strichAusAngaben(angaben.get('id') ?? null, (n) => angaben.get(`kt:${n}`) ?? null, angaben.get('d') ?? null);
    if (!s || !s.id || kennungen.has(s.id)) return null;
    kennungen.add(s.id);
    zeilen.set(s, zeile);
    striche.push(s);
    rest.push(`<kt:${PLATZHALTER}/>`);
  }
  return { rest: text.slice(0, von) + rest.map((z) => `${z}\n`).join('') + text.slice(bis + 1), striche };
}

/** Text einer `.handschrift.svg` als Blatt; leerer Text ist ein neues Blatt. */
export function blattLesen(text: string): LeseErgebnis {
  if (!text.trim()) return { ok: true, blatt: neuesBlatt() };
  const vorab = stricheVorab(text);
  if (vorab) {
    // Stand nicht jede schnell gelesene Zeile als Kind der Tinte, fand der DOM im Rest doch noch Striche oder lässt sich
    // der Rest nicht lesen (eine Zeile stand etwa im Wert einer Angabe), stimmte die Annahme nicht: dann alles über den DOM.
    const r = blattAusDom(vorab.rest, vorab.striche);
    if (r?.ok) return r;
  }
  return blattAusDom(text, []) as LeseErgebnis;
}

/** Blatt über den DOM; die Striche aus `vorab` stehen an ihren Platzhaltern. Null, wenn diese nicht passen. */
function blattAusDom(text: string, vorab: readonly Strich[]): LeseErgebnis | null {
  let dok: Document;
  try {
    dok = new DOMParser().parseFromString(text, 'image/svg+xml');
  } catch {
    return { ok: false, grund: 'unlesbar' };
  }
  const svg = dok.documentElement;
  if (!svg || svg.localName !== 'svg' || dok.getElementsByTagName('parsererror').length) return { ok: false, grund: 'kein_svg' };
  const kopf = kopfLesen(svg);
  const ansicht = (svg.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number);
  const blatt = neuesBlatt(kopf.papier);
  blatt.fest = kopf.fest === true;
  if (kopf.symbol) blatt.symbol = kopf.symbol;
  const grenzen = VORGABEN.blatt.grenzen;
  blatt.breite = begrenzt(kopf.breite || zahlOder(ansicht[2], zahlOder(svg.getAttribute('width'), blatt.breite)), grenzen.breite);
  const hoehe = begrenzt(kopf.hoehe || zahlOder(ansicht[3], zahlOder(svg.getAttribute('height'), blatt.hoehe)), grenzen.hoehe);
  const tinte = [...svg.children].find((e) => e.localName === 'g' && e.getAttribute('id') === 'tinte');
  const serialisierer = new XMLSerializer();
  let platzhalter = 0;
  for (const el of tinte ? [...tinte.children] : []) {
    if (vorab.length && el.localName === PLATZHALTER && el.namespaceURI === KT_NAMENSRAUM) {
      if (platzhalter >= vorab.length) return null;
      blatt.striche.push(vorab[platzhalter++]);
      continue;
    }
    const s = strichAus(el);
    if (s && vorab.length) return null;
    if (s) blatt.striche.push(s);
    else blatt.fremd.push(fremdText(serialisierer.serializeToString(el)));
  }
  if (platzhalter !== vorab.length) return null;
  const formen = [...svg.children].find((e) => e.localName === 'g' && e.getAttribute('id') === FORMEN_GRUPPE);
  for (const el of formen ? [...formen.children] : []) {
    const zeile = () => fremdText(serialisierer.serializeToString(el));
    const f = formAusElement(el, zeile);
    if (f) blatt.formen.push(f);
    else blatt.formenFremd.push(zeile());
  }
  // Jeder Strich und jede Form mit eigener Kennung, auf jedem Gerät dieselbe (Radierer, Lasso, Verlauf, Zusammenführen).
  eindeutigeKennungen(blatt.striche, 's', strichInhalt);
  eindeutigeKennungen(blatt.formen, 'f', formInhalt);
  let nachTinte = false;
  for (const el of [...svg.children]) {
    if (el === tinte) nachTinte = true;
    else if (el !== formen && !eigenesElement(el)) (nachTinte ? blatt.aussen.nach : blatt.aussen.vor).push(fremdText(serialisierer.serializeToString(el)));
  }
  // Beginnt etwas auf einer Seite unter dem Blatt (ein anderes Gerät, eine ältere Fassung), bekommt es so viel Platz
  // wie beim Schreiben; ragt etwas rechts über die Breite, wird das Blatt wie früher so breit, dass es zu sehen ist
  // (`seiten.ts`, `breiteBeimLesen`). Sonst bleiben die Maße der Datei, auch eine Höhe, die kein Vielfaches der
  // Seitenhöhe ist. Eine feste Seite bleibt, wie sie ist.
  blatt.hoehe = hoehe;
  if (blatt.fest) return { ok: true, blatt };
  blatt.hoehe = noetigeHoehe(blatt, blatt.striche, blatt.formen);
  blatt.breite = breiteBeimLesen(blatt, blatt.striche, blatt.formen);
  return { ok: true, blatt };
}

/** Schreibt MarkdownCraft dieses Element selbst (Titel, Kopf, Papier)? Sonst bleibt es als fremdes Element erhalten. */
function eigenesElement(el: Element): boolean {
  switch (el.localName) {
    case 'title':
      return el.namespaceURI === SVG_NAMENSRAUM;
    case 'metadata':
      return el.getElementsByTagNameNS(KT_NAMENSRAUM, 'kopf').length > 0;
    case 'defs':
      return el.children.length > 0 && [...el.children].every((k) => k.localName === 'pattern' && (k.getAttribute('id') ?? '').startsWith('kt-papier'));
    default:
      return el.hasAttributeNS(KT_NAMENSRAUM, 'papier');
  }
}

