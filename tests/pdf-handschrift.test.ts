/**
 * PDF aus Handschrift. Jede Seite eines Blatts wird eine eigene PDF-Seite im Verhältnis der Blattseite, so
 * groß, wie das Papierformat es erlaubt; ein Stapel ergibt alle Seiten aller Blätter in Blätterfolge, ein Heft zählt
 * durchgehend. Kein Titel vor den Seiten, jede Seite hat einen Alternativtext, Striche zeigt jede Seite mit ihrem Teil.
 */
import { describe, expect, it } from 'vitest';
import { neuesBlatt, strichGestuft, type Blatt, type Strich } from '../src/handschrift/modell';
import { seitenSatzBild } from '../src/handschrift/satzbild';
import { SEITENBILD_VORGABE } from '../src/kern/seitenbild';
import { handschriftAufbereiten, seitenImSatz, seitenMasse, type BlattImSatz } from '../src/pdf/handschrift';
import type { Vollseite } from '../src/pdf/modell';
import { schemaNach } from '../src/themen/schemata';
import VORLAGE from '../src/pdf/vorlage/markdowncraft.typ?raw';

/** Waagrechter Strich in Höhe y in der Farbe `farbe`. */
function strich(id: string, y: number, farbe = 'farbe-blau'): Strich {
  return strichGestuft({
    id, werkzeug: 'fueller', farbe, staerke: 3.5, beginn: 1_765_000_000_000, ohneDruck: false,
    punkte: [{ x: 100, y, t: 0, druck: 0.5, azimut: 0, hoehe: 1 }, { x: 200, y, t: 8, druck: 0.5, azimut: 0, hoehe: 1 }, { x: 300, y, t: 16, druck: 0.5, azimut: 0, hoehe: 1 }],
  });
}

function blatt(hoehe: number, ...striche: Strich[]): Blatt {
  const b = neuesBlatt();
  b.hoehe = hoehe;
  b.striche = striche;
  return b;
}

function aufbereiten(blaetter: BlattImSatz[], zaehlung: 'je-blatt' | 'durchgehend' = 'je-blatt', format: 'a4' | 'a5' = 'a4') {
  return handschriftAufbereiten({
    blaetter,
    meta: { titel: 'Notizen', autoren: [], schlagwoerter: [], beschreibung: null, sprache: 'de' },
    seitenbild: { ...SEITENBILD_VORGABE, format },
    schriftart: 'sans',
    zaehlung,
  });
}

function svgVon(a: ReturnType<typeof aufbereiten>, block: Vollseite): string {
  return new TextDecoder().decode(a.auftrag.anhaenge.get(block.datei));
}

describe('Maße einer PDF-Seite', () => {
  it('eine Blattseite 800 x 1200 füllt A4 in der Höhe und behält ihr Verhältnis', () => {
    expect(seitenMasse(800, 1200, 'a4')).toEqual({ breite: 198, hoehe: 297 });
    expect(seitenMasse(800, 1200, 'a5')).toEqual({ breite: 140, hoehe: 210 });
  });

  it('eine quere Seite (Heft quer) steht quer im Format', () => {
    expect(seitenMasse(1200, 800, 'a4')).toEqual({ breite: 297, hoehe: 198 });
  });

  it('eine breitere Seite füllt das Format in der Breite', () => {
    const m = seitenMasse(1000, 1200, 'a4');
    expect(m.breite).toBe(210);
    expect(m.hoehe).toBe(252);
  });
});

