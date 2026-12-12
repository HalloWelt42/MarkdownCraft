/**
 * `&`, `<` und `>` im Fließtext stehen wörtlich; maskiert wird nur, wo ein Leser sonst eine Zeichenreferenz,
 * HTML oder einen Autolink erkennen würde (docs/FORMAT.md, "Maskierung", src/markdown/htmlzeichen.ts). Je Fall gilt:
 * - MarkdownCraft liest dasselbe Dokument, ein zweites Schreiben ergibt dieselbe Datei;
 * - CommonMark (remark-parse, also micromark) liest denselben Text;
 * - jede Zeichenreferenz ist nötig: Ohne sie läse MarkdownCraft oder CommonMark etwas anderes (Text allein im Absatz);
 * - `>` steht nie als `&gt;`.
 * Die Texte setzt ein Kombinationsgenerator aus Bruchstücken der Formen zusammen (alle Paare, dazu längere mit festem
 * Seed), jeweils in mehreren Lagen: allein, im Satz, fett, an einer Spanne geteilt, nach einem Zeilenumbruch, als
 * Überschrift, in Behältern und in einer GFM-Zelle. Gelesen und geschrieben wird mit der Brücke des Editors.
 */
import { describe, expect, it } from 'vitest';
import { Editor, type JSONContent } from '@tiptap/core';
import { Markdown } from '@tiptap/markdown';
import type { marked } from 'marked';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { characterEntities } from 'character-entities';
import { erstelleMarkedKern } from '../src/markdown';
import { basisPaket } from '../src/editor/erweiterungen/basis';
import { bloeckePaket } from '../src/editor/erweiterungen/bloecke';
import { medienPaket } from '../src/editor/erweiterungen/medien';
import { markdownBruecke } from '../src/editor/dateiform';
import { inlineKlartext, seiteAnalysieren } from '../src/kern/suche';
import { ueberschriftenAusMarkdown } from '../src/oberflaeche/logik/text';
import { kontext } from './bloecke-hilfe';
import { zufall } from './kombinationen-generator';

const editor = (() => {
  const kern = erstelleMarkedKern();
  const pakete = [basisPaket(kontext), bloeckePaket(kontext), medienPaket(kontext)];
  const e = new Editor({
    element: null,
    extensions: [...pakete.flatMap((p) => p.erweiterungen), Markdown.configure({ marked: kern.instanz as unknown as typeof marked, indentation: { style: 'space', size: 2 } })],
  });
  return { schema: e.schema, bruecke: markdownBruecke(e, kern), manager: e.markdown };
})();

const dokument = (inhalt: JSONContent[]) => editor.schema.nodeFromJSON({ type: 'doc', content: inhalt });
const schreiben = (inhalt: JSONContent[]) => editor.bruecke.frischSchreiben(dokument(inhalt));
const lesen = (markdown: string) => JSON.stringify(editor.bruecke.laden(markdown).toJSON().content);
const normal = (inhalt: JSONContent[]) => JSON.stringify(dokument(inhalt).toJSON().content);

// ---------- Bausteine ----------

const text = (t: string, ...marks: string[]): JSONContent => ({ type: 'text', text: t, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) });
const br: JSONContent = { type: 'hardBreak' };
const absatz = (...inhalt: (JSONContent | string)[]): JSONContent => ({
  type: 'paragraph',
  content: inhalt.filter((t) => t !== '').map((t) => (typeof t === 'string' ? text(t) : t)),
});
const ueberschrift = (t: string): JSONContent => ({ type: 'heading', attrs: { level: 2 }, content: [text(t)] });
const zelle = (inhalt: JSONContent): JSONContent => ({
  type: 'table',
  content: [
    { type: 'tableRow', content: [{ type: 'tableHeader', content: [absatz('Kopf')] }] },
    { type: 'tableRow', content: [{ type: 'tableCell', content: [inhalt] }] },
  ],
});

