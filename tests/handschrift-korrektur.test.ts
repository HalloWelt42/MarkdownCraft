/** Korrekturgesten mit dem Stift über erkannten Wörtern: Form und Lage entscheiden, alles andere ist Schrift. */
import { describe, expect, it } from 'vitest';
import { formVon, gesteErkennen, imUmriss, type Punkt, type ZielWort } from '../src/handschrift/korrektur/gesten';

// Zwei Wörter in einer Zeile: "Hallo" (100 bis 300) und "Welt" (340 bis 500), je 60 hoch ab y = 100.
const WOERTER: ZielWort[] = [
  { id: 'a', gruppe: 'x', zeile: 0, rahmen: { x: 100, y: 100, breite: 200, hoehe: 60 } },
  { id: 'b', gruppe: 'x', zeile: 0, rahmen: { x: 340, y: 100, breite: 160, hoehe: 60 } },
];

function linie(von: Punkt, bis: Punkt, schritte = 20): Punkt[] {
  return Array.from({ length: schritte + 1 }, (_, i) => ({ x: von.x + ((bis.x - von.x) * i) / schritte, y: von.y + ((bis.y - von.y) * i) / schritte }));
}

function kreis(mx: number, my: number, rx: number, ry: number, n = 40): Punkt[] {
  return Array.from({ length: n + 1 }, (_, i) => ({ x: mx + rx * Math.cos((2 * Math.PI * i) / n), y: my + ry * Math.sin((2 * Math.PI * i) / n) }));
}

function zickzack(x0: number, x1: number, y0: number, y1: number, wenden: number): Punkt[] {
  const punkte: Punkt[] = [];
  for (let i = 0; i <= wenden; i++) punkte.push(...linie({ x: i % 2 ? x1 : x0, y: y0 + ((y1 - y0) * i) / wenden }, { x: i % 2 ? x0 : x1, y: y0 + ((y1 - y0) * (i + 1)) / wenden }, 6));
  return punkte;
}

describe('Form eines Strichs', () => {
  it('zählt Richtungswechsel, Zittern nicht', () => {
    expect(formVon(zickzack(0, 100, 0, 40, 5)).wenden).toBeGreaterThanOrEqual(4);
    const zittern = linie({ x: 0, y: 0 }, { x: 100, y: 0 }).map((p, i) => ({ x: p.x + (i % 2 ? 1.5 : -1.5), y: p.y }));
    expect(formVon(zittern).wenden).toBe(0);
  });

  it('Punkt im Umriss', () => {
    const k = kreis(0, 0, 10, 10);
    expect(imUmriss(k, { x: 0, y: 0 })).toBe(true);
    expect(imUmriss(k, { x: 20, y: 0 })).toBe(false);
  });
});

describe('Gesten', () => {
  it('ohne Wörter ist alles Schrift', () => {
    expect(gesteErkennen(zickzack(100, 300, 110, 150, 6), 400, [])).toEqual({ art: 'schreiben' });
  });

  it('Durchkritzeln löscht das getroffene Wort', () => {
    expect(gesteErkennen(zickzack(110, 290, 110, 150, 6), 600, WOERTER)).toEqual({ art: 'loeschen', woerter: ['a'] });
    expect(gesteErkennen(zickzack(110, 490, 110, 150, 8), 900, WOERTER)).toEqual({ art: 'loeschen', woerter: ['a', 'b'] });
  });

  it('Einkreisen wählt aus', () => {
    expect(gesteErkennen(kreis(420, 130, 110, 60), 700, WOERTER)).toEqual({ art: 'auswaehlen', woerter: ['b'] });
    expect(gesteErkennen(kreis(300, 130, 240, 70), 900, WOERTER)).toEqual({ art: 'auswaehlen', woerter: ['a', 'b'] });
  });

  it('senkrechter Strich durch ein Wort trennt, in der Lücke verbindet', () => {
    const trennen = gesteErkennen(linie({ x: 200, y: 85 }, { x: 202, y: 175 }), 200, WOERTER);
    expect(trennen.art).toBe('trennen');
    if (trennen.art === 'trennen') expect(trennen.anteil).toBeCloseTo(0.505, 2);
    expect(gesteErkennen(linie({ x: 320, y: 90 }, { x: 321, y: 170 }), 200, WOERTER)).toEqual({ art: 'verbinden', links: 'a', rechts: 'b' });
  });

  it('senkrechter Strich am Rand eines Worts oder in fremden Zeilen ist Schrift', () => {
    expect(gesteErkennen(linie({ x: 600, y: 90 }, { x: 600, y: 170 }), 200, WOERTER)).toEqual({ art: 'schreiben' });
    const anderesZeile: ZielWort[] = [WOERTER[0], { ...WOERTER[1], zeile: 1 }];
    expect(gesteErkennen(linie({ x: 320, y: 90 }, { x: 321, y: 170 }), 200, anderesZeile)).toEqual({ art: 'schreiben' });
  });

  it('Antippen eines Worts öffnet die Kandidaten, daneben ist es ein Punkt', () => {
    expect(gesteErkennen([{ x: 150, y: 120 }, { x: 151, y: 121 }], 80, WOERTER)).toEqual({ art: 'tippen', wort: 'a' });
    expect(gesteErkennen([{ x: 600, y: 120 }, { x: 601, y: 121 }], 80, WOERTER)).toEqual({ art: 'schreiben' });
  });

  it('Schrift über einem Wort schreibt es neu, Schrift daneben bleibt Schrift', () => {
    const buchstabe = [...linie({ x: 150, y: 150 }, { x: 170, y: 110 }, 8), ...linie({ x: 170, y: 110 }, { x: 190, y: 150 }, 8)];
    expect(gesteErkennen(buchstabe, 300, WOERTER)).toEqual({ art: 'ueberschreiben', wort: 'a' });
    const daneben = buchstabe.map((p) => ({ x: p.x + 500, y: p.y }));
    expect(gesteErkennen(daneben, 300, WOERTER)).toEqual({ art: 'schreiben' });
  });
});
