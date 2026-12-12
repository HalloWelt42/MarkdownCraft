/**
 *, Gegenprüfung: Der Vorspann wird tolerant gelesen und streng geschrieben (docs/FORMAT.md). Eine einzelne Zeile
 * `schlüssel: wert`, deren Wert YAML ablehnt, gilt als Text, so wie MarkdownCraft sie immer las; Mehrzeiliges muss gültig
 * sein. Flusslisten gehen über mehrere Zeilen, Schreiben lässt unveränderte Einträge und ihre Trenner stehen, und neue
 * Schlagwörter stehen in Anführungszeichen, wenn YAML sie sonst als Zahl, Null oder Ja/Nein läse.
 */
import { describe, expect, it } from 'vitest';
import { seitenMeta, symbolImVorspannSetzen, titelImVorspannSetzen, titelSperre } from '../src/kern/seitenbaum';
import { symbolSperre } from '../src/kern/seitensymbol';
import { eigenschaftAenderbar, eigenschaftenLesen, eigenschaftSetzen, feldSperre } from '../src/markdown/eigenschaften';
import { schlagwoerterLesen, schlagwoerterSetzen } from '../src/oberflaeche/logik/vorspann';
import { symbolSperreText, titelSperreText } from '../src/oberflaeche/logik/eigenschaften';

const seite = (vorspann: string) => `---\n${vorspann}\n---\nText`;

