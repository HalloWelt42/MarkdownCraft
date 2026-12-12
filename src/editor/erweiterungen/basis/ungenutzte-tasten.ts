/**
 * Ungenutzte Tasten: ProseMirror hält Enter und Escape immer vom Browser fern, auch wenn im Text niemand sie
 * braucht. Diese Erweiterung kommt als letzte an die Reihe; was bei ihr ankommt, hat keine andere genutzt. Sie meldet
 * den Anschlag als ungenutzt (`kern/befehle.ts`), damit Kürzel der Hülle wie Mod+Alt+Enter und Esc (Fokus verlassen)
 * auch beim Schreiben wirken. Die Vorgabe des Browsers bleibt verhindert, ins Dokument schreibt er nichts.
 */
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { imeTaste, tasteUngenutzt } from '../../../kern/befehle';

/** Tasten, die ProseMirror immer abfängt. */
const ABGEFANGEN = new Set(['Enter', 'Escape']);

export const UngenutzteTasten = Extension.create({
  name: 'ktUngenutzteTasten',
  // Nach allen anderen Erweiterungen (Tiptap liest 0 als Vorgabe 100, deshalb darunter).
  priority: -1000,

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('ktUngenutzteTasten'),
        props: {
          handleKeyDown: (_view, e) => {
            // Schon verhindert heißt: Ein Menü oder Fenster davor hat die Taste genutzt; beim Umwandeln gehört sie der IME.
            if (ABGEFANGEN.has(e.key) && !e.defaultPrevented && !imeTaste(e)) tasteUngenutzt(e);
            return false;
          },
        },
      }),
    ];
  },
});
