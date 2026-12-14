/**
 * Lineal und Geodreieck (Stufe 2): Rechnung der Hilfe, Anlage eines Strichs an der Kante, Raster der Länge
 * und Bedienung mit den Fingern. Die Weiterleitung der Finger in den Gesten steht am Ende.
 */
import { describe, expect, it } from 'vitest';
import { Gesten, type Absichten, type Zeiger } from '../src/handschrift/eingabe/gesten';
import { blattLesen, blattSchreiben } from '../src/handschrift/format/svg';
import { formRahmen } from '../src/handschrift/formen/geometrie';
import { massLage, massZentimeter } from '../src/handschrift/formen/mass';
import { formAus, type Ort } from '../src/handschrift/formen/modell';
import { neuesBlatt } from '../src/handschrift/modell';
import { MM } from '../src/handschrift/papier/katalog';
import { formDaten } from '../src/handschrift/zeichnen/daten';
import { sichtbareBreite } from '../src/handschrift/geometrie';
import {
  anfangsLage, anlageFuer, aufMarke, endLagen, gedreht, gerastet, HilfeBedienung, kanten, lageAuf, punktAuf, schnittLagen,
  streckenVereint, LINEAL_NULL, masse, mitte, trifft, type Anlage, type HilfeLage, type Rasten,
} from '../src/handschrift/zeichenhilfe';

const BREITE = 768;
const lineal = (x = 100, y = 300, winkel = 0): HilfeLage => ({ art: 'lineal', x, y, winkel, rastet: true });
/** Wo ein Strich an der Kante liegt, der beim Ort p ist. */
const anDerKante = (a: Anlage, p: { x: number; y: number }) => punktAuf(a, lageAuf(a.kante, p));
const nah = (a: { x: number; y: number }, b: { x: number; y: number }, genau = 6) => {
  expect(a.x).toBeCloseTo(b.x, genau);
  expect(a.y).toBeCloseTo(b.y, genau);
};

describe('Winkel einrasten', () => {
  it('rastet frei auf Zehntelgrad, sonst auf ganze Grad oder 15 Grad, nur in der Nähe', () => {
    expect(gerastet(12.34, 'frei').winkel).toBeCloseTo(12.3, 6);
    expect(gerastet(12.34, 'grad')).toEqual({ winkel: 12, rastet: true });
    expect(gerastet(44, 'typisch')).toEqual({ winkel: 45, rastet: true });
    expect(gerastet(38, 'typisch').rastet).toBe(false);
  });
});

describe('Form der Hilfe', () => {
  it('das Lineal hat zwei Kanten, das Geodreieck nur die Zeichenkante', () => {
    expect(kanten(lineal(), BREITE)).toHaveLength(2);
    expect(kanten(anfangsLage('geodreieck', BREITE, 1000), BREITE)).toHaveLength(1);
  });

  it('trifft nur Punkte auf dem Körper', () => {
    const { laenge, tiefe } = masse('lineal', BREITE);
    expect(trifft(lineal(), BREITE, { x: 100 + laenge / 2, y: 300 + tiefe / 2 })).toBe(true);
    expect(trifft(lineal(), BREITE, { x: 90, y: 300 })).toBe(false);
    expect(trifft(lineal(), BREITE, { x: 200, y: 300 + tiefe + 2 })).toBe(false);
  });

  it('dreht um die Mitte, die Mitte bleibt stehen', () => {
    const vorher = mitte(lineal(), BREITE);
    nah(mitte(gedreht(lineal(), BREITE, 37, false), BREITE), vorher);
    const geo = anfangsLage('geodreieck', BREITE, 1000);
    nah(mitte(gedreht(geo, BREITE, -60, true), BREITE), mitte(geo, BREITE));
  });
});

