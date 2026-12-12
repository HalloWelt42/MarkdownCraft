import { describe, expect, it } from 'vitest';
import { rumpf, rumpfErsetzen, schlagwoerterLesen, schlagwoerterSetzen } from '../src/oberflaeche/logik/vorspann';
import { ueberschriftenAusMarkdown, vorschauText } from '../src/oberflaeche/logik/text';

describe('Text unter dem Vorspann', () => {
  it('trennt Vorspann und Rumpf', () => {
    expect(rumpf('---\ntitle: X\n---\nText')).toBe('Text');
    expect(rumpf('Kein Vorspann')).toBe('Kein Vorspann');
    expect(rumpf('---\n---\nText')).toBe('Text');
  });

  it('ohne BOM, bei CRLF wie bei LF', () => {
    expect(rumpf('﻿---\r\na: 1\r\n---\r\nText')).toBe('Text');
    expect(rumpf('﻿Text')).toBe('Text');
  });

  it('nimmt eine Trennlinie mitten im Text nicht als Vorspann', () => {
    expect(rumpf('Text\n---\nmehr')).toBe('Text\n---\nmehr');
  });
});

describe('Schlagwörter lesen', () => {
  it('versteht Flussliste, Blockliste und einfache Liste', () => {
    expect(schlagwoerterLesen('---\ntags: [a, "b c", \'d\']\n---\n').liste).toEqual(['a', 'b c', 'd']);
    expect(schlagwoerterLesen('---\ntitle: T\ntags:\n  - eins\n  - zwei\nicon: x\n---\n').liste).toEqual(['eins', 'zwei']);
    expect(schlagwoerterLesen('---\ntags: rot, grün\n---\n').liste).toEqual(['rot', 'grün']);
    expect(schlagwoerterLesen('Ohne')).toEqual({ liste: [], aenderbar: true });
  });
});

describe('Schlagwörter setzen', () => {
  it('legt einen Vorspann an, wenn keiner da ist', () => {
    expect(schlagwoerterSetzen('# Text\n', ['a'])).toBe('---\ntags: [a]\n---\n# Text\n');
  });

  it('ändert nur die tags-Zeile und lässt den Rest wörtlich', () => {
    const vorher = '---\ntitle:   "Mein Titel"\ntags: [a]\nicon: 🚀\n---\nText';
    expect(schlagwoerterSetzen(vorher, ['a', 'b'])).toBe('---\ntitle:   "Mein Titel"\ntags: [a, b]\nicon: 🚀\n---\nText');
  });

  it('behält die Blockform', () => {
    const vorher = '---\ntags:\n    - a\n---\n';
    expect(schlagwoerterSetzen(vorher, ['a', 'b'])).toBe('---\ntags:\n    - a\n    - b\n---\n');
  });

  it('setzt Anführungszeichen nur bei Bedarf', () => {
    expect(schlagwoerterSetzen('', ['einfach', 'mit, komma'])).toBe('---\ntags: [einfach, "mit, komma"]\n---\n');
  });

  it('entfernt den Eintrag und einen dann leeren Vorspann', () => {
    expect(schlagwoerterSetzen('---\ntitle: T\ntags: [a]\n---\nText', [])).toBe('---\ntitle: T\n---\nText');
    expect(schlagwoerterSetzen('---\ntags: [a]\n---\nText', [])).toBe('Text');
    expect(schlagwoerterSetzen('Text', [])).toBe('Text');
  });

  it('behält CRLF und BOM', () => {
    expect(schlagwoerterSetzen('﻿---\r\ntags: [a]\r\n---\r\nText\r\n', ['b'])).toBe('﻿---\r\ntags: [b]\r\n---\r\nText\r\n');
  });

  it('liest gesetzte Schlagwörter unverändert zurück', () => {
    const werte = ['eins', 'zwei drei', 'mit "quote"', 'ä-ö'];
    expect(schlagwoerterLesen(schlagwoerterSetzen('Text', werte)).liste).toEqual(werte);
  });
});

