/** Code ausführen im Codeblock: Knopf nur mit Anbindung und passender Sprache, Mod+Enter, Ausgabe. */
import { Editor, type AnyExtension } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { bloeckePaket } from '../src/editor/erweiterungen/bloecke';
import { ausfuehrSprache } from '../src/editor/erweiterungen/bloecke/code/ausfuehren';
import type { CodeLauf, EditorKontext } from '../src/editor/vertrag';
import { TEXTE_BLOECKE } from '../src/texte/editor-bloecke';
import { kontext as grundKontext } from './bloecke-hilfe';

const T = TEXTE_BLOECKE.code;

function lauf(teil: Partial<CodeLauf> = {}): CodeLauf {
  return { ausgabe: '', hinweise: '', fehler: null, fehlerzeile: null, gekuerzt: false, zeitueberschreitung: false, laufzeitMs: 12, ...teil };
}

type Ausfuehren = NonNullable<EditorKontext['codeAusfuehren']>['ausfuehren'];

/** Kontext, dessen Anbindung sich zur Laufzeit an- und abschalten lässt (wie der Getter der Hülle). */
function kontextMit(ausfuehren: Ausfuehren, sprachen = ['python', 'javascript', 'php']) {
  const zustand = { an: true };
  const dienst = { sprachen: () => sprachen, ausfuehren: vi.fn(ausfuehren) };
  const k: EditorKontext = {
    ...grundKontext,
    get codeAusfuehren() {
      return zustand.an ? dienst : undefined;
    },
  };
  return { kontext: k, zustand, dienst };
}

const editoren: Editor[] = [];
afterEach(() => {
  while (editoren.length) editoren.pop()!.destroy();
});

function editorMit(text: string, kontext: EditorKontext): Editor {
  const e = new Editor({
    element: document.createElement('div'),
    extensions: [StarterKit.configure({ codeBlock: false }), Markdown, ...bloeckePaket(kontext).erweiterungen] as AnyExtension[],
    content: text,
    contentType: 'markdown',
  });
  editoren.push(e);
  return e;
}

const knopf = (e: Editor) => e.view.dom.querySelector<HTMLButtonElement>('.kt-code-ausfuehren');
const ausgabe = (e: Editor) => e.view.dom.querySelector<HTMLElement>('.kt-code-ausgabe');

function inBlock(e: Editor, pos = 2): void {
  e.commands.setTextSelection(pos);
}

describe('Sprache für die Ausführung', () => {
  test('Kurzformen und Groß/klein werden zugeordnet', () => {
    const angebot = ['python', 'javascript', 'php'];
    expect(ausfuehrSprache('js', angebot)).toBe('javascript');
    expect(ausfuehrSprache('JavaScript', angebot)).toBe('javascript');
    expect(ausfuehrSprache('py', angebot)).toBe('python');
    expect(ausfuehrSprache('php', angebot)).toBe('php');
    expect(ausfuehrSprache('rust', angebot)).toBeNull();
    expect(ausfuehrSprache(null, angebot)).toBeNull();
    expect(ausfuehrSprache('py', ['php'])).toBeNull();
  });
});

