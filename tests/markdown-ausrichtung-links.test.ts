/**
 * Ausrichtung als HTML-Absatz, Wiki-Links als einzige Schreibweise für Seitenlinks, Darstellung der Links und
 * `blockAlsMarkdown`: Rundlauf der neuen Formen.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { erstelleEditor } from '../src/editor';
import type { EditorKontext, MarkdownCraftEditor } from '../src/editor/vertrag';
import type { LinkZiel } from '../src/kern/vertrag';

function testKontext(aufloesen?: (ziel: string) => LinkZiel): EditorKontext {
  return {
    seitenPfad: () => 'Seite.md',
    anhangSpeichern: async () => 'assets/datei',
    anhangSchreiben: async () => {},
    anhangLesen: async () => null,
    anzeigeUrl: async (v) => v,
    seitenSuchen: () => [],
    linkAufSeite: (pfad, anker) => (anker ? `${pfad}#${anker}` : pfad),
    linkOeffnen: vi.fn(),
    seiteAnlegen: async () => null,
    unterseiten: () => [],
    melden: vi.fn(),
    dunkel: () => false,
    zeichnungQuelle: () => '',
    linkAufloesen: aufloesen,
  };
}

const offen: MarkdownCraftEditor[] = [];
afterEach(() => offen.splice(0).forEach((e) => e.zerstoeren()));

function editor(markdown: string, kontext = testKontext()) {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const e = erstelleEditor(ziel, markdown, kontext);
  offen.push(e);
  return { e, ziel };
}

/** Schreibt neu (ohne Rückgriff auf Originaltexte) und liest wieder ein. */
function neuGeschrieben(e: MarkdownCraftEditor): string {
  e.tiptap.view.dispatch(e.tiptap.state.tr.insertText('', 1));
  const kopie = editor('').e;
  kopie.tiptap.commands.setContent(e.tiptap.getJSON());
  return kopie.markdown();
}

