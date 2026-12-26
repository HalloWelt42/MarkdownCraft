/** Konstruktion der Malerei: Objekte, Flächen, Einrasten und Maße, ohne Oberfläche. */
import { describe, expect, it } from 'vitest';
import { inhaltVon, innerhalb, maschenFinden, schnittpunkte, type Zug } from '../src/malerei/konstruktion/anordnung';
import { fuellenAn, maschen, mitQuellen, nachfuehren, ohneVerwaiste } from '../src/malerei/konstruktion/bezuege';
import { fluchtAbbilden, fluchtLesen, fluchtMit, fluchtStrahlen, raumGeraden } from '../src/malerei/flucht';
import { geradeZumStrich, HILFSLINIEN_MAX, hilfslinieFrei, hilfslinieNeu, imBlatt, type Hilfslinie, rastend } from '../src/malerei/hilfslinien';
import { angabenWenden, bildLesen, bildNeu, bildSchreiben, bildZusammenfuehren } from '../src/malerei/modell';
import { drittelLinien, fangen, netzVon, rasterPunkt, type FangLage } from '../src/malerei/konstruktion/einrasten';
import { abbilden, bogenDurch, objektAn, rahmenVon, schluesselpunkte, umPunkt, umriss, verlaufIm, verschiebung } from '../src/malerei/konstruktion/geometrie';
import { ausrichten, formgriffe, griffRunden, griffSetzen, massGeht, massSetzen, verteilen, masseVon, runden, zwingen } from '../src/malerei/konstruktion/masse';
import { kopien, objekteLesen, objekteSchreiben, objekteWenden, objekteZusammenfuehren, type Aussehen, type Bogen, type Flaeche, type KombiWeise, type Mass, type Objekt, type Ort, type Pfad, type Rechteck } from '../src/malerei/konstruktion/modell';
import { mit } from '../src/malerei/konstruktion/kurve';
import { zugMessen } from '../src/malerei/konstruktion/messen';
import { svgSchreiben } from '../src/malerei/svg/schreiben';

const stil: Aussehen = { farbe: '#112233', staerke: 2, strich: 'voll', fuellung: null };
const linie = (id: string, ...p: [number, number][]): Pfad => ({ ...stil, id, art: 'pfad', punkte: p.map(([x, y]) => ({ x, y })), zu: false, rundung: 0, pfeil: 'keiner' });
const kasten = (id: string, x: number, y: number, b: number, h: number, w = 0): Rechteck => ({ ...stil, id, art: 'rechteck', x: x + b / 2, y: y + h / 2, b, h, w, rundung: 0 });
const kreis = (id: string, x: number, y: number, r: number): Objekt => ({ ...stil, id, art: 'ellipse', x, y, rx: r, ry: r, w: 0 });
const inhalt = (zuege: readonly Zug[]) => zuege.reduce((s, z) => s + inhaltVon(z.punkte), 0);
const text = (px: number) => `${Math.round(px)} px`;

describe('Flächennetz', () => {
  it('findet das Dreieck zwischen drei überstehenden Linien und nichts bei zweien', () => {
    const l = [linie('a', [0, 0], [100, 0]), linie('b', [10, -10], [10, 90]), linie('c', [0, 100], [100, -10])];
    expect(maschen(l)).toHaveLength(1);
    expect([...maschen(l)[0].quellen].sort()).toEqual(['a', 'b', 'c']);
    expect(maschen(l.slice(0, 2))).toHaveLength(0);
  });

  it('teilt zwei Rechtecke in drei Flächen, ihr Inhalt stimmt', () => {
    const m = maschen([kasten('a', 0, 0, 100, 100), kasten('b', 50, 50, 100, 100)]);
    expect(m.map((x) => Math.round(x.inhalt)).sort((x, y) => x - y)).toEqual([2500, 7500, 7500]);
  });

  it('kennt Löcher und gemeinsame Kanten', () => {
    const m = maschen([kasten('a', 0, 0, 100, 100), kasten('b', 25, 25, 50, 50)]);
    expect(m.map((x) => [Math.round(x.inhalt), x.loecher.length]).sort()).toEqual([[2500, 0], [7500, 1]]);
    expect(maschen([kasten('a', 0, 0, 100, 100), kasten('b', 100, 0, 50, 100)]).map((x) => Math.round(x.inhalt)).sort((x, y) => x - y)).toEqual([5000, 10000]);
  });

  it('hält ein dichtes Gitter aus', () => {
    const l: Objekt[] = [];
    for (let i = 0; i <= 20; i++) l.push(linie(`w${i}`, [0, i * 10], [200, i * 10]), linie(`s${i}`, [i * 10, 0], [i * 10, 200]));
    expect(maschen(l)).toHaveLength(400);
  });

  it('nennt Schnittpunkte nur zwischen verschiedenen Objekten', () => {
    const zug = (quelle: string, ...p: [number, number][]) => ({ quelle, zu: false, punkte: p.map(([x, y]) => ({ x, y })) });
    expect(schnittpunkte([zug('a', [0, 0], [10, 10]), zug('b', [0, 10], [10, 0])])).toEqual([{ x: 5, y: 5 }]);
    expect(schnittpunkte([zug('a', [0, 0], [10, 10], [0, 10], [10, 0])])).toEqual([]);
    expect(maschenFinden([])).toEqual([]);
  });
});

