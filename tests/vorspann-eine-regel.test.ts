/**
 * Eine Regel für den Vorspann: Titel, Symbol und Schlagwörter werden gelesen und geschrieben wie jede
 * Eigenschaft (`markdown/eigenschaften.ts`). Geschrieben werden nur die Zeilen des Felds; Zeilenenden, Kommentare und
 * Reihenfolge bleiben, ein Vorspann, der kein gültiges YAML ist, bleibt unberührt.
 */
import { describe, expect, it } from 'vitest';
import { seitenMeta, symbolImVorspannSetzen, titelImVorspannSetzen } from '../src/kern/seitenbaum';
import { eigenschaftenLesen } from '../src/markdown/eigenschaften';

/**
 * Vorspann, die kein gültiges YAML sind und auch nicht tolerant gelesen werden: offene Anführung und offene Klammer
 * über mehrere Zeilen, Tabulator im Einzug, doppelter Schlüssel.
 */
const KEIN_YAML = [
  '---\ntitle: Alt\nicon: 📘\nnotiz: "offen\n  weiter\n---\nText',
  '---\ntitle: Alt\nicon: 📘\ntags: [a,\n  b\n---\nText',
  '---\ntitle: Alt\nicon: 📘\n\tx: 1\n---\nText',
  '---\ntitle: Alt\nicon: 📘\ntitle: Noch einer\n---\nText',
];

describe('Titel lesen und setzen über die Eigenschaften', () => {
  it('gemischte Zeilenenden bleiben, wie sie sind', () => {
    expect(titelImVorspannSetzen('---\r\ntitle: Alt\nicon: x\r\n---\nText\r\n', 'Neu')).toBe('---\r\ntitle: Neu\nicon: x\r\n---\nText\r\n');
    expect(titelImVorspannSetzen('---\ntitle: Alt\r\n---\r\nText', 'Neu')).toBe('---\ntitle: Neu\r\n---\r\nText');
  });

  it('Kommentare, Abstände, Anführungszeichen und Reihenfolge bleiben', () => {
    expect(titelImVorspannSetzen('---\n# Kopf\nicon: x\ntitle:   Alt   # Titel\n\nx: 1\n---\n', 'Neu')).toBe('---\n# Kopf\nicon: x\ntitle:   Neu   # Titel\n\nx: 1\n---\n');
    expect(titelImVorspannSetzen('---\ntitle: "Alt"  # Titel\n---\n', 'Neu')).toBe('---\ntitle: "Neu"  # Titel\n---\n');
    expect(seitenMeta('---\ntitle: "Alt"  # Titel\n---\n').titel).toBe('Alt');
  });

  it('Vorspann mit "..." am Ende', () => {
    expect(titelImVorspannSetzen('---\r\ntitle: Alt\r\n...\r\nText', 'Neu')).toBe('---\r\ntitle: Neu\r\n...\r\nText');
    expect(seitenMeta('---\ntitle: Alt\n...').titel).toBe('Alt');
  });

  it('ein Vorspann, der kein gültiges YAML ist, bleibt unberührt und nennt keinen Titel', () => {
    for (const text of KEIN_YAML) {
      expect(eigenschaftenLesen(text).gueltig).toBe(false);
      expect(titelImVorspannSetzen(text, 'Neu')).toBe(text);
      expect(seitenMeta(text).titel).toBeUndefined();
    }
  });

  it('ein Titel, den nur der Quelltext ändert, bleibt; die Seite heißt dann wie ihre Datei', () => {
    const text = '---\ntitle: >\n  Langer\n  Titel\n---\nText';
    expect(seitenMeta(text).titel).toBeUndefined();
    expect(titelImVorspannSetzen(text, 'Neu')).toBe(text);
  });

  it('Seite ohne Vorspann oder ohne Titel darin bleibt', () => {
    expect(titelImVorspannSetzen('Text\r\n', 'Neu')).toBe('Text\r\n');
    expect(titelImVorspannSetzen('---\nicon: x\n---\nText', 'Neu')).toBe('---\nicon: x\n---\nText');
    expect(titelImVorspannSetzen('---\ntitle:\n---\nText', 'Neu')).toBe('---\ntitle:\n---\nText');
  });

  it('`titel` gilt wie `title`, es zählt der erste der beiden', () => {
    expect(titelImVorspannSetzen('---\ntitel: Alt\ntitle: Zweiter\n---\n', 'Neu')).toBe('---\ntitel: Neu\ntitle: Zweiter\n---\n');
    expect(seitenMeta('---\ntitel: Alt\ntitle: Zweiter\n---\n').titel).toBe('Alt');
  });
});