describe('Eine Zeile, deren Wert YAML ablehnt, gilt als Text', () => {
  const FAELLE: [string, string, string][] = [
    ['Doppelpunkt im Titel', 'title: Rezept: Brot', 'Rezept: Brot'],
    ['Text nach dem Anführungszeichen', 'title: "Brot" und Butter', '"Brot" und Butter'],
    ['Text nach einfachem Anführungszeichen', "title: 'it's'", "it's"],
    ['offenes Anführungszeichen', 'title: "Brot', '"Brot'],
    ['offene Klammer', 'title: [Brot', '[Brot'],
    ['Zeichen, mit dem kein Wert beginnt', 'title: @Brot', '@Brot'],
    ['Flussobjekt mit # vorn (Svelte)', 'title: {#if x}', '{#if x}'],
    ['Flussobjekt mit @ vorn (Svelte)', 'title: {@html x}', '{@html x}'],
    ['Kommentar zählt mit, wie bisher', 'title: A: B # C', 'A: B # C'],
  ];

  for (const [name, zeile, titel] of FAELLE) {
    it(`${name}: Titel und die übrigen Felder bleiben lesbar`, () => {
      const text = seite(`${zeile}\nicon: 📘\ntags: [a, b]`);
      expect(seitenMeta(text)).toEqual({ titel, symbol: '📘', schlagwoerter: ['a', 'b'] });
      expect(eigenschaftenLesen(text).gueltig).toBe(true);
    });
  }

  it('Ändern schreibt gültiges YAML: der Wert in Anführungszeichen, der Rest der Zeile wird ersetzt', () => {
    expect(titelImVorspannSetzen(seite('title: Rezept: Brot  # alt'), 'Rezept: Kuchen')).toBe(seite('title: "Rezept: Kuchen"'));
    expect(titelImVorspannSetzen(seite('title:\t"Brot" und Butter'), 'Brot')).toBe(seite('title:\t"Brot"'));
    expect(eigenschaftSetzen(seite('status: a: b\nx: 1'), 'status', { art: 'zahl', text: '2' })).toBe(seite('status: 2\nx: 1'));
  });

  it('ändert niemand etwas am Vorspann, bleibt die Zeile Zeichen für Zeichen', () => {
    const text = seite('title: Rezept: Brot\nicon: 📘\ntags: a: b, c');
    expect(titelImVorspannSetzen(text, 'Rezept: Brot')).toBe(text);
    expect(symbolImVorspannSetzen(text, '📘')).toBe(text);
    expect(schlagwoerterSetzen(text, ['a: b', 'c'])).toBe(text);
    expect(eigenschaftSetzen(text, 'icon', { art: 'text', text: '📘' })).toBe(text);
  });

  it('streng schreiben: jede Änderung am Vorspann bringt alle geduldeten Zeilen in gültiges YAML, gelesen wie vorher', () => {
    const text = seite('title: Rezept: Brot\n# Notiz\nstatus: "fertig" bald\nicon: 📘\ntags: [a, "b: c"');
    const gueltig = (icon: string, tags = '[a, "b: c"]') => seite(`title: "Rezept: Brot"\n# Notiz\nstatus: "\\"fertig\\" bald"\nicon: ${icon}\ntags: ${tags}`);
    expect(symbolImVorspannSetzen(text, '🚀')).toBe(gueltig('🚀'));
    expect(eigenschaftSetzen(text, 'x', { art: 'zahl', text: '1' })).toBe(`${gueltig('📘').slice(0, -'\n---\nText'.length)}\nx: 1\n---\nText`);
    expect(schlagwoerterSetzen(text, ['a', 'b: c', 'd'])).toBe(gueltig('📘', '[a, "b: c", d]'));
    expect(seitenMeta(gueltig('📘'))).toEqual(seitenMeta(text));
    // Die Eigenschaften lesen sich gleich; `tags` war Text der Zeile und ist jetzt die Liste, die MarkdownCraft daraus las
    const ohneTags = (t: string) => { const l = eigenschaftenLesen(t); return l.gueltig ? l.liste.filter((e) => e.schluessel !== 'tags') : l; };
    expect(ohneTags(gueltig('📘'))).toEqual(ohneTags(text));
  });

  it('streng schreiben gilt auch beim Entfernen, beim Titel und mit Zeilenenden der Datei', () => {
    expect(symbolImVorspannSetzen(seite('title: A: B\nicon: 📘'), null)).toBe(seite('title: "A: B"'));
    expect(titelImVorspannSetzen('---\r\ntitle: A: B\r\ntags: x: y\r\n---\r\nText', 'C')).toBe('---\r\ntitle: "C"\r\ntags: ["x: y"]\r\n---\r\nText');
    // Leerzeilen und Kommentare unter der geduldeten Zeile bleiben
    expect(symbolImVorspannSetzen(seite('title: A: B\n  # weiter\n\nicon: 📘'), '🚀')).toBe(seite('title: "A: B"\n  # weiter\n\nicon: 🚀'));
  });

  it('Schlagwörter in so einer Zeile liest MarkdownCraft wie bisher, Ändern schreibt sie gültig', () => {
    expect(schlagwoerterLesen(seite('tags: [a, "b"'))).toEqual({ liste: ['a', 'b'], aenderbar: true });
    expect(schlagwoerterLesen(seite('tags: a: b, c'))).toEqual({ liste: ['a: b', 'c'], aenderbar: true });
    expect(schlagwoerterSetzen(seite('tags: [a, "b"'), ['a', 'b', 'c'])).toBe(seite('tags: [a, b, c]'));
    expect(schlagwoerterSetzen(seite('tags: a: b, c'), ['c'])).toBe(seite('tags: [c]'));
  });

  it('über mehrere Zeilen gilt die Regel nicht: so ein Vorspann bleibt ungültig und unberührt', () => {
    for (const text of [seite('title: A: B\n  weiter'), seite('title: "offen\n  weiter'), seite('tags: [a,\n  b'), seite('tags: [a,\n  b] c')]) {
      expect(eigenschaftenLesen(text).gueltig).toBe(false);
      expect(seitenMeta(text)).toEqual({ schlagwoerter: [] });
      expect(titelImVorspannSetzen(text, 'Neu')).toBe(text);
      expect(schlagwoerterSetzen(text, ['x'])).toBe(text);
    }
  });

  it('ein Listeneintrag mit Text nach dem Anführungszeichen ist kein YAML: der Vorspann ist ungültig und bleibt unberührt', () => {
    const text = seite('title: T\ndaten:\n  - "Seiten unter "Dieser Browser" (lokal)"\n  - "b"');
    expect(eigenschaftenLesen(text)).toMatchObject({ gueltig: false, fehler: 'nachWert', zeile: 4 });
    expect(schlagwoerterSetzen(text, ['x'])).toBe(text);
    expect(eigenschaftenLesen(seite('daten:\n  - "a\n    b" x'))).toMatchObject({ gueltig: false, fehler: 'nachWert', zeile: 4 });
    expect(eigenschaftenLesen(seite('daten:\n  - a\n  - "offen'))).toMatchObject({ gueltig: false, fehler: 'anfuehrung', zeile: 4 });
    // Gültig bleiben Kommentar, Schlüssel in Anführungszeichen, mehrzeilige Werte und Blocktext
    for (const gueltig of ['daten:\n  - "a" # k\n  - "b": 1', 'daten:\n  - "a\n    b"\n  - |\n    "x" y', "daten:\n- 'it''s'"]) {
      expect(eigenschaftenLesen(seite(gueltig)).gueltig).toBe(true);
    }
  });

  it('Text nach einem Wert in Anführungszeichen oder einer Klammer und leere Einträge in Klammern lehnt YAML ab: die Zeile gilt als Text', () => {
    const FAELLE: [string, string[], string][] = [
      ['tags: ["a" b, c]', ['"a" b', 'c'], 'tags: ["\\"a\\" b", c]'],
      ['tags: [a,, b]', ['a', 'b'], 'tags: [a, b]'],
      ['tags: [[a] b]', ['[a] b'], 'tags: ["[a] b"]'],
      ['tags: [, a]', ['a'], 'tags: [a]'],
    ];
    for (const [zeile, schlagwoerter, gueltig] of FAELLE) {
      const text = seite(`${zeile}\nicon: 📘`);
      expect(seitenMeta(text)).toEqual({ symbol: '📘', schlagwoerter });
      expect(symbolImVorspannSetzen(text, '🚀')).toBe(seite(`${gueltig}\nicon: 🚀`));
    }
    expect(seitenMeta(seite('title: ["a" b]')).titel).toBe('["a" b]');
    // Über mehrere Zeilen gilt das nicht, und gültig bleiben Schlüssel, Kommentar und Komma am Ende
    expect(eigenschaftenLesen(seite('tags: [a,\n  "b" c]')).gueltig).toBe(false);
    expect(seitenMeta(seite('tags: ["a": 1, "b" # k\n  , c,]')).schlagwoerter).toEqual([]);
    expect(seitenMeta(seite('tags: ["b" # k\n  , c,]')).schlagwoerter).toEqual(['b', 'c']);
  });

  it('auch eine Folgezeile, die YAML ablehnt, macht den Vorspann ungültig', () => {
    expect(eigenschaftenLesen(seite('title: "a"\n  b: 1'))).toMatchObject({ gueltig: false, fehler: 'einzug', zeile: 3 });
  });
});

