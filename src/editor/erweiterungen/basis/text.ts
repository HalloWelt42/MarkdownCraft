/**
 * Text und Auszeichnungen: Grundbausteine aus dem StarterKit (ohne die Teile, die MarkdownCraft selbst
 * erweitert oder andere Pakete liefern) sowie Zeilenumbruch, Unterstreichung, Hoch-, Tiefstellung, Markierung,
 * Textfarbe und Code im Text im Dialekt von docs/FORMAT.md. Was Markdown nicht kennt, steht als Notiz (* src/markdown/notiz.ts): Farbe der Markierung als Anhang, Textfarbe und Unterstreichung als Spanne. Die älteren
 * HTML-Formen werden weiter gelesen.
 */
import { Extension, Mark, markInputRule, mergeAttributes, type Editor, type MarkdownToken } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Code from '@tiptap/extension-code';
import HardBreak from '@tiptap/extension-hard-break';
import Highlight from '@tiptap/extension-highlight';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import Underline from '@tiptap/extension-underline';
import {
  findeHochgestellt,
  findeHtmlHuelle,
  findeMarkierung,
  findeTiefgestellt,
  istPalettenFarbe,
  markierungSchreiben,
  type PalettenFarbe,
} from '../../../markdown/dialekt';
import { ZEILENUMBRUCH } from '../../../markdown/maskierung';
import { findeSpanne, naechsteNotiz, naechsterSchutz, schutzVorKommentar, spanneSchreiben, ZEILENANFANG_SCHUTZ, type SpannenArt } from '../../../markdown/notiz';
import { BASIS_KNOTEN as KNOTEN } from './knotennamen';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    textfarbe: {
      setTextfarbe: (farbe: PalettenFarbe) => ReturnType;
      unsetTextfarbe: () => ReturnType;
    };
  }
}

/**
 * StarterKit ohne Absatz, Überschrift, Zitat, Link, Listenpunkt, nummerierte Liste, Zeilenumbruch, Unterstreichung,
 * Code im Text (erweitert in diesem Paket) und Codeblock (Paket Blöcke). Ziehen und Ablegen samt Ablagelinie übernimmt
 * `editor/ziehen`, nicht die Linie des Pakets.
 */
export const Grundbausteine = StarterKit.configure({
  paragraph: false,
  heading: false,
  blockquote: false,
  link: false,
  code: false,
  codeBlock: false,
  listItem: false,
  orderedList: false,
  hardBreak: false,
  underline: false,
  dropcursor: false,
});

/**
 * Code im Text: steht mit jeder anderen Auszeichnung zusammen (`**`name`**`, `[`code`](adresse)`); die Marke
 * von Tiptap schlösse alle aus, ein solcher Block fiele beim Lesen auf den Rohblock zurück. Andere Auszeichnung steht
 * dabei immer außen, in Code ist alles wörtlich (src/markdown/inlinemarken.ts). Im Basispaket steht sie hinter den
 * anderen Marken; so liegt sie im Schema zuletzt und auch in der Ansicht innen (`<strong><code>`).
 */
export const CodeImText = Code.extend({
  excludes: 'code',
});

/** Blöcke, die genau eine Zeile halten (FORMAT.md, "Maskierung"): Überschrift und Titel eines Aufklappers. */
const EINZEILIG = new Set<string>([KNOTEN.ueberschrift, KNOTEN.aufklapperTitel]);

function inEinzeiligemBlock(editor: Editor): boolean {
  return EINZEILIG.has(editor.state.selection.$from.parent.type.name);
}

/**
 * Zeilenumbruch: `\` am Zeilenende (gelesen auch zwei Leerzeichen und `<br>`). In Überschrift und Titel
 * eines Aufklappers setzt `Shift+Enter` keinen Umbruch, denn dort ist in Markdown keiner möglich.
 */
export const Zeilenumbruch = HardBreak.extend({
  renderMarkdown: () => ZEILENUMBRUCH,
  addKeyboardShortcuts() {
    const setzen = () => (inEinzeiligemBlock(this.editor) ? true : this.editor.commands.setHardBreak());
    return { 'Mod-Enter': setzen, 'Shift-Enter': setzen };
  },
});

/** Unterstrichen: Spanne `<!-- kt:u -->x<!-- /kt:u -->`; `<u>x</u>` liest der Leser der Tiptap-Erweiterung weiter. */
export const Unterstrichen = Underline.extend({
  renderMarkdown: (node, helpers) => spanneSchreiben('u', null, helpers.renderChildren(node)),
});

