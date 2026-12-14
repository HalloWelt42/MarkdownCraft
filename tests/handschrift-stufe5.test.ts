/**
 *, Stufe 5: Marker und Bleistift als eigene Strichart in der Datei (rückwärtsverträglich, unbekannte Arten
 * bleiben), Bleistift mit Breite und Deckung aus Druck und Neigung, Lasso (Auswahl, Verschieben, Farbe, Stärke,
 * Einfügen) mit Rückgängig je Aktion, Zwischenablage über Blätter hinweg, Zusammenführen verschobener Striche und die
 * durchscheinenden Markerfarben.
 */
import { describe, expect, it } from 'vitest';
import { abschnitte, breiteAnteil, deckung, mittlereDeckung } from '../src/handschrift/bleistift';
import {
  auswahlRahmen, einfuegeVersatz, aufSeiteGehalten, imLassoGewaehlt, kopien, staerkePaare, umfaerbenPaare, verschiebenPaare,
} from '../src/handschrift/auswahl';
import { blattAlsInkml, inkmlLesen } from '../src/handschrift/format/inkml';
import { blattLesen, blattSchreiben } from '../src/handschrift/format/svg';
import { bleistiftTeile, pfadVon } from '../src/handschrift/geometrie';
import { neuesBlatt, rahmenVon, strichArtAus, strichGestuft, type Blatt, type Punkt, type Strich, type StrichArt } from '../src/handschrift/modell';
import { befehlEntfernen, befehlErsetzen, befehlHinzu, Verlauf } from '../src/handschrift/verlauf';
import { handschriftZusammenfuehren } from '../src/handschrift/zusammenfuehren';
import { ablageInhalt, ablageText, zwischenablage } from '../src/handschrift/zwischenablage';
import { durchscheinend, farbeLesen, malfarben } from '../src/handschrift/zeichnen/farben';
import { SCHEMATA } from '../src/themen/schemata';

function punkte(n: number, x0 = 100, y0 = 200, extra: Partial<Punkt> = {}): Punkt[] {
  return Array.from({ length: n }, (_, i) => ({
    x: x0 + i * 2,
    y: y0 + Math.sin(i / 3) * 6,
    t: i * 4.2,
    druck: 0.5,
    azimut: 0.8,
    hoehe: 1.2,
    ...extra,
  }));
}

let zaehler = 0;
function strich(werkzeug: StrichArt, extra: Partial<Strich> = {}, x0 = 100, y0 = 200): Strich {
  zaehler++;
  const farbe = werkzeug === 'marker' ? 'mark-gelb' : 'text';
  const staerke = werkzeug === 'marker' ? 18 : werkzeug === 'bleistift' ? 3 : 3.5;
  return strichGestuft({ id: `s-${zaehler}`, werkzeug, farbe, staerke, beginn: 1_764_700_000_000 + zaehler, ohneDruck: false, punkte: punkte(30, x0, y0), ...extra });
}

function blattMit(...striche: Strich[]): Blatt {
  const b = neuesBlatt();
  b.striche = striche;
  return b;
}

function lesen(text: string): Blatt {
  const r = blattLesen(text);
  if (!r.ok) throw new Error(r.grund);
  return r.blatt;
}