describe('Strich an der Kante', () => {
  it('liegt immer außen an der Kante, auch wenn der Stift auf dem Lineal aufsetzt', () => {
    const aufDemLineal = anlageFuer(lineal(), BREITE, { x: 200, y: 306 }, 2)!;
    expect(aufDemLineal.seite).toBe(-1);
    nah(anDerKante(aufDemLineal, { x: 260, y: 310 }), { x: 260, y: 297 });
    const geo = anfangsLage('geodreieck', BREITE, 1000);
    const k = kanten(geo, BREITE)[0];
    const innen = anlageFuer(geo, BREITE, { x: k.x + 100 * k.dx - 5 * k.dy, y: k.y + 100 * k.dy + 5 * k.dx }, 2)!;
    const p = anDerKante(innen, { x: k.x + 100 * k.dx, y: k.y + 100 * k.dy });
    expect(trifft(geo, BREITE, p)).toBe(false);
  });

  it('liegt um die halbe Strichbreite neben der Kante, auf der Seite, wo er beginnt', () => {
    const oben = anlageFuer(lineal(), BREITE, { x: 200, y: 290 }, 2)!;
    expect(oben.seite).toBe(-1);
    nah(anDerKante(oben, { x: 260, y: 270 }), { x: 260, y: 297 });
    const { tiefe } = masse('lineal', BREITE);
    const unten = anlageFuer(lineal(), BREITE, { x: 200, y: 300 + tiefe + 5 }, 2)!;
    expect(unten.seite).toBe(1);
    nah(anDerKante(unten, { x: 210, y: 800 }), { x: 210, y: 300 + tiefe + 3 });
  });

  it('beginnt er zu weit weg, gibt es keine Anlage', () => {
    expect(anlageFuer(lineal(), BREITE, { x: 200, y: 200 }, 2)).toBeNull();
  });

  it('bleibt auch gedreht schnurgerade', () => {
    const h = lineal(100, 300, 30);
    const k = kanten(h, BREITE)[0];
    const start = { x: k.x + 50 * k.dx, y: k.y + 50 * k.dy };
    const a = anlageFuer(h, BREITE, start, 1)!;
    const punkte = [0, 40, 90, 160].map((t, i) => anDerKante(a, { x: start.x + t * k.dx + (i % 2 ? 9 : -7), y: start.y + t * k.dy }));
    for (const p of punkte) {
      const quer = (p.x - k.x) * -k.dy + (p.y - k.y) * k.dx;
      expect(Math.abs(quer)).toBeCloseTo(2, 6);
    }
  });
});

describe('Raster der Länge', () => {
  const MM = 4;
  const anlage = (raster: 'frei' | 'mm' | 'cm') => anlageFuer(lineal(), BREITE, { x: 150, y: 298 }, 1, { raster, mmPx: MM })!;

  it('frei ändert nichts, mm und cm rasten auf Marken ab der Null der Skala', () => {
    expect(aufMarke(anlage('frei'), 51.3)).toBe(51.3);
    expect(aufMarke(anlage('mm'), LINEAL_NULL + 13.1)).toBeCloseTo(LINEAL_NULL + 12, 6);
    expect(aufMarke(anlage('cm'), LINEAL_NULL + 61)).toBeCloseTo(LINEAL_NULL + 80, 6);
    expect(aufMarke(anlage('cm'), LINEAL_NULL + 59)).toBeCloseTo(LINEAL_NULL + 40, 6);
  });
});

