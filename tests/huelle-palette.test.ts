import { describe, expect, it } from 'vitest';
import type { Befehl } from '../src/kern/befehle';
import { anfrageZerlegen, ausschnittTeile, befehleFiltern, bewertung, naechsteWahl } from '../src/oberflaeche/logik/palette';

const befehl = (id: string, titel: string, extra: Partial<Befehl> = {}): Befehl => ({
  id, titel, gruppe: 'ansicht', ausfuehren: () => undefined, ...extra,
});

describe('Befehlspalette: Eingabe', () => {
  it('erkennt ">" als nur Befehle', () => {
    expect(anfrageZerlegen('> dunkel', 'alles')).toEqual({ modus: 'befehle', text: 'dunkel' });
    expect(anfrageZerlegen('  >x', 'seiten')).toEqual({ modus: 'befehle', text: 'x' });
  });

  it('behält sonst den Modus', () => {
    expect(anfrageZerlegen(' Projekt ', 'seiten')).toEqual({ modus: 'seiten', text: 'Projekt' });
  });
});

describe('Befehlspalette: Filter', () => {
  const liste = [
    befehl('a', 'Farbschema: Dunkel', { suchwoerter: ['farbe', 'thema'] }),
    befehl('b', 'Neue Seite', { suchwoerter: ['anlegen'] }),
    befehl('c', 'Seitenleiste ein/aus'),
    befehl('d', 'Gesperrt', { verfuegbar: () => false }),
  ];

  it('findet über Titel und Suchwörter, Wortanfang zuerst', () => {
    expect(befehleFiltern(liste, 'seite').map((b) => b.id)).toEqual(['c', 'b']);
    expect(befehleFiltern(liste, 'anlegen').map((b) => b.id)).toEqual(['b']);
    expect(befehleFiltern(liste, 'thema dunkel').map((b) => b.id)).toEqual(['a']);
  });

  it('verlangt jedes Wort der Anfrage', () => {
    expect(befehleFiltern(liste, 'neue dunkel')).toEqual([]);
  });

  it('lässt nicht verfügbare Befehle weg', () => {
    expect(befehleFiltern(liste, '').map((b) => b.id)).not.toContain('d');
  });

  it('ignoriert Groß- und Kleinschreibung samt Umlauten', () => {
    expect(bewertung('Schrift größer', [], 'GRÖ')).toBeGreaterThan(0);
  });

  it('begrenzt die Anzahl', () => {
    expect(befehleFiltern(liste, '', 2)).toHaveLength(2);
  });
});

describe('Befehlspalette: Ausschnitt und Wahl', () => {
  it('zerlegt Ausschnitte an den Fundstellen', () => {
    expect(ausschnittTeile('Hallo Welt, Welt', [[6, 10], [12, 16]])).toEqual([
      { text: 'Hallo ', treffer: false },
      { text: 'Welt', treffer: true },
      { text: ', ', treffer: false },
      { text: 'Welt', treffer: true },
    ]);
  });

  it('verträgt überlappende und ungeordnete Fundstellen', () => {
    expect(ausschnittTeile('abcdef', [[3, 5], [1, 4]])).toEqual([
      { text: 'a', treffer: false },
      { text: 'bcd', treffer: true },
      { text: 'e', treffer: true },
      { text: 'f', treffer: false },
    ]);
  });

  it('läuft mit Pfeiltasten rundum', () => {
    expect(naechsteWahl(2, 3, 1)).toBe(0);
    expect(naechsteWahl(0, 3, -1)).toBe(2);
    expect(naechsteWahl(0, 0, 1)).toBe(-1);
  });
});