/** Behälter mit einem Absatz darin; die Hinweisbox liest CommonMark mit ihrer Kopfzeile als einen Absatz. */
const BEHAELTER: Record<string, (inhalt: JSONContent) => JSONContent> = {
  Listenpunkt: (i) => ({ type: 'bulletList', content: [{ type: 'listItem', content: [i] }] }),
  'nummerierter Punkt': (i) => ({ type: 'orderedList', content: [{ type: 'listItem', content: [absatz('Punkt'), i] }] }),
  Aufgabe: (i) => ({ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: false }, content: [i] }] }),
  Zitat: (i) => ({ type: 'blockquote', content: [i] }),
  Hinweisbox: (i) => ({ type: 'hinweisbox', attrs: { typ: 'note', schreibweise: 'note', titel: 'Titel' }, content: [i] }),
  Aufklapper: (i) => ({ type: 'details', content: [{ type: 'detailsSummary', content: [text('Titel')] }, { type: 'detailsContent', content: [i] }] }),
  Spalten: (i) => ({ type: 'spalten', content: [{ type: 'spalte', content: [i] }, { type: 'spalte', content: [absatz('B')] }] }),
};

// ---------- CommonMark ----------

interface MdKnoten {
  type: string;
  value?: string;
  children?: MdKnoten[];
}

/** Inhalt, wie CommonMark ihn zeigt: Text wörtlich, Umbruch als Zeilenwechsel, alles andere als `[art wert inhalt]`. */
function cmInhalt(k: MdKnoten): string {
  if (k.type === 'text') return k.value ?? '';
  if (k.type === 'break') return '\n';
  const innen = (k.children ?? []).map(cmInhalt).join('');
  return `[${[k.type, k.value, innen].filter((t) => t !== undefined && t !== '').join(' ')}]`;
}

const cmBaum = (markdown: string) => unified().use(remarkParse).parse(markdown) as unknown as MdKnoten;
/** Blöcke der obersten Ebene; ein Absatz und eine Überschrift mit ihrem Inhalt, andere als `[art]`. */
const cmBloecke = (markdown: string) =>
  (cmBaum(markdown).children ?? []).map((b) => (b.type === 'paragraph' || b.type === 'heading' ? (b.children ?? []).map(cmInhalt).join('') : `[${b.type}]`));

function cmAbsaetze(k: MdKnoten, aus: string[] = []): string[] {
  if (k.type === 'paragraph') aus.push((k.children ?? []).map(cmInhalt).join(''));
  (k.children ?? []).forEach((kind) => cmAbsaetze(kind, aus));
  return aus;
}

// ---------- Prüfen ----------

/** Schreibt, liest zurück und schreibt noch einmal; liefert die Datei oder einen Befund. */
function rundlauf(inhalt: JSONContent[]): { datei: string; befund: string | null } {
  const datei = schreiben(inhalt);
  if (lesen(datei) !== normal(inhalt)) return { datei, befund: `liest anders: ${JSON.stringify(datei)} ${lesen(datei)}` };
  if (schreiben(JSON.parse(lesen(datei)) as JSONContent[]) !== datei) return { datei, befund: `nicht stabil: ${JSON.stringify(datei)}` };
  if (datei.includes('&gt;')) return { datei, befund: `&gt; in ${JSON.stringify(datei)}` };
  return { datei, befund: null };
}

/**
 * Jede Zeichenreferenz `&lt;` und `&amp;` in der Datei eines Absatzes mit `t` ist nötig: Ersetzt durch das Zeichen
 * selbst, läse MarkdownCraft oder CommonMark etwas anderes.
 */
function unnoetig(datei: string, inhalt: JSONContent[], t: string): string[] {
  const befunde: string[] = [];
  for (const treffer of datei.matchAll(/&lt;|&amp;/g)) {
    const zeichen = treffer[0] === '&lt;' ? '<' : '&';
    const ohne = datei.slice(0, treffer.index) + zeichen + datei.slice(treffer.index + treffer[0].length);
    const gleich = lesen(ohne) === normal(inhalt) && cmBloecke(ohne).join('|') === t;
    if (gleich) befunde.push(`${JSON.stringify(datei)}: ${treffer[0]} an ${treffer.index} unnötig`);
  }
  return befunde;
}