describe('Ein Titel, dessen Wert in einer Zeile ein Objekt oder eine Liste ist, gilt als Text der Zeile', () => {
  it('lesen: nur der Titel, Symbol und Schlagwörter bleiben, wie sie sind', () => {
    expect(seitenMeta(seite('title: {let/const ...}'))).toEqual({ titel: '{let/const ...}', schlagwoerter: [] });
    expect(seitenMeta(seite('title: [a, b]  # Liste\nicon: {x}\ntags: {a}'))).toEqual({ titel: '[a, b]  # Liste', schlagwoerter: [] });
    expect(seitenMeta(seite('title:\n  - a')).titel).toBeUndefined();
    expect(seitenMeta(seite('title: {a: 1,\n  b: 2}')).titel).toBeUndefined();
  });

  it('ändern schreibt den Titel gültig, unverändert bleibt die Zeile; Umbenennen meldet nichts', () => {
    expect(titelImVorspannSetzen(seite('title: {let/const ...}\nx: 1'), '{let/const ...} neu')).toBe(seite('title: "{let/const ...} neu"\nx: 1'));
    expect(titelImVorspannSetzen(seite('title: [a, b]'), 'Neu')).toBe(seite('title: "Neu"'));
    expect(titelImVorspannSetzen(seite('title: {k: v}'), '{k: v}')).toBe(seite('title: {k: v}'));
    expect(titelSperre(seite('title: {let/const ...}'))).toBeNull();
    expect(eigenschaftSetzen(seite('title: {k: v}'), 'title', { art: 'text', text: '{k: v}' })).toBe(seite('title: {k: v}'));
    // Eine andere Änderung schreibt den Titel als Text der Zeile, Symbol und Schlagwörter bleiben, wie sie sind
    expect(eigenschaftSetzen(seite('title: {k: v}\nicon: {x}\nx: 1'), 'x', { art: 'zahl', text: '2' })).toBe(seite('title: "{k: v}"\nicon: {x}\nx: 2'));
  });
});

