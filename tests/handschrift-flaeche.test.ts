/**
 * Die Schreibfläche mit echten Zeigerereignissen (jsdom): Stift zeichnet einen Strich mit allen Punkten,
 * Finger und Handballen zeichnen nicht, `pointercancel` verwirft den laufenden Strich ohne Rest.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { blattLesen, blattSchreiben } from '../src/handschrift/format/svg';
import { heftNeu, seiteNeu } from '../src/handschrift/heft';
import { neuesBlatt } from '../src/handschrift/modell';
import { Schreibflaeche } from '../src/oberflaeche/schreibseite/flaeche';
import { papierAusDatei } from '../src/handschrift/papier/papier';

let el: HTMLDivElement;
let flaeche: Schreibflaeche;
const geaendert = vi.fn();

function zeiger(typ: string, art: string, id: number, x: number, y: number, extra: Record<string, number> = {}): PointerEvent {
  return new PointerEvent(typ, { pointerType: art, pointerId: id, clientX: x, clientY: y, pressure: 0.5, button: 0, buttons: typ === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true, ...extra });
}

function strich(art: string, id: number, ende: 'pointerup' | 'pointercancel' = 'pointerup', extra: Record<string, number> = {}): void {
  el.dispatchEvent(zeiger('pointerdown', art, id, 10, 10, extra));
  for (let i = 1; i <= 8; i++) el.dispatchEvent(zeiger('pointermove', art, id, 10 + i * 5, 10 + i * 2, extra));
  el.dispatchEvent(zeiger(ende, art, id, 50, 26, extra));
}

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => setTimeout(() => f(0), 0) as unknown as number);
  vi.stubGlobal('cancelAnimationFrame', (n: number) => clearTimeout(n));
  el = document.createElement('div');
  document.body.append(el);
  geaendert.mockClear();
  flaeche = new Schreibflaeche(el, neuesBlatt(), { werkzeug: 'fueller', farbe: 'text', staerke: 3.5, radierer: 24 },
    { geaendert, zustand: () => {}, hinweis: () => {} }, { lesen: false, mausZeichnet: false });
});

afterEach(() => {
  flaeche.zerstoeren();
  el.remove();
  vi.unstubAllGlobals();
});

describe('Schreibfläche mit Zeigerereignissen', () => {
  it('der Stift zeichnet einen Strich mit allen Rohpunkten und meldet die Änderung', () => {
    strich('pen', 1);
    expect(flaeche.blatt.striche).toHaveLength(1);
    expect(flaeche.blatt.striche[0].punkte.length).toBeGreaterThanOrEqual(9);
    expect(el.querySelectorAll('.sf-tinte path')).toHaveLength(1);
    expect(geaendert).toHaveBeenCalledTimes(1);
  });

  it('Finger und Handballen zeichnen nicht', () => {
    strich('touch', 2, 'pointerup', { width: 10, height: 10 });
    strich('touch', 3, 'pointerup', { width: 70, height: 50 });
    expect(flaeche.blatt.striche).toHaveLength(0);
    expect(geaendert).not.toHaveBeenCalled();
  });

  it('pointercancel verwirft den Strich, auch den entstehenden Pfad', async () => {
    strich('pen', 4, 'pointercancel');
    await new Promise((r) => setTimeout(r, 5));
    expect(flaeche.blatt.striche).toHaveLength(0);
    expect(el.querySelector('.sf-live path')?.getAttribute('d') ?? '').toBe('');
    expect(geaendert).not.toHaveBeenCalled();
    strich('pen', 5);
    expect(flaeche.blatt.striche).toHaveLength(1);
  });
});

describe('Doppeltippen mit dem Stift', () => {
  // Vor jedem Doppeltippen hat der Stift geruht.
  let uhr = 1e13;
  const tippen = (x: number, pause: number): void => {
    let zeit = (uhr += 5000);
    for (const ort of [30, x]) {
      for (const typ of ['pointerdown', 'pointerup']) {
        const e = zeiger(typ, 'pen', 9, ort, 30);
        Object.defineProperty(e, 'timeStamp', { value: zeit });
        el.dispatchEvent(e);
        zeit += typ === 'pointerdown' ? 60 : pause;
      }
    }
  };
  const mitWechsel = (wechsel: () => boolean): void => {
    flaeche.zerstoeren();
    flaeche = new Schreibflaeche(el, neuesBlatt(), { werkzeug: 'fueller', farbe: 'text', staerke: 3.5, radierer: 24 },
      { geaendert, zustand: () => {}, hinweis: () => {}, radiererWechsel: wechsel }, { lesen: false, mausZeichnet: false });
  };

  it('wechselt das Werkzeug und lässt weder Punkte noch einen Schritt zurück', () => {
    const wechsel = vi.fn(() => true);
    mitWechsel(wechsel);
    strich('pen', 1);
    tippen(32, 120);
    expect(wechsel).toHaveBeenCalledTimes(1);
    expect(flaeche.blatt.striche).toHaveLength(1);
    flaeche.wiederholen();
    expect(flaeche.blatt.striche).toHaveLength(1);
  });

  it('lässt die Punkte eines Umlauts stehen, und abgeschaltet auch zwei Punkte aufeinander', () => {
    const wechsel = vi.fn(() => false);
    mitWechsel(wechsel);
    tippen(44, 120);
    expect(wechsel).not.toHaveBeenCalled();
    expect(flaeche.blatt.striche).toHaveLength(2);
    tippen(31, 120);
    expect(wechsel).toHaveBeenCalledTimes(1);
    expect(flaeche.blatt.striche).toHaveLength(4);
  });
});

describe('Gegenprüfung: Fläche', () => {
  it('ein Strich unter dem Stift wird übernommen, wenn die Seite vorher verlassen wird; das spätere Abheben bewirkt nichts', () => {
    el.dispatchEvent(zeiger('pointerdown', 'pen', 7, 10, 10));
    for (let i = 1; i <= 5; i++) el.dispatchEvent(zeiger('pointermove', 'pen', 7, 10 + i * 5, 12));
    flaeche.laufendAbschliessen();
    expect(flaeche.blatt.striche).toHaveLength(1);
    expect(flaeche.blatt.striche[0].punkte).toHaveLength(6);
    expect(geaendert).toHaveBeenCalledTimes(1);
    el.dispatchEvent(zeiger('pointerup', 'pen', 7, 40, 12));
    expect(flaeche.blatt.striche).toHaveLength(1);
    expect(geaendert).toHaveBeenCalledTimes(1);
  });

  it('verschiebt sich die Fläche mitten im Strich (Leiste klappt ein), liegen die Punkte trotzdem unter dem Stift', () => {
    let oben = 0;
    el.getBoundingClientRect = () => ({ left: 0, top: oben, right: 800, bottom: 600 + oben, width: 800, height: 600, x: 0, y: oben, toJSON: () => ({}) }) as DOMRect;
    el.dispatchEvent(zeiger('pointerdown', 'pen', 8, 100, 200));
    el.dispatchEvent(zeiger('pointermove', 'pen', 8, 110, 200));
    oben = -48;
    el.dispatchEvent(zeiger('pointermove', 'pen', 8, 120, 152));
    el.dispatchEvent(zeiger('pointerup', 'pen', 8, 120, 152));
    const ys = flaeche.blatt.striche[0].punkte.map((p) => p.y);
    expect(ys.every((y) => Math.abs(y - 200) < 0.01)).toBe(true);
  });

  it('fremde Elemente einer Datei (Skript, foreignObject, Ereignisse, Verweise ins Netz) erscheinen nie in der Ansicht', () => {
    const text = blattSchreiben(neuesBlatt())
      .replace('<g id="tinte" fill-rule="nonzero">', '<script>globalThis.boese = 1</script><image href="https://example.invalid/x.png" width="9" height="9"/>'
        + '<g id="tinte" fill-rule="nonzero"><foreignObject width="9" height="9"><div xmlns="http://www.w3.org/1999/xhtml" onclick="boese()">x</div></foreignObject>'
        + '<circle r="3" onload="globalThis.boese = 2"/><use href="https://example.invalid/s.svg#a"/>');
    const r = blattLesen(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    flaeche.blattSetzen(r.blatt);
    expect(el.querySelector('script, foreignObject, image, use, .sf-tinte circle')).toBeNull();
    const attribute = [...el.querySelectorAll('*')].flatMap((e) => [...e.attributes].map((a) => a.name));
    expect(attribute.some((a) => a.startsWith('on') || a.endsWith('href'))).toBe(false);
    expect((globalThis as { boese?: number }).boese).toBeUndefined();
    // In der Datei bleiben sie, wie sie waren.
    expect(blattSchreiben(r.blatt)).toContain('<script>globalThis.boese = 1</script>');
  });

  it('ein Farbname aus der Datei gelangt nur als geprüfter Name ins CSS', () => {
    const s = { ...flaecheStrich(), farbe: 'text);cursor:url(https://example.invalid/c.png);x:(' };
    flaeche.blattSetzen({ ...neuesBlatt(), striche: [s] });
    const stil = el.querySelector('.sf-tinte path')?.getAttribute('style') ?? '';
    expect(stil).toBe('fill:var(--kt-text, var(--kt-text))');
  });
});

describe('Gegenprüfung: feste Seite eines Hefts', () => {
  /** Fläche mit Maßen (jsdom hat kein Layout) und einer festen Seite im Format. */
  function festeFlaeche(breite: number, format: 'a5' | 'a4', lage: 'hoch' | 'quer' = 'hoch'): Schreibflaeche {
    flaeche.zerstoeren();
    Object.defineProperty(el, 'clientWidth', { configurable: true, value: breite });
    Object.defineProperty(el, 'clientHeight', { configurable: true, value: 900 });
    flaeche = new Schreibflaeche(el, seiteNeu(heftNeu({ format, lage, papier: papierAusDatei({ art: 'liniert' }) })), { werkzeug: 'fueller', farbe: 'text', staerke: 3.5, radierer: 24 },
      { geaendert, zustand: () => {}, hinweis: () => {} }, { lesen: false, mausZeichnet: false });
    return flaeche;
  }

  function zug(art: string, id: number, von: number, bis: number, y = 100): void {
    el.dispatchEvent(zeiger('pointerdown', art, id, von, y));
    for (let i = 1; i <= 10; i++) el.dispatchEvent(zeiger('pointermove', art, id, von + ((bis - von) * i) / 10, y));
    el.dispatchEvent(zeiger('pointerup', art, id, bis, y));
  }

  it('A4 am iPad mini öffnet in voller Breite, A5 im üblichen Maßstab', () => {
    expect(festeFlaeche(744, 'a4').zoom).toBeCloseTo(744 / 1135, 4);
    expect(festeFlaeche(744, 'a5').zoom).toBeCloseTo(744 / 800, 4);
    expect(festeFlaeche(1133, 'a4', 'quer').zoom).toBeCloseTo(1133 / 1605, 4);
    // Breiter als nötig: höchstens Zoom 1, die Seite liegt mittig auf dem Tisch.
    expect(festeFlaeche(1200, 'a5').zoom).toBe(1);
    flaeche.einpassen();
    expect(flaeche.zoom).toBe(1);
  });

  it('ein Strich, der neben der Seite beginnt und auf sie führt, bleibt ganz erhalten', () => {
    festeFlaeche(1200, 'a5');
    // Seite 800 breit, mittig: links 200 Pixel Tisch.
    zug('pen', 21, 150, 260);
    expect(flaeche.blatt.striche).toHaveLength(1);
    const xs = flaeche.blatt.striche[0].punkte.map((p) => p.x);
    expect(Math.min(...xs)).toBeCloseTo(-50, 1);
    expect(Math.max(...xs)).toBeCloseTo(60, 1);
    expect(geaendert).toHaveBeenCalledTimes(1);
  });

  it('ein Strich ganz auf dem Tisch entsteht nicht und hinterlässt keinen Pfad', async () => {
    festeFlaeche(1200, 'a5');
    zug('pen', 22, 20, 150);
    await new Promise((r) => setTimeout(r, 5));
    expect(flaeche.blatt.striche).toHaveLength(0);
    expect(el.querySelector('.sf-live path')?.getAttribute('d') ?? '').toBe('');
    expect(geaendert).not.toHaveBeenCalled();
  });

  it('der Radierer wirkt auf dem Tisch nicht, auf der Seite nimmt er auch einen Strich, der über den Rand ragt', () => {
    festeFlaeche(1200, 'a5');
    zug('pen', 23, 150, 260);
    expect(flaeche.blatt.striche).toHaveLength(1);
    flaeche.wahl.werkzeug = 'radierer';
    flaeche.werkzeugGesetzt();
    zug('pen', 24, 160, 195);
    expect(flaeche.blatt.striche).toHaveLength(1);
    zug('pen', 25, 205, 240);
    expect(flaeche.blatt.striche).toHaveLength(0);
  });
});

function flaecheStrich() {
  return { id: 's-a', werkzeug: 'fueller' as const, farbe: 'text', staerke: 3.5, beginn: 1, ohneDruck: false,
    punkte: [{ x: 10, y: 10, t: 0, druck: 0.5, azimut: 0, hoehe: 1.5 }, { x: 20, y: 12, t: 8, druck: 0.5, azimut: 0, hoehe: 1.5 }] };
}
