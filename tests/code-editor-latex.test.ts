/**
 * Formelfeld und Rohblock im Code-Editor. LaTeX in Farben (Mathemodus von stex), Vorschläge hinter einem
 * Backslash aus dem Katalog der Formel-Werkstatt, die sich alle setzen lassen, Fehler des Formelsatzes mit Stelle
 * und in Klartext; Enter schließt das Formelfeld, Umschalt+Enter beginnt nur in abgesetzten Formeln eine neue Zeile.
 * Der Rohblock färbt Markdown und HTML, ohne Vorschläge; Escape verwirft, Cmd/Strg+Enter übernimmt.
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import katex from 'katex';
import { CompletionContext, type Completion } from '@codemirror/autocomplete';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { highlightTree, tagHighlighter, tags as t } from '@lezer/highlight';
import { LATEX_SPRACHE, latexBefehle, latexVorschlaege } from '../src/editor/code-editor/latex';
import { ROH_SPRACHE } from '../src/editor/code-editor/roh';
import { befundAusFehler, fehlerBeschreiben, formelBefund } from '../src/integration/formel/pruefen';
import { TEXTE_LATEX_PRUEFUNG as P } from '../src/texte/code-editor';
import { TEXTE_BLOECKE } from '../src/texte/editor-bloecke';
import { erstelleEditor } from '../src/editor';
import type { MarkdownCraftEditor } from '../src/editor/vertrag';
import { editorMit, formelFeld, formelFeldSetzen, formelFeldTaste, kontext } from './bloecke-hilfe';
import { TIPP_PAUSE_MS } from '../src/editor/erweiterungen/bloecke/gemeinsam/quelltext-ansicht';

// jsdom kennt keine Rechtecke von Textbereichen; der Code-Editor misst damit, sobald er ein Bild lang offen ist.
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

/** Gefärbte Abschnitte als `Text=Art`, so wie das Thema sie färbt (auch HTML in Markdown). */
const ARTEN = tagHighlighter([
  { tag: t.tagName, class: 'tag' },
  { tag: t.attributeName, class: 'attribut' },
  { tag: t.number, class: 'zahl' },
  { tag: t.variableName, class: 'variable' },
  { tag: t.strong, class: 'fett' },
  { tag: t.labelName, class: 'marke' },
  { tag: t.invalid, class: 'fehler' },
]);

function faerbung(sprache: typeof LATEX_SPRACHE, doc: string): string[] {
  const state = EditorState.create({ doc, extensions: [sprache.erweiterungen] });
  const teile: string[] = [];
  highlightTree(ensureSyntaxTree(state, doc.length, 5000)!, ARTEN, (von, bis, art) => teile.push(`${doc.slice(von, bis)}=${art}`));
  return teile;
}

function vorschlag(mitMarke: string, explizit = false) {
  const pos = mitMarke.indexOf('|');
  const state = EditorState.create({ doc: mitMarke.replace('|', ''), extensions: [LATEX_SPRACHE.erweiterungen] });
  return latexVorschlaege(new CompletionContext(state, pos, explizit));
}

const offen: MarkdownCraftEditor[] = [];
afterEach(() => offen.splice(0).forEach((e) => e.zerstoeren()));

describe('LaTeX: Hervorhebung', () => {
  test('Befehle, Zahlen und Buchstaben bekommen Farben, Unbekanntes bleibt ohne Rot', () => {
    expect(faerbung(LATEX_SPRACHE, '\\frac{a}{2} \\\\ ä.')).toEqual(['\\frac=tag', 'a=variable', '2=zahl', '\\\\=tag']);
  });

  test('eine Leerzeile verlässt den Mathemodus nicht', () => {
    expect(faerbung(LATEX_SPRACHE, 'a\n\n\\alpha')).toEqual(['a=variable', '\\alpha=tag']);
  });
});

