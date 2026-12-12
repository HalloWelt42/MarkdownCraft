/**
 * Slash-Menü: "/" öffnet die Befehle der Erweiterungspakete, gruppiert und durchsuchbar.
 * Die Einträge stehen zusätzlich im Speicher `ktSlash` für das Einfügen-Menü der Werkzeugleiste.
 */
import { Extension, type Editor, type Range } from '@tiptap/core';
import { PluginKey, type EditorState } from '@tiptap/pm/state';
import Suggestion from '@tiptap/suggestion';
import type { EditorKontext, SlashEintrag, SlashOption } from '../vertrag';
import { T } from '../../texte/editor-menues';
import { inCode } from './schema';
import { nurTextAn } from '../textstelle';
import { slashFiltern, type SlashGruppeMitEintraegen } from './suche';
import { SlashListe } from './slash-liste.svelte';
import { vorschlagsDarstellung } from './vorschlag';
import SlashMenue from './SlashMenue.svelte';

export const SLASH_SCHLUESSEL = new PluginKey('ktSlash');

export interface SlashSpeicher {
  eintraege: SlashEintrag[];
  kontext: EditorKontext | null;
}

declare module '@tiptap/core' {
  interface Storage {
    ktSlash: SlashSpeicher;
  }
}

export interface SlashOptionen {
  eintraege: SlashEintrag[];
  kontext: EditorKontext | null;
}

/** Führt einen Eintrag an der Schreibmarke aus; Fehler werden als Meldung gezeigt, nie als Ausnahme. */
export function eintragAusfuehren(editor: Editor, eintrag: SlashEintrag, bereich: Range, kontext: EditorKontext | null): void {
  try {
    eintrag.ausfuehren(editor, bereich);
  } catch (fehler) {
    console.error(fehler);
    kontext?.melden(T.slash.fehler(eintrag.titel), 'fehler');
  }
}

/**
 * Führt einen Eintrag an der Schreibmarke aus, ohne vorher "/" zu tippen (Einfügen-Menü der Werkzeugleiste, Befehle
 * im Register): Die Einfügestelle ist das Ende der Auswahl.
 */
export function eintragAnSchreibmarke(editor: Editor, eintrag: SlashEintrag): void {
  const pos = editor.state.selection.to;
  editor.commands.focus(pos);
  eintragAusfuehren(editor, eintrag, { from: pos, to: pos }, editor.storage.ktSlash?.kontext ?? null);
}

/**
 * Einträge, die an der Schreibmarke gehen: nur die gerade verfügbaren, und wo nur ein Absatz stehen darf
 * (Tabellenzelle), nur die im Text.
 */
export function eintraegeAn(eintraege: SlashEintrag[], state: EditorState): SlashEintrag[] {
  const nurText = nurTextAn(state.selection.$from);
  return eintraege.filter((e) => (!nurText || e.imText) && (e.verfuegbar?.() ?? true));
}

/** Eintrag mit einer seiner Wahlen (SlashWahl): führt statt der Vorgabe die Wahl aus, sonst wie der Eintrag. */
export function mitWahl(eintrag: SlashEintrag, option: SlashOption): SlashEintrag {
  return { ...eintrag, ausfuehren: option.ausfuehren };
}

export const Slash = Extension.create<SlashOptionen, SlashSpeicher>({
  name: 'ktSlash',

  addOptions() {
    return { eintraege: [], kontext: null };
  },

  addStorage() {
    return { eintraege: this.options.eintraege, kontext: this.options.kontext };
  },

  addProseMirrorPlugins() {
    const kontext = this.options.kontext;
    const eintraege = this.options.eintraege;
    return [
      Suggestion<SlashGruppeMitEintraegen, SlashEintrag>({
        editor: this.editor,
        pluginKey: SLASH_SCHLUESSEL,
        char: '/',
        decorationClass: 'kt-vorschlag',
        allow: ({ editor, state }) => editor.isEditable && !inCode(state),
        items: ({ query, editor }) => slashFiltern(eintraegeAn(eintraege, editor.state), query),
        command: ({ editor, range, props: eintrag }) => {
          // "/anfrage" entfernen; der Eintrag erhält einen leeren Bereich an der Einfügestelle.
          editor.chain().focus().deleteRange(range).run();
          const pos = editor.state.selection.from;
          eintragAusfuehren(editor, eintrag, { from: pos, to: pos }, kontext);
        },
        render: vorschlagsDarstellung({
          schluessel: SLASH_SCHLUESSEL,
          neueListe: (waehlen) => new SlashListe(waehlen),
          befuellen: (liste, gruppen) => liste.setzeGruppen(gruppen),
          komponente: SlashMenue,
        }),
      }),
    ];
  },
});

/** Öffnet das Slash-Menü an der Schreibmarke (Plus am Griff). */
export function slashOeffnen(editor: Editor): void {
  editor.chain().focus().insertContent('/').run();
}