describe('Marker und Bleistift in der Datei', () => {
  it('schreibt die Art als kt:w und liest sie zurück, Rundlauf ergibt denselben Text', () => {
    const b = blattMit(strich('fueller'), strich('marker'), strich('bleistift'));
    const text = blattSchreiben(b);
    expect(text).toContain('kt:w="marker"');
    expect(text).toContain('kt:w="bleistift"');
    const gelesen = lesen(text);
    expect(gelesen.striche.map((s) => s.werkzeug)).toEqual(['fueller', 'marker', 'bleistift']);
    expect(blattSchreiben(gelesen)).toBe(text);
  });

  it('Marker steht für fremde Betrachter durchscheinend in der Datei, Bleistift mit mittlerer Deckung', () => {
    const text = blattSchreiben(blattMit(strich('marker'), strich('bleistift', { punkte: punkte(20, 100, 200, { druck: 0.2 }) })));
    const marker = /<path [^>]*kt:w="marker"[^>]*>/.exec(text)?.[0] ?? '';
    expect(marker).toMatch(/fill="#[0-9a-f]{6}" fill-opacity="0\.\d+"/);
    const bleistift = /<path [^>]*kt:w="bleistift"[^>]*>/.exec(text)?.[0] ?? '';
    const deckungWert = Number(/fill-opacity="([\d.]+)"/.exec(bleistift)?.[1]);
    expect(deckungWert).toBeGreaterThan(0.2);
    expect(deckungWert).toBeLessThan(0.9);
  });

  it('alte Dateien ohne kt:w oder mit kt:w="fueller" lesen als Füller', () => {
    const text = blattSchreiben(blattMit(strich('fueller'))).replace(' kt:w="fueller"', '');
    expect(lesen(text).striche[0].werkzeug).toBe('fueller');
  });

  it('eine unbekannte Art (neuere Fassung) wird wie der Füller gezeichnet und bleibt beim Schreiben erhalten', () => {
    const text = blattSchreiben(blattMit(strich('fueller'))).replace('kt:w="fueller"', 'kt:w="spruehdose"');
    const b = lesen(text);
    expect(b.striche[0].werkzeug).toBe('fueller');
    expect(b.striche[0].unbekannteArt).toBe('spruehdose');
    expect(blattSchreiben(b)).toContain('kt:w="spruehdose"');
    expect(strichArtAus('"><script>')).toEqual({ werkzeug: 'fueller' });
  });

  it('übernimmt den Umriss der Datei für unveränderte Striche, aber nur schlichte Pfaddaten', () => {
    const s = strich('fueller');
    const text = blattSchreiben(blattMit(s));
    const fremd = text.replace(/ d="[^"]*"/, ' d="M1 2Q 3 4 5 6 Z"');
    expect(pfadVon(lesen(fremd).striche[0])).toBe('M1 2Q 3 4 5 6 Z');
    const boese = text.replace(/ d="[^"]*"/, ' d="M1 2&quot; onload=&quot;x"');
    const d = pfadVon(lesen(boese).striche[0]);
    expect(d).not.toContain('onload');
    expect(d).toBe(pfadVon(s));
  });

  it('InkML trägt Art und Durchsicht des Markers und liest sie zurück', () => {
    const b = blattMit(strich('marker'), strich('bleistift'));
    const ink = blattAlsInkml(b, 'Probe');
    expect(ink).toContain('name="klartext-werkzeug" value="marker"');
    expect(ink).toMatch(/name="transparency" value="0\.\d+"/);
    const r = inkmlLesen(ink, { breite: 800, obenAb: 96, jetzt: Date.now() });
    expect(r.ok && r.striche.map((s) => [s.werkzeug, s.farbe])).toEqual([['marker', 'mark-gelb'], ['bleistift', 'text']]);
  });
});

