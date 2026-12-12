/**
 * Wechsel zwischen Lesen und Bearbeiten für die Ansichten der Knoten. Der Wechsel kommt ohne Änderung am
 * Dokument (setEditable), die Ansichten erfahren davon sonst nichts. Wer etwas je Modus zeigt oder sperrt (die Typwahl
 * einer Hinweisbox, das Kästchen einer Aufgabe), meldet sich hier an. Die höhere Priorität stellt die Ansicht des
 * Plugins vor die von `TabHalt`, so sehen die Halte für Tab schon den neuen Stand.
 */
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

type Folger = (bearbeitbar: boolean) => void;

const folger = new WeakMap<EditorView, Set<Folger>>();

/** `f` erfährt jeden Wechsel des Modus von `view`; die Rückgabe meldet wieder ab. */
export function modusFolgen(view: EditorView, f: Folger): () => void {
  let liste = folger.get(view);
  if (!liste) folger.set(view, (liste = new Set()));
  liste.add(f);
  return () => liste.delete(f);
}

export const ModusFolgen = Extension.create({
  name: 'ktModusFolgen',
  priority: 200,

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('ktModusFolgen'),
        view(view) {
          let bearbeitbar = view.editable;
          return {
            update(v) {
              if (v.editable === bearbeitbar) return;
              bearbeitbar = v.editable;
              for (const f of folger.get(v) ?? []) f(bearbeitbar);
            },
          };
        },
      }),
    ];
  },
});
