import { describe, expect, it } from 'vitest';
import type { Begriff } from '../src/kern/vertrag';
import { begriffeFiltern, erwaehnungenVerlinken, variantenLesen, weiterleitungsZiel, zielArt } from '../src/oberflaeche/logik/begriffe';
import { vorschauText } from '../src/oberflaeche/logik/text';

describe('Begriffe: Ziele und Liste', () => {
  it('erkennt die Art des Ziels', () => {
    expect(zielArt('Projekte/Alpha#Ziele')).toBe('seite');
    expect(zielArt('https://beispiel.de/handbuch')).toBe('extern');
    expect(zielArt('-> Projekt Alpha')).toBe('weiterleitung');
    expect(weiterleitungsZiel('->  Projekt Alpha ')).toBe('Projekt Alpha');
  });

  it('liest Varianten ohne Leeres und Doppeltes', () => {
    expect(variantenLesen(' Alpha, Alphas,, Alpha ')).toEqual(['Alpha', 'Alphas']);
  });

  it('sortiert ohne Suche alphabetisch und findet über Varianten', () => {
    const liste: Begriff[] = [
      { name: 'Zebra', ziel: 'Tiere/Zebra', varianten: [], beschreibung: '', mappe: '' },
      { name: 'Projekt Alpha', ziel: 'Projekte/Alpha', varianten: ['Alphas'], beschreibung: 'Unser erstes Projekt', mappe: '' },
      { name: 'Ärger', ziel: 'x', varianten: [], beschreibung: '', mappe: '' },
    ];
    expect(begriffeFiltern(liste, '').map((b) => b.name)).toEqual(['Ärger', 'Projekt Alpha', 'Zebra']);
    expect(begriffeFiltern(liste, 'alphas').map((b) => b.name)).toEqual(['Projekt Alpha']);
  });
});

describe('Erwähnungen verlinken', () => {
  const w = (wort: string, ziel = wort) => ({ wort, ziel });

  it('verlinkt ganze Wörter, Groß und Klein egal, mit eigenem Text bei anderer Schreibweise', () => {
    const erg = erwaehnungenVerlinken('Das Projekt Alpha läuft. projekt alpha ist gut. Alphabet nicht.', [w('Projekt Alpha')]);
    expect(erg.text).toBe('Das [[Projekt Alpha]] läuft. [[Projekt Alpha|projekt alpha]] ist gut. Alphabet nicht.');
    expect(erg.anzahl).toBe(2);
  });

  it('lässt Code, Links, Bilder und Vorspann in Ruhe', () => {
    const text = '---\ntitle: Alpha\n---\nSiehe [Alpha](alpha.md), [[Alpha]] und `Alpha`.\n\n```\nAlpha\n```\n![Alpha](a.png) Alpha';
    const erg = erwaehnungenVerlinken(text, [w('Alpha')]);
    expect(erg.anzahl).toBe(1);
    expect(erg.text.endsWith('![Alpha](a.png) [[Alpha]]')).toBe(true);
  });

  it('nimmt die längste Variante zuerst, je Wort sein Ziel, und meldet, wenn nichts frei ist', () => {
    expect(erwaehnungenVerlinken('Alphas Plan', [w('Alpha', 'Projekt Alpha'), w('Alphas', 'Projekt Alpha')]).text).toBe('[[Projekt Alpha|Alphas]] Plan');
    expect(erwaehnungenVerlinken('nichts', [w('Alpha')])).toEqual({ text: 'nichts', anzahl: 0 });
    expect(erwaehnungenVerlinken('Alpha', [w(' ', 'Alpha')]).anzahl).toBe(0);
  });

  it('findet dasselbe wie die Erkennung des Kerns (Zeilenumbruch im Titel, kurze Wörter nie)', () => {
    expect(erwaehnungenVerlinken('Das Projekt\nAlpha läuft', [w('Projekt Alpha')]).text).toBe('Das [[Projekt Alpha|Projekt\nAlpha]] läuft');
    expect(erwaehnungenVerlinken('KI hilft', [w('KI')]).anzahl).toBe(0);
  });

  it('nimmt den Pfad als Ziel, wenn der Titel nicht eindeutig ist', () => {
    expect(erwaehnungenVerlinken('Siehe Notizen', [w('Notizen', 'Ordner/Notizen')]).text).toBe('Siehe [[Ordner/Notizen|Notizen]]');
  });
});

describe('Vorschau einer Seite', () => {
  it('zeigt die ersten Zeilen ohne Vorspann, Überschriften und Zeichen', () => {
    const md = '---\nicon: 📘\n---\n# Titel\n\nDas ist **fett** und [[Ziel|ein Link]].\n\n- Punkt *eins*\n\n```js\ncode()\n```\nEnde.';
    expect(vorschauText(md)).toBe('Das ist fett und ein Link. Punkt eins Ende.');
  });

  it('beginnt beim Abschnitt des Ankers und kürzt lange Texte', () => {
    const md = '# A\n\nErster.\n\n## Ziele\n\nZweiter Teil.';
    expect(vorschauText(md, 'ziele')).toBe('Zweiter Teil.');
    expect(vorschauText(`${'wort '.repeat(100)}`, undefined, 40).length).toBeLessThanOrEqual(40);
  });
});
