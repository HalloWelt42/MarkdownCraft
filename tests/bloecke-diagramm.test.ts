import { afterEach, describe, expect, test, vi } from 'vitest';

vi.mock('../src/integration/mermaid/zeichnen', () => ({
  diagrammZeichnen: vi.fn(async (code: string) =>
    code.includes('kaputt') ? { art: 'fehler', zeile: 2 } : { art: 'grafik', svg: '<svg viewBox="0 0 100 50"><g></g></svg>' },
  ),
}));

import { EditorView } from '@codemirror/view';
import { editorMit, lesen, rundlauf } from './bloecke-hilfe';
import {
  MASSSTAB_STANDARD, STILE, diagrammKonfiguration, fehlerZeile, hatEigenesInit, massstabLesen, massstabSetzen, stilErkennen, stilSetzen,
} from '../src/integration/mermaid/kern';
import {
  breiteSkalieren, svgBereinigen, svgElementBauen, svgInfoLesen, svgInfoSchreiben, SVG_STANDARD,
} from '../src/integration/svg/kern';

const FARBEN = { flaeche: '#fff', knoten: '#eee', text: '#111', linie: '#999', rahmen: '#999', gedimmt: '#666', schrift: 'sans-serif' };

afterEach(() => {
  vi.useRealTimers();
  document.body.querySelectorAll('.kt-block-schwebend').forEach((el) => el.remove());
});

