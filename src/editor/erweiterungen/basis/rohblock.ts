/**
 * Unbekanntes bleibt wörtlich: Rohblock (HTML außerhalb der Palette, Linkdefinitionen, Fußnoten,
 * Definitionslisten, Listen mit einer Überschrift am Anfang eines Punkts, Blöcke ohne zuständige Erweiterung) und Rohtext im Fließtext (Fußnotenverweise,
 * unbekanntes Inline-HTML). Der Rohblock zeigt den Quelltext grau und ist per Doppelklick im Code-Editor bearbeitbar
 * (Hervorhebung wie Markdown und HTML, ohne Vorschläge).
 */
import { Extension, Node, type MarkdownToken, type MarkdownTokenizer } from '@tiptap/core';
import type { Node as PMKnoten } from '@tiptap/pm/model';
import type { EditorView, NodeView } from '@tiptap/pm/view';
import { abgeleitet, beimAbbau } from '../../abbau';
import { CodeEditor } from '../../code-editor/editor';
import { eingabeAnmelden, entwurfEmpfangen, type KnotenEntwurf } from '../../eingaben';
import { ROH_SPRACHE } from '../../code-editor/roh';
import { findeFussnotenVerweis, findeRohesInlineHtml, istPalettenHtmlBlock } from '../../../markdown/dialekt';
import { TEXTE_EDITOR_BASIS as T } from '../../../texte/editor-basis';
import { element } from './dom';

const ohneSchlussUmbruch = (text: string) => text.replace(/\n+$/, '');

/**
 * Erkennt eine Definitionsliste (bis zu drei Begriffszeilen, dann Zeilen `: Erklärung`), die als Absatz
 * ihre Form verlöre. Begriffszeilen dürfen keinen anderen Block beginnen.
 */
