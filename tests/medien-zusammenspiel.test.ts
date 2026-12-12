/**
 * Zusammenspiel mit dem ganzen Editor (alle Pakete und Markdown-Brücke): Medienformen kommen unverändert
 * zurück und ändern unberührte Nachbarblöcke nicht.
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { erstelleEditor } from '../src/editor';
import type { MarkdownCraftEditor } from '../src/editor/vertrag';
import { kontextAttrappe } from './medien-hilfen';

// Die Menüs montieren Svelte-Komponenten, die unter Vitest nicht laufen; für das Format sind sie ohne Belang.
vi.mock('../src/editor/menues', () => ({ menuePaket: () => ({ erweiterungen: [], slash: [] }) }));

let editor: MarkdownCraftEditor | null = null;
afterEach(() => {
  editor?.zerstoeren();
  editor = null;
});

const DOKUMENT = [
  '# Titel',
  '![Alt](assets/bild.png "width=60; align=right; caption=Text")',
  'Text mit ![x](a.png) und <span class="kt-status kt-gruen">FERTIG</span> 🎉',
  '![Film](assets/film.mp4 "width=80")',
  '![Ton](assets/ton.mp3)',
  '![Plan](assets/plan.pdf "height=600")',
  '[bericht.zip](assets/bericht.zip "anhang")',
  '[Video](https://www.youtube.com/watch?v=dQw4w9WgXcQ "embed; height=450")',
  '![Skizze](assets/s.excalidraw.svg)',
  '<img src="assets/x.png" alt="X" width="300">',
  '<div class="kt-spalten" data-layout="links-schmal">\n<div class="kt-spalte">\n\nLinks\n\n</div>\n<div class="kt-spalte">\n\n![b](c.png)\n\n- a\n- b\n\n</div>\n</div>',
  'Ende',
].join('\n\n') + '\n';

describe('ganzer Editor', () => {
  test('Dokument mit allen Medienformen bleibt byte-genau', () => {
    editor = erstelleEditor(document.createElement('div'), DOKUMENT, kontextAttrappe());
    expect(editor.markdown()).toBe(DOKUMENT);
    expect(editor.geaendert()).toBe(false);
  });

  test('Knotenarten werden erkannt', () => {
    editor = erstelleEditor(document.createElement('div'), DOKUMENT, kontextAttrappe());
    const typen: string[] = [];
    editor.tiptap.state.doc.descendants((knoten) => {
      typen.push(knoten.type.name);
    });
    for (const typ of ['bild', 'bildImText', 'status', 'video', 'audio', 'pdf', 'anhang', 'einbettung', 'spalten', 'spalte']) expect(typen).toContain(typ);
  });

  test('Änderung an einem Medium schreibt nur diesen Block neu', () => {
    editor = erstelleEditor(document.createElement('div'), DOKUMENT, kontextAttrappe());
    const { tiptap } = editor;
    let pos = -1;
    tiptap.state.doc.descendants((knoten, stelle) => {
      if (pos < 0 && knoten.type.name === 'bild') pos = stelle;
    });
    tiptap.view.dispatch(tiptap.state.tr.setNodeAttribute(pos, 'ausrichtung', 'left'));
    expect(editor.markdown()).toBe(DOKUMENT.replace('align=right', 'align=left'));
  });
});