async function warten(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

describe('Diagramm aus Text: Markdown', () => {
  test.each([
    '```mermaid\ngraph TD\n  A-->B\n```',
    '```mermaid\n%%{init: {"theme":"forest"}}%%\n%% kt-scale: 1.5 %%\nsequenceDiagram\n  A->>B: Hallo\n```',
    '```mermaid\n```',
  ])('%s', (text) => {
    expect(rundlauf(text)).toBe(text);
  });

  test('Knoten mit wörtlichem Quelltext', () => {
    expect(lesen('```mermaid\ngraph LR\n  X\n```').content![0]).toEqual({ type: 'diagramm', attrs: { quelltext: 'graph LR\n  X', info: '' } });
  });
});

describe('Diagramm aus Text: Kern', () => {
  test('Anzeigegröße lesen und setzen', () => {
    expect(massstabLesen('graph TD')).toBe(MASSSTAB_STANDARD);
    expect(massstabLesen('%% kt-scale: 1.5 %%\ngraph TD')).toBe(1.5);
    expect(massstabLesen('%% kt-scale: 99 %%')).toBe(4);
    expect(massstabSetzen('%%{init: {}}%%\ngraph TD', 1.25)).toBe('%%{init: {}}%%\n%% kt-scale: 1.25 %%\ngraph TD');
    expect(massstabSetzen('%% kt-scale: 1.5 %%\ngraph TD', MASSSTAB_STANDARD)).toBe('graph TD');
  });

  test('Stil setzen und erkennen', () => {
    const hand = stilSetzen('graph TD', STILE.find((s) => s.id === 'hand')!);
    expect(hand).toBe('%%{init: {"look":"handDrawn"}}%%\ngraph TD');
    expect(stilErkennen(hand)).toBe('hand');
    expect(stilSetzen(hand, STILE[0])).toBe('graph TD');
  });

  test('eigenes init hat Vorrang vor dem Schema', () => {
    expect(hatEigenesInit('%%{init: {}}%%\ngraph TD')).toBe(true);
    const eigen = diagrammKonfiguration('%%{init: {}}%%\ngraph TD', true, FARBEN);
    expect(eigen).toEqual({ startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true, theme: 'dark' });
    const schema = diagrammKonfiguration('graph TD', false, FARBEN);
    expect(schema).toMatchObject({ securityLevel: 'strict', theme: 'base', darkMode: false });
    expect((schema.themeVariables as Record<string, string>).primaryTextColor).toBe('#111');
  });

  test('für den PDF-Satz: Beschriftung als SVG-Text, Gantt in Satzbreite, feste Zufallssaat', () => {
    const satz = diagrammKonfiguration('gantt', false, FARBEN, { breitePx: 684.4 });
    expect(satz).toMatchObject({ htmlLabels: false, flowchart: { htmlLabels: false }, gantt: { useWidth: 684 }, handDrawnSeed: 1 });
    expect(diagrammKonfiguration('gantt', false, FARBEN)).not.toHaveProperty('gantt');
  });

  test('Zeile aus der Fehlermeldung', () => {
    expect(fehlerZeile('Parse error on line 3:\n...')).toBe(3);
    expect(fehlerZeile('kaputt')).toBeNull();
  });
});

describe('Diagramm aus Text: Ansicht', () => {
  test('zeigt Grafik, Größer setzt kt-scale', async () => {
    const e = editorMit('```mermaid\ngraph TD\n```');
    await warten();
    const block = e.view.dom.querySelector('.kt-diagramm')!;
    const svg = block.querySelector<SVGElement>('.kt-diagramm-svg svg')!;
    expect(svg.style.width).toBe(`${100 * MASSSTAB_STANDARD}px`);
    const groesser = [...block.querySelectorAll<HTMLButtonElement>('.kt-block-werkzeuge button')][1];
    groesser.click();
    expect(e.getMarkdown().trim()).toBe('```mermaid\n%% kt-scale: 2.25 %%\ngraph TD\n```');
    e.destroy();
  });

  test('Fehler als ruhige Meldung mit Zeile', async () => {
    const e = editorMit('```mermaid\ngraph TD\nkaputt\n```');
    await warten();
    expect(e.view.dom.querySelector('.kt-quelltext-hinweis.fehler')?.textContent).toContain('Zeile 2');
    e.destroy();
  });

  test('Klick öffnet Quelltext, Änderung nach Tipp-Pause im Dokument', async () => {
    vi.useFakeTimers();
    const e = editorMit('```mermaid\ngraph TD\n```');
    const block = e.view.dom.querySelector<HTMLElement>('.kt-diagramm')!;
    block.querySelector<HTMLElement>('.kt-quelltext-grafik')!.click();
    const inhalt = block.querySelector<HTMLElement>('.kt-code-editor .cm-content')!;
    const feld = EditorView.findFromDOM(inhalt)!;
    expect(feld.state.doc.toString()).toBe('graph TD');
    feld.dispatch({ changes: { from: 6, to: 8, insert: 'LR' } });
    expect(e.getMarkdown().trim()).toBe('```mermaid\ngraph TD\n```');
    vi.advanceTimersByTime(400);
    expect(e.getMarkdown().trim()).toBe('```mermaid\ngraph LR\n```');
    inhalt.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(block.querySelector('.kt-code-editor')).toBeNull();
    e.destroy();
  });

  test('Fehler beim Bearbeiten: letztes Diagramm bleibt, Hinweis darunter, Befund mit Zeile', async () => {
    vi.useFakeTimers();
    const e = editorMit('```mermaid\ngraph TD\n  A --> B\n```');
    await warten();
    const block = e.view.dom.querySelector<HTMLElement>('.kt-diagramm')!;
    block.querySelector<HTMLElement>('.kt-quelltext-grafik')!.click();
    const feld = EditorView.findFromDOM(block.querySelector<HTMLElement>('.kt-code-editor .cm-content')!)!;
    feld.dispatch({ changes: { from: feld.state.doc.length, insert: '\n  kaputt' } });
    vi.advanceTimersByTime(400);
    await warten();
    expect(block.querySelector('.kt-diagramm-svg svg')).not.toBeNull();
    const stand = block.querySelector<HTMLElement>('.kt-quelltext-stand')!;
    expect(stand.hidden).toBe(false);
    expect(stand.textContent).toContain('In Zeile 2 ist ein Fehler');
    expect([...block.querySelectorAll('.kt-code-befund')].map((b) => b.textContent)).toEqual(['Zeile 2Hier versteht das Diagramm etwas nicht.']);
    feld.dispatch({ changes: { from: 0, to: feld.state.doc.length, insert: 'graph LR' } });
    vi.advanceTimersByTime(400);
    await warten();
    expect(stand.hidden).toBe(true);
    expect(block.querySelectorAll('.kt-code-befund')).toHaveLength(0);
    e.destroy();
  });

  test('Codeblock lässt sich in ein Diagramm umwandeln', async () => {
    const e = editorMit('```\ngraph TD\n```');
    e.view.dom.querySelector<HTMLButtonElement>('.kt-code-sprache')!.click();
    const eingabe = document.querySelector<HTMLInputElement>('.kt-code-sprachwahl input')!;
    eingabe.value = 'mermaid';
    eingabe.dispatchEvent(new Event('input'));
    eingabe.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(e.getJSON().content![0].type).toBe('diagramm');
    expect(e.getMarkdown().trim()).toBe('```mermaid\ngraph TD\n```');
    e.destroy();
  });

  test('Slash-Befehl fügt Diagramm ein', () => {
    const e = editorMit('');
    e.commands.diagrammEinfuegen('graph TD');
    expect(e.getJSON().content![0].type).toBe('diagramm');
    e.destroy();
  });
});

describe('SVG: Kern', () => {
  test('Infozeile lesen und schreiben, Standardwerte entfallen, Unbekanntes bleibt', () => {
    expect(svgInfoLesen('svg')).toEqual(SVG_STANDARD);
    const e = svgInfoLesen('svg w=300 align=left bg=#fff titel=x');
    expect(e).toEqual({ breite: 300, ausrichtung: 'left', hintergrund: '#fff', rest: ['titel=x'] });
    expect(svgInfoSchreiben(e)).toBe('svg w=300 align=left bg=#fff titel=x');
    expect(svgInfoSchreiben({ ...SVG_STANDARD })).toBe('svg');
    expect(svgInfoLesen('svg align=quer').ausrichtung).toBe('center');
  });

  test('Bereinigung entfernt Skripte, foreignObject und Ereignisse', () => {
    const sauber = svgBereinigen('<svg onload="x()"><script>alert(1)</script><foreignObject><div>x</div></foreignObject><rect onclick="y()" width="5"/></svg>');
    expect(sauber).not.toMatch(/script|foreignObject|onload|onclick/i);
    expect(sauber).toContain('<rect');
  });

  test('viewBox wird ergänzt, feste Maße entfallen', () => {
    const gebaut = svgElementBauen('<svg width="200" height="100"><rect/></svg>')!;
    expect(gebaut.natuerlicheBreite).toBe(200);
    expect(gebaut.svg.getAttribute('viewBox')).toBe('0 0 200 100');
    expect(gebaut.svg.hasAttribute('width')).toBe(false);
    expect(svgElementBauen('kein svg')).toBeNull();
  });

  test('Größe in Grenzen', () => {
    expect(breiteSkalieren({ ...SVG_STANDARD }, 100, 1.22)).toBe(122);
    expect(breiteSkalieren({ ...SVG_STANDARD, breite: 45 }, null, 0.5)).toBe(40);
  });
});

describe('SVG: Markdown und Ansicht', () => {
  test.each([
    '```svg\n<svg viewBox="0 0 10 10"><circle r="4"/></svg>\n```',
    '```svg w=300 align=right bg=#ffffff\n<svg></svg>\n```',
  ])('%s', (text) => {
    expect(rundlauf(text)).toBe(text);
  });

  test('Werkzeuge ändern die Infozeile', () => {
    const e = editorMit('```svg w=100\n<svg viewBox="0 0 100 50"></svg>\n```');
    const block = e.view.dom.querySelector('.kt-svg')!;
    expect(block.querySelector<HTMLElement>('.kt-svg-rahmen')!.style.width).toBe('100px');
    block.querySelectorAll<HTMLButtonElement>('.kt-block-werkzeuge button')[1].click();
    expect(e.getMarkdown().trim().split('\n')[0]).toBe('```svg w=122');
    // Größe: Originalgröße nimmt w= heraus.
    block.querySelectorAll<HTMLButtonElement>('.kt-block-werkzeuge button')[2].click();
    [...document.querySelectorAll<HTMLButtonElement>('.kt-block-schwebend .kt-menue-eintrag')].at(-1)!.click();
    expect(e.getMarkdown().trim().split('\n')[0]).toBe('```svg');
    block.querySelectorAll<HTMLButtonElement>('.kt-block-werkzeuge button')[3].click();
    [...document.querySelectorAll<HTMLButtonElement>('.kt-block-schwebend .kt-menue-eintrag')][0].click();
    expect(e.getMarkdown().trim().split('\n')[0]).toBe('```svg align=left');
    block.querySelectorAll<HTMLButtonElement>('.kt-block-werkzeuge button')[4].click();
    document.querySelectorAll<HTMLButtonElement>('.kt-block-schwebend .kt-block-farbknopf')[1].click();
    expect(e.getMarkdown().trim().split('\n')[0]).toBe('```svg align=left bg=#ffffff');
    e.destroy();
  });

  test('unlesbarer Quelltext zeigt einen Hinweis', () => {
    const e = editorMit('```svg\nkein svg\n```');
    expect(e.view.dom.querySelector('.kt-svg-rahmen.hinweis')?.textContent).toBeTruthy();
    e.destroy();
  });
});