describe('Knopf Ausführen', () => {
  test('ohne Anbindung ist nichts zu sehen', () => {
    const e = editorMit('```python\nprint(1)\n```', grundKontext);
    expect(knopf(e)).toBeNull();
    expect(e.view.dom.querySelectorAll('.kt-code-leiste .kt-symbolknopf').length).toBe(2);
    expect(ausgabe(e)).toBeNull();
  });

  test('nur bei bekannter Sprache, vorn in der Leiste', () => {
    const { kontext } = kontextMit(async () => lauf());
    const e = editorMit('```js\nconsole.log(1)\n```\n\n```rust\nfn main() {}\n```\n\n```\nohne\n```', kontext);
    const bloecke = [...e.view.dom.querySelectorAll('.kt-code')];
    expect(bloecke.map((b) => !!b.querySelector('.kt-code-ausfuehren'))).toEqual([true, false, false]);
    const leiste = bloecke[0].querySelector('.kt-code-leiste')!;
    expect(leiste.firstElementChild?.classList.contains('kt-code-ausfuehren')).toBe(true);
    expect(leiste.querySelector('.kt-code-ausfuehren i')?.classList.contains('fa-play')).toBe(true);
  });

  test('folgt der Anbindung beim Überfahren und bei der Sprache', () => {
    const { kontext, zustand } = kontextMit(async () => lauf());
    zustand.an = false;
    const e = editorMit('```py\nprint(1)\n```', kontext);
    const block = e.view.dom.querySelector('.kt-code')!;
    expect(knopf(e)).toBeNull();
    zustand.an = true;
    block.dispatchEvent(new Event('pointerenter'));
    expect(knopf(e)).not.toBeNull();
    e.commands.command(({ tr }) => {
      tr.setNodeMarkup(0, undefined, { language: 'ruby', info: '' });
      return true;
    });
    expect(knopf(e)).toBeNull();
  });

  test('leerer Block: Knopf gesperrt', () => {
    const { kontext } = kontextMit(async () => lauf());
    const e = editorMit('```php\n```', kontext);
    expect(knopf(e)?.disabled).toBe(true);
    expect(knopf(e)?.title).toBe(T.ausfuehrenLeer);
  });
});

