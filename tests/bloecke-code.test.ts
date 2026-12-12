import { describe, expect, test } from 'vitest';
import { editorMit, lesen, rundlauf, schreiben } from './bloecke-hilfe';
import { sprachId, sprachTitel, sprachen, spracheTrifft } from '../src/editor/erweiterungen/bloecke/code/sprachen';
import { zaunFuer, zaunInfo } from '../src/editor/erweiterungen/bloecke/gemeinsam/dom';
import { infoLesen, infoZeile } from '../src/editor/erweiterungen/bloecke/code/codeblock';

describe('Codeblöcke im Rundlauf', () => {
  test.each([
    '```js\nconst a = 1;\n```',
    '```js title="a.js" {1,3}\nconst a = 1;\n```',
    '```\nohne Sprache\n```',
    '````md\n```js\nx\n```\n````',
    '```python\n\n\ndef f():\n    pass\n\n```',
    '- Liste\n  ```sh\n  ls\n  ```',
    '```js wrap=off\nconst a = 1;\n```',
    '```js wrap=off title="a.js"\nconst a = 1;\n```',
    '```wrap=off\nohne Sprache\n```',
    '- Liste\n  ```sh wrap=off\n  ls\n  ```',
  ])('%s', (text) => {
    expect(rundlauf(text)).toBe(text);
  });

  test('Sprache und Rest der Infozeile', () => {
    expect(lesen('```ts {1}\nx\n```').content![0].attrs).toEqual({ language: 'ts', info: '{1}', umbruch: true });
  });

  test('Umbruch: Vorgabe an, auch ohne Angabe und für eingerückten Code', () => {
    expect(lesen('```js\nx\n```').content![0].attrs?.umbruch).toBe(true);
    expect(lesen('```\nx\n```').content![0].attrs?.umbruch).toBe(true);
    expect(lesen('    x').content![0].attrs?.umbruch).toBe(true);
    expect(lesen('```js wrap=off\nx\n```').content![0].attrs).toEqual({ language: 'js', info: '', umbruch: false });
  });

  test('Umbruch an jeder Stelle der Infozeile gelesen, geschrieben direkt hinter der Sprache', () => {
    expect(infoLesen('js title=x wrap=off {1}')).toEqual({ sprache: 'js', rest: 'title=x {1}', umbruch: false });
    expect(rundlauf('``` wrap=off\nx\n```')).toBe('```wrap=off\nx\n```');
    expect(infoLesen('wrap=off')).toEqual({ sprache: null, rest: '', umbruch: false });
    // Die Sprache ist das erste Wort (CommonMark, Diagramm, SVG): Steht der Umbruch vorn, hat der Block keine.
    expect(infoLesen('WRAP=OFF py')).toEqual({ sprache: null, rest: 'py', umbruch: false });
    expect(infoLesen('js wrap=on')).toEqual({ sprache: 'js', rest: '', umbruch: true });
    expect(infoLesen('js nowrap=off')).toEqual({ sprache: 'js', rest: 'nowrap=off', umbruch: true });
    expect(infoLesen('js title="a  b"')).toEqual({ sprache: 'js', rest: 'title="a  b"', umbruch: true });
    expect(infoZeile('js', 'title=x', false)).toBe('js wrap=off title=x');
    expect(infoZeile(null, '', false)).toBe('wrap=off');
    expect(infoZeile('js', 'title=x')).toBe('js title=x');
    expect(schreiben(lesen('- a\n\n  ```js title=x wrap=off\n  x\n  ```'))).toBe('- a\n  ```js wrap=off title=x\n  x\n  ```');
  });

  test('wrap=on entfällt beim Schreiben (Vorgabe)', () => {
    expect(schreiben(lesen('> ```js wrap=on\n> x\n> ```'))).toBe('> ```js\n> x\n> ```');
  });

  // Gegenprüfung: Jede Infozeile ergibt nach dem Schreiben beim nächsten Lesen denselben Block (gleicher
  // Knoten, gleiche Sprache, gleicher Umbruch), und zweites Schreiben ändert nichts mehr.
  test.each([
    'js wrap=off',
    'js wrap=on wrap=off',
    'js wrap=off wrap=on',
    'js wrap=off wrap=off',
    'js title="a  b" wrap=off {1,3}',
    'wrap=off js',
    'wrap=off mermaid',
    'wrap=off svg',
    'wrap=on',
    'c++ wrap=off',
    'objective-c wrap=off',
    '{r} wrap=off echo=FALSE',
    'js wrap=offen',
    'js wrap=off\twrap=on',
  ])('Infozeile %j ist nach einem Schreiben fest', (info) => {
    const erst = lesen(`\`\`\`${info}\nA --> B\n\`\`\``);
    const text = schreiben(erst);
    const wieder = lesen(text);
    expect(wieder).toEqual(erst);
    expect(schreiben(wieder)).toBe(text);
  });

  test.each([
    ['```js wrap=on wrap=off\nx\n```', true, '```js\nx\n```'],
    ['```js wrap=off wrap=off\nx\n```', false, '```js wrap=off\nx\n```'],
    ['```js wrap=off a wrap=on b\nx\n```', false, '```js wrap=off a b\nx\n```'],
  ])('mehrere Umbruch-Angaben: die erste gilt, geschrieben wird eine (%j)', (text, umbruch, geschrieben) => {
    expect(lesen(text).content![0].attrs?.umbruch).toBe(umbruch);
    expect(rundlauf(text)).toBe(geschrieben);
  });

  test('Diagramm und SVG lesen den Umbruch nicht und behalten ihn wörtlich; vorn bleibt der Block ein Codeblock', () => {
    for (const text of ['```mermaid wrap=off\nA-->B\n```', '```svg wrap=off\n<svg></svg>\n```', '```svg w=300 wrap=off\n<svg></svg>\n```']) {
      expect(lesen(text).content![0].type).not.toBe('codeBlock');
      expect(rundlauf(text)).toBe(text);
    }
    for (const text of ['```wrap=off mermaid\nA-->B\n```', '```wrap=off svg\n<svg></svg>\n```']) {
      expect(lesen(text).content![0].type).toBe('codeBlock');
      expect(rundlauf(text)).toBe(text);
      expect(lesen(rundlauf(text)).content![0].type).toBe('codeBlock');
    }
  });

  test('Tilden-Zaun und eingerückter Code werden zu Backtick-Zäunen', () => {
    expect(rundlauf('~~~py\nprint()\n~~~')).toBe('```py\nprint()\n```');
    expect(rundlauf('    eingerückt\n    code')).toBe('```\neingerückt\ncode\n```');
  });

  test('leerer Codeblock', () => {
    expect(rundlauf('```\n```')).toBe('```\n```');
  });

  test('Zaun wächst mit dem Inhalt', () => {
    expect(zaunFuer('a')).toBe('```');
    expect(zaunFuer('```\nx\n````')).toBe('`````');
    expect(zaunInfo('```js title=x\nabc')).toBe('js title=x');
    expect(zaunInfo('~~~~ py ')).toBe('py');
  });
});