describe('Ausrichtung', () => {
  it('liest die ältere Hülle <div align> mit Markdown darin und schreibt unverändert byte-genau zurück', () => {
    const text =
      '<div align="center">\n\nText **fett**, *kursiv*, `c`, [Link](https://x.de "T") und [[Seite|Text]]  \nZeile\n\n</div>\n\n<div align="right">\n\n## Titel\n\n</div>\n\n<div align="justify">\n\nBlock\n\n</div>\n';
    const { e } = editor(text);
    const knoten = (e.tiptap.getJSON().content ?? []).map((k) => [k.type, k.attrs?.textAlign, k.attrs?.level]);
    expect(knoten).toEqual([
      ['paragraph', 'center', undefined],
      ['heading', 'right', 2],
      ['paragraph', 'justify', undefined],
    ]);
    expect(e.markdown()).toBe(text);
    expect(e.gliederung()).toMatchObject([{ ebene: 2, text: 'Titel' }]);
  });

  it('Rundlauf der eigenen Schreibweise: der Inhalt bleibt Markdown, nichts geht verloren', () => {
    const inhalt =
      'Text **fett** ~~weg~~ <!-- kt:u -->u<!-- /kt:u --> ==m== ==b==<!-- kt:mark blau --> <!-- kt:farbe rot -->r<!-- /kt:farbe --> x^2^ H~2~O $a^2$ **FERTIG**<!-- kt:status gruen --> [[Seite#Anker|Ziel]] und 1 < 2';
    const { e } = editor(`${inhalt}\n`);
    const vorher = e.tiptap.getJSON().content?.[0].content;
    e.tiptap.commands.setTextSelection(1);
    expect(e.tiptap.commands.setTextAlign('center')).toBe(true);
    const md = e.markdown();
    expect(md).toBe(`<!-- kt:mitte -->\n${inhalt}\n`);
    const zurueck = editor(md).e;
    expect(zurueck.tiptap.getJSON()).toEqual(e.tiptap.getJSON());
    expect(zurueck.tiptap.getJSON().content?.[0].content).toEqual(vorher);
    expect(neuGeschrieben(zurueck)).toBe(md);
  });

  it('Überschriften: Ebene bleibt, links ist Markdown, zurücksetzen gibt Markdown', () => {
    const { e } = editor('## Titel *schräg*\n\nText\n');
    e.tiptap.commands.setTextSelection(2);
    e.tiptap.commands.setTextAlign('right');
    expect(e.markdown()).toBe('<!-- kt:rechts -->\n## Titel *schräg*\n\nText\n');
    e.tiptap.commands.setTextAlign('left');
    expect(e.tiptap.getJSON().content?.[0].attrs?.textAlign).toBeNull();
    expect(e.markdown()).toBe('## Titel *schräg*\n\nText\n');
    e.tiptap.commands.setTextAlign('justify');
    e.tiptap.commands.unsetTextAlign();
    expect(e.markdown()).toBe('## Titel *schräg*\n\nText\n');
  });

  it('in Zitat, Hinweisbox und Aufklapper; nicht in Tabellenzellen und Listenpunkten', () => {
    for (const text of ['> zitat\n', '> [!note]\n> hinweis\n', ':::details T\n\ninnen\n\n:::\n']) {
      const { e } = editor(text);
      e.tiptap.commands.selectAll();
      expect(e.tiptap.commands.setTextAlign('right')).toBe(true);
      const zurueck = editor(e.markdown()).e;
      expect(zurueck.tiptap.getJSON()).toEqual(editor(e.markdown()).e.tiptap.getJSON());
      expect(JSON.stringify(zurueck.tiptap.getJSON())).toContain('"textAlign":"right"');
      expect(zurueck.markdown()).toBe(e.markdown());
    }
    for (const text of ['| a | b |\n|---|---|\n| x | y |\n', '- eins\n- zwei\n', '- [ ] Aufgabe\n']) {
      const { e } = editor(text);
      e.tiptap.commands.setTextSelection(4);
      expect(e.tiptap.can().setTextAlign('center')).toBe(false);
      expect(e.tiptap.commands.setTextAlign('center')).toBe(false);
      expect(e.markdown()).toBe(text);
    }
  });

  it('eine Ausrichtung im Listenpunkt (etwa aus eingefügtem HTML) bricht die Liste nicht', () => {
    const { e } = editor('');
    e.tiptap.commands.setContent('<ul><li><p style="text-align: center">eins</p></li></ul>');
    expect(e.markdown()).toBe('- eins\n');
  });

  it('Fremdes bleibt wörtlich: <p align> als Rohblock, eine Hülle um mehrere Blöcke als HTML', () => {
    const text = '<p align="center"><img src="logo.png" onerror="alert(1)"></p>\n\n<div align="center">\n\nEins\n\nZwei\n\n</div>\n';
    const { e } = editor(text);
    expect((e.tiptap.getJSON().content ?? []).some((k) => k.attrs?.textAlign)).toBe(false);
    expect(e.markdown()).toBe(text);
  });

  it('vergibt keine Tastenkürzel', () => {
    const { e } = editor('Text\n');
    const erweiterung = e.tiptap.extensionManager.extensions.find((x) => x.name === 'textAlign')!;
    const kuerzel = (erweiterung.config.addKeyboardShortcuts as (() => Record<string, unknown>) | undefined)?.call({});
    expect(Object.keys(kuerzel ?? {})).toEqual([]);
    e.tiptap.commands.setTextSelection(1);
    for (const mod of [{ ctrlKey: true }, { metaKey: true }]) {
      e.tiptap.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'E', shiftKey: true, bubbles: true, cancelable: true, ...mod }));
    }
    expect(e.tiptap.getJSON().content?.[0].attrs?.textAlign).toBeNull();
  });
});

