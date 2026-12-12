/**
 * Code im Text in anderer Auszeichnung (Fett, Kursiv, Durchgestrichen, Markierung, Unterstreichung, Textfarbe,
 * Hoch- und Tiefstellung, Link). Bisher schloss die Code-Marke alle anderen aus, der ganze Block fiel auf den Rohblock
 * zurück. Geprüft wird mit der Brücke des Editors (src/markdown/inlinemarken.ts, docs/FORMAT.md "Text"):
 * - je Auszeichnung und Form des Codes: MarkdownCraft liest beide Marken am Text, neu geschrieben ergibt sich genau die
 *   Eingabe, unverändert bleibt sie byte-genau (LF und CRLF), und CommonMark (remark-parse) liest den Code in der
 *   Auszeichnung;
 * - je Paar von Auszeichnungen um Code: MarkdownCraft schreibt es wie um Text, jede lesbare Reihenfolge gleich, und das
 *   Geschriebene liest sich wieder so (bis auf Grenzen des Formats, die auch ohne Code gelten);
 * - im Editor entstandene Stellen (Teil eines Codes fett, Code am Wortrand, Code im Wiki-Link) werden so geschrieben,
 *   dass das Wiedereinlesen dasselbe ergibt, wo das Format sie kennt;
 * - Änderung im selben Block, Links mit Code, Code mit Backticks, Gliederung, Mod+E, Ansicht, Druck und PDF.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { Editor, type JSONContent } from '@tiptap/core';
import { Markdown } from '@tiptap/markdown';
import type { marked } from 'marked';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { erstelleEditor } from '../src/editor';
import type { MarkdownCraftEditor } from '../src/editor/vertrag';
import { dokumentModell } from '../src/editor/modell';
import { markdownBruecke } from '../src/editor/dateiform';
import { basisPaket } from '../src/editor/erweiterungen/basis';
import { bloeckePaket } from '../src/editor/erweiterungen/bloecke';
import { medienPaket } from '../src/editor/erweiterungen/medien';
import { SEITENBILD_VORGABE } from '../src/kern/seitenbild';
import { erstelleMarkedKern } from '../src/markdown';
import { druckdokumentAufbereiten } from '../src/pdf/aufbereiten';
import { kontext } from './bloecke-hilfe';

const modell = (() => {
  const kern = erstelleMarkedKern();
  const pakete = [basisPaket(kontext), bloeckePaket(kontext), medienPaket(kontext)];
  const e = new Editor({
    element: null,
    extensions: [...pakete.flatMap((p) => p.erweiterungen), Markdown.configure({ marked: kern.instanz as unknown as typeof marked, indentation: { style: 'space', size: 2 } })],
  });
  return { schema: e.schema, bruecke: markdownBruecke(e, kern) };
})();

const laden = (markdown: string) => modell.bruecke.laden(markdown);
const frisch = (markdown: string) => modell.bruecke.frischSchreiben(laden(markdown));
const json = (markdown: string) => JSON.stringify(laden(markdown).toJSON());

/** Kurzform der Knoten des ersten Blocks: Text in Anführung mit Marken, etwa `"name"+bold+code`. */
function knoten(markdown: string): string[] {
  const block = laden(markdown).toJSON().content?.[0] as JSONContent | undefined;
  if (block?.type === 'rohblock') return ['rohblock'];
  return (block?.content ?? []).map((k) => `${k.type === 'text' ? JSON.stringify(k.text) : k.type}${(k.marks ?? []).map((m) => `+${m.type}`).join('')}`);
}

interface MdKnoten {
  type: string;
  children?: MdKnoten[];
}

/** Arten von CommonMark als Baum ohne Text: `strong(inlineCode)`. */
function cmForm(k: MdKnoten): string {
  if (k.type === 'text') return '';
  const innen = (k.children ?? []).map(cmForm).filter(Boolean).join(',');
  return innen ? `${k.type}(${innen})` : k.type;
}
const commonmark = (markdown: string) => cmForm(unified().use(remarkParse).parse(markdown) as unknown as MdKnoten);

/** Schreibt Absätze aus Knoten im JSON des Editors, wie sie im Editor entstehen. */
function schreiben(...inhalt: JSONContent[]): string {
  return modell.bruecke.frischSchreiben(modell.schema.nodeFromJSON({ type: 'doc', content: [{ type: 'paragraph', content: inhalt }] }));
}

type MarkenAngabe = string | { type: string; attrs: Record<string, unknown> };
const text = (t: string, ...marken: MarkenAngabe[]): JSONContent => ({ type: 'text', text: t, marks: marken.map((m) => (typeof m === 'string' ? { type: m } : m)) });

// ---------- Fälle ----------

