/**
 * Übersetzen und Vorlesen der Markierung: die Knöpfe der Blase und die Karte am Text. Übersetzt wird nur,
 * was markiert ist; Code, Formeln, Seitenverweise und Adressen darin bleiben (src/sprache/zerlegung.ts). "Ersetzen"
 * und "Darunter einfügen" sind je ein Schritt im Verlauf.
 */
import { Extension, isTextSelection, type Editor, type Range } from '@tiptap/core';
import type { ComponentProps } from 'svelte';
import type { Node as PMKnoten } from '@tiptap/pm/model';
import { Slice } from '@tiptap/pm/model';
import { PluginKey, Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { EditorKontext } from '../vertrag';
import { auswahlKasten } from './lage';
import { Schwebend } from './schwebend';
import { editorSignal } from '../abbau';
import { imCodeblock } from './schema';
import UebersetzenKarte from './UebersetzenKarte.svelte';

/** Was die Karte zum Schreiben und Lesen von Markdown braucht (die Brücke des Editors). */
export interface SprachBruecke {
  frischSchreiben(doc: PMKnoten): string;
  /** Liest Markdown, ohne den Originaltext der Datei anzufassen. */
  lesen(text: string): PMKnoten;
}

export interface SprachSpeicher {
  kontext: EditorKontext | null;
  bruecke: SprachBruecke | null;
  /** Karte offen (die Blase bleibt dann verborgen). */
  karteOffen: boolean;
}

declare module '@tiptap/core' {
  interface Storage {
    ktSprache: SprachSpeicher;
  }
}

const MARKIERUNG = new PluginKey<DecorationSet>('ktSprachMarkierung');

function markieren(editor: Editor, bereich: Range | null): void {
  editor.view.dispatch(editor.state.tr.setMeta(MARKIERUNG, bereich).setMeta('addToHistory', false));
}

/** Eine Textauswahl mit Buchstaben, nicht in Code. */
export function textAuswahl(editor: Editor): Range | null {
  const { selection, doc } = editor.state;
  if (selection.empty || !isTextSelection(selection) || imCodeblock(editor.state)) return null;
  return /\p{L}/u.test(doc.textBetween(selection.from, selection.to, ' ')) ? { from: selection.from, to: selection.to } : null;
}

export function uebersetzenMoeglich(editor: Editor): boolean {
  const s = editor.storage.ktSprache;
  return !!s?.bruecke && !!s.kontext?.sprache?.uebersetzenMoeglich() && editor.isEditable && textAuswahl(editor) !== null;
}

export function vorlesenMoeglich(editor: Editor): boolean {
  return !!editor.storage.ktSprache?.kontext?.sprache?.vorlesenMoeglich() && textAuswahl(editor) !== null;
}

export function auswahlVorlesen(editor: Editor): void {
  const bereich = textAuswahl(editor);
  if (bereich) editor.storage.ktSprache.kontext?.sprache?.vorlesen(bereich.from, bereich.to);
}

/**
 * Was "Ab hier vorlesen" liest: vom Anfang des Absatzes an `pos` bis zum Ende der Seite; in Code nichts.
 */
export function abHierBereich(editor: Editor, pos: number): Range | null {
  const { doc } = editor.state;
  const $pos = doc.resolve(Math.max(0, Math.min(pos, doc.content.size)));
  if ($pos.parent.type.spec.code) return null;
  const von = $pos.parent.isTextblock ? $pos.start() : $pos.pos;
  return /\p{L}/u.test(doc.textBetween(von, doc.content.size, ' ')) ? { from: von, to: doc.content.size } : null;
}

/** Markdown eines Bereichs, so wie er in einer Datei stünde (Absätze mit Leerzeile dazwischen). */
export function bereichAlsMarkdown(editor: Editor, bereich: Range): string {
  const bruecke = editor.storage.ktSprache.bruecke!;
  const { doc, schema } = editor.state;
  const stueck = doc.slice(bereich.from, bereich.to);
  // Innerhalb eines Absatzes ist der Ausschnitt Text: in einen Absatz gefasst, damit die Brücke ihn schreiben kann.
  const inhalt = stueck.content.firstChild?.isInline ? schema.nodes.paragraph.create(null, stueck.content) : stueck.content;
  return bruecke.frischSchreiben(schema.topNodeType.create(null, inhalt)).replace(/\n+$/, '');
}

/** Setzt übersetztes Markdown für `bereich` ein oder unter seinen Block; ein Schritt im Verlauf. */
export function uebersetzungEinsetzen(editor: Editor, bereich: Range, markdown: string, wie: 'ersetzen' | 'darunter'): boolean {
  const bruecke = editor.storage.ktSprache.bruecke;
  if (!bruecke || editor.isDestroyed) return false;
  const neu = bruecke.lesen(markdown);
  const { state } = editor;
  const $von = state.doc.resolve(bereich.from);
  const $bis = state.doc.resolve(bereich.to);
  const einAbsatz = neu.childCount === 1 && neu.firstChild!.isTextblock;
  let tr = state.tr;
  if (wie === 'ersetzen') {
    // Innerhalb eines Textblocks nur den Inhalt einsetzen, sonst zerfiele der Absatz.
    if (einAbsatz && $von.sameParent($bis)) tr = tr.replaceWith(bereich.from, bereich.to, neu.firstChild!.content);
    else tr = tr.replaceRange(bereich.from, bereich.to, new Slice(neu.content, einAbsatz ? 1 : 0, einAbsatz ? 1 : 0));
  } else {
    const ende = $bis.depth >= 1 ? $bis.after(1) : state.doc.content.size;
    tr = tr.insert(ende, neu.content);
  }
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}

/** Öffnet die Karte am markierten Text. */
export function karteOeffnen(editor: Editor): void {
  const s = editor.storage.ktSprache;
  const sprache = s?.kontext?.sprache;
  const bereich = textAuswahl(editor);
  if (!sprache || !bereich || s.karteOffen || !s.bruecke) return;
  s.karteOffen = true;
  markieren(editor, bereich);
  let karte: Schwebend<ComponentProps<typeof UebersetzenKarte>> | null = null;
  const abbau = editorSignal(editor);
  const schliessen = () => karte?.schliessen();
  karte = new Schwebend(UebersetzenKarte, { editor, sprache, bereich, markdown: bereichAlsMarkdown(editor, bereich), schliessen }, {
    anker: () => (editor.isDestroyed ? null : auswahlKasten(editor.view, bereich.from, bereich.to)),
    abstand: 8,
    signal: abbau,
    beiSchliessen: () => {
      if (abbau.aborted || editor.isDestroyed) return;
      s.karteOffen = false;
      markieren(editor, null);
      editor.commands.focus();
    },
  });
}

export const SprachBedienung = Extension.create<{ kontext: EditorKontext | null }, SprachSpeicher>({
  name: 'ktSprache',

  addOptions() {
    return { kontext: null };
  },

  addStorage() {
    return { kontext: this.options.kontext, bruecke: null, karteOffen: false };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: MARKIERUNG,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, alt) {
            const meta = tr.getMeta(MARKIERUNG) as Range | null | undefined;
            if (meta === null) return DecorationSet.empty;
            if (meta) return DecorationSet.create(tr.doc, [Decoration.inline(meta.from, meta.to, { class: 'kt-link-markierung' })]);
            return alt.map(tr.mapping, tr.doc);
          },
        },
        props: { decorations: (state) => MARKIERUNG.getState(state) },
      }),
    ];
  },
});
