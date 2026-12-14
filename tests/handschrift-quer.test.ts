/**
 *, Entscheidung "Quer gleiche Zeilenhöhe": Eingepasst bleibt der Maßstab beim Drehen gleich (kürzere
 * Bildschirmseite, höchstens Zoom 1). Seit (Seiten) liegt quer neben der Seite der Tisch, und das Blatt wird
 * beim Schreiben nicht mehr breiter; nur was ganz rechts neben dem Blatt beginnt (ältere Fassung), verbreitert es.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { blattLesen, blattSchreiben } from '../src/handschrift/format/svg';
import { neuesBlatt, type Strich } from '../src/handschrift/modell';
import { noetigeBreite } from '../src/handschrift/seiten';
import { befehlHinzu } from '../src/handschrift/verlauf';
import { VORGABEN } from '../src/handschrift/vorgaben';
import { handschriftZusammenfuehren } from '../src/handschrift/zusammenfuehren';
import { einpassMassstab, Schreibflaeche } from '../src/oberflaeche/schreibseite/flaeche';

function strichBis(x: number, id = `s-${x}`): Strich {
  return {
    id, werkzeug: 'fueller', farbe: 'text', staerke: 3.5, beginn: 0, ohneDruck: false,
    punkte: [{ x: x - 20, y: 100, t: 0, druck: 0.5, azimut: 0, hoehe: 1.5 }, { x, y: 110, t: 10, druck: 0.5, azimut: 0, hoehe: 1.5 }],
  };
}

describe('Maßstab beim Einpassen', () => {
  it('iPad mini hoch und quer gleich, nach der kürzeren Bildschirmseite', () => {
    const hoch = einpassMassstab(744, { width: 744, height: 1133 });
    expect(hoch).toBeCloseTo(0.93, 5);
    expect(einpassMassstab(1133, { width: 1133, height: 744 })).toBe(hoch);
    // iPadOS meldet den Bildschirm auch quer hochkant
    expect(einpassMassstab(1133, { width: 744, height: 1133 })).toBe(hoch);
  });

  it('schmale Fläche (geteilter Bildschirm, schmales Fenster) folgt der Fläche', () => {
    expect(einpassMassstab(500, { width: 744, height: 1133 })).toBeCloseTo(500 / 800, 5);
    expect(einpassMassstab(600, { width: 1920, height: 1080 })).toBeCloseTo(600 / 800, 5);
  });

  it('breites Fenster am Rechner und großes iPad höchstens Zoom 1', () => {
    expect(einpassMassstab(1900, { width: 1920, height: 1080 })).toBe(VORGABEN.ansicht.einpassenHoechstens);
    expect(einpassMassstab(1024, { width: 1024, height: 1366 })).toBe(1);
  });

  it('ohne Maße die Breite des Blatts', () => {
    expect(einpassMassstab(0, null)).toBe(1);
    expect(einpassMassstab(0, { width: 0, height: 0 })).toBe(1);
  });
});

describe('Breite des Blatts', () => {
  it('über den Rand geschrieben bleibt die Breite; nur was rechts neben dem Blatt beginnt, verbreitert es', () => {
    const b = neuesBlatt();
    expect(noetigeBreite(b, [strichBis(500)])).toBe(b.breite);
    expect(noetigeBreite(b, [strichBis(810)])).toBe(b.breite);
    expect(noetigeBreite(b, [strichBis(1150)])).toBe(1200);
    expect(noetigeBreite(b, [strichBis(99_999)])).toBe(VORGABEN.blatt.grenzen.breite.max);
    const befehl = befehlHinzu([strichBis(810)]);
    befehl.tun(b);
    expect(b.breite).toBe(VORGABEN.blatt.breite);
  });

  it('Lesen behält die Breite und lässt ein zu schmales Blatt wachsen, Zusammenführen nimmt die größere', () => {
    const b = { ...neuesBlatt(), breite: 1200 };
    befehlHinzu([strichBis(1150)]).tun(b);
    const text = blattSchreiben(b);
    const gelesen = blattLesen(text);
    expect(gelesen.ok && gelesen.blatt.breite).toBe(1200);
    const schmal = text.replace('"breite":1200', '"breite":800');
    const gewachsen = blattLesen(schmal);
    expect(gewachsen.ok && gewachsen.blatt.breite).toBe(1200);

    const basis = blattSchreiben(neuesBlatt());
    const fremd = neuesBlatt();
    befehlHinzu([strichBis(300, 'fremd')]).tun(fremd);
    const zusammen = handschriftZusammenfuehren(basis, text, blattSchreiben(fremd));
    const z = zusammen ? blattLesen(zusammen) : null;
    expect(z?.ok && z.blatt.breite).toBe(1200);
    expect(z?.ok && z.blatt.striche).toHaveLength(2);
  });
});

describe('Schreibfläche beim Drehen', () => {
  let el: HTMLDivElement;
  let flaeche: Schreibflaeche;
  const fenster = { breite: 744, hoehe: 1133 };

  function drehen(breite: number, hoehe: number): void {
    fenster.breite = breite;
    fenster.hoehe = hoehe;
    vi.stubGlobal('screen', { width: breite, height: hoehe });
    flaeche.groesseGeaendert();
  }

  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => setTimeout(() => f(0), 0) as unknown as number);
    vi.stubGlobal('cancelAnimationFrame', (n: number) => clearTimeout(n));
    vi.stubGlobal('screen', { width: 744, height: 1133 });
    fenster.breite = 744;
    fenster.hoehe = 1133;
    el = document.createElement('div');
    Object.defineProperty(el, 'clientWidth', { get: () => fenster.breite });
    Object.defineProperty(el, 'clientHeight', { get: () => fenster.hoehe - 60 });
    document.body.append(el);
    flaeche = new Schreibflaeche(el, neuesBlatt(), { werkzeug: 'fueller', farbe: 'text', staerke: 3.5, radierer: 24 },
      { geaendert: () => {}, zustand: () => {}, hinweis: () => {} }, { lesen: false, mausZeichnet: false });
  });

  afterEach(() => {
    flaeche.zerstoeren();
    el.remove();
    vi.unstubAllGlobals();
  });

  it('hoch und quer derselbe Zoom, quer steht die Seite in der Mitte auf dem Tisch', () => {
    const hoch = flaeche.zoom;
    expect(hoch).toBeCloseTo(744 / 800, 5);
    drehen(1133, 744);
    expect(flaeche.zoom).toBe(hoch);
    const blatt = el.querySelector('.sf-blatt') as HTMLDivElement;
    expect(parseFloat(blatt.style.width)).toBe(800);
    expect(el.querySelector('.sf-papier rect[kt\\:papier]')?.getAttribute('width')).toBe('800');
    const versatz = (1133 - 800 * hoch) / 2;
    expect((el.querySelector('.sf-welt') as HTMLDivElement).style.transform).toMatch(new RegExp(`translate\\(${Math.round(versatz)}(\\.\\d+)?px`));
    drehen(744, 1133);
    expect(flaeche.zoom).toBe(hoch);
    expect(parseFloat(blatt.style.width)).toBe(800);
  });

  it('quer neben der Seite auf dem Tisch geschrieben entsteht kein Strich, das Blatt bleibt so breit', () => {
    drehen(1133, 744);
    const zeiger = (typ: string, x: number) =>
      new PointerEvent(typ, { pointerType: 'pen', pointerId: 7, clientX: x, clientY: 200, pressure: 0.5, button: 0, buttons: typ === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true });
    el.dispatchEvent(zeiger('pointerdown', 1060));
    for (let x = 1065; x <= 1100; x += 5) el.dispatchEvent(zeiger('pointermove', x));
    el.dispatchEvent(zeiger('pointerup', 1100));
    expect(flaeche.blatt.striche).toHaveLength(0);
    expect(flaeche.blatt.breite).toBe(800);
  });
});
