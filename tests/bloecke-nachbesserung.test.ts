/**
 * Prüfungen zu den Nachbesserungen der Baugruppe Blöcke: Formeln mit Leerzeilen, abgeschirmte SVG,
 * Hintergrundfarben, Neuzeichnen bei Schemawechsel, Griffe der Tabelle.
 */
import { afterEach, describe, expect, test, vi } from 'vitest';

const zeichnen = vi.hoisted(() => vi.fn(async () => ({ art: 'grafik' as const, svg: '<svg viewBox="0 0 100 50"><g></g></svg>' })));
vi.mock('../src/integration/mermaid/zeichnen', () => ({ diagrammZeichnen: zeichnen }));

import { Editor } from '@tiptap/core';
import { editorMit, erweiterungen, formelFeldSetzen, formelFeldTaste, lesen, schreiben } from './bloecke-hilfe';
import { blockFormelSchreiben, textFormelLesen, textFormelSchreiben } from '../src/integration/formel/pandoc';
import { hintergrundFarbe } from '../src/integration/svg/kern';

async function warten(): Promise<void> {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
}

afterEach(() => {
  vi.useRealTimers();
  document.body.querySelectorAll('.kt-block-schwebend, .kt-tabelle-griff').forEach((el) => el.remove());
});

describe('Formeln: geschrieben wird nur, was wieder als Formel gelesen wird', () => {
  test('Formelblock ohne Leerzeilen', () => {
    expect(blockFormelSchreiben('a\n\n  \nb')).toBe('$$\na\nb\n$$');
    expect(blockFormelSchreiben('\na\n')).toBe('$$\na\n$$');
    const geschrieben = schreiben({ type: 'doc', content: [{ type: 'blockMath', attrs: { latex: 'a\n\nb' } }] });
    expect(geschrieben).toBe('$$\na\nb\n$$');
    expect(lesen(geschrieben).content![0]).toMatchObject({ type: 'blockMath', attrs: { latex: 'a\nb' } });
  });

  test('Formel im Text ohne Leerraum am Rand und ohne Leerzeilen', () => {
    expect(textFormelSchreiben(' x ', false)).toBe('$x$');
    expect(textFormelLesen(textFormelSchreiben('a\n\nb', false))?.latex).toBe('a\nb');
    expect(textFormelSchreiben('\nx\n', true)).toBe('$$\nx\n$$');
    expect(textFormelSchreiben('  ', false)).toBe('');
  });

  test('Feld übernimmt LaTeX so, wie es in der Datei steht', () => {
    const e = editorMit('$$\nx\n$$');
    e.view.dom.querySelector<HTMLElement>('.kt-formel-block')!.click();
    formelFeldSetzen('a\n\nb');
    formelFeldTaste('Enter');
    expect(e.getJSON().content![0].attrs?.latex).toBe('a\nb');
    expect(e.getMarkdown().trim()).toBe('$$\na\nb\n$$');
    e.destroy();
  });
});

describe('SVG: abgeschirmt und nur Farben als Hintergrund', () => {
  test('Stil der Grafik bleibt in der Grafik', () => {
    const e = editorMit('```svg\n<svg viewBox="0 0 10 10"><style>p { color: red; }</style><circle r="4"/></svg>\n```');
    const flaeche = e.view.dom.querySelector<HTMLElement>('.kt-svg-flaeche')!;
    expect(flaeche.shadowRoot?.querySelector('svg circle')).not.toBeNull();
    expect(e.view.dom.querySelector('.kt-svg-rahmen svg')).toBeNull();
    expect([...document.querySelectorAll('style')].map((s) => s.textContent).join('')).not.toContain('p { color: red; }');
    e.destroy();
  });

  test('Hintergrund nur als Farbe', () => {
    expect(hintergrundFarbe('#fff')).toBe('#fff');
    expect(hintergrundFarbe('transparent')).toBeNull();
    expect(hintergrundFarbe('url(https://beispiel.invalid/a.png)')).toBeNull();
    const e = editorMit('```svg bg=url(https://beispiel.invalid/a.png)\n<svg viewBox="0 0 10 10"></svg>\n```');
    const rahmen = e.view.dom.querySelector<HTMLElement>('.kt-svg-rahmen')!;
    expect(rahmen.style.background).toBe('');
    expect(rahmen.classList.contains('mit-hintergrund')).toBe(false);
    expect(e.getMarkdown().trim().split('\n')[0]).toBe('```svg bg=url(https://beispiel.invalid/a.png)');
    e.destroy();
  });
});

describe('Diagramm: Schemawechsel', () => {
  test('jeder Wechsel des Farbschemas zeichnet neu, auch zwischen hellen Schemata', async () => {
    document.documentElement.dataset.schema = 'hell';
    const e = editorMit('```mermaid\ngraph TD\n```');
    await warten();
    const vorher = zeichnen.mock.calls.length;
    document.documentElement.dataset.schema = 'creme';
    await warten();
    expect(zeichnen.mock.calls.length).toBe(vorher + 1);
    document.documentElement.dataset.schema = 'creme';
    await warten();
    expect(zeichnen.mock.calls.length).toBe(vorher + 1);
    e.destroy();
    delete document.documentElement.dataset.schema;
  });
});

