/**
 * Eigenschaften im Vorspann: Lesen jeder Werteart, Ändern, Hinzufügen und Entfernen mit wörtlichem Erhalt
 * des übrigen Vorspanns (Kommentare, Anführungszeichen, Reihenfolge, Einzug, Leerzeilen, CRLF, BOM). Kein gültiges YAML:
 * Meldung mit Zeile, die Datei bleibt unverändert.
 */
import { describe, expect, it } from 'vitest';
import {
  eigenschaftEntfernen, eigenschaftenLesen, eigenschaftSetzen, schluesselPruefen, zahlAusEingabe, type Eigenschaften, type Wert,
} from '../src/markdown/eigenschaften';

const RUMPF = '# Rezept\n\nText mit **Fett**.\n';
const PROBE = [
  '---',
  'title: Rezeptsammlung   # Titel im Baum',
  'status: Entwurf',
  'seiten: 12',
  'fertig: false',
  'termin: 2026-12-04',
  'quelle: "https://beispiel.de/rezept"',
  "zutaten: [Mehl, 'Zucker', \"Salz, fein\"]",
  'werkzeuge:',
  '  - Schüssel   # groß',
  '  - Löffel',
  '',
  '# Rohwerte',
  'adresse:',
  '  ort: Musterstadt',
  '  plz: "12345"',
  'notiz: |',
  '  Erste Zeile',
  '',
  '  Zweite Zeile',
  'vorlage: &grund',
  '  a: 1',
  'icon: 🍰',
  'tags: [backen]',
  '---',
  '',
].join('\n') + RUMPF;

function liste(text: string) {
  const e = eigenschaftenLesen(text);
  if (!e.gueltig) throw new Error(`kein gültiges YAML: ${e.fehler} in Zeile ${e.zeile}`);
  return Object.fromEntries(e.liste.map((p) => [p.schluessel, p.wert]));
}

/** Ersetzt genau eine Stelle; so steht im Test, was sich ändern darf. */
function ersetzt(text: string, alt: string, neu: string): string {
  expect(text.split(alt).length).toBe(2);
  return text.replace(alt, neu);
}