interface Auszeichnung {
  name: string;
  /** Schreibweise um `x`, wie MarkdownCraft sie schreibt. */
  huelle: (x: string) => string;
  marke: string;
  /** Form in CommonMark; null, wenn CommonMark sie nicht kennt. */
  cm: string | null;
  /** Was der Inhalt nach FORMAT.md, "Text" nicht enthalten darf: Leerraum und das eigene Zeichen, `==` in der Markierung. */
  ohne?: RegExp;
}

const AUSZEICHNUNGEN: Auszeichnung[] = [
  { name: 'fett', huelle: (x) => `**${x}**`, marke: 'bold', cm: 'strong' },
  { name: 'kursiv', huelle: (x) => `*${x}*`, marke: 'italic', cm: 'emphasis' },
  { name: 'durchgestrichen', huelle: (x) => `~~${x}~~`, marke: 'strike', cm: null },
  { name: 'markiert', huelle: (x) => `==${x}==`, marke: 'highlight', cm: null, ohne: /==/ },
  { name: 'markiert blau', huelle: (x) => `==${x}==<!-- kt:mark blau -->`, marke: 'highlight', cm: null, ohne: /==/ },
  { name: 'unterstrichen', huelle: (x) => `<!-- kt:u -->${x}<!-- /kt:u -->`, marke: 'underline', cm: null },
  { name: 'Textfarbe', huelle: (x) => `<!-- kt:farbe rot -->${x}<!-- /kt:farbe -->`, marke: 'textfarbe', cm: null },
  { name: 'hochgestellt', huelle: (x) => `^${x}^`, marke: 'superscript', cm: null, ohne: /[\s^]/ },
  { name: 'tiefgestellt', huelle: (x) => `~${x}~`, marke: 'subscript', cm: null, ohne: /[\s~]/ },
  { name: 'Link', huelle: (x) => `[${x}](https://beispiel.de/seite)`, marke: 'link', cm: 'link' },
  { name: 'Link mit Titel', huelle: (x) => `[${x}](https://beispiel.de "Titel")`, marke: 'link', cm: 'link' },
  { name: 'Link relativ', huelle: (x) => `[${x}](../Ordner/Seite.md#anker)`, marke: 'link', cm: 'link' },
];

/** Code: Name, Markdown, Text im Editor. */
const CODES: [string, string, string][] = [
  ['schlicht', '`name`', 'name'],
  ['mit Leerzeichen', '`a b`', 'a b'],
  ['mit Backtick', '``a`b``', 'a`b'],
  ['mit Backtick am Rand', '`` `x` ``', '`x`'],
  ['mit zwei Backticks', '`a``b`', 'a``b'],
  ['mit Leerzeichen am Rand', '`  x  `', ' x '],
  ['mit Zeichen des Markdowns', '`*a* = [b]`', '*a* = [b]'],
];

/** Am Zeilenanfang steht eine Notiz hinter dem Schutz `&#8288;` (FORMAT.md, "Notizen"). */
const amZeilenanfang = (markdown: string) => (markdown.startsWith('<!--') ? `&#8288;${markdown}` : markdown);

