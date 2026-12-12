import { describe, expect, it } from 'vitest';
import {
  adresseBilden, adresseLesen, adressKern, handschriftAusDatei, handschriftDatei, ortAusZustand, seiteInAdresse, seitenKandidaten, teilKodieren, teilLesen,
  type Ort,
} from '../src/oberflaeche/logik/adresse';
import { pfadNachUmzuegen } from '../src/oberflaeche/logik/pfade';

/** Wie der Browser: Adresse setzen und `pathname`, `search`, `hash` zurücklesen. */
function rundlauf(ort: Ort, vorgabe: 'bearbeiten' | 'lesen' = 'bearbeiten'): Ort {
  const u = new URL(adresseBilden(ort, vorgabe), 'https://markdowncraft.test');
  return adresseLesen(u.pathname, u.search, u.hash);
}

describe('Adresse: Pfadteile', () => {
  it('lässt Umlaute stehen und macht Leerzeichen zu Unterstrichen', () => {
    expect(teilKodieren('Größe und Maße')).toBe('Größe_und_Maße');
    expect(teilLesen('Größe_und_Maße')).toBe('Größe und Maße');
  });

  it('kodiert echte Unterstriche und störende Zeichen umkehrbar', () => {
    for (const teil of ['a_b', '50% fertig', 'Frage?', 'Nr. #3', 'C:\\pfad', 'a/b', '~Tilde', '..', '.']) {
      expect(teilLesen(teilKodieren(teil)), teil).toBe(teil);
    }
    expect(teilKodieren('a_b')).toBe('a%5Fb');
    expect(teilKodieren('~begriffe')).toBe('%7Ebegriffe');
  });

  it('liest auch vom Browser kodierte Umlaute und %20', () => {
    expect(teilLesen('Gr%C3%B6%C3%9Fe%20neu')).toBe('Größe neu');
    expect(teilLesen('kaputt%E0')).toBe('kaputt%E0');
  });

  it('bildet Seitenpfade ohne .md und findet die Datei wieder', () => {
    expect(seiteInAdresse('Projekte/Alpha.md')).toBe('Projekte/Alpha');
    expect(seiteInAdresse('notizen.txt')).toBe('notizen.txt');
    expect(seitenKandidaten('Projekte/Alpha')).toEqual(['Projekte/Alpha.md', 'Projekte/Alpha']);
  });
});

describe('Adresse: Orte', () => {
  it('Startseite und Unbekanntes', () => {
    expect(adresseBilden({ art: 'start' })).toBe('/');
    expect(adresseLesen('/')).toEqual({ art: 'start' });
    expect(adresseLesen('/nur-ein-teil')).toEqual({ art: 'start' });
  });

  it('Seite mit Anker und Ansicht im Rundlauf', () => {
    const ort: Ort = { art: 'seite', speicher: 'lokal', bereich: 'b-1', seite: 'Projekte/Größe und Maße', anker: 'ziele-2026', ansicht: 'lesen' };
    expect(adresseBilden(ort)).toBe('/lokal/b-1/Projekte/Größe_und_Maße?ansicht=lesen#ziele-2026');
    expect(rundlauf(ort)).toEqual(ort);
  });

  it('nennt die Ansicht nur, wenn sie von der Vorgabe abweicht', () => {
    const ort: Ort = { art: 'seite', speicher: 'lokal', bereich: 'b', seite: 'A', ansicht: 'bearbeiten' };
    expect(adresseBilden(ort, 'bearbeiten')).toBe('/lokal/b/A');
    expect(adresseBilden(ort, 'lesen')).toBe('/lokal/b/A?ansicht=bearbeiten');
    expect(adresseLesen('/lokal/b/A', '?ansicht=quatsch')).toEqual({ art: 'seite', speicher: 'lokal', bereich: 'b', seite: 'A' });
  });

  it('Bereich ohne Seite, Begriffe und Handschrift', () => {
    expect(rundlauf({ art: 'seite', speicher: 'cloud', bereich: 'kw:42' })).toEqual({ art: 'seite', speicher: 'cloud', bereich: 'kw:42' });
    expect(adresseBilden({ art: 'begriffe', speicher: 'lokal', bereich: 'b' })).toBe('/lokal/b/~begriffe');
    expect(adresseLesen('/lokal/b/~begriffe')).toEqual({ art: 'begriffe', speicher: 'lokal', bereich: 'b' });
    expect(rundlauf({ art: 'handschrift', speicher: 'lokal', bereich: 'b', pfad: 'Stapel/Besprechung März' })).toEqual({
      art: 'handschrift', speicher: 'lokal', bereich: 'b', pfad: 'Stapel/Besprechung März',
    });
    expect(adresseLesen('/lokal/b/~handschrift')).toEqual({ art: 'handschrift', speicher: 'lokal', bereich: 'b' });
  });

  it('eine Seite namens "~begriffe" trifft nicht die Begriffe', () => {
    const ort: Ort = { art: 'seite', speicher: 'lokal', bereich: 'b', seite: '~begriffe' };
    expect(rundlauf(ort)).toEqual(ort);
  });

  it('Einstellungen mit Tab, unbekannter Tab wird Darstellung', () => {
    expect(adresseBilden({ art: 'einstellungen', tab: 'editor' })).toBe('/~einstellungen/editor');
    expect(adresseLesen('/~einstellungen/kuerzel')).toEqual({ art: 'einstellungen', tab: 'kuerzel' });
    expect(adresseLesen('/~einstellungen/quatsch')).toEqual({ art: 'einstellungen', tab: 'darstellung' });
    expect(adresseLesen('/~einstellungen')).toEqual({ art: 'einstellungen', tab: 'darstellung' });
  });

  it('Kern ohne Suche und Anker entscheidet zwischen neuem Eintrag und Ersetzen', () => {
    expect(adressKern('/lokal/b/A?ansicht=lesen#x')).toBe('/lokal/b/A');
  });
});