describe('Eigenschaften lesen', () => {
  it('erkennt jede Werteart', () => {
    expect(liste(PROBE)).toEqual({
      title: { art: 'text', text: 'Rezeptsammlung' },
      status: { art: 'text', text: 'Entwurf' },
      seiten: { art: 'zahl', text: '12' },
      fertig: { art: 'janein', an: false },
      termin: { art: 'datum', text: '2026-12-04' },
      quelle: { art: 'link', text: 'https://beispiel.de/rezept' },
      zutaten: { art: 'liste', eintraege: ['Mehl', 'Zucker', 'Salz, fein'] },
      werkzeuge: { art: 'liste', eintraege: ['Schüssel', 'Löffel'] },
      adresse: { art: 'roh', grund: 'objekt', text: 'ort: Musterstadt\nplz: "12345"' },
      notiz: { art: 'roh', grund: 'mehrzeilig', text: 'Erste Zeile\n\nZweite Zeile' },
      vorlage: { art: 'roh', grund: 'anker', text: '&grund\na: 1' },
      icon: { art: 'text', text: '🍰' },
      tags: { art: 'liste', eintraege: ['backen'] },
    });
  });

  it('Anführungszeichen machen Text, auch wenn er wie eine Zahl, ein Datum oder Ja/Nein aussieht', () => {
    expect(liste('---\na: "42"\nb: \'2026-01-01\'\nc: "true"\nd: 4.5\ne: TRUE\nf: 2026-02-30\n---\n')).toEqual({
      a: { art: 'text', text: '42' },
      b: { art: 'text', text: '2026-01-01' },
      c: { art: 'text', text: 'true' },
      d: { art: 'zahl', text: '4.5' },
      e: { art: 'janein', an: true },
      f: { art: 'text', text: '2026-02-30' },
    });
  });

  it('leere Werte, Null und leere Listen', () => {
    expect(liste('---\na:\nb: ~\nc: null # nichts\nd: ""\ne: []\n---\n')).toEqual({
      a: { art: 'text', text: '' },
      b: { art: 'text', text: '' },
      c: { art: 'text', text: '' },
      d: { art: 'text', text: '' },
      e: { art: 'liste', eintraege: [] },
    });
  });

  it('verschachtelte Listen, Objekte im Fluss, Typangaben und Listen über mehrere Zeilen bleiben roh', () => {
    const w = liste('---\na:\n  - x: 1\nb: {x: 1}\nc: !!str 5\nd: [a,\n  b]\ne: [[1, 2]]\nf: *grund\n---\n');
    expect(Object.fromEntries(Object.entries(w).map(([k, v]) => [k, v.art === 'roh' ? v.grund : v.art]))).toEqual({
      a: 'liste', b: 'objekt', c: 'typ', d: 'liste', e: 'liste', f: 'anker',
    });
  });

  it('Anführungszeichen mitten in einem Eintrag einer Flussliste sind Text', () => {
    expect(liste("---\na: [it's, 5\" Rohr, 'x', \"y]\"]\nb: {k: it's}\n---\n")).toEqual({
      a: { art: 'liste', eintraege: ["it's", '5" Rohr', 'x', 'y]'] },
      b: { art: 'roh', grund: 'objekt', text: "{k: it's}" },
    });
    expect(liste("---\na: [x, # it's\n  y]\n---\n").a).toEqual({ art: 'liste', eintraege: ['x', 'y'] });
    const neu = eigenschaftSetzen('---\na: [x]\n---\n', 'a', { art: 'liste', eintraege: ['x', "geht's", '5"'] });
    expect(neu).toBe('---\na: [x, geht\'s, 5"]\n---\n');
    expect(liste(neu).a).toEqual({ art: 'liste', eintraege: ['x', "geht's", '5"'] });
  });

  it('in einer Flussliste trennen nur Leerzeichen und Tabulator einen Kommentar ab und fallen am Rand weg', () => {
    // Für YAML gehören U+00A0 und U+3000 zum Wert: "x\u3000#y" ist ein Eintrag, kein Kommentar.
    const text = '---\na: [x\u3000#y, \u00a0z\u00a0]\n---\n';
    expect(liste(text).a).toEqual({ art: 'liste', eintraege: ['x\u3000#y', '\u00a0z\u00a0'] });
    const neu = eigenschaftSetzen('---\na: [x]\n---\n', 'a', { art: 'liste', eintraege: ['x', 'p\u3000#q'] });
    expect(liste(neu).a).toEqual({ art: 'liste', eintraege: ['x', 'p\u3000#q'] });
  });

  it('Listen direkt unter dem Schlüssel und Kommentare zwischen den Einträgen', () => {
    expect(liste('---\na:\n- eins\n# zwischen\n- "zwei # drei"\n---\n')).toEqual({ a: { art: 'liste', eintraege: ['eins', 'zwei # drei'] } });
  });

  it('Escapes in doppelten Anführungszeichen wie YAML', () => {
    // JSON kennt nur einen Teil davon; YAML-Leser lesen "\x41" als "A" und "\U0001F600" als Emoji.
    const text = '---\na: "\\x41\\u00e9\\U0001F600\\N\\_\\e\\L\\P\\0\\a\\v\\ \\/\\"\\\\\\t"\nb: [x, "\\x42"]\nc: "x\ty"\n---\n';
    expect(liste(text)).toEqual({
      a: { art: 'text', text: 'Aé\u{1F600}\u0085\u00a0\u001b\u2028\u2029\u0000\u0007\u000b /"\\\t' },
      b: { art: 'liste', eintraege: ['x', 'B'] },
      c: { art: 'text', text: 'x\ty' },
    });
    const neu = eigenschaftSetzen(text, 'a', { art: 'text', text: 'Zoë' });
    expect(neu).toBe('---\na: "Zoë"\nb: [x, "\\x42"]\nc: "x\ty"\n---\n');
  });

  it('ohne Vorspann und mit leerem Vorspann gibt es keine Eigenschaften', () => {
    expect(eigenschaftenLesen('# Text\n')).toEqual({ gueltig: true, liste: [] });
    expect(eigenschaftenLesen('---\n---\nText\n')).toEqual({ gueltig: true, liste: [] });
    expect(eigenschaftenLesen('---\n# nur ein Kommentar\nx: 1\n---\n')).toEqual({ gueltig: true, liste: [{ schluessel: 'x', wert: { art: 'zahl', text: '1' } }] });
  });

  it('CRLF und BOM', () => {
    expect(liste('\uFEFF---\r\nstatus: offen\r\nliste:\r\n  - a\r\n---\r\nText\r\n')).toEqual({
      status: { art: 'text', text: 'offen' },
      liste: { art: 'liste', eintraege: ['a'] },
    });
  });
});

