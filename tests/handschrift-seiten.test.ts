/**
 * Seiten im Blatt. Ein Blatt ist in Seiten gleicher Größe geteilt (800 x 1200), die Datei nennt keine
 * Seitenzahl; ältere Blätter bekommen beim Öffnen Seiten, ohne dass sich die Datei ändert; "+" hängt genau eine Seite
 * an; das Blatt wächst beim Schreiben nicht mehr; Blättern geht durch die Seiten und im Stapel über die Blattgrenzen.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aufSeiteGehalten } from '../src/handschrift/auswahl';
import { leistenBild, schritt, type Lage } from '../src/handschrift/blaettern';
import { blattLesen, blattSchreiben } from '../src/handschrift/format/svg';
import { formRahmen } from '../src/handschrift/formen/geometrie';
import { formAus } from '../src/handschrift/formen/modell';
import { neuesBlatt, rahmenVon, strichGestuft, type Blatt, type Strich } from '../src/handschrift/modell';
import { amRechtenRand, breiteBeimLesen, hoeheAllerSeiten, noetigeBreite, noetigeHoehe, seitenRahmen, seitenZahl, seiteAnfuegbar } from '../src/handschrift/seiten';
import { befehlHinzu, befehlSeiteAnfuegen, Verlauf } from '../src/handschrift/verlauf';
import { VORGABEN } from '../src/handschrift/vorgaben';
import { handschriftZusammenfuehren } from '../src/handschrift/zusammenfuehren';
import { Schreibflaeche } from '../src/oberflaeche/schreibseite/flaeche';
import { seiteAusZiel, seitenzielNehmen, seitenzielSetzen } from '../src/oberflaeche/schreibseite/seitenziel';

/** Waagrechter Strich von x0 bis x1 in Höhe y. */
function strich(id: string, y: number, x0 = 100, x1 = 300): Strich {
  return strichGestuft({
    id, werkzeug: 'fueller', farbe: 'text', staerke: 3.5, beginn: 1_765_000_000_000, ohneDruck: false,
    punkte: [{ x: x0, y, t: 0, druck: 0.5, azimut: 0, hoehe: 1 }, { x: (x0 + x1) / 2, y, t: 8, druck: 0.5, azimut: 0, hoehe: 1 }, { x: x1, y, t: 16, druck: 0.5, azimut: 0, hoehe: 1 }],
  });
}

function blatt(hoehe: number, ...striche: Strich[]): Blatt {
  const b = neuesBlatt();
  b.hoehe = hoehe;
  b.striche = striche;
  return b;
}

function lesen(text: string): Blatt {
  const r = blattLesen(text);
  if (!r.ok) throw new Error(r.grund);
  return r.blatt;
}

describe('Seitenteilung', () => {
  it('ein neues Blatt ist eine Seite 800 x 1200, die Seitenhöhe steht in den Vorgaben', () => {
    const b = neuesBlatt();
    expect([b.breite, b.hoehe]).toEqual([800, 1200]);
    expect(VORGABEN.blatt.seitenhoehe).toBe(1200);
    expect(seitenZahl(b)).toBe(1);
    expect(seitenRahmen(b, 0)).toEqual({ x0: 0, y0: 0, x1: 800, y1: 1200 });
  });

  it('die Seitenzahl ist die Höhe durch die Seitenhöhe, aufgerundet', () => {
    expect(seitenZahl(blatt(2400))).toBe(2);
    expect(seitenZahl(blatt(2000))).toBe(2);
    expect(seitenZahl(blatt(1200.004))).toBe(1);
    expect(seitenZahl(blatt(3601))).toBe(4);
    expect(seitenZahl(blatt(100))).toBe(1);
    expect(seitenRahmen(blatt(2000), 1)).toEqual({ x0: 0, y0: 1200, x1: 800, y1: 2400 });
    // Außerhalb der Seiten gilt die nächste vorhandene.
    expect(seitenRahmen(blatt(2000), 7).y0).toBe(1200);
    expect(seitenRahmen(blatt(2000), -2).y0).toBe(0);
    expect(hoeheAllerSeiten(blatt(2000))).toBe(2400);
  });

  it('eine Heftseite ist genau eine Seite in ihrer Größe und bekommt keine dazu', () => {
    const seite = { ...neuesBlatt(), fest: true, breite: 800, hoehe: 1135 };
    expect(seitenZahl(seite)).toBe(1);
    expect(seitenRahmen(seite, 3)).toEqual({ x0: 0, y0: 0, x1: 800, y1: 1135 });
    expect(seiteAnfuegbar(seite)).toBe(false);
    expect(seiteAnfuegbar(neuesBlatt())).toBe(true);
  });
});