describe('Adresse: Ort aus dem Zustand', () => {
  const basis = { ansicht: 'bearbeiten' as const };

  it('Startseite ohne Bereich, wartender Bereich behält seine Adresse', () => {
    expect(ortAusZustand(basis)).toEqual({ art: 'start' });
    const wartet: Ort = { art: 'seite', speicher: 'lokal', bereich: 'b', seite: 'A' };
    expect(ortAusZustand({ ...basis, wartet })).toEqual(wartet);
  });

  it('Einstellungen vor allem anderen', () => {
    expect(ortAusZustand({ ...basis, einstellungen: 'info', speicher: 'lokal', bereich: 'b', seite: 'A.md' })).toEqual({ art: 'einstellungen', tab: 'info' });
  });

  it('Seite mit Anker und Ansicht, Sonderansichten', () => {
    expect(ortAusZustand({ ansicht: 'quelltext', speicher: 'lokal', bereich: 'b', seite: 'Ordner/A.md', anker: 'x' })).toEqual({
      art: 'seite', speicher: 'lokal', bereich: 'b', seite: 'Ordner/A', ansicht: 'quelltext', anker: 'x',
    });
    expect(ortAusZustand({ ...basis, speicher: 'lokal', bereich: 'b', seite: 'A.md', sonder: { art: 'begriffe' } })).toEqual({ art: 'begriffe', speicher: 'lokal', bereich: 'b' });
    expect(ortAusZustand({ ...basis, speicher: 'lokal', bereich: 'b', sonder: { art: 'handschrift', pfad: 'X' } })).toEqual({
      art: 'handschrift', speicher: 'lokal', bereich: 'b', pfad: 'X',
    });
    expect(ortAusZustand({ ...basis, speicher: 'lokal', bereich: 'b' })).toEqual({ art: 'seite', speicher: 'lokal', bereich: 'b' });
  });
});

describe('Adresse: Handschrift und Umzüge', () => {
  it('bildet die Datei der Handschrift und zurück', () => {
    expect(handschriftDatei('Stapel/Blatt')).toBe('Handschrift/Stapel/Blatt.handschrift.svg');
    expect(handschriftAusDatei('Handschrift/Stapel/Blatt.handschrift.svg')).toBe('Stapel/Blatt');
  });

  it('findet alte Pfade nach mehreren Umzügen wieder', () => {
    const umzuege = [
      { alt: 'Alpha.md', neu: 'Projekte/Alpha.md' },
      { alt: 'Projekte/Alpha.md', neu: 'Projekte/Alpha neu.md' },
    ];
    expect(pfadNachUmzuegen('Alpha.md', umzuege)).toBe('Projekte/Alpha neu.md');
    expect(pfadNachUmzuegen('Alpha/Kind.md', umzuege)).toBe('Projekte/Alpha neu/Kind.md');
    expect(pfadNachUmzuegen('Beta.md', umzuege)).toBe('Beta.md');
  });
});