describe('Ankern an Schnittpunkten', () => {
  const MM = 4;
  it('findet, wo Linien die Kante kreuzen, auch schräg und über mehrere Linien', () => {
    const k = kanten(lineal(), BREITE)[0];
    const lagen = schnittLagen(k, [
      [{ x: 150, y: 200 }, { x: 150, y: 400 }],
      [{ x: 300, y: 250 }, { x: 340, y: 350 }],
      [{ x: 500, y: 100 }, { x: 520, y: 200 }],
    ]);
    expect(lagen).toHaveLength(2);
    expect(lagen[0]).toBeCloseTo(50, 6);
    expect(lagen[1]).toBeCloseTo(220, 6);
  });

  it('ein naher Schnittpunkt geht vor der Marke, ein ferner nicht', () => {
    const a = { ...anlageFuer(lineal(), BREITE, { x: 150, y: 298 }, 1, { raster: 'cm', mmPx: MM })!, anker: [57.5] };
    expect(aufMarke(a, 60)).toBe(57.5);
    expect(aufMarke(a, 85)).toBeCloseTo(LINEAL_NULL + 80, 6);
  });

  it('ankert auch ohne Raster der Länge', () => {
    const a = { ...anlageFuer(lineal(), BREITE, { x: 150, y: 298 }, 1)!, anker: [57.5] };
    expect(aufMarke(a, 60)).toBe(57.5);
    expect(aufMarke(a, 130)).toBe(130);
  });

  it('Enden vorhandener Linien auf der Bahn des Strichs sind Ankerpunkte, daneben nicht', () => {
    const a = anlageFuer(lineal(), BREITE, { x: 150, y: 298 }, 2)!;
    const bahn = punktAuf(a, 0).y;
    const lagen = endLagen(a, [
      [{ x: 120, y: bahn }, { x: 180, y: bahn + 1 }],
      [{ x: 300, y: bahn + 20 }, { x: 360, y: bahn + 20 }],
    ]);
    expect(lagen).toHaveLength(2);
    expect(lagen[0]).toBeCloseTo(20, 6);
    expect(lagen[1]).toBeCloseTo(80, 6);
  });
});

describe('Linien wachsen zusammen', () => {
  const s = (ax: number, ay: number, bx: number, by: number) => ({ a: { x: ax, y: ay }, b: { x: bx, y: by } });

  it('eine anschließende Linie in derselben Richtung verlängert die alte', () => {
    const v = streckenVereint(s(0, 0, 100, 0), s(100, 0.5, 160, 0.5), 2)!;
    nah(v.a, { x: 0, y: 0 });
    nah(v.b, { x: 160, y: 0 });
  });

  it('auch nach vorn und über die alte hinweg; die Richtung der alten bleibt', () => {
    const v = streckenVereint(s(50, 0, 100, 0), s(120, 0, 20, 0), 2)!;
    nah(v.a, { x: 20, y: 0 });
    nah(v.b, { x: 120, y: 0 });
  });

  it('schräg gezogene Linien wachsen genauso', () => {
    const d = Math.SQRT1_2;
    const v = streckenVereint(s(0, 0, 100 * d, 100 * d), s(100 * d, 100 * d, 150 * d, 150 * d), 2)!;
    nah(v.b, { x: 150 * d, y: 150 * d });
  });

  it('daneben, mit Lücke oder quer dazu wächst nichts', () => {
    expect(streckenVereint(s(0, 0, 100, 0), s(100, 5, 160, 5), 2)).toBeNull();
    expect(streckenVereint(s(0, 0, 100, 0), s(110, 0, 160, 0), 2)).toBeNull();
    expect(streckenVereint(s(0, 0, 100, 0), s(100, 0, 100, 60), 2)).toBeNull();
  });
});

describe('Breite einer Linie am Lineal', () => {
  it('ist die Breite, die der Stift zeichnet: der Kugelschreiber fast seine Stärke, der Füller schmaler', () => {
    const kugel = sichtbareBreite({ werkzeug: 'kugelschreiber', staerke: 4, ohneDruck: false }, { dx: 1, dy: 0 }, 0.5);
    const fueller = sichtbareBreite({ werkzeug: 'fueller', staerke: 4, ohneDruck: false }, { dx: 1, dy: 0 }, 0.5);
    expect(kugel).toBeGreaterThan(2.5);
    expect(kugel).toBeLessThanOrEqual(4.01);
    expect(fueller).toBeGreaterThan(0.5);
    expect(fueller).toBeLessThanOrEqual(4.01);
  });

  it('bei der Breitfeder hängt sie von der Richtung ab', () => {
    const stil = { werkzeug: 'breitfeder' as const, staerke: 12, ohneDruck: false, winkel: 0 };
    const laengs = sichtbareBreite(stil, { dx: 1, dy: 0 }, 0.5);
    const quer = sichtbareBreite(stil, { dx: 0, dy: 1 }, 0.5);
    expect(quer).toBeGreaterThan(laengs * 3);
  });
});

