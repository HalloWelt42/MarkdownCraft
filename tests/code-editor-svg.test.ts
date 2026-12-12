/**
 * Code-Editor für SVG. Vorschläge nur aus dem, was die Anzeige darstellt, Prüfung beim Tippen, "Code ordnen"
 * ändert nur Leerraum, und der Block bleibt beim Öffnen und Schließen Zeichen für Zeichen, wie er war.
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { CompletionContext, type Completion, type CompletionResult } from '@codemirror/autocomplete';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { attributErlaubt, elementErlaubt, svgBereinigen } from '../src/integration/svg/bereinigen';
import { DARSTELLUNG, ELEMENTE, KERN_ATTRIBUTE, SCHRIFT, attributeVon, kinderVon } from '../src/integration/svg/schema';
import { svgPruefen } from '../src/integration/svg/pruefen';
import { svgOrdnen } from '../src/integration/svg/ordnen';
import { SVG_SPRACHE, svgVorschlaege } from '../src/editor/code-editor/svg';
import { CodeEditor, platzFuerSchwebendes, type FarbVorschlag } from '../src/editor/code-editor/editor';
import { editorMit } from './bloecke-hilfe';

afterEach(() => {
  vi.useRealTimers();
});

// ---------- Hilfen ----------

/** Vorschläge an der Stelle `|` im Code. */
function vorschlaege(mitMarke: string, explizit = false): CompletionResult | null {
  const pos = mitMarke.indexOf('|');
  const doc = mitMarke.replace('|', '');
  const state = EditorState.create({ doc, extensions: [SVG_SPRACHE.erweiterungen] });
  ensureSyntaxTree(state, doc.length, 5000);
  return svgVorschlaege(new CompletionContext(state, pos, explizit));
}

function namen(ergebnis: CompletionResult | null): string[] {
  return (ergebnis?.options ?? []).map((o) => o.label);
}

/** Bau der Grafik ohne Leerraum zwischen Elementen: Name, Attribute, Text. */
function struktur(code: string): string {
  const doc = new DOMParser().parseFromString(code, 'image/svg+xml');
  const zeigen = (k: Node): string => {
    if (k.nodeType === Node.TEXT_NODE) return /\S/.test(k.textContent ?? '') ? `"${k.textContent}"` : '';
    if (k.nodeType === Node.COMMENT_NODE) return `<!--${k.textContent}-->`;
    if (!(k instanceof Element)) return '';
    const attribute = [...k.attributes].map((a) => `${a.name}=${a.value}`).sort().join(' ');
    return `<${k.localName} ${attribute}>${[...k.childNodes].map(zeigen).join('')}</${k.localName}>`;
  };
  return zeigen(doc.documentElement);
}

function offenerSvgBlock(markdown: string) {
  vi.useFakeTimers();
  const e = editorMit(markdown);
  const block = e.view.dom.querySelector<HTMLElement>('.kt-svg')!;
  block.querySelector<HTMLElement>('.kt-quelltext-grafik')!.click();
  const view = EditorView.findFromDOM(block.querySelector<HTMLElement>('.kt-code-editor .cm-content')!)!;
  const knopf = (klasse: string) => block.querySelector<HTMLButtonElement>(`.${klasse}`)!;
  return { e, block, view, knopf };
}

// ---------- Erlaubnisliste ----------

