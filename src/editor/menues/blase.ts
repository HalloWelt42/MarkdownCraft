/**
 * Blasenmenü bei echter Textauswahl. Nicht bei Knoten- oder Zellauswahl, nicht in Codeblöcken,
 * nicht während das Link-Fenster offen ist, nicht in der Leseansicht. Mit dem Finger steht es unter der
 * Auswahl, weil das Gerät über ihr sein eigenes Menü (Kopieren, Einsetzen) zeigt, und es folgt dem
 * sichtbaren Bereich, wenn die Bildschirmtastatur auf- oder zugeht. Griffe und Rand einer Tabelle weichen ihr.
 * Den Platz der Meldungen am unteren Rand lässt sie frei wie die übrigen Menüs.
 */
import { Extension, isTextSelection, type Editor } from '@tiptap/core';
import { BubbleMenuPlugin } from '@tiptap/extension-bubble-menu';
import type { EditorState } from '@tiptap/pm/state';
import { mount, unmount } from 'svelte';
import { ebeneOeffnen } from './ebene';
import { beiSichtbaremBereich, untenFreiLesen } from './lage';
import { blaseHatInhalt, blasenUmfang } from './blasenumfang';
import { imCodeblock } from './schema';
import Blasenmenue from './Blasenmenue.svelte';
import { beimAbbau, editorSignal } from '../abbau';

/** Soll das Blasenmenü für diesen Zustand erscheinen? (ohne Fokusfrage, die prüft der Aufrufer) */
export function blaseZeigen(editor: Editor, state: EditorState): boolean {
  const { selection, doc } = state;
  if (!editor.isEditable || selection.empty || !isTextSelection(selection)) return false;
  if (imCodeblock(state)) return false;
  if (editor.storage.ktLinks?.fensterOffen || editor.storage.ktSprache?.karteOffen) return false;
  if (!blaseHatInhalt(blasenUmfang(editor))) return false;
  // Nur Leerraum oder nur Knoten ohne Text (etwa Bilder) zählt nicht als Textauswahl.
  return doc.textBetween(selection.from, selection.to, ' ').trim().length > 0;
}

/** Abstand der Blase zu den Fensterrändern; unten bleibt der Platz der Meldungen frei. */
function randAbstand() {
  return { top: 8, right: 8, bottom: 8 + untenFreiLesen(), left: 8 };
}

export const Blase = Extension.create({
  name: 'ktBlase',

  addProseMirrorPlugins() {
    const editor = this.editor;
    const element = document.createElement('div');
    element.className = 'kt-blase-rahmen';
    // Vor dem ersten Zeigen schon schwebend und so breit wie der Inhalt, sonst misst die Lageberechnung
    // beim ersten Mal die volle Zeilenbreite und setzt die Leiste zu weit nach links.
    Object.assign(element.style, { position: 'absolute', width: 'max-content', visibility: 'hidden' });
    const instanz = mount(Blasenmenue, { target: element, props: { editor } });
    const finger = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches === true;
    let rahmen = 0;
    const abSicht = beiSichtbaremBereich(() => {
      cancelAnimationFrame(rahmen);
      rahmen = requestAnimationFrame(() => {
        if (editor.isDestroyed || element.style.visibility === 'hidden') return;
        editor.view.dispatch(editor.state.tr.setMeta('ktBlase', 'updatePosition'));
      });
    });
    // Solange die Blase steht, ist sie ein offenes Menü: Griffe und Rand einer Tabelle weichen ihr.
    let ebeneAb = () => {};
    beimAbbau(editorSignal(editor), () => {
      cancelAnimationFrame(rahmen);
      abSicht();
      ebeneAb();
      void unmount(instanz);
    });
    return [
      BubbleMenuPlugin({
        pluginKey: 'ktBlase',
        editor,
        element,
        updateDelay: 120,
        shouldShow: ({ view, state }) => {
          const fokus = view.hasFocus() || element.contains(document.activeElement);
          return fokus && blaseZeigen(editor, state);
        },
        options: {
          placement: finger ? 'bottom' : 'top',
          offset: 8,
          // Abstand zu den Fensterrändern, unten zusätzlich der Platz der Meldungen (bei jeder Lageberechnung neu). Liegt
          // die Auswahl selbst darin, rückt die Blase auch senkrecht über die Meldungen.
          flip: () => ({ padding: randAbstand() }),
          shift: () => ({ padding: randAbstand(), crossAxis: true }),
          onShow: () => {
            ebeneAb();
            ebeneAb = ebeneOeffnen(element);
          },
          onHide: () => ebeneAb(),
        },
      }),
    ];
  },
});