describe('Das Blatt wächst nicht mehr von selbst', () => {
  it('unten auf der letzten Seite geschrieben bleibt die Höhe, auch über den Rand hinaus', () => {
    const b = neuesBlatt();
    expect(noetigeHoehe(b, [strich('a', 1150)])).toBe(1200);
    // Der Strich beginnt auf der Seite und rutscht unten hinaus: keine neue Seite.
    const rutscht = { ...strich('b', 1190), punkte: [{ x: 100, y: 1190, t: 0, druck: 0.5, azimut: 0, hoehe: 1 }, { x: 120, y: 1400, t: 9, druck: 0.5, azimut: 0, hoehe: 1 }] };
    expect(noetigeHoehe(b, [rutscht])).toBe(1200);
    new Verlauf().ausfuehren(b, befehlHinzu([strich('c', 1180), rutscht]));
    expect(b.hoehe).toBe(1200);
  });

  it('am rechten Rand geschrieben bleibt die Breite', () => {
    const b = neuesBlatt();
    new Verlauf().ausfuehren(b, befehlHinzu([strich('a', 300, 700, 1150)]));
    expect(b.breite).toBe(800);
    // Nur was ganz rechts neben dem Blatt beginnt (ältere Fassung), verbreitert es auf volle Hundert.
    expect(noetigeBreite(b, [strich('b', 300, 900, 1150)])).toBe(1200);
  });

  it('auf der angebrochenen letzten Seite eines alten Blatts geschrieben, rundet die Höhe auf volle Seiten', () => {
    const b = blatt(2000);
    expect(noetigeHoehe(b, [strich('a', 1500)])).toBe(2000);
    const v = new Verlauf();
    v.ausfuehren(b, befehlHinzu([strich('a', 2200)]));
    expect(b.hoehe).toBe(2400);
    v.rueckgaengig(b);
    expect(b.hoehe).toBe(2000);
  });

  it('Inhalt, der auf einer späteren Seite beginnt (anderes Gerät, Import), bekommt seine Seite', () => {
    expect(noetigeHoehe(neuesBlatt(), [strich('a', 4000)])).toBe(4800);
  });
});

describe('Rechter Rand (Entscheidung "Am Rand enden")', () => {
  /** Strich durch die Punkte (x, y), Zeit 10 ms je Punkt. */
  function zugStrich(id: string, punkte: [number, number][]): Strich {
    return strichGestuft({
      id, werkzeug: 'fueller', farbe: 'text', staerke: 3.5, beginn: 1_765_000_000_000, ohneDruck: false,
      punkte: punkte.map(([x, y], i) => ({ x, y, t: i * 10, druck: 0.5, azimut: 0, hoehe: 1 })),
    });
  }

  it('ein altes Blatt mit Schrift rechts über der gespeicherten Breite bleibt beim Lesen so breit wie früher, die Datei bleibt', () => {
    // Die Tinte reicht eine halbe Strichstärke über den letzten Punkt hinaus, bis 1051,75.
    const text = blattSchreiben({ ...blatt(3600, strich('a', 300, 700, 1050)), breite: 800 });
    expect(lesen(text).breite).toBe(1100);
    expect(breiteBeimLesen({ fest: false, breite: 800 }, [strich('b', 300, 100, 790)])).toBe(800);
    expect(breiteBeimLesen({ fest: true, breite: 800 }, [strich('c', 300, 700, 1100)])).toBe(800);
  });

  it('ein neuer Strich endet am rechten Rand, die Zeit des Teils beginnt bei seinem ersten Punkt', () => {
    // Stärke 3,5: Der letzte Punkt liegt 1,75 vor der Kante, dort endet die Tinte.
    const ganz = zugStrich('g', [[100, 300], [500, 300]]);
    expect(amRechtenRand(ganz, 800)).toEqual([ganz]);
    const [hinaus] = amRechtenRand(zugStrich('h', [[700, 300], [780, 300], [900, 300]]), 800);
    expect(hinaus.id).toBe('h');
    expect(hinaus.punkte.map((p) => [p.x, p.y])).toEqual([[700, 300], [780, 300], [798.25, 300]]);
    expect(rahmenVon(hinaus).x1).toBeCloseTo(800, 6);
    const [herein] = amRechtenRand(zugStrich('r', [[898.25, 300], [848.25, 300], [698.25, 300]]), 800);
    expect(herein.punkte.map((p) => p.x)).toEqual([798.25, 698.25]);
    expect(herein.punkte[0].t).toBe(0);
    expect(herein.beginn).toBe(1_765_000_000_000 + 13);
    const zwei = amRechtenRand(zugStrich('z', [[698.25, 300], [898.25, 300], [698.25, 400]]), 800);
    expect(zwei.map((s) => s.punkte.map((p) => p.x))).toEqual([[698.25, 798.25], [798.25, 698.25]]);
    expect(zwei[0].id).toBe('z');
    expect(zwei[1].id).not.toBe('z');
    expect(amRechtenRand(zugStrich('d', [[850, 300], [900, 300]]), 800)).toEqual([]);
  });
});

