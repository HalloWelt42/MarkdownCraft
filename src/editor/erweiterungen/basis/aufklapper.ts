/**
 * Aufklapper: Behälter `:::details Titel` mit Markdown als Inhalt, Schreibweise in docs/FORMAT.md
 * ("Aufklapper", "Behälter") und src/markdown/behaelter.ts. Die ältere Form `<details>` mit `<summary>` wird weiter
 * gelesen.
 *
 * - Der Titel behält seine Auszeichnung (fett, Links, Code, Wiki-Links, Formeln) und kann eine Überschrift sein
 *   (Attribut `ebene`); dann zählt er zur Gliederung (ueberschriften.ts).
 * - Ob er offen steht, verwaltet klappen.ts je Gerät; Auf- und Zuklappen ändert die Datei nie. `<details open>` bleibt
 *   erhalten und ist die Vorgabe.
 * - Einpacken und Auflösen: Befehle `aufklapperEinpacken` (Blöcke der Auswahl) und `aufklapperAufloesen`, dazu die
 *   Eingaberegel `:::details` bzw. `:::aufklapper` und ein Leerzeichen. Menüs und Kürzel stehen in editor/menues.
 */
import { InputRule, mergeAttributes, Node, type Editor, type JSONContent, type MarkdownLexerConfiguration, type MarkdownRendererHelpers, type MarkdownToken } from '@tiptap/core';
import { Fragment, NodeRange, type Node as PMKnoten } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import type { Decoration, EditorView, NodeView, ViewMutationRecord } from '@tiptap/pm/view';
import { aufklapperTitelZerlegen, aufklapperZaunAngabe, aufklapperZaunTitel, findeAufklapper, zeilenAnfangVon } from '../../../markdown/dialekt';
import { behaelterAnfangVon, behaelterSchreiben, BEHAELTER_NAMEN, findeBehaelter } from '../../../markdown/behaelter';
import { htmlInneresLesen } from '../../../markdown/htmlblock';
import { bloeckeVerbinden } from '../../../markdown/blockfolge';
import { innereBloecke } from '../../../markdown/marked';
import { ueberschriftMaskieren, zaunTitelMaskieren } from '../../../markdown/maskierung';
import { TEXTE_EDITOR_BASIS as T } from '../../../texte/editor-basis';
import { element } from './dom';
import { istZugeklappt, klappAktion, klappKnopf, klappUmschalten } from './klappen';
import { verlaufTaste } from './tabhalt';
import { Rohblock } from './rohblock';
import { BASIS_KNOTEN as KNOTEN } from './knotennamen';
import { startVorwaerts } from '../../../markdown/startsuche';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    aufklapper: {
      /** Packt die Blöcke der Auswahl in einen offenen Aufklapper mit leerem Titel; die Schreibmarke steht im Titel. */
      aufklapperEinpacken: () => ReturnType;
      /** Löst den Aufklapper um die Auswahl auf: Der Titel wird Absatz bzw. Überschrift, der Inhalt rückt heraus. */
      aufklapperAufloesen: () => ReturnType;
      /** Titel an der Schreibmarke als Überschrift der Ebene `ebene` oder (null) als Text. */
      aufklapperTitelEbene: (ebene: number | null) => ReturnType;
    };
  }
}

const UEBERSCHRIFT_TAGS = [1, 2, 3, 4, 5, 6].map((n) => `:scope > h${n}`).join(', ');

// ---------- Markdown ----------

interface TitelToken {
  ebene: number | null;
  tokens: MarkdownToken[];
}

/** Liest den Titel; null, wenn er mehr als einen Absatz oder eine Überschrift enthält (dann bleibt der Block wörtlich). */
function titelLesen(roh: string, lexer: MarkdownLexerConfiguration): TitelToken | null {
  const form = aufklapperTitelZerlegen(roh);
  if (form.art === 'zeile') return { ebene: form.ebene, tokens: lexer.inlineTokens(form.inhalt) };
  const bloecke = innereBloecke(lexer, form.inhalt).filter((t) => t.type !== 'space');
  if (bloecke.length === 0) return { ebene: null, tokens: [] };
  const [block] = bloecke;
  if (bloecke.length > 1) return null;
  if (block.type === 'heading') return { ebene: (block.depth as number) ?? null, tokens: block.tokens ?? [] };
  if (block.type === 'paragraph') return { ebene: null, tokens: block.tokens ?? [] };
  return null;
}

