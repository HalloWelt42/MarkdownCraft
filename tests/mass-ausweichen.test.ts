/**
 * Längenangaben an Linien weichen aus, solange sie etwas überdecken, oder stehen, wo man sie von Hand hinzieht.
 */
import { describe, expect, it } from 'vitest';
import { blattLesen, blattSchreiben } from '../src/handschrift/format/svg';
import { griffAn, griffe, ziehen } from '../src/handschrift/formen/bearbeiten';
import { massAusweichen, massEcken, massFrei, massGrund, massLage, massNachbarnAusweichen, vieleckeTreffen } from '../src/handschrift/formen/mass';
import { formAus, type OffeneForm, type Ort } from '../src/handschrift/formen/modell';
import { neuesBlatt, type Strich } from '../src/handschrift/modell';
import { MM } from '../src/handschrift/papier/katalog';

const linie = (a: Ort, b: Ort, extra: Partial<OffeneForm> = {}): OffeneForm =>
  ({ ...(formAus({ art: 'linie', a, b, mass: true }, { farbe: 'text', staerke: 3, fuellung: false, beginn: 1 }) as OffeneForm), ...extra });
const leer = { formen: [], striche: [] };
const strich = (punkte: Ort[]): Strich => ({
  id: 's-1', werkzeug: 'fueller', farbe: 'text', staerke: 3, beginn: 1, ohneDruck: false,
  punkte: punkte.map((p, i) => ({ ...p, t: i, druck: 0.5, azimut: 0, hoehe: Math.PI / 2 })),
});

describe('Längenangabe weicht aus', () => {
  it('bleibt am Grundort über der Linie, wenn dort nichts liegt', () => {
    const f = linie({ x: 100, y: 300 }, { x: 100 + 40 * MM, y: 300 });
    expect(massFrei(f, leer)).toBe(true);
    expect(massAusweichen(f, leer).massVersatz).toBeUndefined();
    expect(massLage(f).ort.y).toBeLessThan(300);
  });

  it('zwei Linien dicht übereinander: die Angabe der unteren rückt aus der oberen Linie heraus', () => {
    const oben = linie({ x: 100, y: 300 }, { x: 100 + 40 * MM, y: 300 });
    const unten = linie({ x: 100, y: 300 + 3 * MM }, { x: 100 + 40 * MM, y: 300 + 3 * MM }, { id: 'f-unten' });
    const welt = { formen: [oben], striche: [] };
    expect(massFrei(unten, welt)).toBe(false);
    const gewichen = massAusweichen(unten, welt);
    expect(gewichen.massVersatz).toBeDefined();
    expect(massFrei(gewichen, welt)).toBe(true);
  });

  it('zwei gleich lange Linien nebeneinander mit gleicher Angabe: die zweite überdeckt die erste nicht', () => {
    const a = linie({ x: 100, y: 300 }, { x: 100 + 30 * MM, y: 300 });
    const b = linie({ x: 100, y: 300 + 6 * MM }, { x: 100 + 30 * MM, y: 300 + 6 * MM }, { id: 'f-b' });
    const gewichen = massAusweichen(b, { formen: [a], striche: [] });
    expect(vieleckeTreffen(massEcken(gewichen), massEcken(a))).toBe(false);
  });

  it('weicht auch einem Strich aus, der über ihr liegt', () => {
    const f = linie({ x: 100, y: 300 }, { x: 100 + 40 * MM, y: 300 });
    const quer = strich([{ x: 80, y: 300 - 2.5 * MM }, { x: 140 + 40 * MM, y: 300 - 2.5 * MM }]);
    const welt = { formen: [], striche: [quer] };
    expect(massFrei(f, welt)).toBe(false);
    expect(massFrei(massAusweichen(f, welt), welt)).toBe(true);
  });

  it('eine von Hand gesetzte Angabe bleibt, wo sie ist', () => {
    const oben = linie({ x: 100, y: 300 }, { x: 100 + 40 * MM, y: 300 });
    const hand = { entlang: 0, quer: massGrund(3).quer + 3 * MM, hand: true as const };
    const unten = linie({ x: 100, y: 300 + 3 * MM }, { x: 100 + 40 * MM, y: 300 + 3 * MM }, { id: 'f-unten', massVersatz: hand });
    expect(massAusweichen(unten, { formen: [oben], striche: [] }).massVersatz).toEqual(hand);
  });

  it('eine neue Linie über einer Angabe lässt diese ausweichen, die eigene steht frei', () => {
    const alt = linie({ x: 100, y: 300 }, { x: 100 + 40 * MM, y: 300 }, { id: 'f-alt' });
    const neu = linie({ x: 80, y: 300 - 2.5 * MM }, { x: 140 + 40 * MM, y: 300 - 2.5 * MM }, { id: 'f-neu' });
    const paare = massNachbarnAusweichen([neu], { formen: [alt], striche: [] });
    expect(paare).toHaveLength(1);
    expect(paare[0][0].id).toBe('f-alt');
    expect(massFrei(paare[0][1], { formen: [neu], striche: [] })).toBe(true);
  });

  it('Linien ohne Angabe und Angaben, die frei stehen, bleiben unberührt', () => {
    const fern = linie({ x: 100, y: 900 }, { x: 100 + 40 * MM, y: 900 }, { id: 'f-fern' });
    const neu = linie({ x: 100, y: 300 }, { x: 100 + 40 * MM, y: 300 }, { id: 'f-neu' });
    expect(massNachbarnAusweichen([neu], { formen: [fern], striche: [] })).toEqual([]);
  });
});