describe('LaTeX: Vorschläge', () => {
  test('hinter einem Backslash die Befehle, mit Namen aus der Formel-Werkstatt', () => {
    const ergebnis = vorschlag('x = \\fr|')!;
    expect(ergebnis.from).toBe(4);
    const bruch = ergebnis.options.find((o) => o.detail === 'Bruch')!;
    expect(bruch.label).toBe('\\frac');
    expect(ergebnis.options.map((o) => o.label)).toEqual(expect.arrayContaining(['\\alpha', '\\sqrt', '\\sum', '\\mathbb{R}', '\\mathrm', '\\begin{pmatrix}']));
    expect(vorschlag('\\|')!.options.length).toBe(latexBefehle().length);
  });

  test('kein Vorschlag ohne Backslash und nach \\\\ (Zeilenumbruch)', () => {
    expect(vorschlag('x^2|')).toBeNull();
    expect(vorschlag('a \\\\|')).toBeNull();
  });

  test('die Wahl setzt den Befehl ein, die Schreibmarke steht im ersten Platzhalter', () => {
    const view = new EditorView({ doc: 'x = \\fr', extensions: [LATEX_SPRACHE.erweiterungen] });
    const ergebnis = latexVorschlaege(new CompletionContext(view.state, 7, false))!;
    const bruch = ergebnis.options.find((o) => o.detail === 'Bruch')!;
    (bruch.apply as (v: EditorView, c: Completion, von: number, bis: number) => void)(view, bruch, ergebnis.from, 7);
    expect(view.state.doc.toString()).toBe('x = \\frac{}{}');
    expect(view.state.selection.main.head).toBe('x = \\frac{'.length);
    view.destroy();
  });

  test('jeder Vorschlag lässt sich setzen, einmal je LaTeX', () => {
    const texte = new Set<string>();
    for (const v of latexBefehle()) {
      const view = new EditorView({ doc: '', extensions: [LATEX_SPRACHE.erweiterungen] });
      (v.apply as (v: EditorView, c: Completion, von: number, bis: number) => void)(view, v, 0, 0);
      const text = view.state.doc.toString();
      view.destroy();
      expect(texte.has(text), text).toBe(false);
      texte.add(text);
      expect(() => katex.renderToString(text, { throwOnError: true, strict: false, displayMode: true }), `${v.label} ${text}`).not.toThrow();
    }
    expect(texte.size).toBeGreaterThan(100);
  });
});

describe('LaTeX: Prüfung mit Stelle', () => {
  test.each([
    ['\\fra{a}{b}', 0, 4, P.unbekannterBefehl('\\fra')],
    ['x}', 1, 2, P.klammerZuViel],
    ['\\frac{a}{b', 9, 10, P.fehltNoch],
    ['x^2^3', 3, 4, P.doppeltHoch],
    ['x_1_2', 3, 4, P.doppeltTief],
    ['\\left( x', 7, 8, P.ohneRight],
    ['x \\right)', 2, 8, P.ohneLeft],
    ['\\begin{pmatrix} a \\end{bmatrix}', 18, 22, P.endPasstNicht('pmatrix', 'bmatrix')],
    ['\\begin{foo} a \\end{foo}', 6, 11, P.unbekannteUmgebung('foo')],
    ['x^', 1, 2, P.argumentFehlt('^')],
    ['\\sqrt', 4, 5, P.argumentFehlt('\\sqrt')],
    ['a & b', 2, 3, P.spalteOhneMatrix],
    ['\\left x \\right)', 6, 7, P.keineKlammer('\\left')],
  ])('%s', async (latex, von, bis, meldung) => {
    expect(await formelBefund(latex, true)).toEqual({ von, bis, schwere: 'fehler', meldung });
  });

  test('richtige und leere Formeln haben keinen Befund', async () => {
    expect(await formelBefund('\\frac{a}{b} + \\sqrt{2}', false)).toBeNull();
    expect(await formelBefund('  ', false)).toBeNull();
  });

  test('ohne Stelle gilt die ganze Formel, Unbekanntes heißt allgemein', () => {
    expect(befundAusFehler('abc', { message: 'kaputt' })).toEqual({ von: 0, bis: 3, schwere: 'fehler', meldung: P.allgemein });
    expect(fehlerBeschreiben('KaTeX parse error: Undefined control sequence: \\foo at position 1: \\foo')).toBe(P.unbekannterBefehl('\\foo'));
  });
});