/** Angaben der Zaunzeile: Titel als Markdown in einer Zeile, als Überschrift mit Rauten, dazu die Notiz `offen`. */
function zaunAngabe(titel: JSONContent | undefined, offen: boolean, helpers: MarkdownRendererHelpers): string {
  const ebene = (titel?.attrs?.ebene as number | null | undefined) ?? null;
  const markdown = helpers.renderChildren(titel?.content ?? []);
  // Wie Überschrift und Absatz außerhalb maskiert, sonst würde `#` am Anfang zur Ebene des Titels.
  return aufklapperZaunAngabe(ebene, ebene ? ueberschriftMaskieren(markdown) : zaunTitelMaskieren(markdown), offen);
}

function bloeckeSchreiben(knoten: JSONContent | undefined, helpers: MarkdownRendererHelpers): string {
  return bloeckeVerbinden((knoten?.content ?? []).map((kind, i) => ({ typ: kind.type, text: helpers.renderChild?.(kind, i) ?? helpers.renderChildren([kind]) })));
}

/** Kleinste gefundene Stelle (für `start`); -1, wenn keine. */
function ersteStelle(...stellen: number[]): number {
  const gefunden = stellen.filter((s) => s >= 0);
  return gefunden.length ? Math.min(...gefunden) : -1;
}

// ---------- Ansicht ----------

const istOffen = (dekorationen: readonly Decoration[]) => dekorationen.some((d) => (d.spec as { klappOffen?: boolean }).klappOffen === true);

/** Knopf links, rechts Titel und Inhalt; den Inhalt zeigt die Klasse `kt-offen` (gesetzt von klappen.ts). */
class AufklapperAnsicht implements NodeView {
  readonly dom: HTMLElement;
  readonly contentDOM: HTMLElement;
  private readonly knopf: HTMLButtonElement;

  constructor(
    private knoten: PMKnoten,
    view: EditorView,
    getPos: () => number | undefined,
    dekorationen: readonly Decoration[],
  ) {
    // Derselbe Knopf wie der Pfeil einer Überschrift (klappen.ts): Halt für Tab nur mit der Schreibmarke im Aufklapper.
    this.knopf = klappKnopf('aufklapper', () => {
      const pos = getPos();
      if (pos !== undefined) klappUmschalten(view, pos);
    });
    this.contentDOM = element('div', 'kt-aufklapper-rumpf');
    this.dom = element('div', 'kt-aufklapper', this.knopf, this.contentDOM);
    this.dom.dataset.type = KNOTEN.aufklapper;
    this.darstellen(istOffen(dekorationen));
  }

  update(knoten: PMKnoten, dekorationen: readonly Decoration[]): boolean {
    if (knoten.type !== this.knoten.type) return false;
    this.knoten = knoten;
    this.darstellen(istOffen(dekorationen));
    return true;
  }

  /** Der Knopf behält seine Tasten, nur Rückgängig und Wiederholen gehen an den Editor (`verlaufTaste`). */
  stopEvent(e: Event): boolean {
    return this.knopf.contains(e.target as globalThis.Node) && !verlaufTaste(e);
  }

  ignoreMutation(m: ViewMutationRecord): boolean {
    if (m.type === 'selection') return false;
    return this.knopf.contains(m.target) || !this.dom.contains(m.target) || m.target === this.dom;
  }

  private darstellen(offen: boolean): void {
    const beschriftung = offen ? T.aufklapper.schliessen : T.aufklapper.oeffnen;
    this.knopf.title = beschriftung;
    this.knopf.setAttribute('aria-label', beschriftung);
    this.knopf.setAttribute('aria-expanded', String(offen));
  }
}

// ---------- Tasten ----------

