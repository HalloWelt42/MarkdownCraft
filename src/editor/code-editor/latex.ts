/**
 * LaTeX im Formelfeld: Hervorhebung über den Mathemodus von stex, Vorschläge für gängige Befehle hinter
 * einem Backslash. Die Befehle kommen aus dem Katalog der Formel-Werkstatt (eine Quelle für Namen und LaTeX), dazu
 * wenige Schriftbefehle, die es dort nicht als Baustein gibt. Geprüft wird beim Setzen der Vorschau
 * (`integration/formel/pruefen.ts`), denn erst der Formelsatz kennt die Fehler mit Stelle.
 */
import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import { StreamLanguage, type StreamParser } from '@codemirror/language';
import { stexMath } from '@codemirror/legacy-modes/mode/stex';
import type { EditorView } from '@codemirror/view';
import { ALLE_BAUSTEINE } from '../../integration/formel/werkstatt/katalog';
import { bausteinAlsText } from '../../integration/formel/werkstatt/platzhalter';
import { LATEX_BEFEHL_TEXTE } from '../../texte/code-editor';
import { inReihenfolge, type CodeSprache } from './editor';

/**
 * Mathemodus von stex mit drei Anpassungen für Formeln: `\\`, `\{` und andere Befehle aus einem Zeichen sind Befehle,
 * eine Leerzeile verlässt den Mathemodus nicht, und was stex nicht kennt (Umlaute, Punkt), bleibt ungefärbt statt rot.
 * Fehler zeigt die Prüfung, nicht die Farbe.
 */
const formelParser: StreamParser<unknown> = {
  ...stexMath,
  name: 'latex',
  token(stream, zustand) {
    if (stream.match(/^\\[^a-zA-Z@]/)) return 'tag';
    const art = stexMath.token(stream, zustand);
    return art === 'error' ? null : art;
  },
  blankLine: undefined,
};

export const latexSprache = StreamLanguage.define(formelParser);

/** Befehl und Kurzform zur Anzeige: `\frac`, mit festem Wert in Klammern dahinter etwa `\mathbb{R}`. */
const BEFEHL_ANFANG = /^\\[A-Za-z]+(?:\{[A-Za-z0-9]+\})?/;

interface LatexBefehl {
  label: string;
  detail: string;
  /** LaTeX, das eingesetzt wird, und die Stelle der Schreibmarke darin (im ersten Platzhalter). */
  text: string;
  marke: number;
}

function einsetzen(befehl: LatexBefehl) {
  return (view: EditorView, _v: Completion, von: number, bis: number) => {
    view.dispatch({ changes: { from: von, to: bis, insert: befehl.text }, selection: { anchor: von + befehl.marke }, userEvent: 'input.complete' });
  };
}

/** Befehle ohne Baustein in der Werkstatt, mit Platzhaltern wie dort; die Namen stehen in den Texten. */
const WEITERE_BEFEHLE: Readonly<Record<keyof typeof LATEX_BEFEHL_TEXTE, string>> = {
  mathrm: '\\mathrm{#0}',
  mathbf: '\\mathbf{#0}',
  boldsymbol: '\\boldsymbol{#0}',
  mathcal: '\\mathcal{#0}',
  operatorname: '\\operatorname{#?}',
  qquad: '\\qquad',
  displaystyle: '\\displaystyle',
};

/** Bausteine, die mit einem Befehl anfangen, dann die weiteren Befehle; gleiches LaTeX nur einmal. */
function befehleSammeln(): LatexBefehl[] {
  const quellen = [
    ...ALLE_BAUSTEINE.map((b) => ({ latex: b.latex, name: b.name })),
    ...Object.entries(WEITERE_BEFEHLE).map(([id, latex]) => ({ latex, name: LATEX_BEFEHL_TEXTE[id as keyof typeof LATEX_BEFEHL_TEXTE] })),
  ];
  const gesehen = new Set<string>();
  const befehle: LatexBefehl[] = [];
  for (const { latex, name } of quellen) {
    const anfang = BEFEHL_ANFANG.exec(latex);
    if (!anfang) continue;
    const { text, marke } = bausteinAlsText(latex);
    if (gesehen.has(text)) continue;
    gesehen.add(text);
    befehle.push({ label: anfang[0], detail: name, text, marke });
  }
  return befehle;
}

let befehle: Completion[] | null = null;

/** Alle Vorschläge, einmal gebaut. */
export function latexBefehle(): readonly Completion[] {
  befehle ??= inReihenfolge(befehleSammeln().map((b) => ({ label: b.label, detail: b.detail, type: 'function', apply: einsetzen(b) })));
  return befehle;
}

/** Vorschläge hinter einem Backslash; `\\` ist ein Zeilenumbruch und bekommt keine. */
export function latexVorschlaege(kontext: CompletionContext): CompletionResult | null {
  const wort = kontext.matchBefore(/\\[A-Za-z]*/);
  if (!wort) return null;
  if (wort.from > 0 && kontext.state.sliceDoc(wort.from - 1, wort.from) === '\\') return null;
  return { from: wort.from, options: latexBefehle(), validFor: /^\\[A-Za-z]*$/ };
}

export const LATEX_SPRACHE: CodeSprache = {
  erweiterungen: [latexSprache, latexSprache.data.of({ autocomplete: latexVorschlaege })],
};
