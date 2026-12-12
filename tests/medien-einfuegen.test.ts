/**
 * Einfügen: Dateien ablegen, Emoji, Datum, Spalten und Status über Slash-Einträge, Angebot "Einbetten".
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Editor } from '@tiptap/core';
import { editorBauen, kontextAttrappe, warten } from './medien-hilfen';
import { medienPaket } from '../src/editor/erweiterungen/medien';
import { MedienDienst } from '../src/editor/erweiterungen/medien/dienst';
import { dateienEinfuegen, istTextMitBild, knotenFuerDatei } from '../src/editor/erweiterungen/medien/ablegen';
import { emojiSuchen } from '../src/editor/erweiterungen/medien/emoji';
import { absatzEinbetten } from '../src/editor/erweiterungen/medien/einbettung-angebot';

let editor: Editor | null = null;

afterEach(() => {
  editor?.destroy();
  editor = null;
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

function bauen(kontext = kontextAttrappe()): Editor {
  editor = editorBauen(kontext);
  document.body.append(editor.view.dom);
  return editor;
}

function datei(name: string, typ: string, inhalt = 'x'): File {
  return new File([inhalt], name, { type: typ });
}

describe('Dateien ablegen', () => {
  test('Art der Datei bestimmt den Knoten', () => {
    expect(knotenFuerDatei(datei('Foto.png', 'image/png'), 'assets/Foto.png')).toEqual({ type: 'bild', attrs: { src: 'assets/Foto.png', alt: 'Foto' } });
    expect(knotenFuerDatei(datei('a.mp4', 'video/mp4'), 'v').type).toBe('video');
    expect(knotenFuerDatei(datei('a.mp3', 'audio/mpeg'), 'v').type).toBe('audio');
    expect(knotenFuerDatei(datei('a.pdf', 'application/pdf'), 'v').type).toBe('pdf');
    expect(knotenFuerDatei(datei('a.zip', 'application/zip', 'abc'), 'v')).toEqual({ type: 'anhang', attrs: { href: 'v', name: 'a.zip', groesse: 3 } });
    expect(knotenFuerDatei(datei('a.png', 'image/png'), 'v', 'datei').type).toBe('anhang');
  });

  test('legt ab und fügt ein, Fehler werden gemeldet und übersprungen', async () => {
    const kontext = kontextAttrappe();
    const ed = bauen(kontext);
    ed.commands.setContent('Text', { contentType: 'markdown' });
    const ablegen = kontext.anhangSpeichern;
    kontext.anhangSpeichern = async (d) => {
      if (d.name === 'kaputt.png') throw new Error('voll');
      return ablegen(d);
    };
    await dateienEinfuegen(ed, new MedienDienst(kontext), [datei('a.png', 'image/png'), datei('kaputt.png', 'image/png'), datei('b.zip', 'application/zip')], ed.state.doc.content.size);
    expect(kontext.abgelegt.map((d) => d.name)).toEqual(['a.png', 'b.zip']);
    expect(kontext.meldungen).toEqual([{ text: 'MarkdownCraft konnte die Datei nicht speichern, deshalb ist sie nicht eingefügt.', art: 'fehler' }]);
    expect(ed.getMarkdown()).toContain('![a](assets/a.png)');
    expect(ed.getMarkdown()).toContain('[b.zip](assets/b.zip "anhang")');
  });

  test('Text aus Büroprogrammen geht vor seinem Bild', () => {
    expect(istTextMitBild('<p>Hallo</p>')).toBe(true);
    expect(istTextMitBild('<img src="x.png">')).toBe(false);
    expect(istTextMitBild('')).toBe(false);
    expect(istTextMitBild(undefined)).toBe(false);
  });
});

describe('Emoji', () => {
  test('Suche nach Kurzname und Schlagwort', () => {
    expect(emojiSuchen('tada')[0].emoji).toBe('🎉');
    expect(emojiSuchen('thumbsup')[0].emoji).toBe('👍');
    expect(emojiSuchen('')[0].name).toBe('grinning');
    expect(emojiSuchen('gibtesnichtxyz')).toEqual([]);
    expect(emojiSuchen('').every((eintrag) => !('fallbackImage' in eintrag))).toBe(true);
  });

  test(':name: beim Tippen wird zum Zeichen im Markdown', () => {
    const ed = bauen();
    ed.commands.setContent('', { contentType: 'markdown' });
    ed.commands.insertContent('Gut :tada');
    const { from } = ed.state.selection;
    const behandelt = ed.view.someProp('handleTextInput', (f) => f(ed.view, from, from, ':', () => ed.state.tr.insertText(':', from, from)));
    expect(behandelt).toBe(true);
    expect(ed.getMarkdown().trim()).toBe('Gut 🎉');
  });
});

describe('Slash-Einträge', () => {
  const paket = medienPaket(kontextAttrappe());

  test('deutsche Titel in den vorgesehenen Gruppen, eindeutige Kennungen', () => {
    const gruppen = new Set(paket.slash.map((e) => e.gruppe));
    expect([...gruppen].sort()).toEqual(['diagramme', 'einbetten', 'einfuegen', 'medien']);
    expect(new Set(paket.slash.map((e) => e.id)).size).toBe(paket.slash.length);
    const einbetten = paket.slash.filter((e) => e.gruppe === 'einbetten');
    expect(einbetten.map((e) => e.titel)).toEqual(['Einbetten']);
    expect(einbetten[0].suchwoerter).toContain('youtube');
    for (const eintrag of paket.slash) {
      expect(eintrag.symbol).toMatch(/^fa-(solid|regular) fa-[a-z0-9-]+$/);
      expect(eintrag.titel).not.toMatch(/youtube|figma|google|excalidraw|draw\.io/i);
    }
  });

  function ausfuehren(ed: Editor, id: string) {
    const eintrag = medienPaket(kontextAttrappe()).slash.find((e) => e.id === id)!;
    ed.commands.setContent('/', { contentType: 'markdown' });
    eintrag.ausfuehren(ed, { from: 1, to: 2 });
  }

  test('Datum heute', () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 2, 10, 0), toFake: ['Date'] });
    const ed = bauen();
    ausfuehren(ed, 'medien-datum');
    vi.useRealTimers();
    expect(ed.getMarkdown().trim()).toBe('02.12.2026');
  });

  test('Spalten', () => {
    const ed = bauen();
    ausfuehren(ed, 'medien-spalten-3');
    const spalten = ed.state.doc.firstChild!;
    expect(spalten.type.name).toBe('spalten');
    expect(spalten.childCount).toBe(3);
  });

  test('Status wird eingefügt und ausgewählt', () => {
    const ed = bauen();
    ausfuehren(ed, 'medien-status');
    expect(ed.state.selection.toJSON()).toMatchObject({ type: 'node' });
    expect(document.querySelector('body > .kt-status-feld')).not.toBeNull();
  });

  test('Emoji öffnet die Auswahl', async () => {
    const ed = bauen();
    ausfuehren(ed, 'medien-emoji');
    await warten();
    expect(ed.state.doc.textContent).toBe(':');
    expect(document.querySelector('.kt-emoji-auswahl')).not.toBeNull();
  });

  test('Einbetten legt eine leere Einbettung mit Adressfeld an', async () => {
    const ed = bauen();
    ausfuehren(ed, 'medien-einbetten');
    await warten();
    expect(ed.state.doc.firstChild?.type.name).toBe('einbettung');
    expect(ed.state.selection.toJSON()).toMatchObject({ type: 'node', anchor: 0 });
    expect(ed.view.dom.querySelector('.kt-einbettung-formular input')).not.toBeNull();
  });
});

describe('Angebot Einbetten', () => {
  // jsdom kennt keine Bildschirmlage; die Stelle des Angebots ist hier ohne Belang.
  const lageAttrappe = (ed: Editor) => vi.spyOn(ed.view, 'coordsAtPos').mockReturnValue({ left: 0, right: 10, top: 0, bottom: 10 });

  test('Absatz mit erkannter Adresse wird zur Einbettung', () => {
    const ed = bauen();
    ed.commands.setContent('https://www.youtube.com/watch?v=dQw4w9WgXcQ', { contentType: 'markdown' });
    expect(absatzEinbetten(ed, 0, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(true);
    expect(ed.getMarkdown().trim()).toBe('[Video](https://www.youtube.com/watch?v=dQw4w9WgXcQ "embed")');
  });

  test('Einfügen einer erkannten Adresse in einen leeren Absatz zeigt das Angebot', () => {
    const ed = bauen();
    ed.commands.setContent('', { contentType: 'markdown' });
    lageAttrappe(ed);
    const url = 'https://vimeo.com/76979871';
    const ereignis = { clipboardData: { getData: (typ: string) => (typ === 'text/plain' ? url : ''), files: [] } } as unknown as ClipboardEvent;
    ed.view.someProp('handlePaste', (f) => f(ed.view, ereignis, ed.state.doc.slice(0, 0)));
    ed.commands.insertContent(url);
    const angebot = document.querySelector<HTMLElement>('.kt-einbettung-angebot');
    expect(angebot).not.toBeNull();
    angebot!.querySelector('button')!.click();
    expect(ed.getMarkdown().trim()).toBe(`[Video](${url} "embed")`);
    expect(document.querySelector('.kt-einbettung-angebot')).toBeNull();
  });

  test('Angebot verschwindet bei der nächsten Eingabe', () => {
    const ed = bauen();
    ed.commands.setContent('', { contentType: 'markdown' });
    lageAttrappe(ed);
    const url = 'https://vimeo.com/1';
    ed.view.someProp('handlePaste', (f) => f(ed.view, { clipboardData: { getData: (typ: string) => (typ === 'text/plain' ? url : ''), files: [] } } as unknown as ClipboardEvent, ed.state.doc.slice(0, 0)));
    ed.commands.insertContent(url);
    expect(document.querySelector('.kt-einbettung-angebot')).not.toBeNull();
    ed.commands.insertContent(' x');
    expect(document.querySelector('.kt-einbettung-angebot')).toBeNull();
  });

  test('unbekannte Adresse oder geänderter Absatz bleibt Link', () => {
    const ed = bauen();
    ed.commands.setContent('https://example.org', { contentType: 'markdown' });
    expect(absatzEinbetten(ed, 0, 'https://example.org')).toBe(false);
    ed.commands.setContent('anderer Text', { contentType: 'markdown' });
    expect(absatzEinbetten(ed, 0, 'https://vimeo.com/1')).toBe(false);
  });
});
