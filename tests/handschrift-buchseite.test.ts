/** Buchseite unter der Tinte: Angabe im Kopf, Kacheln, Zettel, Zusammenführen und Verlauf. */
import { describe, expect, it } from 'vitest';
import {
  blattHoehe, buchAus, ersteOffene, freierName, kachelAusgefuellt, kachelVersetzt, mitteVon, neuerZettel, rahmenGueltig, sichtRahmen, zettelBeschrieben,
  zugeordnet, zuSehen, type Buchangabe, type Kachel,
} from '../src/handschrift/buchseite';
import { formNeu, type Form } from '../src/handschrift/formen/modell';
import { blattLesen, blattSchreiben, kopfSymbolSetzen } from '../src/handschrift/format/svg';
import { neuesBlatt, type Blatt, type Strich } from '../src/handschrift/modell';
import { befehlEntfernen, befehlHinzu, befehlKacheln, Verlauf } from '../src/handschrift/verlauf';
import { handschriftZusammenfuehren } from '../src/handschrift/zusammenfuehren';

const K1: Kachel = { id: 'k1', name: '1', x: 40, y: 100, w: 300, h: 120 };
const K2: Kachel = { id: 'k2', name: '2', x: 40, y: 900, w: 300, h: 180 };

function buch(kacheln: Kachel[] = [K1, K2]): Buchangabe {
  return { buch: 7, titel: 'Übungsheft', seite: 12, gedruckt: '10', durchgang: 'd-1', hoehe: 1131, kacheln };
}

function strich(id: string, x: number, y: number, mehr: Partial<Strich> = {}): Strich {
  const p = (dx: number, t: number) => ({ x: x + dx, y, t, druck: 0.5, azimut: 0, hoehe: 1.5 });
  return { id, werkzeug: 'fueller', farbe: 'farbe-blau', staerke: 2.5, beginn: 1000, ohneDruck: false, punkte: [p(-10, 0), p(10, 16)], ...mehr };
}

function blatt(b: Buchangabe = buch(), striche: Strich[] = []): Blatt {
  return { ...neuesBlatt(), fest: true, buch: b, hoehe: blattHoehe(b), striche };
}

function gelesen(text: string): Blatt {
  const r = blattLesen(text);
  if (!r.ok) throw new Error(r.grund);
  return r.blatt;
}

describe('Datei', () => {
  it('trägt Buch, Kacheln und Zettel hin und zurück, aber kein Papier', () => {
    const b = blatt(buch([{ ...K1, zettel: neuerZettel(K1) }, K2]), [strich('s-1', 100, 150), strich('s-2', 100, 300, { zettel: 'k1' })]);
    const text = blattSchreiben(b);
    expect(text).not.toContain('kt:papier');
    expect(text).toContain('kt:zettel="k1"');
    const zurueck = gelesen(text);
    expect(zurueck.buch).toEqual(b.buch);
    expect(zurueck.striche.map((s) => s.zettel)).toEqual([undefined, 'k1']);
    expect(blattSchreiben(zurueck)).toBe(text);
  });

  it('behält unbekannte Angaben und das Buch, wenn ein Symbol dazukommt', () => {
    const b = blatt({ ...buch(), weitere: { fach: 'Mathe' } });
    const text = kopfSymbolSetzen(blattSchreiben(b), 'X') as string;
    expect(gelesen(text).buch).toEqual(b.buch);
    expect(gelesen(text).symbol).toBe('X');
  });

  it('trägt den Zettel auch an einer Form', () => {
    const form = { ...formNeu({ id: 'f-1', art: 'linie', farbe: 'text', staerke: 2, beginn: 5, a: { x: 60, y: 300 }, b: { x: 160, y: 300 } } as Form), zettel: 'k1' };
    const b = { ...blatt(buch([{ ...K1, zettel: neuerZettel(K1) }])), formen: [form] };
    expect(gelesen(blattSchreiben(b)).formen[0].zettel).toBe('k1');
  });

  it('liest nur gültige Angaben', () => {
    expect(buchAus({ buch: 7, seite: 0, hoehe: 1131, durchgang: 'd' })).toBeUndefined();
    expect(buchAus({ buch: 7, seite: 1, hoehe: 1131 })).toBeUndefined();
    const b = buchAus({ buch: 7, seite: 1, hoehe: 1131, durchgang: 'd', kacheln: [K1, K1, { id: 'x"y', x: 0, y: 0, w: 1, h: 1 }, { id: 'k3', x: 0, y: 0, w: 0, h: 1 }] });
    expect(b?.kacheln).toEqual([K1]);
  });

  it('ein gewöhnliches Blatt bleibt ohne Buch und mit Papier', () => {
    const text = blattSchreiben(neuesBlatt());
    expect(text).toContain('kt:papier');
    expect(gelesen(text).buch).toBeUndefined();
  });
});

