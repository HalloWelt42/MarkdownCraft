/**
 * Code-Editor für Blöcke mit Vorschau (SVG, Diagramm aus Text), das Formelfeld und den Rohblock: CodeMirror mit
 * Einrückung, Klammern, weichem Umbruch langer Zeilen, Hervorhebung in den Farben der App, Vorschlägen und Markierung
 * der Befunde. Die Sprache bringt Hervorhebung und Vorschläge mit (`CodeSprache`); was geprüft wird, setzt der Block.
 * Als Block mit Zeilennummern und Platz für längeren Code, als Feld kompakt und so hoch wie der Text (`CodeForm`).
 */
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap, type Completion } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab, isolateHistory, undo } from '@codemirror/commands';
import { bracketMatching, indentOnInput, indentUnit } from '@codemirror/language';
import { lintGutter, setDiagnostics, type Diagnostic } from '@codemirror/lint';
import { EditorState, Prec, type Extension } from '@codemirror/state';
import {
  EditorView, drawSelection, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers, placeholder, repositionTooltips,
  tooltips, type KeyBinding,
} from '@codemirror/view';
import { plattform } from '../../kern/befehle';
import { tastaturAttribute } from '../../kern/tastaturart';
import { beiSichtbaremBereich, sichtbarerBereich } from '../menues/lage';
import type { Befund } from '../../integration/befund';
import { farbprobe, farbproben } from './farbproben';
import { codeThema } from './thema';

export interface CodeSprache {
  /** Hervorhebung, Vorschläge und was die Sprache sonst mitbringt. */
  erweiterungen: Extension;
  /** Prüfung beim Tippen ohne Zeichnen; fehlt sie, meldet der Block die Befunde selbst (etwa aus dem Zeichnen). */
  pruefen?: (text: string) => Befund[];
  /** Geordneter Code oder null, wenn er sich so nicht ordnen lässt. Fehlt es, gibt es kein Ordnen. */
  ordnen?: (text: string) => string | null;
}

/** Vorschlag mit Farbprobe (Farbwerte in SVG). */
export interface FarbVorschlag extends Completion {
  farbe?: string;
}

/** Ohne getippten Anfang zeigt die Liste die Reihenfolge der Daten (häufigste zuerst), nicht das Alphabet. */
export function inReihenfolge<V extends Completion>(vorschlaege: readonly V[]): V[] {
  return vorschlaege.map((v, i) => ({ ...v, boost: Math.max(-99, 50 - i) }));
}

/**
 * `block`: Zeilennummern und Platz für längeren Code neben einer Vorschau. `feld`: kompakt ohne Zeilennummern, so
 * hoch wie der Text (Formelfeld, Rohblock).
 */
export type CodeForm = 'block' | 'feld';

/** Womit der Editor beendet wurde: Escape oder Cmd/Strg+Enter. */
export type BeendenGrund = 'escape' | 'fertig';

/**
 * Cmd+Enter auf Mac, iPad und iPhone, sonst Strg+Enter, wie überall in der App (`kern/befehle`). "Mod" von
 * CodeMirror hieße auf dem iPhone Strg.
 */
const FERTIG_TASTE = `${plattform === 'mac' ? 'Meta' : 'Ctrl'}-Enter`;

export interface CodeEditorOptionen {
  eltern: HTMLElement;
  text: string;
  sprache: CodeSprache;
  beschriftung: string;
  /** Vorgabe `block`. */
  form?: CodeForm;
  /** Grauer Text, solange nichts dasteht. */
  platzhalter?: string;
  /** Tasten vor den üblichen, etwa Enter beendet im Formelfeld; offene Vorschläge nehmen Enter trotzdem zuerst. */
  tasten?: readonly KeyBinding[];
  /** Bei jeder Änderung am Text. */
  beiAenderung: (text: string) => void;
  /** Escape oder Cmd/Strg+Enter: fertig, zurück ins Dokument. */
  beiBeenden: (grund: BeendenGrund) => void;
}

/** Farbprobe vor Vorschlägen, die eine Farbe tragen. */
const farbprobeImVorschlag = {
  position: 20,
  render: (vorschlag: FarbVorschlag) => (vorschlag.farbe ? farbprobe(vorschlag.farbe) : null),
};

