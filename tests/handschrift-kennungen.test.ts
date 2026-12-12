/**
 *, Stufe 7: Striche und Formen gelten über ihre Kennung als dieselben (Radierer, Lasso, Verlauf, Zusammenführen
 * zweier Geräte). Eine Datei von außen kann Striche ohne Kennung oder mit derselben Kennung tragen (fremdes Programm,
 * von Hand kopierte Zeile). Dann bekommt beim Lesen jeder eine eigene, aus seinem Inhalt abgeleitete Kennung, auf jedem
 * Gerät dieselbe. Sonst verschob das Lasso um einen Strich alle mit derselben Kennung, und nach Rückgängig war einer
 * davon für immer weg; beim Zusammenführen kam ein radierter Strich zurück.
 */
import { describe, expect, it } from 'vitest';
import { gewaehlteStriche, imLassoGewaehlt, verschiebenPaare } from '../src/handschrift/auswahl';
import { blattLesen, blattSchreiben } from '../src/handschrift/format/svg';
import { formAus, type Form } from '../src/handschrift/formen/modell';
import { neuesBlatt, type Blatt, type Strich } from '../src/handschrift/modell';
import { befehlEntfernen, befehlErsetzen, Verlauf } from '../src/handschrift/verlauf';
import { handschriftZusammenfuehren } from '../src/handschrift/zusammenfuehren';

const strich = (id: string, y: number, x = 10): Strich => ({
  id, werkzeug: 'fueller', farbe: 'text', staerke: 4, beginn: 0, ohneDruck: false,
  punkte: [{ x, y, t: 0, druck: 0.5, azimut: 0, hoehe: 1 }, { x: x + 50, y, t: 8, druck: 0.5, azimut: 0, hoehe: 1 }],
});

const rechteck = (id: string, cx: number): Form => ({
  ...formAus({ art: 'rechteck', kasten: { cx, cy: 200, breite: 80, hoehe: 40, drehung: 0 }, fuellung: false }, { farbe: 'farbe-blau', staerke: 3.5, fuellung: false, beginn: 1 }),
  id,
});

function gelesen(text: string): Blatt {
  const r = blattLesen(text);
  if (!r.ok) throw new Error(`unlesbar: ${r.grund}`);
  return r.blatt;
}

/** Datei, wie ein fremdes Programm sie schreiben könnte: die Striche ohne `id`. */
const ohneKennungen = (striche: Strich[]): string => blattSchreiben({ ...neuesBlatt(), striche }).replace(/<path id="[^"]*" /g, '<path ');

const hoehen = (b: Blatt): number[] => b.striche.map((s) => s.punkte[0].y);

describe('Striche ohne oder mit doppelter Kennung', () => {
  it('gleiche Kennung: das Lasso um einen Strich verschiebt nur ihn, Rückgängig bringt beide zurück', () => {
    const b = gelesen(blattSchreiben({ ...neuesBlatt(), striche: [strich('s-1', 100), strich('s-1', 400)] }));
    const v = new Verlauf();
    const gewaehlt = imLassoGewaehlt(b.striche, [{ x: 0, y: 80 }, { x: 100, y: 80 }, { x: 100, y: 120 }, { x: 0, y: 120 }]);
    v.ausfuehren(b, befehlErsetzen(verschiebenPaare(gewaehlteStriche(b, new Set(gewaehlt)), 0, 50)));
    expect(hoehen(b)).toEqual([150, 400]);
    v.rueckgaengig(b);
    expect(hoehen(b)).toEqual([100, 400]);
  });

  it('ohne Kennung: der Radierer nimmt nur den getroffenen Strich', () => {
    const b = gelesen(ohneKennungen([strich('', 100), strich('', 200), strich('', 300)]));
    new Verlauf().ausfuehren(b, befehlEntfernen([b.striche[1].id]));
    expect(hoehen(b)).toEqual([100, 300]);
  });

  it('jeder Strich hat eine eigene Kennung, bei jedem Lesen dieselbe, und sie bleibt beim Schreiben', () => {
    const text = ohneKennungen([strich('', 100), strich('', 200), strich('', 200)]);
    const eins = gelesen(text).striche.map((s) => s.id);
    expect(new Set(eins).size).toBe(3);
    expect(eins.every((id) => id.startsWith('s-'))).toBe(true);
    expect(gelesen(text).striche.map((s) => s.id)).toEqual(eins);
    expect(gelesen(blattSchreiben(gelesen(text))).striche.map((s) => s.id)).toEqual(eins);
  });

  it('eine vorhandene Kennung behält ihr Strich, nur der zweite mit derselben bekommt eine neue', () => {
    const b = gelesen(blattSchreiben({ ...neuesBlatt(), striche: [strich('s-a', 100), strich('s-b', 200), strich('s-a', 300)] }));
    expect(b.striche.map((s) => s.id).slice(0, 2)).toEqual(['s-a', 's-b']);
    expect(new Set(b.striche.map((s) => s.id)).size).toBe(3);
  });

  it('Zusammenführen mit einer fremden Datei ohne Kennungen: Radiertes bleibt weg, Neues kommt dazu', () => {
    const basis = ohneKennungen([strich('', 100), strich('', 200)]);
    // Hier gelesen, der zweite Strich radiert und gespeichert (mit den Kennungen dieses Geräts).
    const hier = gelesen(basis);
    const eigen = blattSchreiben({ ...hier, striche: [hier.striche[0]] });
    // Das fremde Programm hängt einen Strich an, wieder ohne Kennungen.
    const fremd = ohneKennungen([strich('', 100), strich('', 200), strich('', 300)]);
    const zusammen = handschriftZusammenfuehren(basis, eigen, fremd);
    expect(hoehen(gelesen(zusammen ?? ''))).toEqual([100, 300]);
  });

  it('Formen mit derselben Kennung bekommen beim Lesen je eine eigene', () => {
    const b = gelesen(blattSchreiben({ ...neuesBlatt(), formen: [rechteck('f-1', 200), rechteck('f-1', 500)] }));
    expect(b.formen[0].id).toBe('f-1');
    expect(new Set(b.formen.map((f) => f.id)).size).toBe(2);
    expect(gelesen(blattSchreiben(b)).formen.map((f) => f.id)).toEqual(b.formen.map((f) => f.id));
  });
});
