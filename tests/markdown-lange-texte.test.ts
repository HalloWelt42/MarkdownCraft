/**
 * Lange Texte: Was beim Öffnen und Tippen nur noch einmal oder nur im geänderten Stück rechnet, ergibt
 * dasselbe wie die volle Rechnung, und der Aufwand wächst nicht mehr mit dem Quadrat der Länge.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { Lexer, type Token } from 'marked';
import { EditorState } from '@tiptap/pm/state';
import type { DecorationSet } from '@tiptap/pm/view';
import { erstelleEditor } from '../src/editor';
import { findeHinweisbox } from '../src/editor/erweiterungen/basis/hinweisbox';
import { aufgabenAusschnitt } from '../src/editor/erweiterungen/basis/listen';
import type { EditorKontext, MarkdownCraftEditor } from '../src/editor/vertrag';
import { klappUmschalten } from '../src/editor/erweiterungen/basis/klappen';
import { zerlegeText } from '../src/markdown/textform';
import { vorspannFinden } from '../src/markdown/vorspann';

const kontext = {
  seitenPfad: () => 'Seite.md',
  anhangSpeichern: async () => 'assets/datei',
  anhangSchreiben: async () => {},
  anhangLesen: async () => null,
  anzeigeUrl: async (v: string) => v,
  seitenSuchen: () => [],
  linkAufSeite: (pfad: string) => pfad,
  linkOeffnen: () => {},
  seiteAnlegen: async () => null,
  unterseiten: () => [],
  melden: () => {},
  dunkel: () => false,
  zeichnungQuelle: () => '',
} as unknown as EditorKontext;

const offen: MarkdownCraftEditor[] = [];
afterEach(() => offen.splice(0).forEach((e) => e.zerstoeren()));
function editor(markdown: string): MarkdownCraftEditor {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const e = erstelleEditor(ziel, markdown, kontext);
  offen.push(e);
  return e;
}

/** Zufall mit festem Anfang, damit ein Fehler wiederkommt. */
function zufall(saat: number): (bis: number) => number {
  let x = saat;
  return (bis) => {
    x = (x * 1103515245 + 12345) & 0x7fffffff;
    return Math.floor((x / 0x7fffffff) * bis) % bis;
  };
}

const STUECKE = [
  'Ein Absatz mit **fett**.', 'Zeile eins\nZeile zwei', '# Titel', '## Titel ##', 'Setext\n===', '---', '> Zitat\n> weiter', '> [!note] Titel\n> Inhalt',
  '> [!info]\n>     Einzug', '> [!tip] x\nfaul', '- a\n- b', '- [ ] offen\n- [x] fertig\n  - [ ] innen\n\n  mehr', '- [ ] a\n\n- [ ] b\nkein Punkt', '  - [ ] eingerückt',
  '- [ ]', '1. eins\n2. zwei', '<!-- -->', '| a | b |\n| --- | --- |\n| 1 | 2 |', 'Text\n| a |\n| - |', '```js\n- [ ] kein\n:::details\n```', '~~~\noffen',
  ':::details Titel\n\nInnen\n\n:::', ':::details ohne Ende', 'Absatz\n:::details T\n\nx\n\n:::', '::::spalten gleich\n\n:::spalte\n\nA\n\n:::\n\n:::spalte\n\nB\n\n:::\n\n::::',
  '<details open>\n<summary>T</summary>\n\nx\n\n</details>', 'Text\n<details>\n<summary>T</summary>\n\ny\n\n</details>', '<div class="kt-spalten" data-layout="gleich">\n</div>',
  'Vorher\n<div class="kt-spalten">\nrest', '<div align="center">\n\nMitte\n\n</div>', '<!-- kt:mitte -->\nMitte', 'Vor\n<!-- kt:rechts -->\nRechts', '<!-- kt:unterseiten -->\n- [[A]]\n<!-- /kt:unterseiten -->',
  '<!-- kt:unterseiten -->\nohne Ende', 'a\n<!-- kt:unterseiten -->\nb\n<!-- /kt:unterseiten -->', '<table class="kt-tabelle"><tr><td>x</td></tr></table>', 'Text\n<table>\n<tr><td>y</td></tr>\n</table>',
  '$$\nx^2\n$$', '![Bild](b.png)', '[^1]: Fußnote', '[ref]: https://example.org', '    Code', '<!-- kt:seitenumbruch -->', '[TOC]', '\u2028- [ ] x\u2028y', '\tTab', '   ',
];
const FUGEN = ['\n\n', '\n\n', '\n\n', '\n', '\n\n\n', '\n  \n', '\n\t\n'];