describe('SVG: nur, was die Anzeige darstellt', () => {
  test('jedes Element und Attribut im Schema lässt die Bereinigung durch', () => {
    for (const [name, schema] of Object.entries(ELEMENTE)) {
      expect(elementErlaubt(name), name).toBe(true);
      const alle = { ...schema.attribute, ...(schema.darstellung ? DARSTELLUNG : {}), ...(schema.schrift ? SCHRIFT : {}), ...KERN_ATTRIBUTE };
      expect(Object.keys(attributeVon(name)).sort(), name).toEqual(Object.keys(alle).sort());
    }
  });

  test('Skripte, fremder Inhalt und Ereignisse sind nie dabei', () => {
    for (const name of ['script', 'foreignObject', 'animate', 'set', 'iframe']) {
      expect(elementErlaubt(name), name).toBe(false);
      expect(kinderVon('svg')).not.toContain(name);
    }
    expect(attributErlaubt('rect', 'onclick', 'x()')).toBe(false);
    expect(Object.keys(attributeVon('rect')).some((a) => a.startsWith('on'))).toBe(false);
  });

  test('<use> zeigt nur Teile derselben Grafik', () => {
    expect(elementErlaubt('use')).toBe(true);
    for (const name of ['href', 'xlink:href']) {
      expect(attributErlaubt('use', name, '#stern'), name).toBe(true);
      for (const aussen of ['https://example.org/s.svg#stern', 'symbole.svg#stern', 'data:image/svg+xml;base64,PHN2Zy8+#a']) {
        expect(attributErlaubt('use', name, aussen), `${name}=${aussen}`).toBe(false);
      }
    }
  });

  test('keine Verweise nach außen, Verweise in die Grafik bleiben', () => {
    const sauber = svgBereinigen(
      '<svg><style>@import url(http://a/b.css); .a { fill: url(https://x/y) }</style>' +
      '<image href="https://x/a.png"/><image href="data:image/png;base64,AAAA"/>' +
      '<rect fill="url(https://x/#a)"/><rect fill="url(#v)"/><textPath href="#p"/></svg>',
    );
    expect(sauber).not.toMatch(/https?:/);
    expect(sauber).not.toContain('@import');
    expect(sauber).toContain('data:image/png;base64,AAAA');
    expect(sauber).toContain('fill="url(#v)"');
    expect(sauber).toContain('href="#p"');
  });
});

// ---------- Vorschläge ----------