describe('Tabelle: Griffe', () => {
  /** Zeigerbewegung der Maus (die Griffe folgen Maus und Stift, nie dem Finger). */
  function mausBewegung(): Event {
    const e = new MouseEvent('pointermove', { bubbles: true });
    Object.defineProperty(e, 'pointerType', { value: 'mouse' });
    return e;
  }

  /** Editor im Dokument, damit die Zellen verbunden sind (Griffe gelten nur für sichtbare Zellen). */
  function editorImDokument(text: string): Editor {
    const ziel = document.createElement('div');
    document.body.append(ziel);
    document.elementFromPoint ??= () => null;
    return new Editor({ element: ziel, extensions: erweiterungen(), content: text, contentType: 'markdown' });
  }

  test('erscheinen über einer Zelle und gehen, wenn der Zeiger die Tabelle verlässt', () => {
    vi.useFakeTimers();
    const e = editorImDokument('| a | b |\n| - | - |\n| 1 | 2 |\n\nDanach');
    // Zellpfeil gehört zur Zelle der Schreibmarke; beim Überfahren erscheinen Griffe, Papierkörbe und Rand.
    const griffe = () => [...document.querySelectorAll<HTMLButtonElement>('.kt-tabelle-griff:not(.zelle), .kt-tabelle-rand')];
    expect(griffe().every((g) => g.hidden)).toBe(true);
    e.view.dom.querySelector('td')!.dispatchEvent(mausBewegung());
    expect(griffe().map((g) => g.className.split(' ')[1])).toEqual(['spalte', 'zeile', 'weg', 'weg', 'unten', 'rechts', 'ecke']);
    expect(griffe().every((g) => !g.hidden)).toBe(true);
    const absatz = [...e.view.dom.querySelectorAll('p')].find((p) => p.textContent === 'Danach')!;
    absatz.dispatchEvent(mausBewegung());
    vi.advanceTimersByTime(100);
    absatz.dispatchEvent(mausBewegung());
    vi.advanceTimersByTime(200);
    expect(griffe().every((g) => g.hidden)).toBe(true);
    e.destroy();
  });

  test('folgen der Schreibmarke, auch ohne Maus', () => {
    const e = editorImDokument('| a | b |\n| - | - |\n| 1 | 2 |\n\nDanach');
    const sichtbar = () => [...document.querySelectorAll<HTMLButtonElement>('.kt-tabelle-griff, .kt-tabelle-rand')].filter((g) => !g.hidden).length;
    e.commands.setTextSelection(5);
    e.view.dom.focus();
    expect(e.view.hasFocus()).toBe(true);
    expect(sichtbar()).toBe(8);
    e.commands.setTextSelection(e.state.doc.content.size - 2);
    expect(sichtbar()).toBe(0);
    e.destroy();
  });

  test('im Lesemodus keine Griffe', () => {
    const e = editorImDokument('| a | b |\n| - | - |\n| 1 | 2 |');
    e.setEditable(false);
    e.view.dom.querySelector('td')!.dispatchEvent(mausBewegung());
    expect([...document.querySelectorAll<HTMLButtonElement>('.kt-tabelle-griff')].every((g) => g.hidden)).toBe(true);
    e.destroy();
  });
});

describe('Eingaberegeln der Code-Zäune', () => {
  function tippen(e: Editor, text: string): void {
    for (const zeichen of text) {
      const { from, to } = e.state.selection;
      const behandelt = e.view.someProp('handleTextInput', (f) => f(e.view, from, to, zeichen, () => e.state.tr.insertText(zeichen, from, to)));
      if (!behandelt) e.view.dispatch(e.state.tr.insertText(zeichen, from, to));
    }
  }

  test.each([
    ['```mermaid ', 'diagramm'],
    ['```svg ', 'svgBlock'],
    ['```js ', 'codeBlock'],
  ])('%s wird zu %s', (eingabe, typ) => {
    const e = editorMit('');
    tippen(e, eingabe);
    expect(e.getJSON().content![0].type).toBe(typ);
    e.destroy();
  });
});

describe('Tabelle: Kopfzeile und Kopfspalte bleiben am Rand', () => {
  test('Zeile 1 nicht über die Kopfzeile, Kopfzeile nicht nach unten', async () => {
    const aktion = await import('../src/editor/erweiterungen/bloecke/tabelle/aktionen');
    const { zeilenMenue } = await import('../src/editor/erweiterungen/bloecke/tabelle/griffe');
    const e = editorMit('| a | b |\n| - | - |\n| 1 | 2 |\n| 3 | 4 |');
    const zielIn = (zeile: number) => {
      let pos = -1;
      let nummer = 0;
      e.state.doc.descendants((n, p) => {
        if (n.type.name === 'tableRow' && nummer++ === zeile) pos = p + 3;
        return pos < 0;
      });
      return aktion.zielAusPosition(e.state.doc, pos)!;
    };
    expect(aktion.verschiebeSperre(zielIn(1), 'zeile', -1)).toBe('kopf');
    expect(aktion.verschiebeSperre(zielIn(0), 'zeile', 1)).toBe('kopf');
    expect(aktion.verschiebeSperre(zielIn(1), 'zeile', 1)).toBeNull();
    expect(aktion.verschieben(e, zielIn(1), 'zeile', -1)).toBe(false);
    expect(e.getMarkdown().trim().split('\n')[0]).toBe('| a   | b   |');
    const eintrag = zeilenMenue(e, zielIn(1)).find((t) => t.art === 'eintrag' && t.titel === 'Nach oben');
    expect(eintrag).toMatchObject({ gesperrt: true, hinweis: 'Die Kopfzeile bleibt oben' });
    e.destroy();
  });
});
