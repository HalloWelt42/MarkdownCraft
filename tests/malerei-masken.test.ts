/** Malerei: Muster und Mengen der Masken, Vorlagen, Messen und die Antworten von Bildarchiv. */
import { describe, expect, it } from 'vitest';
import { bilderSeiteLesen, sammlungenLesen } from '../src/kern/bildsammlung';
import { verknuepfen } from '../src/malerei/auswahl';
import { vorlageLesen, vorlagePacken, type Vorlage } from '../src/malerei/format/vorlage';
import { formMessen, winkelZwischen, zugMessen } from '../src/malerei/konstruktion/messen';
import type { Objekt } from '../src/malerei/konstruktion/modell';
import { bildLesen, bildNeu, bildSchreiben } from '../src/malerei/modell';
import { kachelAus, kachelBytes, kachelnLesen, MUSTER_ARTEN, MUSTER_VORGABE, musterMaske } from '../src/malerei/muster';

const anteil = (m: Uint8Array): number => m.reduce((n, w) => n + w, 0) / 255 / m.length;
const kreis: Objekt = { id: 'k', art: 'ellipse', x: 100, y: 100, rx: 50, ry: 50, w: 0, farbe: '#112233', staerke: 2, strich: 'voll', fuellung: '#445566' };

describe('Mengen', () => {
  const [a, b] = [Uint8Array.of(255, 255, 0, 0), Uint8Array.of(255, 0, 255, 0)];
  it.each([
    ['neu', [255, 0, 255, 0]],
    ['dazu', [255, 255, 255, 0]],
    ['weg', [0, 255, 0, 0]],
    ['schnitt', [255, 0, 0, 0]],
    ['entweder', [0, 255, 255, 0]],
  ] as const)('%s', (weise, soll) => {
    expect([...verknuepfen(a, b, weise)]).toEqual(soll);
  });
});

describe('Muster', () => {
  it('füllt ungefähr den gewählten Anteil, jede Art', () => {
    for (const art of MUSTER_ARTEN.filter((x) => x !== 'kachel')) {
      const wenig = anteil(musterMaske(200, 200, { ...MUSTER_VORGABE, art, anteil: 0.2 }));
      const viel = anteil(musterMaske(200, 200, { ...MUSTER_VORGABE, art, anteil: 0.7 }));
      expect(wenig, art).toBeGreaterThan(0.01);
      expect(viel, art).toBeGreaterThan(wenig);
      expect(viel, art).toBeLessThan(1);
    }
  });
  it('macht aus einem Ausschnitt eine Kachel, die das Lesen übersteht', () => {
    const maske = new Uint8Array(100).fill(0).map((_, i) => (i % 10 < 5 ? 255 : 0));
    const k = kachelAus(maske, 10, { x: 0, y: 0, b: 10, h: 10 });
    expect(anteil(kachelBytes(k))).toBeCloseTo(0.5, 1);
    expect(kachelnLesen(JSON.parse(JSON.stringify([k])))).toEqual([k]);
    expect(kachelnLesen([{ id: 'x' }, null, 5])).toEqual([]);
    expect(kachelnLesen('kaputt')).toEqual([]);
  });
});

describe('Ebenenmaske', () => {
  it('steht im Bild und übersteht Schreiben und Lesen', () => {
    const b = bildNeu('Ebene');
    b.ebenen[0].maske = { id: 'm1', datei: 'maske-m1.png', an: false, stand: 3 };
    expect(bildLesen(bildSchreiben(b))?.ebenen[0].maske).toEqual(b.ebenen[0].maske);
  });
  it('nimmt keine Datei außerhalb des Ordners', () => {
    const b = bildNeu('Ebene');
    b.ebenen[0].maske = { id: 'm1', datei: '../fremd.png', an: true, stand: 1 };
    expect(bildLesen(bildSchreiben(b))?.ebenen[0].maske).toBeUndefined();
  });
});

describe('Vorlagen', () => {
  const v: Vorlage = { name: 'Rad', objekte: [kreis], schriften: [], beigaben: new Map(), klein: Uint8Array.of(1, 2, 3) };
  it('kommt so heraus, wie sie hineinging', () => {
    const r = vorlageLesen(vorlagePacken(v));
    expect(r?.name).toBe('Rad');
    expect(r?.objekte).toHaveLength(1);
    expect([...(r?.klein ?? [])]).toEqual([1, 2, 3]);
    expect(r?.entfernt).toBeUndefined();
  });
  it('merkt sich, dass sie entfernt ist, und behält den Inhalt', () => {
    const r = vorlageLesen(vorlagePacken({ ...v, entfernt: true }));
    expect(r?.entfernt).toBe(true);
    expect(r?.objekte).toHaveLength(1);
  });
  it('weist Fremdes und Leeres ab', () => {
    expect(vorlageLesen(Uint8Array.of(1, 2, 3))).toBeNull();
    expect(vorlageLesen(vorlagePacken({ ...v, objekte: [] }))).toBeNull();
  });
});

describe('Messen', () => {
  const quadrat = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
  it('misst Winkel, Weg und Fläche', () => {
    expect(winkelZwischen({ x: 10, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 10 })).toBeCloseTo(90);
    expect(zugMessen(quadrat, false)).toMatchObject({ laenge: 30 });
    expect(zugMessen(quadrat, true)).toMatchObject({ laenge: 40, flaeche: 100 });
  });
  it('misst einen angetippten Kreis und daneben nichts', () => {
    expect(formMessen([kreis], { x: 150, y: 100 }, 5)).not.toBeNull();
    expect(formMessen([kreis], { x: 400, y: 400 }, 5)).toBeNull();
  });
});

describe('Antworten von Bildarchiv', () => {
  it('liest Sammlungen und Bilder und lässt Unbrauchbares weg', () => {
    expect(sammlungenLesen([{ name: 'Malerei', anzahl: 2, eigen: true }, { anzahl: 3 }, null])).toEqual([{ name: 'Malerei', anzahl: 2, eigen: true }]);
    expect(sammlungenLesen({})).toBeNull();
    expect(bilderSeiteLesen({ eintraege: [{ id: 'a', titel: '', breite: 10.4, hoehe: -1 }, 5], gesamt: 1 })).toEqual({ bilder: [{ id: 'a', titel: 'a', breite: 10, hoehe: null, frei: false, vektor: false }], gesamt: 1 });
    expect(bilderSeiteLesen({ eintraege: [{ id: 'b', format: 'SVG', frei: true }], gesamt: 1 })?.bilder[0]).toMatchObject({ vektor: true, frei: true });
    expect(bilderSeiteLesen(null)).toBeNull();
  });
});