// ---------- Kombinationsgenerator ----------

/** Bruchstücke der Formen: Tag, Endtag, Kommentar, Anweisung, Deklaration, CDATA, Autolink, E-Mail, Referenzen. */
const BRUCHSTUECKE = ['<', '>', '&', 'a', 'B', 'div', 'p', '/', '!', '-', '?', '#', '1', ';', 'amp', 'copy', 'x41', ':', '@', '.', ' ', '"', "'", '=', '[CDATA[', ']]', 'http', '\\'];

/**
 * GFM macht nackte Adressen und E-Mails zu Links (FORMAT.md, "Link extern"); das ist kein Fall dieser Regel. Leerraum am
 * Rand entfernt CommonMark am Zeilenende, er gehört zu "Zeilenanfang".
 */
const NACKTER_LINK = /(?:https?|ftp):\/\/|www\.|[A-Za-z0-9._+-]@[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*[A-Za-z0-9]/i;
const geeignet = (t: string) => t !== '' && t.trim() === t && !NACKTER_LINK.test(t);

/** Alle Paare der Bruchstücke, dazu `anzahl` längere Texte aus 3 bis 6 Stücken (fester Seed). */
function texte(anzahl: number, seed: number): string[] {
  const alle = new Set<string>();
  for (const a of BRUCHSTUECKE) for (const b of BRUCHSTUECKE) if (geeignet(a + b)) alle.add(a + b);
  const r = zufall(seed);
  const ziel = alle.size + anzahl;
  while (alle.size < ziel) {
    let t = '';
    for (let n = 3 + Math.floor(r() * 4); n > 0; n--) t += BRUCHSTUECKE[Math.floor(r() * BRUCHSTUECKE.length)];
    if (geeignet(t)) alle.add(t);
  }
  return [...alle];
}

const TEXTE = texte(3000, 43);
/** Zeit für die großen Durchläufe, auch wenn alle Testdateien zugleich laufen. */
const LANGE = 60_000;

/** Stelle, an der `t` sich teilen lässt, ohne Leerraum am Rand der Stücke; sonst null. */
function teilung(t: string, r: () => number): number | null {
  const stellen = [...t].map((_, i) => i).filter((i) => i > 0 && t[i - 1] !== ' ' && t[i] !== ' ');
  return stellen.length ? stellen[Math.floor(r() * stellen.length)] : null;
}

const SCHUTZ = '⁠';
const UNTER_AUF = '[html <!-- kt:u -->]';
const UNTER_ZU = '[html <!-- /kt:u -->]';

describe(`Kombinationen aus Bruchstücken (${TEXTE.length} Texte)`, () => {
  it('allein im Absatz: Rundlauf, CommonMark liest denselben Text, jede Zeichenreferenz ist nötig', () => {
    const befunde: string[] = [];
    for (const t of TEXTE) {
      const inhalt = [absatz(t)];
      const { datei, befund } = rundlauf(inhalt);
      if (befund) befunde.push(befund);
      else if (cmBloecke(datei).join('|') !== t) befunde.push(`CommonMark ${JSON.stringify(datei)}: ${cmBloecke(datei).join('|')}`);
      else befunde.push(...unnoetig(datei, inhalt, t));
    }
    expect(befunde.slice(0, 20)).toEqual([]);
  }, LANGE);

  it('im Satz, fett, an einer Spanne geteilt, nach einem Zeilenumbruch und als Überschrift', () => {
    const r = zufall(4343);
    const befunde: string[] = [];
    for (const t of TEXTE) {
      const k = teilung(t, r);
      const lagen: [string, JSONContent[], string][] = [
        ['im Satz', [absatz(`Vor ${t} nach`)], `Vor ${t} nach`],
        ['fett', [absatz('Vor ', text(t, 'bold'), ' nach')], `Vor [strong ${t}] nach`],
        ['vor Umbruch', [absatz(t, br, 'Ende')], `${t}\nEnde`],
        ['Überschrift', [ueberschrift(t)], t],
      ];
      // Auch eine Folgezeile `: x`, sonst eine Definitionsliste.
      lagen.push(['nach Umbruch', [absatz('Anfang', br, t)], `Anfang\n${t}`]);
      if (k !== null) {
        const [a, b] = [t.slice(0, k), t.slice(k)];
        lagen.push(['geteilt', [absatz(a, text(b, 'underline'))], `${a}${UNTER_AUF}${b}${UNTER_ZU}`]);
        // Eine Spanne am Zeilenanfang steht hinter dem Schutz `&#8288;`, den CommonMark als Wortverbinder zeigt.
        lagen.push(['geteilt vorn', [absatz(text(a, 'underline'), b)], `${SCHUTZ}${UNTER_AUF}${a}${UNTER_ZU}${b}`]);
      }
      for (const [lage, inhalt, erwartet] of lagen) {
        const { datei, befund } = rundlauf(inhalt);
        const cm = cmBloecke(datei).join('|');
        if (befund) befunde.push(`${lage}: ${befund}`);
        else if (cm !== erwartet) befunde.push(`${lage}: CommonMark ${JSON.stringify(datei)}: ${JSON.stringify(cm)}`);
      }
    }
    expect(befunde.slice(0, 20)).toEqual([]);
  }, LANGE);

  it('in jedem Behälter und in einer GFM-Zelle (jeder fünfte Text)', () => {
    const befunde: string[] = [];
    for (const t of TEXTE.filter((_, i) => i % 5 === 0)) {
      for (const [name, behaelter] of Object.entries(BEHAELTER)) {
        const { datei, befund } = rundlauf([behaelter(absatz(t))]);
        const absaetze = cmAbsaetze(cmBaum(datei));
        // Hinweisbox und Aufgabe kennt CommonMark nicht: Kopfzeile und Kästchen stehen dort im Text des Absatzes.
        const gefunden =
          name === 'Hinweisbox' ? absaetze.some((a) => a.endsWith(`\n${t}`)) : absaetze.includes(name === 'Aufgabe' ? `[ ] ${t}` : t);
        if (befund) befunde.push(`${name}: ${befund}`);
        else if (!gefunden) befunde.push(`${name}: CommonMark ${JSON.stringify(datei)}: ${JSON.stringify(absaetze)}`);
      }
      const { befund } = rundlauf([zelle(absatz(t))]);
      if (befund) befunde.push(`GFM-Zelle: ${befund}`);
    }
    expect(befunde.slice(0, 20)).toEqual([]);
  }, LANGE);
});

// ---------- Schreibweise ----------

describe('Schreibweise', () => {
  const FAELLE: [string, string][] = [
    ['Lokal > Papierkorb', 'Lokal > Papierkorb'],
    ['A & B', 'A & B'],
    ['R&D', 'R&D'],
    ['a < b', 'a < b'],
    ['x <= y und <- und <->', 'x <= y und <- und <->'],
    ['a<b', 'a<b'],
    ['Werte <5.', 'Werte <5.'],
    ['<3', '<3'],
    ['a --> b', 'a --> b'],
    ['&foo; und &copyx;', '&foo; und &copyx;'],
    ['&amp;', '&amp;amp;'],
    ['&copy;', '&amp;copy;'],
    ['&#8288;', '&amp;#8288;'],
    ['&#x41; und &#X41;', '&amp;#x41; und &amp;#X41;'],
    ['x <div> y', 'x &lt;div> y'],
    ['x </p> y', 'x &lt;/p> y'],
    // Geprüft wird das fertige Markdown: Mit dem Rückstrich vor `_` ist es kein Tag mehr.
    ['x <a_b> y', 'x <a\\_b> y'],
    ['x <a:b> y', 'x <a:b> y'],
    ['x <ab:c> y', 'x &lt;ab:c> y'],
    // `https://` ohne Klammern machte GFM zum Link (FORMAT.md, "Link extern"), daher hier ein anderes Schema.
    ['x <irc://beispiel.de> y', 'x &lt;irc://beispiel.de> y'],
    ['x <a@b> y', 'x &lt;a@b> y'],
    ['x <!-- kt:u --> y', 'x &lt;!-- kt:u --> y'],
    ['x <!-- ohne Ende', 'x &lt;!-- ohne Ende'],
    ['x <? a ?> y', 'x &lt;? a ?> y'],
    ['x <!DOCTYPE a> y', 'x &lt;!DOCTYPE a> y'],
    // Mit den Rückstrichen vor den Klammern ist es kein CDATA mehr.
    ['x <![CDATA[ a ]]> y', 'x <!\\[CDATA\\[ a \\]\\]> y'],
    ['x <a title="<"> y', 'x &lt;a title="<"> y'],
    ['x <a b=<c> y', 'x &lt;a b=&lt;c> y'],
    ['\\<div>', '\\\\&lt;div>'],
    ['> Zitat', '\\> Zitat'],
    ['>', '\\>'],
    ['<div x', '&lt;div x'],
    ['</div', '&lt;/div'],
    ['<? x', '&lt;? x'],
    ['<!x', '&lt;!x'],
    ['<pre', '&lt;pre'],
  ];

  it('maskiert nur, wo es nötig ist', () => {
    for (const [t, erwartet] of FAELLE) {
      const { datei, befund } = rundlauf([absatz(t)]);
      expect(befund, t).toBeNull();
      expect(datei, t).toBe(`${erwartet}\n`);
      expect(cmBloecke(datei), datei).toEqual([t]);
    }
  });

  it('ein Zitat am Anfang jeder Zeile, mitten in der Zeile nicht', () => {
    expect(schreiben([absatz('a > b', br, '> c', br, '>> d')])).toBe('a > b\\\n\\> c\\\n\\>> d\n');
    expect(schreiben([ueberschrift('> Titel')])).toBe('## > Titel\n');
    expect(schreiben([zelle(absatz('> Zelle'))])).toContain('| > Zelle |');
  });

  it('Ende eines Stücks mit Auszeichnung: offen, denn der Rest der Zeile könnte die Form vollenden', () => {
    expect(schreiben([absatz(text('a<b', 'bold'))])).toBe('**a&lt;b**\n');
    expect(schreiben([absatz('a<b', text('fett', 'bold'))])).toBe('a&lt;b**fett**\n');
    expect(schreiben([absatz('<a b=', text('x', 'italic'), '>')])).toBe('&lt;a b=*x*>\n');
    expect(schreiben([absatz('a < ', text('b', 'bold'))])).toBe('a < **b**\n');
    // Am Ende des Absatzes oder der Überschrift folgt nichts mehr.
    expect(schreiben([absatz('Text ', text('fett', 'bold'), ' a<b')])).toBe('Text **fett** a<b\n');
    expect(schreiben([ueberschrift('a<b')])).toBe('## a<b\n');
    // `&` braucht das nicht: Jede Auszeichnung beginnt und endet mit Zeichen, die keine Referenz fortsetzen.
    expect(schreiben([absatz(text('R&D', 'bold'), ' und ', text('&am', 'italic'), 'p;')])).toBe('**R&D** und *&am*p;\n');
  });

  it('direkt hinter einer nackten Adresse: `>` und `&` als Zeichenreferenz, sonst läse GFM die Adresse weiter', () => {
    const datei = 'Siehe https://beispiel.de&gt; und https://beispiel.de&amp; oder https://beispiel.de > hier\n';
    const doc = editor.bruecke.laden(datei);
    const neu = editor.bruecke.frischSchreiben(doc);
    expect(neu).toBe(datei);
    expect(lesen(neu)).toBe(JSON.stringify(doc.toJSON().content));
    const link = (href: string): JSONContent => ({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href, schreibweise: 'nackt' } }] });
    for (const [danach, erwartet] of [['> x', '&gt; x'], ['&', '&amp;'], ['& x', '&amp; x']]) {
      const inhalt = [absatz(link('https://beispiel.de'), danach)];
      const geschrieben = schreiben(inhalt);
      expect(geschrieben, danach).toBe(`https://beispiel.de${erwartet}\n`);
      expect(lesen(geschrieben), danach).toBe(normal(inhalt));
    }
    // In anderer Schreibweise endet der Link mit seiner Klammer.
    expect(schreiben([absatz({ ...link('https://beispiel.de'), marks: [{ type: 'link', attrs: { href: 'https://beispiel.de' } }] }, '> x')])).toBe(
      '[https://beispiel.de](https://beispiel.de)> x\n',
    );
  });

  describe('in einer Tabellenzelle wie im Absatz', () => {
    // Die Tabelle schrieb den Inhalt ihrer Zellen ohne deren Absatz als Elternknoten: Die Maskierung fand dort keinen
    // Nachbarn und kein Ende des Absatzes.
    const link: JSONContent = { type: 'text', text: 'https://beispiel.de', marks: [{ type: 'link', attrs: { href: 'https://beispiel.de', schreibweise: 'nackt' } }] };
    const formel: JSONContent = { type: 'inlineMath', attrs: { latex: 'x', doppelt: false } };
    const faelle: [string, JSONContent, string][] = [
      ['hinter einer nackten Adresse', absatz(link, '> x'), '| https://beispiel.de&gt; x |'],
      ['Ziffer hinter einer Formel', absatz('a ', formel, '1 b'), '| a $x$&#49; b |'],
      ['am Ende der Zelle', absatz('a <b'), '| a <b |'],
      ['vor einem Umbruch nicht am Ende', absatz('a <b', br, 'c'), '| a &lt;b<br>c |'],
    ];
    for (const [name, inhalt, erwartet] of faelle) {
      it(name, () => {
        const geschrieben = schreiben([zelle(inhalt)]);
        expect(geschrieben.split('\n')[2]).toBe(erwartet);
        expect(lesen(geschrieben)).toBe(normal([zelle(inhalt)]));
        expect(schreiben(editor.bruecke.laden(geschrieben).toJSON().content)).toBe(geschrieben);
      });
    }
  });

  it('Lage hinter einer Adresse: Aufwand je Textknoten unabhängig von der Zahl der Geschwister', () => {
    // Die Stelle des Knotens unter seinen Geschwistern zu suchen, machte das Schreiben langer Absätze quadratisch.
    type Kodierer = { encodeTextForMarkdown(text: string, knoten: JSONContent, eltern?: JSONContent): string };
    const kodierer = editor.manager as unknown as Kodierer;
    const adresse: JSONContent = { type: 'text', text: 'https://beispiel.de', marks: [{ type: 'link', attrs: { href: 'https://beispiel.de', schreibweise: 'nackt' } }] };
    const inhalt = Array.from({ length: 200_000 }, (_, i): JSONContent => (i % 2 ? { type: 'text', text: '> x' } : { ...adresse }));
    const eltern: JSONContent = { type: 'paragraph', content: inhalt };
    const anfang = performance.now();
    const kodiert = inhalt.map((k) => kodierer.encodeTextForMarkdown(k.text ?? '', k, eltern));
    expect(performance.now() - anfang).toBeLessThan(1500);
    expect(kodiert.slice(0, 2)).toEqual(['https://beispiel.de', '&gt; x']);
    expect(kodiert.at(-1)).toBe('&gt; x');
  });

  it('Code bleibt wörtlich', () => {
    expect(schreiben([absatz(text('<div> &amp; >', 'code'))])).toBe('`<div> &amp; >`\n');
    expect(schreiben([{ type: 'codeBlock', attrs: { language: null }, content: [text('<div> &amp; > x')] }])).toContain('<div> &amp; > x');
  });

  it('jeder Name einer Zeichenreferenz aus HTML5 wird maskiert, andere bleiben', () => {
    const namen = Object.keys(characterEntities);
    expect(namen.length).toBeGreaterThan(2000);
    const datei = schreiben([absatz(namen.map((n) => `&${n};`).join(' '))]);
    expect(datei.match(/&(?!amp;)/g) ?? []).toEqual([]);
    for (const t of ['&foo;', '&Amp;', '&copyx;', '&a1;', '&#;', '&#x;', '&#12345678;', '&#x1234567;', '&amp', '& amp;']) {
      expect(schreiben([absatz(`x ${t}`)]), t).toBe(`x ${t}\n`);
    }
  });

  it('ältere und fremde Formen liest MarkdownCraft weiter', () => {
    const inhalt = normal([absatz('A & B > C <D> &copy;')]);
    for (const datei of ['A &amp; B &gt; C &lt;D&gt; &amp;copy;\n', 'A &#38; B &#62; C &#60;D&#x3E; &#x26;copy;\n', 'A \\& B \\> C \\<D\\> \\&copy;\n']) {
      expect(lesen(datei), datei).toBe(inhalt);
      expect(editor.bruecke.schreiben(editor.bruecke.laden(datei)), datei).toBe(datei);
    }
    expect(schreiben(JSON.parse(inhalt) as JSONContent[])).toBe('A & B > C &lt;D> &amp;copy;\n');
  });
});

