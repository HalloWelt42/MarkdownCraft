/**
 * Dokumentmodell ohne Ansicht: liest Markdown mit demselben Schema und derselben Markdown-Brücke wie der
 * Editor, aber ohne Bearbeitungsansicht, ohne NodeViews und ohne Zeichnen. Grundlage des Druckdokuments; so gibt
 * es das Modell auch für Dateien, die nur im Quelltext offen sind.
 */
import { Editor, type JSONContent } from '@tiptap/core';
import { Markdown } from '@tiptap/markdown';
import type { marked } from 'marked';
import { erstelleMarkedKern } from '../markdown';
import { markdownBruecke } from './dateiform';
import { basisPaket } from './erweiterungen/basis';
import { bloeckePaket } from './erweiterungen/bloecke';
import { medienPaket } from './erweiterungen/medien';
import type { EditorKontext } from './vertrag';

export interface Dokumentmodell {
  /** Das Dokument als JSON des Schemas (Vorspann nur als Attribut des Dokuments). */
  doc: JSONContent;
  /** Liest ein Stück Markdown (etwa den Text einer Fußnote) und liefert den Inhalt seines ersten Absatzes. */
  inline(markdown: string): JSONContent[];
  /** Gibt das Modell frei; danach liefert `inline` nichts mehr. */
  freigeben(): void;
}

export function dokumentModell(markdown: string, kontext: EditorKontext): Dokumentmodell {
  const kern = erstelleMarkedKern();
  const pakete = [basisPaket(kontext), bloeckePaket(kontext), medienPaket(kontext)];
  const editor = new Editor({
    element: null,
    extensions: [
      ...pakete.flatMap((p) => p.erweiterungen),
      Markdown.configure({ marked: kern.instanz as unknown as typeof marked, indentation: { style: 'space', size: 2 } }),
    ],
  });
  const bruecke = markdownBruecke(editor, kern);
  const doc = bruecke.laden(markdown).toJSON() as JSONContent;
  let frei = false;
  return {
    doc,
    inline(stueck: string): JSONContent[] {
      if (frei) return [];
      const absatz = (editor.markdown!.parse(stueck).content ?? []).find((k) => k.type === 'paragraph');
      return absatz?.content ?? [];
    },
    freigeben(): void {
      frei = true;
      editor.destroy();
    },
  };
}
