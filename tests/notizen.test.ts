/**
 * Notizen statt HTML (docs/FORMAT.md, "Notizen"). Je Form:
 * - neu geschrieben genau in der Schreibweise von FORMAT.md, ohne HTML;
 * - Lesen und Neuschreiben ergibt dasselbe Dokument;
 * - ein CommonMark-Leser (remark-parse) sieht den Text als Text, die Notizen nur als Kommentare;
 * - von einem anderen Programm verwaiste Notizen bleiben als Kommentar stehen, kein Text geht verloren;
 * - die älteren HTML-Formen werden gelesen und neu in der neuen Form geschrieben.
 */
import { describe, expect, it } from 'vitest';
import { Editor, type JSONContent } from '@tiptap/core';
import { Markdown } from '@tiptap/markdown';
import type { marked } from 'marked';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { erstelleMarkedKern, MarkdownBruecke } from '../src/markdown';
import { basisPaket } from '../src/editor/erweiterungen/basis';
import { wikiTextKodieren } from '../src/editor/erweiterungen/basis/links';
import { bloeckePaket } from '../src/editor/erweiterungen/bloecke';
import { medienPaket } from '../src/editor/erweiterungen/medien';
import { kontext } from './bloecke-hilfe';

function bruecke(): MarkdownBruecke {
  const kern = erstelleMarkedKern();
  const pakete = [basisPaket(kontext), bloeckePaket(kontext), medienPaket(kontext)];
  const editor = new Editor({
    element: null,
    extensions: [
      ...pakete.flatMap((p) => p.erweiterungen),
      Markdown.configure({ marked: kern.instanz as unknown as typeof marked, indentation: { style: 'space', size: 2 } }),
    ],
  });
  return new MarkdownBruecke({ manager: editor.markdown!, kern, schema: editor.schema, rohblock: 'rohblock', textKodierung: wikiTextKodieren });
}

const b = bruecke();
const doc = (markdown: string) => b.laden(markdown).toJSON() as JSONContent;
const frisch = (markdown: string) => b.frischSchreiben(b.laden(markdown));

/** Neu geschrieben genau so, und erneut gelesen dasselbe Dokument. */
function rundlauf(markdown: string): void {
  const eingabe = `${markdown}\n`;
  expect(frisch(eingabe)).toBe(eingabe);
  expect(doc(frisch(eingabe))).toEqual(doc(eingabe));
}

interface MdKnoten {
  type: string;
  value?: string;
  children?: MdKnoten[];
}

/** Sichtbarer Text eines CommonMark-Baums (Kommentare zählen nicht) und ob HTML außer Kommentaren vorkommt. */
function commonmark(markdown: string): { text: string; html: string[] } {
  const html: string[] = [];
  const text = (k: MdKnoten): string => {
    if (k.type === 'html') {
      if (!/^<!--[\s\S]*-->$/.test(k.value ?? '')) html.push(k.value ?? '');
      return '';
    }
    if (k.type === 'break') return '\n';
    return k.value ?? (k.children ?? []).map(text).join(k.type === 'root' ? '\n' : '');
  };
  return { text: text(unified().use(remarkParse).parse(markdown) as unknown as MdKnoten), html };
}

function marken(k: JSONContent, liste: string[] = []): string[] {
  for (const m of k.marks ?? []) liste.push(m.attrs && Object.values(m.attrs).some((w) => w) ? `${m.type}:${Object.values(m.attrs).filter((w) => w).join(',')}` : m.type);
  (k.content ?? []).forEach((kind) => marken(kind, liste));
  return liste;
}

