import { describe, expect, it } from 'vitest';
import { ueberschriftenAusMarkdown, wannKurz, wannText, woerter, zeichen } from '../src/oberflaeche/logik/text';
import { betrifft, pfadNachVerschiebung } from '../src/oberflaeche/logik/pfade';

describe('Wörter und Zeichen', () => {
  it('zählt Wörter mit Umlauten und Bindestrichen', () => {
    expect(woerter('Grüße aus Köln-Süd, 2026!')).toBe(4);
    expect(woerter('')).toBe(0);
  });

  it('zählt Zeichen ohne Zeilenumbrüche, Emoji als eins', () => {
    expect(zeichen('ab\ncd')).toBe(4);
    expect(zeichen('🚀a')).toBe(2);
  });
});

describe('Überschriften aus Markdown', () => {
  it('liest ATX-Überschriften außerhalb von Code und Vorspann', () => {
    const md = '---\ntitle: x\n# kein\n---\n# Eins\n\n```\n# nicht\n```\n## Zwei **fett** ##\n### Eins\n';
    expect(ueberschriftenAusMarkdown(md)).toEqual([
      { ebene: 1, text: 'Eins', roh: 'Eins', anker: 'eins', zeile: 5 },
      { ebene: 2, text: 'Zwei fett', roh: 'Zwei **fett**', anker: 'zwei-fett', zeile: 10 },
      { ebene: 3, text: 'Eins', roh: 'Eins', anker: 'eins-1', zeile: 11 },
    ]);
  });

  it('bildet Anker nach GitHub-Regel mit Umlauten, wie der Editor', () => {
    const anker = ueberschriftenAusMarkdown('# Größe & Gewicht!\n\n# Größe & Gewicht!\n\n# Größe & Gewicht 1\n').map((u) => u.anker);
    expect(anker).toEqual(['größe--gewicht', 'größe--gewicht-1', 'größe--gewicht-1-1']);
  });
});

describe('Zeitangaben', () => {
  const jetzt = Date.UTC(2026, 11, 2, 12, 0, 0);
  it('formuliert kurz und verständlich', () => {
    expect(wannText(jetzt - 10_000, jetzt)).toBe('gerade eben');
    expect(wannText(jetzt - 60_000, jetzt)).toBe('vor 1 Minute');
    expect(wannText(jetzt - 5 * 60_000, jetzt)).toBe('vor 5 Minuten');
    expect(wannText(jetzt - 3 * 3_600_000, jetzt)).toBe('vor 3 Stunden');
    expect(wannText(jetzt - 3 * 86_400_000, jetzt)).toMatch(/^am 29\. November 2026/);
  });

  it('Zukunft (falsche Uhr) nur kurz als "gerade eben", sonst das Datum; ungültige Zeitpunkte zeigen nichts', () => {
    expect(wannKurz(jetzt + 2 * 60_000, jetzt)).toBe('gerade eben');
    expect(wannText(jetzt + 2 * 60_000, jetzt)).toBe('gerade eben');
    expect(wannKurz(jetzt + 10 * 60_000, jetzt)).toBe('02.12.');
    expect(wannKurz(jetzt + 2 * 86_400_000, jetzt)).toBe('04.12.');
    expect(wannText(jetzt + 2 * 86_400_000, jetzt)).toMatch(/^am 4\. Dezember 2026/);
    expect(wannKurz(jetzt + 400 * 86_400_000, jetzt)).toBe('06.01.2028');
    for (const ungueltig of [Number.NaN, Number.POSITIVE_INFINITY, 8.64e15 + 1]) {
      expect(wannKurz(ungueltig, jetzt)).toBe('');
      expect(wannText(ungueltig, jetzt)).toBe('');
    }
  });

  it('kurz für enge Spalten: bis zu einem Tag wie wannText, danach nur das Datum', () => {
    expect(wannKurz(jetzt - 10_000, jetzt)).toBe('gerade eben');
    expect(wannKurz(jetzt - 5 * 60_000, jetzt)).toBe('vor 5 Minuten');
    expect(wannKurz(jetzt - 23 * 3_600_000, jetzt)).toBe('vor 23 Stunden');
    expect(wannKurz(Date.UTC(2026, 8, 30, 12, 0), jetzt)).toBe('30.09.');
    expect(wannKurz(Date.UTC(2026, 0, 2, 12, 0), jetzt)).toBe('02.01.');
    expect(wannKurz(Date.UTC(2025, 8, 30, 12, 0), jetzt)).toBe('30.09.2025');
    // Die volle Angabe bleibt für Titel und Bildschirmleser.
    expect(wannText(Date.UTC(2025, 8, 30, 12, 0), jetzt)).toMatch(/^am 30\. September 2025/);
  });
});

describe('Pfade nach Umzug', () => {
  it('nimmt den Unterseiten-Ordner mit', () => {
    expect(pfadNachVerschiebung('A.md', 'A.md', 'B/A.md')).toBe('B/A.md');
    expect(pfadNachVerschiebung('A/Kind.md', 'A.md', 'B/A.md')).toBe('B/A/Kind.md');
    expect(pfadNachVerschiebung('AB.md', 'A.md', 'X.md')).toBe('AB.md');
    expect(pfadNachVerschiebung('Ordner/x.md', 'Ordner', 'Neu')).toBe('Neu/x.md');
  });

  it('erkennt betroffene Pfade', () => {
    expect(betrifft('A/Kind.md', 'A.md')).toBe(true);
    expect(betrifft('A.md', 'A.md')).toBe(true);
    expect(betrifft('AB.md', 'A.md')).toBe(false);
  });
});
