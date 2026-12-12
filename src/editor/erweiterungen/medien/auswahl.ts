/**
 * Auswahl der Medien per Klick. ProseMirror zählt einen Klick binnen 500 ms und 10 Pixeln nach dem vorigen
 * als Doppelklick, auch wenn der vorige auf etwas anderem lag (etwa einem Bild, das an derselben Stelle stand, bevor die
 * Seite rollte). Für einen Doppelklick wählt ProseMirror nichts aus, der Browser markiert stattdessen ein Wort im
 * Hinweis "Datei nicht gefunden". Hier gilt: Trifft ein Doppelklick ein Medium, das noch nicht ausgewählt ist, wird es
 * ausgewählt wie beim einfachen Klick. Ist es schon ausgewählt, bleibt alles wie bisher (Vollbild, Editor öffnen).
 */
import { Extension } from '@tiptap/core';
import { NodeSelection, Plugin, PluginKey } from '@tiptap/pm/state';
import type { Node as PmNode } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';
import { KNOTEN } from './knoten/namen';

const MEDIEN: ReadonlySet<string> = new Set([KNOTEN.bild, KNOTEN.video, KNOTEN.audio, KNOTEN.pdf, KNOTEN.anhang, KNOTEN.einbettung]);

/** Wählt ein getroffenes Medium aus, das noch nicht ausgewählt ist; true, wenn es geschah. */
export function mediumBeiDoppelklickWaehlen(view: EditorView, knoten: PmNode, pos: number, direkt: boolean): boolean {
  if (!direkt || !view.editable || !MEDIEN.has(knoten.type.name)) return false;
  const { selection } = view.state;
  if (selection instanceof NodeSelection && selection.from === pos) return false;
  // Kein eigenes Fokussieren: Der erste Klick lag schon im Editor, und am Tablet soll keine Tastatur erscheinen.
  view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)));
  return true;
}

export const MedienAuswahl = Extension.create({
  name: 'medienAuswahl',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('medienAuswahl'),
        props: {
          handleDoubleClickOn: (view, _pos, knoten, knotenPos, _ereignis, direkt) => mediumBeiDoppelklickWaehlen(view, knoten, knotenPos, direkt),
        },
      }),
    ];
  },
});