describe('Kombinieren', () => {
  const kombi = (weise: KombiWeise, ...kinder: Objekt[]): Objekt => ({ ...stil, id: 'k', art: 'kombi', weise, kinder });
  const [a, b] = [kasten('a', 0, 0, 100, 100), kasten('b', 50, 50, 100, 100)];
  it('vereint, zieht ab, schneidet und schließt aus', () => {
    const f = (w: KombiWeise) => Math.round(inhalt(umriss(kombi(w, a, b))));
    expect([f('vereinen'), f('abziehen'), f('schneiden'), f('ausschliessen')]).toEqual([17500, 7500, 2500, 15000]);
  });
  it('stanzt ein Loch und lässt es leer', () => {
    const z = umriss(kombi('abziehen', a, kasten('l', 25, 25, 50, 50))).map((x) => x.punkte);
    expect(z).toHaveLength(2);
    expect(innerhalb({ x: 50, y: 50 }, z)).toBe(false);
    expect(innerhalb({ x: 10, y: 10 }, z)).toBe(true);
  });
  it('vereint Kreise und deckungsgleiche Formen', () => {
    expect(inhalt(umriss(kombi('vereinen', kreis('a', 0, 0, 50), kreis('b', 0, 0, 50))))).toBeCloseTo(Math.PI * 2500, -2);
    expect(umriss(kombi('schneiden', kreis('a', 0, 0, 50), kreis('b', 500, 0, 50)))).toEqual([]);
  });
});

describe('Füllen', () => {
  it('färbt die Form selbst, wenn ihr die Fläche allein gehört', () => {
    const l = fuellenAn([kasten('a', 0, 0, 100, 100)], { x: 50, y: 50 }, '#ff0000');
    expect(l).toHaveLength(1);
    expect(l?.[0].fuellung).toBe('#ff0000');
  });
  it('legt zwischen Linien eine Fläche an, die mitgeht, wenn sich die Linien ändern', () => {
    const l = [linie('a', [0, 0], [100, 0]), linie('b', [0, 0], [0, 100]), linie('c', [0, 100], [100, 0])];
    const gefuellt = fuellenAn(l, { x: 20, y: 20 }, '#00ff00') as Objekt[];
    expect(gefuellt.map((o) => o.art)).toEqual(['flaeche', 'pfad', 'pfad', 'pfad']);
    const groesser = nachfuehren([gefuellt[0], linie('a', [0, 0], [200, 0]), gefuellt[2], linie('c', [0, 100], [200, 0])]);
    expect(inhaltVon((groesser[0] as Flaeche).ringe[0])).toBeCloseTo(10000, -1);
    expect(nachfuehren(groesser)).toBe(groesser);
    // Offen geworden: Die Füllung bleibt, wie sie war.
    expect((nachfuehren(groesser.slice(0, 3))[0] as Flaeche).ringe).toEqual((groesser[0] as Flaeche).ringe);
    expect([...mitQuellen(gefuellt, [gefuellt[0].id])].sort()).toEqual([gefuellt[0].id, 'a', 'b', 'c'].sort());
  });
  it('schließt kleine Lücken und sagt nein, wo nichts geschlossen ist', () => {
    const l = [linie('a', [0, 0], [100, 0]), linie('b', [0, 1.5], [0, 100]), linie('c', [0, 100], [98.5, 0.5])];
    expect(fuellenAn(l, { x: 20, y: 20 }, '#00ff00')).toHaveLength(4);
    expect(fuellenAn(l.slice(0, 2), { x: 20, y: 20 }, '#00ff00')).toBeNull();
  });
});

