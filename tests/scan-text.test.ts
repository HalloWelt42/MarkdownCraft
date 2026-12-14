// Texterkennung der Scanmappe (Stufe E): Absätze, fragliche Wörter, Bereiche, Speichern in mappe.json.
import { describe, expect, it } from 'vitest';
import {
  absaetzeBilden, ausgabeText, fraglicheWoerter, rahmenPassen, seitenTextAus, seitenTextLesen, seitenTextSchreiben,
  textImBereich, textNeuGefuegt, textVerbessert, unsicherStellen, wortBestaetigt, zeilenImBereich, zeilenLesen, type TextZeile,
} from '../src/scan/text';
import { mappeLesen, mappeSchreiben, mappeZusammenfuehren, mappeNeu, ohneSeiten, seitenTextSetzen, seitenUmbenennen } from '../src/scan/mappe';

const z = (text: string, y: number, o: Partial<TextZeile> & { x?: number; b?: number; h?: number } = {}): TextZeile => ({
  text,
  rahmen: { x: o.x ?? 0.1, y, b: o.b ?? 0.8, h: o.h ?? 0.02 },
  sicherheit: o.sicherheit ?? 1,
  alternativen: o.alternativen ?? [],
});

const SEITE: TextZeile[] = [
  z('Bauanleitung Gartenhaus', 0.05, { h: 0.035, b: 0.5 }),
  z('Das Gefälle des Daches beträgt mindestens fünf', 0.12),
  z('Grad, damit die Regenrinne das Wasser ab-', 0.145),
  z('führt.', 0.17, { b: 0.1 }),
  z('Die Pflöcken aus Lärche werden gesetzt und', 0.22),
  z('über die Diagonalen ausgerichtet.', 0.245, { b: 0.5 }),
];

describe('Absätze', () => {
  it('fügt Zeilen zu Absätzen, löst Trennstriche auf und erkennt Überschriften', () => {
    expect(absaetzeBilden(SEITE, { absaetze: true })).toEqual([
      '# Bauanleitung Gartenhaus',
      'Das Gefälle des Daches beträgt mindestens fünf Grad, damit die Regenrinne das Wasser abführt.',
      'Die Pflöcken aus Lärche werden gesetzt und über die Diagonalen ausgerichtet.',
    ]);
  });

  it('lässt jede Zeile für sich, wenn nicht zusammengefügt wird', () => {
    expect(absaetzeBilden(SEITE, { absaetze: false })).toHaveLength(6);
  });

  it('beginnt einen Absatz nach einem Einzug und nach großem Abstand', () => {
    const zeilen = [z('Erste Zeile lang genug für die Spalte', 0.1), z('weiter im selben Absatz bis zum Rand', 0.125), z('Neuer Absatz mit Einzug', 0.15, { x: 0.15 })];
    expect(absaetzeBilden(zeilen, { absaetze: true })).toHaveLength(2);
  });
});

