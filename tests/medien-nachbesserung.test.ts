/**
 * Nachbesserungen der Baugruppe Medien: Spalten mit Code im Text, Fristen der Zeichnung, Sandbox für Seiten
 * vom eigenen Ursprung, frische Anzeigeadressen nach dem Schreiben, eingefügte Daten-Bilder, Abbau der Ansichten.
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Editor } from '@tiptap/core';
import { editorBauen, kontextAttrappe, rundlauf, warten } from './medien-hilfen';
import { divBilanz } from '../src/editor/erweiterungen/medien/knoten/spalten';
import { zeichnungStarten } from '../src/integration/zeichnung/protokoll';
import { sandboxFuer } from '../src/editor/erweiterungen/medien/ansichten/einbettung';
import { einbettungFuer } from '../src/integration/einbettung/anbieter';
import { MedienDienst } from '../src/editor/erweiterungen/medien/dienst';
import { dateiAusDatenAdresse, istDatenAdresse } from '../src/editor/erweiterungen/medien/datenbilder';

let editor: Editor | null = null;

afterEach(() => {
  editor?.destroy();
  editor = null;
  vi.restoreAllMocks();
  vi.useRealTimers();
  document.body.replaceChildren();
});

function laden(markdown: string, kontext = kontextAttrappe()): Editor {
  editor = editorBauen(kontext);
  document.body.append(editor.view.dom);
  editor.commands.setContent(markdown, { contentType: 'markdown' });
  return editor;
}

describe('Spalten mit Code im Text', () => {
  const SPALTEN = '<div class="kt-spalten" data-layout="gleich">\n  <div class="kt-spalte">\n\nCode `<div>` hier\n\n</div>\n  <div class="kt-spalte">\n\nb\n\n</div>\n</div>';

  test('ein div im Code zählt nicht als Tag', () => {
    expect(divBilanz('Code `<div>` hier')).toBe(0);
    expect(divBilanz('<div class="x">')).toBe(1);
    expect(divBilanz('``a `<div>` b`` </div>')).toBe(-1);
  });

  test('bleibt Spaltenblock und kommt als Behälter zurück', () => {
    const ed = editorBauen();
    editor = ed;
    expect(rundlauf(ed, SPALTEN)).toBe('::::spalten gleich\n\n:::spalte\n\nCode `<div>` hier\n\n:::\n\n:::spalte\n\nb\n\n:::\n\n::::');
    expect(ed.state.doc.firstChild?.type.name).toBe('spalten');
  });
});

describe('Fristen der Zeichnung', () => {
  test('ohne init in der Frist meldet die Sitzung keine Antwort', () => {
    vi.useFakeTimers();
    const ziel = document.createElement('div');
    const ereignisse = { bereit: vi.fn(), beendet: vi.fn(), keineAntwort: vi.fn() };
    const sitzung = zeichnungStarten(ziel, { quelle: '', dunkel: false, svg: null, frist: 1000 }, ereignisse);
    vi.advanceTimersByTime(999);
    expect(ereignisse.keineAntwort).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(ereignisse.keineAntwort).toHaveBeenCalledOnce();
    sitzung.beenden();
  });

  test('init hält die Frist an, Export ohne Antwort scheitert, save löst Speichern aus', async () => {
    vi.useFakeTimers();
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const ereignisse = { bereit: vi.fn(), beendet: vi.fn(), keineAntwort: vi.fn(), speichernGewuenscht: vi.fn() };
    const sitzung = zeichnungStarten(ziel, { quelle: '', dunkel: false, svg: null, frist: 1000 }, ereignisse);
    const rahmen = ziel.querySelector('iframe')!;
    vi.spyOn(rahmen.contentWindow!, 'postMessage').mockImplementation(() => undefined);
    const senden = (inhalt: unknown) => window.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(inhalt), source: rahmen.contentWindow }));
    senden({ event: 'init' });
    vi.advanceTimersByTime(5000);
    expect(ereignisse.keineAntwort).not.toHaveBeenCalled();

    const ergebnis = sitzung.exportieren();
    vi.advanceTimersByTime(1000);
    await expect(ergebnis).rejects.toThrow();

    senden({ event: 'save', xml: '<mxfile/>' });
    expect(ereignisse.speichernGewuenscht).toHaveBeenCalledOnce();
    sitzung.beenden();
  });
});

describe('Sandbox der Einbettung', () => {
  test('Seiten vom eigenen Ursprung bekommen keinen eigenen Ursprung', () => {
    const eigene = einbettungFuer('https://markdowncraft.test/seite.html')!;
    expect(sandboxFuer(eigene, 'https://markdowncraft.test')).not.toContain('allow-same-origin');
    expect(sandboxFuer(eigene, 'https://markdowncraft.test')).toContain('allow-scripts');
    const fremde = einbettungFuer('https://example.org/')!;
    expect(sandboxFuer(fremde, 'https://markdowncraft.test')).toContain('allow-same-origin');
  });
});

describe('Frische Anzeigeadresse nach dem Schreiben', () => {
  test('eine neu geschriebene Skizze erscheint mit eigener Adresse, die alte wird freigegeben', async () => {
    const erzeugt: string[] = [];
    const freigegeben: string[] = [];
    const vorher = { erzeugen: URL.createObjectURL, freigeben: URL.revokeObjectURL };
    URL.createObjectURL = () => {
      erzeugt.push(`blob:frisch/${erzeugt.length + 1}`);
      return erzeugt[erzeugt.length - 1];
    };
    URL.revokeObjectURL = (adresse: string) => {
      freigegeben.push(adresse);
    };
    const dienst = new MedienDienst(kontextAttrappe());
    expect(await dienst.adresse('assets/s.excalidraw.svg')).toBe('blob:test/assets/s.excalidraw.svg');
    await dienst.schreiben('assets/s.excalidraw.svg', '<svg/>');
    expect(await dienst.adresse('assets/s.excalidraw.svg')).toBe('blob:frisch/1');
    await dienst.schreiben('assets/s.excalidraw.svg', '<svg>2</svg>');
    expect(await dienst.adresse('assets/s.excalidraw.svg')).toBe('blob:frisch/2');
    expect(freigegeben).toEqual(['blob:frisch/1']);
    URL.createObjectURL = vorher.erzeugen;
    URL.revokeObjectURL = vorher.freigeben;
  });
});

describe('Eingefügte Daten-Bilder', () => {
  const PNG = 'data:image/png;base64,iVBORw0KGgo=';

  test('Daten-Adresse wird zur Datei', () => {
    expect(istDatenAdresse(PNG)).toBe(true);
    expect(istDatenAdresse('assets/b.png')).toBe(false);
    const datei = dateiAusDatenAdresse(PNG)!;
    expect(datei.name).toBe('bild.png');
    expect(datei.type).toBe('image/png');
    expect(datei.size).toBe(8);
    expect(dateiAusDatenAdresse('data:image/svg+xml,%3Csvg%2F%3E')!.name).toBe('bild.svg');
    expect(dateiAusDatenAdresse('data:text/html,hallo')).toBeNull();
  });

  test('Einfügen legt das Bild ab und verweist auf die Datei; vorhandene Bilder bleiben', async () => {
    const kontext = kontextAttrappe();
    const vorhanden = 'data:image/gif;base64,R0lGODlh';
    const ed = laden(`![alt](${vorhanden})\n\nText`, kontext);
    const ende = ed.state.doc.content.size;
    const knoten = ed.schema.nodes.bild.create({ src: PNG, alt: 'neu' });
    ed.view.dispatch(ed.state.tr.insert(ende, knoten).setMeta('uiEvent', 'paste'));
    await warten();
    expect(kontext.abgelegt.map((d) => d.name)).toEqual(['bild.png']);
    const quellen: string[] = [];
    ed.state.doc.descendants((k) => {
      if (k.type.name === 'bild') quellen.push(String(k.attrs.src));
    });
    expect(quellen).toEqual([vorhanden, 'assets/bild.png']);
  });

  test('ohne Einfügen bleibt eine Daten-Adresse, wie sie ist', async () => {
    const kontext = kontextAttrappe();
    const ed = laden(`![alt](${PNG})`, kontext);
    ed.commands.insertContentAt(ed.state.doc.content.size, { type: 'paragraph', content: [{ type: 'text', text: 'x' }] });
    await warten();
    expect(kontext.abgelegt).toEqual([]);
    expect(ed.getMarkdown()).toContain(PNG);
  });
});

describe('Abbau der Ansichten', () => {
  test('Einbettung und PDF laden nach dem Zerstören nichts mehr nach', async () => {
    const ed = laden('[V](https://www.youtube.com/watch?v=dQw4w9WgXcQ "embed")\n\n![P](assets/p.pdf)');
    ed.destroy();
    editor = null;
    await warten();
    expect(document.querySelector('iframe')).toBeNull();
  });
});

describe('Bildleiste', () => {
  test('Vollbild nur mit geladenem Bild', async () => {
    const kontext = { ...kontextAttrappe(), anzeigeUrl: async () => null };
    const ed = laden('![Foto](assets/fehlt.png)', kontext);
    await warten();
    ed.commands.setNodeSelection(0);
    const vollbild = ed.view.dom.querySelector<HTMLButtonElement>('button[aria-label="Vollbild"]')!;
    expect(vollbild.hidden).toBe(true);
  });
});
