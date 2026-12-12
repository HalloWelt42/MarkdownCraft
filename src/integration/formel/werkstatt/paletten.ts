/**
 * Paletten der Formel-Werkstatt als Daten: je Thema die Bausteine mit stabiler Kennung und LaTeX.
 * Platzhalter wie im Formelfeld: `#?` leerer Platzhalter, `#@` Auswahl oder Ausdruck links davon,
 * `#0` Auswahl. Namen und Suchwörter stehen in `texte/formel-werkstatt.ts` unter derselben Kennung.
 * Jeder Baustein muss sich mit KaTeX setzen lassen (Test `formel-werkstatt-katalog`).
 */

export type ThemaId =
  | 'grundrechnung'
  | 'bruecheWurzeln'
  | 'hochTief'
  | 'griechisch'
  | 'relationen'
  | 'mengenLogik'
  | 'analysis'
  | 'matrizen'
  | 'pfeile'
  | 'vorlagen';

export interface BausteinDaten {
  /** Stabil: Verlauf und Favoriten merken sich die Kennung. */
  id: string;
  latex: string;
  /** Anzeige in der Kachel, wenn das LaTeX selbst nichts Sichtbares setzt (etwa Abstände). */
  muster?: string;
}

/** Reihenfolge der Themen in der Werkstatt und je Thema ein Muster für die Themenliste. */
export const THEMEN_FOLGE: readonly { id: ThemaId; muster: string }[] = [
  { id: 'grundrechnung', muster: '\\pm' },
  { id: 'bruecheWurzeln', muster: '\\frac{a}{b}' },
  { id: 'hochTief', muster: 'x^2' },
  { id: 'griechisch', muster: '\\alpha' },
  { id: 'relationen', muster: '\\leq' },
  { id: 'mengenLogik', muster: '\\in' },
  { id: 'analysis', muster: '\\int' },
  { id: 'matrizen', muster: '\\begin{smallmatrix} a & b \\\\ c & d \\end{smallmatrix}' },
  { id: 'pfeile', muster: '\\to' },
  { id: 'vorlagen', muster: 'x_{1,2}' },
];

type Zeile = readonly [id: string, latex: string, muster?: string];

const z = (zeilen: readonly Zeile[]): BausteinDaten[] =>
  zeilen.map(([id, latex, muster]) => (muster ? { id, latex, muster } : { id, latex }));

