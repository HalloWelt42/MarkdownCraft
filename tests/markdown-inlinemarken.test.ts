/**
 * Auszeichnung um Knoten im Text, die kein Text sind (Bild im Text, Formel, Status, Rohtext), bleibt beim
 * Lesen und Schreiben erhalten (src/markdown/inlinemarken.ts). Je Auszeichnung und Knoten: MarkdownCraft liest die Marke am
 * Knoten, neu geschrieben ergibt sich genau die Eingabe, unverändert bleibt sie byte-genau, und CommonMark (remark-parse)
 * liest den Knoten in der Auszeichnung. Gelesen und geschrieben wird mit der Brücke des Editors.
 */
import { describe, expect, it } from 'vitest';
import { Editor, type JSONContent } from '@tiptap/core';
import { Markdown } from '@tiptap/markdown';
import type { marked } from 'marked';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { erstelleMarkedKern } from '../src/markdown';
import { basisPaket } from '../src/editor/erweiterungen/basis';
import { bloeckePaket } from '../src/editor/erweiterungen/bloecke';
import { medienPaket } from '../src/editor/erweiterungen/medien';
import { markdownBruecke } from '../src/editor/dateiform';
import { kontext } from './bloecke-hilfe';

const editor = (() => {
  const kern = erstelleMarkedKern();
  const pakete = [basisPaket(kontext), bloeckePaket(kontext), medienPaket(kontext)];
  const e = new Editor({
    element: null,
    extensions: [...pakete.flatMap((p) => p.erweiterungen), Markdown.configure({ marked: kern.instanz as unknown as typeof marked, indentation: { style: 'space', size: 2 } })],
  });
  return { schema: e.schema, bruecke: markdownBruecke(e, kern) };
})();

const laden = (markdown: string) => editor.bruecke.laden(markdown);
const frisch = (markdown: string) => editor.bruecke.frischSchreiben(laden(markdown));
const schreiben = (inhalt: JSONContent[]) => editor.bruecke.frischSchreiben(editor.schema.nodeFromJSON({ type: 'doc', content: inhalt }));

/** Knoten des ersten Absatzes kurz: Art (Text in Anführung) und Marken, etwa `bildImText+bold`. */
function knoten(markdown: string): string[] {
  const absatz = laden(markdown).toJSON().content?.[0] as JSONContent | undefined;
  return (absatz?.content ?? []).map((k) => `${k.type === 'text' ? JSON.stringify(k.text) : k.type}${(k.marks ?? []).map((m) => `+${m.type}`).join('')}`);
}

interface MdKnoten {
  type: string;
  children?: MdKnoten[];
}

/** Arten von CommonMark als Baum ohne Text: `strong(image)`. */
function cmForm(k: MdKnoten): string {
  if (k.type === 'text') return '';
  const innen = (k.children ?? []).map(cmForm).filter(Boolean).join(',');
  return innen ? `${k.type}(${innen})` : k.type;
}
const commonmark = (markdown: string) => cmForm(unified().use(remarkParse).parse(markdown) as unknown as MdKnoten);

// ---------- Fälle ----------

interface Auszeichnung {
  name: string;
  /** Schreibweise um `x`, wie MarkdownCraft sie schreibt. */
  huelle: (x: string) => string;
  marke: string;
  /** Form in CommonMark; null, wenn CommonMark sie nicht kennt. */
  cm: string | null;
  /** Hoch- und Tiefstellung fassen nur Text ohne Leerraum und ohne ihr eigenes Zeichen (FORMAT.md, "Text"). */
  ohne?: RegExp;
}

const AUSZEICHNUNGEN: Auszeichnung[] = [
  { name: 'fett', huelle: (x) => `**${x}**`, marke: 'bold', cm: 'strong' },
  { name: 'kursiv', huelle: (x) => `*${x}*`, marke: 'italic', cm: 'emphasis' },
  { name: 'durchgestrichen', huelle: (x) => `~~${x}~~`, marke: 'strike', cm: null },
  { name: 'markiert', huelle: (x) => `==${x}==`, marke: 'highlight', cm: null },
  { name: 'markiert blau', huelle: (x) => `==${x}==<!-- kt:mark blau -->`, marke: 'highlight', cm: null },
  { name: 'unterstrichen', huelle: (x) => `<!-- kt:u -->${x}<!-- /kt:u -->`, marke: 'underline', cm: null },
  { name: 'Textfarbe', huelle: (x) => `<!-- kt:farbe rot -->${x}<!-- /kt:farbe -->`, marke: 'textfarbe', cm: null },
  { name: 'hochgestellt', huelle: (x) => `^${x}^`, marke: 'superscript', cm: null, ohne: /[\s^]/ },
  { name: 'tiefgestellt', huelle: (x) => `~${x}~`, marke: 'subscript', cm: null, ohne: /[\s~]/ },
  { name: 'Link', huelle: (x) => `[${x}](https://beispiel.de/seite)`, marke: 'link', cm: 'link' },
];