describe('Kaputtes YAML', () => {
  const FAELLE: [string, string, Eigenschaften][] = [
    ['offenes Anführungszeichen über zwei Zeilen', '---\na: 1\nb: "offen\n  weiter\n---\n', { gueltig: false, fehler: 'anfuehrung', zeile: 3 }],
    ['offene Klammer über zwei Zeilen', '---\nb: [a,\n  b\n---\n', { gueltig: false, fehler: 'klammer', zeile: 2 }],
    ['Text nach dem Wert in der nächsten Zeile', '---\nb: [a,\n  b] c\n---\n', { gueltig: false, fehler: 'nachWert', zeile: 3 }],
    ['Tabulator im Einzug', '---\nb:\n\t- a\n---\n', { gueltig: false, fehler: 'tabulator', zeile: 3 }],
    ['eingerückt ohne Schlüssel', '---\n  a: 1\nb: 2\n---\n', { gueltig: false, fehler: 'einzug', zeile: 2 }],
    ['Schlüssel unter einem Wert', '---\na: 1\n  b: 2\n---\n', { gueltig: false, fehler: 'einzug', zeile: 3 }],
    ['Doppelpunkt im Wert, der weitergeht', '---\na: b: c\n  d\n---\n', { gueltig: false, fehler: 'doppelpunkt', zeile: 2 }],
    ['verbotenes Zeichen am Anfang, der Wert geht weiter', '---\na: @wert\n  mehr\n---\n', { gueltig: false, fehler: 'zeichen', zeile: 2 }],
    ['doppelter Schlüssel', '---\na: 1\nb: 2\na: 3\n---\n', { gueltig: false, fehler: 'doppelt', zeile: 4, schluessel: 'a' }],
    ['Liste ohne Schlüssel', '---\na: 1\n- b\n---\n', { gueltig: false, fehler: 'ohneSchluessel', zeile: 3 }],
  ];

  for (const [name, text, erwartet] of FAELLE) {
    it(`${name}: Meldung mit Zeile, Setzen und Entfernen ändern nichts`, () => {
      expect(eigenschaftenLesen(text)).toEqual(erwartet);
      expect(eigenschaftSetzen(text, 'neu', { art: 'text', text: 'x' })).toBe(text);
      expect(eigenschaftSetzen(text, 'a', { art: 'text', text: 'x' })).toBe(text);
      expect(eigenschaftEntfernen(text, 'a')).toBe(text);
    });
  }

  it('gültig bleiben Kommentare überall, Werte über mehrere Zeilen und Blocktext mit Tabulator im Inhalt', () => {
    for (const text of ['---\n  # eingerückter Kommentar\na: 1\n---\n', '---\na: erste\n  zweite\n---\n', '---\na: |\n  x\tTab\n---\n', '---\na: "über\n  zwei"\n---\n']) {
      expect(eigenschaftenLesen(text).gueltig).toBe(true);
    }
  });
});

