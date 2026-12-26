/** Malerei: Symmetrie, Auswahl, Verwandeln und was Rückgängig an den Angaben eines Bilds wendet. */
import { describe, expect, it } from 'vitest';
import { umfang, umgekehrt, verknuepfen, weicheKante } from '../src/malerei/auswahl';
import type { Pfad } from '../src/malerei/konstruktion/modell';
import { angabenWenden, bildLesen, bildNeu, bildSchreiben, bildZusammenfuehren, ebeneNeu, type Bild } from '../src/malerei/modell';
import { faeden, stempelWandeln, SYMMETRIEN, type SymmetrieArt } from '../src/malerei/symmetrie';
import { einpassen, griffOrte, GRIFFE, lageMatrix, lageVon, ziehen, type Lage } from '../src/malerei/verwandeln';
import { MALEREI } from '../src/malerei/vorgaben';
import { KATALOG } from '../src/malerei/pinsel/katalog';
import { eigenesWeg, malereiWahlLesen, pinselWeg, rolleVon } from '../src/malerei/wahl';

const linie = (id: string, x: number): Pfad => ({ id, art: 'pfad', punkte: [{ x, y: 0 }, { x, y: 50 }], zu: false, rundung: 0, pfeil: 'keiner', farbe: '#112233', staerke: 2, strich: 'voll', fuellung: null });

describe('Pinsel und Werkzeug', () => {
  it('ordnet jeden mitgelieferten Pinsel dem Werkzeug seiner Familie zu', () => {
    for (const p of KATALOG) expect(rolleVon(p), p.id).toBe(p.familie === 'radierer' ? 'radieren' : p.familie === 'wischen' ? 'wischen' : 'pinsel');
  });
});