export const PALETTEN: Record<ThemaId, readonly BausteinDaten[]> = {
  grundrechnung: z([
    ['plus', '+'],
    ['minus', '-'],
    ['mal', '\\cdot'],
    ['kreuz', '\\times'],
    ['geteilt', '\\div'],
    ['plusminus', '\\pm'],
    ['minusplus', '\\mp'],
    ['gleich', '='],
    ['rundeKlammern', '\\left(#0\\right)'],
    ['eckigeKlammern', '\\left[#0\\right]'],
    ['geschweifteKlammern', '\\left\\{#0\\right\\}'],
    ['betrag', '\\left|#0\\right|'],
    ['prozent', '\\%'],
    ['grad', '#@^{\\circ}'],
    ['punkte', '\\ldots'],
    ['mittelpunkte', '\\cdots'],
    ['text', '\\text{#?}'],
    ['abstand', '\\quad', '\\square\\quad\\square'],
  ]),
  bruecheWurzeln: z([
    ['bruch', '\\frac{#@}{#?}'],
    ['bruchKlein', '\\tfrac{#@}{#?}'],
    ['bruchGross', '\\dfrac{#@}{#?}'],
    ['kehrwert', '\\frac{1}{#0}'],
    ['wurzel', '\\sqrt{#0}'],
    ['nteWurzel', '\\sqrt[#?]{#0}'],
    ['binom', '\\binom{#?}{#?}'],
    ['kettenbruch', '\\cfrac{#?}{#?}'],
  ]),
  hochTief: z([
    ['hoch', '#@^{#?}'],
    ['tief', '#@_{#?}'],
    ['hochTief', '#@_{#?}^{#?}'],
    ['quadrat', '#@^{2}'],
    ['kubik', '#@^{3}'],
    ['inverse', '#@^{-1}'],
    ['strich', "#@'"],
    ['eHoch', '\\mathrm{e}^{#?}'],
    ['zehnHoch', '10^{#?}'],
    ['vektor', '\\vec{#0}'],
    ['dach', '\\hat{#0}'],
    ['querstrich', '\\overline{#0}'],
    ['tilde', '\\tilde{#0}'],
    ['punkt', '\\dot{#0}'],
    ['zweiPunkte', '\\ddot{#0}'],
    ['unterklammer', '\\underbrace{#0}_{#?}'],
  ]),
  griechisch: z([
    ...(['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'varepsilon', 'zeta', 'eta', 'theta', 'vartheta', 'iota', 'kappa',
      'lambda', 'mu', 'nu', 'xi', 'pi', 'rho', 'sigma', 'tau', 'upsilon', 'phi', 'varphi', 'chi', 'psi', 'omega'] as const)
      .map((name): Zeile => [name, `\\${name}`]),
    ...(['Gamma', 'Delta', 'Theta', 'Lambda', 'Xi', 'Pi', 'Sigma', 'Phi', 'Psi', 'Omega'] as const)
      .map((name): Zeile => [`${name.toLowerCase()}Gross`, `\\${name}`]),
  ]),
  relationen: z([
    ['ungleich', '\\neq'],
    ['kleiner', '<'],
    ['groesser', '>'],
    ['kleinerGleich', '\\leq'],
    ['groesserGleich', '\\geq'],
    ['ungefaehr', '\\approx'],
    ['identisch', '\\equiv'],
    ['proportional', '\\propto'],
    ['aehnlich', '\\sim'],
    ['kongruent', '\\cong'],
    ['vielKleiner', '\\ll'],
    ['vielGroesser', '\\gg'],
    ['definiert', '\\coloneqq'],
    ['entspricht', '\\triangleq'],
    ['teilt', '\\mid'],
    ['parallel', '\\parallel'],
    ['senkrecht', '\\perp'],
  ]),
  mengenLogik: z([
    ['element', '\\in'],
    ['keinElement', '\\notin'],
    ['teilmenge', '\\subseteq'],
    ['echteTeilmenge', '\\subset'],
    ['obermenge', '\\supseteq'],
    ['vereinigung', '\\cup'],
    ['schnitt', '\\cap'],
    ['differenz', '\\setminus'],
    ['leereMenge', '\\emptyset'],
    ['natuerlich', '\\mathbb{N}'],
    ['ganz', '\\mathbb{Z}'],
    ['rational', '\\mathbb{Q}'],
    ['reell', '\\mathbb{R}'],
    ['komplex', '\\mathbb{C}'],
    ['und', '\\land'],
    ['oder', '\\lor'],
    ['nicht', '\\neg'],
    ['folgt', '\\Rightarrow'],
    ['aequivalent', '\\Leftrightarrow'],
    ['fuerAlle', '\\forall'],
    ['existiert', '\\exists'],
    ['existiertNicht', '\\nexists'],
  ]),
  analysis: z([
    ['summe', '\\sum_{#?}^{#?} #?'],
    ['produkt', '\\prod_{#?}^{#?} #?'],
    ['integral', '\\int #? \\,\\mathrm{d}x'],
    ['integralGrenzen', '\\int_{#?}^{#?} #? \\,\\mathrm{d}x'],
    ['doppelintegral', '\\iint_{#?} #? \\,\\mathrm{d}A'],
    ['ringintegral', '\\oint_{#?} #?'],
    ['grenzwert', '\\lim_{#? \\to #?} #?'],
    ['ableitung', '\\frac{\\mathrm{d}#?}{\\mathrm{d}#?}'],
    ['partielleAbleitung', '\\frac{\\partial #?}{\\partial #?}'],
    ['partiell', '\\partial'],
    ['nabla', '\\nabla'],
    ['unendlich', '\\infty'],
    ['sinus', '\\sin'],
    ['kosinus', '\\cos'],
    ['tangens', '\\tan'],
    ['ln', '\\ln'],
    ['logarithmus', '\\log_{#?}'],
    ['exp', '\\exp'],
    ['maximum', '\\max'],
    ['minimum', '\\min'],
  ]),
  matrizen: z([
    ['matrix2', '\\begin{pmatrix} #? & #? \\\\ #? & #? \\end{pmatrix}'],
    ['matrix3', '\\begin{pmatrix} #? & #? & #? \\\\ #? & #? & #? \\\\ #? & #? & #? \\end{pmatrix}'],
    ['eckigeMatrix', '\\begin{bmatrix} #? & #? \\\\ #? & #? \\end{bmatrix}'],
    ['determinante', '\\begin{vmatrix} #? & #? \\\\ #? & #? \\end{vmatrix}'],
    ['spaltenvektor', '\\begin{pmatrix} #? \\\\ #? \\\\ #? \\end{pmatrix}'],
    ['transponiert', '#@^{\\mathsf{T}}'],
    ['det', '\\det'],
    ['skalarprodukt', '\\langle #?, #? \\rangle'],
    ['faelle', '\\begin{cases} #? & #? \\\\ #? & #? \\end{cases}'],
    ['gleichungen', '\\begin{aligned} #? &= #? \\\\ #? &= #? \\end{aligned}'],
    ['punkteDiagonal', '\\ddots'],
    ['punkteSenkrecht', '\\vdots'],
  ]),
  pfeile: z([
    ['nach', '\\to'],
    ['pfeilRechts', '\\rightarrow'],
    ['pfeilLinks', '\\leftarrow'],
    ['pfeilBeide', '\\leftrightarrow'],
    ['doppelpfeilLinks', '\\Leftarrow'],
    ['langRechts', '\\longrightarrow'],
    ['langDoppel', '\\Longrightarrow'],
    ['abbildung', '\\mapsto'],
    ['pfeilHoch', '\\uparrow'],
    ['pfeilRunter', '\\downarrow'],
    ['pfeilNordost', '\\nearrow'],
    ['pfeilSuedost', '\\searrow'],
    ['gleichgewicht', '\\rightleftharpoons'],
    ['beschriftet', '\\xrightarrow{#?}'],
    ['einbettung', '\\hookrightarrow'],
  ]),
  vorlagen: z([
    ['pqFormel', 'x_{1,2} = -\\frac{p}{2} \\pm \\sqrt{\\left(\\frac{p}{2}\\right)^2 - q}'],
    ['mitternacht', 'x_{1,2} = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}'],
    ['binom1', '(a + b)^2 = a^2 + 2ab + b^2'],
    ['binom2', '(a - b)^2 = a^2 - 2ab + b^2'],
    ['binom3', '(a + b)(a - b) = a^2 - b^2'],
    ['pythagoras', 'a^2 + b^2 = c^2'],
    ['matrix2x2', 'A = \\begin{pmatrix} a_{11} & a_{12} \\\\ a_{21} & a_{22} \\end{pmatrix}'],
    ['matrix3x3', 'A = \\begin{pmatrix} a_{11} & a_{12} & a_{13} \\\\ a_{21} & a_{22} & a_{23} \\\\ a_{31} & a_{32} & a_{33} \\end{pmatrix}'],
    ['fallunterscheidung', 'f(x) = \\begin{cases} #? & \\text{falls } #? \\\\ #? & \\text{sonst} \\end{cases}'],
    ['summeVorlage', '\\sum_{i=1}^{n} #?'],
    ['integralVorlage', '\\int_{a}^{b} f(x) \\,\\mathrm{d}x'],
    ['grenzwertVorlage', '\\lim_{x \\to \\infty} #?'],
    ['bruchVorlage', '\\frac{#?}{#?}'],
    ['gleichungssystem', '\\begin{aligned} a_1 x + b_1 y &= c_1 \\\\ a_2 x + b_2 y &= c_2 \\end{aligned}'],
    ['produktregel', "(u \\cdot v)' = u' \\cdot v + u \\cdot v'"],
    ['kettenregel', "\\left(f(g(x))\\right)' = f'(g(x)) \\cdot g'(x)"],
  ]),
};

/**
 * Gleichbedeutende Befehle für Befehle der Bausteine, wie andere Quellen sie schreiben (die Handschrift-Erkennung liest
 * `\le` statt `\leq`): Befehl -> Befehl im Katalog. So finden auch sie den Namen ihres Bausteins.
 */
export const GLEICHBEDEUTEND: Readonly<Record<string, string>> = {
  '\\le': '\\leq',
  '\\ge': '\\geq',
  '\\ne': '\\neq',
};
