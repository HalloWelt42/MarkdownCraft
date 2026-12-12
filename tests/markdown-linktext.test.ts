/**
 * Linktext mit Code nach CommonMark (src/markdown/linktext.ts). Abgrenzung des Linktexts und das Token, das
 * der Tokenizer statt marked liefert: wo marked richtig liest, dasselbe Token; wo nicht, der Link nach CommonMark.
 */
import { describe, expect, it } from 'vitest';
import { Marked, type Token } from 'marked';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { erstelleMarkedKern } from '../src/markdown';
import { linktextAbgrenzen } from '../src/markdown/linktext';
import { zufall } from './kombinationen-generator';

describe('Linktext abgrenzen', () => {
  const FAELLE: [string, string, { ende: number; verdeckt: string | null } | null][] = [
    ['ohne Code', '[a](u)', { ende: 2, verdeckt: null }],
    ['Code ohne Backtick', '[`a]`](u)', { ende: 5, verdeckt: null }],
    ['Code mit Backtick', '[``a`b`` c](u)', { ende: 10, verdeckt: '[``axb`` c](u)' }],
    ['einfacher Zaun um zwei Backticks', '[`a``b`](u)', { ende: 7, verdeckt: '[`axxb`](u)' }],
    ['Backtick ohne schließenden Zaun', '[a ` b](u)', { ende: 6, verdeckt: null }],
    ['geschützte Klammer', '[a \\] ``b`c``](u)', { ende: 13, verdeckt: '[a \\] ``bxc``](u)' }],
    ['Klammern paarweise', '[a [b] ``c`d``](u)', { ende: 14, verdeckt: '[a [b] ``cxd``](u)' }],
    ['Klammer im Code', '[``]`[`` x](u)', { ende: 10, verdeckt: '[``]x[`` x](u)' }],
    ['Zeichen außerhalb der Grundebene davor', '[\u{1F600} ``a`b``](u)', { ende: 11, verdeckt: '[\u{1F600} ``axb``](u)' }],
    ['ohne schließende Klammer', '[a ``b`c``', null],
    ['Bild', '![``a`b``](u)', null],
  ];
  for (const [name, src, erwartet] of FAELLE) {
    it(name, () => {
      const text = linktextAbgrenzen(src);
      expect(text && { ende: text.ende, verdeckt: text.verdeckt }).toEqual(erwartet);
    });
  }

  it('Inhalt jedes Codes im Linktext als Bereich', () => {
    const inhalte = (src: string) => linktextAbgrenzen(src)!.code.map(([von, bis]) => src.slice(von, bis));
    expect(inhalte('[a](u)')).toEqual([]);
    expect(inhalte('[a ` b](u)')).toEqual([]);
    expect(inhalte('[`a\\]b` und ``c`d``](u) `e`')).toEqual(['a\\]b', 'c`d']);
  });

  it('Aufwand je Link unabhängig vom Rest des Absatzes', () => {
    // `src` ist der ganze Rest des Absatzes; eine Kopie davon je Link machte das Lesen langer Absätze quadratisch.
    const absatz = '[a](u) '.repeat(40000);
    const anfang = performance.now();
    for (let i = 0; i < absatz.length; i += 7) expect(linktextAbgrenzen(absatz.slice(i))?.ende).toBe(2);
    expect(performance.now() - anfang).toBeLessThan(1000);
  });
});

/** Token ohne die Angaben, die nur marked intern führt. */
const form = (tokens: Token[]): unknown =>
  tokens.map((t) => ({
    type: t.type,
    raw: t.raw,
    ...(t.type === 'link' ? { href: t.href, title: t.title, text: t.text } : {}),
    ...('tokens' in t && t.tokens ? { tokens: form(t.tokens) } : {}),
  }));

