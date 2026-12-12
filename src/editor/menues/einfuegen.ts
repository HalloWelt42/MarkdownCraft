/**
 * Adresse in einen leeren Absatz einfügen: Sie wird ein Link (das übernimmt die Link-Erweiterung), und
 * wenn ein Paket Einbettungen für diese Adresse kennt, bietet eine kleine Leiste "Als Link" und
 * "Als Einbettung" an. Die Erkennung kommt über den Speicher des Editors (`ktEinbettung`), damit die Menüs
 * auch ohne das Medien-Paket laufen; fehlt sie, bleibt es beim Link.
 * Über markiertem Text macht das Einfügen einer Adresse einen Link (Link-Erweiterung, `linkOnPaste`).
 */
import { editorSignal } from '../abbau';
import { Extension, type Editor } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import type { ComponentProps } from 'svelte';
import { adresseAus } from './links';
import { Schwebend } from './schwebend';
import EinfuegenWahl from './EinfuegenWahl.svelte';

/** Was ein Einbettungs-Paket im Editor-Speicher unter `ktEinbettung` anbietet. */
export interface EinbettungsErkennung {
  erkennt(adresse: string): boolean;
  /** Ersetzt den Absatz an `pos`, wenn er noch genau die Adresse enthält, durch die Einbettung. */
  einbetten(pos: number, adresse: string): boolean;
}

function istErkennung(wert: unknown): wert is EinbettungsErkennung {
  const e = wert as Partial<EinbettungsErkennung> | null;
  return typeof e?.erkennt === 'function' && typeof e.einbetten === 'function';
}

export function einbettungsErkennung(editor: Editor): EinbettungsErkennung | null {
  const wert = (editor.storage as unknown as Record<string, unknown>).ktEinbettung;
  return istErkennung(wert) ? wert : null;
}

/** Steht die Schreibmarke in einem leeren Absatz? Liefert dessen Anfang. */
export function leererAbsatz(view: EditorView): number | null {
  const { selection } = view.state;
  if (!selection.empty) return null;
  const { $from } = selection;
  if ($from.parent.type.name !== 'paragraph' || $from.parent.content.size !== 0) return null;
  return $from.before();
}

/** Bietet das Einfügen die Wahl an? Nur eine einzelne, erkannte Adresse in einen leeren Absatz. */
export function wahlAnbieten(editor: Editor, view: EditorView, eingefuegt: string): { pos: number; adresse: string } | null {
  const erkennung = einbettungsErkennung(editor);
  const pos = leererAbsatz(view);
  const adresse = adresseAus(eingefuegt);
  if (!erkennung || pos === null || !adresse || !/^https?:\/\//i.test(adresse)) return null;
  return erkennung.erkennt(adresse) ? { pos, adresse } : null;
}

const SCHLUESSEL = new PluginKey('ktEinfuegenWahl');

export const EinfuegenWahlErweiterung = Extension.create({
  name: 'ktEinfuegenWahl',

  addProseMirrorPlugins() {
    const editor = this.editor;
    let ausstehend: { pos: number; adresse: string } | null = null;
    let fenster: Schwebend<ComponentProps<typeof EinfuegenWahl>> | null = null;
    const schliessen = () => fenster?.schliessen();

    const zeigen = (view: EditorView, pos: number, adresse: string) => {
      schliessen();
      const absatz = view.state.doc.nodeAt(pos);
      if (!absatz || absatz.textContent.trim() !== adresse) return;
      const ende = pos + absatz.nodeSize - 1;
      fenster = new Schwebend(EinfuegenWahl, {
        alsLink: schliessen,
        alsEinbettung: () => {
          schliessen();
          einbettungsErkennung(editor)?.einbetten(pos, adresse);
        },
      }, {
        anker: () => {
          if (editor.isDestroyed || ende > editor.state.doc.content.size) return null;
          const k = editor.view.coordsAtPos(ende);
          return { left: k.right, top: k.top, right: k.right + 1, bottom: k.bottom };
        },
        abstand: 4,
        signal: editorSignal(editor),
        beiSchliessen: () => {
          fenster = null;
        },
      });
    };

    return [
      new Plugin({
        key: SCHLUESSEL,
        props: {
          handlePaste: (view, ereignis) => {
            ausstehend = wahlAnbieten(editor, view, ereignis.clipboardData?.getData('text/plain').trim() ?? '');
            return false;
          },
        },
        view: () => ({
          update: (view, vorher) => {
            if (ausstehend && view.state.doc !== vorher.doc) {
              const { pos, adresse } = ausstehend;
              ausstehend = null;
              zeigen(view, pos, adresse);
              return;
            }
            // Weiterschreiben oder Wegklicken heißt: Link behalten.
            if (fenster && (view.state.doc !== vorher.doc || !view.state.selection.eq(vorher.selection))) schliessen();
          },
          destroy: schliessen,
        }),
      }),
    ];
  },
});
