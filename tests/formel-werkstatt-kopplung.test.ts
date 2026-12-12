/**
 * Kopplung von LaTeX-Ansicht und Strukturfeld: eine Formelsammlung läuft durch die Kopplung und
 * bleibt byte-gleich, solange nur geladen, fokussiert oder ohne Änderung gemeldet wird.
 */
import { describe, expect, test } from 'vitest';
import { FormelKopplung, anEinerStelle } from '../src/integration/formel/werkstatt/kopplung';
import { katexTauglich } from '../src/integration/formel/werkstatt/vertraeglich';
import { attrappenFeld, feldSchreibweise } from './formel-werkstatt-attrappe';

/** Formeln mit allem, was ein Strukturfeld gern umschreibt: Leerraum, Kurzformen, Umgebungen, Kommentare. */
const FORMELSAMMLUNG: readonly string[] = [
  '',
  'x',
  'E = mc^2',
  'E=mc^2',
  '\\frac12',
  '\\frac{1}{2}',
  '\\frac 1 2 + \\tfrac{a}{b}',
  'x_{1,2} = -\\frac{p}{2} \\pm \\sqrt{\\left(\\frac{p}{2}\\right)^2 - q}',
  'x_{1,2} = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
  '(a+b)^2 = a^2 + 2ab + b^2',
  'a^2+b^2=c^2',
  '  eingerückt  ',
  'x\ty',
  '\\sum_{i=1}^n i = \\frac{n(n+1)}{2}',
  '\\sum\\limits_{k=0}^{\\infty} \\frac{x^k}{k!}',
  '\\int_0^1 x^2 \\, dx',
  '\\int_{a}^{b} f(x)\\,\\mathrm{d}x',
  '\\lim_{x\\to\\infty} \\left(1 + \\frac1x\\right)^x = e',
  '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}',
  '\\begin{pmatrix}\n  1 & 0 \\\\\n  0 & 1\n\\end{pmatrix}',
  '  a &= b \\\\\n  c &= d',
  '\\begin{aligned}\na &= b + c \\\\\n&= d\n\\end{aligned}',
  'f(x) = \\begin{cases} 1 & x > 0 \\\\ 0 & \\text{sonst} \\end{cases}',
  '\\text{Fläche} = \\pi r^2',
  '\\mathbb{R} \\subseteq \\mathbb{C}',
  '\\forall \\varepsilon > 0 \\, \\exists \\delta > 0',
  '\\operatorname{sgn}(x)',
  '\\vec{v} \\cdot \\vec{w} = |v| |w| \\cos\\theta',
  '\\overline{z} \\hat{x} \\tilde{y}',
  'a \\% b % Kommentar am Ende',
  '\\left. \\frac{\\partial f}{\\partial x} \\right|_{x=0}',
  '\\ce{H2O}',
  '\\foo{x} + 1',
  '\\$5 und \\{x\\}',
  'α + β = γ',
  'x\n\ny',
  '\\\\',
  '{}^{14}\\mathrm{C}',
];

describe('Rundlauf durch die Kopplung', () => {
  test.each(FORMELSAMMLUNG.map((f) => [JSON.stringify(f), f]))('%s bleibt byte-gleich', (_name, formel) => {
    const kopplung = new FormelKopplung(formel);
    const feld = attrappenFeld({ latex: formel, abgesetzt: false, kuerzel: {} });
    kopplung.verbinden(feld);
    // Das Feld meldet Eingaben ohne echte Änderung (Laden, Fokus): nichts darf übernommen werden.
    feld.leereEingabe();
    expect(kopplung.ausFeld()).toBe(formel);
    // Erneutes Laden aus der Ansicht mit demselben Text ändert nichts.
    kopplung.ausLatex(formel);
    expect(kopplung.ausFeld()).toBe(formel);
    expect(kopplung.latex).toBe(formel);
    expect(kopplung.geaendert()).toBe(false);
    expect(kopplung.angepasst).toBe(false);
  });

  test('ohne Feld (noch nicht geladen oder Ladefehler) bleibt der Text wörtlich', () => {
    for (const formel of FORMELSAMMLUNG) {
      const kopplung = new FormelKopplung(formel);
      expect(kopplung.nurLatex).toBe(true);
      expect(kopplung.ausFeld()).toBe(formel);
      expect(kopplung.geaendert()).toBe(false);
    }
  });
});