describe('Code in einer Auszeichnung', () => {
  for (const a of AUSZEICHNUNGEN) {
    for (const [art, code, inhalt] of CODES.filter(([, md]) => !a.ohne?.test(md))) {
      it(`${a.name} um Code ${art}: beide Marken am Text, Rundlauf genau, unverändert byte-genau`, () => {
        const dateien = [`Vor ${a.huelle(code)} nach\n`, `Vor ${a.huelle(a.ohne ? `a${code}b` : `a ${code} b`)} nach\n`, `${amZeilenanfang(a.huelle(code))}\n`, `# Kopf ${a.huelle(code)}\n`];
        for (const datei of dateien) {
          expect(knoten(datei), datei).toContain(`${JSON.stringify(inhalt)}+${a.marke}+code`);
          expect(frisch(datei), datei).toBe(datei);
          expect(modell.bruecke.schreiben(laden(datei)), datei).toBe(datei);
          const crlf = datei.replace(/\n/g, '\r\n');
          expect(modell.bruecke.schreiben(laden(crlf)), datei).toBe(crlf);
        }
        if (a.cm) expect(commonmark(`Vor ${a.huelle(code)} nach\n`)).toBe(`root(paragraph(${a.cm}(inlineCode)))`);
      });
    }
  }

  // Je zwei Auszeichnungen um denselben Code, in beiden Reihenfolgen. Code ändert nichts: MarkdownCraft schreibt ihn wie Text
  // in derselben Auszeichnung. Jede Reihenfolge, die sich liest, schreibt es gleich (das hängt nicht von der Datei ab),
  // und das Geschriebene liest sich wieder so. Ausgenommen sind die Grenzen des Formats, die auch um Text gelten: Dort
  // schreibt MarkdownCraft die beiden Marken in einer Form, die sich nicht wieder so liest (`~~~x~~~`; Hochstellung um einen
  // Link mit Titel). Hochgestellt und Link steht als `^[x](u)^` (`[^x^](u)` läse sich als Fußnote); um
  // eine farbige Markierung oder Textfarbe, deren Notiz Leerzeichen hat, stehen Hoch- und Tiefstellung
  // innen, weil das Schreiben das Ergebnis mit dem Leser prüft.
  const GRENZEN = new Set([
    'durchgestrichen und tiefgestellt',
    'hochgestellt und Link mit Titel',
  ]);
  const PAARE = AUSZEICHNUNGEN.flatMap((a, i) => AUSZEICHNUNGEN.slice(i + 1).filter((b) => b.marke !== a.marke).map((b) => [a, b] as const));

  for (const [a, b] of PAARE) {
    const name = `${a.name} und ${b.name}`;
    it(`${name} um Code: wie um Text geschrieben, Reihenfolge der Marken stabil`, () => {
      const reihenfolgen = (inhalt: string) => [`Vor ${a.huelle(b.huelle(inhalt))} nach\n`, `Vor ${b.huelle(a.huelle(inhalt))} nach\n`];
      const marken = (datei: string, inhalt: string) => knoten(datei).find((k) => k.startsWith(`"${inhalt}"`))?.split('+').slice(1).sort();
      const beide = (inhalt: string, code: boolean) => (datei: string) =>
        JSON.stringify(marken(datei, inhalt)) === JSON.stringify([a.marke, b.marke, ...(code ? ['code'] : [])].sort());

      const ohneCode = reihenfolgen('Q');
      const mitCode = reihenfolgen('`x`');
      const lesbar = mitCode.filter(beide('x', true));
      mitCode.forEach((datei, n) => {
        if (lesbar.includes(datei)) expect(frisch(datei), datei).toBe(frisch(ohneCode[n]).replace('Q', '`x`'));
      });

      if (GRENZEN.has(name)) {
        expect(beide('Q', false)(frisch(ohneCode[0])), 'Grenze des Formats gilt nicht mehr').toBe(false);
        return;
      }
      expect(lesbar.length, 'keine Reihenfolge liest sich').toBeGreaterThan(0);
      const geschrieben = frisch(lesbar[0]);
      for (const datei of lesbar) expect(frisch(datei), datei).toBe(geschrieben);
      expect(lesbar).toContain(geschrieben);
    });
  }

  it('alle Auszeichnungen zugleich um Code', () => {
    const datei = 'Vor [**<!-- kt:u -->*~~==`x`==~~*<!-- /kt:u -->**](https://beispiel.de) nach\n';
    expect(knoten(datei)).toContain('"x"+link+bold+italic+strike+underline+highlight+code');
    const geschrieben = frisch(datei);
    expect(json(geschrieben)).toBe(json(datei));
    expect(frisch(geschrieben)).toBe(geschrieben);
  });
});