describe('Fragliche Wörter', () => {
  it('markiert die Wörter, die eine andere Lesart anders liest', () => {
    expect(fraglicheWoerter(z('Das Gefalle des Daches', 0.1, { sicherheit: 0.5, alternativen: ['Das Gefälle des Daches', 'Das Gefalle dcs Daches'] }))).toEqual(['Gefalle', 'des']);
    expect(fraglicheWoerter(z('Bauanleitung Gartenhaus', 0.1, { sicherheit: 1, alternativen: ['Bauanleitung Gartenhau'] }))).toEqual([]);
  });

  // Gemessen mit der Bilderkennung am Mac (genauer Modus, Sicherheit immer 1.0): saubere Druckseite und verlesene Seite.
  it('saubere Seite: andere Lesarten, die nur Buchstaben weglassen, machen nichts fraglich', () => {
    const zeilen = [
      z('Regenrinne das Wasser sicher abführt. Die Pfosten aus Lärche', 0.1, { alternativen: ['Regenrine das Wasser sicher abführt. Die Pfosten aus Lärche'] }),
      z('Für die Wände braucht man Profilbretter mit Nut und Feder,', 0.2, { alternativen: ['Für die Wände braucht man Profibretter mit Nut und Feder,'] }),
      z('damit der Wind das Dach nicht anheben kann.', 0.3, { alternativen: ['damit der Win das Dach nicht anheben kann.'] }),
      z('Vor dem Aufstellen der Wände prüft man mit der Wasserwaage,', 0.35, { alternativen: ['Vor dem Aufstellender Wände prüft man mit der Wasserwaage,'] }),
      z('Das Gefälle des Daches beträgt mindestens fünf Grad, damit die', 0.4, { alternativen: ['Das Gefälle des Daches beträgt mindestens fünf Grad damit die'] }),
    ];
    expect(zeilen.flatMap(fraglicheWoerter)).toEqual([]);
  });

  it('verlesene Seite: andere Wörter an derselben Stelle machen genau diese fraglich, auch bei Sicherheit 1.0', () => {
    expect(fraglicheWoerter(z('Schraubenkiste fchle noch, Tono zwanzig und dreylig.', 0.1, {
      alternativen: ['Schraubenkiste fchle noch, Tono zwanzig und dreyhig.', 'Schraubenkiste fchle noch, Tone zwanzig und dreylig.'],
    }))).toEqual(['Tono', 'dreylig']);
    expect(fraglicheWoerter(z('Holzschut dasur in Kiderfarbe besorgt, zwei Dosen reichen für alle Win', 0.2, {
      alternativen: ['Holzschut dasur in Kiderfarbe besorgt, zwei Dosen reichen für alle Wände.'],
    }))).toEqual(['Win']);
  });

  it('eine unsichere Zeile ohne andere Lesart ist ganz fraglich', () => {
    expect(fraglicheWoerter(z('Tox zwanzig', 0.1, { sicherheit: 0.4 }))).toEqual(['Tox', 'zwanzig']);
  });

  it('übernimmt sie in den Text der Seite und lässt korrigierte und bestätigte fallen', () => {
    const t = seitenTextAus({ breite: 1240, hoehe: 1754, ms: 600, zeilen: [z('Das Gefalle ist steil', 0.1, { sicherheit: 0.5, alternativen: ['Das Gefälle ist steil'] })] }, { absaetze: true }, new Date('2026-12-13T10:00:00Z'));
    expect(t.unsicher).toEqual(['Gefalle']);
    expect(t.verbessert).toBe(false);
    const verbessert = textVerbessert(t, 'Das Gefälle ist steil');
    expect(verbessert.unsicher).toEqual([]);
    expect(verbessert.verbessert).toBe(true);
    expect(wortBestaetigt(t, 'Gefalle').unsicher).toEqual([]);
  });
});

describe('Bereiche', () => {
  it('nimmt Zeilen, die der Bereich zur Hälfte überdeckt, und darin die Wörter mit der Mitte im Bereich', () => {
    const zeilen = [z('links rechts', 0.1, { x: 0, b: 1 }), z('noch links noch rechts', 0.13, { x: 0, b: 1 })];
    const teil = zeilenImBereich(zeilen, { x: 0, y: 0.09, b: 0.5, h: 0.03 });
    expect(teil.map((x) => x.text)).toEqual(['links']);
    expect(teil[0].rahmen.b).toBeLessThan(0.5);
    expect(textImBereich(zeilen, { x: 0, y: 0.09, b: 1, h: 0.07 }, { absaetze: false })).toBe('links rechts\n\nnoch links noch rechts');
    expect(zeilenImBereich(zeilen, { x: 0, y: 0.111, b: 1, h: 0.005 })).toEqual([]);
  });
});