describe('Einrasten', () => {
  const objekte = [linie('a', [0, 0], [100, 0]), linie('b', [50, -50], [50, 50])];
  const lage = (mehr: Partial<FangLage> = {}): FangLage => ({ netz: netzVon(objekte), raster: null, weite: 8, wahl: { an: true, punkte: true, linien: true, raster: true, winkel: true, hilfslinien: true, schritt: 15, laenge: 0 }, ...mehr });
  it('nimmt Enden, Schnittpunkte und Linien', () => {
    expect(fangen({ x: 97, y: 3 }, lage())).toMatchObject({ p: { x: 100, y: 0 }, art: 'ende', bezug: { id: 'a', nr: 1 } });
    expect(fangen({ x: 53, y: 3 }, lage())).toMatchObject({ p: { x: 50, y: 0 }, art: 'schnitt' });
    expect(fangen({ x: 75, y: 4 }, lage())).toMatchObject({ p: { x: 75, y: 0 }, art: 'linie' });
    expect(fangen({ x: 75, y: 40 }, lage())).toEqual({ p: { x: 75, y: 40 }, art: null });
    expect(fangen({ x: 97, y: 3 }, lage({ frei: true })).art).toBeNull();
  });
  it('hält Winkel und trifft im Winkel auf die Linie', () => {
    const f = fangen({ x: 260, y: 203 }, lage({ von: { x: 200, y: 200 } }));
    expect(f).toMatchObject({ art: 'winkel', winkel: 0 });
    expect(f.p.y).toBeCloseTo(200);
    expect(fangen({ x: 270, y: 220 }, lage({ von: { x: 200, y: 200 }, nurWinkel: true })).winkel).toBe(15);
    const s = fangen({ x: 78, y: 2 }, lage({ von: { x: 80, y: 100 } }));
    expect(s).toMatchObject({ art: 'linie', winkel: 270 });
    expect(s.p.x).toBeCloseTo(80);
  });
  it('hält an Hilfslinien, ihren Kreuzungen und den Schnitten mit gezeichneten Linien', () => {
    const hilfslinien = [{ x: 0, y: 200, w: 0 }, { x: 300, y: 0, w: 90 }, { x: 0, y: -20, w: 45 }];
    expect(fangen({ x: 250, y: 205 }, lage({ hilfslinien }))).toMatchObject({ p: { x: 250, y: 200 }, art: 'hilfslinie' });
    expect(fangen({ x: 304, y: 197 }, lage({ hilfslinien }))).toMatchObject({ p: { x: 300, y: 200 }, art: 'schnitt' });
    // Die schräge kreuzt die Linie a bei x = 20.
    const s = fangen({ x: 22, y: 3 }, lage({ hilfslinien }));
    expect(s.art).toBe('schnitt');
    expect(s.p.x).toBeCloseTo(20);
    expect(fangen({ x: 220, y: 205 }, lage({ hilfslinien, wahl: { ...lage().wahl, hilfslinien: false } })).art).toBeNull();
  });
  it('folgt mit dem Winkel und dem Raster entlang der Hilfslinie', () => {
    const hilfslinien = [{ x: 0, y: 200, w: 0 }];
    const f = fangen({ x: 402, y: 203 }, lage({ hilfslinien, von: { x: 300, y: 300 } }));
    expect(f).toMatchObject({ art: 'hilfslinie', winkel: 315 });
    expect(f.p.x).toBeCloseTo(400);
    expect(fangen({ x: 243, y: 204 }, lage({ hilfslinien, raster: { art: 'quadrat', abstand: 40, breite: 1000 } })).p).toEqual({ x: 240, y: 200 });
  });
  it('kennt beide Raster', () => {
    expect(rasterPunkt({ x: 95, y: 212 }, { art: 'quadrat', abstand: 100, breite: 1000 })).toEqual({ x: 100, y: 200 });
    const p = rasterPunkt({ x: 80, y: 90 }, { art: 'iso', abstand: 100, breite: 1000 });
    const oben = -1000 * Math.tan(Math.PI / 6);
    expect(p.x).toBeCloseTo(86.6, 1);
    // Der Punkt liegt auf beiden Scharen schräger Linien.
    for (const v of [1, -1]) expect(Math.abs((((p.y - oben - v * p.x * Math.tan(Math.PI / 6)) / 100 + 1e-6) % 1) - 1e-6)).toBeLessThan(1e-3);
  });
});

