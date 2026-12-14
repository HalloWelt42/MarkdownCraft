import { describe, expect, test } from 'vitest';
import { editorMit, formelFeld, formelFeldSetzen, formelFeldTaste, lesen, rundlauf } from './bloecke-hilfe';
import {
  blockFormelLesen, dollarMaskieren, FORMEL_SCHUTZ, Formelsuche, FormelLauf, textFormelLesen, textFormelStart,
} from '../src/integration/formel/pandoc';
import { TEXT_FORMEL_EINGABE } from '../src/editor/erweiterungen/bloecke/formel/knoten';

describe('Pandoc-Regel im Text', () => {
  test.each([
    ['$x$', 'x'],
    ['$a + b$ Rest', 'a + b'],
    ['$\\$5$', '\\$5'],
    ['$a\nb$', 'a\nb'],
  ])('%s ist eine Formel', (src, latex) => {
    expect(textFormelLesen(src)?.latex).toBe(latex);
  });

  test.each([
    ['$ x$'],
    ['$x $'],
    ['$20,000 und $30,000'],
    ['$x$5'],
    ['$a\n\nb$'],
    ['$'],
    ['$$'],
  ])('%s ist keine Formel', (src) => {
    expect(textFormelLesen(src)).toBeNull();
  });

  test('doppelte Dollar im Text', () => {
    expect(textFormelLesen('$$a$$ b')).toEqual({ raw: '$$a$$', latex: 'a', doppelt: true });
  });

  test('Start überspringt maskierte und unpassende Dollar', () => {
    expect(textFormelStart('5 $ und 10 $')).toBe(-1);
    expect(textFormelStart('Preis \\$x\\$ und $y$')).toBe(16);
  });

  test('Dollar maskieren für die Markdown-Brücke', () => {
    expect(dollarMaskieren('$x$ und 5 $')).toBe('\\$x$ und 5 $');
    expect(dollarMaskieren('kostet 5 $ und 6 $')).toBe('kostet 5 $ und 6 $');
  });

  test('`&#8288;` davor gehört nur hinter einer Formel und am Anfang vor `$$x$$` zur Formel', () => {
    const schutz = `${FORMEL_SCHUTZ}$x$`;
    expect(textFormelLesen(schutz)).toBeNull();
    expect(textFormelLesen(schutz, 'hinterFormel')?.raw).toBe(schutz);
    expect(textFormelLesen(schutz, 'amAnfang')).toBeNull();
    expect(textFormelLesen(`${FORMEL_SCHUTZ}$$x$$\nweiter`, 'amAnfang')?.latex).toBe('x');
    expect(textFormelLesen(`${FORMEL_SCHUTZ}$$x$$ und`, 'amAnfang')).toBeNull();
  });

  test('Leerzeilen, auch ineinander, beenden die Formel', () => {
    expect(textFormelLesen('$a\n\n\nb$')).toBeNull();
    expect(textFormelLesen('$$a\n \n b$$')).toBeNull();
    expect(textFormelLesen('$a\nb$\n\nc')?.latex).toBe('a\nb');
  });

  test('maskierte `$` der Suche gelten, als stünde ein Rückstrich davor', () => {
    const suche = new Formelsuche('$a $b$', new Set([3]));
    expect(suche.istMaskiert(3)).toBe(true);
    expect(suche.an(0)?.ende).toBe(6);
    expect(new Formelsuche('$$x$', new Set([1])).an(0)?.ende).toBe(4);
  });

  test('im Lauf gilt der zuletzt gefundene Anfang weiter, solange er im Rest liegt', () => {
    for (const text of ['a $ b $ c $x$ d', 'a\\$x$ und $y$', '\\\\$x$ $$a$$\\$$b$ c', `$x$${FORMEL_SCHUTZ}$y$ a${FORMEL_SCHUTZ}$z$`]) {
      const lauf = new FormelLauf(text);
      for (let i = 0; i < text.length; i++) expect(lauf.start(i), text.slice(i)).toBe(textFormelStart(text.slice(i)));
    }
  });

  test('ein Lauf liest jeden Rest wie allein, mit einer Suche über den ganzen Text', () => {
    const texte = ['$x$ a $y$ b', `$x$${FORMEL_SCHUTZ}$y$`, `${FORMEL_SCHUTZ}$$x$$\nweiter`, '$a\n\nb$ $c$', '\\$a$ $b $c$5 $d$', '$$a$$$$b$$'];
    for (const text of texte) {
      const lauf = new FormelLauf(text);
      for (let i = 0; i < text.length; i++) {
        for (const lage of ['sonst', 'hinterFormel', 'amAnfang'] as const) expect(lauf.lesen(i, lage), `${text.slice(i)} ${lage}`).toEqual(textFormelLesen(text.slice(i), lage));
      }
    }
  });

  test('ein Rest gehört zum Lauf, wenn er ein Ende seines Texts ist', () => {
    const lauf = new FormelLauf('a $x$ b');
    expect(lauf.stelle('$x$ b')).toBe(2);
    expect(lauf.stelle('')).toBe(7);
    expect(lauf.stelle('$y$ b')).toBeNull();
    expect(lauf.stelle('a $x$ b c')).toBeNull();
  });

  test('Lesen mit vielen Formeln wächst linear: viermal so lang dauert höchstens achtmal so lange', () => {
    // Je Formel eine Suche über den ganzen Rest (Leerzeilen, Schluss) machte es quadratisch.
    const dauer = (text: string) => {
      let beste = Number.POSITIVE_INFINITY;
      for (let k = 0; k < 3; k++) {
        const anfang = performance.now();
        const lauf = new FormelLauf(text);
        for (let i = 0; i < text.length; i++) if (text[i] === '$' || text[i] === '&') lauf.lesen(i, 'hinterFormel');
        beste = Math.min(beste, performance.now() - anfang);
      }
      return beste;
    };
    for (const muster of ['$x$ a\n', `$x$${FORMEL_SCHUTZ}`]) {
      dauer(muster.repeat(1000));
      const [klein, gross] = [dauer(muster.repeat(20_000)), dauer(muster.repeat(80_000))];
      expect(gross / klein, `${muster}: ${klein.toFixed(1)} ms, ${gross.toFixed(1)} ms`).toBeLessThan(8);
    }
  });
});