describe('SVG: Vorschläge', () => {
  test('Elemente je Ort', () => {
    const inSvg = namen(vorschlaege('<svg><|'));
    expect(inSvg).toEqual(expect.arrayContaining(['rect', 'circle', 'path', 'text', 'g', 'linearGradient']));
    expect(inSvg).not.toContain('script');
    expect(inSvg).not.toContain('stop');
    expect(namen(vorschlaege('<svg><linearGradient id="v"><|'))).toEqual(['stop']);
    expect(namen(vorschlaege('<svg><filter id="f"><fe|')).every((n) => n.startsWith('fe'))).toBe(true);
    expect(namen(vorschlaege('<|'))).toEqual(['svg']);
  });

  test('Attribute des Elements, schon gesetzte fallen weg', () => {
    const rect = namen(vorschlaege('<svg><rect x="1" |'));
    expect(rect).toEqual(expect.arrayContaining(['y', 'width', 'height', 'rx', 'fill', 'stroke', 'stroke-linecap', 'opacity']));
    expect(rect).not.toContain('x');
    expect(rect).not.toContain('cx');
    expect(namen(vorschlaege('<svg><circle |'))).toEqual(expect.arrayContaining(['cx', 'cy', 'r']));
    expect(namen(vorschlaege('<svg><text |'))).toEqual(expect.arrayContaining(['text-anchor', 'font-size', 'font-weight']));
  });

  test('Attribut einfügen setzt ="" und die Schreibmarke dazwischen', () => {
    const doc = '<svg><rect stro/></svg>';
    const view = new EditorView({ state: EditorState.create({ doc, extensions: [SVG_SPRACHE.erweiterungen] }) });
    ensureSyntaxTree(view.state, doc.length, 5000);
    const pos = doc.indexOf('stro') + 4;
    const ergebnis = svgVorschlaege(new CompletionContext(view.state, pos, false))!;
    const breite = ergebnis.options.find((o) => o.label === 'stroke-width')!;
    (breite.apply as (v: EditorView, c: Completion, von: number, bis: number) => void)(view, breite, ergebnis.from, pos);
    expect(view.state.doc.toString()).toBe('<svg><rect stroke-width=""/></svg>');
    expect(view.state.selection.main.head).toBe('<svg><rect stroke-width="'.length);
    view.destroy();
  });

  test('begrenzte Werte: nur diese', () => {
    expect(namen(vorschlaege('<svg><rect stroke-linecap="|"/></svg>'))).toEqual(['butt', 'round', 'square']);
    expect(namen(vorschlaege('<svg><path fill-rule="|"/></svg>'))).toEqual(['nonzero', 'evenodd']);
    expect(namen(vorschlaege('<svg><text text-anchor="mi|"/></svg>'))).toEqual(['start', 'middle', 'end']);
    expect(namen(vorschlaege('<svg><rect stroke-linejoin="|"/></svg>'))).toEqual(['miter', 'round', 'bevel']);
  });

  test('Längen und Zahlen: keine Liste', () => {
    expect(vorschlaege('<svg><rect width="|"/></svg>')).toBeNull();
  });

  test('Farben mit Probe, dazu die Farben im Code und Verläufe', () => {
    const ergebnis = vorschlaege('<svg><linearGradient id="verlauf"/><circle fill="#336699"/><rect fill="|"/></svg>');
    const farben = ergebnis!.options as FarbVorschlag[];
    expect(farben[0]).toMatchObject({ label: 'currentColor' });
    expect(farben.find((f) => f.label === '#336699')?.farbe).toBe('#336699');
    expect(namen(ergebnis)).toContain('none');
    expect(namen(ergebnis)).toContain('url(#verlauf)');
  });

  test('Verweise nennen die Kennungen der Grafik', () => {
    expect(namen(vorschlaege('<svg><path id="bahn" d="M0 0"/><text><textPath href="|"/></text></svg>'))).toEqual(['#bahn']);
    expect(namen(vorschlaege('<svg><clipPath id="zu"/><rect clip-path="|"/></svg>'))).toEqual(['none', 'url(#zu)']);
  });

  test('Verweise nur auf Elemente, auf die das Attribut zeigen kann (Gegenprüfung)', () => {
    const vorrat = '<svg><defs><clipPath id="zu"/><mask id="maske"/><filter id="weich"/><marker id="spitze"/>'
      + '<linearGradient id="verlauf"/><pattern id="muster"/><path id="bahn" d="M0 0"/></defs>';
    expect(namen(vorschlaege(`${vorrat}<rect clip-path="|"/></svg>`))).toEqual(['none', 'url(#zu)']);
    expect(namen(vorschlaege(`${vorrat}<rect mask="|"/></svg>`))).toEqual(['none', 'url(#maske)']);
    expect(namen(vorschlaege(`${vorrat}<rect filter="|"/></svg>`))).toEqual(['none', 'url(#weich)']);
    expect(namen(vorschlaege(`${vorrat}<path marker-end="|"/></svg>`))).toEqual(['none', 'url(#spitze)']);
    expect(namen(vorschlaege(`${vorrat}<text><textPath href="|"/></text></svg>`))).toEqual(['#bahn']);
    expect(namen(vorschlaege(`${vorrat}<radialGradient href="|"/></svg>`))).toEqual(['#verlauf']);
    expect(vorschlaege(`${vorrat}<image href="|"/></svg>`)).toBeNull();
  });
});

// ---------- Lage der Vorschläge ----------