describe('Links mit Code', () => {
  const ADRESSE = 'https://beispiel.de';
  const FAELLE: [string, string, string[]][] = [
    ['ganz Code', `[\`code\`](${ADRESSE})`, ['"code"+link+code']],
    ['Code und Text', `[a \`b\` c](${ADRESSE})`, ['"a "+link', '"b"+link+code', '" c"+link']],
    ['fetter Code im Link', `[a **\`b\`**](${ADRESSE})`, ['"a "+link', '"b"+link+bold+code']],
    ['Link mit Code in Fett', `**a [\`b\`](${ADRESSE})**`, ['"a "+bold', '"b"+link+bold+code']],
    ['zwei Codes in einem Link', `[\`a\` und \`b\`](${ADRESSE})`, ['"a"+link+code', '" und "+link', '"b"+link+code']],
    ['Code mit Klammern', `[\`f(x)[0]\`](${ADRESSE})`, ['"f(x)[0]"+link+code']],
    ['zwei Links mit Code nebeneinander', `[\`a\`](${ADRESSE})[\`b\`](${ADRESSE}/b)`, ['"a"+link+code', '"b"+link+code']],
    ['Link direkt hinter Code', `\`a\`[\`b\`](${ADRESSE})`, ['"a"+code', '"b"+link+code']],
  ];

  for (const [name, link, erwartet] of FAELLE) {
    it(`${name}: gelesen, Rundlauf genau, byte-genau`, () => {
      const datei = `Siehe ${link} hier\n`;
      expect(knoten(datei).filter((k) => !k.startsWith('"Siehe') && !k.startsWith('" hier'))).toEqual(erwartet);
      expect(frisch(datei)).toBe(datei);
      expect(modell.bruecke.schreiben(laden(datei))).toBe(datei);
    });
  }

  // Code bindet im Linktext stärker als dessen Klammern (CommonMark, src/markdown/linktext.ts); marked allein las Code
  // mit Backtick dort nur in manchen Stellungen und einmal mehrere Links als einen. Klammern als Text im Linktext
  // schreibt MarkdownCraft geschützt (`\[`), wie ohne Code.
  const MIT_BACKTICK: [string, string, string[], string?][] = [
    ['Text dahinter', `[a \`\`b\`c\`\` d](${ADRESSE})`, ['"a "+link', '"b`c"+link+code', '" d"+link']],
    ['einfacher Zaun', `[\`a\`\`b\`](${ADRESSE})`, ['"a``b"+link+code']],
    ['Fett im Link', `[**a \`\`b\`c\`\`**](${ADRESSE})`, ['"a "+link+bold', '"b`c"+link+bold+code']],
    ['Klammern im Code', `[\`\`f(]\`[)\`\` x](${ADRESSE})`, ['"f(]`[)"+link+code', '" x"+link']],
    ['Klammern um Code', `[a [\`\`b\`c\`\`] d](${ADRESSE})`, ['"a ["+link', '"b`c"+link+code', '"] d"+link'], `[a \\[\`\`b\`c\`\`\\] d](${ADRESSE})`],
    ['Link mit Titel', `[\`\`b\`c\`\` d](${ADRESSE} "Titel")`, ['"b`c"+link+code', '" d"+link']],
  ];

  for (const [name, link, erwartet, geschrieben = link] of MIT_BACKTICK) {
    it(`Code mit Backtick, ${name}: ein Link wie nach CommonMark, Rundlauf genau, byte-genau`, () => {
      const datei = `Siehe ${link} hier\n`;
      expect(knoten(datei).filter((k) => !k.startsWith('"Siehe') && !k.startsWith('" hier'))).toEqual(erwartet);
      expect(commonmark(datei)).toMatch(/^root\(paragraph\(link\(/);
      expect(frisch(datei)).toBe(`Siehe ${geschrieben} hier\n`);
      expect(json(frisch(datei))).toBe(json(datei));
      expect(modell.bruecke.schreiben(laden(datei))).toBe(datei);
    });
  }

  it('mehrere Links mit Code mit Backtick bleiben getrennt', () => {
    const datei = `*[a \`\`b\`c\`\`](${ADRESSE})* und [\`x\`](${ADRESSE}/x) und [a \`\`b\`c\`\`](${ADRESSE}/c)\n`;
    const absatz = laden(datei).toJSON().content![0] as JSONContent;
    const links = (absatz.content ?? []).flatMap((k) => (k.marks ?? []).filter((m) => m.type === 'link').map((m) => m.attrs!.href as string));
    expect([...new Set(links)]).toEqual([ADRESSE, `${ADRESSE}/x`, `${ADRESSE}/c`]);
    expect(json(frisch(datei))).toBe(json(datei));
    expect(frisch(frisch(datei))).toBe(frisch(datei));
  });

  // Im Code ist der Rückstrich wörtlich, auch vor einer Klammer (CommonMark); marked nahm ihn im ganzen Linktext weg,
  // aus `a\]b` wurde beim Lesen `a]b`. Außerhalb des Codes bleibt `\[` eine Klammer.
  const RUECKSTRICH: [string, string, string[]][] = [
    ['Code ohne Backtick', `[\`a\\]b\`](${ADRESSE})`, ['"a\\\\]b"+link+code']],
    ['Code mit Backtick', `[\`\`a\\[\`b\`\`](${ADRESSE})`, ['"a\\\\[`b"+link+code']],
    ['Code in Fett', `[**\`\\]\`**](${ADRESSE})`, ['"\\\\]"+link+bold+code']],
    ['Klammer davor maskiert', `[\\[ \`x\\]\`](${ADRESSE})`, ['"[ "+link', '"x\\\\]"+link+code']],
  ];
  for (const [name, link, erwartet] of RUECKSTRICH) {
    it(`Rückstrich vor einer Klammer im Code eines Links, ${name}: bleibt, Rundlauf genau`, () => {
      const datei = `Siehe ${link} hier\n`;
      expect(knoten(datei).filter((k) => !k.startsWith('"Siehe') && !k.startsWith('" hier'))).toEqual(erwartet);
      expect(frisch(datei)).toBe(datei);
    });
  }

  it('der Text eines Wiki-Links bleibt wörtlich; Code darin schreibt MarkdownCraft als Text', () => {
    expect(knoten('[[Ziel|`x`]]\n')).toEqual(['"`x`"+link']);
    expect(frisch('[[Ziel|`x`]]\n')).toBe('[[Ziel|`x`]]\n');
    const wiki = { type: 'link', attrs: { href: 'Ziel', schreibweise: 'wiki' } };
    const datei = schreiben(text('a', wiki, 'code'), text('b', wiki), text(' und '), text('c', 'bold', 'code'));
    expect(datei).toBe('[[Ziel|a]][[Ziel|b]] und **`c`**\n');
    expect(knoten(datei)).toEqual(['"ab"+link', '" und "', '"c"+bold+code']);
  });
});

describe('Code mit Backticks im Inhalt', () => {
  it('der Zaun ist die kürzeste Folge von Backticks, die im Code nicht vorkommt, am Rand mit Leerzeichen', () => {
    expect(schreiben(text('a`b', 'bold', 'code'))).toBe('**``a`b``**\n');
    expect(schreiben(text('a``b', 'italic', 'code'))).toBe('*`a``b`*\n');
    expect(schreiben(text('a`b``c', 'italic', 'code'))).toBe('*```a`b``c```*\n');
    expect(schreiben(text('`x`', { type: 'link', attrs: { href: 'https://beispiel.de' } }, 'code'))).toBe('[`` `x` ``](https://beispiel.de)\n');
    expect(schreiben(text('`', 'strike', 'code'))).toBe('~~`` ` ``~~\n');
    for (const datei of ['**``a`b``**\n', '*`a``b`*\n', '*```a`b``c```*\n', '[`` `x` ``](https://beispiel.de)\n', '~~`` ` ``~~\n']) {
      expect(frisch(datei)).toBe(datei);
    }
  });

  // marked verdeckt beim Suchen des schließenden Begrenzers nur Code ohne Backtick im Inhalt; ein `*`, `_` oder `~~` in
  // Code mit Backtick schloss dann die Auszeichnung (`*`` *` ``*` war Text mit Sternchen um Code). Wie in CommonMark
  // zählt Code als Ganzes.
  it('Begrenzer in Code mit Backtick schließen keine Auszeichnung', () => {
    const FAELLE: [JSONContent[], string, string[]][] = [
      [[text('*`', 'italic', 'code')], '*`` *` ``*\n', ['"*`"+italic+code']],
      [[text('`*', 'bold', 'italic', 'code')], '***`` `* ``***\n', ['"`*"+bold+italic+code']],
      [[text('a`**b', 'italic', 'code')], '*``a`**b``*\n', ['"a`**b"+italic+code']],
      [[text('a`_', 'bold', 'code'), text(' und '), text('_`', 'italic', 'code')], '**``a`_``** und *`` _` ``*\n', ['"a`_"+bold+code', '" und "', '"_`"+italic+code']],
      [[text('a`~~', 'strike', 'code')], '~~``a`~~``~~\n', ['"a`~~"+strike+code']],
      [[text('a ', 'bold'), text('*`', 'bold', 'code'), text(' b', 'bold')], '**a `` *` `` b**\n', ['"a "+bold', '"*`"+bold+code', '" b"+bold']],
    ];
    for (const [inhalt, datei, erwartet] of FAELLE) {
      expect(schreiben(...inhalt)).toBe(datei);
      expect(knoten(datei), datei).toEqual(erwartet);
      expect(frisch(datei)).toBe(datei);
    }
    expect(commonmark('*`` *` ``*\n')).toBe('root(paragraph(emphasis(inlineCode)))');
    expect(commonmark('**a `` *` `` b**\n')).toBe('root(paragraph(strong(inlineCode)))');
    // Auch neben einer Auszeichnung: Code mit `*` beendet sie nicht.
    expect(knoten('*a* `` *` `` *b*\n')).toEqual(['"a"+italic', '" "', '"*`"+code', '" "', '"b"+italic']);
    expect(knoten('*a `` b`* ``*\n')).toEqual(['"a "+italic', '"b`*"+italic+code']);
    // Zwischen Code mit Backtick oder mit Rückstrich am Ende bleibt eine Auszeichnung Auszeichnung (marked las vom
    // Ende des ersten Codes bis zum nächsten Backtick alles als Code).
    expect(knoten('``a`b`` *x* ``c``\n')).toEqual(['"a`b"+code', '" "', '"x"+italic', '" "', '"c"+code']);
    expect(knoten('`C:\\` ist *wichtig* und ~~alt~~ `D:\\`\n')).toEqual(['"C:\\\\"+code', '" ist "', '"wichtig"+italic', '" und "', '"alt"+strike', '" "', '"D:\\\\"+code']);
    expect(commonmark('``a`b`` *x* ``c``\n')).toBe('root(paragraph(inlineCode,emphasis,inlineCode))');
    expect(commonmark('`C:\\` ist *wichtig* `D:\\`\n')).toBe('root(paragraph(inlineCode,emphasis,inlineCode))');
  });

  it('ein maskierter Backtick vor weiteren beginnt keinen Code, der eine Betonung verdeckt', () => {
    // `\``` ist ein Backtick als Text und ein Zaun aus zweien; ohne gleich langen Zaun danach ist er Text.
    expect(commonmark('*\\```*\\```\n')).toBe('root(paragraph(emphasis))');
    expect(knoten('*\\```*\\```\n')).toEqual(['"```"+italic', '"```"']);
    expect(knoten('``b *\\```*\\``` `\\\\\n')).toEqual(['"``b "', '"```"+italic', '"``` `\\\\"']);
  });
});

describe('Im Editor entstanden', () => {
  it('gilt Fett nur für einen Teil des Codes, wird jedes Stück ein eigener Code', () => {
    const datei = schreiben(text('a', 'bold', 'code'), text('b', 'code'), text('c', 'italic', 'code'));
    expect(datei).toBe('**`a`**`b`*`c`*\n');
    expect(knoten(datei)).toEqual(['"a"+bold+code', '"b"+code', '"c"+italic+code']);
  });

  it('verschiedene Auszeichnungen an benachbartem Code', () => {
    const datei = schreiben(text('a', 'italic', 'code'), text('b', 'bold', 'code'));
    expect(datei).toBe('*`a`***`b`**\n');
    expect(knoten(datei)).toEqual(['"a"+italic+code', '"b"+bold+code']);
    expect(commonmark(datei)).toBe('root(paragraph(emphasis(inlineCode),strong(inlineCode)))');
  });

  it('Leerzeichen am Rand bleiben im Code, Auszeichnung außen', () => {
    const datei = schreiben(text('Vor '), text(' x ', 'bold', 'code'), text(' nach'));
    expect(datei).toBe('Vor **`  x  `** nach\n');
    expect(knoten(datei)).toEqual(['"Vor "', '" x "+bold+code', '" nach"']);
  });

  it('zwischen Buchstabe und Code wirkt Fett nach CommonMark nicht: der Code steht dann ohne Fett', () => {
    const datei = schreiben(text('Die'), text('x', 'bold', 'code'), text(' und '), text('y', 'bold', 'code'), text('s'));
    expect(datei).toBe('Die`x` und `y`s\n');
    expect(commonmark('Die**`x`** und **`y`**s\n')).toBe('root(paragraph(inlineCode,inlineCode))');
    expect(knoten(datei)).toEqual(['"Die"', '"x"+code', '" und "', '"y"+code', '"s"']);
  });

  it('Fett, kursiv und durchgestrichen an Code entfallen nach dem Zeichen, an das ihr Begrenzer im Markdown stößt', () => {
    const link = { type: 'link', attrs: { href: 'https://b.de' } };
    // Der Nachbar beginnt oder endet mit einem Buchstaben, in Markdown steht dort aber ein Satzzeichen: Sie bleiben.
    const BLEIBT: [JSONContent[], string, string[], string][] = [
      [[text('x', 'bold', 'code'), text('Wort', link)], '**`x`**[Wort](https://b.de)\n', ['"x"+bold+code', '"Wort"+link'], 'strong(inlineCode),link'],
      [[text('Wort', link), text('x', 'italic', 'code')], '[Wort](https://b.de)*`x`*\n', ['"Wort"+link', '"x"+italic+code'], 'link,emphasis(inlineCode)'],
      [[text('x', 'strike', 'code'), text('Wort', 'highlight')], '~~`x`~~==Wort==\n', ['"x"+strike+code', '"Wort"+highlight'], ''],
    ];
    for (const [inhalt, datei, erwartet, cm] of BLEIBT) {
      expect(schreiben(...inhalt)).toBe(datei);
      expect(knoten(datei), datei).toEqual(erwartet);
      if (cm) expect(commonmark(datei)).toBe(`root(paragraph(${cm}))`);
    }
    // Hinter `*` steht eine Tilde: marked zählt sie dort nicht zu den Satzzeichen, `**`)`**~~`a`~~` bliebe Text mit
    // Sternchen. Fett entfällt dort.
    const datei = schreiben(text(')', 'bold', 'code'), text('a', 'strike', 'code'));
    expect(datei).toBe('`)`~~`a`~~\n');
    expect(knoten(datei)).toEqual(['")"+code', '"a"+strike+code']);
    expect(knoten('**`)`**~~`a`~~\n')).toContain('"**"');
  });

  it('Code am Ende zweier Auszeichnungen: sie schließen umgekehrt zum Öffnen, ohne sich zu überkreuzen', () => {
    const link = { type: 'link', attrs: { href: 'https://b.de' } };
    const FAELLE: [JSONContent[], string, string[]][] = [
      [
        [text('Achtung: ', 'bold'), text('siehe ', link, 'bold'), text('npm', link, 'bold', 'code'), text(' danach')],
        '**Achtung: [siehe `npm`](https://b.de)** danach\n',
        ['"Achtung: "+bold', '"siehe "+link+bold', '"npm"+link+bold+code', '" danach"'],
      ],
      [
        [text('a ', 'highlight'), text('b ', 'highlight', 'bold'), text('c', 'highlight', 'bold', 'code'), text(' d')],
        '==a **b `c`**== d\n',
        ['"a "+highlight', '"b "+bold+highlight', '"c"+bold+highlight+code', '" d"'],
      ],
      [
        [text('a ', 'underline'), text('b ', 'underline', 'bold'), text('c', 'underline', 'bold', 'code'), text(' d')],
        '&#8288;<!-- kt:u -->a **b `c`**<!-- /kt:u --> d\n',
        ['"a "+underline', '"b "+bold+underline', '"c"+bold+underline+code', '" d"'],
      ],
    ];
    for (const [inhalt, datei, erwartet] of FAELLE) {
      expect(schreiben(...inhalt)).toBe(datei);
      expect(knoten(datei), datei).toEqual(erwartet);
    }
  });

  it('Hochstellung fasst nur Code ohne Leerraum: sonst steht er ohne sie', () => {
    expect(schreiben(text('x', 'superscript'), text('2', 'superscript', 'code'))).toBe('^x`2`^\n');
    const datei = schreiben(text('x', 'superscript'), text('a b', 'superscript', 'code'), text('y', 'superscript'));
    expect(datei).toBe('^x^`a b`^y^\n');
    expect(knoten(datei)).toEqual(['"x"+superscript', '"a b"+code', '"y"+superscript']);
    expect(schreiben(text('a==b', 'highlight', 'code'))).toBe('`a==b`\n');
  });

  it('entfällt eine Auszeichnung, wird Code mit dem Code daneben ein Code, statt dass die Zäune aneinanderstoßen', () => {
    const FAELLE: [JSONContent[], string, string[]][] = [
      [[text('Die'), text('ab', 'bold', 'code'), text('cd', 'code')], 'Die`abcd`\n', ['"Die"', '"abcd"+code']],
      [[text('a b', 'superscript', 'code'), text('c', 'code')], '`a bc`\n', ['"a bc"+code']],
      [[text('ab', 'code'), text('c==d', 'highlight', 'code')], '`abc==d`\n', ['"abc==d"+code']],
      [[text('x', 'bold'), text('a b', 'bold', 'superscript', 'code'), text('c`d', 'bold', 'code')], '**x``a bc`d``**\n', ['"x"+bold', '"a bc`d"+bold+code']],
    ];
    for (const [inhalt, datei, erwartet] of FAELLE) {
      expect(schreiben(...inhalt)).toBe(datei);
      expect(knoten(datei), datei).toEqual(erwartet);
    }
  });

  it('im Wiki-Link entfällt Code; andere Auszeichnung um den Code bleibt', () => {
    const wiki = { type: 'link', attrs: { href: 'Ziel', schreibweise: 'wiki' } };
    expect(schreiben(text('x', wiki, 'bold', 'code'))).toBe('**[[Ziel|x]]**\n');
  });
});

describe('Änderung im selben Block', () => {
  const offen: MarkdownCraftEditor[] = [];
  afterEach(() => offen.splice(0).forEach((e) => e.zerstoeren()));
  const editor = (markdown: string) => {
    const e = erstelleEditor(document.createElement('div'), markdown, kontext);
    offen.push(e);
    return e;
  };

  const DATEI = [
    '# Kopf mit **`x`**',
    '',
    '- Punkt **`name`** - Erklärung',
    '- *a `b`* und ~~c `d`~~',
    '',
    'Ein ==`Wert`== und [`code`](https://beispiel.de) sowie ^`2`^',
    '',
    'Nächster Absatz',
    '',
  ].join('\n');

  it('unverändert byte-genau, kein Rohblock', () => {
    const e = editor(DATEI);
    expect(e.markdown()).toBe(DATEI);
    expect((e.tiptap.getJSON().content ?? []).map((k) => k.type)).toEqual(['heading', 'bulletList', 'paragraph', 'paragraph']);
  });

  for (const [name, block, stelle, neu] of [
    ['Überschrift', 0, 1, DATEI.replace('# Kopf', '# Neu Kopf')],
    ['Listenpunkt', 1, 3, DATEI.replace('- Punkt', '- Neu Punkt')],
    ['Absatz', 2, 1, DATEI.replace('Ein ==', 'Neu Ein ==')],
  ] as const) {
    it(`${name} geändert: nur dort ändert sich die Datei, wieder gelesen dasselbe`, () => {
      const e = editor(DATEI);
      let anfang = 0;
      e.tiptap.state.doc.forEach((_k, pos, i) => {
        if (i === block) anfang = pos;
      });
      e.tiptap.view.dispatch(e.tiptap.state.tr.insertText('Neu ', anfang + stelle));
      const geschrieben = e.markdown();
      expect(geschrieben).toBe(neu);
      expect(json(geschrieben)).toBe(JSON.stringify(e.tiptap.state.doc.toJSON()));
    });
  }

  it('Code dazugesetzt: der geänderte Block liest sich wieder genauso', () => {
    const e = editor('Ein **fetter Text** hier\n\nDanach\n');
    e.tiptap.commands.setTextSelection({ from: 5, to: 11 });
    e.tiptap.commands.setCode();
    const geschrieben = e.markdown();
    expect(geschrieben).toBe('Ein **`fetter` Text** hier\n\nDanach\n');
    expect(json(geschrieben)).toBe(JSON.stringify(e.tiptap.state.doc.toJSON()));
  });
});

describe('Editor, Druck und PDF', () => {
  const offen: MarkdownCraftEditor[] = [];
  afterEach(() => {
    offen.splice(0).forEach((e) => e.zerstoeren());
    document.body.replaceChildren();
  });
  const editor = (markdown: string) => {
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const e = erstelleEditor(ziel, markdown, kontext);
    offen.push(e);
    return e;
  };

  it('Überschriften mit Code in Auszeichnung stehen in der Gliederung', () => {
    const e = editor('# Eins **`x`**\n\n## Zwei [`y`](https://beispiel.de)\n\n### Drei *`z`*\n');
    expect(e.gliederung().map((g) => [g.ebene, g.text])).toEqual([
      [1, 'Eins x'],
      [2, 'Zwei y'],
      [3, 'Drei z'],
    ]);
  });

  it('Mod+E in fettem Text setzt Code dazu, statt das Fett zu entfernen; nochmal nimmt nur den Code', () => {
    const e = editor('Ein **fett** Wort\n');
    e.tiptap.commands.setTextSelection({ from: 5, to: 9 });
    const taste = new KeyboardEvent('keydown', { key: 'e', code: 'KeyE', keyCode: 69, ctrlKey: true, bubbles: true, cancelable: true });
    e.tiptap.view.dom.dispatchEvent(taste);
    expect(taste.defaultPrevented).toBe(true);
    expect(e.tiptap.isActive('bold')).toBe(true);
    expect(e.tiptap.isActive('code')).toBe(true);
    expect(e.markdown()).toBe('Ein **`fett`** Wort\n');
    e.tiptap.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', code: 'KeyE', keyCode: 69, ctrlKey: true, bubbles: true, cancelable: true }));
    expect(e.markdown()).toBe('Ein **fett** Wort\n');
  });

  it('Fett über Code legt sich um den Code', () => {
    const e = editor('Ein `code` Wort\n');
    e.tiptap.commands.setTextSelection({ from: 1, to: e.tiptap.state.doc.child(0).nodeSize - 1 });
    e.tiptap.commands.setBold();
    expect(e.markdown()).toBe('**Ein `code` Wort**\n');
  });

  it('in der Ansicht (auch Druck und HTML-Export) liegt Code innen: fett und als Code', () => {
    const e = editor('A **`f`** [*`k`*](https://beispiel.de) ==`m`==\n');
    const dom = e.tiptap.view.dom;
    expect(dom.querySelector('strong > code')?.textContent).toBe('f');
    expect(dom.querySelector('a em > code')?.textContent).toBe('k');
    expect(dom.querySelector('mark > code')?.textContent).toBe('m');
  });

  it('PDF: der Lauf trägt Code und die anderen Auszeichnungen', async () => {
    const m = dokumentModell('A **`f`** und *~~`k`~~* und ^`2`^ und [`l`](https://beispiel.de)\n', kontext);
    try {
      const { auftrag } = await druckdokumentAufbereiten(
        { doc: m.doc, meta: { titel: 'Probe', autoren: [], schlagwoerter: [], beschreibung: null, sprache: 'de' }, seitenbild: SEITENBILD_VORGABE, schriftart: 'sans' },
        { anhangLesen: async () => null, verweis: (href) => href, diagramm: async () => '', inline: (t) => m.inline(t), unterseiten: () => [] },
      );
      const laeufe: { text: string; s?: string[] }[] = [];
      const sammeln = (wert: unknown): void => {
        if (Array.isArray(wert)) return wert.forEach(sammeln);
        if (!wert || typeof wert !== 'object') return;
        const k = wert as { art?: string; text?: string; s?: string[] };
        if (k.art === 'text' && k.s?.includes('code')) laeufe.push({ text: k.text!, s: [...k.s].sort() });
        Object.values(k).forEach(sammeln);
      };
      sammeln(auftrag.dokument.bloecke);
      expect(laeufe).toEqual([
        { text: 'f', s: ['code', 'fett'] },
        { text: 'k', s: ['code', 'durch', 'kursiv'] },
        { text: '2', s: ['code', 'hoch'] },
        { text: 'l', s: ['code'] },
      ]);
    } finally {
      m.freigeben();
    }
  });
});