/**
 * Platz für Vorschläge und Hinweise: der sichtbare Bereich wie bei allen schwebenden Menüs (`menues/lage.ts`), auf
 * Telefon und Tablet also über der Bildschirmtastatur. CodeMirror nähme sonst das ganze Fenster samt Tastatur.
 */
export function platzFuerSchwebendes(): { left: number; top: number; right: number; bottom: number } {
  const b = sichtbarerBereich();
  const x = b.x ?? 0;
  const y = b.y ?? 0;
  return { left: x, top: y, right: x + b.breite, bottom: y + b.hoehe };
}

export class CodeEditor {
  readonly view: EditorView;
  private readonly bereichAbmelden: () => void;

  constructor(o: CodeEditorOptionen) {
    const beenden = (grund: BeendenGrund) => () => {
      o.beiBeenden(grund);
      return true;
    };
    const block = (o.form ?? 'block') === 'block';
    this.view = new EditorView({
      parent: o.eltern,
      state: EditorState.create({
        doc: o.text,
        extensions: [
          block ? [lineNumbers(), highlightActiveLineGutter(), lintGutter()] : EditorView.editorAttributes.of({ class: 'kt-code-feld' }),
          o.platzhalter ? placeholder(o.platzhalter) : [],
          highlightActiveLine(),
          history(),
          drawSelection(),
          indentOnInput(),
          indentUnit.of('  '),
          EditorState.tabSize.of(2),
          bracketMatching(),
          closeBrackets(),
          tooltips({ tooltipSpace: platzFuerSchwebendes }),
          autocompletion({
            icons: false,
            addToOptions: [farbprobeImVorschlag],
            maxRenderedOptions: 60,
            tooltipClass: () => 'kt-code-vorschlaege',
          }),
          farbproben,
          EditorView.lineWrapping,
          Prec.high(keymap.of([...(o.tasten ?? []), { key: 'Escape', run: beenden('escape') }, { key: FERTIG_TASTE, run: beenden('fertig') }])),
          keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, ...completionKeymap, indentWithTab]),
          EditorView.contentAttributes.of({ ...tastaturAttribute('kennung'), 'aria-label': o.beschriftung, 'aria-multiline': 'true' }),
          codeThema(),
          o.sprache.erweiterungen,
          EditorView.updateListener.of((u) => {
            if (u.docChanged) o.beiAenderung(u.state.doc.toString());
          }),
        ],
      }),
    });
    // Tastatur auf und zu, Zoomen: Vorschläge neu legen, damit sie im sichtbaren Bereich bleiben.
    this.bereichAbmelden = beiSichtbaremBereich(() => repositionTooltips(this.view));
  }

  text(): string {
    return this.view.state.doc.toString();
  }

  fokus(): void {
    this.view.focus();
  }

  /** Ersetzt den ganzen Text als eigener Schritt, den Rückgängig genau zurücknimmt. */
  ersetzen(text: string): void {
    const { doc } = this.view.state;
    this.view.dispatch({
      changes: { from: 0, to: doc.length, insert: text },
      annotations: isolateHistory.of('full'),
      selection: { anchor: Math.min(this.view.state.selection.main.head, text.length) },
      scrollIntoView: true,
    });
  }

  rueckgaengig(): boolean {
    return undo(this.view);
  }

  /** Markiert die Befunde, wenn der Text noch derselbe ist, für den sie gelten. */
  befundeSetzen(text: string, befunde: readonly Befund[]): boolean {
    if (text !== this.text()) return false;
    const laenge = this.view.state.doc.length;
    const diagnosen: Diagnostic[] = befunde.map((b) => ({
      from: Math.min(b.von, laenge),
      to: Math.min(Math.max(b.bis, b.von), laenge),
      severity: b.schwere === 'fehler' ? 'error' : 'warning',
      message: b.meldung,
    }));
    this.view.dispatch(setDiagnostics(this.view.state, diagnosen));
    return true;
  }

  /** Setzt die Schreibmarke an eine Stelle und zeigt sie. */
  springen(von: number, bis = von): void {
    const laenge = this.view.state.doc.length;
    this.view.dispatch({ selection: { anchor: Math.min(von, laenge), head: Math.min(bis, laenge) }, scrollIntoView: true });
    this.view.focus();
  }

  zeileVon(stelle: number): number {
    return this.view.state.doc.lineAt(Math.min(stelle, this.view.state.doc.length)).number;
  }

  zerstoeren(): void {
    this.bereichAbmelden();
    this.view.destroy();
  }
}
