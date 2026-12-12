/**
 * Slash-Eintrag "Link": öffnet dasselbe Link-Fenster wie Mod+K. Ohne Auswahl ist die Stelle des "/" die
 * Einfügestelle, und der gewählte Vorschlag kommt dort als verlinkter Text hin; mit einem Link an der Schreibmarke
 * bearbeitet das Fenster diesen Link. Gegenprobe: Im Lesemodus und ohne Link-Marke öffnet nichts.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { flushSync } from 'svelte';
import { erstelleEditor } from '../src/editor';
import type { EditorKontext, MarkdownCraftEditor, SeitenTreffer } from '../src/editor/vertrag';
import { basisPaket } from '../src/editor/erweiterungen/basis';
import { eintragAusfuehren } from '../src/editor/menues/slash';
import { schwebendSchliessen } from '../src/editor/erweiterungen/bloecke/gemeinsam/schwebend';
import { T } from '../src/texte/editor-menues';

const SEITE: SeitenTreffer = { pfad: 'Reise.md', titel: 'Reise', ort: '' };

const kontext: EditorKontext = {
  seitenPfad: () => 'Seite.md',
  anhangSpeichern: async () => 'assets/datei',
  anhangSchreiben: async () => {},
  anhangLesen: async () => null,
  anzeigeUrl: async (v) => v,
  seitenSuchen: (anfrage) => (!anfrage || 'reise'.startsWith(anfrage.toLowerCase()) ? [SEITE] : []),
  linkAufSeite: (pfad) => pfad,
  linkOeffnen: vi.fn(),
  seiteAnlegen: async () => null,
  unterseiten: () => [],
  melden: vi.fn(),
  dunkel: () => false,
  zeichnungQuelle: () => '',
};

const offen: MarkdownCraftEditor[] = [];
afterEach(() => {
  schwebendSchliessen();
  offen.splice(0).forEach((e) => e.zerstoeren());
  document.body.replaceChildren();
});

function editor(markdown: string, modus: 'bearbeiten' | 'lesen' = 'bearbeiten'): MarkdownCraftEditor {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const e = erstelleEditor(ziel, markdown, kontext, { modus });
  offen.push(e);
  return e;
}

const linkEintrag = () => basisPaket(kontext).slash.find((e) => e.id === 'link')!;

function fenster(): HTMLElement | null {
  return document.querySelector(`[role="dialog"][aria-label="${T.link.fenster}"]`);
}

/** Tippt in das Feld des Link-Fensters und bestätigt mit Enter. */
function eingeben(text: string): void {
  const feld = fenster()!.querySelector('input')!;
  feld.value = text;
  feld.dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
  feld.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  flushSync();
}

/** Führt den Eintrag aus wie das Slash-Menü: "/anfrage" ist schon weg, der Bereich ist leer. */
function ausfuehren(e: MarkdownCraftEditor, pos: number): void {
  e.tiptap.commands.setTextSelection(pos);
  eintragAusfuehren(e.tiptap, linkEintrag(), { from: pos, to: pos }, kontext);
  flushSync();
}

describe('Slash-Eintrag Link', () => {
  it('steht unter Einfügen und geht auch in Tabellenzellen', () => {
    const eintrag = linkEintrag();
    expect(eintrag).toMatchObject({ gruppe: 'einfuegen', titel: 'Link', imText: true });
    expect(eintrag.suchwoerter).toEqual(expect.arrayContaining(['link', 'verweis', 'url']));
  });

  it('öffnet ohne Auswahl das Link-Fenster und setzt eine Adresse als Link an die Stelle', () => {
    const e = editor('Mehr steht hier: \n');
    const ende = e.tiptap.state.doc.content.size - 1;
    ausfuehren(e, ende);
    expect(fenster()).not.toBeNull();
    expect(e.tiptap.storage.ktLinks.fensterOffen).toBe(true);
    eingeben('https://example.com/handbuch');
    expect(e.markdown()).toBe('Mehr steht hier: [https://example.com/handbuch](https://example.com/handbuch) \n');
    let href = '';
    e.tiptap.state.doc.descendants((k) => {
      const marke = k.marks.find((m) => m.type.name === 'link');
      if (marke) href = marke.attrs.href as string;
    });
    expect(href).toBe('https://example.com/handbuch');
    expect(e.tiptap.state.doc.textContent).toContain('Mehr steht hier: https://example.com/handbuch');
  });

  it('setzt eine gewählte Seite mit ihrem Titel als Wiki-Link ein', () => {
    const e = editor('Siehe \n');
    ausfuehren(e, e.tiptap.state.doc.content.size - 1);
    eingeben('Rei');
    expect(e.markdown()).toBe('Siehe [[Reise]] \n');
  });

  it('bearbeitet den Link an der Schreibmarke statt einen neuen einzusetzen', () => {
    const e = editor('Zur [Seite](https://alt.example) gehen\n');
    let innen = -1;
    e.tiptap.state.doc.descendants((k, pos) => {
      if (innen < 0 && k.isText && k.marks.some((m) => m.type.name === 'link')) innen = pos + 2;
    });
    ausfuehren(e, innen);
    eingeben('https://neu.example');
    expect(e.markdown()).toBe('Zur [Seite](https://neu.example) gehen\n');
  });

  it('Gegenprobe: im Lesemodus öffnet kein Fenster', () => {
    const e = editor('Text\n', 'lesen');
    expect(e.tiptap.commands.linkFensterAnSchreibmarke()).toBe(false);
    flushSync();
    expect(fenster()).toBeNull();
  });
});
