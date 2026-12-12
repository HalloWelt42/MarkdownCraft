/**
 * Griff am Block mit dem Finger. Ohne Zeiger gibt es kein Überfahren, also stehen Plus und Griff
 * an dem Block, in dem die Schreibmarke steht: Nach jedem Tippen in den Text und jeder Bewegung der
 * Schreibmarke meldet das Plugin dem Griff die Stelle so, wie es ein Zeiger beim Überfahren täte (das
 * Griff-Paket hat dafür keinen eigenen Aufruf). Das Ziehen des Griffs übernimmt beim Finger das Gerät
 * nicht: Tippen und langes Drücken öffnen das Blockmenü (Nach oben, Nach unten), langes Drücken und weiterziehen
 * verschiebt den Block mit der Ablage des Editors (editor/ziehen).
 */
import { Plugin, PluginKey } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { beimAbbau } from '../abbau';

export const griffBeruehrungSchluessel = new PluginKey('ktGriffBeruehrung');

/** Punkt mitten in der Zeile der Schreibmarke (Fensterkoordinaten) oder null, wenn er nicht bestimmbar ist. */
export function schreibmarkenPunkt(view: Pick<EditorView, 'coordsAtPos' | 'state'>): { x: number; y: number } | null {
  try {
    const k = view.coordsAtPos(view.state.selection.from);
    return { x: k.left, y: (k.top + k.bottom) / 2 };
  } catch {
    return null;
  }
}

export function griffBeruehrung(griff: HTMLElement): Plugin {
  return new Plugin({
    key: griffBeruehrungSchluessel,
    view(view) {
      let finger = false;
      let rahmen = 0;

      const zeiger = (e: PointerEvent) => {
        finger = e.pointerType === 'touch';
      };
      const zeigen = () => {
        cancelAnimationFrame(rahmen);
        rahmen = requestAnimationFrame(() => {
          if (!finger || !view.editable || !view.hasFocus()) return;
          const punkt = schreibmarkenPunkt(view);
          if (!punkt) return;
          view.dom.dispatchEvent(new MouseEvent('mousemove', { clientX: punkt.x, clientY: punkt.y, bubbles: true }));
        });
      };
      // Natives Ziehen startet beim Finger nach langem Drücken; das gehört hier dem Blockmenü und dem Ziehen des Editors.
      const ziehenSperren = (e: DragEvent) => {
        if (!finger || !(e.target instanceof Node) || !griff.contains(e.target)) return;
        e.preventDefault();
        e.stopPropagation();
      };

      // Listener und geplantes Zeigen hängen hieran; destroy bricht nur ab.
      const abbau = new AbortController();
      const { signal } = abbau;
      view.dom.addEventListener('pointerdown', zeiger, { capture: true, signal });
      griff.addEventListener('pointerdown', zeiger, { capture: true, signal });
      view.dom.addEventListener('focus', zeigen, { signal });
      document.addEventListener('dragstart', ziehenSperren, { capture: true, signal });
      beimAbbau(signal, () => cancelAnimationFrame(rahmen));
      return {
        update(neu, alt) {
          if (!alt.selection.eq(neu.state.selection) || !alt.doc.eq(neu.state.doc)) zeigen();
        },
        destroy() {
          abbau.abort();
        },
      };
    },
  });
}