describe('Rumpf ersetzen', () => {
  it('lässt den Vorspann stehen', () => {
    expect(rumpfErsetzen('---\nicon: x\n---\n', '## Neu\n')).toBe('---\nicon: x\n---\n## Neu\n');
    expect(rumpfErsetzen('', '## Neu\n')).toBe('## Neu\n');
  });

  it('übernimmt CRLF der Datei', () => {
    expect(rumpfErsetzen('---\r\na: 1\r\n---\r\n', 'a\nb\n')).toBe('---\r\na: 1\r\n---\r\na\r\nb\r\n');
  });
});

describe('Dieselbe Regel für den Vorspann wie im Editor', () => {
  it('nur Kommentare sind ein Vorspann, Schlagwörter kommen hinein', () => {
    expect(rumpf('---\n# bleibt\n---\n# Kopf\n')).toBe('# Kopf\n');
    expect(schlagwoerterSetzen('---\n# bleibt\n---\n# Kopf\n', ['a'])).toBe('---\n# bleibt\ntags: [a]\n---\n# Kopf\n');
    expect(schlagwoerterSetzen('---\n# bleibt\ntags: [a]\n---\n# Kopf\n', [])).toBe('---\n# bleibt\n---\n# Kopf\n');
  });

  it('"..." als Ende: Schlagwörter kommen in diesen Vorspann, die Linien bleiben, wie sie sind', () => {
    const text = '---  \na: 1\n...\nText\n';
    expect(schlagwoerterLesen('---\ntags: [x]\n...\n').liste).toEqual(['x']);
    expect(schlagwoerterSetzen(text, ['x'])).toBe('---  \na: 1\ntags: [x]\n...\nText\n');
    expect(rumpf(text)).toBe('Text\n');
    expect(rumpfErsetzen('---\na: 1\n...', 'Neu\n')).toBe('---\na: 1\n...\nNeu\n');
  });

  it('eine Trennlinie mit Text darunter ist kein Vorspann, auch nicht für Schlagwörter, Statistik und Vorschau', () => {
    const text = '---\n\nEinleitung.\n\n---\n## Abschnitt\n';
    expect(schlagwoerterSetzen(text, ['x'])).toBe(`---\ntags: [x]\n---\n${text}`);
    expect(rumpf(text)).toBe(text);
    expect(vorschauText(text)).toContain('Einleitung.');
    expect(ueberschriftenAusMarkdown(text).map((u) => u.text)).toEqual(['Abschnitt']);
    expect(ueberschriftenAusMarkdown('---\na: 1\n---\n# Kopf\n')).toMatchObject([{ text: 'Kopf', zeile: 4 }]);
  });
});