describe('Flusslisten über mehrere Zeilen (B1)', () => {
  const text = '---\ntitle: T\ntags: [a,\n  b] # Liste\nx: 1\n---\nText';

  it('liest alle Einträge, wie YAML', () => {
    expect(eigenschaftenLesen(text).gueltig).toBe(true);
    expect(seitenMeta(text).schlagwoerter).toEqual(['a', 'b']);
    expect(schlagwoerterLesen(text)).toEqual({ liste: ['a', 'b'], aenderbar: true });
    expect(seitenMeta('---\ntags: [\n  a,\n  "b, c",\n  ]\n---\n').schlagwoerter).toEqual(['a', 'b, c']);
  });

  it('Hinzufügen und Entfernen lassen Zeilen, Einzug und Zeilenenden stehen', () => {
    expect(schlagwoerterSetzen(text, ['a', 'b', 'c'])).toBe('---\ntitle: T\ntags: [a,\n  b, c] # Liste\nx: 1\n---\nText');
    expect(schlagwoerterSetzen(text, ['b'])).toBe('---\ntitle: T\ntags: [b] # Liste\nx: 1\n---\nText');
    expect(schlagwoerterSetzen(text, ['a'])).toBe('---\ntitle: T\ntags: [a] # Liste\nx: 1\n---\nText');
    const crlf = '---\r\ntags: [\r\n  a,\r\n  b,\r\n  c\r\n  ]\r\n---\r\n';
    expect(schlagwoerterSetzen(crlf, ['a', 'c'])).toBe('---\r\ntags: [\r\n  a,\r\n  c\r\n  ]\r\n---\r\n');
    expect(schlagwoerterSetzen(crlf, [])).toBe('');
  });

  it('wird aus der Liste ein einzelner Wert, entfallen ihre Folgezeilen', () => {
    expect(eigenschaftSetzen('---\na: [x,\n  y]\n  # zu a\nb: 1\n---\n', 'a', { art: 'text', text: 'z' })).toBe('---\na: z\n  # zu a\nb: 1\n---\n');
  });

  it('Kommentare in der Liste bleiben an ihrem Ort', () => {
    const text = '---\ntags: [a, # zu a\n  b # zu b\n  ]\n---\n';
    expect(schlagwoerterLesen(text)).toEqual({ liste: ['a', 'b'], aenderbar: true });
    expect(schlagwoerterSetzen(text, ['a', 'b', 'c'])).toBe('---\ntags: [a, # zu a\n  b, c # zu b\n  ]\n---\n');
    expect(schlagwoerterSetzen(text, ['b'])).toBe('---\ntags: [b # zu b\n  ]\n---\n');
  });

  it('ein Eintrag über mehrere Zeilen oder mit Text nach einem Kommentar bleibt Quelltext', () => {
    expect(schlagwoerterLesen('---\ntags: [a\n  b]\n---\n').aenderbar).toBe(false);
    expect(eigenschaftenLesen('---\ntags: [a, b # c\n  d]\n---\n')).toMatchObject({ gueltig: true, liste: [{ wert: { art: 'roh' } }] });
  });
});

describe('Ein Schlagwort in Anführungszeichen ist eines (B2)', () => {
  it('wie YAML: Kommas darin trennen nicht', () => {
    expect(schlagwoerterLesen('---\ntags: "a, b"\n---\n').liste).toEqual(['a, b']);
    expect(seitenMeta("---\ntags: 'a, b'\n---\n").schlagwoerter).toEqual(['a, b']);
    expect(seitenMeta('---\ntags: a, b\n---\n').schlagwoerter).toEqual(['a', 'b']);
  });

  it('dazu ein zweites macht eine Liste daraus', () => {
    expect(schlagwoerterSetzen('---\ntags: "a, b"\n---\n', ['a, b', 'c'])).toBe('---\ntags: ["a, b", c]\n---\n');
  });
});

describe('Unberührtes bleibt unberührt (B3)', () => {
  it('Abstände unveränderter Einträge bleiben, neue kommen mit dem Trenner der Liste', () => {
    expect(schlagwoerterSetzen('---\ntags: [a,\tb]\n---\n', ['a', 'b', 'c'])).toBe('---\ntags: [a,\tb, c]\n---\n');
    expect(schlagwoerterSetzen('---\ntags: [a,  b]\n---\n', ['a', 'b', 'c'])).toBe('---\ntags: [a,  b, c]\n---\n');
    expect(schlagwoerterSetzen('---\ntags: [ a,b ]\n---\n', ['a', 'b', 'c'])).toBe('---\ntags: [ a,b,c ]\n---\n');
    expect(schlagwoerterSetzen('---\ntags: [a, b,]\n---\n', ['a', 'b', 'c'])).toBe('---\ntags: [a, b, c,]\n---\n');
    expect(schlagwoerterSetzen('---\ntags: [a,\tb,  c]\n---\n', ['a', 'c'])).toBe('---\ntags: [a,\tc]\n---\n');
  });

  it('ein einzelner Wert bleibt einer: Hinzufügen und Entfernen führen zurück', () => {
    const text = '---\ntags: x\n---\n';
    const mehr = schlagwoerterSetzen(text, ['x', 'z']);
    expect(mehr).toBe('---\ntags: x, z\n---\n');
    expect(schlagwoerterSetzen(mehr, ['x'])).toBe(text);
  });

  it('kann ein Schlagwort nicht schlicht zwischen Kommas stehen, wird es eine Liste', () => {
    expect(schlagwoerterSetzen('---\ntags: x\n---\n', ['x', 'a, b'])).toBe('---\ntags: [x, "a, b"]\n---\n');
    expect(schlagwoerterSetzen('---\ntags: x\n---\n', ['x', '2024'])).toBe('---\ntags: [x, "2024"]\n---\n');
  });

  it('gleiche Schlagwörter ändern nichts, auch in anderer Schreibweise', () => {
    expect(schlagwoerterSetzen('---\ntags: a,b\n---\n', ['a', 'b'])).toBe('---\ntags: a,b\n---\n');
  });
});