describe('Seiten im Auftrag', () => {
  it('ein Blatt mit zwei Seiten ergibt zwei ganze Seiten, ohne Titel, ohne Glossar', () => {
    const a = aufbereiten([{ blatt: blatt(2400, strich('a', 100), strich('b', 1500)), titel: 'Skizze' }]);
    const d = a.auftrag.dokument;
    expect(d.ohneTitel).toBe(true);
    expect(d.glossar).toEqual([]);
    expect(d.bloecke).toHaveLength(2);
    expect(d.bloecke.every((b) => b.art === 'vollseite')).toBe(true);
    const seiten = d.bloecke as Vollseite[];
    expect(seiten.map((s) => [s.breite, s.hoehe])).toEqual([[198, 297], [198, 297]]);
    expect(seiten.map((s) => s.alt)).toEqual(['Skizze, Seite 1 von 2', 'Skizze, Seite 2 von 2']);
    expect(new Set(seiten.map((s) => s.datei)).size).toBe(2);
    expect(a.auftrag.anhaenge.size).toBe(2);
  });

  it('jede Seite zeigt ihren Ausschnitt: die zweite beginnt bei 1200, ein Strich steht nur auf seiner Seite', () => {
    const a = aufbereiten([{ blatt: blatt(2400, strich('a', 100), strich('b', 1500)), titel: 'Skizze' }]);
    const [eins, zwei] = (a.auftrag.dokument.bloecke as Vollseite[]).map((s) => svgVon(a, s));
    expect(eins).toContain('viewBox="0 0 800 1200"');
    expect(zwei).toContain('viewBox="0 1200 800 1200"');
    expect((eins.match(/<path d=/g) ?? []).length).toBe(1);
    expect((zwei.match(/<path d=/g) ?? []).length).toBe(1);
    expect(eins).toContain('<title>Skizze, Seite 1 von 2</title>');
  });

  it('eine leere Seite kommt trotzdem, mit Papier', () => {
    const a = aufbereiten([{ blatt: blatt(2400, strich('a', 100)), titel: 'Skizze' }]);
    const zwei = svgVon(a, (a.auftrag.dokument.bloecke as Vollseite[])[1]);
    expect(zwei).not.toContain('<path d="M');
    expect(zwei).toContain('<g>');
  });

  it('ein Stapel ergibt alle Seiten aller Blätter in Blätterfolge, je Blatt gezählt', () => {
    const blaetter = [
      { blatt: blatt(2400, strich('a', 100)), titel: 'Erstes' },
      { blatt: blatt(1200, strich('b', 100)), titel: 'Zweites' },
    ];
    expect(seitenImSatz(blaetter)).toBe(3);
    const a = aufbereiten(blaetter);
    expect((a.auftrag.dokument.bloecke as Vollseite[]).map((s) => s.alt)).toEqual(['Erstes, Seite 1 von 2', 'Erstes, Seite 2 von 2', 'Zweites, Seite 1 von 1']);
  });

  it('ein Heft zählt durchgehend über seine Seiten', () => {
    const seite = () => ({ ...blatt(1000), breite: 700, fest: true });
    const a = aufbereiten([{ blatt: seite(), titel: 'Heft' }, { blatt: seite(), titel: 'Heft' }, { blatt: seite(), titel: 'Heft' }], 'durchgehend');
    const seiten = a.auftrag.dokument.bloecke as Vollseite[];
    expect(seiten.map((s) => s.alt)).toEqual(['Heft, Seite 1 von 3', 'Heft, Seite 2 von 3', 'Heft, Seite 3 von 3']);
    expect(seiten[0].hoehe).toBe(297);
    expect(seiten[0].breite).toBeCloseTo(207.9, 1);
  });

  it('ohne Blätter gibt es keinen Auftrag', () => {
    expect(() => aufbereiten([])).toThrow();
  });
});

describe('Farben auf dem Papier', () => {
  it('auf hellem Papier schreibt die Tinte in den Farben des Schemas Hell', () => {
    const svg = seitenSatzBild(blatt(1200, strich('a', 100)), 0, 'Skizze').svg;
    expect(svg).toContain(schemaNach('hell').farben['farbe-blau']);
    expect(svg).not.toContain('var(--kt-');
  });

  it('auf dunklem Papier (Tafel) schreibt sie in den Farben des Schemas Dunkel, damit sie lesbar bleibt', () => {
    const b = blatt(1200, strich('a', 100));
    b.papier = { ...b.papier, sorte: 'tafel' };
    const svg = seitenSatzBild(b, 0, 'Tafel').svg;
    expect(svg).toContain(schemaNach('dunkel').farben['farbe-blau']);
    expect(svg).not.toContain(schemaNach('hell').farben['farbe-blau']);
  });
});

describe('Vorlage des Satzes', () => {
  it('setzt eine ganze Seite ohne Rand, Kopf und Fuß und lässt den Titel weg, wenn das Dokument es verlangt', () => {
    expect(VORLAGE).toContain('art == "vollseite"');
    expect(VORLAGE).toMatch(/page\(width: mm\(k\.breite\), height: mm\(k\.hoehe\), margin: 0pt, header: none, footer: none/);
    expect(VORLAGE).toContain('#if not dok.at("ohneTitel", default: false) { title() }');
  });
});
