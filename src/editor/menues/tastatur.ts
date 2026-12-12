/**
 * Tastenbelegung des Editors aus dem Befehlsregister: Befehle des Editors (`imEditor`, siehe befehle.ts)
 * mit ihrem gültigen Kürzel; die Wirkung kommt aus der Aktion zu ihrer Kennung und gilt diesem Editor. Läuft vor den
 * Belegungen der anderen Erweiterungen, damit MarkdownCraft-Kürzel gelten. Greift ein Kürzel hier nicht (Mod+K ohne
 * Auswahl), geht die Taste weiter an Hülle und Browser; freigegebene Standardkürzel gehen immer ungehindert weiter.
 */
import { Extension, type Editor } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { alleBefehle, gueltigesKuerzel, passt, type Befehl } from '../../kern/befehle';
import { editorAktion, tasteGreift } from './befehle';

/**
 * Belegungen der mitgelieferten Erweiterungen, die der Editor nicht annimmt. Sie gehen an Hülle und Browser weiter:
 * Ausrichtung (Mod+Shift+L/E/R/J), das alte Durchstreichen (Mod+Shift+S), hoch/tief (Mod+, und Mod+.).
 */
export const FREIGEGEBENE_KUERZEL: readonly string[] = [
  'Mod+Shift+L', 'Mod+Shift+E', 'Mod+Shift+R', 'Mod+Shift+J', 'Mod+Shift+S', 'Mod+,', 'Mod+.',
];

export function istFreigegeben(ereignis: KeyboardEvent): boolean {
  return FREIGEGEBENE_KUERZEL.some((k) => passt(ereignis, k));
}

/** Befehl des Editors im Register, dessen Kürzel zum Anschlag passt. */
export function editorBefehlZurTaste(ereignis: KeyboardEvent): Befehl | undefined {
  return alleBefehle().find((b) => {
    if (!b.imEditor) return false;
    const kuerzel = gueltigesKuerzel(b.kuerzel);
    return !!kuerzel && passt(ereignis, kuerzel);
  });
}

/** Führt das Kürzel in diesem Editor aus; false heißt: nicht zuständig, die Taste geht weiter. */
export function kuerzelAusfuehren(editor: Editor, ereignis: KeyboardEvent): boolean {
  const befehl = editorBefehlZurTaste(ereignis);
  const aktion = befehl ? editorAktion(editor, befehl.id) : undefined;
  if (!aktion || !tasteGreift(aktion, editor)) return false;
  aktion.ausfuehren(editor);
  return true;
}

export const Tastatur = Extension.create({
  name: 'ktTastatur',
  priority: 1000,

  addProseMirrorPlugins() {
    const editor = this.editor;
    return [
      new Plugin({
        key: new PluginKey('ktFreigegebeneKuerzel'),
        props: {
          handleDOMEvents: {
            // `true` überspringt die Belegungen der Erweiterungen, ohne das Ereignis zu verhindern.
            keydown: (_view, ereignis) => istFreigegeben(ereignis),
          },
        },
      }),
      new Plugin({
        key: new PluginKey('ktEditorKuerzel'),
        props: {
          handleKeyDown: (_view, ereignis) => kuerzelAusfuehren(editor, ereignis),
        },
      }),
    ];
  },
});