describe('Längenangabe von Hand', () => {
  it('die Linie hat einen Griff auf ihrer Angabe, gezogen steht sie dort und gilt als von Hand gesetzt', () => {
    const f = linie({ x: 100, y: 300 }, { x: 100 + 40 * MM, y: 300 });
    const g = griffe(f, 1).find((x) => x.id === 'mass');
    expect(griffAn(f, massLage(f).ort, 1, 10, () => false)).toBe('mass');
    expect(g).toBeDefined();
    const vorher = massLage(f).ort;
    const neu = ziehen(f, 'mass', g!.p, { x: g!.p.x + 30, y: g!.p.y + 50 }) as OffeneForm;
    expect(neu.massVersatz?.hand).toBe(true);
    const nachher = massLage(neu).ort;
    expect(nachher.x).toBeCloseTo(vorher.x + 30, 6);
    expect(nachher.y).toBeCloseTo(vorher.y + 50, 6);
    expect(neu.a).toEqual(f.a);
  });

  it('die Angabe folgt der Linie, wenn die Linie verschoben wird', () => {
    const f = linie({ x: 100, y: 300 }, { x: 100 + 40 * MM, y: 300 }, { massVersatz: { entlang: 20, quer: -30, hand: true } });
    const g = griffe(f, 1)[0];
    const neu = ziehen(f, 'schieben', g.p, { x: g.p.x + 15, y: g.p.y + 25 }) as OffeneForm;
    expect(massLage(neu).ort.x).toBeCloseTo(massLage(f).ort.x + 15, 6);
    expect(massLage(neu).ort.y).toBeCloseTo(massLage(f).ort.y + 25, 6);
  });

  it('die Lage steht als kt:mass-lage in der Datei und kommt genau so zurück', () => {
    const b = neuesBlatt();
    b.formen = [
      linie({ x: 100, y: 300 }, { x: 100 + 40 * MM, y: 300 }, { massVersatz: { entlang: 12.5, quer: -20, hand: true } }),
      linie({ x: 100, y: 500 }, { x: 100 + 40 * MM, y: 500 }, { id: 'f-2', massVersatz: { entlang: 0, quer: -15 } }),
    ];
    const text = blattSchreiben(b);
    expect(text).toContain('kt:mass-lage="12.5 -20 hand"');
    expect(text).toContain('kt:mass-lage="0 -15"');
    const r = blattLesen(text);
    if (!r.ok) throw new Error(r.grund);
    expect((r.blatt.formen[0] as OffeneForm).massVersatz).toEqual({ entlang: 12.5, quer: -20, hand: true });
    expect((r.blatt.formen[1] as OffeneForm).massVersatz).toEqual({ entlang: 0, quer: -15 });
    expect(blattSchreiben(r.blatt)).toBe(text);
  });
});