describe('Längenschritt', () => {
  it('hält die Richtung und rundet nur Längen', () => {
    const p = runden('strecke', { x: 0, y: 0 }, { x: 31, y: 41 }, 10);
    expect(Math.hypot(p.x, p.y)).toBeCloseTo(50);
    expect(p.y / p.x).toBeCloseTo(41 / 31);
    expect(runden('kasten', { x: 100, y: 100 }, { x: 47, y: 126 }, 10)).toEqual({ x: 50, y: 130 });
    // Beim Kreis zählt der Durchmesser.
    expect(runden('kreis', { x: 0, y: 0 }, { x: 27, y: 0 }, 10).x).toBeCloseTo(25);
    // Nie auf null: sonst wäre die Form weg.
    expect(runden('strecke', { x: 0, y: 0 }, { x: 2, y: 0 }, 10).x).toBeCloseTo(10);
  });
  it('gilt auch an den Griffen gedrehter Formen', () => {
    const o: Rechteck = { id: 'r', art: 'rechteck', x: 0, y: 0, b: 100, h: 60, w: 30, rundung: 0, farbe: '#000000', staerke: 1, strich: 'voll', fuellung: null };
    const ecke = formgriffe(o, 0).filter((g) => g.art === 'punkt')[2];
    const neu = griffSetzen(o, ecke, griffRunden(o, ecke.nr, { x: ecke.x + 13, y: ecke.y + 4 }, 10)) as Rechteck;
    for (const l of [neu.b, neu.h]) expect(Math.abs(l / 10 - Math.round(l / 10))).toBeLessThan(1e-6);
    expect(neu.b).toBeGreaterThan(100);
  });
  it('lässt die Linie einer einzelnen Form mitwachsen, wenn es so eingestellt ist', () => {
    const o: Rechteck = { ...kasten('r', 0, 0, 100, 60), staerke: 5 };
    const ecke = formgriffe(o, 0).filter((g) => g.art === 'punkt')[2];
    const halb = (x: Objekt) => griffSetzen(x, ecke, { x: 50, y: 30 });
    expect(halb(o).staerke).toBe(5);
    expect(halb({ ...o, waechst: true }).staerke).toBeCloseTo(2.5);
    expect(massSetzen(massSetzen({ ...o, waechst: true }, 'breite', 200), 'hoehe', 120).staerke).toBeCloseTo(10);
    expect(massSetzen({ ...o, waechst: true }, 'winkel', 20).staerke).toBe(5);
  });
});

describe('Maße', () => {
  it('setzt Länge und Winkel genau, 90 Grad zeigt nach oben', () => {
    const o = massSetzen(massSetzen(linie('a', [10, 10], [20, 10]), 'laenge', 50), 'winkel', 90) as Pfad;
    expect(o.punkte[1].x).toBeCloseTo(10);
    expect(o.punkte[1].y).toBeCloseTo(-40);
    expect(masseVon(o)).toMatchObject({ laenge: 50, winkel: 90 });
  });
  it('hält beim Rechteck die Ecke fest, auch gedreht', () => {
    const o = kasten('r', 0, 0, 100, 50, 30);
    const ecke = schluesselpunkte(o)[0];
    const n = schluesselpunkte(massSetzen(o, 'breite', 200))[0];
    expect([n.x, n.y]).toEqual([expect.closeTo(ecke.x), expect.closeTo(ecke.y)]);
  });
  it('zwingt nur das Eingetippte', () => {
    expect(zwingen('strecke', { x: 0, y: 0 }, { x: 3, y: 4 }, { laenge: 10 })).toEqual({ x: expect.closeTo(6), y: expect.closeTo(8) });
    expect(zwingen('kasten', { x: 0, y: 0 }, { x: -3, y: 4 }, { breite: 10 })).toEqual({ x: -10, y: 4 });
  });
  it('folgt dem Objekt, an dem es hängt', () => {
    const m: Mass = { ...stil, id: 'm', art: 'mass', a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, abstand: 20, schrift: 30, durchmesser: false, bezug: [{ id: 'a', nr: 0 }, { id: 'a', nr: 1 }] };
    const n = nachfuehren([linie('a', [0, 0], [0, 70]), m])[1] as Mass;
    expect(n.b).toEqual({ x: 0, y: 70 });
    expect((nachfuehren([m])[0] as Mass)).toBe(m);
  });
  it('zieht an jedem Griff dorthin, wo der Zeiger ist', () => {
    const ziel: Ort = { x: 40, y: -30 };
    const bogen: Bogen = { ...(bogenDurch({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: -20 }) as Bogen), ...stil, id: 'b', art: 'bogen' };
    for (const o of [linie('a', [0, 0], [100, 0], [100, 100]), kasten('r', 0, 0, 100, 50, 20), bogen, kreis('e', 0, 0, 10)]) {
      for (const g of formgriffe(o, 20).filter((x) => x.art === 'punkt')) {
        const n = formgriffe(griffSetzen(o, g, ziel), 20).filter((x) => x.art === 'punkt');
        // Beim Bogen und Kreis wechselt mit der Richtung auch die Nummer.
        if (o.art === 'ellipse') expect(Math.hypot(n[0].x, n[0].y)).toBeCloseTo(50);
        else expect(Math.min(...n.map((x) => Math.hypot(x.x - ziel.x, x.y - ziel.y)))).toBeLessThan(o.art === 'bogen' && g.nr === 2 ? 60 : 0.01);
      }
    }
  });
});