describe('Neue Schlagwörter, die YAML nicht als Text läse, stehen in Anführungszeichen (B5)', () => {
  it('in einer neuen Liste, einer Flussliste und einer Blockliste', () => {
    expect(schlagwoerterSetzen('Text', ['2024', 'null', 'true'])).toBe('---\ntags: ["2024", "null", "true"]\n---\nText');
    expect(schlagwoerterSetzen('---\ntags: [a]\n---\n', ['a', 'yes', '1.5'])).toBe('---\ntags: [a, "yes", "1.5"]\n---\n');
    expect(schlagwoerterSetzen('---\ntags:\n  - a\n---\n', ['a', 'off'])).toBe('---\ntags:\n  - a\n  - "off"\n---\n');
  });

  it('was geschrieben wird, liest sich wieder genauso', () => {
    const werte = ['2024', 'null', 'true', '~', '2026-01-01', 'a'];
    expect(schlagwoerterLesen(schlagwoerterSetzen('Text', werte)).liste).toEqual(werte);
  });
});

describe('Warum ein Feld sich nicht ändern lässt', () => {
  it('Symbol: Vorspann kein gültiges YAML, Form nur für den Quelltext, Datei ohne erwartete Form', () => {
    const kaputt = '---\nicon: 📘\nicon: 📙\n---\n';
    expect(symbolImVorspannSetzen(kaputt, '🚀')).toBeNull();
    expect(symbolSperre('A.md', kaputt)).toEqual({ grund: 'yaml', lesung: { gueltig: false, fehler: 'doppelt', zeile: 3, schluessel: 'icon' } });
    expect(symbolSperreText(symbolSperre('A.md', kaputt))).toBe(
      'Das Symbol lässt sich nicht ändern, weil der Vorspann kein gültiges YAML ist. Den Schlüssel "icon" gibt es zweimal, das zweite Mal in Zeile 3. Ändern kannst du ihn im Quelltext.',
    );
    const mehrzeilig = '---\nicon: |\n  📘\n---\n';
    expect(symbolSperreText(symbolSperre('A.md', mehrzeilig))).toBe('Das Symbol steht im Vorspann als Text über mehrere Zeilen, das ändert nur der Quelltext.');
    expect(symbolSperreText(symbolSperre('Heft/heft.json', '{kaputt'))).toBe('Das Symbol lässt sich nicht ändern, weil die Datei nicht die erwartete Form hat.');
    expect(symbolSperreText(symbolSperre('A.md', mehrzeilig))).not.toContain('noch einmal');
  });

  it('Titel: nur, wenn im Vorspann eine Zeile title oder titel steht, die MarkdownCraft nicht ändern kann', () => {
    const kaputt = '---\ntitle: Alt\n\tx: 1\n---\n';
    expect(titelSperre(kaputt)).toEqual({ grund: 'yaml', lesung: { gueltig: false, fehler: 'tabulator', zeile: 3 } });
    expect(titelSperreText(titelSperre(kaputt)!, 'Neu')).toBe(
      'Die Seite heißt jetzt "Neu". Im Vorspann steht noch der alte Titel, weil der Vorspann kein gültiges YAML ist. Zeile 3 ist mit einem Tabulator eingerückt, YAML erlaubt dort nur Leerzeichen. Ändern kannst du ihn im Quelltext.',
    );
    expect(titelSperre('---\ntitel: >\n  Alt\n---\n')).toEqual({ grund: 'quelltext', roh: 'mehrzeilig' });
    expect(titelSperre('---\nicon: x\n\tx: 1\n---\n')).toBeNull();
    expect(titelSperre('---\ntitle: Alt: Neu\n---\n')).toBeNull();
    expect(titelSperre('Text')).toBeNull();
  });

  it('eine tolerant gelesene Zeile ist änderbar', () => {
    expect(eigenschaftAenderbar(seite('icon: "📘" x'), 'icon')).toBe(true);
    expect(feldSperre(seite('icon: "📘" x'), ['icon'])).toBeNull();
  });
});