/** Am Zeilenanfang steht eine Notiz hinter dem Schutz `&#8288;` (FORMAT.md, "Notizen"). */
const amZeilenanfang = (markdown: string) => (markdown.startsWith('<!--') ? `&#8288;${markdown}` : markdown);

/** Knoten im Text: Markdown, Art und Form in CommonMark. */
const KNOTEN: [string, string, string, string][] = [
  ['Bild', '![Alt](assets/bild.png)', 'bildImText', 'image'],
  ['Bild mit Titel', '![Alt](assets/bild.png "Titel")', 'bildImText', 'image'],
  ['Formel', '$a^2$', 'inlineMath', ''],
  ['Rohtext', '<kbd>', 'rohtext', 'html'],
];

describe('Auszeichnung um einen Knoten im Text', () => {
  for (const { name, huelle, marke, cm, ohne } of AUSZEICHNUNGEN) {
    for (const [art, md, typ, cmArt] of KNOTEN.filter(([, md]) => !ohne?.test(md))) {
      it(`${name} um ${art}: Marke am Knoten, Rundlauf genau, unverändert byte-genau`, () => {
        const innen = ohne ? [md] : [md, `a ${md} b`];
        const dateien = [...innen.map((x) => `Vor ${huelle(x)} nach\n`), `${amZeilenanfang(huelle(md))}\n`];
        for (const datei of dateien) {
          expect(knoten(datei), datei).toContain(`${typ}+${marke}`);
          expect(frisch(datei), datei).toBe(datei);
          expect(editor.bruecke.schreiben(laden(datei)), datei).toBe(datei);
        }
        if (cm && cmArt) expect(commonmark(`Vor ${huelle(md)} nach\n`)).toContain(`${cm}(${cmArt})`);
      });
    }
  }

  it('Status in Kursiv, Farbe und Unterstreichung', () => {
    const status = '**FERTIG**<!-- kt:status gruen -->';
    for (const datei of [`*Stand ${status}*\n`, `Ein <!-- kt:farbe blau -->${status} hier<!-- /kt:farbe -->\n`, `Ein <!-- kt:u -->${status}<!-- /kt:u --> da\n`]) {
      expect(knoten(datei).some((k) => k.startsWith('status+')), datei).toBe(true);
      expect(frisch(datei), datei).toBe(datei);
    }
  });

  it('mehrere Auszeichnungen und mehrere Knoten in einem Absatz', () => {
    const datei = 'A ***![x](b.png)*** und **[![y](c.png)](https://beispiel.de) $x$** und ==![z](d.png)==<!-- kt:mark gruen --> Ende\n';
    expect(knoten(datei).filter((k) => k.startsWith('bildImText'))).toEqual(['bildImText+bold+italic', 'bildImText+link+bold', 'bildImText+highlight']);
    expect(frisch(datei)).toBe(datei);
    expect(commonmark(datei)).toBe('root(paragraph(emphasis(strong(image)),strong(link(image)),image,html))');
  });

  it('bleibt nach einer Änderung im Absatz in der Datei', () => {
    const doc = laden('Vorher\n\nEin **![x](b.png)** Bild.\n');
    const absatz = doc.child(1);
    const geaendert = absatz.copy(absatz.content.addToEnd(editor.schema.text(' Neu.')));
    expect(editor.bruecke.schreiben(doc.copy(doc.content.replaceChild(1, geaendert)))).toBe('Vorher\n\nEin **![x](b.png)** Bild. Neu.\n');
  });

  it('im Editor ausgezeichnet: der Knoten steht in der Auszeichnung des Texts', () => {
    const bild = (marks: string[]): JSONContent => ({ type: 'bildImText', attrs: { src: 'b.png', alt: 'x' }, marks: marks.map((type) => ({ type })) });
    const text = (t: string, ...marks: string[]): JSONContent => ({ type: 'text', text: t, marks: marks.map((type) => ({ type })) });
    expect(schreiben([{ type: 'paragraph', content: [text('a ', 'bold'), bild(['bold']), text(' b', 'bold')] }])).toBe('**a ![x](b.png) b**\n');
    expect(schreiben([{ type: 'paragraph', content: [text('a ', 'bold'), bild(['bold', 'italic']), text(' b', 'bold')] }])).toBe('**a *![x](b.png)* b**\n');
    // Ohne eigene Marke bleibt der Knoten außerhalb der Auszeichnung seiner Nachbarn.
    expect(schreiben([{ type: 'paragraph', content: [text('a', 'bold'), bild([]), text('b', 'bold')] }])).toBe('**a**![x](b.png)**b**\n');
  });

  it('wörtliche Marken (Wiki-Link) nehmen den Knoten nicht auf: er bleibt ein Bild, außerhalb des Links', () => {
    const wiki = { type: 'link', attrs: { href: 'Ziel', schreibweise: 'wiki' } };
    const datei = schreiben([
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'a', marks: [{ type: 'bold' }, wiki] },
          { type: 'bildImText', attrs: { src: 'b.png', alt: 'x' }, marks: [{ type: 'bold' }, wiki] },
        ],
      },
    ]);
    expect(datei).toBe('**[[Ziel|a]]![x](b.png)**\n');
    expect(knoten(datei)).toEqual(['"a"+link+bold', 'bildImText+bold']);
  });

  it('Auszeichnung über einen Zeilenumbruch bleibt, wie Tiptap sie schreibt', () => {
    expect(frisch('**a\\\nb**\n')).toBe('**a**\\\n**b**\n');
  });

  it('Kursiv um einen Status hinter einem Zeichen ohne Breite: die Sternchen verschmelzen vor seinem Buchstaben', () => {
    const status: JSONContent = { type: 'status', attrs: { farbe: 'rot', text: 'S' }, marks: [{ type: 'italic' }] };
    const text = (t: string): JSONContent => ({ type: 'text', text: t });
    const datei = schreiben([{ type: 'paragraph', content: [text('a\u200b'), status, text(') b')] }]);
    expect(datei).toBe('a\u200b***S**<!-- kt:status rot -->*) b\n');
    expect(knoten(datei)).toEqual(['"a\u200b"', 'status+italic', '") b"']);
    expect(frisch(datei)).toBe(datei);
  });

  it('Durchgestrichen um eine verlinkte Einheit hinter einem Zeichen ohne Breite: Der Begrenzer grenzt an die Klammer des Links', () => {
    const link = { type: 'link', attrs: { href: 'u', title: null, schreibweise: null } };
    const text = (t: string): JSONContent => ({ type: 'text', text: t });
    const formel: JSONContent = { type: 'inlineMath', attrs: { latex: 'x', doppelt: false }, marks: [{ type: 'strike' }, link] };
    const status: JSONContent = { type: 'status', attrs: { farbe: 'rot', text: 'S' }, marks: [{ type: 'strike' }, link] };
    const faelle: [JSONContent[], string, string[]][] = [
      [[text('a\u200b'), formel], 'a\u200b[~~$x$~~](u)\n', ['"a\u200b"', 'inlineMath+link+strike']],
      [[text('a\u00ad'), formel], 'a\u00ad[~~$x$~~](u)\n', ['"a\u00ad"', 'inlineMath+link+strike']],
      [[text('a '), formel, text('\u200bb')], 'a [~~$x$~~](u)\u200bb\n', ['"a "', 'inlineMath+link+strike', '"\u200bb"']],
      [[text('a\u200b'), status, text('b')], 'a\u200b[~~**S**<!-- kt:status rot -->~~](u)b\n', ['"a\u200b"', 'status+link+strike', '"b"']],
    ];
    for (const [inhalt, erwartet, gelesen] of faelle) {
      const datei = schreiben([{ type: 'paragraph', content: inhalt }]);
      expect(datei).toBe(erwartet);
      expect(knoten(datei)).toEqual(gelesen);
      expect(frisch(datei)).toBe(datei);
    }
  });

  it('Fett um einen Status hinter einem Buchstaben vor einem Satzzeichen: Wo der Leser es nicht liest, entfällt es', () => {
    // `a****S**...**.`: Die vier Sternchen öffnen und schließen zugleich, mit den zwei am Ende sind es sechs, sie
    // finden kein Paar (`a*`, ein kursiver Status, `*.`). Ohne Fett bleibt aller Text.
    const status: JSONContent = { type: 'status', attrs: { farbe: 'rot', text: 'S' }, marks: [{ type: 'bold' }] };
    const text = (t: string): JSONContent => ({ type: 'text', text: t });
    const faelle: [JSONContent[], string, string[]][] = [
      [[text('a'), status, text('.')], 'a**S**<!-- kt:status rot -->.\n', ['"a"', 'status', '"."']],
      [[text('é'), status, text('-')], 'é**S**<!-- kt:status rot -->-\n', ['"é"', 'status', '"-"']],
      [[text('a'), status, status, text('b')], 'a**S**<!-- kt:status rot -->**S**<!-- kt:status rot -->b\n', ['"a"', 'status', 'status', '"b"']],
    ];
    for (const [inhalt, erwartet, gelesen] of faelle) {
      const datei = schreiben([{ type: 'paragraph', content: inhalt }]);
      expect(datei).toBe(erwartet);
      expect(knoten(datei)).toEqual(gelesen);
      expect(frisch(datei)).toBe(datei);
    }
  });
});
