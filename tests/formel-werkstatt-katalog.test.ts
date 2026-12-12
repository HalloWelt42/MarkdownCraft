/**
 * Katalog, Suche, Kürzel und Platzhalter der Formel-Werkstatt.
 */
import katex from 'katex';
import { describe, expect, test, vi } from 'vitest';
import { ALLE_BAUSTEINE, THEMEN, bausteinNachId, lesbar } from '../src/integration/formel/werkstatt/katalog';
import { KUERZEL, kuerzelFuerBaustein, kuerzelTabelle, kuerzelVor } from '../src/integration/formel/werkstatt/kuerzel';
import { kuerzelZusammenfuehren, tastenAnpassen, alsLayout } from '../src/integration/formel/werkstatt/mathlive';
import { alsMuster, bausteinAlsText, naechsterPlatzhalter } from '../src/integration/formel/werkstatt/platzhalter';
import { fehlerBeschreiben } from '../src/integration/formel/pruefen';
import { bausteineSuchen, normalisieren } from '../src/integration/formel/werkstatt/suche';
import { tastaturEbenen } from '../src/integration/formel/werkstatt/tastatur';
import { BROWSER_SPEICHER, WerkstattVerlauf, ZULETZT_ANZAHL, type WerkstattSpeicher } from '../src/integration/formel/werkstatt/verlauf';
import { BAUSTEIN_TEXTE } from '../src/texte/formel-werkstatt';

function setztMitKatex(latex: string): void {
  katex.renderToString(alsMuster(latex), { throwOnError: true, strict: false, displayMode: true });
}

describe('Katalog', () => {
  test('Themen in der geplanten Folge', () => {
    expect(THEMEN.map((t) => t.name)).toEqual([
      'Grundrechnung', 'Brüche und Wurzeln', 'Hoch und Tief', 'Griechisch', 'Relationen', 'Mengen und Logik',
      'Analysis', 'Matrizen', 'Pfeile', 'Vorlagen',
    ]);
    for (const t of THEMEN) expect(t.bausteine.length).toBeGreaterThan(0);
  });

  test('Kennungen eindeutig, jeder Baustein hat Name und Suchwörter', () => {
    const ids = ALLE_BAUSTEINE.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const b of ALLE_BAUSTEINE) {
      expect(BAUSTEIN_TEXTE[b.id], b.id).toBeDefined();
      expect(b.name.length, b.id).toBeGreaterThan(0);
      expect(b.suchwoerter.length, b.id).toBeGreaterThan(0);
    }
    expect(Object.keys(BAUSTEIN_TEXTE).filter((id) => !bausteinNachId(id))).toEqual([]);
  });

  test('jeder Baustein und jedes Themenmuster setzt sich mit KaTeX wie im Dokument', () => {
    for (const b of ALLE_BAUSTEINE) {
      expect(() => setztMitKatex(b.latex), b.id).not.toThrow();
      expect(() => setztMitKatex(b.muster), b.id).not.toThrow();
    }
    for (const t of THEMEN) expect(() => setztMitKatex(t.muster), t.id).not.toThrow();
  });

  test('Vorlagen aus dem Auftrag sind da', () => {
    const vorlagen = THEMEN.find((t) => t.id === 'vorlagen')!.bausteine.map((b) => b.id);
    for (const id of ['pqFormel', 'mitternacht', 'binom1', 'binom2', 'binom3', 'matrix2x2', 'matrix3x3', 'fallunterscheidung',
      'summeVorlage', 'integralVorlage', 'grenzwertVorlage', 'bruchVorlage']) {
      expect(vorlagen).toContain(id);
    }
  });

  test('Kacheln nennen ihr Kürzel', () => {
    expect(bausteinNachId('reell')?.kuerzel).toBe('RR');
    expect(bausteinNachId('summe')?.kuerzel).toBe('sum');
    expect(bausteinNachId('alpha')?.kuerzel).toBeUndefined();
  });
});