describe('Kacheln und Zettel', () => {
  const mitZettel: Kachel = { ...K1, zettel: neuerZettel(K1) };

  it('legt den Zettel unter die Kachel; das Blatt wird nur tiefer, wo er hinausragt', () => {
    expect(mitZettel.zettel).toEqual({ x: 40, y: 226, w: 300, h: 262 });
    expect(blattHoehe(buch([mitZettel]))).toBe(1131);
    expect(blattHoehe(buch([{ ...K2, zettel: neuerZettel(K2) }]))).toBe(1348);
    expect(sichtRahmen(mitZettel)).toEqual({ x0: 40, y0: 100, x1: 340, y1: 488 });
  });

  it('zählt eine Kachel als ausgefüllt, wenn in ihr oder auf ihrem Zettel etwas steht', () => {
    const b = blatt(buch([mitZettel, K2]), [strich('s-1', 100, 300, { zettel: 'k1' })]);
    expect(kachelAusgefuellt(b, mitZettel)).toBe(true);
    expect(kachelAusgefuellt(b, K2)).toBe(false);
    expect(zettelBeschrieben(b, mitZettel)).toBe(true);
    expect(ersteOffene(b)?.id).toBe('k2');
  });

  it('ordnet nach dem Ort zu und verdeckt unter dem Zettel nur, was auf der Seite steht', () => {
    const drauf = zugeordnet(strich('s-1', 100, 300), mitZettel);
    expect(drauf.zettel).toBe('k1');
    expect(zugeordnet(drauf, null).zettel).toBeUndefined();
    const inAufgabe = strich('s-2', 100, 150);
    expect(zugeordnet(inAufgabe, mitZettel)).toBe(inAufgabe);
    expect(zuSehen(drauf, mitZettel)).toBe(true);
    expect(zuSehen(drauf, null)).toBe(false);
    expect(zuSehen(strich('s-3', 100, 300), mitZettel)).toBe(false);
    expect(zuSehen(strich('s-3', 100, 300), null)).toBe(true);
    expect(mitteVon(drauf)).toEqual({ x: 100, y: 300 });
  });

  it('hält Rahmen auf der Seite und nimmt nur einen leeren Zettel mit', () => {
    expect(rahmenGueltig({ x: -20, y: 1100, w: 100, h: 60 }, 800, 1131)).toEqual({ x: 0, y: 1071, w: 100, h: 60 });
    expect(rahmenGueltig({ x: 0, y: 0, w: 39, h: 60 }, 800, 1131)).toBeNull();
    const ziel = { x: 60, y: 200, w: 200, h: 80 };
    expect(kachelVersetzt(blatt(buch([mitZettel])), mitZettel, ziel).zettel).toEqual({ x: 60, y: 286, w: 200, h: 262 });
    const beschrieben = blatt(buch([mitZettel]), [strich('s-1', 100, 300, { zettel: 'k1' })]);
    expect(kachelVersetzt(beschrieben, mitZettel, ziel).zettel).toEqual(mitZettel.zettel);
    expect(freierName([{ ...K1, name: 'neu' }], 'neu')).toBe('neu 2');
  });
});

describe('Verlauf', () => {
  it('nimmt Kacheln zurück, ohne Striche anzufassen, und passt die Höhe an', () => {
    const b = blatt();
    const v = new Verlauf();
    v.ausfuehren(b, befehlHinzu([strich('s-1', 100, 150)]));
    v.ausfuehren(b, befehlKacheln([K1, { ...K2, zettel: neuerZettel(K2) }]));
    expect(b.hoehe).toBe(1348);
    v.rueckgaengig(b);
    expect(b.hoehe).toBe(1131);
    expect(b.buch?.kacheln).toEqual([K1, K2]);
    expect(b.striche).toHaveLength(1);
    v.wiederholen(b);
    expect(b.hoehe).toBe(1348);
  });

  it('behält die Höhe eines Zettels, der inzwischen von einem anderen Gerät kam', () => {
    const b = blatt();
    const v = new Verlauf();
    v.ausfuehren(b, befehlHinzu([strich('s-1', 100, 150)]));
    b.buch = buch([K1, { ...K2, zettel: neuerZettel(K2) }]);
    b.hoehe = blattHoehe(b.buch);
    v.anpassen(b);
    v.rueckgaengig(b);
    expect(b.striche).toHaveLength(0);
    expect(b.hoehe).toBe(1348);
  });
});

describe('Zusammenführen', () => {
  const zusammen = (basis: Blatt, eigen: Blatt, datei: Blatt): Blatt => gelesen(handschriftZusammenfuehren(blattSchreiben(basis), blattSchreiben(eigen), blattSchreiben(datei)) as string);

  it('vereint Kacheln je Kennung', () => {
    const hier = blatt(buch([{ ...K1, x: 50 }, K2]));
    const dort = blatt(buch([K1, { id: 'k3', name: 'neu', x: 400, y: 100, w: 200, h: 100 }]));
    const k = zusammen(blatt(), hier, dort).buch?.kacheln;
    expect(k?.map((x) => x.id)).toEqual(['k1', 'k3']);
    expect(k?.[0].x).toBe(50);
  });

  it('behält Kachel und Zettel, auf dem ein anderes Gerät inzwischen schrieb', () => {
    const mit = buch([{ ...K1, zettel: neuerZettel(K1) }, K2]);
    const dort = blatt(mit, [strich('s-9', 100, 300, { zettel: 'k1' })]);
    expect(zusammen(blatt(mit), blatt(buch([K1, K2])), dort).buch?.kacheln[0].zettel).toEqual(neuerZettel(K1));
    expect(zusammen(blatt(mit), blatt(buch([K2])), dort).buch?.kacheln.map((k) => k.id).sort()).toEqual(['k1', 'k2']);
  });

  it('Radieren und Schreiben auf zwei Geräten bleiben beide', () => {
    const basis = blatt(buch(), [strich('s-1', 100, 150)]);
    const hier = blatt(buch(), [strich('s-1', 100, 150)]);
    new Verlauf().ausfuehren(hier, befehlEntfernen(['s-1']));
    const dort = blatt(buch(), [strich('s-1', 100, 150), strich('s-2', 120, 150)]);
    expect(zusammen(basis, hier, dort).striche.map((s) => s.id)).toEqual(['s-2']);
  });
});
