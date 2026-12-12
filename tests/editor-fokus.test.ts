/**
 * Fokus am iPad und iPhone: Tiptap setzt dort den Fokus mitten in `focus()`, also während der Befehl seine
 * Transaktion noch hält. Der Fokus schickt eine eigene Transaktion; änderte die das Dokument, passte die des Befehls
 * nicht mehr ("Applying a mismatched transaction") und ginge samt allem, was die Kette einfügt, verloren.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { undoDepth } from '@tiptap/pm/history';
import { erstelleEditor } from '../src/editor';
import type { EditorKontext, MarkdownCraftEditor } from '../src/editor/vertrag';

function testKontext(): EditorKontext {
  return {
    seitenPfad: () => 'Seite.md',
    anhangSpeichern: async () => 'assets/datei',
    anhangSchreiben: async () => {},
    anhangLesen: async () => null,
    anzeigeUrl: async (v) => v,
    seitenSuchen: () => [],
    linkAufSeite: (pfad, anker) => (anker ? `${pfad}#${anker}` : pfad),
    linkOeffnen: vi.fn(),
    seiteAnlegen: async () => null,
    unterseiten: () => [],
    melden: vi.fn(),
    dunkel: () => false,
    zeichnungQuelle: () => '',
  };
}

const offen: MarkdownCraftEditor[] = [];
afterEach(() => offen.splice(0).forEach((e) => e.zerstoeren()));

function editor(markdown: string): MarkdownCraftEditor {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const e = erstelleEditor(ziel, markdown, testKontext());
  offen.push(e);
  return e;
}

/** Seiten, deren letzter Block kein Absatz ist: Dahinter gehört ein leerer Absatz, damit man weiterschreiben kann. */
const OHNE_ABSATZ_AM_ENDE = {
  Überschrift: '# Titel\n\nText.\n\n## Ende\n',
  Liste: 'Text.\n\n- eins\n- zwei\n',
  Tabelle: '| A | B |\n| --- | --- |\n| 1 | 2 |\n',
  Codeblock: 'Text.\n\n```js\nlet a = 1;\n```\n',
  Zitat: '> Zitat\n',
};

describe('Geladene Seite ist schon in ihrer Endform', () => {
  for (const [art, md] of Object.entries(OHNE_ABSATZ_AM_ENDE)) {
    it(`${art} am Ende: Eine Transaktion ohne Inhalt (wie der Fokus) ändert das Dokument nicht`, () => {
      const e = editor(md);
      const view = e.tiptap.view;
      const vorher = view.state.doc;
      expect(vorher.lastChild?.type.name).toBe('paragraph');
      view.dispatch(view.state.tr.setMeta('focus', { event: new Event('focus') }).setMeta('addToHistory', false));
      expect(view.state.doc).toBe(vorher);
    });

    it(`${art} am Ende: Fokus mitten in einem Befehl verliert nichts`, () => {
      const e = editor(md);
      const view = e.tiptap.view;
      // Nachbildung von Tiptaps focus() auf iOS: Transaktion des Befehls, dann sofort die des Fokus, dann absenden.
      const tr = view.state.tr.insertText('X', 1);
      view.dispatch(view.state.tr.setMeta('focus', { event: new Event('focus') }).setMeta('addToHistory', false));
      expect(() => view.dispatch(tr)).not.toThrow();
      expect(view.state.doc.textContent.startsWith('X')).toBe(true);
    });

    it(`${art} am Ende: Laden bleibt ungeändert, ohne Rückgängig, Markdown wie in der Datei`, () => {
      const e = editor(md);
      expect(e.geaendert()).toBe(false);
      expect(undoDepth(e.tiptap.state)).toBe(0);
      expect(e.markdown()).toBe(md);
      e.setzeMarkdown(md);
      expect(e.tiptap.state.doc.lastChild?.type.name).toBe('paragraph');
      expect(e.geaendert()).toBe(false);
    });
  }

  it('Endet die Seite mit einem Absatz, kommt keiner dazu', () => {
    const e = editor('Eins.\n\nZwei.\n');
    expect(e.tiptap.state.doc.childCount).toBe(2);
    expect(e.markdown()).toBe('Eins.\n\nZwei.\n');
  });
});