describe('Bleistift: Breite und Deckung aus Druck und Neigung', () => {
  const p = (druck: number, hoehe: number): Punkt => ({ x: 0, y: 0, t: 0, druck, azimut: 0, hoehe });

  it('fester Druck macht breiter und dunkler, flach gehalten breiter und blasser', () => {
    expect(breiteAnteil(p(0.9, 1.5), false)).toBeGreaterThan(breiteAnteil(p(0.2, 1.5), false));
    expect(deckung(p(0.9, 1.5), false)).toBeGreaterThan(deckung(p(0.2, 1.5), false));
    expect(breiteAnteil(p(0.5, 0.3), false)).toBeGreaterThan(1.5 * breiteAnteil(p(0.5, 1.5), false));
    expect(deckung(p(0.5, 0.3), false)).toBeLessThan(deckung(p(0.5, 1.5), false));
  });

  it('mit der Maus (ohne Druck) gleichmäßig', () => {
    expect(breiteAnteil(p(0.1, 0.2), true)).toBe(breiteAnteil(p(0.9, 1.5), true));
  });

  it('zerfällt bei wechselndem Druck in Abschnitte gleicher Stufe, die sich ihre Randpunkte teilen', () => {
    const pkt = Array.from({ length: 60 }, (_, i) => ({ x: i * 3, y: 0, t: i * 4, druck: i < 30 ? 0.15 : 0.95, azimut: 0, hoehe: 1.5 }));
    const teile = abschnitte(pkt, 3, false);
    expect(teile.length).toBe(2);
    expect(teile[0].bis).toBe(teile[1].von);
    expect(teile[1].stufe).toBeGreaterThan(teile[0].stufe);
    expect(bleistiftTeile({ punkte: pkt, staerke: 3, ohneDruck: false }).every((t) => t.umriss.length > 4)).toBe(true);
  });

  it('kurze Abschnitte gehen im Nachbarn auf', () => {
    const pkt = Array.from({ length: 40 }, (_, i) => ({ x: i * 3, y: 0, t: i * 4, druck: i === 20 ? 0.95 : 0.4, azimut: 0, hoehe: 1.5 }));
    expect(abschnitte(pkt, 3, false).length).toBe(1);
    expect(mittlereDeckung(pkt, false)).toBeGreaterThan(0);
  });

  it('der Rahmen des Bleistifts reicht so weit, wie er flach gehalten breit wird', () => {
    const s = strich('bleistift');
    const f = strich('fueller', { staerke: 3 });
    expect(rahmenVon(s).y1 - rahmenVon(s).y0).toBeGreaterThan(rahmenVon(f).y1 - rahmenVon(f).y0);
  });
});