function mischung(saat: number, anzahl: number): string {
  const w = zufall(saat);
  let text = '';
  for (let i = 0; i < anzahl; i++) text += STUECKE[w(STUECKE.length)] + FUGEN[w(FUGEN.length)];
  return text;
}

const form = (tokens: Token[]) => tokens.map((t) => [t.type, t.raw]);

describe('Zerlegen in Blöcke', () => {
  it('mit gemerkter Vorwärtssuche dasselbe wie ohne', () => {
    const e = editor('x');
    const marked = (e.tiptap.markdown as unknown as { markedInstance: { defaults: object; Lexer: new (o: object) => Lexer } }).markedInstance;
    for (let saat = 1; saat <= 400; saat++) {
      const text = mischung(saat, 14);
      // Der Lexer von marked selbst kennt keine Leseläufe: Jede Suche läuft dort neu.
      expect(form(new marked.Lexer(marked.defaults).lex(text)), `Saat ${saat}`).toEqual(form(new Lexer(marked.defaults).lex(text)));
    }
  });

  it('jede Datei kommt Zeichen für Zeichen zurück', () => {
    for (let saat = 1000; saat < 1060; saat++) {
      const text = mischung(saat, 10);
      expect(editor(text).markdown(), `Saat ${saat}`).toBe(text);
    }
    // 60 Editoren nacheinander: auf einem ausgelasteten Rechner länger als die üblichen fünf Sekunden.
  }, 30_000);

  it('liest je Block nur seine Umgebung, nicht den Rest der Datei', () => {
    const e = editor('x');
    const marked = (e.tiptap.markdown as unknown as { markedInstance: { defaults: object; Lexer: new (o: object) => Lexer } }).markedInstance;
    const dauer = (absaetze: number) => {
      const text = 'Ein Absatz mit etwas Text darin.\n\n'.repeat(absaetze);
      let beste = Infinity;
      for (let i = 0; i < 3; i++) {
        const t = performance.now();
        new marked.Lexer(marked.defaults).blockTokens(text);
        beste = Math.min(beste, performance.now() - t);
      }
      return beste;
    };
    dauer(500);
    // Achtmal so lang: linear etwa 8, mit der Suche bis ans Ende der Datei etwa 64.
    expect(dauer(16000) / dauer(2000)).toBeLessThan(30);
  });
});

describe('Leser am Blockanfang', () => {
  it('Aufgabenliste: der Ausschnitt reicht bis zur ersten Zeile, die sie beendet', () => {
    expect(aufgabenAusschnitt('Text\n- [ ] a')).toBeNull();
    expect(aufgabenAusschnitt('- [ ] a\n  mehr\n\n- [x] b\n\nText\nweiter\n')).toBe('- [ ] a\n  mehr\n\n- [x] b\n\nText\n');
    expect(aufgabenAusschnitt('- [ ] a\n- [ ] b')).toBe('- [ ] a\n- [ ] b');
  });

  it('Hinweisbox: Ende am Dateiende, vor einer Leerzeile und mit fauler Fortsetzung', () => {
    expect(findeHinweisbox('> [!note] T\n> a')?.raw).toBe('> [!note] T\n> a');
    expect(findeHinweisbox('> [!note] T\n> a\n')?.raw).toBe('> [!note] T\n> a\n');
    expect(findeHinweisbox('> [!note] T\n> a\n\nx')).toMatchObject({ raw: '> [!note] T\n> a\n', inhalt: 'a' });
    expect(findeHinweisbox('> [!note] T\n> a\nx')).toBeNull();
    expect(findeHinweisbox('')).toBeNull();
    expect(findeHinweisbox('Text\n> [!note]')).toBeNull();
  });

  it('Text ohne Wagenrücklauf und ohne Vorspann geht den kurzen Weg', () => {
    expect(zerlegeText('a\nb')).toMatchObject({ bom: false, zeilenende: '\n', original: 'a\nb', einheitlich: 'a\nb' });
    expect(zerlegeText('\uFEFFa\r\nb')).toMatchObject({ bom: true, zeilenende: '\r\n', einheitlich: 'a\nb' });
    expect(vorspannFinden('Text\n---\na: b\n---\n')).toBeNull();
    expect(vorspannFinden('\uFEFF---\r\na: b\r\n---\r\nx')).toMatchObject({ start: 1, text: '---\r\na: b\r\n---\r\n' });
  });
});