/**
 * Befehle im Zeichenvorrat "formelzeichen" der Handschrift-Erkennung (Repo Handschrift, handschrift/zeichenvorrat.toml),
 * Stand. Jede Lesart des Stifts besteht aus ihnen und aus einzelnen Zeichen.
 */
const BEFEHLE_DER_ERKENNUNG = [
  '\\times', '\\cdot', '\\div', '\\pm', '\\le', '\\ge', '\\neq', '\\approx', '\\infty', '\\partial',
  '\\alpha', '\\beta', '\\gamma', '\\delta', '\\epsilon', '\\varepsilon', '\\zeta', '\\eta', '\\theta', '\\vartheta',
  '\\iota', '\\kappa', '\\lambda', '\\mu', '\\nu', '\\xi', '\\pi', '\\rho', '\\sigma', '\\tau', '\\upsilon', '\\phi',
  '\\varphi', '\\chi', '\\psi', '\\omega',
  '\\Gamma', '\\Delta', '\\Theta', '\\Lambda', '\\Xi', '\\Pi', '\\Sigma', '\\Phi', '\\Psi', '\\Omega',
];

describe('Lesbare Namen', () => {
  test.each([
    ['\\alpha', 'Alpha'],
    ['\\Omega', 'Omega groß'],
    ['\\leq', 'Kleiner gleich'],
    ['\\le', 'Kleiner gleich'],
    ['\\ge', 'Größer gleich'],
    ['\\ne', 'Ungleich'],
    ['+', 'Plus'],
    ['-', 'Minus'],
    ['\\%', 'Prozent'],
    ['\\mathbb{R}', 'Reelle Zahlen'],
    ['7', '7'],
    ['12', '12'],
    ['x', 'x'],
    ['x+1', 'x+1'],
    ['2\\pi', '2 Pi'],
    ['\\alpha b', 'Alpha b'],
    ['\\unbekannt', '\\unbekannt'],
  ])('%s heißt %s', (latex, name) => {
    expect(lesbar(latex)).toBe(name);
  });

  test('jeder Befehl der Handschrift-Erkennung hat einen Namen, nie LaTeX', () => {
    for (const befehl of BEFEHLE_DER_ERKENNUNG) expect(lesbar(befehl), befehl).not.toContain('\\');
  });
});

describe('Suche', () => {
  const erste = (anfrage: string) => bausteineSuchen(anfrage)[0]?.id;

  test.each([
    ['wurzel', 'wurzel'],
    ['Wurzel', 'wurzel'],
    ['summe', 'summe'],
    ['ungleich', 'ungleich'],
    ['größer gleich', 'groesserGleich'],
    ['groesser gleich', 'groesserGleich'],
    ['grosser gleich', 'groesserGleich'],
    ['bruch', 'bruch'],
    ['\\frac', 'bruch'],
    ['\\leq', 'kleinerGleich'],
    ['pq', 'pqFormel'],
    ['pq-Formel', 'pqFormel'],
    ['mitternacht', 'mitternacht'],
    ['abc formel', 'mitternacht'],
    ['binomische', 'binom1'],
    ['limes', 'grenzwert'],
    ['integral', 'integral'],
    ['element', 'element'],
    ['reelle zahlen', 'reell'],
    ['RR', 'reell'],
    ['matrix 3', 'matrix3'],
    ['fallunterscheidung', 'faelle'],
    ['alpha', 'alpha'],
    ['sqrt', 'wurzel'],
    ['root', 'wurzel'],
    ['äquivalent', 'aequivalent'],
    ['aequivalent', 'aequivalent'],
  ])('%s findet zuerst %s', (anfrage, id) => {
    expect(erste(anfrage)).toBe(id);
  });

  test('alle Wörter müssen passen, leere Anfrage liefert nichts', () => {
    expect(bausteineSuchen('wurzel matrix')).toEqual([]);
    expect(bausteineSuchen('qqqxyz')).toEqual([]);
    expect(bausteineSuchen('   ')).toEqual([]);
  });

  test('Grenze und Teilwörter', () => {
    expect(bausteineSuchen('pfeil', 3)).toHaveLength(3);
    expect(bausteineSuchen('integ').map((b) => b.id)).toContain('integralGrenzen');
  });

  test('Umlaute normalisieren', () => {
    expect(normalisieren('Größer')).toBe(normalisieren('groesser'));
    expect(normalisieren('Äquivalent')).toBe('aquivalent');
    expect(normalisieren('Fuß')).toBe('fuss');
  });
});

