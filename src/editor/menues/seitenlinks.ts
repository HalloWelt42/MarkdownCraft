/**
 * Seitenlinks beim Schreiben: "[[" und "@" öffnen die Seitensuche als Vorschlagsliste und setzen einen Wiki-Link.
 * "[[Seite#" zeigt die Abschnitte der Seite, "[[Seite|Text" setzt einen eigenen sichtbaren Text.
 * Wer `[[Ziel]]` oder `[[Ziel|Text]]` ganz ausschreibt, bekommt beim letzten "]" denselben Wiki-Link.
 */
import { Extension, InputRule } from '@tiptap/core';
import { PluginKey } from '@tiptap/pm/state';
import Suggestion from '@tiptap/suggestion';
import type { EditorKontext } from '../vertrag';
import { inCode } from './schema';
import { Listenwahl } from './listenwahl.svelte';
import { linkVorschlaege, vorschlagAnwenden, vorwahl, type LinkVorschlag } from './links';
import { vorschlagsDarstellung } from './vorschlag';
import SeitenVorschlaege from './SeitenVorschlaege.svelte';

export interface SeitenlinkOptionen {
  kontext: EditorKontext | null;
}

/** "[[Seite]]": schließende Klammern gehören nicht zur Anfrage. */
export function seitenAnfrage(rohe: string): string {
  return rohe.replace(/\]{1,2}$/, '').trim();
}

/** Ausgeschriebener Wiki-Link direkt vor der Schreibmarke: Ziel, optional eigener Text nach "|". */
export const WIKI_AUSGESCHRIEBEN = /\[\[([^[\]|\n]+)(?:\|([^[\]\n]+))?\]\]$/;

/**
 * Ist die Suche hinter "[[" schon abgeschlossen ("[[Plan]] weiter")? Dann gehört der Text danach nicht
 * mehr zur Anfrage; die Liste schließt, statt ihn mitzunehmen.
 */
export function abgeschlossen(text: string): boolean {
  return /\]\]./s.test(text);
}

/** Höchstzahl der Einträge in der Liste. */
const GRENZE = 8;

function seitenlinkPlugin(editor: import('@tiptap/core').Editor, kontext: EditorKontext, zeichen: '[[' | '@') {
  const schluessel = new PluginKey(zeichen === '@' ? 'ktSeitenlinkAt' : 'ktSeitenlinkKlammer');
  return Suggestion<LinkVorschlag, LinkVorschlag>({
    editor,
    pluginKey: schluessel,
    char: zeichen,
    decorationClass: 'kt-vorschlag',
    // Seitentitel enthalten Leerzeichen; bei "@" endet die Anfrage am Leerzeichen wie bei Erwähnungen üblich.
    allowSpaces: zeichen === '[[',
    allowedPrefixes: zeichen === '@' ? [' '] : null,
    allow: ({ editor: e, state, range }) =>
      e.isEditable && !inCode(state) && e.schema.marks.link !== undefined && !(zeichen === '[[' && abgeschlossen(state.doc.textBetween(range.from, range.to, '\n', '\ufffc'))),
    items: ({ query }) => linkVorschlaege(seitenAnfrage(query), kontext, GRENZE, false),
    command: ({ editor: e, range, props }) => {
      void vorschlagAnwenden(e, range, props, kontext, true);
    },
    render: vorschlagsDarstellung({
      schluessel,
      neueListe: (waehlen) => new Listenwahl<LinkVorschlag>(waehlen, vorwahl),
      befuellen: (liste, items) => liste.setzen(items),
      komponente: SeitenVorschlaege,
    }),
  });
}

export const Seitenlinks = Extension.create<SeitenlinkOptionen>({
  name: 'ktSeitenlinks',

  addOptions() {
    return { kontext: null };
  },

  addInputRules() {
    if (!this.options.kontext) return [];
    return [
      new InputRule({
        find: WIKI_AUSGESCHRIEBEN,
        handler: ({ state, range, match }) => {
          const typ = state.schema.marks.link;
          const ziel = match[1].trim();
          const text = match[2]?.trim() || ziel;
          if (!typ || !ziel || !this.editor.isEditable) return null;
          // Weiterschreiben danach ist wieder normaler Text.
          state.tr.replaceWith(range.from, range.to, state.schema.text(text, [typ.create({ href: ziel, schreibweise: 'wiki' })])).removeStoredMark(typ);
        },
      }),
    ];
  },

  addProseMirrorPlugins() {
    const kontext = this.options.kontext;
    if (!kontext) return [];
    return [seitenlinkPlugin(this.editor, kontext, '[['), seitenlinkPlugin(this.editor, kontext, '@')];
  },
});
