import { describe, expect, it } from 'vitest';
import { findeLinks, linksAnpassen, wikiAufloesen, zielAufloesen } from '../src/kern/links';
import { aufloesen, dateinameAusTitel, eindeutigerName, normalisieren, relativerPfad } from '../src/kern/pfade';
import { seiteAnalysieren } from '../src/kern/suche';

describe('Pfade', () => {
  it('normalisiert und bleibt in der Wurzel', () => {
    expect(normalisieren('a/./b/../c.md')).toBe('a/c.md');
    expect(normalisieren('../x')).toBeNull();
  });

  it('bildet relative Wege und löst sie auf', () => {
    expect(relativerPfad('A/B/x.md', 'A/C/y.md')).toBe('../C/y.md');
    expect(relativerPfad('x.md', 'A/y.md')).toBe('A/y.md');
    expect(relativerPfad('A/x.md', 'A/y.md')).toBe('y.md');
    expect(aufloesen('A/B/x.md', '../C/y.md')).toBe('A/C/y.md');
  });

  it('macht Dateinamen aus Titeln', () => {
    expect(dateinameAusTitel('Plan: A/B?', 'Ohne Titel')).toBe('Plan- A-B-');
    expect(dateinameAusTitel('  ...  ', 'Ohne Titel')).toBe('Ohne Titel');
    expect(dateinameAusTitel('Größe & Maß', 'x')).toBe('Größe & Maß');
    expect(eindeutigerName('Seite', '.md', ['seite.md', 'Seite 2.md'])).toBe('Seite 3.md');
    expect(eindeutigerName('bild', '.png', ['bild.png'], '-', 1)).toBe('bild-1.png');
  });

  it('vergibt Anker der Überschriften nach GitHub-Regel (markdown/anker.ts), auch bei Doppelten', () => {
    const a = seiteAnalysieren('# Über uns!\n\n## Über uns\n\n## über-uns-1\n\n### A & B: C\n');
    expect(a.ueberschriften.map((u) => u.anker)).toEqual(['über-uns', 'über-uns-1', 'über-uns-1-1', 'a--b-c']);
  });
});

describe('Links finden', () => {
  it('findet Markdown-, Bild-, Definitions-, HTML- und Wiki-Links, nicht in Code', () => {
    const text = [
      '---',
      'title: "[x](nicht.md)"',
      '---',
      '[Text](a.md) ![Bild](assets/b.png "width=50") <https://x.de>',
      '[ref]: c.md "Titel"',
      '[^1]: Fußnote',
      '<img src="assets/d.png" width="40">',
      '[[Seite|Anzeige]] und `[x](code.md)`',
      '```',
      '[x](zaun.md)',
      '```',
    ].join('\n');
    const funde = findeLinks(text).map((f) => [f.art, f.ziel]);
    expect(funde).toEqual([
      ['markdown', 'a.md'],
      ['bild', 'assets/b.png'],
      ['definition', 'c.md'],
      ['html', 'assets/d.png'],
      ['wiki', 'Seite'],
    ]);
  });

  it('versteht Spitzklammern, Klammern im Ziel und Prozentzeichen', () => {
    expect(findeLinks('[a](<Mein Ordner/x.md>)')[0].ziel).toBe('<Mein Ordner/x.md>');
    expect(findeLinks('[a](x_(1).md)')[0].ziel).toBe('x_(1).md');
    expect(zielAufloesen('A/s.md', 'Mein%20Ordner/x.md#teil')).toEqual({ pfad: 'A/Mein Ordner/x.md', anker: 'teil' });
    expect(zielAufloesen('s.md', 'https://example.org')).toBeNull();
    expect(zielAufloesen('s.md', '#nur-anker')).toBeNull();
  });

  it('löst Wiki-Links nach Pfad oder Name auf', () => {
    const seiten = ['Start.md', 'Projekte/Alpha.md', 'Projekte/Beta/index.md'];
    expect(wikiAufloesen('Alpha', seiten)?.pfad).toBe('Projekte/Alpha.md');
    expect(wikiAufloesen('Projekte/Alpha#Ziele', seiten)).toEqual({ pfad: 'Projekte/Alpha.md', anker: 'Ziele' });
    expect(wikiAufloesen('alpha', seiten)?.pfad).toBe('Projekte/Alpha.md');
    expect(wikiAufloesen('Gamma', seiten)).toBeNull();
  });
});

describe('Links anpassen', () => {
  it('passt Links mit Pfad auf eine umbenannte Seite an, Wiki-Links und Rest bleiben unverändert', () => {
    const text = '# Start\n\nSiehe [die Seite](A/Alt.md#ziele "Titel") und [[Alt|hier]], *sonst* nichts.\n';
    const r = linksAnpassen(text, {
      altBasis: 'Start.md',
      neuBasis: 'Start.md',
      umzug: (p) => (p === 'A/Alt.md' ? 'A/Neu.md' : p.startsWith('A/Alt/') ? p.replace('A/Alt/', 'A/Neu/') : null),
    });
    expect(r.text).toBe('# Start\n\nSiehe [die Seite](A/Neu.md#ziele "Titel") und [[Alt|hier]], *sonst* nichts.\n');
    expect(r.anzahl).toBe(1);
  });

  it('berechnet Links der verschobenen Seite selbst neu', () => {
    const text = '[Start](../Start.md) [Unter](Alt/Unter.md) ![b](assets/b.png)';
    const umzug = (p: string) => (p === 'A/Alt.md' ? 'B/Alt.md' : p.startsWith('A/Alt/') ? p.replace('A/Alt/', 'B/Alt/') : null);
    const r = linksAnpassen(text, { altBasis: 'A/Alt.md', neuBasis: 'B/Alt.md', umzug });
    // Start bleibt gleich weit entfernt, Unterseite wandert mit, Anhang im alten Ordner bleibt erreichbar.
    expect(r.text).toBe('[Start](../Start.md) [Unter](Alt/Unter.md) ![b](../A/assets/b.png)');
  });

  it('kodiert Leerzeichen, behält Spitzklammern und Umlaute', () => {
    const umzug = (p: string) => (p === 'x.md' ? 'Mein Ordner/Größe (neu).md' : null);
    const a = { altBasis: 's.md', neuBasis: 's.md', umzug };
    expect(linksAnpassen('[a](x.md)', a).text).toBe('[a](Mein%20Ordner/Größe%20%28neu%29.md)');
    expect(linksAnpassen('[a](<x.md>)', a).text).toBe('[a](<Mein Ordner/Größe (neu).md>)');
  });

  it('lässt externe Links und Anker unberührt', () => {
    const text = '[a](https://x.de/A/Alt.md) [b](#teil) [c](mailto:a@b.example)';
    const r = linksAnpassen(text, { altBasis: 'Start.md', neuBasis: 'Neu/Start.md', umzug: () => null });
    expect(r.text).toBe(text);
  });
});
