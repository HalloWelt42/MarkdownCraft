/**
 * Die Fuge um einen geänderten Block bleibt, wie sie in der Datei steht, auch bei wiederholter Änderung.
 * Anlass: Hinter einer geänderten nummerierten Liste wuchsen die Leerzeilen vor einer Aufgabenliste (1, 3, 5). Dasselbe
 * galt für jeden Block vor einer Aufgabenliste, der die Leerzeilen dahinter nicht verbraucht (Absatz, Zitat, Hinweisbox,
 * Aufklapper); hinter einer Aufzählung mit `*` fiel der Zeilenwechsel sogar weg. Geprüft werden alle Paare benachbarter
 * Listenarten und andere Blöcke vor einer Aufgabenliste und nach einer nummerierten Liste, jeweils mit dem ersten oder
 * dem zweiten Block geändert, dreimal hintereinander: im selben Editor und jedes Mal neu geöffnet. Dazu jeder Block des
 * Prüfmaterials unter tests/korpus.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import anleitung from './korpus/Anleitung.md?raw';
import beispiel from './korpus/Beispiel.md?raw';
import { erstelleEditor } from '../src/editor';
import type { MarkdownCraftEditor } from '../src/editor/vertrag';
import { blockFuge } from '../src/markdown/blockfolge';
import { kontext } from './bloecke-hilfe';

const offen: MarkdownCraftEditor[] = [];
afterEach(() => offen.splice(0).forEach((e) => e.zerstoeren()));

function editor(markdown: string): MarkdownCraftEditor {
  const e = erstelleEditor(document.createElement('div'), markdown, kontext);
  offen.push(e);
  return e;
}

/** Stelle am Anfang des ersten Textblocks im Block `index` der obersten Ebene; -1, wenn er keinen hat. */
function textAnfang(e: MarkdownCraftEditor, index: number): number {
  let ziel = -1;
  e.tiptap.state.doc.forEach((block, anfang, i) => {
    if (i !== index) return;
    if (block.isTextblock) ziel = anfang + 1;
    block.descendants((k, pos) => {
      if (ziel < 0 && k.isTextblock) ziel = anfang + 1 + pos + 1;
      return ziel < 0;
    });
  });
  return ziel;
}

/** Schreibt `text` an den Anfang des ersten Textblocks im Block `index` der obersten Ebene. */
function amAnfangSchreiben(e: MarkdownCraftEditor, index: number, text: string): void {
  e.tiptap.view.dispatch(e.tiptap.state.tr.insertText(text, textAnfang(e, index)));
}

interface Block {
  name: string;
  /** Knotenart in Tiptap, für die Fuge aus blockfolge.ts. */
  typ: string;
  markdown: string;
  /** Was im Markdown vor dem ersten Zeichen des ersten Textblocks steht. */
  vorn: string;
  /** Schreibweise, in der MarkdownCraft den Block neu schreibt, falls sie abweicht (Listenzeichen `-`, Nummer mit Punkt). */
  neu?: string;
}

/**
 * Der Block nach `n` Änderungen: so viele `Z` am Anfang seines ersten Textblocks; geändert in der Schreibweise, in der
 * MarkdownCraft ihn neu schreibt.
 */
function geaendert(b: Block, n: number): string {
  if (!n) return b.markdown;
  const markdown = b.neu ?? b.markdown;
  const vorn = b.neu ? b.neu.slice(0, b.vorn.length) : b.vorn;
  return vorn + 'Z'.repeat(n) + markdown.slice(vorn.length);
}

const LISTEN: Block[] = [
  { name: 'Aufzählung', typ: 'bulletList', markdown: '- a\n- b', vorn: '- ' },
  { name: 'Aufzählung mit Stern', typ: 'bulletList', markdown: '* a\n* b', vorn: '* ', neu: '- a\n- b' },
  { name: 'nummerierte Liste', typ: 'orderedList', markdown: '1. a\n2. b', vorn: '1. ' },
  { name: 'nummerierte Liste mit Klammer', typ: 'orderedList', markdown: '1) a\n2) b', vorn: '1) ', neu: '1. a\n2. b' },
  { name: 'Aufgabenliste', typ: 'taskList', markdown: '- [ ] a\n- [x] b', vorn: '- [ ] ' },
];

const ANDERE: Block[] = [
  { name: 'Absatz', typ: 'paragraph', markdown: 'Text', vorn: '' },
  { name: 'Überschrift', typ: 'heading', markdown: '## Titel', vorn: '## ' },
  { name: 'Zitat', typ: 'blockquote', markdown: '> Zitat', vorn: '> ' },
  { name: 'Hinweisbox', typ: 'hinweisbox', markdown: '> [!info]\n> Text', vorn: '> [!info]\n> ' },
  { name: 'Aufklapper', typ: 'details', markdown: ':::details Titel\n\nInhalt\n\n:::', vorn: ':::details ' },
];

