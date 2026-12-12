/**
 * Bereinigung der SVG-Anzeige: einzige Wahrheit, was von einer Grafik dargestellt wird. Anzeige, Vorschläge,
 * Prüfung im Code-Editor und die Übernahme von SVG-Dateien fragen alle hier. Erlaubt sind SVG-Elemente und
 * -Attribute aus dem SVG-Profil der Bereinigung und `<use>`, ohne Skripte, ohne foreignObject, ohne
 * Ereignis-Attribute und ohne Verweise nach außen: `href` nur in die Grafik selbst (`#name`, so zeigt `<use>` nur
 * Teile derselben Datei) oder in `<image>` als eingebettetes Bild (`data:image/...`), `url(...)` im Stil nur mit
 * `#name` oder eingebetteten Daten (Bild oder Schrift, so bringen Skizzen ihre Handschrift mit), mit oder ohne
 * Anführungszeichen.
 */
import DOMPurify, { type Config, type DOMPurify as DomPurifyInstanz, type RemovedAttribute } from 'dompurify';
import { schemaVon } from '../../kern/extern';

const KONFIGURATION: Config = {
  USE_PROFILES: { svg: true, svgFilters: true },
  ADD_TAGS: ['use'],
  FORBID_TAGS: ['foreignObject', 'script'],
};

const VERWEIS_ATTRIBUTE = new Set(['href', 'xlink:href']);
/** `url(...)` im Stil; das Ziel steht in Gruppe 1 ("..."), 2 ('...') oder 3 (ohne Anführungszeichen). */
const CSS_URL = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"]*?))\s*\)/gi;
/** Bildfunktionen, deren Adressen auch ohne `url(...)` als Text in Anführungszeichen stehen dürfen. */
const BILD_FUNKTION = /(?:-webkit-)?(?:image-set|image|cross-fade)\(([^;}]*)/gi;
const TEXT_IN_ANFUEHRUNG = /"([^"]*)"|'([^']*)'/g;
const IMPORT = /@import/i;
/** Eingebettete Daten, die eine Grafik im Stil mitbringen darf: Bilder und Schriften. */
const EINGEBETTET = /^data:(?:image\/|font\/|application\/(?:x-)?font)/i;

/**
 * Ist ein Verweis in `href` an diesem Element erlaubt? In die Grafik selbst überall, ein eingebettetes Bild nur in
 * `<image>`: Andere Elemente laden mit `data:` eine fremde Datei (`<use>`), die Bereinigung lässt das weg.
 */