describe('Eigenschaften ändern', () => {
  it('ohne Änderung bleibt die Datei Byte für Byte, auch beim Setzen des gleichen Werts', () => {
    const e = eigenschaftenLesen(PROBE);
    if (!e.gueltig) throw new Error('ungültig');
    for (const { schluessel, wert } of e.liste) {
      if (wert.art !== 'roh') expect(eigenschaftSetzen(PROBE, schluessel, wert)).toBe(PROBE);
    }
  });

  const AENDERUNGEN: [string, Wert, string, string][] = [
    ['status', { art: 'text', text: 'Fertig' }, 'status: Entwurf', 'status: Fertig'],
    ['seiten', { art: 'zahl', text: '14.5' }, 'seiten: 12', 'seiten: 14.5'],
    ['fertig', { art: 'janein', an: true }, 'fertig: false', 'fertig: true'],
    ['termin', { art: 'datum', text: '2027-01-31' }, 'termin: 2026-12-04', 'termin: 2027-01-31'],
    ['quelle', { art: 'link', text: 'https://beispiel.org/neu' }, 'quelle: "https://beispiel.de/rezept"', 'quelle: "https://beispiel.org/neu"'],
    ['zutaten', { art: 'liste', eintraege: ['Mehl', 'Salz, fein', 'Eier'] }, "zutaten: [Mehl, 'Zucker', \"Salz, fein\"]", 'zutaten: [Mehl, "Salz, fein", Eier]'],
    ['werkzeuge', { art: 'liste', eintraege: ['Schüssel', 'Löffel', 'Waage'] }, '  - Löffel\n', '  - Löffel\n  - Waage\n'],
    ['werkzeuge', { art: 'liste', eintraege: ['Löffel'] }, '  - Schüssel   # groß\n', ''],
    ['werkzeuge', { art: 'liste', eintraege: [] }, 'werkzeuge:\n  - Schüssel   # groß\n  - Löffel\n', 'werkzeuge: []\n'],
    ['title', { art: 'text', text: 'Neuer Titel' }, 'title: Rezeptsammlung   # Titel', 'title: Neuer Titel   # Titel'],
  ];

  for (const [schluessel, wert, alt, neu] of AENDERUNGEN) {
    it(`${schluessel} ${wert.art}: nur diese Stelle ändert sich`, () => {
      const geaendert = eigenschaftSetzen(PROBE, schluessel, wert);
      expect(geaendert).toBe(ersetzt(PROBE, alt, neu));
      expect(liste(geaendert)[schluessel]).toEqual(wert);
    });
  }

  it('Werte, die YAML anders läse, bekommen Anführungszeichen; vorgefundene bleiben', () => {
    const text = "---\na: frei\nb: 'einfach'\n---\n";
    const fall = (schluessel: string, wert: string) => eigenschaftSetzen(text, schluessel, { art: 'text', text: wert });
    expect(fall('a', '42')).toBe("---\na: \"42\"\nb: 'einfach'\n---\n");
    expect(fall('a', 'ja: nein')).toBe("---\na: \"ja: nein\"\nb: 'einfach'\n---\n");
    expect(fall('a', '#hash')).toBe("---\na: \"#hash\"\nb: 'einfach'\n---\n");
    expect(fall('a', 'true')).toBe("---\na: \"true\"\nb: 'einfach'\n---\n");
    expect(fall('a', 'mit "Zitat"')).toBe("---\na: mit \"Zitat\"\nb: 'einfach'\n---\n");
    expect(fall('b', "it's")).toBe("---\na: frei\nb: 'it''s'\n---\n");
    for (const wert of ['42', 'ja: nein', '#hash', 'true', 'mit "Zitat"', '', ' Rand ']) {
      expect(liste(fall('a', wert)).a).toEqual({ art: 'text', text: wert });
      expect(liste(fall('b', wert)).b).toEqual({ art: 'text', text: wert });
    }
  });

  it('Zeilentrenner und nicht druckbare Zeichen stehen nie wörtlich im Vorspann', () => {
    // YAML 1.1 bricht an U+0085, U+2028 und U+2029 die Zeile um, YAML-Leser lehnen Steuerzeichen ohne Anführung ab.
    for (const zeichen of ['\u2028', '\u2029', '\u0085', '\u0080', '\u009f', '\u0001', '\ufffe', '\ud800']) {
      for (const ausgang of ['---\na: frei\n---\n', "---\na: 'frei'\n---\n", '---\na: "frei"\n---\n', '---\nb: 1\n---\n']) {
        const text = `x${zeichen}y`;
        const neu = eigenschaftSetzen(ausgang, 'a', { art: 'text', text });
        expect(neu, JSON.stringify([zeichen, ausgang])).not.toMatch(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029\ufffe\ud800]/);
        expect(liste(neu).a, JSON.stringify([zeichen, ausgang])).toEqual({ art: 'text', text });
      }
      const liste2 = eigenschaftSetzen('---\na: [x]\n---\n', 'a', { art: 'liste', eintraege: ['x', `y${zeichen}`] });
      expect(liste2).not.toMatch(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029\ufffe\ud800]/);
      expect(liste(liste2).a).toEqual({ art: 'liste', eintraege: ['x', `y${zeichen}`] });
    }
  });

  it('ein Wert mit U+2028 aus einer anderen Quelle ist lesbar und änderbar', () => {
    const text = '---\na: x\u2028y\nb:\n  - p\u2029q\n---\n';
    expect(liste(text)).toEqual({ a: { art: 'text', text: 'x\u2028y' }, b: { art: 'liste', eintraege: ['p\u2029q'] } });
    expect(eigenschaftSetzen(text, 'a', { art: 'text', text: 'z' })).toBe('---\na: z\nb:\n  - p\u2029q\n---\n');
  });

  it('Uhrzeiten und andere Werte, die YAML 1.1 als Zahl oder eigenen Typ liest, bekommen Anführungszeichen', () => {
    for (const wert of ['12:30', '1:20', '190:20:30', '1:20.5', '-1:30', '=', '<<']) {
      const neu = eigenschaftSetzen('---\na: frei\n---\n', 'a', { art: 'text', text: wert });
      expect(neu).toBe(`---\na: ${JSON.stringify(wert)}\n---\n`);
      expect(liste(neu).a).toEqual({ art: 'text', text: wert });
    }
    expect(eigenschaftSetzen('---\na: frei\n---\n', 'a', { art: 'text', text: '12:75 Uhr' })).toBe('---\na: 12:75 Uhr\n---\n');
  });

  it('Ja/Nein behält die Schreibweise, Kommentar und Abstand bleiben', () => {
    expect(eigenschaftSetzen('---\na:   True  # ok\n---\n', 'a', { art: 'janein', an: false })).toBe('---\na:   False  # ok\n---\n');
    expect(eigenschaftSetzen('---\na: FALSE\n---\n', 'a', { art: 'janein', an: true })).toBe('---\na: TRUE\n---\n');
  });

  it('ein leerer Wert bekommt Abstand nach dem Doppelpunkt und vor dem Kommentar', () => {
    expect(eigenschaftSetzen('---\na:\nb: 1\n---\n', 'a', { art: 'text', text: 'x' })).toBe('---\na: x\nb: 1\n---\n');
    expect(eigenschaftSetzen('---\na: # leer\n---\n', 'a', { art: 'text', text: 'x' })).toBe('---\na: x # leer\n---\n');
  });

  it('Flussliste behält Abstand innen und Trenner', () => {
    expect(eigenschaftSetzen('---\na: [ x,y ]\n---\n', 'a', { art: 'liste', eintraege: ['x', 'y', 'z'] })).toBe('---\na: [ x,y,z ]\n---\n');
    expect(eigenschaftSetzen('---\na: []\n---\n', 'a', { art: 'liste', eintraege: ['eins'] })).toBe('---\na: [eins]\n---\n');
  });

  it('eingerückte Kommentare und Leerzeilen unter dem Feld bleiben', () => {
    const fall = (vorspann: string, schluessel: string, wert: Wert) => eigenschaftSetzen(`---\n${vorspann}b: 1\n---\n`, schluessel, wert);
    expect(fall('a: x\n  # zu a\n', 'a', { art: 'text', text: 'z' })).toBe('---\na: z\n  # zu a\nb: 1\n---\n');
    expect(fall('a:\n  # noch leer\n', 'a', { art: 'text', text: 'z' })).toBe('---\na: z\n  # noch leer\nb: 1\n---\n');
    expect(fall('a: "x"\n\n  # zu a\n', 'a', { art: 'text', text: 'z' })).toBe('---\na: "z"\n\n  # zu a\nb: 1\n---\n');
    expect(fall('a: [x]\n  # zu a\n', 'a', { art: 'liste', eintraege: ['x', 'z'] })).toBe('---\na: [x, z]\n  # zu a\nb: 1\n---\n');
    expect(fall('a:\n  - x\n  # zwischen\n  - y\n', 'a', { art: 'liste', eintraege: [] })).toBe('---\na: []\n  # zwischen\nb: 1\n---\n');
  });

  it('Rohwerte ändert nur der Quelltext', () => {
    expect(eigenschaftSetzen(PROBE, 'adresse', { art: 'text', text: 'x' })).toBe(PROBE);
    expect(eigenschaftEntfernen(PROBE, 'notiz')).toBe(PROBE);
  });
});