describe('Kürzel', () => {
  test('eindeutig, nicht leer, jedes Ergebnis setzt sich mit KaTeX', () => {
    const namen = KUERZEL.map((k) => k.kuerzel);
    expect(new Set(namen).size).toBe(namen.length);
    for (const k of KUERZEL) {
      expect(k.kuerzel.trim()).toBe(k.kuerzel);
      expect(k.kuerzel.length).toBeGreaterThan(1);
      expect(() => setztMitKatex(k.latex), k.kuerzel).not.toThrow();
      if (k.baustein) expect(bausteinNachId(k.baustein), k.kuerzel).toBeDefined();
    }
  });

  test('Tabelle und Rückweg zur Kachel', () => {
    const tabelle = kuerzelTabelle();
    expect(tabelle.RR).toBe('\\mathbb{R}');
    expect(tabelle['=>']).toBe('\\Rightarrow');
    expect(kuerzelFuerBaustein('wurzel')).toBe('sq');
  });

  test('Kürzel vor der Schreibmarke in der LaTeX-Ansicht', () => {
    expect(kuerzelVor('x \\in RR', 8)).toEqual({ von: 6, bis: 8, latex: '\\mathbb{R}' });
    expect(kuerzelVor('a+sum', 5)).toEqual({ von: 2, bis: 5, latex: '\\sum_{#?}^{#?}' });
    // Hinter einem Backslash ist es ein Befehl, kein Kürzel.
    expect(kuerzelVor('\\int', 4)).toBeNull();
    // Teil eines längeren Wortes ist kein Kürzel.
    expect(kuerzelVor('summe', 3)).toBeNull();
    expect(kuerzelVor('xRR', 3)).toBeNull();
    // Kürzel mit Zeichen gelten nur im Formelfeld.
    expect(kuerzelVor('a =>', 4)).toBeNull();
    expect(kuerzelVor('', 0)).toBeNull();
  });

  test('Kürzel des Feldes: nur was KaTeX setzt, eigene gewinnen', () => {
    const setzt = (latex: string) => {
      try {
        katex.renderToString(alsMuster(latex), { throwOnError: true });
        return true;
      } catch {
        return false;
      }
    };
    const ergebnis = kuerzelZusammenfuehren(
      { alpha: '\\alpha', ii: { after: 'nothing', value: '\\imaginaryI' }, sum: '\\sum', oo: { after: 'digit', value: '\\infty' } },
      { sum: '\\sum_{#?}^{#?}', RR: '\\mathbb{R}' },
      setzt,
    );
    expect(ergebnis).toEqual({ alpha: '\\alpha', sum: '\\sum_{#?}^{#?}', oo: { after: 'digit', value: '\\infty' }, RR: '\\mathbb{R}' });
  });
});