describe('Symbol setzen über die Eigenschaften', () => {
  it('gemischte Zeilenenden: Ein neuer Eintrag nimmt das Zeilenende der ersten Zeile, der Rest bleibt', () => {
    expect(symbolImVorspannSetzen('---\ntitle: T\r\n---\nText\r\n', '🚀')).toBe('---\ntitle: T\r\nicon: 🚀\n---\nText\r\n');
    expect(symbolImVorspannSetzen('---\r\nicon: 📘\nx: 1\r\n---\r\n', '🚀')).toBe('---\r\nicon: 🚀\nx: 1\r\n---\r\n');
    expect(symbolImVorspannSetzen('---\r\nx: 1\nicon: 📘\r\n---\n', null)).toBe('---\r\nx: 1\n---\n');
  });

  it('Kommentare und Reihenfolge bleiben, auch beim Entfernen', () => {
    const text = '---\n# Kopf\nicon: 📘 # Buch\n# Mitte\ntitle: T\n---\nText';
    expect(symbolImVorspannSetzen(text, '🚀')).toBe('---\n# Kopf\nicon: 🚀 # Buch\n# Mitte\ntitle: T\n---\nText');
    expect(symbolImVorspannSetzen(text, null)).toBe('---\n# Kopf\n# Mitte\ntitle: T\n---\nText');
  });

  it('Vorspann mit "..." am Ende', () => {
    expect(symbolImVorspannSetzen('---\r\na: 1\r\n...\r\nText', '🚀')).toBe('---\r\na: 1\r\nicon: 🚀\r\n...\r\nText');
    expect(symbolImVorspannSetzen('---\na: 1\nicon: 📘\n...', null)).toBe('---\na: 1\n...');
  });

  it('ein Vorspann, der kein gültiges YAML ist, bleibt unberührt: Setzen und Entfernen melden, dass es nicht geht', () => {
    for (const text of KEIN_YAML) {
      expect(symbolImVorspannSetzen(text, '🚀')).toBeNull();
      expect(symbolImVorspannSetzen(text, null)).toBeNull();
      expect(seitenMeta(text).symbol).toBeUndefined();
    }
  });

  it('ein Symbol, das nur der Quelltext ändert, bleibt unberührt', () => {
    const text = '---\nicon: |\n  📘\n---\n';
    expect(symbolImVorspannSetzen(text, '🚀')).toBeNull();
    expect(symbolImVorspannSetzen(text, null)).toBeNull();
  });

  it('Seite ohne Vorspann: Setzen legt einen an, mit Zeilenende und BOM der Datei', () => {
    expect(symbolImVorspannSetzen('Text\r\nmehr\r\n', '🚀')).toBe('---\r\nicon: 🚀\r\n---\r\nText\r\nmehr\r\n');
    expect(symbolImVorspannSetzen('﻿Text', '🚀')).toBe('﻿---\nicon: 🚀\n---\nText');
    expect(symbolImVorspannSetzen('Text', null)).toBe('Text');
  });
});

describe('Titel, Symbol und Schlagwörter lesen wie die Eigenschaften', () => {
  it('Anführungszeichen und Kommentare zählen nicht zum Wert', () => {
    expect(seitenMeta('---\ntitle: "A: B"  # K\nicon: \'📘\' # Buch\n---\n')).toEqual({ titel: 'A: B', symbol: '📘', schlagwoerter: [] });
  });

  it('Schlagwörter: Kommas in Anführungszeichen, Kommentare und Leerzeilen in der Liste', () => {
    expect(seitenMeta('---\ntags: ["a, b", c] # Liste\n---\n').schlagwoerter).toEqual(['a, b', 'c']);
    expect(seitenMeta('---\ntags:\n  - a # erstes\n  # dazwischen\n\n  - b\n---\n').schlagwoerter).toEqual(['a', 'b']);
    expect(seitenMeta('---\ntags: rot, grün\n---\n').schlagwoerter).toEqual(['rot', 'grün']);
  });

  it('kein gültiges YAML: weder Titel noch Symbol noch Schlagwörter', () => {
    expect(seitenMeta('---\ntitle: Alt\ntags: [a, b]\nx: "offen\n  weiter\n---\n')).toEqual({ schlagwoerter: [] });
  });

  it('nur Werte auf oberster Ebene, Ja/Nein und Verschachteltes sind kein Titel', () => {
    expect(seitenMeta('---\nmeta:\n  title: Innen\nicon: true\n---\n')).toEqual({ schlagwoerter: [] });
  });
});