describe('"+" hängt genau eine Seite an', () => {
  it('als Schritt mit Rückgängig und Wiederholen', () => {
    const b = neuesBlatt();
    const v = new Verlauf();
    v.ausfuehren(b, befehlSeiteAnfuegen());
    expect([b.hoehe, seitenZahl(b)]).toEqual([2400, 2]);
    v.ausfuehren(b, befehlSeiteAnfuegen());
    expect(seitenZahl(b)).toBe(3);
    v.rueckgaengig(b);
    expect([b.hoehe, seitenZahl(b)]).toEqual([2400, 2]);
    v.wiederholen(b);
    expect(b.hoehe).toBe(3600);
  });

  it('ein altes Blatt mit angebrochener letzter Seite bekommt eine volle dazu', () => {
    const b = blatt(2000);
    befehlSeiteAnfuegen().tun(b);
    expect([b.hoehe, seitenZahl(b)]).toEqual([3600, 3]);
  });

  it('Rückgängig nimmt die Seite nicht unter Schrift weg, die ein anderes Gerät dort schrieb', () => {
    const b = neuesBlatt();
    const v = new Verlauf();
    v.ausfuehren(b, befehlSeiteAnfuegen());
    b.striche = [...b.striche, strich('fremd', 1500)];
    v.anpassen(b);
    v.rueckgaengig(b);
    expect(b.hoehe).toBe(2400);
  });

  it('nach einem Stand von außen (dieselbe Höhe, ein Strich mehr) bleibt "+" rückgängig zu machen', () => {
    const b = neuesBlatt();
    const v = new Verlauf();
    v.ausfuehren(b, befehlSeiteAnfuegen());
    const aussen = lesen(blattSchreiben({ ...b, striche: [strich('fremd', 300)] }));
    v.anpassen(aussen);
    expect(v.kannRueckgaengig).toBe(true);
    v.rueckgaengig(aussen);
    expect([aussen.hoehe, aussen.striche.map((s) => s.id)]).toEqual([1200, ['fremd']]);
  });

  it('die Datei trägt danach die neue Höhe, sonst nichts Neues', () => {
    const b = neuesBlatt();
    const vorher = blattSchreiben(b);
    befehlSeiteAnfuegen().tun(b);
    const nachher = blattSchreiben(b);
    expect(nachher).toContain('"hoehe":2400');
    // Das Papier reicht über die neue Seite, es steht in der Zeile nach dem Kopf.
    const ohnePapier = (t: string) => t.replace(/<\/metadata>\n[^\n]*\n/, '</metadata>\n').replace(/height="[^"]*"/g, '');
    expect(ohnePapier(nachher.replaceAll('2400', '1200'))).toBe(ohnePapier(vorher));
  });
});