export function verweisErlaubt(wert: string, element: string): boolean {
  const v = wert.trim();
  return v.startsWith('#') || (element.toLowerCase() === 'image' && /^data:image\//i.test(v));
}

/** Bleibt ein Ziel aus `url(...)` in der Grafik? */
function zielIntern(ziel: string): boolean {
  const v = ziel.trim();
  return v.startsWith('#') || EINGEBETTET.test(v);
}

/** Löst Escapes aus CSS auf (`\75 rl(` ist `url(`), damit sie keinen Verweis verstecken. */
function cssEntschluesseln(wert: string): string {
  return wert.replace(/\\([0-9a-f]{1,6})[ \t\n\r\f]?|\\([^\n\r\f0-9a-f])/gi, (_, hex: string | undefined, zeichen: string | undefined) => {
    if (zeichen !== undefined) return zeichen;
    const code = Number.parseInt(hex!, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '�';
  });
}

function urlZiel(treffer: RegExpExecArray | string[]): string {
  return treffer[1] ?? treffer[2] ?? treffer[3] ?? '';
}

/** Enthält ein Wert (Attribut oder Stil) eine Adresse nach außen? */
export function zeigtNachAussen(wert: string): boolean {
  const v = cssEntschluesseln(wert);
  if (IMPORT.test(v)) return true;
  for (const treffer of v.matchAll(CSS_URL)) if (!zielIntern(urlZiel(treffer))) return true;
  for (const funktion of v.matchAll(BILD_FUNKTION)) {
    for (const text of funktion[1].matchAll(TEXT_IN_ANFUEHRUNG)) if (!zielIntern(text[1] ?? text[2] ?? '')) return true;
  }
  return false;
}

/** Stil ohne Verweise nach außen: `@import` fällt weg, `url(...)` nach außen wird `none`; was dann noch nach außen zeigt, fällt ganz weg. */
function stilBereinigen(stil: string): string {
  const ohne = stil
    .replace(/@import[^;]*;?/gi, '')
    .replace(CSS_URL, (ganz: string, ...gruppen: string[]) => (zielIntern(urlZiel([ganz, ...gruppen])) ? ganz : 'none'));
  return zeigtNachAussen(ohne) ? '' : ohne;
}

let instanz: DomPurifyInstanz | null = null;
/** Hat der laufende Durchgang Verweise nach außen aus einem `<style>` genommen? (Den Rest sagt `removed`.) */
let stilGekuerzt = false;

/**
 * Eigene Instanz der Bereinigung: Andere Teile der App (etwa Diagramme) hängen eigene Regeln an die gemeinsame
 * Instanz; die gelten hier nicht, und die Regeln für Verweise gelten nur hier.
 */
function bereinigung(): DomPurifyInstanz {
  if (instanz) return instanz;
  const neu = DOMPurify(window);
  neu.addHook('uponSanitizeAttribute', (knoten, daten) => {
    const name = daten.attrName.toLowerCase();
    if (VERWEIS_ATTRIBUTE.has(name) ? !verweisErlaubt(daten.attrValue, knoten.nodeName) : zeigtNachAussen(daten.attrValue)) daten.keepAttr = false;
  });
  neu.addHook('uponSanitizeElement', (knoten, daten) => {
    if (daten.tagName === 'style' && knoten.textContent && zeigtNachAussen(knoten.textContent)) {
      knoten.textContent = stilBereinigen(knoten.textContent);
      stilGekuerzt = true;
    }
  });
  instanz = neu;
  return neu;
}

// ---------- Was die Bereinigung weglässt ----------

/**
 * Elemente, die nichts zeichnen: Skripte (fallen still weg), Titel, Beschreibung und Metadaten, dazu `body`, in das
 * die Bereinigung den Text liest (sie meldet es als entfernt, weil sie nur seinen Inhalt zurückgibt).
 */
const ZEICHNEN_NICHTS = new Set(['script', 'title', 'desc', 'metadata', 'body']);

/** Name mit Vorsilbe (`zp:ebene`, `zp:name`, `xmlns:zp`): Daten anderer Programme, kein Browser zeichnet sie. */
function mitVorsilbe(name: string): boolean {
  return name.includes(':');
}

/** Verweist die Grafik auf diese Kennung (`href="#name"`, `url(#name)`)? */
function wirdVerwiesen(code: string, kennung: string): boolean {
  const name = kennung.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`#${name}(?![\\w.:-])`).test(code);
}

function elementZeichnet(knoten: Node): boolean {
  if (knoten.nodeType !== Node.ELEMENT_NODE) return false;
  const name = knoten.nodeName.toLowerCase();
  return !ZEICHNEN_NICHTS.has(name) && !mitVorsilbe(name);
}

/**
 * Zeichnete die Grafik mit diesem Attribut etwas anders? Ja bei Verweisen (außer auf Skripte), Adressen nach außen
 * und Kennungen, auf die sie verweist (die Bereinigung nimmt Kennungen wie "head", die Namen im Dokument verdecken
 * würden). Ereignisse sind Skripte und fallen still weg; Attribute, die das SVG-Profil nicht kennt, zeichnet auch
 * kein Browser.
 */
function attributZeichnet(weg: RemovedAttribute, code: string): boolean {
  if (!weg.attribute) return true;
  const name = weg.attribute.name.toLowerCase();
  const wert = weg.attribute.value;
  if (name.startsWith('on')) return false;
  if (VERWEIS_ATTRIBUTE.has(name)) return schemaVon(wert) !== 'javascript';
  if (mitVorsilbe(name)) return false;
  if (name === 'id') return wirdVerwiesen(code, wert);
  return zeigtNachAussen(wert);
}

export interface BereinigteSvg {
  code: string;
  /**
   * Hat die Bereinigung etwas weggelassen, das die Grafik zeigen würde (foreignObject, Verweise nach außen,
   * Animationen)? Skripte, Ereignisse, Kommentare und Daten anderer Programme zählen nicht.
   */
  verlust: boolean;
}

/** Bereinigt (siehe oben) und sagt, ob dabei Sichtbares wegfiel. */
export function svgBereinigtLesen(code: string): BereinigteSvg {
  const b = bereinigung();
  stilGekuerzt = false;
  const sauber = b.sanitize(code, KONFIGURATION) as string;
  const verlust = stilGekuerzt || b.removed.some((weg) => ('element' in weg ? elementZeichnet(weg.element) : attributZeichnet(weg, sauber)));
  return { code: sauber, verlust };
}

/** Nur erlaubte SVG-Elemente und -Attribute (siehe oben). */
export function svgBereinigen(code: string): string {
  return svgBereinigtLesen(code).code;
}

// ---------- Einzelne Teile prüfen ----------
// Die Prüfung im Editor fragt die Bereinigung selbst: ein winziges SVG mit genau diesem Teil, und was übrig bleibt,
// zeigt die Anzeige. So kann die Prüfung nie etwas anderes sagen als die Anzeige.

const elementZwischenspeicher = new Map<string, boolean>();
const attributZwischenspeicher = new Map<string, boolean>();

function maskieren(wert: string): string {
  return wert.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function bereinigtLesen(code: string): Element | null {
  const huelle = document.createElement('div');
  huelle.innerHTML = svgBereinigen(code);
  return huelle.querySelector('svg');
}

/** Gültiger Name für ein Element oder Attribut (sonst gar nicht erst probieren). */
const NAME = /^[A-Za-z_][\w.:-]*$/;

/** Zeigt die Anzeige dieses Element? */
export function elementErlaubt(name: string): boolean {
  const schluessel = name.toLowerCase();
  const bekannt = elementZwischenspeicher.get(schluessel);
  if (bekannt !== undefined) return bekannt;
  let ergebnis = false;
  if (NAME.test(name)) {
    if (schluessel === 'svg') ergebnis = bereinigtLesen('<svg></svg>') !== null;
    else ergebnis = bereinigtLesen(`<svg><${name}></${name}></svg>`)?.firstElementChild?.localName.toLowerCase() === schluessel;
  }
  elementZwischenspeicher.set(schluessel, ergebnis);
  return ergebnis;
}

/** Hängt das Urteil über ein Attribut von seinem Wert ab (Verweise, Adressen)? */
function wertEntscheidet(name: string, wert: string): boolean {
  return VERWEIS_ATTRIBUTE.has(name.toLowerCase()) || /[(:@\\]/.test(wert);
}

/** Behält die Anzeige dieses Attribut mit diesem Wert an diesem Element? */
export function attributErlaubt(element: string, name: string, wert = '1'): boolean {
  if (!NAME.test(name) || !elementErlaubt(element)) return false;
  const schluessel = wertEntscheidet(name, wert) ? `${element}|${name}|${wert}` : `${element}|${name}`.toLowerCase();
  const bekannt = attributZwischenspeicher.get(schluessel);
  if (bekannt !== undefined) return bekannt;
  const attribut = `${name}="${maskieren(wert)}"`;
  const svg = element.toLowerCase() === 'svg'
    ? bereinigtLesen(`<svg ${attribut}></svg>`)
    : bereinigtLesen(`<svg><${element} ${attribut}></${element}></svg>`)?.firstElementChild ?? null;
  const klein = name.toLowerCase();
  const ergebnis = Boolean(svg && [...svg.attributes].some((a) => a.name.toLowerCase() === klein));
  if (attributZwischenspeicher.size > 2000) attributZwischenspeicher.clear();
  attributZwischenspeicher.set(schluessel, ergebnis);
  return ergebnis;
}