describe('Notizen im Text', () => {
  it('Status: fetter Text mit Notiz, auch mit Satzzeichen und Leerraum am Rand', () => {
    rundlauf('**IN ARBEIT**<!-- kt:status gelb --> und **FERTIG**<!-- kt:status gruen -->');
    rundlauf('Stand **A\\*B \\<C\\> \\& \\_d\\_ \\=\\= \\$**<!-- kt:status rot -->');
    rundlauf('**&#32;x&#32;**<!-- kt:status blau -->');
    const status = doc('**IN ARBEIT**<!-- kt:status gelb -->\n').content?.[0].content?.[0];
    expect(status).toMatchObject({ type: 'status', attrs: { farbe: 'gelb', text: 'IN ARBEIT' } });
    expect(commonmark('**IN ARBEIT**<!-- kt:status gelb -->\n')).toEqual({ text: 'IN ARBEIT', html: [] });
  });

  it('Status mit unbekannter Farbe bleibt, ohne Notiz ist es nur fett', () => {
    rundlauf('**X**<!-- kt:status tuerkis -->');
    expect(doc('**X** <!-- kt:status gelb -->\n').content?.[0].content?.map((k) => k.type)).toEqual(['text', 'text', 'rohtext']);
  });

  it('farbige Markierung als Anhang, gelb ohne Notiz, `=` im Inneren erlaubt', () => {
    rundlauf('==gelb== und ==blau==<!-- kt:mark blau --> und ==a=b==<!-- kt:mark rot -->');
    expect(marken(doc('==a==<!-- kt:mark blau --> ==b==\n'))).toEqual(['highlight:blau', 'highlight']);
    expect(frisch('==a==<!-- kt:mark gelb -->\n')).toBe('==a==\n');
    expect(commonmark('==blau==<!-- kt:mark blau -->\n')).toEqual({ text: '==blau==', html: [] });
  });

  it('Textfarbe und Unterstreichung als Spannen, auch ineinander und mit Markdown darin', () => {
    rundlauf('Ein <!-- kt:farbe rot -->roter<!-- /kt:farbe --> und <!-- kt:u -->unterstrichener<!-- /kt:u --> Text');
    // Marken stehen in der Reihenfolge des Schemas: fett außen, dann Unterstreichung, dann Farbe.
    rundlauf('x **<!-- kt:u --><!-- kt:farbe blau -->fett<!-- /kt:farbe --><!-- /kt:u -->** y');
    expect(doc('x <!-- kt:u --><!-- kt:farbe blau -->**fett**<!-- /kt:farbe --><!-- /kt:u --> y\n')).toEqual(
      doc('x **<!-- kt:u --><!-- kt:farbe blau -->fett<!-- /kt:farbe --><!-- /kt:u -->** y\n'),
    );
    expect(marken(doc('&#8288;<!-- kt:farbe lila -->a<!-- /kt:farbe -->\n'))).toEqual(['textfarbe:lila']);
    expect(commonmark('Ein <!-- kt:farbe rot -->roter<!-- /kt:farbe --> Text\n')).toEqual({ text: 'Ein roter Text', html: [] });
  });

  it('Spanne am Zeilenanfang steht hinter dem Schutz, auch nach einem Umbruch und im Listenpunkt', () => {
    rundlauf('&#8288;<!-- kt:u -->vorn<!-- /kt:u --> dahinter');
    rundlauf('a\\\n&#8288;<!-- kt:farbe rot -->b<!-- /kt:farbe -->');
    rundlauf('- &#8288;<!-- kt:u -->Punkt<!-- /kt:u -->');
    expect(commonmark('&#8288;<!-- kt:u -->vorn<!-- /kt:u --> dahinter\n')).toEqual({ text: '⁠vorn dahinter', html: [] });
    expect(doc('&#8288;<!-- kt:u -->vorn<!-- /kt:u -->\n').content?.[0].content?.[0].text).toBe('vorn');
  });

  it('verwaiste Notizen bleiben als Kommentar, der Text bleibt', () => {
    const ohneEnde = '<!-- kt:farbe rot -->Text ohne Ende\n';
    expect(b.schreiben(b.laden(ohneEnde))).toBe(ohneEnde);
    expect(doc(`a ${ohneEnde}`).content?.[0].content?.map((k) => k.type)).toEqual(['text', 'rohtext', 'text']);
    const ohneAnfang = 'Text ohne Anfang<!-- /kt:u -->\n';
    expect(frisch(ohneAnfang)).toBe(ohneAnfang);
    expect(frisch('a <!-- kt:farbe tuerkis -->b<!-- /kt:farbe -->\n')).toBe('a <!-- kt:farbe tuerkis -->b<!-- /kt:farbe -->\n');
  });

  it('Zeilenumbruch als Rückstrich, am Absatzende entfällt er', () => {
    rundlauf('erste\\\nzweite\\\n\\\nvierte');
    rundlauf('Rückstrich \\\\\\\nneue Zeile');
    expect(frisch('a  \nb\n')).toBe('a\\\nb\n');
    expect(frisch('a<br>b\n')).toBe('a\\\nb\n');
    expect(frisch('a<br><br>\n')).toBe('a\n');
  });

  it('Überschrift und Titel eines Aufklappers sind eine Zeile', () => {
    expect(frisch('## a<br>b\n')).toBe('## a b\n');
  });
});