describe('Formelblock', () => {
  test('mehrzeilig, LaTeX wörtlich', () => {
    const fund = blockFormelLesen('$$\n  a &= b \\\\\n  c &= \\$d\n$$\nDanach');
    expect(fund).toEqual({ raw: '$$\n  a &= b \\\\\n  c &= \\$d\n$$\n', latex: '  a &= b \\\\\n  c &= \\$d', doppelt: true });
  });

  test('kompakt und über Zeilen', () => {
    expect(blockFormelLesen('$$x = 1$$')?.latex).toBe('x = 1');
    expect(blockFormelLesen('$$x\ny$$\n')?.latex).toBe('x\ny');
  });

  test('keine Leerzeile, kein Text nach dem Ende', () => {
    expect(blockFormelLesen('$$\na\n\nb\n$$')).toBeNull();
    expect(blockFormelLesen('$$x$$ weiter')).toBeNull();
    expect(blockFormelLesen('$$\nohne Ende')).toBeNull();
  });
});

describe('Formeln im Rundlauf', () => {
  test.each([
    'Text $x^2$ und 5 $ und 10 $.',
    'Inline $$\\sum_i x_i$$ abgesetzt.',
    '$$\n\\frac{a}{b}\n$$',
    '$$\n  a &= b \\\\\n  c &= d\n$$',
    'Davor\n$$\nx\n$$\nDanach',
    '- Liste $a_1$\n- zweite',
  ])('%s', (text) => {
    expect(rundlauf(text)).toBe(text);
  });

  test('kompakter Block wird normalisiert und bleibt dann stabil', () => {
    const einmal = rundlauf('$$x = 1$$');
    expect(einmal).toBe('$$\nx = 1\n$$');
    expect(rundlauf(einmal)).toBe(einmal);
  });

  test('Knoten und Attribute', () => {
    expect(lesen('$x$').content![0].content![0]).toEqual({ type: 'inlineMath', attrs: { latex: 'x', doppelt: false } });
    expect(lesen('$$\nx\n$$').content![0]).toEqual({ type: 'blockMath', attrs: { latex: 'x' } });
  });

  test('Dollar in Code bleibt Code', () => {
    const text = 'Code `$x$` hier';
    expect(lesen(text).content![0].content!.some((t) => t.type === 'inlineMath')).toBe(false);
    expect(rundlauf(text)).toBe(text);
  });
});