describe('Bedienung mit den Fingern', () => {
  function bedienung(start: HilfeLage, rasten: Rasten = 'grad') {
    const zustand = { lage: start as HilfeLage | null };
    const b = new HilfeBedienung({ lage: () => zustand.lage, setzen: (h) => (zustand.lage = h), rasten: () => rasten, breite: () => BREITE });
    return { b, zustand };
  }

  it('ein Finger verschiebt, daneben greift er nicht', () => {
    const { b, zustand } = bedienung(lineal());
    expect(b.runter(1, { x: 50, y: 50 })).toBe(false);
    expect(b.runter(1, { x: 200, y: 320 })).toBe(true);
    b.bewegt(1, { x: 240, y: 350 });
    b.hoch(1);
    expect(zustand.lage).toMatchObject({ x: 140, y: 330, winkel: 0 });
  });

  it('zwei Finger drehen um die Mitte und rasten ein', () => {
    const { b, zustand } = bedienung(lineal());
    const m = mitte(lineal(), BREITE);
    b.runter(1, { x: m.x - 100, y: m.y });
    b.runter(2, { x: m.x + 100, y: m.y });
    const w = (31.2 * Math.PI) / 180;
    b.bewegt(2, { x: m.x + 100 * Math.cos(w) - 100 + 100, y: m.y + 100 * Math.sin(w) });
    b.bewegt(1, { x: m.x - 100 * Math.cos(w), y: m.y - 100 * Math.sin(w) });
    expect(zustand.lage!.winkel).toBe(31);
    expect(zustand.lage!.rastet).toBe(true);
    nah(mitte(zustand.lage!, BREITE), m, 0);
  });
});

describe('Gesten geben Finger an die Hilfe', () => {
  type Aufruf = [string, ...unknown[]];
  /** Die Hilfe liegt zwischen y 300 und 364; dort greift ein Finger sie, ein zweiter darf überall dazukommen (wie in der App). */
  function aufbau() {
    const aufrufe: Aufruf[] = [];
    let gehalten = 0;
    const absicht = new Proxy({} as Absichten, {
      get: (_z, name: string) => {
        if (name === 'greifen') return () => false;
        if (name === 'hilfeGreifen') {
          return (z: Zeiger) => {
            aufrufe.push(['hilfeGreifen', z.id]);
            const nimmt = gehalten > 0 || (z.y >= 300 && z.y <= 364);
            if (nimmt) gehalten++;
            return nimmt;
          };
        }
        return (...args: unknown[]) => aufrufe.push([name, ...args]);
      },
    });
    const gesten = new Gesten(absicht, { lesen: false, mausZeichnet: false });
    return { gesten, namen: () => aufrufe.map((a) => a[0]) };
  }
  let zeit = 1;
  const z = (art: Zeiger['art'], id: number, x: number, y: number): Zeiger =>
    ({ id, art, x, y, zeit: (zeit += 10), breite: art === 'finger' ? 12 : 1, hoehe: art === 'finger' ? 12 : 1, knopf: 0 });

  it('der Stift zeichnet auch über dem Lineal und bewegt es nie', () => {
    const { gesten, namen } = aufbau();
    gesten.runter(z('stift', 1, 200, 320));
    gesten.bewegt(z('stift', 1, 260, 330));
    gesten.hoch(z('stift', 1, 260, 330));
    expect(namen()).toContain('strichBeginn');
    expect(namen()).not.toContain('hilfeGreifen');
    expect(namen()).not.toContain('hilfeWeiter');
  });

  it('ein Finger auf dem Lineal verschiebt es und rollt das Blatt nicht', () => {
    const { gesten, namen } = aufbau();
    gesten.runter(z('finger', 5, 200, 320));
    gesten.bewegt(z('finger', 5, 240, 330));
    gesten.hoch(z('finger', 5, 240, 330));
    expect(namen()).toEqual(expect.arrayContaining(['hilfeGreifen', 'hilfeWeiter', 'hilfeLos']));
    expect(namen()).not.toContain('rollen');
    expect(namen()).not.toContain('strichBeginn');
  });

  it('ein zweiter Finger daneben gehört auch der Hilfe (zum Drehen)', () => {
    const { gesten, namen } = aufbau();
    gesten.runter(z('finger', 5, 200, 320));
    gesten.runter(z('finger', 6, 400, 600));
    gesten.bewegt(z('finger', 6, 380, 640));
    expect(namen().filter((n) => n === 'hilfeWeiter').length).toBeGreaterThan(0);
    expect(namen()).not.toContain('zoomen');
  });

  it('ein Finger neben dem Lineal rollt wie immer', () => {
    const { gesten, namen } = aufbau();
    gesten.runter(z('finger', 7, 200, 600));
    gesten.bewegt(z('finger', 7, 200, 560));
    expect(namen()).not.toContain('hilfeWeiter');
  });
});