function findeDefinitionsliste(src: string): string | null {
  const begriff = /(?![ \t]*(?:[#>*+|<`~-]|\d+[.)]|\n))[^\n:][^\n]*\n/.source;
  const erklaerung = /:[ \t][^\n]*(?:\n|$)(?:[ \t]{2,}[^\n]*(?:\n|$))*/.source;
  const treffer = new RegExp(`^(?:${begriff}){1,3}(?:${erklaerung})+`).exec(src);
  return treffer ? treffer[0] : null;
}

export const Rohblock = Node.create({
  name: 'rohblock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  // Niedrigste Stufe: jede andere Erweiterung liest HTML und Code vor dem Rohblock.
  priority: 1,

  addAttributes() {
    return {
      quelle: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-quelle') ?? el.textContent ?? '',
        renderHTML: (attrs: { quelle: string }) => ({ 'data-quelle': attrs.quelle }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-rohblock]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return ['div', { ...HTMLAttributes, 'data-rohblock': '', class: 'kt-rohblock' }, ['pre', {}, node.attrs.quelle as string]];
  },

  markdownTokenName: 'html',
  parseMarkdown: (token, helpers) => {
    if (!token.block || istPalettenHtmlBlock(token.raw ?? '')) return [];
    return helpers.createNode('rohblock', { quelle: ohneSchlussUmbruch(token.raw ?? '') });
  },
  renderMarkdown: (node) => (node.attrs?.quelle as string) ?? '',

  addNodeView() {
    return ({ node, view, getPos }) => new RohblockAnsicht(node, view, getPos);
  },
});

/** Fußnotendefinition `[^1]: Text` samt eingerückter Folgezeilen. */
function findeFussnote(src: string): string | null {
  const treffer = /^ {0,3}\[\^[^\]\s]+\]:[^\n]*(?:\n(?:[ \t]*\n)*(?: {2,}|\t)[^\n]*)*/.exec(src);
  return treffer ? treffer[0] : null;
}

/** Tokenizer für einen Block, der wörtlich bleibt; unterbricht keinen Absatz. */
function rohTokenizer(tokenart: string, finden: (src: string) => string | null): MarkdownTokenizer {
  return {
    name: tokenart,
    level: 'block',
    start: () => -1,
    tokenize(src) {
      const raw = finden(src);
      return raw ? { type: tokenart, raw, text: raw } : undefined;
    },
  };
}

/** Liest eine Tokenart als Rohblock (mit eigenem Tokenizer, falls marked sie nicht kennt). */
function rohLeser(name: string, tokenart: string, tokenizer?: MarkdownTokenizer) {
  return Extension.create({
    name,
    priority: 1,
    markdownTokenName: tokenart,
    markdownTokenizer: tokenizer,
    parseMarkdown: (token: MarkdownToken, helpers) => helpers.createNode('rohblock', { quelle: ohneSchlussUmbruch(token.raw ?? '') }),
  });
}

/** Beginnt der Punkt mit einer Überschrift (`- # Kapitel`, auch `- a` / `  ---`)? Leerzeilen davor zählen nicht. */
function beginntMitUeberschrift(punkt: MarkdownToken): boolean {
  return (punkt.tokens ?? []).find((t) => t.type !== 'space')?.type === 'heading';
}

/**
 * Listen, in denen ein Punkt mit einer Überschrift beginnt, bleiben wörtlich. Ein Punkt beginnt in MarkdownCraft
 * mit einem Absatz; Tiptap machte aus der Überschrift Text, und `#` oder die Linie darunter gingen beim Schreiben
 * verloren. Vor den Listen selbst gefragt (höchste Stufe); sonst liefert der Leser nichts und die Liste liest sich wie
 * gewohnt. Der Quelltext sind die Punkte selbst: Tiptap teilt Listen mit Aufgaben in Gruppen und fragt je Gruppe.
 */
const RohListe = Extension.create({
  name: 'rohListe',
  priority: 1000,
  markdownTokenName: 'list',
  parseMarkdown: (token: MarkdownToken, helpers) => {
    const punkte = token.items ?? [];
    if (!punkte.some(beginntMitUeberschrift)) return [];
    return helpers.createNode('rohblock', { quelle: punkte.map((p) => p.raw ?? '').join('').trimEnd() });
  },
});

/**
 * Definitionslisten, Fußnoten, Linkdefinitionen (`def`), Code ohne Codeblock-Erweiterung und Listen mit einer
 * Überschrift am Anfang eines Punkts bleiben wörtlich.
 */
export const RohLeser = [
  rohLeser('rohDefinitionsliste', 'definitionsliste', rohTokenizer('definitionsliste', findeDefinitionsliste)),
  rohLeser('rohFussnote', 'fussnote', rohTokenizer('fussnote', findeFussnote)),
  rohLeser('rohDefinition', 'def'),
  rohLeser('rohCode', 'code'),
  RohListe,
];

/** Unbekanntes im Fließtext: Fußnotenverweise `[^1]` und Inline-HTML außerhalb der Palette. */
export const Rohtext = Node.create({
  name: 'rohtext',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      quelle: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-quelle') ?? el.textContent ?? '',
        renderHTML: (attrs: { quelle: string }) => ({ 'data-quelle': attrs.quelle }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-rohtext]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return ['span', { ...HTMLAttributes, 'data-rohtext': '', class: 'kt-rohtext', title: T.rohblock.hinweis }, node.attrs.quelle as string];
  },

  renderText: ({ node }) => node.attrs.quelle as string,

  markdownTokenName: 'rohtext',
  markdownTokenizer: {
    name: 'rohtext',
    level: 'inline',
    start: (src) => naechsteStelle(src, ['<', '[^']),
    tokenize(src) {
      const raw = findeFussnotenVerweis(src) ?? findeRohesInlineHtml(src);
      return raw ? { type: 'rohtext', raw, text: raw } : undefined;
    },
  },
  parseMarkdown: (token, helpers) => helpers.createNode('rohtext', { quelle: token.raw ?? '' }),
  renderMarkdown: (node) => (node.attrs?.quelle as string) ?? '',
});

function naechsteStelle(src: string, zeichen: string[]): number {
  const stellen = zeichen.map((z) => src.indexOf(z)).filter((i) => i >= 0);
  return stellen.length ? Math.min(...stellen) : -1;
}

/**
 * Ansicht des Rohblocks: Quelltext grau mit Hinweis, Doppelklick öffnet den Code-Editor. Escape verwirft,
 * Cmd/Strg+Enter und Verlassen übernehmen.
 */
class RohblockAnsicht implements NodeView {
  readonly dom: HTMLElement;
  private readonly text: HTMLPreElement;
  /** Offenes Feld; `offen` bricht mit dem Beenden oder dem Abbau ab, baut den Code-Editor ab und meldet die Eingabe ab. */
  private feld: { wirt: HTMLElement; editor: CodeEditor; offen: AbortController } | null = null;
  /** destroy bricht nur ab. */
  private readonly abbau = new AbortController();

  constructor(
    private knoten: PMKnoten,
    private readonly view: EditorView,
    private readonly getPos: () => number | undefined,
  ) {
    this.text = element('pre', 'kt-rohblock-text', knoten.attrs.quelle as string);
    const hinweis = element('span', 'kt-rohblock-hinweis', T.rohblock.hinweis);
    this.dom = element('div', 'kt-rohblock', hinweis, this.text);
    this.dom.dataset.rohblock = '';
    this.dom.title = T.rohblock.bearbeiten;
    this.dom.addEventListener('dblclick', (e) => {
      if (!this.view.editable) return;
      e.preventDefault();
      this.bearbeiten();
    });
    entwurfEmpfangen(this.dom, this.abbau.signal, (entwurf) => this.entwurfAnnehmen(entwurf));
  }

  private quelle(): string {
    return this.knoten.attrs.quelle as string;
  }

  /** Ein Entwurf vom Neuladen öffnet das Feld wieder, solange der Block im Dokument noch derselbe ist. */
  private entwurfAnnehmen(entwurf: KnotenEntwurf): void {
    if (entwurf.art === 'roh' && entwurf.vorher === this.quelle() && this.view.editable) this.bearbeiten(entwurf.text);
  }

  /** Was im Feld steht und noch nicht im Dokument; null, wenn nichts geändert ist. */
  private entwurf(text: string): KnotenEntwurf | null {
    const pos = this.getPos();
    const vorher = this.quelle();
    return pos === undefined || text === vorher ? null : { art: 'roh', pos, vorher, text };
  }

  update(knoten: PMKnoten): boolean {
    if (knoten.type !== this.knoten.type) return false;
    this.knoten = knoten;
    if (!this.feld) this.text.textContent = knoten.attrs.quelle as string;
    return true;
  }

  stopEvent(e: Event): boolean {
    return e.type === 'dblclick' || (!!this.feld && this.feld.wirt.contains(e.target as globalThis.Node));
  }

  ignoreMutation(): boolean {
    return true;
  }

  destroy(): void {
    this.abbau.abort();
  }

  /** Öffnet das Feld; `start` ist ein Entwurf vom Neuladen, sonst steht die Quelle darin. */
  private bearbeiten(start?: string): void {
    if (this.feld) return;
    const wirt = element('div', 'kt-code-editor kt-rohblock-feld');
    const editor = new CodeEditor({
      eltern: wirt,
      text: start ?? this.quelle(),
      sprache: ROH_SPRACHE,
      beschriftung: T.rohblock.hinweis,
      form: 'feld',
      beiAenderung: () => {},
      beiBeenden: (grund) => this.beenden(grund === 'fertig'),
    });
    const offen = abgeleitet(this.abbau.signal);
    beimAbbau(offen.signal, () => editor.zerstoeren());
    // Verlassen übernimmt; Fokus innerhalb des Feldes (etwa auf eine Marke) zählt nicht. Zurück in den Editor nur, wenn
    // der Fokus dorthin geht: Er gehört sonst der Stelle, die ihn nimmt (Schnellsuche mit Mod+P).
    wirt.addEventListener('focusout', (e) => {
      const ziel = e.relatedTarget as globalThis.Node | null;
      if (!wirt.contains(ziel)) this.beenden(true, this.view.dom.contains(ziel));
    }, { signal: offen.signal });
    // Vor dem Wechsel der Seite übernimmt das Feld, ohne den Fokus zu holen; beim Löschen verwirft es.
    eingabeAnmelden(this.view, {
      uebernehmen: () => {
        this.beenden(true, false);
        return true;
      },
      verwerfen: () => this.beenden(false, false),
      entwurf: () => this.entwurf(editor.text()),
    }, offen.signal);
    this.feld = { wirt, editor, offen };
    this.dom.classList.add('kt-bearbeitet');
    this.text.replaceWith(wirt);
    editor.fokus();
  }

  /**
   * `fokus`: zurück in den Editor (Tastatur); nicht, wenn der Fokus woanders hingeht. Ist der Block schon aus der Seite
   * genommen (Abbau nach einem Wechsel), schreibt er nichts mehr: Übernommen hat vorher der Wechsel.
   */
  private beenden(uebernehmen: boolean, fokus = true): void {
    const feld = this.feld;
    if (!feld) return;
    this.feld = null;
    const text = feld.editor.text();
    feld.offen.abort();
    this.dom.classList.remove('kt-bearbeitet');
    feld.wirt.replaceWith(this.text);
    if (!this.dom.isConnected) return;
    const pos = this.getPos();
    if (uebernehmen && pos !== undefined && text !== this.knoten.attrs.quelle) {
      const tr = text.trim()
        ? this.view.state.tr.setNodeMarkup(pos, undefined, { quelle: text })
        : this.view.state.tr.delete(pos, pos + this.knoten.nodeSize);
      this.view.dispatch(tr);
    }
    if (fokus) this.view.focus();
  }
}