describe('Lasso', () => {
  const quadrat = (x0: number, y0: number, x1: number, y1: number) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];

  it('wählt Striche mit mindestens 80 % ihrer Punkte im Lasso', () => {
    const a = strich('fueller', {}, 100, 200); // x 100..158
    const b = strich('marker', {}, 300, 200);
    const halb = strich('fueller', {}, 170, 200); // zur Hälfte drin
    const ids = imLassoGewaehlt([a, b, halb], quadrat(90, 150, 200, 250));
    expect(ids).toEqual([a.id]);
    expect(imLassoGewaehlt([a, b, halb], quadrat(90, 150, 400, 250))).toEqual([a.id, b.id, halb.id]);
    expect(imLassoGewaehlt([a], [{ x: 0, y: 0 }, { x: 1, y: 1 }])).toEqual([]);
  });

  it('Verschieben ersetzt die Striche an ihrer Stelle und behält ihre Kennung; Rückgängig stellt sie wieder her', () => {
    const a = strich('fueller');
    const b = strich('bleistift');
    const c = strich('marker');
    const blatt = blattMit(a, b, c);
    const v = new Verlauf();
    const paare = verschiebenPaare([a, c], 40, 10);
    v.ausfuehren(blatt, befehlErsetzen(paare));
    expect(blatt.striche.map((s) => s.id)).toEqual([a.id, b.id, c.id]);
    expect(blatt.striche[0].stand).toBeGreaterThan(0);
    expect(blatt.striche[0].punkte[0].x).toBeCloseTo(a.punkte[0].x + 40, 5);
    expect(blatt.striche[0].punkte.map((p) => [p.t, p.druck, p.hoehe])).toEqual(a.punkte.map((p) => [p.t, p.druck, p.hoehe]));
    v.rueckgaengig(blatt);
    // Zurück in der alten Gestalt, mit neuem Stand: Auch Rückgängig ist eine Änderung, die beim Zusammenführen zählt.
    expect(blatt.striche.map(({ stand: _stand, ...s }) => s)).toEqual([a, b, c]);
    expect(blatt.striche[1]).toBe(b);
    v.wiederholen(blatt);
    expect(blatt.striche[2].punkte[0].x).toBeCloseTo(c.punkte[0].x + 40, 5);
  });

  it('ganz auf die nächste Seite verschoben bekommt das Blatt diese Seite, Rückgängig nimmt sie zurück', () => {
    const a = strich('fueller');
    const blatt = blattMit(a);
    const v = new Verlauf();
    v.ausfuehren(blatt, befehlErsetzen(verschiebenPaare([a], 0, 1500)));
    expect(blatt.hoehe).toBe(2400);
    v.rueckgaengig(blatt);
    expect(blatt.hoehe).toBe(1200);
  });

  it('Farbe gilt je Palette: Tinte für Füller und Bleistift, Markerfarbe für den Marker', () => {
    const a = strich('fueller');
    const b = strich('bleistift');
    const c = strich('marker');
    expect(umfaerbenPaare([a, b, c], 'farbe-rot').map(([alt, neu]) => [alt.id, neu.farbe])).toEqual([[a.id, 'farbe-rot'], [b.id, 'farbe-rot']]);
    expect(umfaerbenPaare([a, b, c], 'mark-blau').map(([alt]) => alt.id)).toEqual([c.id]);
  });

  it('Stärke je Art an derselben Stelle (Fein, Mittel, Breit)', () => {
    const a = strich('fueller');
    const c = strich('marker');
    const paare = staerkePaare([a, c], 2);
    expect(paare.map(([, n]) => n.staerke)).toEqual([6, 26]);
  });

  it('Löschen und Einfügen sind je ein Schritt', () => {
    const a = strich('fueller');
    const blatt = blattMit(a);
    const v = new Verlauf();
    v.ausfuehren(blatt, befehlEntfernen([a.id]));
    expect(blatt.striche).toEqual([]);
    const neu = kopien([a], 24, 24);
    v.ausfuehren(blatt, befehlHinzu(neu));
    expect(blatt.striche.map((s) => s.id)).toEqual([neu[0].id]);
    v.rueckgaengig(blatt);
    v.rueckgaengig(blatt);
    expect(blatt.striche).toEqual([a]);
  });

  it('Einfügen: anderes Blatt an derselben Stelle, dasselbe Blatt versetzt, außer Sicht in die Mitte, auf der Seite gehalten', () => {
    const r = { x0: 100, y0: 100, x1: 200, y1: 150 };
    const sicht = { sichtbar: { x0: 0, y0: 0, x1: 800, y1: 1000 } };
    expect(einfuegeVersatz(r, sicht, false)).toEqual({ dx: 0, dy: 0 });
    expect(einfuegeVersatz(r, sicht, true)).toEqual({ dx: 24, dy: 24 });
    const weit = { sichtbar: { x0: 0, y0: 3000, x1: 800, y1: 4000 } };
    expect(einfuegeVersatz(r, weit, false)).toEqual({ dx: 250, dy: 3375 });
    const seite = { sichtbar: { x0: 0, y0: 0, x1: 800, y1: 1135 }, seite: { x0: 0, y0: 0, x1: 800, y1: 1135 } };
    expect(einfuegeVersatz({ x0: 700, y0: 1100, x1: 790, y1: 1130 }, seite, true)).toEqual({ dx: 10, dy: 5 });
    expect(aufSeiteGehalten({ x0: 700, y0: 100, x1: 790, y1: 130 }, 100, 0, { x0: 0, y0: 0, x1: 800, y1: 1135 })).toEqual({ dx: 10, dy: 0 });
    // auf der zweiten Seite eines Blatts gehalten, von einer anderen Seite an dieselbe Stelle der offenen.
    const zweite = { x0: 0, y0: 1200, x1: 800, y1: 2400 };
    expect(aufSeiteGehalten({ x0: 100, y0: 1300, x1: 200, y1: 1350 }, 0, -500, zweite)).toEqual({ dx: 0, dy: -100 });
    expect(einfuegeVersatz(r, { sichtbar: { x0: 0, y0: 1200, x1: 800, y1: 2200 }, seite: zweite }, true)).toEqual({ dx: 0, dy: 1200 });
  });

  it('Rahmen der Auswahl umfasst alle gewählten Striche', () => {
    const r = auswahlRahmen([strich('fueller', {}, 100, 200), strich('fueller', {}, 400, 600)]);
    expect(r && r.x0 < 100 && r.x1 > 458 && r.y1 > 600).toBe(true);
    expect(auswahlRahmen([])).toBeNull();
  });
});

