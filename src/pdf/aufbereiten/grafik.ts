/**
 * SVG für den Satz (Recherche 13, 4.1): Der Satz zeichnet SVG als Vektor mit echtem Text, kennt aber kein
 * `foreignObject` (HTML-Beschriftungen fielen still weg) und keine Schriften aus `@font-face` (sie würden still
 * ersetzt). Beides wird hier erkannt: HTML-Beschriftungen werden SVG-Text, eingebettete Schriften (so bringen
 * Skizzen ihre Handschrift mit) werden herausgelöst, damit der Satz sie unter ihrem Namen lädt (`medien.ts`).
 * Schatten fallen weg (der Satz würde sie rastern). Dazu bekommt jede Grafik feste Maße, damit ihre Größe im Satz
 * stimmt, und, wenn sie ihn mitbringt, ihren Titel als Beschreibung.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';
const UTF8 = new TextEncoder();

export interface SatzSvg {
  daten: Uint8Array;
  /** Natürliche Breite in CSS-Pixeln (aus width oder viewBox), null wenn unbekannt. */
  breitePx: number | null;
  /** Natürliche Höhe in CSS-Pixeln, null wenn unbekannt. */
  hoehePx: number | null;
  /** Zahl der HTML-Beschriftungen, die SVG-Text wurden. */
  aufgeloest: number;
  /** Schriften, die die Grafik über `@font-face` mitbringt. */
  schriften: GrafikSchrift[];
  /** Titel oder Beschreibung der Grafik (`<title>`, `<desc>`, `aria-label`), null ohne. */
  titel: string | null;
}

/** Eine eingebettete Schrift: Familie, wie die Grafik sie nennt, und ihre Daten; ohne Daten liegt sie anderswo. */
export interface GrafikSchrift {
  familie: string;
  format: 'woff2' | 'woff' | 'sfnt' | 'unbekannt';
  daten: Uint8Array | null;
}