/** Rücktaste im Titel: am Anfang löst sie den Aufklapper auf, sonst löscht sie ein Zeichen (Safari leerte sonst den Titel). */
function titelRuecktaste(editor: Editor): boolean {
  const { state, view } = editor;
  const { $anchor, empty } = state.selection;
  if (!empty || $anchor.parent.type.name !== KNOTEN.aufklapperTitel) return false;
  if ($anchor.parentOffset === 0) return editor.commands.aufklapperAufloesen();
  const davor = $anchor.nodeBefore;
  const laenge = davor?.isText ? ([...(davor.text ?? '')].pop()?.length ?? 1) : 1;
  view.dispatch(state.tr.delete($anchor.pos - laenge, $anchor.pos));
  return true;
}

/** Enter im Titel: offen in den Inhalt, zugeklappt in einen neuen Absatz hinter dem Aufklapper. */
function titelEnter(editor: Editor): boolean {
  const { state, view } = editor;
  const { $head, empty } = state.selection;
  if (!empty || $head.parent.type.name !== KNOTEN.aufklapperTitel) return false;
  const absatz = state.schema.nodes[KNOTEN.absatz];
  const aufklapper = $head.node(-1);
  const pos = $head.before(-1);
  const tr = state.tr;
  if (!istZugeklappt(state, pos)) {
    const inhaltPos = pos + 1 + aufklapper.child(0).nodeSize;
    const erster = aufklapper.child(1).firstChild;
    if (!(erster?.type === absatz && erster.content.size === 0)) tr.insert(inhaltPos + 1, absatz.create());
    tr.setSelection(TextSelection.create(tr.doc, inhaltPos + 2));
  } else {
    const eltern = $head.node(-2);
    const index = $head.index(-2) + 1;
    const nach = pos + aufklapper.nodeSize;
    const folgend = eltern.maybeChild(index);
    // Ein leerer Absatz dahinter (etwa der am Seitenende) wird genutzt statt einen zweiten anzulegen.
    if (!(folgend?.type === absatz && folgend.content.size === 0)) {
      if (!eltern.canReplaceWith(index, index, absatz)) return false;
      tr.insert(nach, absatz.create());
    }
    tr.setSelection(TextSelection.create(tr.doc, nach + 1));
  }
  view.dispatch(tr.scrollIntoView());
  return true;
}

/** Enter in einem leeren letzten Absatz des Inhalts verlässt den Aufklapper. */
function inhaltVerlassen(editor: Editor): boolean {
  const { state, view } = editor;
  const { $from, empty } = state.selection;
  if (!empty || $from.depth < 3 || $from.node(-1).type.name !== KNOTEN.aufklapperInhalt) return false;
  const inhalt = $from.node(-1);
  const absatz = state.schema.nodes[KNOTEN.absatz];
  const letzter = $from.parent;
  if ($from.index(-1) !== inhalt.childCount - 1 || inhalt.childCount < 2 || letzter.type !== absatz || letzter.content.size) return false;
  const eltern = $from.node(-3);
  const index = $from.index(-3) + 1;
  if (!eltern.canReplaceWith(index, index, absatz)) return false;
  const nach = $from.after(-2);
  const absatzPos = $from.before();
  const tr = state.tr.insert(nach, absatz.create()).delete(absatzPos, absatzPos + letzter.nodeSize);
  tr.setSelection(TextSelection.create(tr.doc, nach - letzter.nodeSize + 1));
  view.dispatch(tr.scrollIntoView());
  return true;
}

// ---------- Knoten ----------

