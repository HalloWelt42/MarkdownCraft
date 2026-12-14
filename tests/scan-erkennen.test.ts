/**
 * Kamera der Scanmappe (Stufe B): Seite im Bild finden, entzerren, Falz einer Doppelseite, automatisches
 * Auslösen. Die Bilder sind gezeichnet: eine helle, schiefe Seite auf dunklem Grund.
 */
import { describe, expect, it } from 'vitest';
import { Ausloeser, AUSLOESEN } from '../src/scan/ausloeser';
import {
  abbilden, entzerrenRgba, falzFinden, homographie, seiteFinden, zielMassVon, type GrauBild, type Punkt, type Viereck,
} from '../src/scan/erkennen';

/** Ist p im konvexen Viereck v (Uhrzeigersinn)? */
function innen(v: Viereck, p: Punkt): boolean {
  for (let i = 0; i < 4; i++) {
    const a = v[i];
    const b = v[(i + 1) % 4];
    if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) < 0) return false;
  }
  return true;
}

/** Graubild 360 x 270 mit der Seite `v` (hell, mit dunklen Textzeilen) auf dunklem Grund. */
function bild(v: Viereck | null, grund = 60, seite = 225, breite = 360, hoehe = 270): GrauBild {
  const daten = new Uint8Array(breite * hoehe);
  for (let y = 0; y < hoehe; y++) {
    for (let x = 0; x < breite; x++) {
      let wert = grund + ((x * 7 + y * 13) % 9);
      if (v && innen(v, { x: x + 0.5, y: y + 0.5 })) wert = y % 9 < 2 && x % 40 > 6 ? 90 : seite;
      daten[y * breite + x] = wert;
    }
  }
  return { daten, breite, hoehe };
}

const SCHIEF: Viereck = [{ x: 92, y: 40 }, { x: 268, y: 28 }, { x: 284, y: 240 }, { x: 100, y: 252 }];

describe('Seite finden', () => {
  it('findet die Ecken einer schiefen Seite auf wenige Pixel genau', () => {
    const f = seiteFinden(bild(SCHIEF));
    expect(f).not.toBeNull();
    f?.ecken.forEach((p, i) => {
      expect(Math.abs(p.x - SCHIEF[i].x)).toBeLessThan(6);
      expect(Math.abs(p.y - SCHIEF[i].y)).toBeLessThan(6);
    });
    expect(f?.anteil).toBeGreaterThan(0.3);
  });

  it('meldet nichts ohne Seite, bei zu wenig Kontrast und bei einem kleinen Fleck', () => {
    expect(seiteFinden(bild(null))).toBeNull();
    expect(seiteFinden(bild(SCHIEF, 150, 165))).toBeNull();
    expect(seiteFinden(bild([{ x: 10, y: 10 }, { x: 60, y: 10 }, { x: 60, y: 50 }, { x: 10, y: 50 }]))).toBeNull();
  });
});

describe('Geraderücken', () => {
  it('die Homographie bildet die vier Ecken genau ab', () => {
    const rechteck: Punkt[] = [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 280 }, { x: 0, y: 280 }];
    const h = homographie(rechteck, SCHIEF);
    expect(h).not.toBeNull();
    rechteck.forEach((p, i) => {
      const q = abbilden(h as number[], p);
      expect(q.x).toBeCloseTo(SCHIEF[i].x, 6);
      expect(q.y).toBeCloseTo(SCHIEF[i].y, 6);
    });
  });

  it('das Maß der geraden Seite ist das Mittel der Kanten', () => {
    const m = zielMassVon([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 110, y: 200 }, { x: -10, y: 200 }]);
    expect(m.breite).toBeCloseTo(110, 6);
    expect(m.hoehe).toBeCloseTo((Math.hypot(10, 200) * 2) / 2, 6);
  });

  it('eine entzerrte Seite ist innen ganz Seite, ohne Grund', () => {
    const g = bild(SCHIEF);
    const rgba = new Uint8ClampedArray(g.daten.length * 4);
    g.daten.forEach((v, i) => rgba.set([v, v, v, 255], i * 4));
    const aus = entzerrenRgba({ daten: rgba, breite: g.breite, hoehe: g.hoehe }, SCHIEF, 120, 160);
    let dunkelerGrund = 0;
    for (let y = 4; y < 156; y++) for (let x = 4; x < 116; x++) if (aus[(y * 120 + x) * 4] < 75) dunkelerGrund++;
    expect(dunkelerGrund).toBe(0);
  });
});

describe('Doppelseite', () => {
  it('findet den dunklen Falz nahe der Mitte, sonst die Mitte', () => {
    const spalten = Array.from({ length: 200 }, (_, i) => (Math.abs(i - 108) < 3 ? 140 : 230));
    expect(Math.abs(falzFinden(spalten) - 108)).toBeLessThanOrEqual(2);
    expect(falzFinden(new Array(200).fill(230))).toBe(100);
    // Ein dunkler Rand außen ist kein Falz.
    expect(falzFinden(Array.from({ length: 200 }, (_, i) => (i < 10 ? 100 : 230)))).toBe(100);
  });
});

describe('Automatisch auslösen', () => {
  it('löst aus, wenn die Seite still liegt, und erst nach dem Umblättern wieder', () => {
    const a = new Ausloeser();
    const g = bild(SCHIEF);
    const f = seiteFinden(g);
    let t = 0;
    expect(a.bild(f, g, t, true)).toBe('halten');
    t += AUSLOESEN.stillMs / 2;
    expect(a.bild(f, g, t, true)).toBe('halten');
    t += AUSLOESEN.stillMs;
    expect(a.bild(f, g, t, true)).toBe('ausloesen');
    a.ausgeloest(g);
    t += 2000;
    expect(a.bild(f, g, t, true)).toBe('umblaettern');
    // Fast dasselbe Bild (die Hand zittert) zählt nicht als neue Seite.
    const neu: Viereck = [{ x: 80, y: 36 }, { x: 260, y: 30 }, { x: 270, y: 246 }, { x: 86, y: 250 }];
    const g2 = bild(neu);
    const f2 = seiteFinden(g2);
    expect(a.bild(f2, g2, t, true)).toBe('umblaettern');
    // Beim Umblättern verdeckt die Hand die Seite: kurz keine Seite, dann die neue.
    t += 300;
    expect(a.bild(null, bild(null), t, true)).toBe('suchen');
    t += 300;
    expect(a.bild(f2, g2, t, true)).toBe('halten');
    t += 100;
    expect(a.bild(f2, g2, t, true)).toBe('halten');
    t += AUSLOESEN.stillMs;
    expect(a.bild(f2, g2, t, true)).toBe('ausloesen');
  });

  it('ohne Automatik nie, und ohne Seite wird gesucht', () => {
    const a = new Ausloeser();
    const g = bild(SCHIEF);
    const f = seiteFinden(g);
    for (let t = 0; t < 5000; t += 500) expect(a.bild(f, g, t, false)).not.toBe('ausloesen');
    expect(a.bild(null, bild(null), 6000, true)).toBe('suchen');
  });
});
