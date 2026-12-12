/**
 * Notizen von MarkdownCraft (docs/FORMAT.md, "Notizen"): HTML-Kommentare `<!-- kt:art -->` bzw.
 * `<!-- kt:art wert -->`, die jedes Markdown-Programm ausblendet. Sie tragen, was Markdown nicht ausdrücken kann;
 * der Text daneben bleibt Markdown. Drei Stellungen:
 * - Anhang direkt hinter dem Markdown, das er näher bestimmt (`**FERTIG**<!-- kt:status gruen -->`);
 * - Spanne um Text (`<!-- kt:farbe rot -->x<!-- /kt:farbe -->`);
 * - Zeile allein vor einem Block oder als eigener Block (`<!-- kt:mitte -->`, `<!-- kt:seitenumbruch -->`).
 * Hier stehen nur Erkennen und Schreiben, ohne Editor; welche Marke eine Art im Editor ist, entscheiden die Erweiterungen.
 */
import { istPalettenFarbe } from './palette';

/** Ein Wort einer Notiz (Art oder Wert): Kleinbuchstaben, Ziffern, Bindestrich. */
const WORT = '[a-z0-9][a-z0-9-]*';

export interface Notiz {
  /** Der Kommentar, wie er in der Datei steht. */
  raw: string;
  art: string;
  /** Wert hinter der Art, sonst null. */
  wert: string | null;
}

const NOTIZ = new RegExp(`^<!--[ \\t]*kt:(${WORT})(?:[ \\t]+(${WORT}))?[ \\t]*-->`);
const NOTIZ_ENDE = new RegExp(`^<!--[ \\t]*\\/kt:(${WORT})[ \\t]*-->`);

/** Notiz in Dateiform. */
export function notizSchreiben(art: string, wert?: string | null): string {
  return wert ? `<!-- kt:${art} ${wert} -->` : `<!-- kt:${art} -->`;
}

/** Ende einer Spanne in Dateiform. */
export function notizEndeSchreiben(art: string): string {
  return `<!-- /kt:${art} -->`;
}

/** Notiz am Anfang von `src`, optional nur einer bestimmten Art; sonst null. */
export function findeNotiz(src: string, art?: string): Notiz | null {
  const treffer = NOTIZ.exec(src);
  if (!treffer || (art !== undefined && treffer[1] !== art)) return null;
  return { raw: treffer[0], art: treffer[1], wert: treffer[2] ?? null };
}

// ---------- Zeilenanfang ----------

/**
 * Unsichtbares Zeichen (Wortverbinder) vor einer Notiz am Zeilenanfang eines Absatzes. Eine Zeile, die mit `<!--`
 * beginnt, wäre für CommonMark ein HTML-Block; mit einem Zeichen davor bleibt sie Text des Absatzes. MarkdownCraft liest
 * genau diese Zeichenreferenz direkt vor einem Kommentar nicht als Text.
 */
export const ZEILENANFANG_SCHUTZ = '&#8288;';

/** Schutz am Anfang von `src`, wenn ein Kommentar folgt; liefert seine Länge, sonst 0. */
export function schutzVorKommentar(src: string): number {
  return src.startsWith(ZEILENANFANG_SCHUTZ) && src.startsWith('<!--', ZEILENANFANG_SCHUTZ.length) ? ZEILENANFANG_SCHUTZ.length : 0;
}

/** Braucht eine Zeile eines Absatzes den Schutz (beginnt sie mit einem Kommentar)? */
export const brauchtSchutz = (zeile: string): boolean => zeile.startsWith('<!--');

// ---------- Spannen ----------

/**
 * Arten, die als Spanne um Text stehen (FORMAT.md, "Text"), je mit den Werten, die sie tragen dürfen: Textfarbe mit
 * einer Farbe der Palette, Unterstreichung ohne Wert. Eine Spanne mit anderem Wert ist keine und bleibt Kommentar.
 */
const SPANNEN_WERTE = {
  farbe: (wert: string | null) => istPalettenFarbe(wert),
  u: (wert: string | null) => wert === null,
} as const;
export type SpannenArt = keyof typeof SPANNEN_WERTE;
export const SPANNEN_ARTEN = Object.keys(SPANNEN_WERTE) as SpannenArt[];