describe('Speichern', () => {
  it('schreibt und liest den Text einer Seite verlustfrei bis auf gerundete Rahmen', () => {
    const t = seitenTextAus({ breite: 1000, hoehe: 1414, ms: 1, zeilen: SEITE }, { absaetze: true });
    const zurueck = seitenTextLesen(JSON.parse(JSON.stringify(seitenTextSchreiben(t))));
    expect(zurueck?.text).toBe(t.text);
    expect(zurueck?.zeilen).toHaveLength(SEITE.length);
    expect(rahmenPassen(t, 1000, 1414)).toBe(true);
    expect(rahmenPassen(t, 1414, 1000)).toBe(false);
  });

  it('liest kaputte Zeilen nicht mit', () => {
    expect(zeilenLesen([{ text: 'a', rahmen: { x: 0, y: 0, b: 2, h: 0.1 }, sicherheit: 'x' }, { text: 5 }, null])).toEqual([
      { text: 'a', rahmen: { x: 0, y: 0, b: 1, h: 0.1 }, sicherheit: 0, alternativen: [] },
    ]);
  });

  it('hält Texte in mappe.json, benennt sie mit der Seite um und behält sie im Papierkorb', () => {
    const t = seitenTextAus({ breite: 1, hoehe: 1, ms: 1, zeilen: [z('Hallo', 0.1)] }, { absaetze: true });
    let m = seitenTextSetzen({ ...mappeNeu(['scan-a.jpg', 'scan-b.jpg']) }, 'scan-a.jpg', t);
    const gelesen = mappeLesen(mappeSchreiben(m));
    expect(gelesen.ok && gelesen.mappe.texte['scan-a.jpg']?.text).toBe('Hallo');
    m = seitenUmbenennen(m, m.seiten, [['scan-a.jpg', 'scan-a.webp']]);
    expect(Object.keys(m.texte)).toEqual(['scan-a.webp']);
    m = ohneSeiten(m, m.seiten, ['scan-a.webp']);
    expect(m.seiten).toEqual(['scan-b.jpg']);
    expect(m.texte['scan-a.webp']?.text).toBe('Hallo');
  });

  it('behält unlesbare Einträge und führt Texte je Seite zusammen', () => {
    const roh = JSON.stringify({ fassung: 1, seiten: ['scan-a.jpg'], texte: { 'scan-a.jpg': { kaputt: true } } });
    const g = mappeLesen(roh);
    expect(g.ok && JSON.parse(mappeSchreiben(g.mappe)).texte).toEqual({ 'scan-a.jpg': { kaputt: true } });
    const t = (text: string) => seitenTextAus({ breite: 1, hoehe: 1, ms: 1, zeilen: [z(text, 0.1)] }, { absaetze: true });
    const basis = mappeSchreiben(mappeNeu(['scan-a.jpg', 'scan-b.jpg']));
    const eigen = mappeSchreiben(seitenTextSetzen(mappeNeu(['scan-a.jpg', 'scan-b.jpg']), 'scan-a.jpg', t('A')));
    const fremd = mappeSchreiben(seitenTextSetzen(mappeNeu(['scan-a.jpg', 'scan-b.jpg']), 'scan-b.jpg', t('B')));
    const zusammen = mappeLesen(mappeZusammenfuehren(basis, eigen, fremd) ?? '');
    expect(zusammen.ok && Object.keys(zusammen.mappe.texte).sort()).toEqual(['scan-a.jpg', 'scan-b.jpg']);
  });
});

describe('Ausgabe', () => {
  it('setzt Teile zusammen, auf Wunsch mit Seitenzahl als Überschrift', () => {
    const teile = [{ nummer: 3, text: 'Eins' }, { nummer: 5, text: ' ' }, { nummer: 5, text: 'Zwei' }];
    expect(ausgabeText(teile, { seitenzahl: false }, (n) => `Seite ${n}`)).toBe('Eins\n\nZwei');
    expect(ausgabeText(teile, { seitenzahl: true }, (n) => `Seite ${n}`)).toBe('## Seite 3\n\nEins\n\n## Seite 5\n\nZwei');
    expect(ausgabeText([...teile, { nummer: 5, text: 'Drei' }], { seitenzahl: true }, (n) => `Seite ${n}`)).toBe('## Seite 3\n\nEins\n\n## Seite 5\n\nZwei\n\nDrei');
  });
});

describe('Stellen fraglicher Wörter', () => {
  it('findet jedes Vorkommen ohne Satzzeichen am Rand', () => {
    const text = 'Das Haus, das Hous. "Hous" steht.';
    expect(unsicherStellen(text, ['Hous'])).toEqual([
      { von: 14, bis: 18, wort: 'Hous' },
      { von: 21, bis: 25, wort: 'Hous' },
    ]);
    expect(text.slice(14, 18)).toBe('Hous');
  });

  it('ohne fragliche Wörter keine Stellen', () => {
    expect(unsicherStellen('Alles klar', [])).toEqual([]);
  });
});

describe('Text neu fügen', () => {
  const zeilen: TextZeile[] = [
    { text: 'Erste Zeile', rahmen: { x: 0.1, y: 0.1, b: 0.5, h: 0.03 }, sicherheit: 1, alternativen: [] },
    { text: 'zweite Zeile', rahmen: { x: 0.1, y: 0.14, b: 0.5, h: 0.03 }, sicherheit: 1, alternativen: [] },
  ];
  const t = seitenTextAus({ breite: 100, hoehe: 140, zeilen, ms: 1 }, { absaetze: true });

  it('fügt ohne Verbesserungen neu', () => {
    expect(t.text).toBe('Erste Zeile zweite Zeile');
    expect(textNeuGefuegt(t, { absaetze: false }).text).toBe('Erste Zeile\n\nzweite Zeile');
  });

  it('lässt verbesserten Text, wie er ist', () => {
    const v = textVerbessert(t, 'Eigener Text');
    expect(textNeuGefuegt(v, { absaetze: false })).toBe(v);
  });
});

