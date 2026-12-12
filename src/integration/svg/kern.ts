/**
 * SVG-Blöcke: Info-Zeile des Code-Zauns lesen und schreiben (```svg w=300 align=center bg=#fff),
 * Quelltext bereinigen und als skalierbares Element aufbauen. Reine Logik ohne Editor.
 */
import { svgBereinigen } from './bereinigen';

export { svgBereinigen };

export type SvgAusrichtung = 'left' | 'center' | 'right';

export interface SvgEinstellungen {
  /** Anzeigebreite in Pixeln, null = natürliche Größe. */
  breite: number | null;
  ausrichtung: SvgAusrichtung;
  /** 'transparent' oder eine Farbe aus der Datei. */
  hintergrund: string;
  /** Unbekannte Teile der Info-Zeile, unverändert in ihrer Reihenfolge. */
  rest: string[];
}

export const SVG_STANDARD: SvgEinstellungen = { breite: null, ausrichtung: 'center', hintergrund: 'transparent', rest: [] };

export const BREITE_MIN = 40;
export const BREITE_MAX = 1600;
/** Ersatzbreite, wenn die Grafik weder Breite noch viewBox hat. */
export const BREITE_ERSATZ = 320;

export type HintergrundId = 'transparent' | 'weiss' | 'sand' | 'grau' | 'dunkel' | 'schwarz';

/** Hintergründe zur Auswahl; die Werte stehen so in der Datei (wie in der alten App). */
export const HINTERGRUENDE: { id: HintergrundId; wert: string }[] = [
  { id: 'transparent', wert: 'transparent' },
  { id: 'weiss', wert: '#ffffff' },
  { id: 'sand', wert: '#f0ebe0' },
  { id: 'grau', wert: '#e7e7ea' },
  { id: 'dunkel', wert: '#2b2b30' },
  { id: 'schwarz', wert: '#000000' },
];

function ersteWort(info: string): string {
  return info.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
}

export function istSvgInfo(info: string): boolean {
  return ersteWort(info) === 'svg';
}

function istAusrichtung(wert: string): wert is SvgAusrichtung {
  return wert === 'left' || wert === 'center' || wert === 'right';
}

/** Einstellungen aus der Info-Zeile; Unbekanntes landet in `rest`. */
export function svgInfoLesen(info: string): SvgEinstellungen {
  const teile = info.trim().split(/\s+/).slice(1).filter(Boolean);
  const ergebnis: SvgEinstellungen = { ...SVG_STANDARD, rest: [] };
  for (const teil of teile) {
    const gleich = teil.indexOf('=');
    const schluessel = gleich < 0 ? '' : teil.slice(0, gleich).toLowerCase();
    const wert = gleich < 0 ? '' : teil.slice(gleich + 1);
    if ((schluessel === 'w' || schluessel === 'width') && Number.parseInt(wert, 10) > 0) {
      ergebnis.breite = Number.parseInt(wert, 10);
    } else if (schluessel === 'align' && istAusrichtung(wert)) {
      ergebnis.ausrichtung = wert;
    } else if (schluessel === 'bg' && wert) {
      ergebnis.hintergrund = wert;
    } else {
      ergebnis.rest.push(teil);
    }
  }
  return ergebnis;
}

/** Info-Zeile aus den Einstellungen; Standardwerte entfallen. */
export function svgInfoSchreiben(e: SvgEinstellungen): string {
  const teile = ['svg'];
  if (e.breite != null) teile.push(`w=${Math.round(e.breite)}`);
  if (e.ausrichtung !== 'center') teile.push(`align=${e.ausrichtung}`);
  if (e.hintergrund && e.hintergrund !== 'transparent') teile.push(`bg=${e.hintergrund}`);
  teile.push(...e.rest);
  return teile.join(' ');
}

export function breiteBegrenzen(breite: number): number {
  return Math.max(BREITE_MIN, Math.min(BREITE_MAX, Math.round(breite)));
}

/** Neue Breite nach Vergrößern oder Verkleinern um `faktor`. */
export function breiteSkalieren(e: SvgEinstellungen, natuerlich: number | null, faktor: number): number {
  return breiteBegrenzen((e.breite ?? natuerlich ?? BREITE_ERSATZ) * faktor);
}

function natuerlicheBreite(svg: SVGSVGElement): number | null {
  const attribut = Number.parseFloat(svg.getAttribute('width') ?? '');
  if (attribut > 0) return attribut;
  const teile = (svg.getAttribute('viewBox') ?? '').split(/[\s,]+/);
  const ausViewBox = Number.parseFloat(teile[2] ?? '');
  return ausViewBox > 0 ? ausViewBox : null;
}

/** Ergänzt eine fehlende viewBox aus width und height, damit die Grafik frei skaliert. */
export function viewBoxNormalisieren(svg: SVGSVGElement): void {
  if (svg.getAttribute('viewBox')) return;
  const breite = Number.parseFloat(svg.getAttribute('width') ?? '0');
  const hoehe = Number.parseFloat(svg.getAttribute('height') ?? '0');
  if (breite > 0 && hoehe > 0) svg.setAttribute('viewBox', `0 0 ${breite} ${hoehe}`);
}

/** Stil im abgeschirmten Bereich: die Grafik füllt den Rahmen, die Breite setzt der Rahmen. */
const ABSCHIRM_STIL = ':host { display: block; } svg { display: block; width: 100%; height: auto; }';

/**
 * Setzt die Grafik abgeschirmt in `ziel` ein (Shadow DOM): `<style>` und Kennungen der Grafik wirken nur
 * in der Grafik, nicht auf die Seite oder andere Grafiken. Farben wie `currentColor` erbt sie weiter.
 */
export function svgAbgeschirmtEinsetzen(ziel: HTMLElement, svg: SVGSVGElement): void {
  const wurzel = ziel.shadowRoot ?? ziel.attachShadow({ mode: 'open' });
  const stil = document.createElement('style');
  stil.textContent = ABSCHIRM_STIL;
  wurzel.replaceChildren(stil, svg);
}

/** Hintergrundfarbe aus der Info-Zeile; nur Farben, keine Bilder oder Adressen. */
export function hintergrundFarbe(wert: string): string | null {
  if (!wert || wert === 'transparent') return null;
  const probe = document.createElement('span').style;
  probe.backgroundColor = wert;
  return probe.backgroundColor ? wert : null;
}

export interface GebauteSvg {
  svg: SVGSVGElement;
  natuerlicheBreite: number | null;
}

/** Bereinigtes, skalierbares Element; null, wenn kein lesbares SVG darin steht. */
export function svgElementBauen(code: string): GebauteSvg | null {
  const huelle = document.createElement('div');
  huelle.innerHTML = svgBereinigen(code);
  const svg = huelle.querySelector('svg');
  if (!svg || svg.namespaceURI !== 'http://www.w3.org/2000/svg') return null;
  const element = svg as SVGSVGElement;
  const natuerlich = natuerlicheBreite(element);
  viewBoxNormalisieren(element);
  element.removeAttribute('width');
  element.removeAttribute('height');
  return { svg: element, natuerlicheBreite: natuerlich };
}