describe('Notizen in Zeilen', () => {
  it('Ausrichtung in der Zeile davor', () => {
    rundlauf('<!-- kt:mitte -->\nMittig');
    rundlauf('<!-- kt:rechts -->\n## Rechts');
    rundlauf('<!-- kt:block -->\nBlocksatz');
    expect(doc('<!-- kt:mitte -->\nA\n').content?.[0].attrs?.textAlign).toBe('center');
    expect(doc('<!-- kt:mitte -->\n\nA\n').content?.[0].attrs?.textAlign).toBe('center');
    expect(commonmark('<!-- kt:mitte -->\nMittig\n')).toEqual({ text: '\nMittig', html: [] });
  });

  it('Ausrichtung ohne passenden Block bleibt als Kommentar', () => {
    const md = '<!-- kt:mitte -->\n- Liste\n';
    expect(b.schreiben(b.laden(md))).toBe(md);
    expect(frisch(md)).toBe('<!-- kt:mitte -->\n\n- Liste\n');
  });

  it('Seitenumbruch', () => {
    rundlauf('Vorher\n\n<!-- kt:seitenumbruch -->\n\nNachher');
    expect(doc('<!-- kt:seitenumbruch -->\n').content?.[0].type).toBe('seitenumbruch');
  });

  it('ältere HTML-Formen werden gelesen und neu ohne HTML geschrieben', () => {
    const alt = [
      '<u>u</u> <mark class="kt-mark-blau">m</mark> <mark class="kt-mark-gelb">g</mark> <span class="kt-farbe-rot">f</span> <span class="kt-status kt-gruen">FERTIG</span> a<br>b',
      '',
      '<div align="center">',
      '',
      'Mittig',
      '',
      '</div>',
      '',
      '<div class="kt-umbruch"></div>',
      '',
    ].join('\n');
    const neu = frisch(alt);
    expect(neu).toBe(
      [
        '&#8288;<!-- kt:u -->u<!-- /kt:u --> ==m==<!-- kt:mark blau --> ==g== <!-- kt:farbe rot -->f<!-- /kt:farbe --> **FERTIG**<!-- kt:status gruen --> a\\',
        'b',
        '',
        '<!-- kt:mitte -->',
        'Mittig',
        '',
        '<!-- kt:seitenumbruch -->',
        '',
      ].join('\n'),
    );
    expect(commonmark(neu).html).toEqual([]);
    expect(b.schreiben(b.laden(alt))).toBe(alt);
  });
});

/** Dokument aus Knoten, wie der Editor es baut (ohne Umweg über Markdown). */
function editorDoc(...absatz: JSONContent[]) {
  return b.laden('x\n').type.schema.nodeFromJSON({ type: 'doc', content: [{ type: 'paragraph', content: absatz }] });
}
const text = (inhalt: string, ...marks: JSONContent['marks'] & object) => ({ type: 'text', text: inhalt, marks });