describe('Schlagwörter schreiben über dieselbe Stelle wie die Eigenschaften', () => {
  it('gemischte Zeilenenden bleiben, wie sie sind', () => {
    expect(schlagwoerterSetzen('---\r\ntitle: T\nicon: x\r\ntags: [a]\n---\r\nText\n', ['a', 'b'])).toBe('---\r\ntitle: T\nicon: x\r\ntags: [a, b]\n---\r\nText\n');
    expect(schlagwoerterSetzen('---\ntitle: T\r\n---\nText', ['a'])).toBe('---\ntitle: T\r\ntags: [a]\n---\nText');
    expect(schlagwoerterSetzen('---\ntags:\r\n  - a\n  - b\r\nicon: x\n---\n', ['b', 'c'])).toBe('---\ntags:\r\n  - b\r\n  - c\nicon: x\n---\n');
    expect(schlagwoerterSetzen('---\r\ntitle: T\ntags: [a]\r\n---\r\n', [])).toBe('---\r\ntitle: T\n---\r\n');
  });

  it('Kommentare, Abstände und Reihenfolge im Vorspann bleiben', () => {
    const vorher = '---\n# Kopf\ntags:   [a]   # Schlagwörter\n\n# Ende\ntitle: T\n---\nText';
    expect(schlagwoerterSetzen(vorher, ['a', 'b'])).toBe('---\n# Kopf\ntags:   [a, b]   # Schlagwörter\n\n# Ende\ntitle: T\n---\nText');
    const block = '---\ntags:\n  - a # erstes\n  # dazwischen\n  - b\nicon: x\n---\n';
    expect(schlagwoerterLesen(block).liste).toEqual(['a', 'b']);
    expect(schlagwoerterSetzen(block, ['a', 'b', 'c'])).toBe('---\ntags:\n  - a # erstes\n  # dazwischen\n  - b\n  - c\nicon: x\n---\n');
    expect(schlagwoerterSetzen(block, ['b'])).toBe('---\ntags:\n  # dazwischen\n  - b\nicon: x\n---\n');
  });

  it('Vorspann mit "..." am Ende', () => {
    expect(schlagwoerterSetzen('---\r\ntags: [a]\r\n...\r\nText\r\n', ['a', 'b'])).toBe('---\r\ntags: [a, b]\r\n...\r\nText\r\n');
    expect(schlagwoerterSetzen('---\na: 1\n...', ['x'])).toBe('---\na: 1\ntags: [x]\n...');
  });

  it('ein Vorspann, der kein gültiges YAML ist, bleibt unberührt und ist nicht zu ändern', () => {
    for (const text of ['---\ntitle: "offen\n  weiter\ntags: [a]\n---\nText', '---\ntags: [a,\n  b\n---\nText', '---\ntitle: T\n\tx: 1\ntags: [a]\n---\nText']) {
      expect(schlagwoerterSetzen(text, ['a', 'b'])).toBe(text);
      expect(schlagwoerterSetzen(text, [])).toBe(text);
      expect(schlagwoerterLesen(text)).toEqual({ liste: [], aenderbar: false });
    }
  });

  it('Schlagwörter, die nur der Quelltext ändert, bleiben unberührt', () => {
    const text = '---\ntags:\n  - a\n  - x: 1\n---\n';
    expect(schlagwoerterLesen(text).aenderbar).toBe(false);
    expect(schlagwoerterSetzen(text, ['a', 'b'])).toBe(text);
  });

  it('Liste in einer Zeile, über mehrere Zeilen und ein einzelner Wert', () => {
    expect(schlagwoerterSetzen('---\ntags: [a,b]\n---\n', ['a', 'b', 'c'])).toBe('---\ntags: [a,b,c]\n---\n');
    expect(schlagwoerterSetzen('---\ntags:\n- a\n---\n', ['a', 'b'])).toBe('---\ntags:\n- a\n- b\n---\n');
    expect(schlagwoerterSetzen('---\ntags: rot, grün # Farben\n---\n', ['rot', 'grün', 'blau'])).toBe('---\ntags: rot, grün, blau # Farben\n---\n');
    expect(schlagwoerterSetzen('---\ntags:\n---\n', ['a'])).toBe('---\ntags: [a]\n---\n');
  });

  it('Seite ohne Vorspann', () => {
    expect(schlagwoerterSetzen('Text\r\nmehr\r\n', ['a'])).toBe('---\r\ntags: [a]\r\n---\r\nText\r\nmehr\r\n');
    expect(schlagwoerterSetzen('﻿Text', ['a'])).toBe('﻿---\ntags: [a]\n---\nText');
    expect(schlagwoerterSetzen('Text', [])).toBe('Text');
  });

  it('was geschrieben wird, liest sich wieder genauso, auch mit Apostroph und Komma', () => {
    const werte = ["it's", 'mit, komma', '[klammer]', 'a: b', '#raute', 'ja'];
    const text = schlagwoerterSetzen('---\ntags: [x]\n---\n', werte);
    expect(schlagwoerterLesen(text)).toEqual({ liste: werte, aenderbar: true });
  });
});
