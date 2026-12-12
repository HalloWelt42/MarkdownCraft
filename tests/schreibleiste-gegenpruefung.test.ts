/**
 * Gegenprüfung (Leiste der Schreibseite): je Fund ein Test.
 *
 * - Menüs auf dem Blatt (Auswahl des Lassos, gewählte Form) rücken vom schwebenden Schalter der eingeklappten Leiste weg.
 * - "Zurück" auf einer Seite eines Hefts außerhalb des Bereichs Handschrift führt nach oben, nicht zur ersten Seite.
 */
import { describe, expect, it } from 'vitest';
import type { Knoten } from '../src/kern/vertrag';
import { menueLage } from '../src/oberflaeche/schreibseite/menuelage';
import { naechsteStelle } from '../src/oberflaeche/schreibseite/ruecksprung';

// ---------- Menü und Schalter ----------

describe('Menüs auf dem Blatt und der schwebende Schalter', () => {
  const ort = { breite: 744, hoehe: 1000 };
  const menue = { breite: 540, hoehe: 52 };
  const schalter = { x0: 8, y0: 4, x1: 52, y1: 48 };

  it('ohne Schalter wie bisher über dem Rahmen, am linken Rand', () => {
    expect(menueLage({ x0: 24, y0: 120, x1: 260, y1: 260 }, menue, ort)).toEqual({ x: 8, y: 58 });
  });

  it('ein Menü, das den Schalter träfe, rückt rechts neben ihn, sonst darunter', () => {
    const lage = menueLage({ x0: 24, y0: 80, x1: 260, y1: 200 }, menue, ort, schalter);
    expect(lage.x).toBeGreaterThanOrEqual(schalter.x1);
    expect(lage.x + menue.breite).toBeLessThanOrEqual(ort.breite);
    const eng = menueLage({ x0: 24, y0: 80, x1: 260, y1: 200 }, { breite: 700, hoehe: 52 }, ort, schalter);
    expect(eng.y).toBeGreaterThanOrEqual(schalter.y1);
  });

  it('weit weg vom Schalter ändert sich nichts', () => {
    expect(menueLage({ x0: 300, y0: 500, x1: 500, y1: 600 }, menue, ort, schalter)).toEqual(menueLage({ x0: 300, y0: 500, x1: 500, y1: 600 }, menue, ort));
  });
});

// ---------- Zurück ----------

describe('"Zurück" führt zur nächsten übergeordneten Stelle, die sich öffnen lässt', () => {
  const knoten = (k: Partial<Knoten> & Pick<Knoten, 'id' | 'art'>): Knoten => ({ titel: k.id, kinder: [], ...k });
  const handschrift = knoten({ id: 'Handschrift', art: 'ordner', ordner: 'Handschrift' });

  it('ein Heft im Bereich Handschrift zeigt seine Seitenübersicht', () => {
    const heft = knoten({ id: 'Handschrift/Reise', art: 'seite', ordner: 'Handschrift/Reise', heft: true });
    expect(naechsteStelle([handschrift, heft])).toBe(heft);
  });

  it('ein Heft anderswo im Baum hat keine Übersicht: es geht weiter zur Seite darüber', () => {
    const projekt = knoten({ id: 'Projekte/Garten.md', art: 'seite', datei: 'Projekte/Garten.md', ordner: 'Projekte/Garten' });
    const heft = knoten({ id: 'Projekte/Garten/Skizzen', art: 'seite', ordner: 'Projekte/Garten/Skizzen', heft: true });
    expect(naechsteStelle([knoten({ id: 'Projekte', art: 'ordner', ordner: 'Projekte' }), projekt, heft])).toBe(projekt);
    expect(naechsteStelle([knoten({ id: 'Projekte', art: 'ordner', ordner: 'Projekte' }), heft])).toBeUndefined();
  });

  it('ein Stapel und der Bereich Handschrift bleiben Ziele', () => {
    const stapel = knoten({ id: 'Handschrift/Ideen', art: 'seite', ordner: 'Handschrift/Ideen' });
    expect(naechsteStelle([handschrift, stapel])).toBe(stapel);
    expect(naechsteStelle([handschrift])).toBe(handschrift);
  });
});