describe('Vorhandene Blätter', () => {
  it('bekommen beim Lesen Seiten, die Datei bleibt Zeichen für Zeichen', () => {
    const alt = blatt(2000, strich('a', 300), strich('b', 1900));
    const text = blattSchreiben(alt);
    const b = lesen(text);
    expect(b.hoehe).toBe(2000);
    expect(seitenZahl(b)).toBe(2);
    expect(blattSchreiben(b)).toBe(text);
  });

  it('ein Strich zwischen zwei Seiten bleibt ganz, beide Seiten zeigen ihn', () => {
    const quer = { ...strich('q', 1180), punkte: [{ x: 100, y: 1150, t: 0, druck: 0.5, azimut: 0, hoehe: 1 }, { x: 120, y: 1260, t: 9, druck: 0.5, azimut: 0, hoehe: 1 }] };
    const b = lesen(blattSchreiben(blatt(2400, quer)));
    expect(b.striche[0].punkte).toHaveLength(2);
    expect(b.hoehe).toBe(2400);
  });

  it('zusammengeführt: eine angefügte leere Seite geht nicht verloren, es gilt die größere Höhe', () => {
    const basis = blattSchreiben(neuesBlatt());
    const plus = neuesBlatt();
    befehlSeiteAnfuegen().tun(plus);
    const schrift = neuesBlatt();
    befehlHinzu([strich('s', 500)]).tun(schrift);
    for (const [a, c] of [[plus, schrift], [schrift, plus]]) {
      const z = lesen(handschriftZusammenfuehren(basis, blattSchreiben(a), blattSchreiben(c)) ?? '');
      expect([z.hoehe, seitenZahl(z), z.striche.map((s) => s.id)]).toEqual([2400, 2, ['s']]);
    }
  });

  it('zusammengeführt: hängen beide Geräte eine Seite an, hat das Blatt zwei Seiten und beide Schriften', () => {
    const basis = blattSchreiben(neuesBlatt());
    const a = neuesBlatt();
    befehlSeiteAnfuegen().tun(a);
    befehlHinzu([strich('a', 1400)]).tun(a);
    const c = neuesBlatt();
    befehlSeiteAnfuegen().tun(c);
    befehlHinzu([strich('c', 1500)]).tun(c);
    const text = handschriftZusammenfuehren(basis, blattSchreiben(a), blattSchreiben(c));
    const z = lesen(text ?? '');
    expect(seitenZahl(z)).toBe(2);
    expect(z.striche.map((s) => s.id).sort()).toEqual(['a', 'c']);
  });
});

describe('Auswahl an der Seitengrenze ziehen', () => {
  const seite1 = { x0: 0, y0: 0, x1: 800, y1: 1200 };
  it('ragt sie über die Grenze, folgt sie dem Stift ohne Sprung und rückt nur nicht weiter hinaus', () => {
    const r = { x0: 100, y0: 1100, x1: 300, y1: 1300 };
    expect(aufSeiteGehalten(r, 1, 0, seite1)).toEqual({ dx: 1, dy: 0 });
    expect(aufSeiteGehalten(r, 0, 30, seite1)).toEqual({ dx: 0, dy: 0 });
    expect(aufSeiteGehalten(r, 0, -50, seite1)).toEqual({ dx: 0, dy: -50 });
    expect(aufSeiteGehalten(r, 0, -2000, seite1)).toEqual({ dx: 0, dy: -1100 });
  });

  it('ganz auf der Seite bleibt sie auf ihr; Einfügen holt sie ganz auf die Seite', () => {
    expect(aufSeiteGehalten({ x0: 100, y0: 1000, x1: 300, y1: 1100 }, 0, 500, seite1)).toEqual({ dx: 0, dy: 100 });
    expect(aufSeiteGehalten({ x0: 100, y0: 1100, x1: 300, y1: 1300 }, 0, 0, seite1, true)).toEqual({ dx: 0, dy: -100 });
  });
});