describe('Links mit Code im Linktext lesen', () => {
  const kern = erstelleMarkedKern();
  const markdowncraft = (src: string) => form(new kern.instanz.Lexer(kern.instanz.defaults).inlineTokens(src));
  const nurMarked = (src: string) => {
    const m = new Marked({ gfm: true, breaks: false });
    return form(new m.Lexer(m.defaults).inlineTokens(src));
  };

  it('wo marked selbst richtig liest, ist das Token dasselbe', () => {
    for (const src of ['[``a`b``](u "T")', '[x ``a`b``](<a b>)', '[`` ` ``](u)', '[`a` und `b`](u)', '[a](u)', '[a \\[b\\]](u)']) {
      expect(markdowncraft(src), src).toEqual(nurMarked(src));
    }
  });

  it('wo marked Text oder einen zu langen Link liest, steht der Link nach CommonMark', () => {
    expect(markdowncraft('[``a`b`` c](u "T")')).toEqual([
      {
        type: 'link',
        raw: '[``a`b`` c](u "T")',
        href: 'u',
        title: 'T',
        text: '``a`b`` c',
        tokens: [
          { type: 'codespan', raw: '``a`b``' },
          { type: 'text', raw: ' c' },
        ],
      },
    ]);
    const typen = (src: string) => (markdowncraft(src) as { type: string }[]).map((t) => t.type);
    expect(typen('[*a ``b`c``*](u) und [`x`](v)')).toEqual(['link', 'text', 'link']);
    expect(typen('[`a``b`](u) und [c](v)')).toEqual(['link', 'text', 'link']);
  });

  it('im Code bleibt der Rückstrich vor einer Klammer, außerhalb wird `\\[` wie bei marked zur Klammer', () => {
    const [link] = markdowncraft('[\\[ `a\\]b` ``c\\[`d``](u)') as { type: string; text: string; tokens: unknown }[];
    expect(link.type).toBe('link');
    expect(link.text).toBe('[ `a\\]b` ``c\\[`d``');
    expect(link.tokens).toEqual([
      { type: 'text', raw: '[ ' },
      { type: 'codespan', raw: '`a\\]b`' },
      { type: 'text', raw: ' ' },
      { type: 'codespan', raw: '``c\\[`d``' },
    ]);
    expect(markdowncraft('[`a\\]b`](u "T")')).toEqual([
      { type: 'link', raw: '[`a\\]b`](u "T")', href: 'u', title: 'T', text: '`a\\]b`', tokens: [{ type: 'codespan', raw: '`a\\]b`' }] },
    ]);
  });

  it('ohne Adresse dahinter bleibt es Text', () => {
    expect((markdowncraft('[``a`b`` c] und mehr') as { type: string }[]).some((t) => t.type === 'link')).toBe(false);
  });
});

/**
 * Zufallsprobe gegen CommonMark (remark-parse) mit festem Startwert, damit jeder Lauf dieselben Fälle prüft: Zeilen mit
 * wohlgeformten Links, im Linktext Wörter, maskierte Klammern, Code mit Backticks, Klammern und Rückstrichen im Inhalt,
 * Betonung um Code. Verglichen werden Adresse, Titel und Text jedes Links mit Code und Betonung. marked allein liest
 * etwa die Hälfte dieser Zeilen anders.
 */