describe('Objekte', () => {
  const alle: Objekt[] = [linie('l', [0, 0], [30, 40]), kasten('r', 10, 10, 60, 30, 25), kreis('k', 50, 50, 20), { ...stil, id: 'g', art: 'gruppe', kinder: [{ ...stil, id: 'v', art: 'vieleck', x: 0, y: 0, r: 30, ecken: 5, w: 10, rundung: 4 }] }];
  it('schreibt und liest sich, Kaputtes fällt weg', () => {
    expect(objekteLesen(objekteSchreiben(alle))).toEqual(objekteSchreiben(alle));
    expect(objekteLesen([{ id: 'x', art: 'unfug' }, { id: 'y', art: 'pfad', punkte: [{ x: 1, y: 'z' }] }, { art: 'ellipse' }, ...alle, alle[0]])).toHaveLength(4);
    expect(objekteLesen('quatsch')).toEqual([]);
  });
  it('dreht und spiegelt jede Form wie ihren Umriss', () => {
    for (const s of [1, -1] as const) {
      const a = umPunkt({ x: 20, y: 30 }, { k: 1.5, w: 40, s });
      for (const o of [...alle, { ...stil, id: 'b', art: 'bogen', x: 5, y: 5, r: 40, von: 20, weite: 100 } as Objekt]) {
        const [x, y] = [rahmenVon([abbilden(o, a)]), rahmenVon([{ ...stil, id: 'p', art: 'pfad', zu: false, rundung: 0, pfeil: 'keiner', punkte: (abbilden({ ...linie('p'), punkte: umriss(o).flatMap((z) => [...z.punkte]) }, a) as Pfad).punkte }])];
        for (const k of ['x', 'y', 'b', 'h'] as const) expect(x?.[k], `${o.art} ${s} ${k}`).toBeCloseTo(y?.[k] as number, 0);
      }
    }
  });
  it('trifft Linien vor Flächen und Gefülltes auch innen', () => {
    const f: Objekt = { ...stil, id: 'f', art: 'flaeche', fuellung: '#ffffff', farbe: null, ort: { x: 5, y: 5 }, quellen: [], ringe: [[{ x: 0, y: 0 }, { x: 99, y: 0 }, { x: 0, y: 99 }]] };
    expect(objektAn([alle[0], f], { x: 15, y: 20 }, 2)?.id).toBe('l');
    expect(objektAn([alle[0], f], { x: 60, y: 10 }, 2)?.id).toBe('f');
    expect(objektAn([kasten('r', 0, 0, 100, 100)], { x: 50, y: 50 }, 5)).toBeNull();
  });
  it('kopiert mit neuen Kennungen und umgehängten Bezügen', () => {
    const m: Mass = { ...stil, id: 'm', art: 'mass', a: { x: 0, y: 0 }, b: { x: 30, y: 40 }, abstand: 9, schrift: 20, durchmesser: false, bezug: [{ id: 'l', nr: 0 }, { id: 'fremd', nr: 1 }] };
    const [l, n] = kopien([alle[0], m]) as [Pfad, Mass];
    expect(l.id).not.toBe('l');
    expect(n.bezug).toEqual([{ id: l.id, nr: 0 }, null]);
  });
  it('führt zwei Geräte je Objekt zusammen und nimmt mit Rückgängig nur Eigenes zurück', () => {
    const [l, r, k] = alle;
    const r2 = abbilden(r, verschiebung(5, 0));
    const k2 = abbilden(k, verschiebung(0, 5));
    const n = linie('neu', [1, 1], [2, 2]);
    expect(objekteZusammenfuehren([l, r, k], [l, r2, k], [l, r, k2, n])).toEqual([l, r2, k2, n]);
    // Hier gelöscht, dort geändert: bleibt.
    expect(objekteZusammenfuehren([l, r, k], [l, r], [l, r, k2])).toContain(k2);
    expect(objekteZusammenfuehren([l, r, k], [l, r], [l, r, k])).toEqual([l, r]);
    expect(objekteWenden([l, r2, n], [l, r2], [l, r])).toEqual([l, r, n]);
  });
  it('wird zu lesbarem SVG', () => {
    const s = svgSchreiben([{ name: 'a<b', deckkraft: 0.5, objekte: alle }], 100, 80, { text, bild: () => undefined });
    const d = new DOMParser().parseFromString(s, 'image/svg+xml');
    expect(d.querySelector('parsererror')).toBeNull();
    expect(d.querySelectorAll('circle, rect, path')).toHaveLength(4);
    expect(d.querySelector('g')?.getAttribute('opacity')).toBe('0.5');
  });
});