describe('Wiki-Links', () => {
  it('Seitenlinks entstehen als [[Ziel]] bzw. [[Ziel|Text]], maskiert, wo nötig', () => {
    const { e } = editor('Vor\n');
    e.tiptap.commands.setTextSelection(4);
    e.tiptap.commands.setSeitenLink('Projekt [A]');
    e.tiptap.commands.insertContent(' und ');
    e.tiptap.commands.setSeitenLink('Plan#Ziele', 'die Ziele');
    expect(e.markdown()).toBe('Vor[[Projekt \\[A\\]]] und [[Plan#Ziele|die Ziele]]\n');
    expect(neuGeschrieben(editor(e.markdown()).e)).toBe(e.markdown());
  });

  it('markierter Text wird zum Wiki-Link mit eigenem Text', () => {
    const { e } = editor('Hier klicken\n');
    e.tiptap.commands.setTextSelection({ from: 1, to: 5 });
    e.tiptap.commands.setSeitenLink('Start');
    expect(e.markdown()).toBe('[[Start|Hier]] klicken\n');
  });

  it('Auszeichnung über einen Teil mit Leerraum am Rand: der Leerraum steht außerhalb der Klammern', () => {
    const { e } = editor('[[Ziel|fett und nicht]]\n');
    e.tiptap.commands.setTextSelection({ from: 1, to: 6 });
    e.tiptap.commands.setBold();
    expect(e.markdown()).toBe('**[[Ziel|fett]]** [[Ziel|und nicht]]\n');
    expect(neuGeschrieben(editor(e.markdown()).e)).toBe(e.markdown());
  });

  it('relative Markdown-Links bleiben, wie sie sind', () => {
    const text = '[Text](../Seite.md#anker) und [[Seite]]\n';
    const { e } = editor(text);
    e.tiptap.commands.insertContentAt(1, 'X');
    expect(e.markdown()).toBe('[XText](../Seite.md#anker) und [[Seite]]\n');
  });
});

describe('Link-Darstellung', () => {
  const aufloesen = (ziel: string): LinkZiel =>
    ziel === 'Fehlt' ? { art: 'fehlt', ziel } : ziel === 'Handbuch' ? { art: 'extern', adresse: 'https://hilfe.beispiel.de/a', ueber: { name: 'Handbuch', mappe: '' } } : { art: 'seite', pfad: `${ziel}.md` };

  it('intern, extern mit Pfeil und Domain, fehlend gestrichelt', () => {
    const { ziel } = editor('[[Da]] [[Fehlt]] [x](https://www.beispiel.de/p) [[Handbuch]] [t](https://y.de "Eigener")\n', testKontext(aufloesen));
    const links = [...ziel.querySelectorAll('a')];
    expect(links.every((a) => a.classList.contains('kt-link'))).toBe(true);
    expect(links[0].querySelector('.kt-link-fehlt')).toBeNull();
    expect(links[1].querySelector('.kt-link-fehlt')).not.toBeNull();
    expect(ziel.querySelectorAll('.kt-link-pfeil')).toHaveLength(3);
    expect(links[2].querySelector('[title]')?.getAttribute('title')).toBe('www.beispiel.de');
    expect(links[3].querySelector('[title]')?.getAttribute('title')).toBe('hilfe.beispiel.de');
    expect(links[4].getAttribute('title')).toBe('Eigener');
  });

  it('Mod-Klick öffnet ein Begriffsziel extern', () => {
    const kontext = testKontext(aufloesen);
    const { ziel } = editor('[[Handbuch]]\n', kontext);
    ziel.querySelector('a')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true, metaKey: true }));
    expect(kontext.linkOeffnen).toHaveBeenCalledWith('https://hilfe.beispiel.de/a');
  });
});

describe('blockAlsMarkdown', () => {
  it('liefert den Block wie in der Datei, geänderte Blöcke neu geschrieben', () => {
    const { e } = editor('# Titel\n\n- a\n-   b\n\nText *x*\n');
    expect(e.blockAlsMarkdown?.(1)).toBe('# Titel');
    expect(e.blockAlsMarkdown?.(12)).toBe('- a\n-   b');
    const letzte = e.tiptap.state.doc.content.size - e.tiptap.state.doc.lastChild!.nodeSize;
    e.tiptap.commands.insertContentAt(letzte + 1, 'Neu: ');
    expect(e.blockAlsMarkdown?.(letzte + 3)).toBe('Neu: Text *x*');
  });
});