describe('Eigenschaften hinzufügen', () => {
  const NEU: [Wert, string][] = [
    [{ art: 'text', text: 'Hallo Welt' }, 'neu: Hallo Welt'],
    [{ art: 'zahl', text: '3' }, 'neu: 3'],
    [{ art: 'janein', an: true }, 'neu: true'],
    [{ art: 'datum', text: '2026-12-24' }, 'neu: 2026-12-24'],
    [{ art: 'link', text: 'https://beispiel.de/a#b' }, 'neu: https://beispiel.de/a#b'],
    [{ art: 'liste', eintraege: ['a', 'b, c'] }, 'neu: [a, "b, c"]'],
    [{ art: 'text', text: '12' }, 'neu: "12"'],
  ];

  for (const [wert, zeile] of NEU) {
    it(`${wert.art} kommt als letzte Zeile in den Vorspann`, () => {
      const neu = eigenschaftSetzen(PROBE, 'neu', wert);
      expect(neu).toBe(ersetzt(PROBE, 'tags: [backen]\n---\n', `tags: [backen]\n${zeile}\n---\n`));
      expect(liste(neu).neu).toEqual(wert);
    });
  }

  it('ohne Vorspann entsteht einer, mit BOM und CRLF der Datei', () => {
    expect(eigenschaftSetzen(RUMPF, 'a', { art: 'zahl', text: '1' })).toBe(`---\na: 1\n---\n${RUMPF}`);
    expect(eigenschaftSetzen('\uFEFFText\r\n', 'a', { art: 'zahl', text: '1' })).toBe('\uFEFF---\r\na: 1\r\n---\r\nText\r\n');
    expect(eigenschaftSetzen('', 'a', { art: 'text', text: 'x' })).toBe('---\na: x\n---\n');
  });

  it('in einen leeren Vorspann und hinter Leerzeilen am Ende', () => {
    expect(eigenschaftSetzen('---\n---\nText\n', 'a', { art: 'text', text: 'x' })).toBe('---\na: x\n---\nText\n');
    expect(eigenschaftSetzen('---\nb: 1\n\n...\n', 'a', { art: 'text', text: 'x' })).toBe('---\nb: 1\n\na: x\n...\n');
  });

  it('CRLF im Vorspann bleibt bei Ändern, Hinzufügen und Entfernen', () => {
    const text = '\uFEFF---\r\na: 1\r\nl:\r\n  - x\r\n---\r\nText\r\n';
    expect(eigenschaftSetzen(text, 'a', { art: 'zahl', text: '2' })).toBe('\uFEFF---\r\na: 2\r\nl:\r\n  - x\r\n---\r\nText\r\n');
    expect(eigenschaftSetzen(text, 'l', { art: 'liste', eintraege: ['x', 'z'] })).toBe('\uFEFF---\r\na: 1\r\nl:\r\n  - x\r\n  - z\r\n---\r\nText\r\n');
    expect(eigenschaftSetzen(text, 'b', { art: 'text', text: 'neu' })).toBe('\uFEFF---\r\na: 1\r\nl:\r\n  - x\r\nb: neu\r\n---\r\nText\r\n');
    expect(eigenschaftEntfernen(text, 'l')).toBe('\uFEFF---\r\na: 1\r\n---\r\nText\r\n');
  });

  it('gemischte Zeilenenden: die geänderte Zeile behält ihr eigenes', () => {
    const text = '---\na: 1\r\nb: 2\n---\nText\n';
    expect(eigenschaftSetzen(text, 'a', { art: 'zahl', text: '3' })).toBe('---\na: 3\r\nb: 2\n---\nText\n');
    expect(eigenschaftSetzen(text, 'b', { art: 'zahl', text: '4' })).toBe('---\na: 1\r\nb: 4\n---\nText\n');
  });

  it('ein Name, den YAML nicht als Text liest, steht in Anführungszeichen und bleibt derselbe Schlüssel', () => {
    for (const name of ['null', 'true', 'on', 'y', '08', '1e3', '2026', '2026-01-01', '1_000']) {
      const neu = eigenschaftSetzen('---\na: 1\n---\n', name, { art: 'text', text: 'x' });
      expect(neu).toBe(`---\na: 1\n${JSON.stringify(name)}: x\n---\n`);
      expect(liste(neu)[name]).toEqual({ art: 'text', text: 'x' });
      expect(eigenschaftSetzen(neu, name, { art: 'text', text: 'z' })).toBe(`---\na: 1\n${JSON.stringify(name)}: z\n---\n`);
    }
    expect(eigenschaftSetzen('Text\n', 'Fällig am', { art: 'datum', text: '2026-12-24' })).toBe('---\nFällig am: 2026-12-24\n---\nText\n');
  });

  it('ein Schlüssel, den YAML nicht schlicht liest, wird nicht geschrieben', () => {
    expect(eigenschaftSetzen(PROBE, 'a: b', { art: 'text', text: 'x' })).toBe(PROBE);
    expect(eigenschaftSetzen(RUMPF, '#x', { art: 'text', text: 'x' })).toBe(RUMPF);
  });
});