describe('Änderungen', () => {
  test('Text aus der LaTeX-Ansicht gilt wörtlich und lädt das Feld', () => {
    const kopplung = new FormelKopplung('x');
    const feld = attrappenFeld({ latex: 'x', abgesetzt: false, kuerzel: {} });
    kopplung.verbinden(feld);
    kopplung.ausLatex('\\frac12  +   y');
    expect(kopplung.latex).toBe('\\frac12  +   y');
    expect(feld.inhalt).toBe('\\frac12  +   y');
    feld.leereEingabe();
    expect(kopplung.ausFeld()).toBe('\\frac12  +   y');
    expect(kopplung.geaendert()).toBe(true);
  });

  test('zurück zum Original heißt unverändert', () => {
    const kopplung = new FormelKopplung('a+b');
    kopplung.verbinden(attrappenFeld({ latex: 'a+b', abgesetzt: false, kuerzel: {} }));
    kopplung.ausLatex('a+c');
    kopplung.ausLatex('a+b');
    expect(kopplung.geaendert()).toBe(false);
  });

  test('echte Eingabe im Feld übernimmt dessen Schreibweise', () => {
    const kopplung = new FormelKopplung('a+b');
    const feld = attrappenFeld({ latex: 'a+b', abgesetzt: false, kuerzel: {} });
    kopplung.verbinden(feld);
    feld.tippen('a+b+c');
    expect(kopplung.ausFeld()).toBe('a+b+c');
    expect(kopplung.angepasst).toBe(false);
  });

  test('liefert das Feld wieder den maßgeblichen Text, zählt danach jede Abweichung als Eingabe', () => {
    // Ein Feld, das den geladenen Text `a` als `b` schreibt; die Ausgabe steuert der Test.
    let ausgabe = 'b';
    const feld = attrappenFeld({ latex: 'a', abgesetzt: false, kuerzel: {} });
    feld.wert = () => ausgabe;
    feld.schreibweise = () => ausgabe;
    const kopplung = new FormelKopplung('a');
    kopplung.verbinden(feld);
    ausgabe = 'a';
    expect(kopplung.ausFeld()).toBe('a');
    ausgabe = 'b';
    expect(kopplung.ausFeld()).toBe('b');
  });

  test('schreibt das Feld den Rest anders, meldet die Kopplung das und kann zurück', () => {
    const original = '\\frac12   +  x';
    const kopplung = new FormelKopplung(original);
    const feld = attrappenFeld({ latex: original, abgesetzt: false, kuerzel: {} });
    kopplung.verbinden(feld);
    feld.tippen(`${original} + y`);
    expect(kopplung.ausFeld()).toBe(feldSchreibweise(`${original} + y`));
    expect(kopplung.angepasst).toBe(true);
    // Weitere Eingaben ändern den Stand für Rückgängig nicht.
    feld.tippen(`${original} + y + z`);
    kopplung.ausFeld();
    kopplung.rueckgaengig();
    expect(kopplung.latex).toBe(original);
    expect(feld.inhalt).toBe(original);
    expect(kopplung.angepasst).toBe(false);
    expect(kopplung.geaendert()).toBe(false);
  });

  test('Text aus der Ansicht beendet den Hinweis "angepasst"', () => {
    const kopplung = new FormelKopplung('\\frac12');
    const feld = attrappenFeld({ latex: '\\frac12', abgesetzt: false, kuerzel: {} });
    kopplung.verbinden(feld);
    feld.tippen('\\frac12 x');
    kopplung.ausFeld();
    expect(kopplung.angepasst).toBe(true);
    kopplung.ausLatex('\\frac12 y');
    expect(kopplung.angepasst).toBe(false);
  });

  test('Startwert aus dem kleinen Feld zählt als Änderung gegen das Original', () => {
    const kopplung = new FormelKopplung('x', 'x^2');
    expect(kopplung.latex).toBe('x^2');
    expect(kopplung.geaendert()).toBe(true);
  });
});

describe('Änderung an einer Stelle', () => {
  test.each([
    ['a+b', 'a+b+c', true],
    ['a+b+c', 'a+c', true],
    ['abc', 'abc', true],
    ['a  +  b', 'a+b\\sum', false],
    ['x = 1', 'x=1y', false],
    ['', 'x', true],
  ])('%s zu %s', (alt, neu, erwartet) => {
    expect(anEinerStelle(alt, neu)).toBe(erwartet);
  });
});

describe('Nur LaTeX', () => {
  test('unverstandene Befehle sperren das Feld, bis der Text wieder verständlich ist', () => {
    const kopplung = new FormelKopplung('\\foobar{x}');
    const feld = attrappenFeld({ latex: '\\foobar{x}', abgesetzt: false, kuerzel: {} });
    kopplung.verbinden(feld);
    expect(kopplung.nurLatex).toBe(true);
    expect(kopplung.unverstanden).toEqual(['\\foobar']);
    // Eingaben aus dem Feld zählen dann nicht.
    feld.tippen('etwas anderes');
    expect(kopplung.ausFeld()).toBe('\\foobar{x}');
    kopplung.ausLatex('\\bar{x}');
    expect(kopplung.nurLatex).toBe(false);
    expect(kopplung.latex).toBe('\\bar{x}');
  });
});

describe('KaTeX-taugliche Ausgabe des Feldes', () => {
  test.each([
    ['\\imaginaryI^2 = -1', '\\mathrm{i}^2 = -1'],
    ['\\exponentialE^{x}', '\\mathrm{e}^{x}'],
    ['\\int f \\differentialD x', '\\int f \\mathrm{d} x'],
    ['\\mleft(x\\mright)', '\\left(x\\right)'],
    ["f^{\\doubleprime}", "f^{''}"],
    ['\\frac{\\placeholder{}}{2}', '\\frac{}{2}'],
    ['\\imaginaryIx', '\\imaginaryIx'],
    ['\\left(x\\right)', '\\left(x\\right)'],
  ])('%s', (ein, aus) => {
    expect(katexTauglich(ein)).toBe(aus);
  });
});