describe('Tastenbelegung des Feldes', () => {
  const vorgaben = [
    { key: '[Tab]', command: 'moveToNextGroup' },
    { key: 'shift+[Tab]', command: 'moveToPreviousGroup' },
    { key: '[Tab]', ifMode: 'latex', command: ['complete', 'accept-suggestion'] },
    { key: '[Escape]', ifMode: 'math', command: ['switchMode', 'latex'] },
    { key: '[Escape]', ifMode: 'latex', command: ['complete', 'complete'] },
    { key: 'alt+v', ifMode: 'math', command: ['insert', '\\sqrt{#0}'] },
    { key: 'shift+alt+o', command: 'x' },
    { key: 'alt+/', command: 'y' },
    { key: 'alt+[Tab]', ifMode: 'math', command: 'addColumnAfter' },
    { key: 'alt+ctrl+b', ifPlatform: 'macos', command: 'moveToPreviousWord' },
    { key: 'cmd+a', command: 'selectAll' },
  ] as Parameters<typeof tastenAnpassen>[0];

  test('Tab springt zu Platzhaltern, Wahltaste mit Buchstaben und Escape bleiben frei', () => {
    const angepasst = tastenAnpassen(vorgaben);
    const tasten = angepasst.map((b) => `${b.key}|${b.ifMode ?? ''}|${JSON.stringify(b.command)}`);
    expect(tasten).toEqual([
      '[Tab]|latex|["complete","accept-suggestion"]',
      '[Escape]|latex|["complete","complete"]',
      'alt+[Tab]|math|"addColumnAfter"',
      'alt+ctrl+b||"moveToPreviousWord"',
      'cmd+a||"selectAll"',
      '[Tab]|math|"moveToNextPlaceholder"',
      'shift+[Tab]|math|"moveToPreviousPlaceholder"',
      '[Tab]|text|"moveToNextPlaceholder"',
      'shift+[Tab]|text|"moveToPreviousPlaceholder"',
    ]);
  });
});

describe('Bildschirmtastatur', () => {
  test('Ebenen 123, abc, Griechisch, Relationen, Analysis, Vorlagen', () => {
    const ebenen = tastaturEbenen();
    expect(ebenen.map((e) => e.titel)).toEqual(['123', 'abc', 'αβγ', '≤ ∈', '∑ ∫', 'Vorlagen']);
    expect(alsLayout(ebenen[1])).toBe('alphabetic');
    for (const e of ebenen) {
      if (e.art !== 'tasten') continue;
      const letzte = e.zeilen[e.zeilen.length - 1];
      expect(letzte.some((t) => t.art === 'aktion' && t.aktion === 'weiter'), e.id).toBe(true);
      for (const t of e.zeilen.flat()) if (t.art !== 'aktion') expect(() => setztMitKatex(t.latex), t.latex).not.toThrow();
    }
  });

  test('Tasten als Ebene des Feldes', () => {
    const vorlagen = alsLayout(tastaturEbenen()[5]);
    expect(typeof vorlagen).toBe('object');
    const zeilen = (vorlagen as { rows: unknown[][] }).rows;
    expect(zeilen[0][0]).toMatchObject({ label: 'pq-Formel', class: 'small' });
    expect(zeilen[zeilen.length - 1]).toContain('[backspace]');
  });
});

describe('Platzhalter in der LaTeX-Ansicht', () => {
  test.each([
    ['\\frac{#@}{#?}', '', '\\frac{}{}', 6],
    ['\\frac{#@}{#?}', 'x+1', '\\frac{x+1}{}', 11],
    ['#@^{#?}', '', '{}^{}', 1],
    ['#@^{#?}', 'x', 'x^{}', 3],
    ['#@^{#?}', 'x+1', '{x+1}^{}', 7],
    ['\\sqrt{#0}', 'a', '\\sqrt{a}', 8],
    ['\\left(#0\\right)', '', '\\left({}\\right)', 7],
    ['\\int #? \\,\\mathrm{d}x', '', '\\int {} \\,\\mathrm{d}x', 6],
    ['\\alpha', '', '\\alpha', 6],
    ['\\text{#?}', '', '\\text{}', 6],
    ['\\begin{pmatrix} #? & #? \\\\ #? & #? \\end{pmatrix}', '', '\\begin{pmatrix} {} & {} \\\\ {} & {} \\end{pmatrix}', 17],
  ])('%s mit Auswahl %s', (baustein, auswahl, text, marke) => {
    expect(bausteinAlsText(baustein, auswahl)).toEqual({ text, marke });
  });

  test('Tab springt von Platzhalter zu Platzhalter, auch zurück', () => {
    const text = '\\frac{}{} + \\sqrt{}';
    expect(naechsterPlatzhalter(text, 0)).toBe(6);
    expect(naechsterPlatzhalter(text, 6)).toBe(8);
    expect(naechsterPlatzhalter(text, 8)).toBe(18);
    expect(naechsterPlatzhalter(text, 18)).toBeNull();
    expect(naechsterPlatzhalter(text, 18, true)).toBe(8);
    expect(naechsterPlatzhalter(text, 6, true)).toBeNull();
    expect(naechsterPlatzhalter('\\{} {}', 0)).toBe(5);
  });
});