describe('Eigenschaften entfernen', () => {
  it('nimmt nur die Zeilen des Felds heraus', () => {
    expect(eigenschaftEntfernen(PROBE, 'status')).toBe(ersetzt(PROBE, 'status: Entwurf\n', ''));
    expect(eigenschaftEntfernen(PROBE, 'werkzeuge')).toBe(ersetzt(PROBE, 'werkzeuge:\n  - Schüssel   # groß\n  - Löffel\n', ''));
    expect(eigenschaftEntfernen(PROBE, 'tags')).toBe(ersetzt(PROBE, 'tags: [backen]\n', ''));
  });

  it('ein dann leerer Vorspann entfällt, Kommentare halten ihn', () => {
    expect(eigenschaftEntfernen(`---\na: 1\n---\n${RUMPF}`, 'a')).toBe(RUMPF);
    expect(eigenschaftEntfernen('\uFEFF---\r\na: 1\r\n\r\n---\r\nText', 'a')).toBe('\uFEFFText');
    expect(eigenschaftEntfernen('---\n# bleibt\na: 1\n---\n', 'a')).toBe('---\n# bleibt\n---\n');
  });

  it('ein Vorspann nur aus Kommentaren ist ein Vorspann ohne Eigenschaften, Hinzufügen schreibt hinein', () => {
    const nurKommentare = '\uFEFF---\r\n# bleibt\r\n\r\n  # auch\r\n---\r\n# Kopf\r\n';
    expect(eigenschaftenLesen(nurKommentare)).toEqual({ gueltig: true, liste: [] });
    const mitA = eigenschaftSetzen(nurKommentare, 'a', { art: 'zahl', text: '1' });
    expect(mitA).toBe('\uFEFF---\r\n# bleibt\r\n\r\n  # auch\r\na: 1\r\n---\r\n# Kopf\r\n');
    expect(eigenschaftEntfernen(mitA, 'a')).toBe(nurKommentare);
    expect(eigenschaftSetzen('---\n# bleibt\n---\n', 'b', { art: 'text', text: 'x' })).toBe('---\n# bleibt\nb: x\n---\n');
  });

  it('Setzen und Entfernen ergeben wieder den Ausgangstext', () => {
    for (const ausgang of [PROBE, RUMPF, '\uFEFFText\r\n']) {
      expect(eigenschaftEntfernen(eigenschaftSetzen(ausgang, 'neu', { art: 'liste', eintraege: ['a'] }), 'neu')).toBe(ausgang);
    }
  });

  it('ein unbekannter Schlüssel ändert nichts', () => {
    expect(eigenschaftEntfernen(PROBE, 'gibtsnicht')).toBe(PROBE);
    expect(eigenschaftEntfernen(RUMPF, 'a')).toBe(RUMPF);
  });
});