describe('Zufallsprobe gegen CommonMark (fester Startwert)', () => {
  const SAAT = 100;
  const ANZAHL = 1500;

  interface MdKnoten {
    type: string;
    url?: string;
    title?: string | null;
    value?: string;
    children?: MdKnoten[];
  }
  /** Text eines Links als Kurzform: Code in geschweiften Klammern, Betonung als `*(...)` und `**(...)`. */
  const cmInhalt = (k: MdKnoten): string => {
    const innen = (k.children ?? []).map(cmInhalt).join('');
    if (k.type === 'text') return k.value!;
    if (k.type === 'inlineCode') return `{${k.value}}`;
    if (k.type === 'emphasis') return `*(${innen})`;
    if (k.type === 'strong') return `**(${innen})`;
    return innen;
  };
  function commonmarkLinks(zeile: string): string[] {
    const links: string[] = [];
    const gehen = (k: MdKnoten) => {
      if (k.type === 'link') links.push(`${k.url} ${k.title ?? ''} :: ${(k.children ?? []).map(cmInhalt).join('')}`);
      else (k.children ?? []).forEach(gehen);
    };
    gehen(unified().use(remarkParse).parse(zeile) as unknown as MdKnoten);
    return links;
  }

  const ENTITAETEN: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
  const entschluesseln = (t: string) => t.replace(/&(?:amp|lt|gt|quot|#39);/g, (e) => ENTITAETEN[e]);
  /** Dieselbe Kurzform aus den Token von MarkdownCraft. */
  const kInhalt = (t: Token): string => {
    const innen = () => ('tokens' in t && t.tokens ? t.tokens.map(kInhalt).join('') : '');
    if (t.type === 'codespan') return `{${entschluesseln(t.text)}}`;
    if (t.type === 'em') return `*(${innen()})`;
    if (t.type === 'strong') return `**(${innen()})`;
    if (t.type === 'text' || t.type === 'escape') return 'tokens' in t && t.tokens ? innen() : entschluesseln(t.text);
    return innen();
  };
  const kern = erstelleMarkedKern();
  function markdowncraftLinks(zeile: string): string[] {
    const links: string[] = [];
    const gehen = (t: Token) => {
      if (t.type === 'link') links.push(`${t.href} ${t.title ?? ''} :: ${(t.tokens ?? []).map(kInhalt).join('')}`);
      else if ('tokens' in t && t.tokens) t.tokens.forEach(gehen);
    };
    new kern.instanz.Lexer(kern.instanz.defaults).inlineTokens(zeile).forEach(gehen);
    return links;
  }

  const r = zufall(SAAT);
  const wahl = <T,>(liste: T[]) => liste[Math.floor(r() * liste.length)];
  /** Code mit dem kürzesten Zaun, der im Inhalt nicht vorkommt; Leerzeichen innen, wo der Inhalt sie verlangt. */
  function code(): string {
    let inhalt = '';
    for (let n = 1 + Math.floor(r() * 5); n > 0; n--) inhalt += wahl(['a', ' ', '`', '``', '[', ']', '(', ')', '\\', '*', '_', 'b']);
    if (!inhalt.trim()) inhalt = 'x';
    const laengen = (inhalt.match(/`+/g) ?? []).map((folge) => folge.length);
    let zaun = 1;
    while (laengen.includes(zaun)) zaun++;
    const polster = /^[` ]|[` ]$/.test(inhalt) ? ' ' : '';
    return '`'.repeat(zaun) + polster + inhalt + polster + '`'.repeat(zaun);
  }
  function linktext(): string {
    const teile: string[] = [];
    for (let n = 1 + Math.floor(r() * 4); n > 0; n--) {
      const art = r();
      if (art < 0.45) teile.push(code());
      else if (art < 0.75) teile.push(wahl(['a', 'b c', 'é', 'x-y', '1', '(', ')', '!']));
      else if (art < 0.85) teile.push(wahl(['\\[', '\\]', '\\`', '\\*']));
      else {
        const begrenzer = wahl(['*', '**']);
        teile.push(`${begrenzer}${code()}${wahl(['', ' a'])}${begrenzer}`);
      }
    }
    return teile.join(' ');
  }

  it(`${ANZAHL} Zeilen: Links, Adressen, Titel und Text wie CommonMark`, () => {
    const abweichend: string[] = [];
    for (let k = 0; k < ANZAHL; k++) {
      let zeile = r() < 0.5 ? 'Vor ' : '';
      for (let m = 1 + Math.floor(r() * 2); m > 0; m--) {
        zeile += `[${linktext()}]${wahl(['(https://b.de)', '(u "T")', '(<a b>)', '(../S.md#x)'])}${wahl([' ', ' und ', ' `z` '])}`;
      }
      const [cm, kt] = [JSON.stringify(commonmarkLinks(zeile)), JSON.stringify(markdowncraftLinks(zeile))];
      if (kt !== cm) abweichend.push(`${zeile}\n  CommonMark ${cm}\n  MarkdownCraft   ${kt}`);
    }
    expect(abweichend).toEqual([]);
  });
});