describe('Profil Mathematik und Geometrie: Linie mit Längenangabe', () => {
  const linie = (a: Ort, b: Ort) => formAus({ art: 'linie', a, b, mass: true }, { farbe: 'text', staerke: 3, fuellung: false, beginn: 1 });

  it('rechnet die Länge in Zentimetern auf Millimeter genau', () => {
    expect(massZentimeter({ a: { x: 0, y: 0 }, b: { x: 52 * MM, y: 0 } })).toBe(5.2);
    expect(massZentimeter({ a: { x: 0, y: 0 }, b: { x: 30 * MM, y: 40 * MM } })).toBe(5);
  });

  it('die Angabe steht nie auf dem Kopf, egal in welche Richtung gezeichnet wurde', () => {
    const hin = massLage({ a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, staerke: 2 });
    const zurueck = massLage({ a: { x: 100, y: 0 }, b: { x: 0, y: 0 }, staerke: 2 });
    expect(hin.winkel).toBe(0);
    expect(zurueck.winkel).toBe(0);
    expect(hin.ort.y).toBeLessThan(0);
    expect(zurueck.ort).toEqual(hin.ort);
    expect(Math.abs(massLage({ a: { x: 0, y: 0 }, b: { x: -50, y: 80 }, staerke: 2 }).winkel)).toBeLessThanOrEqual(90);
  });

  it('steht als kt:mass in der Datei und kommt genau so zurück', () => {
    const b = neuesBlatt();
    b.formen = [linie({ x: 100, y: 200 }, { x: 100 + 40 * MM, y: 200 })];
    const text = blattSchreiben(b);
    expect(text).toContain('kt:form="linie"');
    expect(text).toContain('kt:mass="ja"');
    const r = blattLesen(text);
    if (!r.ok) throw new Error(r.grund);
    expect(r.blatt.formen[0]).toMatchObject({ art: 'linie', mass: true });
    expect(blattSchreiben(r.blatt)).toBe(text);
  });

  it('nur beschriftete Linien tragen die Angabe, Zeichendaten und Vorschau zeigen die Länge', () => {
    const ohne = formAus({ art: 'linie', a: { x: 0, y: 0 }, b: { x: 80, y: 0 } }, { farbe: 'text', staerke: 3, fuellung: false, beginn: 1 });
    expect(blattSchreiben({ ...neuesBlatt(), formen: [ohne] })).not.toContain('kt:mass');
    expect(formDaten(ohne).mass).toBeUndefined();
    const mit = linie({ x: 0, y: 0 }, { x: 25 * MM, y: 0 });
    expect(formDaten(mit).mass?.text).toMatch(/^2[,.]5 cm$/);
    expect(formDaten(mit).rahmen.y0).toBeLessThan(formRahmen(mit).y0);
  });
});