describe('Dekorationen im geänderten Stück', () => {
  /** Alle Dekorationen der Plugins, die nachführen, als vergleichbare Liste. */
  function bild(state: EditorState): string[] {
    const zeilen: string[] = [];
    for (const plugin of state.plugins) {
      const schluessel = (plugin as unknown as { key: string }).key;
      if (!/^kt(Anker|LinkDarstellung|Klappen)\$/.test(schluessel)) continue;
      const menge = plugin.props.decorations?.call(plugin, state) as DecorationSet;
      for (const d of menge.find()) {
        const art = (d as unknown as { type: { attrs?: object } }).type;
        zeilen.push(`${schluessel} ${d.from}-${d.to} ${JSON.stringify(art.attrs ?? null)} ${JSON.stringify(d.spec)}`);
      }
    }
    return zeilen.sort();
  }

  const TEXT = ['# A', 'Text [x](https://example.org) und [[Seite]]', '## B', 'b', '## B', ':::details ## B\n\n### Innen\n\n[y](https://example.com)\n\n:::', '# C', '# D', '- [ ] a\n- [ ] b', '> [!note]\n> ## Box\n>\n> t', 'Ende'].join('\n\n');

  it('nach zufälligen Änderungen dasselbe wie frisch gebaut', () => {
    for (let saat = 1; saat <= 12; saat++) {
      const { tiptap } = editor(TEXT);
      const w = zufall(saat);
      for (let schritt = 0; schritt < 25; schritt++) {
        const { state, view } = tiptap;
        const n = state.doc.childCount;
        const i = w(n);
        let pos = 0;
        for (let k = 0; k < i; k++) pos += state.doc.child(k).nodeSize;
        const block = state.doc.child(i);
        const art = w(8);
        const schema = state.schema;
        if (art === 0) view.dispatch(state.tr.insertText('neu ', Math.min(pos + 1, state.doc.content.size)));
        else if (art === 1 && n > 2) view.dispatch(state.tr.delete(pos, pos + block.nodeSize));
        else if (art === 2) view.dispatch(state.tr.insert(pos, schema.nodes.heading.create({ level: 1 + w(3) }, schema.text(['A', 'B', 'Neu'][w(3)]))));
        else if (art === 3 && block.type.name === 'paragraph' && block.content.size) view.dispatch(state.tr.addMark(pos + 1, pos + 1 + Math.min(3, block.content.size), schema.marks.link.create({ href: 'https://example.net' })));
        else if (art === 4 && block.type.name === 'heading') view.dispatch(state.tr.setNodeAttribute(pos, 'level', 1 + w(4)));
        else if (art === 5) tiptap.commands.undo();
        else if (art === 6 && block.type.name === 'heading' && w(3) === 0) klappUmschalten(view, pos);
        else view.dispatch(state.tr.insert(pos + block.nodeSize, block));
        const jetzt = tiptap.state;
        const frisch = EditorState.create({ doc: jetzt.doc, plugins: jetzt.plugins.filter((p) => /^kt(Anker|LinkDarstellung)\$/.test((p as unknown as { key: string }).key)) });
        const ohneKlappen = (zeilen: string[]) => zeilen.filter((z) => !z.startsWith('ktKlappen'));
        expect(ohneKlappen(bild(jetzt)), `Saat ${saat}, Schritt ${schritt}, Art ${art}`).toEqual(bild(frisch));
        // Klappen hängt auch am gemerkten Zustand: Vergleich nach einem vollen Neubau durch eine Aktion ohne Wirkung.
        const vorher = bild(jetzt).filter((z) => z.startsWith('ktKlappen'));
        const klapp = jetzt.plugins.find((p) => (p as unknown as { key: string }).key.startsWith('ktKlappen$'))!;
        const voll = jetzt.apply(jetzt.tr.setMeta(klapp, { art: 'setzen', pos: -1, zu: false }));
        expect(vorher, `Klappen: Saat ${saat}, Schritt ${schritt}, Art ${art}`).toEqual(bild(voll).filter((z) => z.startsWith('ktKlappen')));
      }
    }
  });
});
