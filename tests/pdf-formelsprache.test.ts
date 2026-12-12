// @vitest-environment jsdom
/**
 * Deutsche Alternativtexte für Formeln: KaTeX schreibt MathML, die Sprachregeln lesen es auf Deutsch.
 * Die Sprachdateien kommen über den eigenen Lader (im Browser von der eigenen Auslieferung), nie aus dem Netz.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { formelMathml, formelSprechen } from '../src/integration/formel/sprache';

const geladen: string[] = [];
const lader = async (sprache: string) => {
  geladen.push(sprache);
  return readFileSync(`node_modules/speech-rule-engine/lib/mathmaps/${sprache}.json`, 'utf-8');
};

describe('Formeln als deutscher Sprachtext', () => {
  const netz = vi.fn(() => Promise.reject(new Error('kein Netz')));
  // Die Sprachregeln laden ohne eigenen Lader über XMLHttpRequest von ihrer Vorgabeadresse.
  const xhr = vi.fn();
  beforeAll(() => {
    vi.stubGlobal('fetch', netz);
    vi.stubGlobal('XMLHttpRequest', class { open = xhr; send = xhr; });
  });
  afterAll(() => vi.unstubAllGlobals());

  it('liest einen Bruch und eine Potenz auf Deutsch', async () => {
    const text = await formelSprechen('\\frac{a}{b} + x^2', lader);
    expect(text).toBe('a geteilt durch b plus x hoch 2');
  });

  it('liest Summe, Wurzel, Integral und Vergleich', async () => {
    expect(await formelSprechen('\\sqrt{2}', lader)).toBe('Quadratwurzel aus 2');
    expect(await formelSprechen('\\int_0^1 x\\,dx', lader)).toBe('das Integral von 0 bis 1 über x d x');
    expect(await formelSprechen('\\alpha \\leq \\beta', lader)).toBe('alpha kleiner oder gleich beta');
    expect(await formelSprechen('\\sum_{i=1}^{n} i', lader)).toMatch(/^Summe/);
  });

  it('lädt alle Sprachdateien über den eigenen Lader, auch die Grundregeln, nichts aus dem Netz', () => {
    expect(new Set(geladen)).toEqual(new Set(['base', 'de', 'en']));
    expect(geladen.every((s) => ['base', 'de', 'en'].includes(s))).toBe(true);
    expect(netz).not.toHaveBeenCalled();
    expect(xhr).not.toHaveBeenCalled();
  });

  // Zwanzig übliche Formeln aus Schule, Studium und Technik: der Text muss sie eindeutig und auf Deutsch vorlesen.
  const UEBLICH: [string, string | RegExp][] = [
    ['a^2 + b^2 = c^2', 'a hoch 2 plus b hoch 2 ist gleich c hoch 2'],
    ['E = mc^2', 'E ist gleich m c hoch 2'],
    ['x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}', /^x ist gleich Bruch mit Zähler minus b plus minus Quadratwurzel aus b hoch 2 minus 4 a c und Nenner 2 a$/],
    ['\\sqrt[3]{8} = 2', 'Kubikwurzel aus 8 ist gleich 2'],
    ['\\int_0^1 x\\,dx = \\frac{1}{2}', 'das Integral von 0 bis 1 über x d x ist gleich ein halb'],
    ['\\sum_{k=1}^{n} k', /^Summe .*1 bis n/],
    ['\\lim_{x \\to 0} \\frac{\\sin x}{x} = 1', /^Limes .*Sinus x geteilt durch x ist gleich 1$/],
    ['\\frac{\\partial f}{\\partial x}', /partielle Ableitung f .*partielle Ableitung x/],
    ['e^{i\\pi} + 1 = 0', 'e hoch i pi plus 1 ist gleich 0'],
    ['A \\cup B \\subseteq C', 'A Vereinigung B Teilmenge oder gleich C'],
    ['x \\in \\mathbb{R}', 'x Element von den reellen Zahlen'],
    ['\\forall x \\exists y: y > x', /^für alle x es gibt y .*y größer als x$/],
    ['\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}', /2 mal 2 Matri.*Zeile 1: 1 2 Zeile 2: 3 4/],
    ['n! = n \\cdot (n-1)!', 'n Fakultät ist gleich n mal Klammer auf n minus 1 Klammer zu Fakultät'],
    ['\\log_2 8 = 3', /^Logarithmus Basis 2 8 ist gleich 3$/],
    ['|x| \\geq 0', 'der Betrag von x größer oder gleich 0'],
    ['\\infty', 'unendlich'],
    ['\\Omega', 'Omega'],
    ['\\emptyset', 'leere Menge'],
    ['\\vec{v} \\cdot \\vec{w}', 'v Pfeil nach rechts mal w Pfeil nach rechts'],
  ];

  it.each(UEBLICH)('liest %s verständlich auf Deutsch', async (latex, erwartet) => {
    const text = await formelSprechen(latex, lader);
    if (typeof erwartet === 'string') expect(text).toBe(erwartet);
    else expect(text).toMatch(erwartet);
    expect(text).not.toMatch(/normales|\u20d7/);
  });

  // Binomialkoeffizient und Überstrich: übliche deutsche Sprechweise, beim Überstrich je nach Inhalt.
  const SPRECHWEISEN: [string, string][] = [
    ['\\binom{n}{k}', 'n über k'],
    ['{n \\choose k}', 'n über k'],
    ['\\binom{49}{6}', '49 über 6'],
    ['\\binom{n+1}{k-1}', 'Klammer auf n plus 1 Klammer zu über Klammer auf k minus 1 Klammer zu'],
    ['\\binom{n}{k} = \\frac{n!}{k!(n-k)!}', 'n über k ist gleich Bruch mit Zähler n Fakultät und Nenner k Fakultät Klammer auf n minus k Klammer zu Fakultät'],
    ['\\sum_{k=0}^{n} \\binom{n}{k} = 2^n', 'Summe von k ist gleich 0 bis n über Klammer auf n über k Klammer zu ist gleich 2 hoch n'],
    ['\\binom{n}{k}^2', 'Klammer auf n über k Klammer zu hoch 2'],
    // Als Faktor ohne Malzeichen in Klammern, sonst verschwimmt die Grenze ("n über k p hoch k", "2 n über k").
    ['P(X=k) = \\binom{n}{k} p^k (1-p)^{n-k}', 'P von Klammer auf X ist gleich k Klammer zu ist gleich Klammer auf n über k Klammer zu p hoch k mal Klammer auf 1 minus p Klammer zu hoch n minus k'],
    ['2\\binom{n}{k}', '2 Klammer auf n über k Klammer zu'],
    ['\\binom{n}{k}\\binom{m}{j}', 'Klammer auf n über k Klammer zu Klammer auf m über j Klammer zu'],
    ['\\binom{n}{k} \\cdot 2', 'n über k mal 2'],
    ['\\frac{\\binom{n}{k}}{2}', 'Bruch mit Zähler n über k und Nenner 2'],
    ['\\begin{pmatrix} \\binom{n}{k} & 2 \\\\ 3 & 4 \\end{pmatrix}', 'die 2 mal 2 Matrize Zeile 1: Spalte 1, n über k Spalte 2, 2 Zeile 2: Spalte 1, 3 Spalte 2, 4'],
    ['\\overline{AB}', 'Strecke A B'],
    ['|\\overline{AB}| = 5', 'der Betrag von Strecke A B ist gleich 5'],
    ['\\overline{PQ} \\parallel \\overline{RS}', 'Strecke P Q parallel zu Strecke R S'],
    ['\\overline{A_1 B_1}', 'Strecke A Index 1 B Index 1'],
    ['\\bar{x}', 'x quer'],
    ['\\bar x = \\frac{1}{n}\\sum_{i=1}^n x_i', 'x quer ist gleich 1 geteilt durch n Summe von i ist gleich 1 bis n über x Index i'],
    ['z \\cdot \\bar z = |z|^2', 'z mal z quer ist gleich der Betrag von z hoch 2'],
    ['\\overline{z}', 'z quer'],
    ['P(\\overline{A}) = 1 - P(A)', 'P von Klammer auf A quer Klammer zu ist gleich 1 minus P von Klammer auf A Klammer zu'],
    ['\\overline{A \\cup B} = \\overline{A} \\cap \\overline{B}', 'Klammer auf A Vereinigung B Klammer zu quer ist gleich A quer Durchschnitt B quer'],
    ['0,\\overline{3}', '0 Komma Periode 3'],
    ['0{,}\\overline{142857}', '0 Komma Periode 142857'],
    ['1,2\\overline{34}', '1 Komma 2 Periode 34'],
    ['x_{\\bar{i}}', 'x Index i quer'],
    ['\\overline{z_1 + z_2} = \\overline{z_1} + \\overline{z_2}', 'Klammer auf z Index 1 plus z Index 2 Klammer zu quer ist gleich z Index 1 quer plus z Index 2 quer'],
    ['\\overline{\\frac{a}{b}}', 'Klammer auf a geteilt durch b Klammer zu quer'],
  ];

  it.each(SPRECHWEISEN)('liest %s als "%s"', async (latex, erwartet) => {
    expect(await formelSprechen(latex, lader)).toBe(erwartet);
  });

  it('lässt eine Spaltenmatrix und einen Bruch, wie sie sind', async () => {
    expect(await formelSprechen('\\begin{pmatrix} n \\\\ k \\end{pmatrix}', lader)).toBe('die 2 mal 1 Spaltenmatrize n k');
    expect(await formelSprechen('\\frac{n}{k}', lader)).toBe('n geteilt durch k');
  });

  it('gibt bei unlesbarem LaTeX null (der Export nimmt dann den Quelltext)', async () => {
    expect(await formelMathml('\\frac{')).toBeNull();
    expect(await formelSprechen('\\frac{', lader)).toBeNull();
    expect(await formelSprechen('   ', lader)).toBeNull();
  });
});