describe('Hilfslinien', () => {
  it('liegen im Blatt oder daneben', () => {
    expect(imBlatt({ x: 50, y: 0, w: 90 }, 100, 80)).toEqual([{ x: 50, y: 0 }, { x: 50, y: 80 }]);
    expect(imBlatt({ x: 0, y: 90, w: 0 }, 100, 80)).toBeNull();
    const [a, b] = imBlatt({ x: 50, y: 40, w: 45 }, 100, 80) ?? [];
    expect([a?.x, a?.y, b?.x, b?.y].map((n) => Math.round(n ?? -1))).toEqual([10, 0, 90, 80]);
  });
  it('rasten beim Ziehen quer zu ihrer Richtung ein', () => {
    const l = hilfslinieNeu(50, 0, 90);
    expect(rastend(l, { x: 97, y: 33 }, [{ x: 100, y: 500 }], 8)).toMatchObject({ x: 100, y: 0, w: 90 });
    expect(rastend(l, { x: 80, y: 33 }, [{ x: 100, y: 500 }], 8).x).toBeCloseTo(80);
  });
  it('führen nur Striche, die nah beginnen und in ihre Richtung laufen', () => {
    const l = [{ x: 0, y: 100, w: 0 }];
    expect(geradeZumStrich({ x: 10, y: 106 }, { x: 40, y: 110 }, l, null, 10, 20)).toBe(l[0]);
    expect(geradeZumStrich({ x: 40, y: 106 }, { x: 10, y: 103 }, l, null, 10, 20)).toBe(l[0]);
    expect(geradeZumStrich({ x: 10, y: 106 }, { x: 12, y: 140 }, l, null, 10, 20)).toBeNull();
    expect(geradeZumStrich({ x: 10, y: 130 }, { x: 40, y: 130 }, l, null, 10, 20)).toBeNull();
    expect(geradeZumStrich({ x: 10, y: 52 }, { x: 40, y: 53 }, [], { art: 'quadrat', abstand: 50, breite: 500 }, 10, 20)).toMatchObject({ y: 50, w: 0 });
  });
  it('kommen von zwei Geräten zusammen und überstehen das Sichern', () => {
    const b = { ...bildNeu('Ebene'), hilfslinien: [hilfslinieNeu(10, 0, 90), hilfslinieNeu(0, 20, 0)] };
    const eigen = { ...b, hilfslinien: [{ ...b.hilfslinien[0], x: 15 }, b.hilfslinien[1]] };
    const fremd = { ...b, hilfslinien: [b.hilfslinien[0], hilfslinieNeu(5, 5, 45)] };
    const z = bildLesen(bildZusammenfuehren(bildSchreiben(b), bildSchreiben(eigen), bildSchreiben(fremd)) ?? '');
    expect(z?.hilfslinien.map((l) => [l.x, l.w])).toEqual([[15, 90], [5, 45]]);
    // Rückgängig auf diesem Gerät lässt die Linie des anderen stehen.
    expect(z && angabenWenden(z, eigen, b).hilfslinien.map((l) => l.x)).toEqual([10, 5]);
    expect(bildSchreiben(bildNeu('Ebene'))).not.toContain('hilfslinien');
  });
});

describe('Neue Hilfslinien', () => {
  it.each([0, 90, 45])('bei %i Grad liegt jede sichtbar auf dem Blatt und an einem eigenen Platz', (w) => {
    const da: Hilfslinie[] = [];
    for (let i = 0; i < HILFSLINIEN_MAX; i++) da.push(hilfslinieFrei(da, 2048, 1536, w, 100));
    expect(da[0]).toMatchObject({ x: 1024, y: 768 });
    expect(da.every((l) => imBlatt(l, 2048, 1536))).toBe(true);
    expect(new Set(da.map((l) => `${l.x} ${l.y}`)).size).toBe(HILFSLINIEN_MAX);
  });
});