describe('Eingaben', () => {
  it('Schlüssel prüfen', () => {
    expect(schluesselPruefen('', [])).toBe('leer');
    expect(schluesselPruefen('  ', [])).toBe('leer');
    expect(schluesselPruefen('a:b', [])).toBe('zeichen');
    expect(schluesselPruefen('-x', [])).toBe('zeichen');
    expect(schluesselPruefen(' x', [])).toBe('zeichen');
    expect(schluesselPruefen('status', ['status'])).toBe('doppelt');
    expect(schluesselPruefen('Erscheint am', [])).toBeNull();
  });

  it('Zahlen mit Komma oder Punkt', () => {
    expect(zahlAusEingabe('1,5')).toBe('1.5');
    expect(zahlAusEingabe(' -3 ')).toBe('-3');
    expect(zahlAusEingabe('2.25')).toBe('2.25');
    expect(zahlAusEingabe('zwölf')).toBeNull();
    expect(zahlAusEingabe('')).toBeNull();
  });

  it('Zahlen in einer Schreibweise, die YAML 1.1 und 1.2 gleich lesen', () => {
    // Führende Nullen: `010` ist in YAML 1.1 oktal 8, `08` dort Text. Exponent: YAML 1.1 verlangt Punkt und Vorzeichen.
    const faelle: [string, string][] = [
      ['08', '8'], ['010', '10'], ['-007', '-7'], ['00', '0'], ['00,5', '0.5'], ['0.5', '0.5'], ['-0', '-0'], ['+5', '+5'],
      ['.5', '.5'], ['1.', '1.'], ['1e3', '1.0e+3'], ['1E3', '1.0E+3'], ['1.5e3', '1.5e+3'], ['.5e-3', '.5e-3'], ['1.e3', '1.0e+3'],
      ['2.5e+10', '2.5e+10'],
    ];
    for (const [eingabe, zahl] of faelle) expect(zahlAusEingabe(eingabe), eingabe).toBe(zahl);
  });
});