// ---------- Notizen ----------

describe('Notizen bleiben eindeutig', () => {
  it('wörtliche Notizzeichen und Schutzzeichen bleiben Text, echte Notizen wirken', () => {
    const woertlich = '<!-- kt:farbe rot -->x<!-- /kt:farbe --> &#8288;<!-- kt:u -->';
    const { datei, befund } = rundlauf([absatz(woertlich)]);
    expect(befund).toBeNull();
    expect(datei).toBe('&lt;!-- kt:farbe rot -->x&lt;!-- /kt:farbe --> &amp;#8288;&lt;!-- kt:u -->\n');
    expect(cmBloecke(datei)).toEqual([woertlich]);
    const echt = rundlauf([absatz(text('rot', 'underline'), ' -->')]);
    expect(echt.befund).toBeNull();
    expect(echt.datei).toBe('&#8288;<!-- kt:u -->rot<!-- /kt:u --> -->\n');
  });

  it('ein wörtliches Zeichen direkt vor einer Notiz bildet mit ihr keine Form', () => {
    for (const vorn of ['<', '<a', '<a b="', '<!x', '<?', '<a@b', '<http:', '&', '&amp']) {
      const { befund } = rundlauf([absatz(`x ${vorn}`, text('u', 'underline'), '>')]);
      expect(befund, vorn).toBeNull();
    }
  });
});

// ---------- Auswertungen ohne Editor ----------

describe('Suche und Gliederung lesen den Text wie der Editor', () => {
  const FAELLE = ['1 < 2 > 0', 'a<b, c>d', 'A & B', 'R&D <-> F&E', '<div> & <!-- x -->', 'x <y> z', 'Lokal > Papierkorb'];

  it('Überschriften: gleicher Text, also gleicher Anker', () => {
    for (const t of FAELLE) {
      const datei = schreiben([ueberschrift(t)]);
      expect(seiteAnalysieren(datei).ueberschriften.map((u) => u.text), datei).toEqual([t]);
      expect(ueberschriftenAusMarkdown(datei).map((u) => u.text), datei).toEqual([t]);
    }
  });

  it('Absätze: `a < b > c` bleibt Text, echte Tags fallen weg', () => {
    for (const t of FAELLE) expect(inlineKlartext(schreiben([absatz(t)]).trim()), t).toBe(t);
    expect(inlineKlartext('a <b>fett</b> c<br>d <!-- kt:u -->')).toBe('a fett c d ');
  });
});