describe('Fluchtpunkte', () => {
  const zwei = [{ x: 0, y: 100 }, { x: 1000, y: 100 }];
  const wahl = { an: true, punkte: true, linien: true, raster: true, winkel: false, hilfslinien: true, schritt: 15, laenge: 0 };
  const lage = { netz: netzVon([]), raster: null, weite: 10, wahl, flucht: zwei, von: { x: 500, y: 600 } };

  it('eine Strecke rastet zum Fluchtpunkt hin ein, dicht daran auf ihm', () => {
    const f = fangen({ x: 402, y: 497 }, lage);
    expect(f.art).toBe('flucht');
    expect(f.p.x - f.p.y).toBeCloseTo(-100);
    expect(fangen({ x: 5, y: 103 }, lage)).toMatchObject({ p: zwei[0], art: 'flucht' });
    expect(fangen({ x: 402, y: 497 }, { ...lage, wahl: { ...wahl, raster: false } }).art).toBeNull();
    // Dicht am Anfang springt nichts auf ihn zurück.
    expect(fangen({ x: 496, y: 597 }, lage).art).toBe('flucht');
  });

  it('ein Strich folgt der Linie, deren Richtung am besten passt', () => {
    const von = { x: 500, y: 600 };
    const folge = (x: number, y: number) => geradeZumStrich(von, { x, y }, raumGeraden(von, zwei), null, 9, 20)?.w;
    expect(folge(500, 500)).toBe(90);
    expect(((folge(420, 510) ?? 0) + 360) % 180).toBeCloseTo(45);
    expect(raumGeraden(von, zwei.slice(0, 1)).map((g) => g.w)).toContain(0);
    expect(raumGeraden(von, [])).toEqual([]);
  });

  it('bleibt im Bild, wandert mit der Leinwand und lässt sich zurücknehmen', () => {
    const b = { ...bildNeu('Ebene', 1000, 800), flucht: { y: 300, x: [-400, 1500] } };
    expect(bildLesen(bildSchreiben(b))?.flucht).toEqual(b.flucht);
    expect(bildSchreiben(bildNeu('Ebene'))).not.toContain('flucht');
    expect(fluchtLesen({ y: 1, x: [] }, 100, 100)).toBeNull();
    expect(fluchtLesen({ y: 1, x: [1e9] }, 100, 100)?.x).toEqual([600]);
    expect(fluchtAbbilden(b.flucht, { k: 2, w: 0, s: 1, x: 10, y: 0 })).toEqual({ y: 600, x: [-790, 3010] });
    expect(fluchtAbbilden(b.flucht, { k: 1, w: 90, s: 1, x: 0, y: 0 })).toBeNull();
    expect(angabenWenden(b, b, { ...b, flucht: null }).flucht).toBeNull();
  });

  it('von draußen fächern die Strahlen nur über das Blatt', () => {
    expect(fluchtStrahlen({ x: 500, y: 400 }, 1000, 800)).toHaveLength(24);
    const w = fluchtStrahlen({ x: -2000, y: 400 }, 1000, 800);
    expect(Math.max(...w)).toBeLessThan(12);
    expect(Math.min(...w)).toBeGreaterThan(-12);
    expect(w.some((x) => Math.abs(x) < 1e-9)).toBe(true);
    expect(fluchtStrahlen({ x: 3000, y: 100 }, 1000, 800).some((x) => Math.abs(Math.abs(x) - 180) < 1e-9)).toBe(true);
  });
});

