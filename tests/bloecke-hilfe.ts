/** Gemeinsame Hilfen der Tests der Baugruppe Blöcke. */
import { Editor, type AnyExtension, type JSONContent } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Markdown, MarkdownManager } from '@tiptap/markdown';
import { EditorView } from '@codemirror/view';
import { bloeckePaket } from '../src/editor/erweiterungen/bloecke';
import type { EditorKontext } from '../src/editor/vertrag';

/** Code-Editor im offenen Formelfeld, sonst null. */
export function formelFeld(): EditorView | null {
  const inhalt = document.querySelector<HTMLElement>('.kt-formel-feld .cm-content');
  return inhalt ? EditorView.findFromDOM(inhalt) : null;
}

/** Ersetzt den Text im offenen Formelfeld wie Tippen. */
export function formelFeldSetzen(text: string): void {
  const view = formelFeld()!;
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, selection: { anchor: text.length }, userEvent: 'input.type' });
}

/** Taste im offenen Formelfeld, etwa Enter oder Umschalt+Enter. */
export function formelFeldTaste(key: string, shiftKey = false): void {
  formelFeld()!.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }));
}

export const meldungen: { text: string; art?: string }[] = [];

export const kontext: EditorKontext = {
  seitenPfad: () => undefined,
  anhangSpeichern: async () => '',
  anhangSchreiben: async () => undefined,
  anhangLesen: async () => null,
  anzeigeUrl: async (v) => v,
  seitenSuchen: () => [],
  linkAufSeite: () => '',
  linkOeffnen: () => undefined,
  seiteAnlegen: async () => null,
  unterseiten: () => [],
  melden: (text, art) => void meldungen.push({ text, art }),
  dunkel: () => false,
  zeichnungQuelle: () => '',
};

export function erweiterungen(): AnyExtension[] {
  return [StarterKit.configure({ codeBlock: false }), Markdown, ...bloeckePaket(kontext).erweiterungen] as AnyExtension[];
}

let verwalter: MarkdownManager | null = null;

/** Markdown-Verwalter ohne Ansicht (keine NodeViews, keine schweren Module). */
export function md(): MarkdownManager {
  verwalter ??= new MarkdownManager({ extensions: erweiterungen() });
  return verwalter;
}

export function lesen(text: string): JSONContent {
  return md().parse(text);
}

export function schreiben(doc: JSONContent): string {
  return md().serialize(doc);
}

export function rundlauf(text: string): string {
  return schreiben(lesen(text));
}

export function editorMit(text: string): Editor {
  return new Editor({ element: document.createElement('div'), extensions: erweiterungen(), content: text, contentType: 'markdown' });
}

/** Setzt die Schreibmarke in die Zelle (zeile, spalte), gezählt nach Knoten der Zeile (ohne verbundene Spalten). */
export function zelleAnsteuern(e: Editor, zeile: number, spalte: number): void {
  let pos = -1;
  let gefunden = 0;
  e.state.doc.descendants((n, p) => {
    if (pos >= 0) return false;
    if (n.type.name === 'tableRow') {
      if (gefunden++ === zeile) {
        let s = 0;
        n.forEach((_z, offset) => {
          if (s++ === spalte) pos = p + 1 + offset + 2;
        });
      }
      return false;
    }
    return true;
  });
  e.commands.setTextSelection(pos);
}