describe('SVG: Vorschläge über der Bildschirmtastatur (Gegenprüfung)', () => {
  /** Visual Viewport wie auf dem iPad mit Tastatur: oben 600 px sichtbar, darunter die Tastatur. */
  function tastatur() {
    const ziel = new EventTarget();
    const sicht = Object.assign(ziel, { offsetLeft: 0, offsetTop: 12, width: 768, height: 600 });
    vi.stubGlobal('visualViewport', sicht);
    return sicht;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('Platz für Vorschläge ist der sichtbare Bereich, nicht das ganze Fenster', () => {
    tastatur();
    expect(platzFuerSchwebendes()).toEqual({ left: 0, top: 12, right: 768, bottom: 612 });
  });

  test('der Editor hört auf Tastatur auf und zu und meldet sich beim Schließen ab', () => {
    const sicht = tastatur();
    const an = vi.spyOn(sicht, 'addEventListener');
    const ab = vi.spyOn(sicht, 'removeEventListener');
    const eltern = document.createElement('div');
    document.body.append(eltern);
    const editor = new CodeEditor({ eltern, text: '<svg/>', sprache: SVG_SPRACHE, beschriftung: 'SVG', beiAenderung: () => {}, beiBeenden: () => {} });
    expect(an.mock.calls.map((c) => c[0])).toEqual(expect.arrayContaining(['resize', 'scroll']));
    sicht.dispatchEvent(new Event('resize'));
    editor.zerstoeren();
    expect(ab.mock.calls.map((c) => c[0])).toEqual(expect.arrayContaining(['resize', 'scroll']));
    eltern.remove();
  });
});

// ---------- Prüfung ----------

describe('SVG: Prüfung beim Tippen', () => {
  const meldungen = (code: string) => svgPruefen(code).map((b) => `${b.schwere}: [${code.slice(b.von, b.bis)}] ${b.meldung}`);

  test('die Vorlage ist sauber', () => {
    expect(svgPruefen('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 60">\n  <rect x="4" y="4" width="112" height="52" rx="6" fill="none" stroke="currentColor" stroke-width="2"/>\n</svg>')).toEqual([]);
  });

  test('nicht Erlaubtes und Unbekanntes', () => {
    expect(meldungen('<svg><script>alert(1)</script><rectt/><foreignObject/><use href="#a"/></svg>')).toEqual([
      'fehler: [script] <script> ist nicht erlaubt und fällt weg.',
      'fehler: [rectt] <rectt> gibt es in SVG nicht, es fällt weg.',
      'fehler: [foreignObject] <foreignObject> ist nicht erlaubt und fällt weg.',
    ]);
    expect(meldungen('<svg><use href="data:image/svg+xml;base64,PHN2Zy8+#a"/><image href="data:image/png;base64,iVBO"/></svg>')).toEqual([
      'fehler: [data:image/svg+xml;base64,PHN2Zy8+#a] Nur Verweise in die Grafik gehen, etwa href="#name".',
    ]);
    expect(meldungen('<svg><rect onclick="x()" strok="1"/></svg>')).toEqual([
      'fehler: [onclick="x()"] onclick ist nicht erlaubt, Skripte laufen hier nicht.',
      'hinweis: [strok] <rect> kennt strok nicht, es fällt weg.',
    ]);
    expect(meldungen('<svg><image href="https://x/y.png"/></svg>')).toEqual([
      'fehler: [https://x/y.png] Nur Verweise in die Grafik gehen, etwa href="#name".',
    ]);
  });

  test('Werte, die nicht passen', () => {
    expect(meldungen('<svg><rect stroke-linecap="rund" width="breit" opacity="2" fill="rott" points="1 2"/></svg>')).toEqual([
      'fehler: [rund] stroke-linecap kennt nur butt, round, square.',
      'fehler: [breit] width braucht eine Zahl, etwa 10 oder 50%.',
      'fehler: [2] opacity braucht eine Zahl von 0 bis 1, etwa 0.5.',
      'fehler: [rott] Das ist keine Farbe. Nimm etwa #3366cc, red oder currentColor.',
      'hinweis: [points] points wirkt an <rect> nicht.',
    ]);
    expect(svgPruefen('<svg><rect width="50%" x="1.5e2" fill="#abc" stroke="rgb(1, 2, 3)" opacity=".5" stroke-dasharray="4 2"/></svg>')).toEqual([]);
  });

  test('Schreibweise: offen, falsch geschlossen, ohne Anführungszeichen, ohne Wert', () => {
    expect(meldungen('<svg><g><circle r="5"></svg>')).toEqual([
      'fehler: [g] <g> ist nicht geschlossen. Schreib </g> dahinter oder /> ans Ende.',
      'fehler: [circle] <circle> ist nicht geschlossen. Schreib </circle> dahinter oder /> ans Ende.',
    ]);
    expect(meldungen('<svg><g></h></svg>')).toContain('fehler: [</h>] </h> passt nicht, offen ist <g>.');
    expect(meldungen('<svg><rect x=1/></svg>')[0]).toBe('fehler: [x=] Setz den Wert in Anführungszeichen, etwa x="10".');
    expect(meldungen('<svg><rect fill/></svg>')[0]).toBe('fehler: [fill] Hinter fill fehlt ="Wert".');
  });

  test('Verweise ins Leere, doppelte Kennungen, falscher Ort, kein svg außen', () => {
    expect(meldungen('<svg><rect id="a" fill="url(#fehlt)"/><circle id="a"/></svg>')).toEqual([
      'hinweis: [url(#fehlt)] Es gibt kein Element mit id="fehlt".',
      'hinweis: [a] id="a" gibt es schon.',
    ]);
    expect(meldungen('<svg><linearGradient><circle/></linearGradient></svg>')).toEqual(['hinweis: [circle] <circle> wirkt in <linearGradient> nicht.']);
    expect(meldungen('<rect/>')).toEqual(['fehler: [rect] Außen herum gehört ein <svg>.']);
  });
});

// ---------- Ordnen ----------

describe('SVG: Code ordnen', () => {
  const LANG =
    '<?xml version="1.0"?><!-- Logo --><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" width="200" height="100">' +
    '<defs><linearGradient id="v" x1="0" x2="1"><stop offset="0" stop-color="#f00"/><stop offset="1" stop-color="#00f"/></linearGradient></defs>' +
    '<g   fill="none"><rect x="1" y="1" width="10" height="10"/><text x="5" y="20">Hallo <tspan font-weight="bold">du</tspan>  !</text></g>' +
    '<style>\n.a { fill: red }\n</style><g>\n</g></svg>';

  test('eingerückt, lange Tags je Attribut eine Zeile', () => {
    expect(svgOrdnen(LANG)).toBe([
      '<?xml version="1.0"?>',
      '<!-- Logo -->',
      '<svg',
      '  xmlns="http://www.w3.org/2000/svg"',
      '  viewBox="0 0 200 100"',
      '  width="200"',
      '  height="100"',
      '>',
      '  <defs>',
      '    <linearGradient id="v" x1="0" x2="1">',
      '      <stop offset="0" stop-color="#f00"/>',
      '      <stop offset="1" stop-color="#00f"/>',
      '    </linearGradient>',
      '  </defs>',
      '  <g fill="none">',
      '    <rect x="1" y="1" width="10" height="10"/>',
      '    <text x="5" y="20">Hallo <tspan font-weight="bold">du</tspan>  !</text>',
      '  </g>',
      '  <style>',
      '.a { fill: red }',
      '</style>',
      '  <g></g>',
      '</svg>',
    ].join('\n'));
  });

  test('ändert die Grafik nicht und bleibt beim zweiten Mal gleich', () => {
    const geordnet = svgOrdnen(LANG)!;
    expect(struktur(geordnet)).toBe(struktur(LANG));
    expect(svgOrdnen(geordnet)).toBe(geordnet);
  });

  test('mit Fehlern ordnet es nicht', () => {
    expect(svgOrdnen('<svg><g></svg>')).toBeNull();
    expect(svgOrdnen('<svg><rect x=1/></svg>')).toBeNull();
    expect(svgOrdnen('')).toBeNull();
  });
});

// ---------- Im Block ----------

describe('SVG-Block: Rundlauf und Vorschau', () => {
  const UNORDENTLICH = '```svg w=200\n<svg viewBox="0 0 10 10"><rect   x="1" y="1" width="8" height="8" fill="red"/>   <circle cx="5" cy="5" r="2"/></svg>\n```';

  test('Öffnen und Fertig lässt den Block Zeichen für Zeichen, wie er war', () => {
    const { e, view, knopf } = offenerSvgBlock(UNORDENTLICH);
    expect(view.state.doc.toString()).toBe('<svg viewBox="0 0 10 10"><rect   x="1" y="1" width="8" height="8" fill="red"/>   <circle cx="5" cy="5" r="2"/></svg>');
    knopf('kt-code-fertig').click();
    expect(e.getMarkdown().trim()).toBe(UNORDENTLICH);
    e.destroy();
  });

  test('Ordnen und Rückgängig: wieder genau der alte Text', () => {
    const { e, view, knopf } = offenerSvgBlock(UNORDENTLICH);
    const vorher = view.state.doc.toString();
    vi.advanceTimersByTime(400);
    expect(knopf('kt-code-ordnen').disabled).toBe(false);
    expect(knopf('kt-code-zurueck').hidden).toBe(true);
    knopf('kt-code-ordnen').click();
    expect(view.state.doc.toString()).toBe(svgOrdnen(vorher));
    expect(knopf('kt-code-zurueck').hidden).toBe(false);
    knopf('kt-code-zurueck').click();
    expect(view.state.doc.toString()).toBe(vorher);
    expect(knopf('kt-code-zurueck').hidden).toBe(true);
    knopf('kt-code-fertig').click();
    expect(e.getMarkdown().trim()).toBe(UNORDENTLICH);
    e.destroy();
  });

  test('Geordnet und Fertig: der Block trägt den geordneten Code', () => {
    const { e, view, knopf } = offenerSvgBlock(UNORDENTLICH);
    vi.advanceTimersByTime(400);
    knopf('kt-code-ordnen').click();
    const geordnet = view.state.doc.toString();
    knopf('kt-code-fertig').click();
    expect(e.getMarkdown().trim()).toBe(`\`\`\`svg w=200\n${geordnet}\n\`\`\``);
    e.destroy();
  });

  test('Ordnen ist gesperrt, solange Fehler drin sind oder alles ordentlich ist', () => {
    const { e, view, knopf } = offenerSvgBlock('```svg\n<svg>\n  <rect/>\n</svg>\n```');
    vi.advanceTimersByTime(400);
    expect(knopf('kt-code-ordnen').disabled).toBe(true);
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: '<svg><g></svg>' } });
    vi.advanceTimersByTime(400);
    expect(knopf('kt-code-ordnen').disabled).toBe(true);
    e.destroy();
  });

  test('Befunde unter dem Editor, Antippen springt zur Stelle', () => {
    const { e, block, view } = offenerSvgBlock('```svg\n<svg viewBox="0 0 10 10">\n<rect fill="rott"/>\n</svg>\n```');
    vi.advanceTimersByTime(400);
    const eintraege = [...block.querySelectorAll<HTMLButtonElement>('.kt-code-befund')];
    expect(eintraege.map((b) => b.textContent)).toEqual(['Zeile 2Das ist keine Farbe. Nimm etwa #3366cc, red oder currentColor.']);
    eintraege[0].click();
    const { from, to } = view.state.selection.main;
    expect(view.state.sliceDoc(from, to)).toBe('rott');
    e.destroy();
  });

  test('nicht lesbarer Code: die letzte Grafik bleibt, darunter ein Hinweis', () => {
    const { e, block, view } = offenerSvgBlock('```svg\n<svg viewBox="0 0 10 10"><rect width="5" height="5"/></svg>\n```');
    expect(block.querySelector('.kt-svg-flaeche')).not.toBeNull();
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: 'kein svg' } });
    vi.advanceTimersByTime(400);
    expect(block.querySelector('.kt-svg-flaeche')).not.toBeNull();
    const stand = block.querySelector<HTMLElement>('.kt-quelltext-stand')!;
    expect(stand.hidden).toBe(false);
    expect(stand.textContent).toContain('letzten Stand');
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: '<svg viewBox="0 0 10 10"/>' } });
    vi.advanceTimersByTime(400);
    expect(stand.hidden).toBe(true);
    e.destroy();
  });
});