describe('Funde beim Durchspielen', () => {
  const schrift = (id: string, x: number, y: number, w = 0): Objekt => ({ ...stil, id, art: 'text', farbe: null, fuellung: '#000000', x, y, b: 100, h: 20, w, inhalt: 'Hallo', schrift: 'barlow', groesse: 16, fett: false, kursiv: false, buendig: 'links', zeile: 1.2 });
  const verlauf = { art: 'linear' as const, m: [100, 0, -0, 100, 50, 60] as const, stufen: [{ t: 0, farbe: '#ff0000', deckung: 1 }, { t: 1, farbe: '#0000ff', deckung: 1 }] };

  it('hält den Verlauf eines gedrehten Texts auf dem Blatt', () => {
    const lage = { x: 100, y: 60, w: 90 };
    // Im Raum des Texts gerechnet und dann gedreht, liegt der Anfang wieder an seiner Stelle.
    const innen = mit(verlaufIm(verlauf, lage).m, { x: 0, y: 0 });
    expect(innen.x).toBeCloseTo(0);
    expect(innen.y).toBeCloseTo(50);
    const aus = svgSchreiben([{ name: 'a', deckkraft: 1, objekte: [{ ...schrift('t', 100, 60, 90), verlauf } as Objekt] }], 200, 200, { text, bild: () => undefined });
    expect(aus).toContain('gradientTransform="matrix(0 -100 100 0 100 110)"');
  });

  it('legt eine Füllung über gefüllte Formen und zieht deren Linie nach', () => {
    const grund = { ...kasten('a', 0, 0, 100, 100), fuellung: '#ffffff' };
    const l = fuellenAn([grund, linie('b', [50, -5], [50, 105])], { x: 20, y: 50 }, '#ff0000') as Objekt[];
    expect(l.map((o) => o.art)).toEqual(['rechteck', 'flaeche', 'pfad']);
    const aus = svgSchreiben([{ name: 'a', deckkraft: 1, objekte: l }], 100, 100, { text, bild: () => undefined });
    expect(aus.match(/<rect/g)).toHaveLength(2);
    // Ein zweites Mal färbt dieselbe Fläche.
    const nochmal = fuellenAn(l, { x: 20, y: 50 }, '#00ff00') as Objekt[];
    expect(nochmal).toHaveLength(3);
    expect(nochmal[1].fuellung).toBe('#00ff00');
  });

  it('färbt mit dem Fülleimer einen Text und löst dabei einen Verlauf ab', () => {
    const l = fuellenAn([kasten('a', 0, 0, 300, 300), { ...schrift('t', 100, 60), verlauf } as Objekt], { x: 100, y: 60 }, '#00ff00') as Objekt[];
    expect(l.map((o) => o.fuellung)).toEqual([null, '#00ff00']);
    expect(l[1].verlauf).toBeUndefined();
  });

  it('nimmt Maße mit, deren Form gelöscht ist, und lässt andere stehen', () => {
    const mass = (id: string, ...ids: (string | null)[]): Mass => ({ ...stil, id, art: 'mass', a: { x: 0, y: 0 }, b: { x: 9, y: 0 }, bezug: ids.map((i) => i && { id: i, nr: 0 }) as Mass['bezug'], durchmesser: false, schrift: 12, abstand: 10 });
    const alle = [kasten('a', 0, 0, 10, 10), kasten('b', 20, 0, 10, 10), mass('nurA', 'a', 'a'), mass('aZuB', 'a', 'b'), mass('frei', null, null), mass('halb', 'a', null)];
    expect(ohneVerwaiste(alle, alle.slice(1)).map((o) => o.id)).toEqual(['b', 'aZuB', 'frei']);
  });

  it('misst die Felder eines Umrisses, der sich kreuzt', () => {
    const acht = [{ x: 0, y: 0 }, { x: 100, y: 100 }, { x: 100, y: 0 }, { x: 0, y: 100 }];
    expect(zugMessen(acht, true).flaeche).toBeCloseTo(5000, -1);
  });

  it('rastet an den Linien der Drittel ein', () => {
    const wahl = { an: true, punkte: true, linien: true, raster: true, winkel: true, hilfslinien: true, schritt: 15, laenge: 0 };
    const lage = { netz: netzVon([]), raster: null, rasterlinien: drittelLinien(300, 600), wahl, weite: 10 };
    expect(fangen({ x: 104, y: 50 }, lage).p).toEqual({ x: 100, y: 50 });
    expect(fangen({ x: 104, y: 195 }, lage)).toMatchObject({ art: 'schnitt', p: { x: expect.closeTo(100), y: expect.closeTo(200) } });
    expect(fangen({ x: 104, y: 50 }, { ...lage, wahl: { ...wahl, raster: false } }).p.x).toBe(104);
  });

  it('behält beim zweiten Fluchtpunkt Horizont und ersten Punkt', () => {
    expect(fluchtMit({ y: 40, x: [50] }, 2, 100)).toEqual({ y: 40, x: [0, 100] });
    expect(fluchtMit({ y: 40, x: [-90] }, 2, 100)).toEqual({ y: 40, x: [-90, 190] });
    expect(fluchtMit({ y: 40, x: [80] }, 2, 100)).toEqual({ y: 40, x: [80, 0] });
    expect(fluchtMit({ y: 40, x: [-90, 190] }, 1, 100)).toEqual({ y: 40, x: [-90] });
  });

  it('nimmt keine Länge ohne Ausdehnung an', () => {
    expect([massGeht('laenge', 0), massGeht('breite', -3), massGeht('durchmesser', 0.2), massGeht('rundung', 0), massGeht('winkel', -30)]).toEqual([false, false, true, true, true]);
  });

  it('verteilt drei Figuren so, dass zwischen ihnen gleich viel Platz ist', () => {
    const l = [kasten('c', 90, 0, 10, 10), kasten('a', 0, 5, 20, 10), kasten('b', 22, 9, 40, 10)];
    // Zusammen 70 breit auf 100: je 15 dazwischen, egal in welcher Reihenfolge sie gewählt sind.
    expect(verteilen(l, true).map((v) => Math.round(v.x * 100) / 100 + 0)).toEqual([0, 0, 13]);
    expect(verteilen(l.slice(0, 2), true)).toEqual([{ x: 0, y: 0 }, { x: 0, y: 0 }]);
  });
  it('füllt zwischen Linien einer Gruppe in der Gruppe, unter den Linien', () => {
    const rahmen: Objekt = { ...stil, id: 'g', art: 'gruppe', kinder: [linie('a', [0, 0], [100, 0]), linie('b', [100, 0], [100, 100]), linie('c', [100, 100], [0, 100]), linie('d', [0, 100], [0, 0])] };
    const l = fuellenAn([rahmen], { x: 50, y: 50 }, '#ff0000');
    expect(l).toHaveLength(1);
    expect(l?.[0].art === 'gruppe' && l[0].kinder.map((o) => o.art)).toEqual(['flaeche', 'pfad', 'pfad', 'pfad', 'pfad']);
  });
  it('zentriert auf das Schild, auch wenn der Text darüber hinausragt', () => {
    const schild = kasten('schild', 100, 100, 100, 60);
    const schrift = kasten('text', 60, 120, 120, 20);
    expect(ausrichten([schild, schrift], 'mitteX').map((v) => v.x)).toEqual([0, 30]);
    // Ohne Unterlage zählt die Mitte des gemeinsamen Rahmens.
    expect(ausrichten([kasten('a', 0, 0, 100, 10), kasten('b', 200, 40, 20, 10)], 'mitteX').map((v) => v.x)).toEqual([60, -100]);
  });
});