/** Klasse eines HTML-Elements mit Vorsilbe, etwa `blau` aus `kt-mark-blau`; sonst null. */
function palettenFarbeAusKlasse(element: HTMLElement, vorsilbe: string): PalettenFarbe | null {
  for (const klasse of element.classList) {
    const wert = klasse.startsWith(vorsilbe) ? klasse.slice(vorsilbe.length) : null;
    if (istPalettenFarbe(wert)) return wert;
  }
  return null;
}

/** `^x^` */
export const Hochgestellt = Superscript.extend({
  markdownTokenName: 'hochgestellt',
  markdownTokenizer: {
    name: 'hochgestellt',
    level: 'inline',
    start: (src) => src.indexOf('^'),
    tokenize(src, _tokens, lexer) {
      const treffer = findeHochgestellt(src);
      if (!treffer) return undefined;
      return { type: 'hochgestellt', raw: treffer.raw, text: treffer.inhalt, tokens: lexer.inlineTokens(treffer.inhalt) };
    },
  },
  parseMarkdown: (token, helpers) => helpers.applyMark('superscript', helpers.parseInline(token.tokens ?? [])),
  renderMarkdown: (node, helpers) => `^${helpers.renderChildren(node)}^`,
  addInputRules() {
    return [markInputRule({ find: /(?<![\^\\])\^([^\s^]+)\^$/, type: this.type })];
  },
});

/** `~x~`: eine Tilde ist Tiefstellung (`~~x~~` bleibt Durchstreichen). */
export const Tiefgestellt = Subscript.extend({
  markdownTokenName: 'tiefgestellt',
  markdownTokenizer: {
    name: 'tiefgestellt',
    level: 'inline',
    start: (src) => src.indexOf('~'),
    tokenize(src, _tokens, lexer) {
      const treffer = findeTiefgestellt(src);
      if (!treffer) return undefined;
      return { type: 'tiefgestellt', raw: treffer.raw, text: treffer.inhalt, tokens: lexer.inlineTokens(treffer.inhalt) };
    },
  },
  parseMarkdown: (token, helpers) => helpers.applyMark('subscript', helpers.parseInline(token.tokens ?? [])),
  renderMarkdown: (node, helpers) => `~${helpers.renderChildren(node)}~`,
  addInputRules() {
    return [markInputRule({ find: /(?<![~\\])~([^\s~]+)~$/, type: this.type })];
  },
});

/**
 * Markierung: `==x==` (Standard, gelb) oder farbig mit Notiz dahinter `==x==<!-- kt:mark blau -->`.
 * Name und Befehle wie die Tiptap-Markierung; `color` ist ein Name der Palette oder null.
 */
export const Markierung = Highlight.extend({
  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (element: HTMLElement) => palettenFarbeAusKlasse(element, 'kt-mark-'),
        renderHTML: (attrs: { color?: string | null }) => (istPalettenFarbe(attrs.color) ? { class: `kt-mark-${attrs.color}` } : {}),
      },
    };
  },
  markdownTokenizer: {
    name: 'highlight',
    level: 'inline',
    start: (src) => src.indexOf('=='),
    tokenize(src, _tokens, lexer) {
      const treffer = findeMarkierung(src);
      if (!treffer) return undefined;
      return { type: 'highlight', raw: treffer.raw, text: treffer.inhalt, farbe: treffer.farbe, tokens: lexer.inlineTokens(treffer.inhalt) };
    },
  },
  parseMarkdown: (token, helpers) => helpers.applyMark('highlight', helpers.parseInline(token.tokens ?? []), token.farbe ? { color: token.farbe } : undefined),
  renderMarkdown: (node, helpers) => markierungSchreiben(node.attrs?.color as string | null | undefined, helpers.renderChildren(node)),
}).configure({ multicolor: true });

/** Liest die ältere Form `<mark class="kt-mark-...">` mitsamt Markdown im Inneren. */
export const MarkierungHtmlLeser = Extension.create({
  name: 'markierungHtmlLeser',
  markdownTokenName: 'markierungHtml',
  markdownTokenizer: {
    name: 'markierungHtml',
    level: 'inline',
    start: (src) => src.indexOf('<mark'),
    tokenize: (src, _tokens, lexer) => huellenToken('markierungHtml', findeHtmlHuelle(src, 'mark', 'kt-mark-'), lexer.inlineTokens),
  },
  parseMarkdown: (token, helpers) => helpers.applyMark('highlight', helpers.parseInline(token.tokens ?? []), { color: token.farbe }),
});