describe('Ausführen und Ausgabe', () => {
  test('Klick führt aus, Ausgabe unter dem Block, nicht in der Datei', async () => {
    const { kontext, dienst } = kontextMit(async () => lauf({ ausgabe: 'Hallo\n', hinweise: 'Warnung: alt', laufzeitMs: 1234 }));
    const text = '```js\nconsole.log("Hallo")\n```';
    const e = editorMit(text, kontext);
    knopf(e)!.click();
    expect(dienst.ausfuehren).toHaveBeenCalledWith('javascript', 'console.log("Hallo")', expect.any(AbortSignal));
    await vi.waitFor(() => expect(ausgabe(e)?.querySelector('.kt-code-ausgabe-text')?.textContent).toBe('Hallo\n'));
    expect(ausgabe(e)!.querySelector('.kt-code-ausgabe-hinweise')?.textContent).toBe('Warnung: alt');
    expect(ausgabe(e)!.querySelector('.kt-code-ausgabe-status')?.textContent).toBe('1,23 s');
    expect(e.getMarkdown().trim()).toBe(text);
    expect(e.getText()).not.toContain('Hallo\n\nWarnung');
  });

  test('Mod+Enter im Block führt aus, sonst bleibt die Taste frei', async () => {
    const { kontext, dienst, zustand } = kontextMit(async () => lauf({ ausgabe: '1' }));
    const e = editorMit('```python\nprint(1)\n```\n\nText', kontext);
    inBlock(e);
    expect(e.commands.keyboardShortcut('Mod-Enter')).toBe(true);
    expect(dienst.ausfuehren).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(ausgabe(e)?.textContent).toContain('1'));
    // ohne Anbindung: Mod+Enter wie bisher (Block verlassen), kein Lauf
    zustand.an = false;
    inBlock(e);
    e.commands.keyboardShortcut('Mod-Enter');
    expect(dienst.ausfuehren).toHaveBeenCalledTimes(1);
  });

  test('Fehler mit Zeile springt in den Block', async () => {
    const { kontext } = kontextMit(async () => lauf({ fehler: "NameError: name 'x' is not defined", fehlerzeile: 2 }));
    const e = editorMit('```py\nprint(1)\nprint(x)\n```', kontext);
    knopf(e)!.click();
    await vi.waitFor(() => expect(ausgabe(e)?.querySelector('.kt-code-ausgabe-fehler')).not.toBeNull());
    const fehler = ausgabe(e)!.querySelector('.kt-code-ausgabe-fehler')!;
    expect(fehler.querySelector('pre')?.textContent).toContain('NameError');
    const zeile = fehler.querySelector<HTMLButtonElement>('.kt-code-ausgabe-zeile')!;
    expect(zeile.textContent).toBe(T.fehlerZeile(2));
    zeile.click();
    expect(e.state.selection.from).toBe(1 + 'print(1)\n'.length);
  });

  test('Zeitüberschreitung und zu viel Ausgabe als Hinweis, keine Ausgabe', async () => {
    let antwort = lauf({ zeitueberschreitung: true, fehler: 'Zeit überschritten: nach 10 s abgebrochen' });
    const { kontext } = kontextMit(async () => antwort);
    const e = editorMit('```py\nwhile True: pass\n```', kontext);
    knopf(e)!.click();
    await vi.waitFor(() => expect(ausgabe(e)?.querySelector('.kt-code-ausgabe-hinweis')?.textContent).toBe(T.zeitueberschreitung));
    expect(ausgabe(e)!.querySelector('.kt-code-ausgabe-fehler')).toBeNull();
    antwort = lauf({ gekuerzt: true, ausgabe: 'x'.repeat(10), fehler: 'Zu viel Ausgabe' });
    knopf(e)!.click();
    await vi.waitFor(() => expect(ausgabe(e)?.querySelector('.kt-code-ausgabe-hinweis')?.textContent).toBe(T.gekuerzt));
    antwort = lauf();
    knopf(e)!.click();
    await vi.waitFor(() => expect(ausgabe(e)?.querySelector('.kt-code-ausgabe-hinweis')?.textContent).toBe(T.keineAusgabe));
  });

  test('Meldung der Anbindung in Klartext', async () => {
    const { kontext } = kontextMit(async () => {
      throw new Error('MarkdownCraft darf die Sandbox noch nicht nutzen. MarkdownCraft in der CodeSandbox unter Sandbox für Apps freigeben.');
    });
    const e = editorMit('```php\n<?php echo 1;\n```', kontext);
    knopf(e)!.click();
    await vi.waitFor(() => expect(ausgabe(e)?.querySelector('.kt-code-ausgabe-fehler')?.textContent).toContain('Sandbox für Apps freigeben'));
  });

  test('Abbrechen während des Laufs, dann schließen', async () => {
    const { kontext } = kontextMit(
      (_s, _c, signal) =>
        new Promise<CodeLauf>((_ja, nein) => signal?.addEventListener('abort', () => nein(new DOMException('abgebrochen', 'AbortError')))),
    );
    const e = editorMit('```js\nwhile(true){}\n```', kontext);
    knopf(e)!.click();
    expect(ausgabe(e)?.classList.contains('laeuft')).toBe(true);
    expect(ausgabe(e)?.querySelector('.kt-code-ausgabe-status')?.textContent).toBe(T.laeuft);
    expect(knopf(e)?.querySelector('i')?.classList.contains('fa-stop')).toBe(true);
    // während des Laufs schluckt Mod+Enter, ein zweiter Lauf startet nicht
    inBlock(e);
    expect(e.commands.keyboardShortcut('Mod-Enter')).toBe(true);
    const abbrechen = [...ausgabe(e)!.querySelectorAll<HTMLButtonElement>('.kt-code-ausgabe-aktionen button')].find((b) => b.textContent === T.abbrechen)!;
    abbrechen.click();
    await vi.waitFor(() => expect(ausgabe(e)?.querySelector('.kt-code-ausgabe-hinweis')?.textContent).toBe(T.abgebrochen));
    expect(knopf(e)?.querySelector('i')?.classList.contains('fa-play')).toBe(true);
    ausgabe(e)!.querySelector<HTMLButtonElement>(`.kt-code-ausgabe-aktionen [aria-label="${T.ausgabeSchliessen}"]`)!.click();
    expect(ausgabe(e)).toBeNull();
  });

  test('Knopf in der Leiste bricht einen Lauf ab', async () => {
    const { kontext } = kontextMit(
      (_s, _c, signal) =>
        new Promise<CodeLauf>((_ja, nein) => signal?.addEventListener('abort', () => nein(new DOMException('abgebrochen', 'AbortError')))),
    );
    const e = editorMit('```py\nimport time\n```', kontext);
    knopf(e)!.click();
    expect(knopf(e)?.title).toBe(T.abbrechen);
    knopf(e)!.click();
    await vi.waitFor(() => expect(ausgabe(e)?.querySelector('.kt-code-ausgabe-hinweis')?.textContent).toBe(T.abgebrochen));
  });
});