describe('Gegenprüfung', () => {
  it('ein Block, der mit einer Notiz beginnt, bleibt in jedem Behälter wörtlich mit seinen Kommentaren', () => {
    // Ohne `&#8288;` ist die Zeile für CommonMark ein HTML-Block. Oben im Dokument blieb er schon als Rohblock; in
    // Liste, Zitat, Aufklapper und Spalte las der HTML-Leser von Tiptap nur den Text, die Notizen verschwanden.
    const spanne = '<!-- kt:u -->b<!-- /kt:u -->';
    for (const md of [
      `- a\n\n  ${spanne}\n`,
      `> ${spanne}\n`,
      `:::details T\n\n${spanne}\n\n:::\n`,
      `::::spalten gleich\n\n:::spalte\n\n${spanne}\n\n:::\n\n:::spalte\n\nx\n\n:::\n\n::::\n`,
      '- a\n\n  <!-- kt:farbe rot -->Anfang ohne Ende\n',
    ]) {
      expect(frisch(md), md).toContain(md.includes('Anfang') ? '<!-- kt:farbe rot -->Anfang ohne Ende' : spanne);
      expect(doc(frisch(md)), md).toEqual(doc(md));
    }
    expect(frisch('> a\n> <!-- kt:farbe rot -->b<!-- /kt:farbe -->\n')).toBe('> a\n>\n> <!-- kt:farbe rot -->b<!-- /kt:farbe -->\n');
  });

  it('Auszeichnung über einem Wiki-Link steht außen, Ziel und Text bleiben', () => {
    // Der Leser liest den Text eines Wiki-Links wörtlich; innen stehende Notizen wurden Text, bei `[[Seite]]` sogar
    // Teil des Ziels.
    rundlauf('a <!-- kt:farbe rot -->[[Seite]]<!-- /kt:farbe --> b');
    rundlauf('a <!-- kt:u -->[[Seite|Text]]<!-- /kt:u --> und ==[[Seite#Anker|Text]]==<!-- kt:mark blau --> und **[[Seite]]**');
    expect(frisch('a <span class="kt-farbe-rot">[[Seite|Text]]</span> b\n')).toBe('a <!-- kt:farbe rot -->[[Seite|Text]]<!-- /kt:farbe --> b\n');
    const link = { type: 'link', attrs: { href: 'Seite', schreibweise: 'wiki' } };
    // Teilt eine Marke den Linktext, wird jedes Stück ein Link auf dasselbe Ziel.
    const geteilt = b.frischSchreiben(editorDoc(text('fe', link, { type: 'bold' }), text('tt', link)));
    expect(geteilt).toBe('**[[Seite|fe]]**[[Seite|tt]]\n');
    expect(doc(geteilt).content?.[0].content).toMatchObject([
      { text: 'fe', marks: [{ type: 'link', attrs: { href: 'Seite' } }, { type: 'bold' }] },
      { text: 'tt', marks: [{ type: 'link', attrs: { href: 'Seite' } }] },
    ]);
    expect(commonmark('a <!-- kt:farbe rot -->[[Seite]]<!-- /kt:farbe --> b\n')).toEqual({ text: 'a [[Seite]] b', html: [] });
  });

  it('ein Status direkt nach fettem oder kursivem Text bleibt ein Status', () => {
    // `**x****S**` läsen CommonMark und MarkdownCraft als einen fetten Text; das unsichtbare Zeichen trennt beide.
    const status = { type: 'status', attrs: { farbe: 'gelb', text: 'S' } };
    for (const [marken, sterne] of [[['bold'], '**x**'], [['italic'], '*x*'], [['bold', 'italic'], '***x***']] as const) {
      const md = b.frischSchreiben(editorDoc(text('x', ...marken.map((type) => ({ type }))), status));
      expect(md).toBe(`${sterne}&#8288;**S**<!-- kt:status gelb -->\n`);
      expect(doc(md).content?.[0].content?.[1]).toMatchObject(status);
      expect(commonmark(md).text).toBe('x\u2060S');
    }
    rundlauf('**Stand:**&#8288;**FERTIG**<!-- kt:status gruen --> und **x** **S**<!-- kt:status rot -->');
    expect(b.frischSchreiben(editorDoc(text('x'), status))).toBe('x**S**<!-- kt:status gelb -->\n');
  });

  it('Gleichheitszeichen am Rand und doppelt in einer Markierung bleiben Text', () => {
    const gelb = { type: 'highlight', attrs: { color: null } };
    for (const [inhalt, md] of [
      ['A=', '==A\\===\n'],
      ['=A', '==\\=A==\n'],
      ['A==B', '==A\\=\\=B==\n'],
      ['a=b', '==a=b==\n'],
    ]) {
      const geschrieben = b.frischSchreiben(editorDoc(text(inhalt, gelb)));
      expect(geschrieben).toBe(md);
      expect(doc(geschrieben).content?.[0].content).toEqual([{ type: 'text', text: inhalt, marks: [{ type: 'highlight', attrs: { color: null } }] }]);
    }
  });
});