describe('Blättern', () => {
  const lose = (seite: number, seiten: number): Lage => ({ seite, seiten, reihe: null });
  const imStapel = (seite: number, seiten: number, index: number, anzahl: number): Lage => ({ seite, seiten, reihe: { art: 'stapel', index, anzahl } });

  it('ein loses Blatt blättert durch seine Seiten und endet an der ersten und letzten', () => {
    expect(schritt(lose(0, 3), 1)).toEqual({ art: 'seite', seite: 1 });
    expect(schritt(lose(1, 3), -1)).toEqual({ art: 'seite', seite: 0 });
    expect(schritt(lose(2, 3), 1)).toBeNull();
    expect(schritt(lose(0, 3), -1)).toBeNull();
  });

  it('im Stapel nach der letzten Seite zum nächsten Blatt, vor der ersten zum vorigen auf dessen letzte Seite', () => {
    expect(schritt(imStapel(1, 3, 2, 5), 1)).toEqual({ art: 'seite', seite: 2 });
    expect(schritt(imStapel(2, 3, 2, 5), 1)).toEqual({ art: 'reihe', richtung: 1, ankunft: 'erste' });
    expect(schritt(imStapel(0, 3, 2, 5), -1)).toEqual({ art: 'reihe', richtung: -1, ankunft: 'letzte' });
    expect(schritt(imStapel(2, 3, 4, 5), 1)).toBeNull();
    expect(schritt(imStapel(0, 1, 0, 5), -1)).toBeNull();
  });

  it('die Leiste: Stelle, Pfeile und "+" auf der letzten Seite, wie im Heft', () => {
    const darf = { blatt: true, heft: true };
    const mitte = leistenBild(lose(1, 3), darf);
    expect(mitte).toMatchObject({ stelle: { i: 2, n: 3 }, seite: null, anfuegen: null, vorZiel: 'seite', sichtbar: true, wischen: true });
    const letzte = leistenBild(lose(2, 3), darf);
    expect(letzte).toMatchObject({ vor: null, anfuegen: 'blatt', anfuegenStattVor: true });
    // Ein neues Blatt mit einer Seite zeigt die Leiste wegen "+"; ohne Schreibrecht bleibt sie weg.
    expect(leistenBild(lose(0, 1), darf)).toMatchObject({ sichtbar: true, anfuegen: 'blatt', wischen: false });
    expect(leistenBild(lose(0, 1), { blatt: false, heft: false }).sichtbar).toBe(false);
  });

  it('im Stapel steht auf der letzten Seite "+" vor dem Pfeil zum nächsten Blatt', () => {
    const b = leistenBild(imStapel(2, 3, 1, 4), { blatt: true, heft: false });
    expect(b).toMatchObject({ anfuegen: 'blatt', anfuegenStattVor: false, vorZiel: 'blatt', stelle: { i: 2, n: 4 }, seite: { i: 3, n: 3 } });
    expect(leistenBild(imStapel(0, 1, 1, 4), { blatt: true, heft: false })).toMatchObject({ zurueckZiel: 'blatt', seite: null });
  });

  it('im Heft blättert es von Heftseite zu Heftseite, "+" an der letzten fügt dem Heft eine an', () => {
    const heft = (index: number): Lage => ({ seite: 0, seiten: 1, reihe: { art: 'heft', index, anzahl: 3 } });
    expect(schritt(heft(1), 1)).toEqual({ art: 'reihe', richtung: 1, ankunft: 'erste' });
    expect(leistenBild(heft(2), { blatt: false, heft: true })).toMatchObject({ anfuegen: 'heft', anfuegenStattVor: true, vorZiel: 'seite' });
    expect(leistenBild(heft(1), { blatt: false, heft: true }).anfuegen).toBeNull();
  });

  it('das Seitenziel gilt einmal und nur für sein Blatt, ein anderes Blatt lässt es verfallen', () => {
    seitenzielSetzen('Handschrift/A.handschrift.svg', 'letzte');
    expect(seitenzielNehmen('Handschrift/A.handschrift.svg')).toBe('letzte');
    expect(seitenzielNehmen('Handschrift/A.handschrift.svg')).toBeUndefined();
    seitenzielSetzen('Handschrift/A.handschrift.svg', 3);
    expect(seitenzielNehmen('Handschrift/B.handschrift.svg')).toBeUndefined();
    expect(seitenzielNehmen('Handschrift/A.handschrift.svg')).toBeUndefined();
    expect([seiteAusZiel(undefined, 4), seiteAusZiel('letzte', 4), seiteAusZiel(3, 4), seiteAusZiel(9, 4), seiteAusZiel(0, 4)]).toEqual([0, 3, 2, 3, 0]);
  });
});