describe('Zusammenführen und Zwischenablage', () => {
  it('ein verschobener Strich bleibt verschoben und an seiner Stelle, auch wenn ein anderes Gerät gleichzeitig schreibt', () => {
    const a = strich('fueller');
    const basis = blattMit(a);
    const eigen = blattMit(a);
    new Verlauf().ausfuehren(eigen, befehlErsetzen(verschiebenPaare([a], 50, 0)));
    const fremdStrich = strich('marker');
    const fremd = blattMit(a, fremdStrich);
    const zusammen = handschriftZusammenfuehren(blattSchreiben(basis), blattSchreiben(eigen), blattSchreiben(fremd));
    expect(zusammen).not.toBeNull();
    const striche = lesen(zusammen as string).striche;
    expect(striche.map((s) => s.id)).toEqual([a.id, fremdStrich.id]);
    expect(striche[0].punkte[0].x).toBeCloseTo(a.punkte[0].x + 50, 5);
  });

  it('kopiert Striche samt Art, Farbe, Stärke und Rohdaten über Blätter hinweg', () => {
    const striche = [strich('marker'), strich('bleistift', { farbe: 'farbe-blau' })];
    const zurueck = ablageInhalt(ablageText(striche)).striche;
    expect(zurueck).toEqual(striche);
    zwischenablage.setzen('Handschrift/A.handschrift.svg', striche);
    expect(zwischenablage.holen()?.quelle).toBe('Handschrift/A.handschrift.svg');
    expect(ablageInhalt(zwischenablage.holen()?.text ?? '').striche).toHaveLength(2);
  });
});