describe('Hinweise zur Vorschau', () => {
  test('Meldungen von KaTeX in Klartext', () => {
    let meldung = '';
    try {
      katex.renderToString('\\foo{x}', { throwOnError: true });
    } catch (e) {
      meldung = (e as Error).message;
    }
    expect(fehlerBeschreiben(meldung)).toBe('Den Befehl \\foo gibt es nicht.');
    expect(fehlerBeschreiben('KaTeX parse error: Expected \'EOF\', got \'}\' at position 2: x}̲')).toBe('Hier ist eine } zu viel.');
  });
});

describe('Zuletzt und Favoriten', () => {
  function speicher(start: string | null = null): WerkstattSpeicher & { wert: string | null } {
    const s = {
      wert: start,
      lesen: () => s.wert,
      schreiben: (w: string) => {
        s.wert = w;
      },
    };
    return s;
  }

  test('zuletzt vorn, ohne Doppelte, feste Länge; Favoriten umschalten; dauerhaft', () => {
    const ort = speicher();
    const verlauf = new WerkstattVerlauf(ort);
    for (let i = 0; i < ZULETZT_ANZAHL + 3; i++) verlauf.benutzt(`b${i}`);
    verlauf.benutzt('b5');
    expect(verlauf.zuletzt[0]).toBe('b5');
    expect(verlauf.zuletzt).toHaveLength(ZULETZT_ANZAHL);
    expect(new Set(verlauf.zuletzt).size).toBe(ZULETZT_ANZAHL);
    expect(verlauf.favoritUmschalten('alpha')).toBe(true);
    expect(verlauf.favoritUmschalten('beta')).toBe(true);
    expect(verlauf.favoritUmschalten('alpha')).toBe(false);
    verlauf.latexOffen = false;
    const wieder = new WerkstattVerlauf(ort);
    expect(wieder.zuletzt).toEqual(verlauf.zuletzt);
    expect(wieder.favoriten).toEqual(['beta']);
    expect(wieder.latexOffen).toBe(false);
  });

  test('kaputter oder fehlender Speicher, unbekannte Kennungen entfallen', () => {
    expect(new WerkstattVerlauf(speicher('{kaputt')).zuletzt).toEqual([]);
    const v = new WerkstattVerlauf(speicher(JSON.stringify({ zuletzt: ['alpha', 'weg', 3], favoriten: ['weg'] })), (id) => Boolean(bausteinNachId(id)));
    expect(v.zuletzt).toEqual(['alpha']);
    expect(v.favoriten).toEqual([]);
    expect(v.latexOffen).toBe(true);
  });

  test('gesperrter Browserspeicher: gilt für die Sitzung, kein Fehler', () => {
    const lesen = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('gesperrt');
    });
    const schreiben = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('gesperrt');
    });
    const verlauf = new WerkstattVerlauf();
    expect(() => verlauf.benutzt('alpha')).not.toThrow();
    expect(verlauf.zuletzt).toEqual(['alpha']);
    expect(BROWSER_SPEICHER.lesen()).toBeNull();
    lesen.mockRestore();
    schreiben.mockRestore();
  });
});
