/**
 * eine Stelle für die Lage aller schwebenden Menüs (menues/lage.ts) und die Schwebe-Ebene, der
 * Griffe und Rand der Tabelle weichen.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { berechneLage, natuerlicheGroesse, platzieren } from '../src/editor/menues/lage';
import { beiEbene, ebeneOeffnen, offeneEbenen } from '../src/editor/menues/ebene';

const FENSTER = { breite: 800, hoehe: 600 };

describe('Lage neben dem Anker (Menü am Griff einer Zeile)', () => {
  const griff = (left: number, top: number) => ({ left, top, right: left + 14, bottom: top + 24 });

  it('rechts daneben, oben bündig, im festgelegten Abstand', () => {
    expect(berechneLage(griff(100, 100), { breite: 200, hoehe: 300 }, FENSTER, { seite: 'rechts' })).toMatchObject({ x: 118, y: 100, seite: 'rechts' });
  });

  it('links daneben, wenn rechts kein Platz ist', () => {
    const lage = berechneLage(griff(700, 100), { breite: 200, hoehe: 300 }, FENSTER, { seite: 'rechts' });
    expect(lage).toMatchObject({ x: 700 - 4 - 200, seite: 'links' });
  });

  it('nach oben geschoben, wo unten kein Platz ist, nie über den Rand', () => {
    const lage = berechneLage(griff(100, 500), { breite: 200, hoehe: 300 }, FENSTER, { seite: 'rechts' });
    expect(lage.y + 300).toBeLessThanOrEqual(600 - 8);
    expect(berechneLage(griff(100, 500), { breite: 200, hoehe: 900 }, FENSTER, { seite: 'rechts' })).toMatchObject({ y: 8, maxHoehe: 584 });
  });
});

describe('Gemessen wird die Größe des Rahmens, nicht scrollHeight', () => {
  afterEach(() => document.body.replaceChildren());

  function menue(hoehe: number, scroll: number): HTMLElement {
    const el = document.createElement('div');
    document.body.append(el);
    Object.defineProperty(el, 'scrollHeight', { value: scroll });
    el.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, width: 300, height: hoehe, right: 300, bottom: hoehe, toJSON: () => ({}) }) as DOMRect;
    return el;
  }

  it('eine unsichtbare Ansage am Ende der Liste macht das Menü nicht höher', () => {
    // So stand das Slash-Menü am unteren Rand rund 440 px über der Zeile: scrollHeight zählte die Ansage mit.
    const el = menue(374, 800);
    expect(natuerlicheGroesse(el)).toEqual({ breite: 300, hoehe: 374 });
    vi.stubGlobal('visualViewport', { offsetLeft: 0, offsetTop: 0, width: 1280, height: 860 });
    const zeile = { left: 380, top: 806, right: 388, bottom: 826 };
    const lage = platzieren(el, zeile);
    expect(lage.seite).toBe('oben');
    expect(lage.y + 374).toBe(806 - 4);
    expect(el.style.maxHeight).toBe('');
    vi.unstubAllGlobals();
  });

  it('eine früher gesetzte Höchsthöhe zählt nicht mit und steht danach wieder', () => {
    const el = menue(200, 200);
    el.style.maxHeight = '50px';
    let beimMessen: string | null = null;
    el.getBoundingClientRect = () => {
      beimMessen = el.style.maxHeight;
      return { x: 0, y: 0, left: 0, top: 0, width: 300, height: 200, right: 300, bottom: 200, toJSON: () => ({}) } as DOMRect;
    };
    expect(natuerlicheGroesse(el)).toEqual({ breite: 300, hoehe: 200 });
    expect(beimMessen).toBe('');
    // Gegenprüfung: Ohne sie fiele der Rollstand einer langen Liste bei jedem Neusetzen der Lage auf 0.
    expect(el.style.maxHeight).toBe('50px');
  });

  it('über der Bildschirmtastatur: der sichtbare Bereich endet über ihr', () => {
    const el = menue(300, 300);
    vi.stubGlobal('visualViewport', { offsetLeft: 0, offsetTop: 0, width: 744, height: 700 });
    const lage = platzieren(el, { left: 40, top: 660, right: 48, bottom: 680 });
    expect(lage).toMatchObject({ seite: 'oben', y: 660 - 4 - 300 });
    vi.unstubAllGlobals();
  });
});

describe('Schwebe-Ebene', () => {
  afterEach(() => document.body.replaceChildren());

  it('meldet Öffnen und Schließen, zählt nur, was im Dokument hängt', () => {
    const gehoert = vi.fn();
    const ab = beiEbene(gehoert);
    const el = document.createElement('div');
    document.body.append(el);
    const schliessen = ebeneOeffnen(el);
    expect(offeneEbenen()).toEqual([el]);
    el.remove();
    expect(offeneEbenen()).toEqual([]);
    schliessen();
    schliessen();
    expect(gehoert).toHaveBeenCalledTimes(2);
    ab();
  });
});

describe('Griffe und Rand der Tabelle weichen offenen Menüs', () => {
  afterEach(() => document.body.replaceChildren());

  it('ein fremdes Menü blendet alle aus, danach kommen sie wieder; am eigenen Menü bleibt nur sein Griff', async () => {
    const { editorMit, zelleAnsteuern } = await import('./bloecke-hilfe');
    const editor = editorMit('Davor\n\n| a | b |\n| - | - |\n| 1 | 2 |');
    document.body.append(editor.view.dom);
    editor.view.focus();
    zelleAnsteuern(editor, 1, 0);
    const sichtbar = () => [...document.querySelectorAll<HTMLElement>('.kt-tabelle-griff, .kt-tabelle-rand')].filter((g) => !g.hidden).map((g) => g.className.split(' ')[1]);
    expect(sichtbar()).toEqual(expect.arrayContaining(['spalte', 'zeile', 'zelle', 'unten', 'rechts', 'ecke']));

    const fremd = document.createElement('div');
    document.body.append(fremd);
    const zu = ebeneOeffnen(fremd);
    expect(sichtbar()).toEqual([]);
    zu();
    expect(sichtbar()).toEqual(expect.arrayContaining(['spalte', 'zeile', 'unten']));

    document.querySelector<HTMLElement>('.kt-tabelle-griff.spalte')!.click();
    expect(document.querySelector('.kt-menue')).not.toBeNull();
    expect(sichtbar()).toEqual(['spalte']);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.querySelector('.kt-menue')).toBeNull();
    expect(sichtbar()).toEqual(expect.arrayContaining(['spalte', 'zeile', 'unten']));
    editor.destroy();
  });
});