describe('Markerfarben', () => {
  it('ergeben über dem Papier genau den Pastellton des Schemas Hell, bei kleinster Deckkraft', () => {
    const gelb = farbeLesen('#fbf1a9');
    expect(gelb).not.toBeNull();
    const d = durchscheinend(gelb!, [255, 255, 255, 1]);
    expect(d[3]).toBeGreaterThan(0.2);
    expect(d[3]).toBeLessThan(0.5);
    for (let i = 0; i < 3; i++) expect(d[3] * d[i] + (1 - d[3]) * 255).toBeCloseTo(gelb![i], 5);
  });

  it('dunkle Schemata behalten ihre durchscheinenden Werte, jedes Schema hat alle Farben der Leiste', () => {
    for (const s of SCHEMATA) {
      const m = malfarben(s.farben);
      for (const name of ['text', 'farbe-blau', 'mark-gelb', 'mark-pink']) expect(m.farben[name]).toBeTruthy();
      expect(m.farben['mark-gelb']).toMatch(/^rgba\(/);
    }
  });
});

describe('Große Blätter öffnen ohne DOM für die Striche', () => {
  it('liest dieselben Striche wie über den DOM und schreibt unveränderte Zeilen Zeichen für Zeichen zurück', () => {
    const b = blattMit(strich('fueller'), strich('marker'), strich('bleistift', { ohneDruck: true }));
    const text = blattSchreiben(b);
    // Eine Angabe einer neueren Fassung an der Zeile bleibt erhalten.
    const mitNeuem = text.replace('kt:w="marker"', 'kt:w="marker" kt:neu="1"');
    const gelesen = lesen(mitNeuem);
    expect(gelesen.striche).toEqual(b.striche);
    expect(blattSchreiben(gelesen)).toBe(mitNeuem);
  });

  it('nimmt den DOM, wenn die Tinte nicht so aussieht, wie MarkdownCraft sie schreibt (verschachtelt, anderer Namensraum)', () => {
    const b = blattMit(strich('fueller'), strich('marker'));
    const text = blattSchreiben(b);
    const verschachtelt = text.replace('<g id="tinte" fill-rule="nonzero">\n', '<g id="tinte" fill-rule="nonzero">\n<g>\n').replace('\n</g>\n', '\n</g>\n</g>\n');
    expect(lesen(verschachtelt).striche.length).toBe(0);
    const anders = text.replace('xmlns:kt="urn:klartext:handschrift"', 'xmlns:kt="urn:klartext:handschrift" xmlns:k2="urn:klartext:handschrift"').replace(/ kt:p="/, ' k2:p="');
    expect(lesen(anders).striche.length).toBe(2);
    const mehrzeilig = text.replace(/(<path id="[^"]+") (fill)/, '$1\n  $2');
    expect(lesen(mehrzeilig).striche).toEqual(b.striche);
  });

  it('maskierte Werte und lockere Rohdaten lesen wie über den DOM', () => {
    const s = strich('fueller', { id: 's-a&b' });
    const text = blattSchreiben(blattMit(s));
    expect(text).toContain('id="s-a&amp;b"');
    expect(lesen(text).striche[0].id).toBe('s-a&b');
    const locker = text.replace(/kt:p="([^"]+)"/, (_, p: string) => `kt:p=" ${p.replace(/;/g, ' ; ')} "`);
    expect(lesen(locker).striche[0].punkte).toEqual(s.punkte);
  });
});

describe('Kacheln: Gitter und Daten für den Worker', () => {
  it('das Gitter findet die Striche einer Kachel und vergisst entfernte', async () => {
    const { Gitter } = await import('../src/handschrift/zeichnen/gitter');
    const g = new Gitter(256);
    g.hinzu('a', { x0: 10, y0: 10, x1: 50, y1: 50 });
    g.hinzu('b', { x0: 300, y0: 600, x1: 900, y1: 650 });
    expect([...g.im({ x0: 0, y0: 0, x1: 255, y1: 255 })]).toEqual(['a']);
    expect([...g.im({ x0: 512, y0: 512, x1: 767, y1: 767 })]).toEqual(['b']);
    g.weg('b');
    expect([...g.im({ x0: 0, y0: 0, x1: 2000, y1: 2000 })]).toEqual(['a']);
  });

  it('Kantenlänge einer Kachel im Blatt folgt Zoom und Gerätepixeln', async () => {
    const { kachelBlatt } = await import('../src/handschrift/zeichnen/kachelwerk');
    expect(kachelBlatt(512, 1, 2)).toBe(256);
    expect(kachelBlatt(512, 0.5, 2)).toBe(512);
  });

  it('Füller und Marker gehen mit Umriss, der Bleistift mit seinen Punkten an den Worker', async () => {
    const { strichDaten, punkteAus } = await import('../src/handschrift/zeichnen/daten');
    const f = strichDaten(strich('fueller'));
    expect(f.d && f.d.startsWith('M')).toBe(true);
    expect(f.punkte).toBeUndefined();
    const b = strich('bleistift');
    const d = strichDaten(b);
    expect(d.d).toBeUndefined();
    const zurueck = punkteAus(d.punkte as Float32Array);
    expect(zurueck).toHaveLength(b.punkte.length);
    expect(zurueck[3].x).toBeCloseTo(b.punkte[3].x, 3);
    expect(zurueck[3].hoehe).toBeCloseTo(b.punkte[3].hoehe, 3);
  });
});
