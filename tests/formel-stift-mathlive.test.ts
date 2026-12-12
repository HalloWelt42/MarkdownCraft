/**
 * Einsetzen in die Formel-Werkstatt mit dem echten MathLive: `ersetzen` (Stift) und `einfuegen` (Bausteine
 * aus Paletten, Suche, Zuletzt und Favoriten) setzen als Formel ein, auch wenn das Feld zuletzt in einem
 * Textteil stand (`\text{...}`). MathLive merkt sich die Art der Eingabe (Formel oder Text) von der letzten
 * Schreibmarke; ein gewählter Platzhalter ändert sie nicht. Ohne feste Art stünde `\alpha` dann als Text in der Formel.
 */
import { beforeAll, describe, expect, test } from 'vitest';
import type { MathfieldElement } from 'mathlive';
import type { FormelFeld } from '../src/integration/formel/werkstatt/feld';
import { kuerzelTabelle } from '../src/integration/formel/werkstatt/kuerzel';
import { mathliveFeld } from '../src/integration/formel/werkstatt/mathlive';

beforeAll(() => {
  // jsdom kennt diese Schnittstellen nicht; MathLive braucht sie nur zum Zeichnen.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  window.matchMedia ??= ((anfrage: string) =>
    ({ matches: false, media: anfrage, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList);
  Element.prototype.scrollIntoView ??= () => undefined;
  Element.prototype.scroll ??= () => undefined;
  if (!('fonts' in document)) {
    Object.defineProperty(document, 'fonts', { configurable: true, value: { ready: Promise.resolve(), status: 'loaded', add() {}, check: () => true } });
  }
});

async function feldMit(latex: string): Promise<{ feld: FormelFeld; mf: MathfieldElement }> {
  const wirt = document.createElement('div');
  document.body.replaceChildren(wirt);
  const feld = await mathliveFeld(wirt, { latex, abgesetzt: false, kuerzel: {} });
  return { feld, mf: wirt.querySelector('math-field') as MathfieldElement };
}

/** Bereich des ersten leeren Platzhalters (wie nach Antippen oder "Nächster Platzhalter"). */
function platzhalter(mf: MathfieldElement): [number, number] {
  for (let i = 0; i < mf.lastOffset; i++) if (mf.getValue(i, i + 1, 'latex') === '\\placeholder{}') return [i, i + 1];
  throw new Error('kein Platzhalter');
}

describe('Stift mit MathLive: Einsetzen als Formel', () => {
  test('Platzhalter gewählt, nachdem die Schreibmarke in einem Textteil stand: \\alpha als Befehl', async () => {
    const { feld, mf } = await feldMit('x\\text{ab}+\\frac{\\placeholder{}}{2}');
    mf.selection = { ranges: [[3, 3]] };
    expect(mf.mode).toBe('text');
    mf.selection = { ranges: [platzhalter(mf)] };
    feld.ersetzen(feld.stelle(), '\\alpha');
    expect(mf.getValue('latex')).toBe('x\\text{ab}+\\frac{\\alpha}{2}');
    feld.zerstoeren();
  });

  test('Schreibmarke in einem Textteil: \\le kommt als Formelzeichen, nicht als Text', async () => {
    const { feld, mf } = await feldMit('x\\text{falls }y');
    mf.selection = { ranges: [[4, 4]] };
    expect(mf.mode).toBe('text');
    feld.ersetzen(feld.stelle(), '\\le');
    const latex = mf.getValue('latex');
    expect(latex).toContain('\\le');
    expect(latex).not.toContain('textbackslash');
    feld.zerstoeren();
  });

  test('Tausch an der eingesetzten Stelle ersetzt nur das Eingesetzte, Hochstellung bleibt', async () => {
    const { feld, mf } = await feldMit('\\placeholder{}^{5}+\\frac{1}{2}');
    mf.selection = { ranges: [platzhalter(mf)] };
    const eingesetzt = feld.ersetzen(feld.stelle(), '12');
    expect(mf.getValue('latex')).toBe('12^5+\\frac{1}{2}');
    expect(feld.stelleGilt(eingesetzt)).toBe(true);
    feld.ersetzen(eingesetzt, '\\alpha');
    expect(mf.getValue('latex')).toBe('\\alpha^5+\\frac{1}{2}');
    feld.zerstoeren();
  });
});

describe('Setzen aus der LaTeX-Ansicht', () => {
  test('Schreibmarke in einem Textteil: setzen liest das LaTeX als Formel, nicht als Text', async () => {
    const { feld, mf } = await feldMit('y=\\text{ab}+1');
    mf.selection = { ranges: [[3, 3]] };
    expect(mf.mode).toBe('text');
    feld.setzen('y=\\text{ab}+2');
    expect(mf.getValue('latex')).toBe('y=\\text{ab}+2');
    feld.zerstoeren();
  });
});

describe('Bausteine mit MathLive: Einsetzen als Formel', () => {
  test('Platzhalter gewählt, nachdem die Schreibmarke in einem Textteil stand: Alpha aus der Palette als Befehl', async () => {
    const { feld, mf } = await feldMit('x\\text{ab}+\\frac{\\placeholder{}}{2}');
    mf.selection = { ranges: [[3, 3]] };
    expect(mf.mode).toBe('text');
    mf.selection = { ranges: [platzhalter(mf)] };
    feld.einfuegen('\\alpha');
    expect(mf.getValue('latex')).toBe('x\\text{ab}+\\frac{\\alpha}{2}');
    feld.zerstoeren();
  });

  test('Schreibmarke in einem Textteil: Bruch und Wurzel kommen als Formel, nicht als Text', async () => {
    for (const baustein of ['\\frac{#@}{#?}', '\\sqrt{#0}']) {
      const { feld, mf } = await feldMit('x\\text{falls }y');
      mf.selection = { ranges: [[4, 4]] };
      expect(mf.mode).toBe('text');
      feld.einfuegen(baustein);
      const latex = mf.getValue('latex');
      expect(latex).toMatch(baustein.startsWith('\\frac') ? /\\frac/ : /\\sqrt/);
      expect(latex).not.toContain('textbackslash');
      feld.zerstoeren();
    }
  });

  test('Der Baustein Text setzt weiter einen Textteil mit Platzhalter', async () => {
    const { feld, mf } = await feldMit('x+');
    mf.position = mf.lastOffset;
    feld.einfuegen('\\text{#?}');
    expect(mf.getValue('latex')).toBe('x+\\text{\\placeholder{}}');
    feld.zerstoeren();
  });
});

/**
 * Tippt wie die Tastatur: `keydown` an die Tastatursenke von MathLive, und nur wenn niemand die Taste abgefangen hat,
 * danach `input` mit dem Zeichen (so schreibt der Browser es in die Senke).
 */
function tippen(mf: MathfieldElement, text: string): void {
  const senke = (mf.shadowRoot?.querySelector('.ML__keyboard-sink') ?? mf.querySelector('.ML__keyboard-sink')) as HTMLElement;
  for (const zeichen of text) {
    const taste = new KeyboardEvent('keydown', { key: zeichen, bubbles: true, composed: true, cancelable: true });
    senke.dispatchEvent(taste);
    if (!taste.defaultPrevented) senke.dispatchEvent(new InputEvent('input', { data: zeichen, inputType: 'insertText', bubbles: true, composed: true }));
  }
}

async function feldMitKuerzeln(latex: string): Promise<{ feld: FormelFeld; mf: MathfieldElement }> {
  const wirt = document.createElement('div');
  document.body.replaceChildren(wirt);
  const feld = await mathliveFeld(wirt, { latex, abgesetzt: false, kuerzel: kuerzelTabelle() });
  const mf = wirt.querySelector('math-field') as MathfieldElement;
  mf.focus();
  mf.position = mf.lastOffset;
  return { feld, mf };
}

describe('Tippen in den Platzhalter eines Textteils', () => {
  test('Baustein Text an einer Formel-Schreibmarke: Getipptes bleibt im \\text{}', async () => {
    const { feld, mf } = await feldMitKuerzeln('y=');
    feld.einfuegen('\\text{#?}');
    tippen(mf, 'a b');
    expect(mf.getValue('latex')).toBe('y=\\text{a b}');
    feld.zerstoeren();
  });

  test('Kürzel tt an einer Formel-Schreibmarke: Getipptes bleibt im \\text{}', async () => {
    const { feld, mf } = await feldMitKuerzeln('y=');
    tippen(mf, 'tt');
    expect(mf.getValue('latex')).toBe('y=\\text{\\placeholder{}}');
    tippen(mf, 'ab');
    expect(mf.getValue('latex')).toBe('y=\\text{ab}');
    feld.zerstoeren();
  });

  test('Zeichen, die im LaTeX etwas bedeuten, kommen als Text, auch als erstes', async () => {
    const { feld, mf } = await feldMitKuerzeln('y=');
    feld.einfuegen('\\text{#?}');
    tippen(mf, '&%');
    expect(mf.getValue('latex')).toBe('y=\\text{\\&\\%}');
    feld.zerstoeren();
  });

  test('ein Rückgängig holt den Platzhalter zurück', async () => {
    const { feld, mf } = await feldMitKuerzeln('y=');
    feld.einfuegen('\\text{#?}');
    tippen(mf, 'ab');
    mf.executeCommand('undo');
    expect(mf.getValue('latex')).toBe('y=\\text{\\placeholder{}}');
    feld.zerstoeren();
  });

  test('unverändert: im Textteil tippt man Text, im Platzhalter einer Formel Formel', async () => {
    const text = await feldMitKuerzeln('y=\\text{x}+1');
    text.mf.position = 3;
    tippen(text.mf, 'ab');
    expect(text.mf.getValue('latex')).toBe('y=\\text{xab}+1');
    text.feld.zerstoeren();
    const formel = await feldMitKuerzeln('y=\\frac{\\placeholder{}}{2}');
    formel.mf.selection = { ranges: [platzhalter(formel.mf)] };
    tippen(formel.mf, 'ab');
    expect(formel.mf.getValue('latex')).toBe('y=\\frac{ab}{2}');
    formel.feld.zerstoeren();
  });
});
