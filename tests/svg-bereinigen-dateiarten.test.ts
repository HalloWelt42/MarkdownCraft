/**
 * Gegenprüfung: Die schärfere Bereinigung der SVG-Anzeige nimmt nur Verweise nach außen weg. Grafiken, wie
 * sie Skizzen, Zeichnungen und Handschrift schreiben, und interne Verweise in jeder Schreibweise bleiben wie zuvor;
 * Prüfung und Anzeige urteilen gleich.
 */
import DOMPurify from 'dompurify';
import { describe, expect, test } from 'vitest';
import { svgBereinigen, zeigtNachAussen } from '../src/integration/svg/bereinigen';
import { svgPruefen } from '../src/integration/svg/pruefen';
import { blattSchreiben } from '../src/handschrift/format/svg';
import { neuesBlatt, strichGestuft } from '../src/handschrift/modell';
import { TEXTE_SVG_PRUEFUNG } from '../src/texte/code-editor';
import { papierAusDatei } from '../src/handschrift/papier/papier';

/** Die Bereinigung vor (gemeinsame Instanz, ohne Regeln für Verweise). */
function vorher(code: string): string {
  return DOMPurify.sanitize(code, { USE_PROFILES: { svg: true, svgFilters: true }, FORBID_TAGS: ['foreignObject', 'script'] }) as string;
}

const FONT = 'd09GMgABAAAAAA';
const PNG = 'iVBORw0KGgo=';

/** So exportiert der Skizzen-Editor (eingebettete Szene, Schrift als Daten in @font-face, Bild als Symbol). */
const SKIZZE = '<svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" width="200" height="100">'
  + '<!-- svg-source:excalidraw --><metadata><!-- payload-start -->eyJ2<!-- payload-end --></metadata>'
  + `<defs><style class="style-fonts">\n      @font-face { font-family: Excalifont; src: url(data:font/woff2;base64,${FONT}); }</style>`
  + `<symbol id="image-abc"><image href="data:image/png;base64,${PNG}" width="100%" height="100%"/></symbol>`
  + '<clipPath id="c1"><rect width="10" height="10"/></clipPath></defs>'
  + '<rect x="0" y="0" width="200" height="100" fill="#ffffff"></rect><g clip-path="url(#c1)"><rect width="5" height="5"/></g>'
  + '<text x="0" y="17.6" font-family="Excalifont, Xiaolai, Segoe UI Emoji" font-size="16px" fill="#1e1e1e" style="white-space: pre;">Hallo</text></svg>';

/** So exportiert der Zeichnungs-Editor (Beschriftung als HTML mit Ersatz, Verlauf, Bild über xlink:href, Webschrift). */
const ZEICHNUNG = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" width="121px" height="61px" viewBox="-0.5 -0.5 121 61" content="&lt;mxfile&gt;&lt;/mxfile&gt;" style="background-color: rgb(255, 255, 255);">'
  + '<defs><style type="text/css">@import url(https://fonts.example.org/css2?family=Hand);</style>'
  + '<linearGradient x1="0%" y1="0%" x2="0%" y2="100%" id="mx-gradient-1"><stop offset="0%" style="stop-color: rgb(218, 232, 252); stop-opacity: 1;"/></linearGradient></defs>'
  + '<g><rect x="0" y="0" width="120" height="60" fill="url(#mx-gradient-1)" stroke="#6c8ebf" pointer-events="all"/>'
  + '<switch><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml">Hallo</div></foreignObject>'
  + '<text x="60" y="34" font-family="Helvetica" font-size="12px" text-anchor="middle">Hallo</text></switch>'
  + `<image x="1" y="1" width="10" height="10" xlink:href="data:image/png;base64,${PNG}" preserveAspectRatio="none"/></g></svg>`;

function handschrift(): string {
  const b = neuesBlatt(papierAusDatei({ art: 'liniert' }));
  b.fremd.push(`<image href="data:image/jpeg;base64,/9j/4AAQ" x="1" y="1" width="5" height="5"/>`);
  b.striche.push(strichGestuft({
    id: 's-1', werkzeug: 'fueller', farbe: 'text', staerke: 3.5, beginn: 1_764_700_000_000, ohneDruck: false,
    punkte: [{ x: 40, y: 40, t: 0, druck: 0.5, azimut: 0.5, hoehe: 1.2 }, { x: 200, y: 44, t: 30, druck: 0.6, azimut: 0.5, hoehe: 1.2 }],
  }));
  return blattSchreiben(b);
}