const AUFGABEN = LISTEN[4];
const NUMMERIERT = LISTEN[2];

/** Jede Liste vor jeder anderen Liste, dazu andere Blöcke vor einer Aufgabenliste und nach einer nummerierten Liste. */
const PAARE: [Block, Block][] = [
  ...LISTEN.flatMap((a) => LISTEN.filter((b) => b !== a).map((b): [Block, Block] => [a, b])),
  ...ANDERE.map((a): [Block, Block] => [a, AUFGABEN]),
  ...ANDERE.map((b): [Block, Block] => [NUMMERIERT, b]),
];

/** Datei aus zwei Blöcken, der erste `n1`-mal, der zweite `n2`-mal geändert, mit der Fuge, die MarkdownCraft schreibt. */
const datei = (a: Block, b: Block, n1 = 0, n2 = 0) => `${geaendert(a, n1)}${blockFuge(a.typ, b.typ)}${geaendert(b, n2)}\n`;

describe('Fuge um geänderte Blöcke', () => {
  // Je Paar und je Block ein Test: Alle in einem Test liefen unter Last über die Frist.
  for (const [a, b] of PAARE) {
    it(`${a.name} vor ${b.name}: liest sich als zwei Blöcke der erwarteten Art`, () => {
      const arten = (editor(datei(a, b)).tiptap.getJSON().content ?? []).map((k) => k.type);
      expect(arten.slice(0, 2)).toEqual([a.typ, b.typ]);
    });

    for (const index of [0, 1]) {
      const was = `${a.name} vor ${b.name}, ${index === 0 ? 'erster' : 'zweiter'} Block geändert`;
      const erwartet = (n: number) => (index === 0 ? datei(a, b, n, 0) : datei(a, b, 0, n));

      it(`${was}: dreimal im selben Editor`, () => {
        const e = editor(datei(a, b));
        for (let n = 1; n <= 3; n++) {
          amAnfangSchreiben(e, index, 'Z');
          expect(e.markdown(), `Änderung ${n}`).toBe(erwartet(n));
          e.alsGespeichertMarkieren();
        }
      });

      it(`${was}: dreimal neu geöffnet`, () => {
        let text = datei(a, b);
        for (let n = 1; n <= 3; n++) {
          const e = editor(text);
          amAnfangSchreiben(e, index, 'Z');
          text = e.markdown();
          expect(text, `Änderung ${n}`).toBe(erwartet(n));
        }
      });
    }
  }

  // Jeder Block mit Text im Prüfmaterial: Nach der ersten Änderung steht die Datei in ihrer Form; eine zweite Änderung
  // desselben Blocks (neu geöffnet) fügt nur das Zeichen hinzu, keine Fuge wächst. Leerzeichen innerhalb einer Zeile
  // zählen nicht, eine Tabelle richtet ihre Spalten am längeren Inhalt neu aus.
  const zeilenGleich = (a: string, b: string) => a.replace(/[ \t]+/g, ' ') === b.replace(/[ \t]+/g, ' ');
  for (const [name, text] of Object.entries({ 'Anleitung.md': anleitung, 'Beispiel.md': beispiel })) {
    const probe = erstelleEditor(document.createElement('div'), text, kontext);
    const anzahl = probe.tiptap.state.doc.childCount;
    const mitText = Array.from({ length: anzahl }, (_, index) => index).filter((index) => textAnfang(probe, index) >= 0);
    probe.zerstoeren();

    it(`${name}: das Prüfmaterial hat genug Blöcke mit Text`, () => {
      expect(mitText.length).toBeGreaterThan(10);
    });

    it.each(mitText)(`${name}: Block %i zweimal geändert, nur das Zeichen kommt hinzu`, (index) => {
      const erste = editor(text);
      amAnfangSchreiben(erste, index, '§');
      const einmal = erste.markdown();
      const zweite = editor(einmal);
      amAnfangSchreiben(zweite, index, '§');
      expect(zeilenGleich(zweite.markdown(), einmal.replace('§', '§§')), zweite.markdown()).toBe(true);
    });
  }

  it('Anleitung: nummerierte Liste vor Aufgabenliste, wiederholt geändert', () => {
    const liste = '1. Erster Schritt\n2. Zweiter Schritt\n   1. Unterschritt\n3. Dritter Schritt\n\n- [x] Erledigte Aufgabe';
    expect(anleitung).toContain(liste);
    let text = anleitung;
    for (let n = 1; n <= 3; n++) {
      const e = editor(text);
      const index = (e.tiptap.getJSON().content ?? []).findIndex((k) => k.type === 'orderedList');
      amAnfangSchreiben(e, index, 'Z');
      text = e.markdown();
      expect(text).toBe(anleitung.replace('1. Erster', `1. ${'Z'.repeat(n)}Erster`));
    }
  });
});