describe('Sprachen', () => {
  test('Namen und Kurzformen', () => {
    expect(sprachTitel('js')).toBe('JavaScript');
    expect(sprachTitel('TypeScript')).toBe('TypeScript');
    expect(sprachTitel('brainfuck')).toBe('brainfuck');
    expect(sprachTitel(null)).toBeNull();
    expect(sprachId('py')).toBe('python');
  });

  test('Liste und Suche', () => {
    const alle = sprachen();
    expect(alle.length).toBeGreaterThan(30);
    expect(alle.find((s) => s.id === 'plaintext')).toBeUndefined();
    const python = alle.find((s) => s.id === 'python')!;
    expect(spracheTrifft(python, 'py')).toBe(true);
    expect(spracheTrifft(python, 'rust')).toBe(false);
  });
});

describe('Codeblock-Ansicht', () => {
  test('Leiste mit Sprache, Umbruch und Kopieren', () => {
    const e = editorMit('```js\nconst a = 1;\n```');
    const dom = e.view.dom.querySelector('.kt-code')!;
    expect(dom.querySelector('.kt-code-sprache')?.textContent).toBe('JavaScript');
    expect(dom.querySelectorAll('.kt-code-leiste .kt-symbolknopf').length).toBe(2);
    expect(dom.querySelector('code .hljs-keyword')?.textContent).toBe('const');
    e.destroy();
  });

  test('Knopf Zeilenumbruch: Vorgabe an, schaltet je Block aufs Rollen und steht in der Datei', () => {
    const e = editorMit('```js\nconst a = 1;\n```\n\n```py\nb = 2\n```');
    const erster = e.view.dom.querySelector<HTMLElement>('.kt-code')!;
    const knopf = (block: HTMLElement) => block.querySelectorAll<HTMLButtonElement>('.kt-code-leiste .kt-symbolknopf')[0];
    expect(erster.classList.contains('rollt')).toBe(false);
    expect(knopf(erster).classList.contains('aktiv')).toBe(true);
    expect(knopf(erster).getAttribute('aria-pressed')).toBe('true');

    knopf(erster).click();
    const [a, b] = [...e.view.dom.querySelectorAll<HTMLElement>('.kt-code')];
    expect(a.classList.contains('rollt')).toBe(true);
    expect(knopf(a).classList.contains('aktiv')).toBe(false);
    expect(knopf(a).getAttribute('aria-pressed')).toBe('false');
    expect(b.classList.contains('rollt')).toBe(false);
    expect(e.getMarkdown().trim()).toBe('```js wrap=off\nconst a = 1;\n```\n\n```py\nb = 2\n```');

    knopf(a).click();
    expect(e.view.dom.querySelector('.kt-code')!.classList.contains('rollt')).toBe(false);
    expect(e.getMarkdown().trim()).toBe('```js\nconst a = 1;\n```\n\n```py\nb = 2\n```');
    e.destroy();
  });

  test('Knopf wirkt auch bei mehreren Umbruch-Angaben in der Datei, und Rückgängig nimmt ihn zurück', () => {
    const e = editorMit('```js wrap=off wrap=off\nx\n```');
    const knopf = () => e.view.dom.querySelector<HTMLButtonElement>('.kt-code-leiste .kt-code-umbruch')!;
    expect(e.view.dom.querySelector('.kt-code')!.classList.contains('rollt')).toBe(true);
    knopf().click();
    expect(e.getMarkdown().trim()).toBe('```js\nx\n```');
    expect(lesen(e.getMarkdown()).content![0].attrs?.umbruch).toBe(true);
    e.commands.undo();
    expect(e.view.dom.querySelector('.kt-code')!.classList.contains('rollt')).toBe(true);
    expect(e.getMarkdown().trim()).toBe('```js wrap=off\nx\n```');
    e.destroy();
  });

  test('Geladener Block ohne Umbruch rollt; beim Lesen gilt er, umschalten geht nur beim Bearbeiten', () => {
    const e = editorMit('```js wrap=off\nconst a = 1;\n```');
    const block = e.view.dom.querySelector<HTMLElement>('.kt-code')!;
    expect(block.classList.contains('rollt')).toBe(true);
    e.setEditable(false);
    const knopf = block.querySelector<HTMLButtonElement>('.kt-code-leiste .kt-code-umbruch')!;
    knopf.click();
    expect(e.getMarkdown().trim()).toBe('```js wrap=off\nconst a = 1;\n```');
    e.destroy();
  });

  test('Ausschneiden und Einfügen über HTML behalten den Umbruch', () => {
    const e = editorMit('```js wrap=off\nx\n```');
    expect(e.getHTML()).toContain('data-umbruch="aus"');
    const neu = editorMit('');
    neu.commands.setContent(e.getHTML());
    expect(neu.getMarkdown().trim()).toBe('```js wrap=off\nx\n```');
    e.destroy();
    neu.destroy();
  });

  test('Sprachwahl mit Suche, auch Umwandeln in ein Diagramm', () => {
    const e = editorMit('```js\nA-->B\n```');
    const knopf = e.view.dom.querySelector<HTMLButtonElement>('.kt-code-sprache')!;
    knopf.click();
    const eingabe = document.querySelector<HTMLInputElement>('.kt-code-sprachwahl input')!;
    eingabe.value = 'rust';
    eingabe.dispatchEvent(new Event('input'));
    expect([...document.querySelectorAll('.kt-code-sprachliste button')].map((b) => b.textContent)).toEqual(['Rust']);
    eingabe.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(e.getMarkdown().trim()).toBe('```rust\nA-->B\n```');
    expect(document.querySelector('.kt-code-sprachwahl')).toBeNull();
    e.destroy();
  });
});