describe('Bereinigung: Dateiarten der App bleiben, wie sie waren', () => {
  test('Skizze: eingebettete Schrift, Bild und Ausschnitt bleiben', () => {
    const sauber = svgBereinigen(SKIZZE);
    expect(sauber).toBe(vorher(SKIZZE));
    expect(sauber).toContain(`src: url(data:font/woff2;base64,${FONT})`);
    expect(sauber).toContain(`href="data:image/png;base64,${PNG}"`);
    expect(sauber).toContain('clip-path="url(#c1)"');
  });

  test('Zeichnung: nur die Webschrift von außen fällt weg', () => {
    const sauber = svgBereinigen(ZEICHNUNG);
    expect(sauber).not.toContain('@import');
    expect(sauber).not.toContain('fonts.example.org');
    expect(sauber.replace('<style type="text/css"></style>', '')).toBe(vorher(ZEICHNUNG).replace(/<style type="text\/css">[^<]*<\/style>/, ''));
    expect(sauber).toContain('fill="url(#mx-gradient-1)"');
    expect(sauber).toContain(`xlink:href="data:image/png;base64,${PNG}"`);
    expect(sauber).toContain('>Hallo</text>');
  });

  test('Handschrift: Papier, Striche und eingebettete Bilder bleiben', () => {
    const code = handschrift();
    const sauber = svgBereinigen(code);
    expect(sauber).toBe(vorher(code));
    expect(sauber).toMatch(/<rect width="800" height="1200" fill="#[0-9a-f]{6}"/);
    expect(sauber).toMatch(/<g transform="scale\([0-9.]+\)"><g opacity="1"><line /);
    expect(sauber).toContain('href="data:image/jpeg;base64,/9j/4AAQ"');
    expect(sauber).toMatch(/<path id="s-1"[^>]* d="M/);
  });
});

describe('Bereinigung: interne Verweise in jeder Schreibweise', () => {
  const INTERN = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><linearGradient id="g"/><mask id="m"/>'
    + '<pattern id="p"/><marker id="k"/><filter id="f"/><clipPath id="c"/></defs>'
    + `<rect fill="url('#g')" mask='url("#m")' filter="url( #f )" clip-path="url(#c)" marker-end="url(#k)"`
    + ` style="fill: url(&quot;#p&quot;); stroke: url('#g')"/>`
    + `<style>.a { fill: url("#g"); clip-path: url( '#m' ) } .b { background: url(data:image/png;base64,${PNG}) }</style></svg>`;

  test('Anführungszeichen und Leerraum in url(...) brechen nichts', () => {
    expect(svgBereinigen(INTERN)).toBe(vorher(INTERN));
  });

  test('die Prüfung meldet dort nichts nach außen', () => {
    expect(svgPruefen(INTERN).filter((b) => b.meldung === TEXTE_SVG_PRUEFUNG.urlAussen)).toEqual([]);
    expect(svgPruefen(SKIZZE).filter((b) => b.meldung === TEXTE_SVG_PRUEFUNG.urlAussen)).toEqual([]);
  });
});

describe('Bereinigung: versteckte Verweise nach außen', () => {
  const FAELLE = [
    `url('https://x/a.png')`,
    'url( "https://x/a.png" )',
    'url(//x/a.png)',
    '\\75 rl(https://x/a.png)',
    '\\@import "https://x/a.css"',
    `image-set("https://x/a.png" 1x)`,
    `-webkit-image-set('https://x/a.png' 1x)`,
    'url(a.png)',
  ];

  test.each(FAELLE)('%s zeigt nach außen', (wert) => {
    expect(zeigtNachAussen(wert)).toBe(true);
  });

  test.each(FAELLE)('%s fällt aus Stil-Attribut und <style> weg', (wert) => {
    const attribut = wert.replace(/"/g, '&quot;');
    const sauber = svgBereinigen(`<svg><rect style="background: ${attribut}"/><style>.a { background: ${wert} }</style></svg>`);
    expect(sauber).not.toMatch(/x\/a\.(png|css)|a\.png/);
  });

  test('die Prüfung findet sie auch hinter Entitäten und in CDATA', () => {
    const imAttribut = svgPruefen('<svg><rect style="fill: url(&quot;https://x/a&quot;)"/></svg>');
    expect(imAttribut.map((b) => b.meldung)).toContain(TEXTE_SVG_PRUEFUNG.urlAussen);
    const inCdata = svgPruefen('<svg><style><![CDATA[ .a { fill: url(https://x/a) } ]]></style></svg>');
    expect(inCdata.map((b) => b.meldung)).toContain(TEXTE_SVG_PRUEFUNG.urlAussen);
    const geteilt = svgPruefen('<svg><style>.a { fill: url(&quot;https://x/a&quot;) }</style></svg>');
    expect(geteilt.map((b) => b.meldung)).toContain(TEXTE_SVG_PRUEFUNG.urlAussen);
  });
});