describe('Formelfeld', () => {
  /** Bis nach der Tipp-Pause, dann noch bis die Prüfung fertig ist. */
  async function warten(): Promise<void> {
    await new Promise((r) => setTimeout(r, TIPP_PAUSE_MS + 50));
    for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 0));
  }

  test('Code-Editor statt Textfeld, mit Hinweis je Art', () => {
    const e = editorMit('Text $x$ und\n\n$$\ny\n$$');
    e.view.dom.querySelector<HTMLElement>('.kt-formel-text')!.click();
    expect(formelFeld()!.state.doc.toString()).toBe('x');
    expect(document.querySelector('.kt-formel-feld textarea')).toBeNull();
    expect(document.querySelector('.kt-formel-feld .cm-lineNumbers')).toBeNull();
    expect(document.querySelector('.kt-formel-fuss')!.textContent).toContain(TEXTE_BLOECKE.formel.hinweis);
    formelFeldTaste('Enter');
    e.view.dom.querySelector<HTMLElement>('.kt-formel-block')!.click();
    expect(document.querySelector('.kt-formel-fuss')!.textContent).toContain(TEXTE_BLOECKE.formel.hinweisAbgesetzt);
    formelFeldTaste('Enter');
    e.destroy();
  });

  test('abgesetzt: Umschalt+Enter neue Zeile, Enter schließt', () => {
    const e = editorMit('$$\na\n$$');
    e.view.dom.querySelector<HTMLElement>('.kt-formel-block')!.click();
    formelFeldTaste('Enter', true);
    expect(formelFeld()!.state.doc.toString()).toBe('a\n');
    formelFeldSetzen('a\nb');
    formelFeldTaste('Enter');
    expect(document.querySelector('.kt-formel-feld')).toBeNull();
    expect(e.getMarkdown().trim()).toBe('$$\na\nb\n$$');
    e.destroy();
  });

  test('im Text: Umschalt+Enter schließt wie Enter, keine neue Zeile', () => {
    const e = editorMit('Text $x$ hier');
    e.view.dom.querySelector<HTMLElement>('.kt-formel-text')!.click();
    formelFeldSetzen('x+1');
    formelFeldTaste('Enter', true);
    expect(document.querySelector('.kt-formel-feld')).toBeNull();
    expect(e.getMarkdown()).toBe('Text $x+1$ hier');
    e.destroy();
  });

  test('ein Fehler ist unterstrichen und steht darunter in Klartext', async () => {
    const liste = () => document.querySelector<HTMLElement>('.kt-formel-feld .kt-code-befunde')!;
    const e = editorMit('Text $x$ hier');
    e.view.dom.querySelector<HTMLElement>('.kt-formel-text')!.click();
    formelFeldSetzen('\\fra{1}{2}');
    // Während des Tippens noch kein Hinweis: ein halb getippter Befehl ist kein Fehler.
    expect(liste().hidden).toBe(true);
    await warten();
    expect(liste().hidden).toBe(false);
    // Einzeilig ohne "Zeile 1".
    expect(liste().textContent).toBe(P.unbekannterBefehl('\\fra'));
    formelFeldSetzen('\\frac{1}{2}');
    await warten();
    expect(liste().hidden).toBe(true);
    formelFeldTaste('Enter');
    e.destroy();
  });

  // Gegenprüfung: Das Feld gibt seinen Text ohne Leerraum am Rand zurück; Öffnen und Schließen ändert die Datei nicht.
  for (const md of ['$$ x $$\n', '$$\n  x  \n$$\n', '$$\n\tx\t\n$$\n']) {
    for (const taste of ['Enter', 'Escape']) {
      test(`abgesetzt ${JSON.stringify(md)} bleibt mit ${taste} byte-gleich`, () => {
        const ziel = document.createElement('div');
        document.body.append(ziel);
        const e = erstelleEditor(ziel, md, kontext);
        offen.push(e);
        ziel.querySelector<HTMLElement>('.kt-formel-block')!.click();
        formelFeldTaste(taste);
        expect(document.querySelector('.kt-formel-feld')).toBeNull();
        expect(e.markdown()).toBe(md);
        expect(e.geaendert()).toBe(false);
      });
    }
  }
});

describe('Rohblock', () => {
  function rohblock(markdown: string) {
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const e = erstelleEditor(ziel, markdown, kontext);
    offen.push(e);
    const block = ziel.querySelector<HTMLElement>('.kt-rohblock')!;
    block.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
    const view = EditorView.findFromDOM(block.querySelector<HTMLElement>('.kt-rohblock-feld .cm-content')!)!;
    return { e, block, view };
  }

  test('färbt HTML und Markdown, ohne Vorschläge', () => {
    expect(faerbung(ROH_SPRACHE, '<div class="fremd">alt</div>')).toEqual(['div=tag', 'class=attribut', 'div=tag']);
    expect(faerbung(ROH_SPRACHE, '[^1]: Fußnote\n\n**x**')).toEqual(['[^1]=marke', '**x**=fett']);
    const { view } = rohblock('<div class="fremd">alt</div>\n');
    expect(view.state.languageDataAt('autocomplete', 3)).toEqual([]);
    expect(document.querySelector('.kt-rohblock-feld .cm-lineNumbers')).toBeNull();
    view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  });

  test('Escape verwirft, Cmd/Strg+Enter übernimmt', () => {
    const { e, block, view } = rohblock('[^1]: Fußnote\n');
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: '[^1]: Neu' } });
    view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(e.markdown()).toBe('[^1]: Fußnote\n');
    expect(block.querySelector('.kt-rohblock-feld')).toBeNull();
    block.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
    const zweiter = EditorView.findFromDOM(block.querySelector<HTMLElement>('.kt-rohblock-feld .cm-content')!)!;
    zweiter.dispatch({ changes: { from: 0, to: zweiter.state.doc.length, insert: '[^1]: Neu' } });
    // Mod ist hier Strg (jsdom meldet keinen Mac).
    zweiter.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));
    expect(e.markdown()).toBe('[^1]: Neu\n');
  });
});