/** Textfarbe: Spanne `<!-- kt:farbe rot -->x<!-- /kt:farbe -->` mit Farben der Palette; gelesen auch `<span class="kt-farbe-rot">`. */
export const Textfarbe = Mark.create({
  name: 'textfarbe',

  addAttributes() {
    return {
      farbe: {
        default: null,
        parseHTML: (element: HTMLElement) => palettenFarbeAusKlasse(element, 'kt-farbe-'),
        renderHTML: (attrs: { farbe?: string | null }) => (istPalettenFarbe(attrs.farbe) ? { class: `kt-farbe-${attrs.farbe}` } : {}),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span', getAttrs: (element) => (palettenFarbeAusKlasse(element, 'kt-farbe-') ? {} : false) }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes), 0];
  },

  markdownTokenName: 'textfarbe',
  markdownTokenizer: {
    name: 'textfarbe',
    level: 'inline',
    start: (src) => src.indexOf('<span'),
    tokenize: (src, _tokens, lexer) => huellenToken('textfarbe', findeHtmlHuelle(src, 'span', 'kt-farbe-'), lexer.inlineTokens),
  },
  parseMarkdown: (token, helpers) => helpers.applyMark('textfarbe', helpers.parseInline(token.tokens ?? []), { farbe: token.farbe }),
  renderMarkdown: (node, helpers) => {
    const farbe = node.attrs?.farbe;
    const inhalt = helpers.renderChildren(node);
    return istPalettenFarbe(farbe) ? spanneSchreiben('farbe', farbe, inhalt) : inhalt;
  },

  addCommands() {
    return {
      setTextfarbe:
        (farbe) =>
        ({ commands }) =>
          commands.setMark(this.name, { farbe }),
      unsetTextfarbe:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    };
  },
});

/** Token für eine HTML-Hülle mit Palettenfarbe; andere Werte bleiben ungelesen. */
function huellenToken(
  typ: string,
  treffer: ReturnType<typeof findeHtmlHuelle>,
  inlineTokens: (src: string) => MarkdownToken[],
): MarkdownToken | undefined {
  if (!treffer || !istPalettenFarbe(treffer.wert)) return undefined;
  return { type: typ, raw: treffer.raw, text: treffer.inhalt, farbe: treffer.wert, tokens: inlineTokens(treffer.inhalt) };
}

/** Marke und Attribute je Art einer Spanne (FORMAT.md, "Notizen"); welche Werte gelten, prüft `findeSpanne`. */
const SPANNEN_MARKEN: Record<SpannenArt, (wert: string | null) => { marke: string; attrs?: Record<string, unknown> }> = {
  u: () => ({ marke: 'underline' }),
  farbe: (wert) => ({ marke: 'textfarbe', attrs: { farbe: wert } }),
};

/**
 * Liest Spannen `<!-- kt:art wert -->x<!-- /kt:art -->` als Marke um ihren Inhalt. Einen Anfang ohne Ende
 * oder mit unbekanntem Wert liest der Rohtext als Kommentar, der wörtlich stehen bleibt.
 */
export const SpannenLeser = Extension.create({
  name: 'spannenLeser',
  markdownTokenName: 'notizSpanne',
  markdownTokenizer: {
    name: 'notizSpanne',
    level: 'inline',
    start: naechsteNotiz,
    tokenize(src, _tokens, lexer) {
      const treffer = findeSpanne(src);
      if (!treffer) return undefined;
      const marke = SPANNEN_MARKEN[treffer.art](treffer.wert);
      return { type: 'notizSpanne', raw: treffer.raw, text: treffer.inhalt, marke: marke.marke, attrs: marke.attrs, tokens: lexer.inlineTokens(treffer.inhalt) };
    },
  },
  parseMarkdown: (token, helpers) => helpers.applyMark(token.marke as string, helpers.parseInline(token.tokens ?? []), token.attrs as Record<string, unknown> | undefined),
});

/**
 * Schutz `&#8288;` vor einem Kommentar am Zeilenanfang (FORMAT.md, "Notizen"): Er hält die Zeile im Absatz und ist
 * selbst kein Text.
 */
export const SchutzLeser = Extension.create({
  name: 'zeilenanfangSchutz',
  markdownTokenName: 'zeilenanfangSchutz',
  markdownTokenizer: {
    name: 'zeilenanfangSchutz',
    level: 'inline',
    start: naechsterSchutz,
    tokenize: (src) => (schutzVorKommentar(src) ? { type: 'zeilenanfangSchutz', raw: ZEILENANFANG_SCHUTZ, text: '' } : undefined),
  },
  parseMarkdown: () => [],
});
