import { afterEach, describe, expect, it, vi } from 'vitest';

// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf (Server-Fassung ohne mount); hier die Browser-Fassung nehmen.
// @ts-expect-error -- die Datei der Browser-Fassung hat keine eigenen Typen
vi.mock('svelte', async () => await import('../node_modules/svelte/src/index-client.js'));
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { menuePaket } from '../src/editor/menues';
import { blaseZeigen } from '../src/editor/menues/blase';
import { duplizieren, loeschen, verschieben, blockAn } from '../src/editor/menues/blockoperationen';
import type { EditorKontext, SlashEintrag } from '../src/editor/vertrag';

const kontext: EditorKontext = {
  seitenPfad: () => 'Start.md',
  anhangSpeichern: async () => '',
  anhangSchreiben: async () => {},
  anhangLesen: async () => null,
  anzeigeUrl: async () => null,
  seitenSuchen: (a) => (a ? [{ titel: 'Plan', pfad: 'Projekte/Plan.md', ort: 'Projekte' }] : []),
  linkAufSeite: (pfad) => pfad,
  linkOeffnen: () => {},
  seiteAnlegen: async (titel) => `${titel}.md`,
  unterseiten: () => [],
  melden: vi.fn(),
  dunkel: () => false,
  zeichnungQuelle: () => '',
};

const trennlinie = vi.fn((editor: Editor) => editor.chain().setHorizontalRule().run());
const EINTRAEGE: SlashEintrag[] = [
  { id: 'trenner', gruppe: 'bloecke', titel: 'Trennlinie', beschreibung: 'Linie', symbol: 'fa-solid fa-minus', suchwoerter: ['linie'], kuerzel: '---', ausfuehren: trennlinie },
  { id: 'fehler', gruppe: 'einfuegen', titel: 'Kaputt', beschreibung: 'wirft', symbol: 'fa-solid fa-bug', suchwoerter: [], ausfuehren: () => { throw new Error('roh'); } },
];

// jsdom misst keine Layouts; ProseMirror braucht die Rechtecke nur zum Rollen.
const LEER = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) } as DOMRect;
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => LEER;
document.elementFromPoint ??= () => null;

let editor: Editor | null = null;

function neuerEditor(html: string): Editor {
  const ziel = document.createElement('div');
  document.body.appendChild(ziel);
  editor = new Editor({ element: ziel, extensions: [StarterKit, ...menuePaket(kontext, EINTRAEGE).erweiterungen], content: html });
  return editor;
}

const warten = () => new Promise((r) => setTimeout(r, 10));
const taste = (key: string) => new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });

afterEach(() => {
  editor?.destroy();
  editor = null;
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

describe('Slash-Menü im Editor', () => {
  it('öffnet bei "/", filtert und führt den Eintrag aus', async () => {
    const e = neuerEditor('<p></p>');
    e.commands.focus();
    e.commands.insertContent('/lin');
    await warten();
    const liste = document.querySelector('[role="listbox"]');
    expect(liste?.textContent).toContain('Trennlinie');
    expect(liste?.textContent).not.toContain('Kaputt');
    e.view.dom.dispatchEvent(taste('Enter'));
    await warten();
    expect(trennlinie).toHaveBeenCalledTimes(1);
    expect(e.state.doc.textContent).not.toContain('/lin');
    expect(document.querySelector('[role="listbox"]')).toBeNull();
  });

  it('zeigt "Nichts gefunden" und schließt mit Esc', async () => {
    const e = neuerEditor('<p></p>');
    e.commands.focus();
    e.commands.insertContent('/zzzz');
    await warten();
    expect(document.querySelector('[role="listbox"]')?.textContent).toContain('Nichts gefunden');
    e.view.dom.dispatchEvent(taste('Escape'));
    await warten();
    expect(document.querySelector('[role="listbox"]')).toBeNull();
  });

  it('Fehler eines Eintrags wird zur Meldung, nicht zur Ausnahme', async () => {
    const e = neuerEditor('<p></p>');
    e.commands.focus();
    e.commands.insertContent('/kaputt');
    await warten();
    const fehler = vi.spyOn(console, 'error').mockImplementation(() => {});
    e.view.dom.dispatchEvent(taste('Enter'));
    expect(kontext.melden).toHaveBeenCalledWith(expect.stringContaining('Kaputt'), 'fehler');
    expect(vi.mocked(kontext.melden).mock.calls[0][0]).not.toContain('roh');
    fehler.mockRestore();
  });

  it('nicht im Codeblock', async () => {
    const e = neuerEditor('<pre><code>x</code></pre>');
    e.commands.focus('end');
    e.commands.insertContent('/');
    await warten();
    expect(document.querySelector('[role="listbox"]')).toBeNull();
  });

  it('Einträge stehen im Speicher für das Einfügen-Menü', () => {
    const e = neuerEditor('<p></p>');
    expect(e.storage.ktSlash.eintraege.map((x) => x.id)).toEqual(['trenner', 'fehler']);
  });
});

describe('Seitenlinks', () => {
  it('"[[" setzt einen Link auf die gewählte Seite', async () => {
    const e = neuerEditor('<p></p>');
    e.commands.focus();
    e.commands.insertContent('[[pla');
    await warten();
    expect(document.querySelector('[role="listbox"]')?.textContent).toContain('Plan');
    e.view.dom.dispatchEvent(taste('Enter'));
    await warten();
    expect(e.getHTML()).toContain('href="Plan"'); // Wiki-Link
    expect(e.state.doc.textContent).toBe('Plan ');
  });
});

describe('Blasenmenü', () => {
  it('nur bei Textauswahl außerhalb von Code', () => {
    const e = neuerEditor('<p>Text</p><pre><code>code</code></pre>');
    e.commands.setTextSelection({ from: 1, to: 5 });
    expect(blaseZeigen(e, e.state)).toBe(true);
    e.commands.setTextSelection(2);
    expect(blaseZeigen(e, e.state)).toBe(false);
    e.commands.setTextSelection({ from: 8, to: 11 });
    expect(blaseZeigen(e, e.state)).toBe(false);
  });
});

describe('Blockoperationen', () => {
  it('verschieben, duplizieren, löschen', () => {
    const e = neuerEditor('<p>A</p><p>B</p>');
    const b = blockAn(e, 3)!;
    expect(b.node.textContent).toBe('B');
    verschieben(e, b, -1);
    expect(e.state.doc.textBetween(0, e.state.doc.content.size, '|')).toBe('B|A');
    duplizieren(e, blockAn(e, 0)!);
    expect(e.state.doc.textBetween(0, e.state.doc.content.size, '|')).toBe('B|B|A');
    loeschen(e, blockAn(e, 0)!);
    expect(e.state.doc.textBetween(0, e.state.doc.content.size, '|')).toBe('B|A');
  });
  it('letzter Block wird zum leeren Absatz', () => {
    const e = neuerEditor('<h2>Nur</h2>');
    loeschen(e, blockAn(e, 0)!);
    expect(e.state.doc.childCount).toBe(1);
    expect(e.state.doc.firstChild?.type.name).toBe('paragraph');
  });
});