describe('Eingabe', () => {
  test('Eingaberegel nach Pandoc', () => {
    expect('Text $x^2$'.match(TEXT_FORMEL_EINGABE)?.[2]).toBe('x^2');
    expect('$a$'.match(TEXT_FORMEL_EINGABE)?.[2]).toBe('a');
    expect('5 $ und 10 $'.match(TEXT_FORMEL_EINGABE)).toBeNull();
    expect('\\$x$'.match(TEXT_FORMEL_EINGABE)).toBeNull();
    expect('$x $'.match(TEXT_FORMEL_EINGABE)).toBeNull();
  });

  test('Befehle fügen Formeln ein, leere Formeln im Text entfallen beim Schreiben', () => {
    const e = editorMit('Hallo');
    e.commands.setTextSelection(6);
    e.commands.formelEinfuegen('a^2');
    expect(e.getMarkdown()).toBe('Hallo$a^2$');
    e.commands.formelEinfuegen('');
    expect(e.getMarkdown()).toBe('Hallo$a^2$');
    e.destroy();
  });

  test('$$ und Enter erzeugt einen Formelblock', () => {
    const e = editorMit('$$');
    e.commands.setTextSelection(3);
    e.commands.keyboardShortcut('Enter');
    expect(e.getJSON().content![0].type).toBe('blockMath');
    expect(e.getMarkdown().trim()).toBe('$$\n$$');
    e.destroy();
  });
});

describe('Formel-Ansicht', () => {
  async function warten(): Promise<void> {
    for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
  }

  test('Klick öffnet das Feld, Enter übernimmt', async () => {
    const e = editorMit('Text $x$ hier');
    const formel = e.view.dom.querySelector<HTMLElement>('.kt-formel-text')!;
    formel.click();
    expect(formelFeld()!.state.doc.toString()).toBe('x');
    formelFeldSetzen('y^2');
    formelFeldTaste('Enter');
    expect(document.querySelector('.kt-formel-feld')).toBeNull();
    expect(e.getMarkdown()).toBe('Text $y^2$ hier');
    await warten();
    expect(formel.querySelector('.katex')).not.toBeNull();
    e.destroy();
  });

  test('leere Formel im Text wird beim Schließen entfernt', () => {
    const e = editorMit('Text $x$ hier');
    e.view.dom.querySelector<HTMLElement>('.kt-formel-text')!.click();
    formelFeldSetzen('');
    formelFeldTaste('Enter');
    expect(e.getMarkdown()).toBe('Text  hier');
    e.destroy();
  });

  test('Formelblock lässt sich löschen', () => {
    const e = editorMit('$$\nx\n$$\n\nDanach');
    e.view.dom.querySelector<HTMLElement>('.kt-formel-block')!.click();
    document.querySelector<HTMLButtonElement>('.kt-formel-fuss .kt-symbolknopf')!.click();
    expect(e.getMarkdown().trim()).toBe('Danach');
    e.destroy();
  });
});