export interface SpannenTreffer {
  /** Ganzer Ausschnitt samt Anfang und Ende. */
  raw: string;
  art: SpannenArt;
  wert: string | null;
  /** Markdown zwischen Anfang und Ende. */
  inhalt: string;
}

const istSpannenArt = (art: string): art is SpannenArt => art in SPANNEN_WERTE;

/**
 * Spanne am Anfang von `src`: Anfang, Inhalt und das passende Ende derselben Art. Gleichartige Spannen im Inneren
 * zählen mit, Code im Text und maskierte Zeichen werden übersprungen. Ohne Ende ist es keine Spanne (null): Der Anfang
 * bleibt dann ein Kommentar. Den Schutz am Zeilenanfang liest ein eigener Leser.
 */
export function findeSpanne(src: string): SpannenTreffer | null {
  const anfang = findeNotiz(src);
  if (!anfang || !istSpannenArt(anfang.art) || !SPANNEN_WERTE[anfang.art](anfang.wert)) return null;
  const innenStart = anfang.raw.length;
  const ende = spannenEnde(src, anfang.art, innenStart);
  if (!ende) return null;
  return { raw: src.slice(0, ende.gesamt), art: anfang.art, wert: anfang.wert, inhalt: src.slice(innenStart, ende.innen) };
}

/** Stelle vor und nach dem Ende einer Spanne der Art `art`, gesucht ab `ab`. */
function spannenEnde(src: string, art: string, ab: number): { innen: number; gesamt: number } | null {
  const muster = /\\[\s\S]|`+|<!--/g;
  muster.lastIndex = ab;
  let tiefe = 1;
  for (let treffer = muster.exec(src); treffer; treffer = muster.exec(src)) {
    const stueck = treffer[0];
    if (stueck.startsWith('\\')) continue;
    if (stueck.startsWith('`')) {
      const spanne = new RegExp(`^${stueck}[\\s\\S]*?[^\`]${stueck}(?!\`)`).exec(src.slice(treffer.index));
      if (spanne) muster.lastIndex = treffer.index + spanne[0].length;
      continue;
    }
    const rest = src.slice(treffer.index);
    const ende = NOTIZ_ENDE.exec(rest);
    if (ende && ende[1] === art) {
      tiefe--;
      if (tiefe === 0) return { innen: treffer.index, gesamt: treffer.index + ende[0].length };
      muster.lastIndex = treffer.index + ende[0].length;
      continue;
    }
    const innen = findeNotiz(rest, art);
    if (innen) {
      tiefe++;
      muster.lastIndex = treffer.index + innen.raw.length;
    }
  }
  return null;
}

/** Spanne in Dateiform. */
export function spanneSchreiben(art: SpannenArt, wert: string | null, inhalt: string): string {
  return `${notizSchreiben(art, wert)}${inhalt}${notizEndeSchreiben(art)}`;
}

/** Erste Stelle in `src`, an der eine Notiz beginnt (für `start` der Tokenizer). */
export function naechsteNotiz(src: string): number {
  const treffer = /<!--[ \t]*kt:/.exec(src);
  return treffer ? treffer.index : -1;
}

/** Erste Stelle in `src`, an der ein Schutz vor einem Kommentar steht. */
export function naechsterSchutz(src: string): number {
  return src.indexOf(`${ZEILENANFANG_SCHUTZ}<!--`);
}

// ---------- Zeilen ----------

/**
 * Notiz allein in einer Zeile am Anfang von `src` (bis zu drei Leerzeichen davor, Leerraum dahinter), samt
 * Zeilenumbruch; sonst null.
 */
export function findeZeilenNotiz(src: string): Notiz | null {
  const einzug = /^ {0,3}/.exec(src)![0].length;
  const notiz = findeNotiz(src.slice(einzug));
  if (!notiz) return null;
  const rest = /^[ \t]*(?:\n|$)/.exec(src.slice(einzug + notiz.raw.length));
  return rest ? { ...notiz, raw: src.slice(0, einzug + notiz.raw.length + rest[0].length) } : null;
}