describe('Eigenes wegnehmen und zurückholen', () => {
  const eigen = (id: string) => ({ ...structuredClone(KATALOG[0]), id, name: id });
  const wahl = () => ({ ...malereiWahlLesen({}), eigenePinsel: [eigen('a'), eigen('b'), eigen('c')], lieblinge: ['bleistift', 'b'], staende: { b: { groesse: 9, deckkraft: 1 } } });

  it('bringt einen Pinsel samt Reglern, Liebling und Wahl an seine Stelle zurück', () => {
    const w = wahl();
    w.stift.pinsel = 'b';
    const vorher = structuredClone(w);
    const zurueck = pinselWeg(w, 'b', false);
    expect(w.eigenePinsel.map((p) => p.id)).toEqual(['a', 'c']);
    expect([w.stift.pinsel, w.lieblinge, w.staende]).toEqual(['rundpinsel', ['bleistift'], {}]);
    zurueck();
    expect(w).toEqual(vorher);
  });

  it('lässt beim Zurückholen stehen, was inzwischen dazukam', () => {
    const w = wahl();
    w.stift.pinsel = 'b';
    const zurueck = pinselWeg(w, 'b', false);
    w.eigenePinsel.push(eigen('d'));
    w.stift.pinsel = 'd';
    zurueck();
    expect(w.eigenePinsel.map((p) => p.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(w.stift.pinsel).toBe('d');
  });

  it('setzt Mitgeliefertes zurück, ohne Wahl und Liebling zu verlieren', () => {
    const w = { ...wahl(), eigenePinsel: [eigen('bleistift')] };
    w.stift.pinsel = 'bleistift';
    const zurueck = pinselWeg(w, 'bleistift', true);
    expect([w.eigenePinsel.length, w.stift.pinsel, w.lieblinge]).toEqual([0, 'bleistift', ['bleistift', 'b']]);
    // Danach neu verstellt: Der Rückweg ersetzt die neue Fassung, statt eine zweite anzulegen.
    w.eigenePinsel.push(eigen('bleistift'));
    zurueck();
    expect(w.eigenePinsel).toHaveLength(1);
  });

  it('ohne Treffer ändert sich nichts', () => {
    const w = wahl();
    eigenesWeg(w, 'eigenePaletten', 'x')();
    expect(w.eigenePaletten).toEqual([]);
  });
});

describe('Symmetrie', () => {
  const punkt = (x: number, y: number): Float32Array => {
    const s = new Float32Array(MALEREI.stempel.werte);
    [s[0], s[1], s[2]] = [x, y, 7];
    return s;
  };
  const orte = (art: SymmetrieArt, felder = 6) =>
    faeden({ art, felder, x: 100, y: 100 }).map((f) => [...stempelWandeln(punkt(130, 110), f, { x: 100, y: 100 }).slice(0, 2)].map(Math.round));

  it('spiegelt an der Mitte', () => {
    expect(orte('aus')).toEqual([[130, 110]]);
    expect(orte('senkrecht')).toEqual([[130, 110], [70, 110]]);
    expect(orte('waagrecht')).toEqual([[130, 110], [130, 90]]);
    expect(orte('vier')).toEqual([[130, 110], [70, 110], [130, 90], [70, 90]]);
  });
  it('beginnt immer mit dem Strich selbst und verteilt Kreis und Kaleidoskop gleichmäßig', () => {
    for (const art of SYMMETRIEN) expect(orte(art)[0]).toEqual([130, 110]);
    expect(orte('kreis', 8)).toHaveLength(8);
    expect(orte('kaleidoskop', 8)).toHaveLength(16);
    for (const [x, y] of orte('kaleidoskop', 5)) expect(Math.abs(Math.hypot(x - 100, y - 100) - Math.hypot(30, 10))).toBeLessThan(1);
  });
  it('lässt Größe und Ausgangsstempel, wie sie sind', () => {
    const s = punkt(130, 110);
    const w = stempelWandeln(s, { drehung: 1, spiegel: true }, { x: 100, y: 100 });
    expect(w[2]).toBe(7);
    expect([s[0], s[1]]).toEqual([130, 110]);
  });
});

describe('Auswahl', () => {
  const m = (...w: number[]) => new Uint8Array(w);
  it('nimmt dazu, zieht ab und kehrt um', () => {
    expect([...verknuepfen(m(255, 0, 0), m(0, 255, 0), 'neu')]).toEqual([0, 255, 0]);
    expect([...verknuepfen(m(255, 0, 0), m(0, 128, 0), 'dazu')]).toEqual([255, 128, 0]);
    expect([...verknuepfen(m(255, 255, 0), m(0, 255, 0), 'weg')]).toEqual([255, 0, 0]);
    // Ohne Auswahl gilt das ganze Bild als gewählt.
    expect([...verknuepfen(null, m(0, 255, 0), 'weg')]).toEqual([255, 0, 255]);
    expect([...umgekehrt(m(0, 100, 255))]).toEqual([255, 155, 0]);
  });
  it('läuft weich aus, ohne die Mitte zu verlieren', () => {
    const maske = new Uint8Array(31 * 31);
    for (let y = 8; y < 23; y++) maske.fill(255, y * 31 + 8, y * 31 + 23);
    const w = weicheKante(maske, 31, 31, 6);
    const zeile = [...w.slice(15 * 31, 15 * 31 + 16)];
    expect(zeile[15]).toBe(255);
    expect(zeile[8]).toBeGreaterThan(60);
    expect(zeile[8]).toBeLessThan(200);
    expect(zeile.every((x, i) => !i || x >= zeile[i - 1])).toBe(true);
    expect(weicheKante(maske, 31, 31, 0)).toBe(maske);
  });
  it('findet den Umfang des Gemalten in der Auswahl', () => {
    const p = new Uint8Array(5 * 4 * 4);
    for (const [x, y] of [[1, 1], [3, 2]]) p[(y * 5 + x) * 4 + 3] = 200;
    expect(umfang(p, 5, 4, null)).toEqual({ x: 1, y: 1, b: 3, h: 2 });
    const nurLinks = new Uint8Array(20);
    nurLinks[6] = 255;
    expect(umfang(p, 5, 4, nurLinks)).toEqual({ x: 1, y: 1, b: 1, h: 1 });
    expect(umfang(p, 5, 4, new Uint8Array(20))).toBeNull();
  });
});

describe('Verwandeln', () => {
  const u = { x: 20, y: 10, b: 40, h: 20 };
  const auf = (m: number[], x: number, y: number) => ({ x: m[0] * x + m[3] * y + m[6], y: m[1] * x + m[4] * y + m[7] });
  it('ändert ohne Zug nichts', () => {
    expect(lageMatrix(u, lageVon(u)).map((n) => n + 0)).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  });
  it('hält beim Ziehen die gegenüberliegende Seite fest, auch gedreht', () => {
    const start: Lage = { ...lageVon(u), drehung: 0.4 };
    const vorher = griffOrte(u, start, 10);
    for (const [griff, fest] of [['so', 'nw'], ['no', 'sw'], ['o', 'w'], ['n', 's']] as const) {
      const von = vorher[griff];
      const danach = griffOrte(u, ziehen(u, start, griff, von, { x: von.x + 9, y: von.y - 4 }), 10);
      expect(danach[fest].x).toBeCloseTo(vorher[fest].x, 6);
      expect(danach[fest].y).toBeCloseTo(vorher[fest].y, 6);
    }
  });
  it('behält an Ecken das Seitenverhältnis und rastet beim Drehen ein', () => {
    const l = ziehen(u, lageVon(u), 'so', { x: 60, y: 30 }, { x: 80, y: 37 });
    expect(l.sx).toBeCloseTo(l.sy, 10);
    const g = ziehen(u, lageVon(u), 'drehen', { x: 40, y: 0 }, { x: 60, y: 19.5 });
    expect(g.drehung).toBeCloseTo(Math.PI / 2, 10);
  });
  it('wird nie zu nichts und passt ins Blatt', () => {
    for (const griff of GRIFFE) {
      const l = ziehen(u, lageVon(u), griff, { x: 60, y: 30 }, { x: 20, y: 10 });
      expect(Math.abs(l.sx * u.b)).toBeGreaterThan(1);
      expect(Math.abs(l.sy * u.h)).toBeGreaterThan(1);
    }
    const m = lageMatrix(u, einpassen(u, 200, 200));
    const [a, b] = [auf(m, 20, 10), auf(m, 60, 30)];
    expect([a.x, a.y, b.x, b.y].map(Math.round)).toEqual([0, 50, 200, 150]);
  });
});

describe('Rückgängig und zwei Geräte', () => {
  const grund = (): Bild => {
    const b = bildNeu('Grund');
    b.ebenen.push({ ...ebeneNeu('Plan'), zeichnung: [linie('a', 10), linie('b', 20)] });
    return b;
  };
  const mitZeichnung = (b: Bild, zeichnung: Pfad[]): Bild => ({ ...b, ebenen: b.ebenen.map((e) => (e.zeichnung ? { ...e, zeichnung } : e)) });

  it('nimmt nur zurück, was der Schritt selbst geändert hat', () => {
    const von = grund();
    const nach = { ...von, hintergrund: '#000000' };
    const jetzt: Bild = { ...nach, papier: 'papier', ebenen: [...nach.ebenen, ebeneNeu('vom anderen Gerät')] };
    const z = angabenWenden(jetzt, nach, von);
    expect(z.hintergrund).toBe(von.hintergrund);
    expect(z.papier).toBe('papier');
    expect(z.ebenen.map((e) => e.name)).toEqual(['Grund', 'Plan', 'vom anderen Gerät']);
  });
  it('holt eine entfernte Ebene an ihren Platz zurück', () => {
    const von = grund();
    const nach = { ...von, ebenen: [von.ebenen[1]], aktiv: von.ebenen[1].id };
    expect(angabenWenden(nach, nach, von).ebenen.map((e) => e.name)).toEqual(['Grund', 'Plan']);
  });
  it('nimmt in einer Konstruktion nur das eigene Objekt zurück', () => {
    const von = grund();
    const nach = mitZeichnung(von, [linie('a', 11), linie('b', 20)]);
    const jetzt = mitZeichnung(von, [linie('a', 11), linie('b', 25), linie('c', 30)]);
    const z = angabenWenden(jetzt, nach, von).ebenen[1].zeichnung as Pfad[];
    expect(z.map((o) => [o.id, o.punkte[0].x])).toEqual([['a', 10], ['b', 25], ['c', 30]]);
  });
  it('schreibt, liest und vereint Konstruktionen zweier Geräte je Objekt', () => {
    const b = grund();
    expect(bildLesen(bildSchreiben(b))).toEqual(b);
    const hier = mitZeichnung(b, [linie('a', 15), linie('b', 20)]);
    const dort = mitZeichnung(b, [linie('a', 10), linie('b', 22), linie('c', 30)]);
    const z = bildLesen(bildZusammenfuehren(bildSchreiben(b), bildSchreiben(hier), bildSchreiben(dort)) ?? '');
    expect((z?.ebenen[1].zeichnung as Pfad[]).map((o) => [o.id, o.punkte[0].x])).toEqual([['a', 15], ['b', 22], ['c', 30]]);
  });
});