const Aufklapper = Node.create({
  name: KNOTEN.aufklapper,
  group: 'block',
  content: `${KNOTEN.aufklapperTitel} ${KNOTEN.aufklapperInhalt}`,
  defining: true,
  isolating: true,
  allowGapCursor: false,

  addAttributes() {
    return { offenInDatei: { default: false, rendered: false, parseHTML: (el: HTMLElement) => el.hasAttribute('open') } };
  },

  parseHTML() {
    return [{ tag: 'details' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return ['details', mergeAttributes(HTMLAttributes, { class: 'kt-aufklapper' }, node.attrs.offenInDatei ? { open: '' } : {}), 0];
  },

  markdownTokenName: 'aufklapper',
  markdownTokenizer: {
    name: 'aufklapper',
    level: 'block',
    start: startVorwaerts((src: string) => ersteStelle(behaelterAnfangVon(src, [BEHAELTER_NAMEN.aufklapper]), zeilenAnfangVon(src, /<details[\s>]/i))),
    tokenize(src, _tokens, lexer) {
      const behaelter = findeBehaelter(src, [BEHAELTER_NAMEN.aufklapper]);
      if (behaelter) {
        const titel = aufklapperZaunTitel(behaelter.angabe);
        return {
          type: 'aufklapper',
          raw: behaelter.raw,
          offen: titel.offen,
          titelEbene: titel.ebene,
          titelTokens: lexer.inlineTokens(titel.inhalt),
          tokens: innereBloecke(lexer, behaelter.inhalt),
        };
      }
      // Ältere Form `<details>` mit `<summary>`.
      const treffer = findeAufklapper(src);
      if (!treffer) return undefined;
      const titel = titelLesen(treffer.titel, lexer);
      // Ein Titel, den MarkdownCraft nicht abbilden kann, hält den ganzen Aufklapper wörtlich fest.
      if (!titel) return { type: 'aufklapper', raw: treffer.raw, roh: true };
      return {
        type: 'aufklapper',
        raw: treffer.raw,
        offen: treffer.offen,
        titelEbene: titel.ebene,
        titelTokens: titel.tokens,
        tokens: innereBloecke(lexer, htmlInneresLesen(treffer.inhalt)),
      };
    },
  },
  parseMarkdown: (token, helpers) => {
    if (token.roh) return helpers.createNode(Rohblock.name, { quelle: (token.raw ?? '').replace(/\n+$/, '') });
    const inhalt = helpers.parseChildren(token.tokens ?? []);
    const titel = helpers.parseInline((token.titelTokens as MarkdownToken[] | undefined) ?? []);
    return helpers.createNode(KNOTEN.aufklapper, { offenInDatei: !!token.offen }, [
      helpers.createNode(KNOTEN.aufklapperTitel, { ebene: (token.titelEbene as number | null) ?? null }, titel),
      helpers.createNode(KNOTEN.aufklapperInhalt, undefined, inhalt.length ? inhalt : [helpers.createNode(KNOTEN.absatz, undefined, [])]),
    ]);
  },
  renderMarkdown: (node, helpers) => {
    const [titel, inhalt] = node.content ?? [];
    return behaelterSchreiben(BEHAELTER_NAMEN.aufklapper, zaunAngabe(titel, !!node.attrs?.offenInDatei, helpers), bloeckeSchreiben(inhalt, helpers));
  },

  addNodeView() {
    return ({ node, view, getPos, decorations }) => new AufklapperAnsicht(node, view, getPos, decorations);
  },

  addCommands() {
    return {
      aufklapperEinpacken:
        () =>
        ({ state, tr, dispatch }) => {
          const { $from, $to } = state.selection;
          const { schema } = state;
          if ($from.parent.type.name === KNOTEN.aufklapperTitel) return false;
          let bereich = $from.blockRange($to);
          while (bereich && !bereich.parent.canReplaceWith(bereich.startIndex, bereich.endIndex, this.type)) {
            bereich = bereich.depth > 0 ? new NodeRange($from, $to, bereich.depth - 1) : null;
          }
          if (!bereich) return false;
          const inhalt = state.doc.slice(bereich.start, bereich.end).content;
          const inhaltTyp = schema.nodes[KNOTEN.aufklapperInhalt];
          if (!inhaltTyp.validContent(inhalt)) return false;
          if (dispatch) {
            const neu = this.type.create(null, [schema.nodes[KNOTEN.aufklapperTitel].create(), inhaltTyp.create(null, inhalt)]);
            tr.replaceWith(bereich.start, bereich.end, neu);
            tr.setSelection(TextSelection.create(tr.doc, bereich.start + 2));
            klappAktion(tr, { art: 'setzen', pos: bereich.start, zu: false });
          }
          return true;
        },

      aufklapperAufloesen:
        () =>
        ({ state, tr, dispatch }) => {
          const { $from } = state.selection;
          let tiefe = $from.depth;
          while (tiefe > 0 && $from.node(tiefe).type !== this.type) tiefe--;
          if (tiefe === 0) return false;
          const aufklapper = $from.node(tiefe);
          const pos = $from.before(tiefe);
          const [titel, inhalt] = [aufklapper.child(0), aufklapper.child(1)];
          const ebene = titel.attrs.ebene as number | null;
          const bloecke: PMKnoten[] = [];
          if (titel.content.size > 0) {
            const typ = ebene ? state.schema.nodes[KNOTEN.ueberschrift] : state.schema.nodes[KNOTEN.absatz];
            bloecke.push(typ.create(ebene ? { level: ebene } : null, titel.content));
          }
          inhalt.forEach((kind) => bloecke.push(kind));
          const eltern = $from.node(tiefe - 1);
          const index = $from.index(tiefe - 1);
          if (!eltern.canReplace(index, index + 1, Fragment.from(bloecke))) return false;
          if (dispatch) {
            tr.replaceWith(pos, pos + aufklapper.nodeSize, bloecke);
            tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1)));
          }
          return true;
        },

      aufklapperTitelEbene:
        (ebene) =>
        ({ state, tr, dispatch }) => {
          const { $from } = state.selection;
          if ($from.parent.type.name !== KNOTEN.aufklapperTitel) return false;
          if (dispatch) tr.setNodeMarkup($from.before(), undefined, { ...$from.parent.attrs, ebene });
          return true;
        },
    };
  },

  addInputRules() {
    return [
      new InputRule({
        find: /^:::(details|aufklapper)\s$/i,
        handler: ({ state, range, chain }) => {
          if (state.doc.resolve(range.from).parent.type.name !== KNOTEN.absatz) return null;
          chain().deleteRange(range).aufklapperEinpacken().run();
        },
      }),
      // `## ` am Anfang des Titels macht ihn zur Überschrift, wie in einem Absatz.
      new InputRule({
        find: /^(#{1,6})\s$/,
        handler: ({ state, range, match, chain }) => {
          if (state.doc.resolve(range.from).parent.type.name !== KNOTEN.aufklapperTitel) return null;
          chain().deleteRange(range).aufklapperTitelEbene(match[1].length).run();
        },
      }),
    ];
  },

  addKeyboardShortcuts() {
    return {
      Backspace: () => titelRuecktaste(this.editor),
      Enter: () => titelEnter(this.editor),
    };
  },
});