describe('Schreibfläche mit Seiten', () => {
  let el: HTMLDivElement;
  let flaeche: Schreibflaeche;
  const geaendert = vi.fn();

  function zeiger(typ: string, id: number, x: number, y: number): PointerEvent {
    return new PointerEvent(typ, { pointerType: 'pen', pointerId: id, clientX: x, clientY: y, pressure: 0.5, button: 0, buttons: typ === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true });
  }

  function zeichnen(id: number, y0: number, y1 = y0): void {
    el.dispatchEvent(zeiger('pointerdown', id, 10, y0));
    for (let i = 1; i <= 6; i++) el.dispatchEvent(zeiger('pointermove', id, 10 + i * 5, y0 + ((y1 - y0) * i) / 6));
    el.dispatchEvent(zeiger('pointerup', id, 40, y1));
  }

  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => setTimeout(() => f(0), 0) as unknown as number);
    vi.stubGlobal('cancelAnimationFrame', (n: number) => clearTimeout(n));
    el = document.createElement('div');
    document.body.append(el);
    geaendert.mockClear();
    flaeche = new Schreibflaeche(el, blatt(3600), { werkzeug: 'fueller', farbe: 'text', staerke: 3.5, radierer: 24 },
      { geaendert, zustand: () => {}, hinweis: () => {} }, { lesen: false, mausZeichnet: false });
  });

  afterEach(() => {
    flaeche.zerstoeren();
    el.remove();
    vi.unstubAllGlobals();
  });

  it('zeigt die erste Seite und schreibt auf der Seite, die offen ist', () => {
    expect([flaeche.seite, flaeche.seiten]).toEqual([0, 3]);
    flaeche.seiteZeigen(1);
    expect(flaeche.seite).toBe(1);
    zeichnen(1, 20);
    expect(flaeche.blatt.striche).toHaveLength(1);
    const y = flaeche.blatt.striche[0].punkte[0].y;
    expect(y).toBeGreaterThan(1200);
    expect(y).toBeLessThan(2400);
    expect(flaeche.blatt.hoehe).toBe(3600);
  });

  it('ein Strich ganz neben der offenen Seite entsteht nicht', () => {
    flaeche.seiteZeigen(2);
    flaeche.einpassen();
    // Über der Seite (auf dem Tisch, falls dort zu sehen) gezeichnet: nichts.
    zeichnen(2, -300, -200);
    expect(flaeche.blatt.striche).toHaveLength(0);
    expect(geaendert).not.toHaveBeenCalled();
  });

  it('"+" hängt genau eine Seite an und zeigt sie, Rückgängig nimmt sie wieder weg', () => {
    flaeche.seiteZeigen(2);
    flaeche.seiteAnfuegen();
    expect([flaeche.seite, flaeche.seiten, flaeche.blatt.hoehe]).toEqual([3, 4, 4800]);
    expect(geaendert).toHaveBeenCalledTimes(1);
    flaeche.rueckgaengig();
    expect([flaeche.seite, flaeche.seiten, flaeche.blatt.hoehe]).toEqual([2, 3, 3600]);
  });

  it('Wischen meldet die Richtung, die Fläche blättert nicht selbst', () => {
    const blaettern = vi.fn();
    flaeche.zerstoeren();
    flaeche = new Schreibflaeche(el, blatt(3600), { werkzeug: 'fueller', farbe: 'text', staerke: 3.5, radierer: 24 },
      { geaendert, zustand: () => {}, hinweis: () => {}, blaettern }, { lesen: false, mausZeichnet: false });
    flaeche.blaettern(1);
    expect(blaettern).toHaveBeenCalledWith(1);
    expect(flaeche.seite).toBe(0);
  });

  /** Zug des Stifts durch Punkte in Blattpixeln (umgerechnet in Pixel der Fläche; die offene Seite steht oben). */
  function zug(id: number, punkte: [number, number][]): void {
    const z = flaeche.zoom;
    const oben = flaeche.seite * VORGABEN.blatt.seitenhoehe;
    const schirm = ([x, y]: [number, number]): [number, number] => [x * z, (y - oben) * z];
    el.dispatchEvent(zeiger('pointerdown', id, ...schirm(punkte[0])));
    for (const p of punkte.slice(1)) el.dispatchEvent(zeiger('pointermove', id, ...schirm(p)));
    el.dispatchEvent(zeiger('pointerup', id, ...schirm(punkte[punkte.length - 1])));
  }

  function werkzeug(w: 'radierer' | 'lasso'): void {
    flaeche.wahl = { ...flaeche.wahl, werkzeug: w, radierer: 40 };
    flaeche.werkzeugGesetzt();
  }

  it('der Radierer wirkt nur auf der offenen Seite, auf dem Tisch darunter (Bereich der nächsten Seite) nicht', () => {
    flaeche.blattSetzen(blatt(3600, strich('s1', 600), strich('s2', 1300)));
    werkzeug('radierer');
    const kreis = el.querySelector('.sf-radierer') as SVGCircleElement;
    // Auf dem Tisch unter Seite 1 über den Strich von Seite 2: nichts geht weg, kein Kreis zu sehen.
    zug(1, [[100, 1300], [200, 1300], [300, 1300]]);
    expect(flaeche.blatt.striche.map((s) => s.id)).toEqual(['s1', 's2']);
    expect(kreis.hasAttribute('hidden')).toBe(true);
    expect(geaendert).not.toHaveBeenCalled();
    // Knapp über der Seitengrenze reicht der Kreis über den Strich der nächsten Seite: Er bleibt, er ist nicht zu sehen.
    flaeche.blattSetzen(blatt(3600, strich('s1', 600), strich('s2', 1205)));
    zug(2, [[100, 1195], [300, 1195]]);
    expect(flaeche.blatt.striche.map((s) => s.id)).toEqual(['s1', 's2']);
    // Auf der Seite radiert er wie immer.
    zug(3, [[100, 600], [300, 600]]);
    expect(flaeche.blatt.striche.map((s) => s.id)).toEqual(['s2']);
    // Auf Seite 2 nimmt er den Strich von Seite 2.
    flaeche.seiteZeigen(1);
    zug(4, [[100, 1205], [300, 1205]]);
    expect(flaeche.blatt.striche).toHaveLength(0);
  });

  it('ein Strich über der Seitengrenze ist auf beiden Seiten zu sehen und lässt sich auf beiden radieren', () => {
    const quer = { ...strich('q', 1150), punkte: [{ x: 200, y: 1150, t: 0, druck: 0.5, azimut: 0, hoehe: 1 }, { x: 200, y: 1260, t: 9, druck: 0.5, azimut: 0, hoehe: 1 }] };
    flaeche.blattSetzen(blatt(3600, quer));
    werkzeug('radierer');
    zug(1, [[150, 1160], [200, 1160], [250, 1160]]);
    expect(flaeche.blatt.striche).toHaveLength(0);
    flaeche.blattSetzen(blatt(3600, { ...quer, id: 'q2' }));
    flaeche.seiteZeigen(1);
    zug(2, [[150, 1250], [200, 1250], [250, 1250]]);
    expect(flaeche.blatt.striche).toHaveLength(0);
  });

  it('das Lasso wählt nur auf der offenen Seite, auf dem Tisch beginnt keines', () => {
    flaeche.blattSetzen(blatt(3600, strich('s1', 1100), strich('s2', 1300)));
    werkzeug('lasso');
    const lasso = el.querySelector('.sf-lasso') as SVGPathElement;
    // Ganz auf dem Tisch unter Seite 1 um den Strich von Seite 2: kein Lasso, keine Auswahl.
    zug(1, [[50, 1250], [400, 1250], [400, 1350], [50, 1350], [50, 1250]]);
    expect(flaeche.gewaehlt).toHaveLength(0);
    expect(lasso.hasAttribute('hidden')).toBe(true);
    // Auf der Seite begonnen und über die Grenze gezogen: gewählt wird nur, was die offene Seite berührt.
    zug(2, [[50, 1050], [400, 1050], [400, 1350], [50, 1350], [50, 1050]]);
    expect(flaeche.gewaehlt.map((s) => s.id)).toEqual(['s1']);
    flaeche.auswahlLoeschen();
    expect(flaeche.blatt.striche.map((s) => s.id)).toEqual(['s2']);
  });

  it('eine Form auf der nächsten Seite lässt sich vom Tisch aus weder antippen noch radieren', () => {
    const b = blatt(3600);
    b.formen = [formAus({ art: 'rechteck', kasten: { cx: 200, cy: 1300, breite: 200, hoehe: 100, drehung: 0 }, fuellung: false }, { farbe: 'text', staerke: 3.5, fuellung: true, beginn: 1_765_000_000_000 })];
    flaeche.blattSetzen(b);
    const z = flaeche.zoom;
    flaeche.tippen({ x: 200 * z, y: 1300 * z } as never);
    expect(flaeche.formen.gewaehlt).toBeNull();
    werkzeug('radierer');
    zug(1, [[150, 1300], [250, 1300]]);
    expect(flaeche.blatt.formen).toHaveLength(1);
    // Auf Seite 2 ist sie zu sehen und lässt sich wählen.
    flaeche.seiteZeigen(1);
    flaeche.tippen({ x: 200 * z, y: (1300 - 1200) * z } as never);
    expect(flaeche.formen.gewaehlt?.id).toBe(b.formen[0].id);
  });

  it('eine Auswahl über der Seitengrenze springt beim Ziehen nicht auf die Seite und bleibt beim Loslassen, wo sie ist', () => {
    const quer = { ...strich('q', 1100), punkte: [{ x: 200, y: 1100, t: 0, druck: 0.5, azimut: 0, hoehe: 1 }, { x: 220, y: 1300, t: 9, druck: 0.5, azimut: 0, hoehe: 1 }] };
    flaeche.blattSetzen(blatt(3600, quer));
    werkzeug('lasso');
    // Auf der Seite begonnen, darf das Lasso über den Rand reichen; der Strich berührt die offene Seite.
    zug(1, [[150, 1000], [300, 1000], [300, 1350], [150, 1350], [150, 1000]]);
    expect(flaeche.gewaehlt.map((s) => s.id)).toEqual(['q']);
    // Um 2 Pixel nach rechts gezogen: nur 2 Pixel nach rechts, nicht 100 nach oben.
    zug(2, [[210, 1150], [211, 1150], [212, 1150]]);
    expect(flaeche.blatt.striche[0].punkte.map((p) => [p.x, p.y])).toEqual([[202, 1100], [222, 1300]]);
    // Weiter nach unten (hinaus) geht es nicht, nach oben (auf die Seite) schon.
    zug(3, [[210, 1150], [210, 1200]]);
    expect(flaeche.blatt.striche[0].punkte[0].y).toBe(1100);
    zug(4, [[210, 1150], [210, 1120]]);
    expect(flaeche.blatt.striche[0].punkte[0].y).toBe(1070);
  });

  it('ein altes breites Blatt behält beim Öffnen und Blättern seine Breite, ohne dass sich die Datei ändert', () => {
    flaeche.blattSetzen(lesen(blattSchreiben({ ...blatt(3600, strich('a', 300, 700, 1050)), breite: 800 })));
    flaeche.seiteZeigen(1);
    flaeche.seiteZeigen(0);
    expect(flaeche.blatt.breite).toBe(1100);
    expect(geaendert).not.toHaveBeenCalled();
  });

  it('über den rechten Rand geschrieben endet der Strich an der Kante, das Blatt bleibt auch nach dem Neulesen so breit', () => {
    flaeche.blattSetzen(blatt(3600));
    zug(1, [[600, 300], [700, 300], [790, 300], [860, 300], [940, 300]]);
    const s = flaeche.blatt.striche[0];
    expect(rahmenVon(s).x1).toBeLessThanOrEqual(800);
    expect(rahmenVon(s).x1).toBeGreaterThan(799);
    const neu = lesen(blattSchreiben(flaeche.blatt));
    expect([neu.breite, flaeche.blatt.breite]).toEqual([800, 800]);
  });

  it('eine aufgezogene Form endet am rechten Rand der Seite', () => {
    flaeche.blattSetzen(blatt(3600));
    flaeche.wahl = { ...flaeche.wahl, werkzeug: 'formen', formArt: 'rechteck' };
    flaeche.werkzeugGesetzt();
    zug(1, [[600, 300], [700, 350], [900, 400], [950, 420]]);
    expect(flaeche.blatt.formen).toHaveLength(1);
    // Sie beginnt, wo der Stift aufsetzte, und endet an der Kante (nicht als Ganzes nach links geschoben).
    const r = formRahmen(flaeche.blatt.formen[0]);
    expect(r.x1).toBeLessThanOrEqual(800.01);
    expect(r.x0).toBeGreaterThan(590);
    expect(lesen(blattSchreiben(flaeche.blatt)).breite).toBe(800);
  });

  it('InkML-Striche, die auf der letzten Seite beginnen und darüber hinaus reichen, bekommen ihre Seite; die Ansicht springt hin', () => {
    flaeche.blattSetzen(blatt(2400, strich('alt', 300)));
    const quer = { ...strich('i1', 2300), punkte: [{ x: 100, y: 2300, t: 0, druck: 0.5, azimut: 0, hoehe: 1 }, { x: 140, y: 2700, t: 9, druck: 0.5, azimut: 0, hoehe: 1 }] };
    // Er beginnt auf Seite 2 und reicht auf Seite 3, wo sonst nichts beginnt: Die Seite kommt trotzdem dazu.
    flaeche.stricheHinzufuegen([quer]);
    expect([flaeche.blatt.hoehe, flaeche.seiten, flaeche.seite]).toEqual([3600, 3, 1]);
    expect(geaendert).toHaveBeenCalledTimes(1);
    // Ein Schritt: Rückgängig nimmt Striche und Seite zurück.
    flaeche.rueckgaengig();
    expect([flaeche.blatt.hoehe, flaeche.blatt.striche.map((x) => x.id)]).toEqual([2400, ['alt']]);
    // Beginnt der Import hinter der letzten Seite, öffnet die Seite, auf der er beginnt.
    flaeche.stricheHinzufuegen([strich('i3', 4000)]);
    expect([flaeche.seiten, flaeche.seite]).toEqual([4, 3]);
  });

  it('ein Stand von außen behält die offene Seite, solange es sie gibt', () => {
    flaeche.seiteZeigen(2);
    flaeche.blattSetzen(blatt(3600, strich('fremd', 500)));
    expect(flaeche.seite).toBe(2);
    flaeche.blattSetzen(blatt(1200));
    expect([flaeche.seite, flaeche.seiten]).toEqual([0, 1]);
  });
});
