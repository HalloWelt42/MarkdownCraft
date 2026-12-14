/**
 * und: Formeln und Einheiten in ihrem Umfeld beim Schreiben (src/markdown/umfeld.ts, docs/FORMAT.md
 * "Formel im Text"). Maskierung und Auszeichnung sahen je nur ihren eigenen Knoten: `$$x$$ und` wurde zu `\$$x$$ und`
 * (Formel verloren), ein `$` im Text vor einer Formel bildete mit ihr eine neue (`a $b $x$ c`), und eine fette Formel vor
 * einer Ziffer verlor Fett. Geprüft wird:
 * - die Fälle aus den Karten und ihre Verwandten: Geschrieben ergibt sich das erwartete Markdown, gelesen derselbe
 *   Absatz, und neu geschrieben dasselbe Markdown;
 * - ein `$` öffnet keine Formel, über deren Anfang hinaus seine Marke schließt (`~$~ b$`), wohl aber, wo nur Marken
 *   hinzukommen (`\$a **b$**`);
 * - Fälle aus Zufallsproben, die das Format nicht ganz fasst (Leerraum in Hoch- und Tiefstellung, `~~~`): Sie verlieren
 *   höchstens Marken, nie Text, und neu geschrieben ergibt sich dasselbe Markdown;
 * - Fälle aus Zufallsproben, die schon vorher Text verloren: Ihr Markdown liest sich so, dass es neu geschrieben gleich
 *   bleibt;
 * - die Funde der Gegenprüfung: Code vor einem Zeilenumbruch, `$` vor einer Marke, die der Ausweg abnimmt, Leerraum vor
 *   ausgezeichnetem `$`, `&#8288;` in fremden Dateien und ohne Not, je ein Fall, an dem eine Vereinfachung des Plans
 *   auffiele.
 */
import { describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { Editor, type JSONContent } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { Markdown } from '@tiptap/markdown';
import type { marked } from 'marked';
import { markdownBruecke } from '../src/editor/dateiform';
import { basisPaket } from '../src/editor/erweiterungen/basis';
import { bloeckePaket } from '../src/editor/erweiterungen/bloecke';
import { medienPaket } from '../src/editor/erweiterungen/medien';
import { erstelleMarkedKern } from '../src/markdown';
import { dollarImUmfeld, vertritt } from '../src/markdown/umfeld';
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

type Marke = NonNullable<JSONContent['marks']>[number];
const marken = (liste: (string | Marke)[]) => liste.map((m) => (typeof m === 'string' ? { type: m } : m));
const text = (t: string, ...m: (string | Marke)[]): JSONContent => ({ type: 'text', text: t, ...(m.length ? { marks: marken(m) } : {}) });
const formel = (latex: string, doppelt = false, ...m: (string | Marke)[]): JSONContent => ({ type: 'inlineMath', attrs: { latex, doppelt }, marks: marken(m) });
const status = (...m: (string | Marke)[]): JSONContent => ({ type: 'status', attrs: { farbe: 'rot', text: 'S' }, marks: marken(m) });
const umbruch: JSONContent = { type: 'hardBreak' };
const LINK: Marke = { type: 'link', attrs: { href: 'u', schreibweise: null } };
const ROT: Marke = { type: 'textfarbe', attrs: { farbe: 'rot' } };

const absatz = (inhalt: JSONContent[]) => modell.schema.nodeFromJSON({ type: 'doc', content: [{ type: 'paragraph', content: inhalt }] });
const schreiben = (doc: PmNode) => modell.bruecke.frischSchreiben(doc);
const laden = (markdown: string) => modell.bruecke.laden(markdown);
const EMOJI: Record<string, string> = { smile: '😄' };
/** Text des Dokuments; ein Knoten im Text als er selbst (ein Emoji als sein Zeichen: So liest es der Leser wieder). */
const zeichen = (doc: PmNode) =>
  doc.textBetween(0, doc.content.size, '\n', (k) => (k.type.name === 'emoji' ? (EMOJI[k.attrs.name] ?? '?') : `<${k.type.name} ${JSON.stringify(k.attrs)}>`));

/** Geschrieben ergibt sich `datei`, gelesen derselbe Absatz, neu geschrieben wieder `datei`. */
const rundlauf = (inhalt: JSONContent[], datei: string) => {
  const doc = absatz(inhalt);
  expect(schreiben(doc)).toBe(`${datei}\n`);
  const gelesen = laden(`${datei}\n`);
  expect(gelesen.toJSON(), datei).toEqual(doc.toJSON());
  expect(schreiben(gelesen)).toBe(`${datei}\n`);
};

/** Geschrieben und gelesen bleibt der Text (Marken dürfen entfallen), neu geschrieben dasselbe Markdown. */
const ohneTextverlust = (inhalt: JSONContent[]) => {
  const doc = absatz(inhalt);
  const datei = schreiben(doc);
  const gelesen = laden(datei);
  expect(zeichen(gelesen), datei).toBe(zeichen(doc));
  expect(schreiben(gelesen), datei).toBe(datei);
};

/** Aus Zufallsproben, wie der Generator sie baut. */
const ZUFALL: Record<string, JSONContent[]> = {
  'reich-42-2574': [{"type": "text", "text": "$'@ "}, {"type": "inlineMath", "attrs": {"latex": "x", "doppelt": false}, "marks": [{"type": "textfarbe", "attrs": {"farbe": "rot"}}]}, {"type": "text", "text": "42", "marks": [{"type": "textfarbe", "attrs": {"farbe": "rot"}}]}, {"type": "text", "text": ") "}, {"type": "inlineMath", "attrs": {"latex": "y^2", "doppelt": true}}],
  'gestalt-83-2207': [{"type": "text", "text": "?'1'"}, {"type": "text", "text": "1-'", "marks": [{"type": "strike"}]}, {"type": "inlineMath", "attrs": {"latex": "x", "doppelt": false}, "marks": [{"type": "strike"}]}, {"type": "inlineMath", "attrs": {"latex": "x", "doppelt": false}, "marks": [{"type": "strike"}]}, {"type": "text", "text": "'\"q\"", "marks": [{"type": "strike"}]}],
  'gestalt-43-721': [{"type": "rohtext", "attrs": {"quelle": "<kbd>k</kbd>"}}, {"type": "text", "text": " ', "}, {"type": "text", "text": "42 (", "marks": [{"type": "subscript"}]}, {"type": "text", "text": "?'?", "marks": [{"type": "strike"}, {"type": "subscript"}]}, {"type": "text", "text": " ٣", "marks": [{"type": "strike"}]}, {"type": "text", "text": " - "}, {"type": "text", "text": ";", "marks": [{"type": "italic"}, {"type": "strike"}]}],
  'gestalt-43-2219': [{"type": "inlineMath", "attrs": {"latex": "y^2", "doppelt": true}}, {"type": "text", "text": "Ä"}, {"type": "inlineMath", "attrs": {"latex": "x", "doppelt": false}, "marks": [{"type": "italic"}]}, {"type": "text", "text": "'' ", "marks": [{"type": "italic"}]}, {"type": "inlineMath", "attrs": {"latex": "y^2", "doppelt": true}, "marks": [{"type": "textfarbe", "attrs": {"farbe": "rot"}}, {"type": "italic"}, {"type": "link", "attrs": {"href": "Ziel", "schreibweise": "wiki"}}]}, {"type": "text", "text": "7", "marks": [{"type": "link", "attrs": {"href": "Ziel", "schreibweise": "wiki"}}]}, {"type": "text", "text": "º"}],
  'gestalt-63-2030': [{"type": "text", "text": "ǅ, "}, {"type": "text", "text": "42) ", "marks": [{"type": "subscript"}]}, {"type": "rohtext", "attrs": {"quelle": "<kbd>k</kbd>"}, "marks": [{"type": "strike"}, {"type": "subscript"}]}, {"type": "text", "text": "'", "marks": [{"type": "strike"}, {"type": "subscript"}]}, {"type": "inlineMath", "attrs": {"latex": "x", "doppelt": false}, "marks": [{"type": "strike"}, {"type": "subscript"}]}, {"type": "text", "text": "'µ  ", "marks": [{"type": "strike"}, {"type": "subscript"}]}, {"type": "text", "text": ";", "marks": [{"type": "italic"}, {"type": "strike"}, {"type": "subscript"}]}, {"type": "text", "text": "Ω", "marks": [{"type": "italic"}, {"type": "strike"}]}],
  'text-64-685': [{"type": "text", "text": "1-a-b - ", "marks": [{"type": "italic"}]}, {"type": "text", "text": "(", "marks": [{"type": "italic"}, {"type": "underline"}]}, {"type": "text", "text": " - a-", "marks": [{"type": "italic"}]}, {"type": "text", "text": "Wort", "marks": [{"type": "italic"}, {"type": "subscript"}, {"type": "underline"}]}, {"type": "text", "text": ", (a) ª", "marks": [{"type": "subscript"}]}],
  'gestalt-93-2364': [{"type": "text", "text": "x1 Wort-"}, {"type": "hardBreak"}, {"type": "text", "text": " - (a) "}, {"type": "text", "text": "!", "marks": [{"type": "highlight", "attrs": {"color": null}}]}, {"type": "text", "text": "\"", "marks": [{"type": "highlight", "attrs": {"color": null}}, {"type": "italic"}]}, {"type": "rohtext", "attrs": {"quelle": "[^1]"}, "marks": [{"type": "highlight", "attrs": {"color": null}}, {"type": "italic"}, {"type": "link", "attrs": {"href": "u", "schreibweise": null}}]}, {"type": "rohtext", "attrs": {"quelle": "<kbd>k</kbd>"}, "marks": [{"type": "italic"}]}],
  'reich-62-3071': [{"type": "text", "text": "é", "marks": [{"type": "bold"}, {"type": "italic"}, {"type": "link", "attrs": {"href": "u", "schreibweise": null}}]}, {"type": "text", "text": " ", "marks": [{"type": "bold"}, {"type": "italic"}]}, {"type": "emoji", "attrs": {"name": "smile"}, "marks": [{"type": "bold"}, {"type": "italic"}]}, {"type": "text", "text": "'", "marks": [{"type": "bold"}]}, {"type": "inlineMath", "attrs": {"latex": "x", "doppelt": false}, "marks": [{"type": "bold"}]}, {"type": "text", "text": ") ", "marks": [{"type": "bold"}]}, {"type": "text", "text": "=", "marks": [{"type": "bold"}, {"type": "italic"}]}, {"type": "text", "text": " (", "marks": [{"type": "italic"}]}, {"type": "rohtext", "attrs": {"quelle": "<kbd>"}, "marks": [{"type": "italic"}]}],
  'reich-42-150': [{"type": "text", "text": "|]", "marks": [{"type": "superscript"}]}, {"type": "text", "text": "-^"}, {"type": "text", "text": "a.b", "marks": [{"type": "link", "attrs": {"href": "Ziel", "schreibweise": "wiki"}}]}, {"type": "inlineMath", "attrs": {"latex": "y^2", "doppelt": true}, "marks": [{"type": "link", "attrs": {"href": "Ziel", "schreibweise": "wiki"}}]}, {"type": "text", "text": "# |"}],
  'reich-62-472': [{"type": "text", "text": "\\'", "marks": [{"type": "strike"}]}, {"type": "text", "text": "x@y-", "marks": [{"type": "italic"}, {"type": "strike"}]}, {"type": "text", "text": "$", "marks": [{"type": "italic"}, {"type": "strike"}, {"type": "subscript"}]}, {"type": "text", "text": "  $", "marks": [{"type": "italic"}, {"type": "subscript"}]}, {"type": "text", "text": "a.b", "marks": [{"type": "italic"}]}],
  'reich-82-875': [{"type": "text", "text": "^-"}, {"type": "inlineMath", "attrs": {"latex": "y^2", "doppelt": true}}, {"type": "text", "text": " "}, {"type": "text", "text": "ª ", "marks": [{"type": "highlight", "attrs": {"color": null}}]}, {"type": "hardBreak"}, {"type": "text", "text": "\u200b", "marks": [{"type": "highlight", "attrs": {"color": null}}]}, {"type": "hardBreak"}],
  'gestalt-83-3124': [{"type": "text", "text": "42 ", "marks": [{"type": "strike"}]}, {"type": "rohtext", "attrs": {"quelle": "[^1]"}, "marks": [{"type": "strike"}]}, {"type": "text", "text": "1 (", "marks": [{"type": "strike"}]}, {"type": "text", "text": "x1 (", "marks": [{"type": "superscript"}, {"type": "strike"}]}, {"type": "text", "text": "²", "marks": [{"type": "superscript"}, {"type": "strike"}, {"type": "link", "attrs": {"href": "Ziel", "schreibweise": "wiki"}}]}, {"type": "text", "text": " - ", "marks": [{"type": "superscript"}]}, {"type": "inlineMath", "attrs": {"latex": "x", "doppelt": false}, "marks": [{"type": "superscript"}]}],
  'dollar-307-n12': [{"type": "hardBreak"}, {"type": "text", "text": " \u2060 ", "marks": [{"type": "italic"}]}, {"type": "text", "text": "$a - ", "marks": [{"type": "bold"}, {"type": "italic"}]}, {"type": "inlineMath", "attrs": {"latex": "x", "doppelt": false}, "marks": [{"type": "bold"}, {"type": "italic"}]}, {"type": "text", "text": "1", "marks": [{"type": "bold"}, {"type": "italic"}]}, {"type": "text", "text": "'", "marks": [{"type": "italic"}]}, {"type": "text", "text": "&#8288;-1", "marks": [{"type": "italic"}, {"type": "superscript"}]}],
  'dollar-307-n2': [{"type": "text", "text": "(, .) ", "marks": [{"type": "code"}]}, {"type": "text", "text": "$", "marks": [{"type": "code"}, {"type": "highlight", "attrs": {"color": null}}, {"type": "subscript"}]}, {"type": "text", "text": " ", "marks": [{"type": "subscript"}]}, {"type": "text", "text": "\\$", "marks": [{"type": "subscript"}, {"type": "link", "attrs": {"href": "Ziel", "title": null, "schreibweise": "wiki"}}]}, {"type": "text", "text": " ($$'$$", "marks": [{"type": "subscript"}]}],
  'dollar-307-n3a': [{"type": "text", "text": "$5)'", "marks": [{"type": "superscript"}]}, {"type": "text", "text": "1 1", "marks": [{"type": "bold"}, {"type": "superscript"}]}, {"type": "text", "text": " ", "marks": [{"type": "bold"}]}, {"type": "inlineMath", "attrs": {"latex": "x", "doppelt": false}, "marks": [{"type": "bold"}]}, {"type": "text", "text": ") $5'", "marks": [{"type": "bold"}]}, {"type": "hardBreak"}],
  'dollar-307-n3b': [{"type": "text", "text": "&#8288;", "marks": [{"type": "strike"}]}, {"type": "text", "text": "\\ ", "marks": []}, {"type": "text", "text": "$a ", "marks": [{"type": "subscript"}]}, {"type": "text", "text": "\u2060", "marks": [{"type": "textfarbe", "attrs": {"farbe": "rot"}}, {"type": "subscript"}]}, {"type": "text", "text": " (", "marks": [{"type": "subscript"}]}, {"type": "hardBreak"}],
  'reich-92-2796': [{"type": "text", "text": "1  &amp ", "marks": [{"type": "highlight", "attrs": {"color": null}}]}, {"type": "text", "text": "(a)", "marks": [{"type": "highlight", "attrs": {"color": null}}, {"type": "link", "attrs": {"href": "Ziel", "schreibweise": "wiki"}}]}, {"type": "text", "text": " - $ ", "marks": [{"type": "highlight", "attrs": {"color": null}}]}, {"type": "hardBreak"}, {"type": "text", "text": "$a.", "marks": [{"type": "highlight", "attrs": {"color": null}}, {"type": "link", "attrs": {"href": "Ziel", "schreibweise": "wiki"}}]}, {"type": "text", "text": ", a_b", "marks": [{"type": "link", "attrs": {"href": "Ziel", "schreibweise": "wiki"}}]}],
};

describe('Formel und Text am Anfang eines Absatzes', () => {
  it('eine doppelte Formel vor Text bleibt Formel, kein Formelblock', () => {
    rundlauf([formel('x', true), text(' und')], '$$x$$ und');
    rundlauf([formel('x', true), text('und')], '$$x$$und');
    rundlauf([formel('x', true), umbruch, text('a')], '$$x$$\\\na');
  });
  it('eine doppelte Formel allein im Absatz steht hinter `&#8288;`, sonst wäre sie ein Formelblock', () => {
    rundlauf([formel('x', true)], '&#8288;$$x$$');
  });
  it('Text, der nur wie ein Formelblock aussieht, bleibt Text', () => {
    rundlauf([text('$$'), umbruch, text('a$$')], '\\$$\\\na$$');
    rundlauf([text('$$ a')], '$$ a');
  });
});

describe('`$` im Text mit seinem Umfeld', () => {
  it('vor einer Formel bildet es mit ihr keine neue', () => {
    rundlauf([text('a $b '), formel('x'), text(' c')], 'a \\$b $x$ c');
    // Hier liest der Leser `$$x$` als `$` vor der Formel: Ohne Rückstrich bleibt es, wie es ohne Umfeld war.
    rundlauf([text('$'), formel('x'), text(' c')], '$$x$ c');
    rundlauf(ZUFALL['reich-42-2574'], "\\$'@ <!-- kt:farbe rot -->$x$&#52;2<!-- /kt:farbe -->) $$y^2$$");
  });
  it('direkt an einer Formel verschiebt es ihren Rand nicht', () => {
    rundlauf([formel('x'), text('$ a')], '$x$\\$ a');
    rundlauf([text('a$'), formel('x')], 'a\\$$x$');
  });
  it('mit einem `$` hinter einer Grenze von Marken bildet es keine Formel', () => {
    rundlauf([text('$a '), text('b$', 'bold')], '\\$a **b$**');
    rundlauf([text('$a '), text('b$', 'code')], '\\$a `b$`');
    rundlauf([text('$a '), text('b$', LINK)], '\\$a [b$](u)');
    rundlauf([text('$a '), text('b$', ROT)], '\\$a <!-- kt:farbe rot -->b$<!-- /kt:farbe -->');
    rundlauf([text('$a '), { type: 'rohtext', attrs: { quelle: '<kbd>$</kbd>' } }, text('b$ c')], '\\$a <kbd>$</kbd>b$ c');
  });
  it('schließt seine Marke vor dem zweiten `$`, bleibt es, wie es ist', () => {
    rundlauf([text('$', 'subscript'), text(' b$')], '~$~ b$');
    rundlauf([text('a $', 'highlight'), text(' b$')], '==a $== b$');
  });
});

describe('Formel hinter Formel und Ziffer hinter Formel', () => {
  it('zwei Formeln direkt hintereinander trennt `&#8288;`', () => {
    rundlauf([formel('x'), formel('y')], '$x$&#8288;$y$');
    rundlauf(ZUFALL['gestalt-83-2207'], '?\'1\'~~1-\'$x$&#8288;$x$\'"q"~~');
  });
  it('eine fette Formel vor einer Ziffer behält Fett, die Ziffer steht als Zeichenreferenz', () => {
    rundlauf([text('a '), formel('x', false, 'bold'), text('1 b')], 'a **$x$**&#49; b');
    rundlauf([formel('x', false, 'bold'), text('1')], '**$x$**&#49;');
    rundlauf([text('a '), formel('x', false, 'strike', 'bold'), text('1', 'bold')], 'a **~~$x$~~&#49;**');
  });
});

describe('Zufallsfälle verlieren höchstens Marken, nie Text', () => {
  it.each(['gestalt-43-721', 'gestalt-43-2219', 'gestalt-63-2030', 'text-64-685', 'gestalt-93-2364'])('%s', (name) => ohneTextverlust(ZUFALL[name]));
  it('kursive Formel vor fetter Zahl', () => ohneTextverlust([text('a '), formel('x', false, 'italic'), text('7.', 'bold')]));
  it('reich-62-3071: nur das Emoji wird Text, und das Gelesene schreibt sich gleich', () => {
    const datei = schreiben(absatz(ZUFALL['reich-62-3071']));
    const gelesen = laden(datei);
    expect(zeichen(gelesen), datei).toBe(zeichen(absatz(ZUFALL['reich-62-3071'])));
    const wieder = schreiben(gelesen);
    expect(laden(wieder).toJSON(), wieder).toEqual(gelesen.toJSON());
    expect(schreiben(laden(wieder))).toBe(wieder);
  });
  it.each(['reich-42-150', 'reich-62-472', 'reich-82-875', 'reich-92-2796'])('%s: das Gelesene schreibt sich gleich', (name) => {
    const datei = schreiben(absatz(ZUFALL[name]));
    expect(schreiben(laden(datei)), datei).toBe(datei);
  });
  it.each<[string, JSONContent[]]>([
    ['Status zweimal', [text('1) ', 'italic'), status('italic', 'strike'), text(' b ', 'italic'), status('italic', 'strike'), text(' c', 'italic')]],
    ['Status in Klammern', [text('x ', 'italic'), status('italic', 'strike'), text(' b (', 'italic'), status('italic', 'strike'), text(') c', 'italic')]],
    ['Formel in Klammern', [text('x 1) ', 'italic'), status('italic', 'strike'), text(' b  c (', 'italic'), formel('x', false, 'italic', 'strike'), text(') d', 'italic')]],
    ['Link am Status', [text('x 1) ', 'italic'), status('italic', 'strike', LINK), text(' d', 'italic')]],
  ])(', %s', (_, inhalt) => ohneTextverlust(inhalt));
});

describe(' Gegenprüfung: Code und Zeilenumbruch', () => {
  it('Code, der auf `\\` endet, vor einem Zeilenumbruch bleibt Code, der Umbruch bleibt', () => {
    rundlauf([text('Pfad '), text('C:\\', 'code'), umbruch, text('weiter')], 'Pfad `C:\\`\\\nweiter');
    rundlauf([text('a '), text('b\\', 'code'), umbruch, text('c '), text('d', 'bold')], 'a `b\\`\\\nc **d**');
  });
  it('am Absatzende behält er die Code-Marke (der Umbruch dort entfällt, wie jeder am Absatzende)', () => {
    const datei = schreiben(absatz([text('C:\\', 'code'), umbruch]));
    expect(datei).toBe('`C:\\`\n');
    expect(laden(datei).toJSON().content[0].content).toEqual([text('C:\\', 'code')]);
    expect(schreiben(absatz([text('Pfad '), text('C:\\', 'bold'), umbruch]))).toBe('Pfad **C:\\\\**\n');
  });
});

describe(' Gegenprüfung: `$` und Marken, die das Schreiben verliert', () => {
  it('nimmt der Ausweg eine Marke ab, gilt der Plan der `$` für das, was am Ende dasteht', () => {
    const inhalt = [text('a $b c', 'superscript'), text(' d$')];
    ohneTextverlust(inhalt);
    expect(schreiben(absatz(inhalt))).toBe('a \\$b c d$\n');
    ohneTextverlust([text('a $b c', 'superscript'), text(' d$ e')]);
  });
  it('Leerraum, den die Schachtelung vor ein ausgezeichnetes `$` zieht, trennt es nicht vom Begrenzer', () => {
    const inhalt = [text('$, '), text('a', 'subscript', 'highlight'), text(' $', 'subscript')];
    ohneTextverlust(inhalt);
    expect(schreiben(absatz(inhalt))).toBe('\\$, ~==a==~ ~$~\n');
  });
  it('liest sich eine Auszeichnung doppelt (`~~a ~~b~~ c~~`), gilt der ganze Absatz als falsch gelesen', () => {
    // Doppelt Durchgestrichen ist im Dokument nicht gültig: Der Absatz bliebe beim Laden ein Rohblock.
    const datei = schreiben(absatz(ZUFALL['gestalt-83-3124']));
    expect(laden(datei).firstChild?.type.name, datei).toBe('paragraph');
  });
  it('Abnahme in Stufen, zuletzt am ganzen Absatz: Die Hochstellung über Leerraum entfällt, der Text bleibt', () => {
    // Die Auswege der Schachtelung ließen hier `^` als Text stehen (`(~~^x1 (~~[[Ziel|²]]~~ - $x$^`).
    expect(schreiben(absatz(ZUFALL['gestalt-83-3124']))).toBe('~~42 [^1]1 (x1 ([[Ziel|²]]~~ - $x$\n');
    ohneTextverlust(ZUFALL['gestalt-83-3124']);
  });
  it('Code verliert im Ausweg keine Marke, ein Umbruch am Ende meldet keinen Textverlust', () => {
    // Fälle aus Zufallsproben: Mit einer Abnahme an Code oder einem Fehlalarm am Umbruch stünden hier weniger Marken.
    expect(schreiben(absatz(ZUFALL['dollar-307-n2']))).toBe("`(, .) `~==`$`==~ [[Ziel|\\\\$]] ~(\\$$'$$~\n");
    // Mit dem Umbruch am Ende richtig gelesen behält die Stufe `streng` Fett um Leerraum und Formel.
    expect(schreiben(absatz(ZUFALL['dollar-307-n3a']))).toBe("^\\$5)'^**1 1 $x$) $5'**\n");
    expect(schreiben(absatz(ZUFALL['dollar-307-n3b']))).toBe('~~&amp;#8288;~~\\\\ ~$a~ <!-- kt:farbe rot -->~⁠~<!-- /kt:farbe --> ~(~\n');
  });
  it('ein `$` im Text neben anderen Knoten prüft der Leser auch ohne Rückstrich im Plan', () => {
    expect(schreiben(absatz(ZUFALL['dollar-307-n12']))).toBe("\\\n&#32;*⁠* ***\\$a - $x$&#49;**'^&amp;#8288;-1^*\n");
  });
  it('Formel hinter Formel: der Wortverbinder zwischen ihnen schließt kein `$` aus dem Text davor', () => {
    const inhalt = [text('&#8288;$a - $) '), formel('x'), formel('x'), formel('x'), text(' - '), text('(', 'highlight')];
    ohneTextverlust(inhalt);
    expect(schreiben(absatz(inhalt))).toBe('&amp;#8288;\\$a - \\$) $x$&#8288;$x$&#8288;$x$ - ==(==\n');
  });
});

describe(' Gegenprüfung: `&#8288;` vor einer Formel', () => {
  const inhaltVon = (datei: string) => laden(datei).toJSON().content;
  /** Inhalt eines Textblocks kurz: Text wie er ist, eine Formel als `<$x>` oder `<$$x>`. */
  const kurz = (inhalt: JSONContent[]) => inhalt.map((k) => (k.type === 'text' ? k.text : `<${k.attrs?.doppelt ? '$$' : '$'}${k.attrs?.latex}>`));
  it('in fremden Dateien bleibt es Text, wo MarkdownCraft es nicht setzt', () => {
    expect(kurz(inhaltVon('Wort&#8288;$x$\n')[0].content)).toEqual(['Wort\u2060', '<$x>']);
    expect(kurz(inhaltVon('# Titel&#8288;$x$\n')[0].content)).toEqual(['Titel\u2060', '<$x>']);
    expect(kurz(inhaltVon('- a&#8288;$x$\n')[0].content[0].content[0].content)).toEqual(['a\u2060', '<$x>']);
    expect(kurz(inhaltVon('| a |\n| - |\n| b&#8288;$x$ |\n')[0].content[1].content[0].content[0].content)).toEqual(['b\u2060', '<$x>']);
    expect(kurz(inhaltVon('[a](u)&#8288;$x$\n')[0].content.slice(1))).toEqual(['\u2060', '<$x>']);
    expect(kurz(inhaltVon('a &#8288;$$x$$\n')[0].content)).toEqual(['a \u2060', '<$$x>']);
  });
  it('zwei hintereinander bleiben beide', () => {
    expect(kurz(inhaltVon('$x$&#8288;&#8288;$y$\n')[0].content)).toEqual(['<$x>', '\u2060\u2060', '<$y>']);
  });
  it('wo MarkdownCraft es setzt, nimmt der Leser es mit der Formel', () => {
    expect(kurz(inhaltVon('$x$&#8288;$y$\n')[0].content)).toEqual(['<$x>', '<$y>']);
    expect(kurz(inhaltVon('&#8288;$$x$$\n')[0].content)).toEqual(['<$$x>']);
  });
  it('steht nur, wo die Formeln ohne Zeichen einer Marke aneinanderstoßen', () => {
    rundlauf([formel('x'), formel('y', false, 'bold')], '$x$**$y$**');
    rundlauf([formel('x', false, 'bold'), formel('y')], '**$x$**$y$');
    rundlauf([formel('x'), formel('y', false, LINK)], '$x$[$y$](u)');
    rundlauf([formel('x', false, 'bold'), formel('y', false, 'bold')], '**$x$&#8288;$y$**');
    rundlauf(ZUFALL['gestalt-83-2207'], '?\'1\'~~1-\'$x$&#8288;$x$\'"q"~~');
  });
});

describe(' Gegenprüfung: Plan der `$` im Einzelnen', () => {
  // Je Fall liest sich der Absatz ohne Rückstriche über Knotengrenzen falsch (`c$$y$`): Es gilt der Plan.
  it('ein Rückstrich macht ein früheres `$` zum Anfang einer Formel', () => {
    rundlauf([text('$a $'), formel('y')], '\\$a \\$$y$');
  });
  it('vor einem `$` hinter einem Zeilenumbruch steht kein Rückstrich: Dort schließt keine Formel', () => {
    rundlauf([text('c$'), formel('y'), text(' $a'), umbruch, text('$')], 'c\\$$y$ $a\\\n$');
  });
  it('ein `$`, dessen Formel am Anfang eines Geschwisters mit anderer Marke schlösse, bleibt', () => {
    rundlauf([text('a $b', 'bold'), text('$ c e$'), formel('y')], '**a $b**$ c e\\$$y$');
  });
  it('Code steht im Bild mit seinen Zäunen und wörtlich', () => {
    rundlauf([text('c$'), formel('y'), text(' $a '), text(' $', 'code'), text(' d')], 'c\\$$y$ $a ` $` d');
    rundlauf([text('c$'), formel('y'), text(' $a '), text('b $', 'code'), text(' d')], 'c\\$$y$ $a `b $` d');
  });
  it('ein Stück hinter Leerraum steht nicht dort, wo sein Knoten steht (keine Zeichenreferenz ohne Not)', () => {
    rundlauf([formel('x', false, 'bold'), text(' 1', 'bold')], '**$x$ 1**');
  });
  it('der Plan geht von rechts nach links: ein `$`, das keine Formel mehr öffnet, bleibt ohne Rückstrich', () => {
    rundlauf([text('( - $$, a$  \\&#8288;'), text('a', 'strike'), text('( '), formel('x')], '( - \\$\\$, a$  \\\\&amp;#8288;~~a~~( $x$');
  });
  it('zwischen zwei Formeln steht im Bild der Wortverbinder: Das `$` dahinter schließt nichts', () => {
    rundlauf([text('\\$ ('), text('$5-$5) ', LINK), formel('x', false, LINK), formel('x', false, LINK), text('-$', LINK)], '\\\\$ ([\\$5-\\$5) $x$&#8288;$x$-$](u)');
  });
  it('liest sich der Absatz nur mit dem Rückstrich an jedem `$` richtig, steht er an jedem', () => {
    rundlauf([text('$$, '), text('$$ (\\', 'italic'), text('42 - \\$')], '\\$\\$, <em>&#36;&#36; (&#92;</em>42 - \\\\\\$');
  });
  it('ein Stück eines Knotens zählt seine `$` ab seinem Versatz', () => {
    const knoten = { type: 'text', text: 'a$ und $y$' };
    const eltern = { type: 'paragraph', content: [knoten] };
    const kopie = vertritt({ type: 'text', text: '$y$' }, knoten, 7);
    expect(dollarImUmfeld('$y$', kopie, eltern, () => null)).toBe('\\$y$');
    expect(dollarImUmfeld('a$ und ', vertritt({ type: 'text', text: 'a$ und ' }, knoten), eltern, () => null)).toBe('a$ und ');
  });
});

describe('Der Text bleibt, notfalls ohne Marken', () => {
  it('entfällt die Hochstellung an einer Formel, trennt der Wortverbinder sie von der Formel davor', () => {
    // Die Hochstellung an `a` bleibt: Nur an der Formel entfällt sie, nicht im ganzen Absatz (`textgleich`).
    const inhalt = [text('a', 'superscript'), text(' $5-'), formel('x'), formel('y^2', true, 'superscript')];
    expect(schreiben(absatz(inhalt))).toBe('^a^ \\$5-$x$&#8288;$$y^2$$\n');
    ohneTextverlust(inhalt);
  });
  it('die Stufen der `$` wählen zuerst nach dem Text, dann nach den Marken', () => {
    // Die Tiefstellung über Leerraum entfällt in jeder Stufe; nur `alle` behält den Text.
    const inhalt = [text('b '), text('\\$) Wort', 'subscript'), text('  '), text('a$', 'strike')];
    expect(schreiben(absatz(inhalt))).toBe('b \\\\\\$) Wort  ~~a$~~\n');
    ohneTextverlust(inhalt);
  });
  it('einen Zeilenumbruch am Ende liest die Probe der Stufen wie davor', () => {
    const inhalt = [umbruch, text('  '), text('\\$) Wort', 'subscript'), text('  '), text('a$  ', 'strike'), umbruch];
    expect(schreiben(absatz(inhalt))).toBe('\\\n&#32; \\\\\\$) Wort  ~~a$~~  \n');
  });
  it('liest sich der Text sonst anders, entfallen die Marken einer Art, zuerst der an den wenigsten Zeichen', () => {
    const inhalt = [text("~-_'"), text('^ ', 'subscript'), text(']', 'superscript', 'subscript'), text(' a', 'superscript')];
    expect(schreiben(absatz(inhalt))).toBe("\\~-\\_'^ ^\\]^ ^a^\n");
    ohneTextverlust(inhalt);
  });
  it('eine doppelt gelesene Auszeichnung zählt als anders gelesener Text: Der Absatz würde sonst ein Rohblock', () => {
    // `*! ((a)-)*é*,-==über==*` läse `über` doppelt kursiv.
    const inhalt = [text('! ((a)-)', 'italic'), text('é'), text(',-', 'italic'), text('über', { type: 'highlight', attrs: { color: null } }, 'italic')];
    const datei = schreiben(absatz(inhalt));
    expect(datei).toBe('! ((a)-)é,-==über==\n');
    expect(laden(datei).firstChild?.type.name).toBe('paragraph');
    ohneTextverlust(inhalt);
  });
  it('vorher hilft strenge Maskierung ohne Verlust: ein `^`, das über die Grenze seines Knotens öffnete', () => {
    rundlauf([text('x '), text("^'", LINK), text('^ (#) w', LINK, 'strike')], "x [\\^'~~\\^ (#) w~~](u)");
    rundlauf([text('a: (^'), { type: 'rohtext', attrs: { quelle: '[^1]' } }, text('-')], 'a: (\\^[^1]-');
  });
});

describe('Laufzeit wächst mit dem Absatz linear', () => {
  /** Beste von drei Messungen für Schreiben und Lesen: Unter Last streut jede einzelne. */
  const dauer = (inhalt: JSONContent[]) => {
    const doc = absatz(inhalt);
    let beste = Number.POSITIVE_INFINITY;
    for (let i = 0; i < 3; i++) {
      const anfang = performance.now();
      laden(schreiben(doc));
      beste = Math.min(beste, performance.now() - anfang);
    }
    return beste;
  };
  const FAELLE: [string, (n: number) => JSONContent[]][] = [
    // Jedes `$` bekommt einen Rückstrich: marked fragt an jedem die Anfänge aller Tokenizer und verdeckt jedes.
    ['viele `$` im Text', (n) => [text('$a b c d '.repeat(n)), formel('x')]],
    ['Text und Fett mit `$` im Wechsel', (n) => Array.from({ length: n / 10 }, () => [text('a $b c w w w '), text('$d e', 'bold')]).flat()],
  ];
  it('maskierte Zeichen verdeckt MarkdownCraft wie marked: `\~` vor `*` schließt keine Betonung', () => {
    // Ohne Verdecken stünde dort `~`, das marked neben `*` wie einen Buchstaben nimmt.
    expect(laden('x~*(\\~*b~\n').toJSON().content[0].content).toEqual([text('x'), text('*(~*b', 'subscript')]);
  });
  for (const [name, bauen] of FAELLE) {
    it(`${name}: viermal so lang dauert höchstens achtmal so lange`, () => {
      dauer(bauen(1000));
      const klein = dauer(bauen(10000));
      const gross = dauer(bauen(40000));
      expect(gross / klein, `${Math.round(klein)} ms, ${Math.round(gross)} ms`).toBeLessThan(8);
    }, 120_000);
  }
});