const AufklapperTitel = Node.create({
  name: KNOTEN.aufklapperTitel,
  content: 'inline*',
  defining: true,
  selectable: false,
  isolating: true,

  addAttributes() {
    return {
      /** Ebene 1 bis 6, wenn der Titel eine Überschrift ist (`<summary><h2>`), sonst null. */
      ebene: {
        default: null,
        rendered: false,
        parseHTML: (el: HTMLElement) => {
          const kopf = el.querySelector(UEBERSCHRIFT_TAGS);
          return kopf ? Number(kopf.tagName.slice(1)) : null;
        },
      },
    };
  },

  parseHTML() {
    return [{ tag: 'summary', contentElement: (el: HTMLElement) => el.querySelector<HTMLElement>(UEBERSCHRIFT_TAGS) ?? el }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const ebene = node.attrs.ebene as number | null;
    return ebene ? ['summary', HTMLAttributes, [`h${ebene}`, 0]] : ['summary', HTMLAttributes, 0];
  },
});

const AufklapperInhalt = Node.create({
  name: KNOTEN.aufklapperInhalt,
  content: 'block+',
  defining: true,
  selectable: false,

  parseHTML() {
    return [{ tag: `div[data-type="${KNOTEN.aufklapperInhalt}"]` }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': KNOTEN.aufklapperInhalt }), 0];
  },

  addKeyboardShortcuts() {
    return { Enter: () => inhaltVerlassen(this.editor) };
  },
});

export const AufklapperTeile = [Aufklapper, AufklapperTitel, AufklapperInhalt];