function zahl(wert: string | null): number | null {
  if (!wert || /%$/.test(wert.trim())) return null;
  const n = Number.parseFloat(wert);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function viewBox(svg: Element): number[] | null {
  const teile = (svg.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  return teile.length === 4 && teile.every(Number.isFinite) && teile[2] > 0 && teile[3] > 0 ? teile : null;
}

/** Zeilen der HTML-Beschriftung: `<br>` und Blockelemente trennen. */
function beschriftungsZeilen(fo: Element): string[] {
  const kopie = fo.cloneNode(true) as Element;
  kopie.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  kopie.querySelectorAll('div, p, li').forEach((block) => block.append('\n'));
  return (kopie.textContent ?? '').split('\n').map((z) => z.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/** Ersetzt ein `foreignObject` durch zentrierten SVG-Text in seinem Rahmen; liefert, ob Text entstand. */
function beschriftungAufloesen(fo: Element): boolean {
  const eltern = fo.parentElement;
  // Eine Weiche mit Ersatz in SVG (so speichern Zeichnungen ihre Beschriftungen) braucht nur den Ersatz.
  if (eltern?.localName === 'switch' && [...eltern.children].some((k) => k !== fo)) {
    fo.remove();
    return false;
  }
  const zeilen = beschriftungsZeilen(fo);
  const dok = fo.ownerDocument;
  if (!zeilen.length) {
    fo.remove();
    return false;
  }
  const x = (zahl(fo.getAttribute('x')) ?? 0) + (zahl(fo.getAttribute('width')) ?? 0) / 2;
  const y = (zahl(fo.getAttribute('y')) ?? 0) + (zahl(fo.getAttribute('height')) ?? 0) / 2;
  const text = dok.createElementNS(SVG_NS, 'text');
  text.setAttribute('x', String(x));
  text.setAttribute('y', String(y - ((zeilen.length - 1) * 1.2 * 14) / 2));
  text.setAttribute('text-anchor', 'middle');
  text.setAttribute('dominant-baseline', 'central');
  text.setAttribute('font-size', '14');
  zeilen.forEach((zeile, i) => {
    const teil = dok.createElementNS(SVG_NS, 'tspan');
    teil.setAttribute('x', String(x));
    if (i > 0) teil.setAttribute('dy', '1.2em');
    teil.textContent = zeile;
    text.append(teil);
  });
  fo.replaceWith(text);
  return true;
}

/** Bausteine eines Schattens (versetzte, weichgezeichnete Kopie); ein Filter nur aus ihnen ist ein Schatten. */
const SCHATTEN_TEILE = new Set(['feDropShadow', 'feGaussianBlur', 'feOffset', 'feFlood', 'feComposite', 'feMerge', 'feMergeNode', 'feColorMatrix', 'feBlend']);
const CSS_SCHATTEN = /filter\s*:\s*drop-shadow\([^;{}]*\)\s*;?/gi;

/**
 * Entfernt Schatten: Der Satz zeichnet SVG-Filter als Rasterbild (Prüfliste Nr. 17 verlangt Vektor), auf Papier
 * tragen Schatten nichts. Andere Filter (etwa Weichzeichner allein) bleiben.
 */
function schattenEntfernen(svg: Element): void {
  const schatten = new Set<string>();
  for (const filter of [...svg.getElementsByTagName('filter')]) {
    const teile = [...filter.getElementsByTagName('*')].map((e) => e.localName);
    if (teile.some((t) => t === 'feDropShadow' || t === 'feOffset') && teile.every((t) => SCHATTEN_TEILE.has(t))) {
      if (filter.id) schatten.add(filter.id);
      filter.remove();
    }
  }
  for (const element of [svg, ...svg.getElementsByTagName('*')]) {
    const verweis = /^url\(\s*['"]?#([^'")]+)['"]?\s*\)$/.exec(element.getAttribute('filter')?.trim() ?? '');
    if (verweis && schatten.has(verweis[1])) element.removeAttribute('filter');
    const stil = element.getAttribute('style');
    if (stil && CSS_SCHATTEN.test(stil)) element.setAttribute('style', stil.replace(CSS_SCHATTEN, ''));
    CSS_SCHATTEN.lastIndex = 0;
  }
  for (const regeln of [...svg.getElementsByTagName('style')]) regeln.textContent = (regeln.textContent ?? '').replace(CSS_SCHATTEN, '');
}

const FONT_FACE = /@font-face\s*{([^}]*)}/gi;

function base64Bytes(text: string): Uint8Array | null {
  try {
    const binaer = atob(text.replace(/\s+/g, ''));
    const bytes = new Uint8Array(binaer.length);
    for (let i = 0; i < binaer.length; i++) bytes[i] = binaer.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

function schriftFormat(typ: string, daten: Uint8Array | null): GrafikSchrift['format'] {
  const kopf = daten ? String.fromCharCode(...daten.subarray(0, 4)) : '';
  if (kopf === 'wOF2' || /woff2/i.test(typ)) return 'woff2';
  if (kopf === 'wOFF' || /woff/i.test(typ)) return 'woff';
  if (kopf === 'OTTO' || kopf === 'true' || kopf === '\x00\x01\x00\x00' || /ttf|otf|truetype|opentype|sfnt/i.test(typ)) return 'sfnt';
  return 'unbekannt';
}

/** Schriften aus `@font-face`-Regeln: Familie und, bei einer Daten-Adresse in Base64, die Bytes. */
export function eingebetteteSchriften(css: string): GrafikSchrift[] {
  const schriften: GrafikSchrift[] = [];
  for (const [, regel] of css.matchAll(FONT_FACE)) {
    const familie = /font-family\s*:\s*(['"]?)([^;'"]+)\1/i.exec(regel)?.[2]?.trim();
    if (!familie) continue;
    const adresse = /url\(\s*(['"]?)([^'")]*)\1\s*\)/i.exec(regel)?.[2]?.trim() ?? '';
    const datenAdresse = /^data:([^;,]*)(;base64)?,(.*)$/is.exec(adresse);
    const daten = datenAdresse?.[2] ? base64Bytes(datenAdresse[3]) : null;
    schriften.push({ familie, format: schriftFormat(datenAdresse ? datenAdresse[1] : adresse, daten), daten });
  }
  return schriften;
}

function grafikTitel(svg: Element): string | null {
  const kind = (name: string) => [...svg.children].find((k) => k.localName === name)?.textContent?.replace(/\s+/g, ' ').trim();
  return kind('title') || svg.getAttribute('aria-label')?.trim() || kind('desc') || null;
}

/** Bereitet SVG-Text für den Satz auf; null, wenn kein lesbares SVG darin steht. */
export function svgFuerSatz(quelle: string): SatzSvg | null {
  const dok = new DOMParser().parseFromString(quelle, 'image/svg+xml');
  const svg = dok.documentElement;
  if (!svg || svg.localName !== 'svg' || dok.getElementsByTagName('parsererror').length) return null;
  let aufgeloest = 0;
  for (const fo of [...svg.getElementsByTagName('foreignObject')]) if (beschriftungAufloesen(fo)) aufgeloest++;
  schattenEntfernen(svg);
  const schriften = [...svg.getElementsByTagName('style')].flatMap((stil) => eingebetteteSchriften(stil.textContent ?? ''));

  const box = viewBox(svg);
  let breite = zahl(svg.getAttribute('width'));
  let hoehe = zahl(svg.getAttribute('height'));
  if (box) {
    // Prozentangaben und fehlende Maße kommen aus der viewBox, im Seitenverhältnis der Grafik.
    if (breite === null && hoehe !== null) breite = (hoehe * box[2]) / box[3];
    if (hoehe === null && breite !== null) hoehe = (breite * box[3]) / box[2];
    breite ??= box[2];
    hoehe ??= box[3];
  }
  if (breite !== null && hoehe !== null) {
    svg.setAttribute('width', String(breite));
    svg.setAttribute('height', String(hoehe));
  }
  svg.removeAttribute('style');
  if (!svg.getAttribute('xmlns')) svg.setAttribute('xmlns', SVG_NS);
  const text = new XMLSerializer().serializeToString(svg);
  return { daten: UTF8.encode(text), breitePx: breite, hoehePx: hoehe, aufgeloest, schriften, titel: grafikTitel(svg) };
}

/** Ist das ein SVG (Text, der mit einem SVG- oder XML-Kopf beginnt)? */
export function istSvg(daten: Uint8Array): boolean {
  const anfang = new TextDecoder().decode(daten.subarray(0, 512)).trimStart().toLowerCase();
  return anfang.startsWith('<svg') || ((anfang.startsWith('<?xml') || anfang.startsWith('<!--')) && anfang.includes('<svg'));
}