describe('Ausgabefenster', () => {
  const aktion = (e: Editor, titel: string) =>
    ausgabe(e)!.querySelector<HTMLButtonElement>(`.kt-code-ausgabe-aktionen [aria-label="${titel}"]`);

  test('Ausgabe als Textblock unter den Code übernehmen, landet in der Datei', async () => {
    const { kontext } = kontextMit(async () => lauf({ ausgabe: '1\n2\n3\n' }));
    const e = editorMit('```py\nfor i in (1, 2, 3): print(i)\n```\n\nDanach', kontext);
    knopf(e)!.click();
    await vi.waitFor(() => expect(aktion(e, T.ausgabeUebernehmen)).not.toBeNull());
    aktion(e, T.ausgabeUebernehmen)!.click();
    expect(e.getMarkdown().trim()).toBe('```py\nfor i in (1, 2, 3): print(i)\n```\n\n```text\n1\n2\n3\n```\n\nDanach');
    expect(e.state.selection.$from.parent.textContent).toBe('1\n2\n3');
  });

  test('Kopieren legt nur die Ausgabe in die Zwischenablage und zeigt den Haken', async () => {
    const schreiben = vi.fn(async (_text: string) => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: schreiben }, configurable: true });
    try {
      const { kontext } = kontextMit(async () => lauf({ ausgabe: 'Ergebnis 42\n', hinweise: 'Warnung' }));
      const e = editorMit('```py\nprint("Ergebnis", 42)\n```', kontext);
      knopf(e)!.click();
      await vi.waitFor(() => expect(aktion(e, T.ausgabeKopieren)).not.toBeNull());
      aktion(e, T.ausgabeKopieren)!.click();
      await vi.waitFor(() => expect(schreiben).toHaveBeenCalledWith('Ergebnis 42\n'));
      await vi.waitFor(() => expect(ausgabe(e)!.querySelector('.kt-code-ausgabe-kopieren i')?.classList.contains('fa-check')).toBe(true));
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  test('Einklappen lässt den Kopf mit der Zeilenzahl stehen, Aufklappen zeigt wieder alles', async () => {
    const { kontext } = kontextMit(async () => lauf({ ausgabe: 'a\nb\n', hinweise: 'c' }));
    const e = editorMit('```js\nconsole.log(1)\n```', kontext);
    knopf(e)!.click();
    await vi.waitFor(() => expect(aktion(e, T.ausgabeEinklappen)).not.toBeNull());
    expect(ausgabe(e)!.querySelector('.kt-code-ausgabe-umfang')?.textContent).toBe(T.ausgabeZeilen(3));
    aktion(e, T.ausgabeEinklappen)!.click();
    expect(ausgabe(e)!.classList.contains('eingeklappt')).toBe(true);
    expect(aktion(e, T.ausgabeAufklappen)?.getAttribute('aria-expanded')).toBe('false');
    // Ein neuer Lauf behält die Wahl
    knopf(e)!.click();
    await vi.waitFor(() => expect(ausgabe(e)!.classList.contains('laeuft')).toBe(false));
    expect(ausgabe(e)!.classList.contains('eingeklappt')).toBe(true);
    aktion(e, T.ausgabeAufklappen)!.click();
    expect(ausgabe(e)!.classList.contains('eingeklappt')).toBe(false);
  });

  test('ohne Ausgabe kein Kopieren und Übernehmen; beim Lesen kein Übernehmen', async () => {
    const { kontext } = kontextMit(async () => lauf({ ausgabe: 'x\n' }));
    const leer = editorMit('```js\n1\n```', kontextMit(async () => lauf()).kontext);
    knopf(leer)!.click();
    await vi.waitFor(() => expect(aktion(leer, T.ausgabeSchliessen)).not.toBeNull());
    expect(aktion(leer, T.ausgabeKopieren)).toBeNull();
    expect(aktion(leer, T.ausgabeUebernehmen)).toBeNull();
    const lesen = editorMit('```js\nconsole.log("x")\n```', kontext);
    lesen.setEditable(false);
    knopf(lesen)!.click();
    await vi.waitFor(() => expect(aktion(lesen, T.ausgabeKopieren)).not.toBeNull());
    expect(aktion(lesen, T.ausgabeUebernehmen)).toBeNull();
  });
});
