/**
 * Hinweisboxen `> [!typ] Titel` mit neun Typen. Gelesen werden sie aus Zitaten (das Zitat prüft seine erste
 * Zeile), geschrieben in der vorgefundenen Schreibweise. Die Ansicht zeigt das Symbol des Typs; ein Klick
 * darauf öffnet die Typwahl.
 */
import { tastaturSetzen } from '../../../kern/tastaturart';
import { InputRule, Node, wrappingInputRule, type JSONContent, type MarkdownParseHelpers, type MarkdownToken } from '@tiptap/core';
import Blockquote from '@tiptap/extension-blockquote';
import type { Node as PMKnoten } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import type { EditorView, NodeView, ViewMutationRecord } from '@tiptap/pm/view';
import {
  HINWEIS_TYPEN,
  hinweisKopfLesen,
  hinweisTypLesen,
  hinweisTypSchreiben,
  istHinweisTyp,
  type HinweisKopf,
  type HinweisTyp,
} from '../../../markdown/dialekt';
import { bloeckeVerbinden } from '../../../markdown/blockfolge';
import { innereBloecke } from '../../../markdown/marked';
import { TEXTE_EDITOR_BASIS as T } from '../../../texte/editor-basis';
import { menueZeigen, type MenueTeil } from '../bloecke/gemeinsam/schwebend';
import { element, symbol, symbolKnopf } from './dom';
import { modusFolgen } from './modus';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    hinweisbox: {
      setHinweisbox: (typ?: HinweisTyp) => ReturnType;
    };
  }
}

export const HINWEIS_SYMBOLE: Record<HinweisTyp, string> = {
  note: 'fa-solid fa-note-sticky',
  info: 'fa-solid fa-circle-info',
  tip: 'fa-solid fa-lightbulb',
  important: 'fa-solid fa-circle-exclamation',
  success: 'fa-solid fa-circle-check',
  warning: 'fa-solid fa-triangle-exclamation',
  caution: 'fa-solid fa-hand',
  error: 'fa-solid fa-circle-xmark',
  neutral: 'fa-solid fa-quote-left',
};

/** Unbekannte Typen bleiben in der Datei wörtlich und erscheinen neutral. */
const darstellungsTyp = (typ: string): HinweisTyp => (istHinweisTyp(typ) ? typ : 'neutral');
const typName = (typ: string): string => (istHinweisTyp(typ) ? T.hinweis.typen[typ] : typ);

const TYPEN_MUSTER = [...HINWEIS_TYPEN, 'danger', 'default'].join('|');

export const Hinweisbox = Node.create({
  name: 'hinweisbox',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      typ: {
        default: 'info',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-hinweis') ?? 'info',
        renderHTML: (attrs: { typ: string }) => ({ 'data-hinweis': attrs.typ }),
      },
      /** Schreibweise des Typs in der Datei (etwa `WARNING`); null für neue Boxen. */
      schreibweise: { default: null, rendered: false },
      titel: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-titel') ?? '',
        renderHTML: (attrs: { titel: string }) => (attrs.titel ? { 'data-titel': attrs.titel } : {}),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-hinweis]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', { ...HTMLAttributes, class: 'kt-hinweisbox' }, 0];
  },

  // Boxen lesen ihren Inhalt als Blöcke, auch direkt unter der Kopfzeile; das Zitat bleibt der Ersatzweg.
  markdownTokenName: 'ktHinweisbox',
  markdownTokenizer: {
    name: 'ktHinweisbox',
    level: 'block',
    start: () => -1,
    tokenize(src, _tokens, lexer) {
      const treffer = findeHinweisbox(src);
      if (!treffer) return undefined;
      return { type: 'ktHinweisbox', raw: treffer.raw, kopf: treffer.kopf, tokens: innereBloecke(lexer, treffer.inhalt) };
    },
  },
  parseMarkdown: (token, helpers) => {
    const kopf = token.kopf as HinweisKopf;
    const inhalt = helpers.parseChildren(token.tokens ?? []);
    return helpers.createNode(
      'hinweisbox',
      { typ: hinweisTypLesen(kopf.schreibweise), schreibweise: kopf.schreibweise, titel: kopf.titel },
      inhalt.length ? inhalt : [helpers.createNode('paragraph', undefined, [])],
    );
  },

  renderMarkdown: (node, helpers) => {
    const typ = hinweisTypSchreiben(node.attrs?.typ ?? 'info', node.attrs?.schreibweise ?? null);
    const titel = (node.attrs?.titel as string | undefined)?.trim();
    const inhalt = bloeckeVerbinden(
      (node.content ?? []).map((kind: JSONContent, i: number) => ({ typ: kind.type, text: helpers.renderChild?.(kind, i) ?? helpers.renderChildren([kind]) })),
    );
    const zeilen = [`[!${typ}]${titel ? ` ${titel}` : ''}`, ...(inhalt ? inhalt.split('\n') : [])];
    return zeilen.map((zeile) => (zeile ? `> ${zeile}` : '>')).join('\n');
  },

  addCommands() {
    return {
      setHinweisbox:
        (typ = 'info') =>
        ({ commands }) =>
          commands.wrapIn(this.name, { typ, schreibweise: null }),
    };
  },

  addInputRules() {
    return [
      wrappingInputRule({
        find: new RegExp(`^:::(${TYPEN_MUSTER})\\s$`, 'i'),
        type: this.type,
        getAttributes: (treffer) => ({ typ: hinweisTypLesen(treffer[1]), schreibweise: null }),
      }),
      new InputRule({
        find: new RegExp(`^\\[!(${TYPEN_MUSTER})\\]\\s$`, 'i'),
        handler: ({ state, range, match }) => {
          const $von = state.doc.resolve(range.from);
          const zitatTiefe = $von.depth - 1;
          if (zitatTiefe < 1 || $von.node(zitatTiefe).type.name !== 'blockquote' || $von.index(zitatTiefe) !== 0) return null;
          state.tr
            .setNodeMarkup($von.before(zitatTiefe), this.type, { typ: hinweisTypLesen(match[1]), schreibweise: null, titel: '' })
            .delete(range.from, range.to);
        },
      }),
    ];
  },

  addNodeView() {
    return ({ node, view, getPos }) => new HinweisboxAnsicht(node, view, getPos);
  },
});

/** Zeilenanfang eines Zitats: bis zu 3 Leerzeichen, `>` und ein Leerzeichen, das zur Marke gehört (CommonMark). */
const ZITAT_MARKE = /^ {0,3}>[ \t]?/;

interface HinweisboxTreffer {
  raw: string;
  kopf: HinweisKopf;
  /** Markdown unter der Kopfzeile, ohne Zitatmarken. */
  inhalt: string;
}

/**
 * Hinweisbox am Anfang von `src`: Zeilen mit `>`, die erste `[!typ] Titel`. Der Inhalt darunter ist Markdown wie
 * außerhalb, auch direkt unter der Kopfzeile (`[TOC]`, ein Bild, `$$`), obwohl CommonMark diese Zeilen noch zum Absatz
 * der Kopfzeile zählt; so schreibt MarkdownCraft die Box. Folgt eine Zeile ohne `>` und ohne Leerzeile davor, könnte sie
 * noch zur Box gehören (faule Fortsetzung); dann liest das Zitat selbst (`hinweisboxAusZitat`), ebenso bei einer
 * Zeile mit 4 Leerzeichen Einzug direkt unter der Kopfzeile: MarkdownCraft schreibt Code nie so, und CommonMark wie andere
 * Programme zeigen sie als Text des Absatzes (kein Codeblock).
 */
export function findeHinweisbox(src: string): HinweisboxTreffer | null {
  // Zeile für Zeile statt die ganze Datei zu teilen: Jeder Block fragt hier.
  const innen: string[] = [];
  let ende = 0;
  while (ende < src.length || innen.length === 0) {
    const umbruch = src.indexOf('\n', ende);
    const zeile = src.slice(ende, umbruch < 0 ? src.length : umbruch);
    if (!ZITAT_MARKE.test(zeile)) {
      if (innen.length === 0 || zeile.trim()) return null;
      break;
    }
    innen.push(zeile.replace(ZITAT_MARKE, ''));
    ende = umbruch < 0 ? src.length : umbruch + 1;
  }
  if (innen.length > 1 && /^(?: {4}|\t)/.test(innen[1])) return null;
  const kopf = hinweisKopfLesen(innen[0].trim());
  if (!kopf) return null;
  return { raw: src.slice(0, ende), kopf, inhalt: innen.slice(1).join('\n') };
}

/** Zitat, das eine Hinweisbox erkennt, wenn seine erste Zeile `[!typ]` ist. */
export const ZitatMitHinweisbox = Blockquote.extend({
  // Mod+Shift+B gehört der Seitenleiste (Befehlsregister); ein Zitat entsteht mit "> ", über Slash oder das Menü.
  addKeyboardShortcuts() {
    return {};
  },
  parseMarkdown(token, helpers) {
    return hinweisboxAusZitat(token, helpers) ?? this.parent?.(token, helpers) ?? [];
  },
  // Blöcke verbunden wie in jedem Behälter (src/markdown/blockfolge.ts), jede Zeile mit `>`, leere nur `>`.
  renderMarkdown: (node, helpers) => {
    const inhalt = bloeckeVerbinden((node.content ?? []).map((kind, i) => ({ typ: kind.type, text: helpers.renderChild?.(kind, i) ?? helpers.renderChildren([kind]) })));
    return inhalt ? zitieren(inhalt) : '';
  },
});

/** Setzt `> ` vor jede Zeile; Zeilen ohne Text bekommen `>` allein. */
function zitieren(text: string): string {
  return text
    .split('\n')
    .map((zeile) => (zeile.trim() ? `> ${zeile}` : '>'))
    .join('\n');
}

function hinweisboxAusZitat(token: MarkdownToken, helpers: MarkdownParseHelpers): JSONContent | null {
  const [erster, ...rest] = token.tokens ?? [];
  if (erster?.type !== 'paragraph') return null;
  const [kopfZeile, ...folgeZeilen] = (erster.raw ?? '').replace(/\n+$/, '').split('\n');
  const kopf = hinweisKopfLesen(kopfZeile.trim());
  if (!kopf) return null;
  const inhalt: JSONContent[] = [];
  const restText = folgeZeilen.join('\n');
  if (restText.trim()) {
    const tokens = helpers.tokenizeInline?.(restText) ?? [{ type: 'text', raw: restText, text: restText }];
    inhalt.push(helpers.createNode('paragraph', undefined, helpers.parseInline(tokens)));
  }
  inhalt.push(...helpers.parseChildren(rest));
  if (!inhalt.length) inhalt.push(helpers.createNode('paragraph', undefined, []));
  return helpers.createNode(
    'hinweisbox',
    { typ: hinweisTypLesen(kopf.schreibweise), schreibweise: kopf.schreibweise, titel: kopf.titel },
    inhalt,
  );
}

/** Ansicht: Symbol (Typwahl) links, Titel und Inhalt rechts. */
class HinweisboxAnsicht implements NodeView {
  readonly dom: HTMLElement;
  readonly contentDOM: HTMLElement;
  private readonly kopf: HTMLElement;
  private readonly typKnopf: HTMLButtonElement;
  private readonly titel: HTMLInputElement;
  /** Offene Typwahl: Ein zweiter Klick aufs Symbol schließt sie. */
  private menueSchliessen: (() => void) | null = null;
  /** Die Typwahl hängt hieran; destroy bricht nur ab. */
  private readonly abbau = new AbortController();
  private readonly modusAbmelden: () => void;

  constructor(
    private knoten: PMKnoten,
    private readonly view: EditorView,
    private readonly getPos: () => number | undefined,
  ) {
    this.typKnopf = symbolKnopf(HINWEIS_SYMBOLE.info, T.hinweis.typWaehlen, 'kt-hinweis-symbol');
    this.typKnopf.addEventListener('click', () => this.typMenue());
    this.titel = element('input', 'kt-hinweis-titel');
    tastaturSetzen(this.titel, 'zeile');
    this.titel.placeholder = T.hinweis.titel;
    this.titel.addEventListener('input', () => this.attributeSetzen({ titel: this.titel.value }));
    this.titel.addEventListener('keydown', (e) => this.titelTaste(e));
    this.titel.addEventListener('blur', () => this.darstellen());
    this.kopf = element('div', 'kt-hinweis-kopf', this.titel);
    this.kopf.contentEditable = 'false';
    this.contentDOM = element('div', 'kt-hinweis-inhalt');
    const rumpf = element('div', 'kt-hinweis-rumpf', this.kopf, this.contentDOM);
    this.dom = element('div', 'kt-hinweisbox', this.typKnopf, rumpf);
    // Beim Lesen wirkt die Typwahl nicht und ist kein Halt für Tab, der Titel ist schreibgeschützt.
    this.modusAbmelden = modusFolgen(view, () => this.modusWechsel());
    this.darstellen();
  }

  /** Lesen und Bearbeiten haben gewechselt; eine offene Typwahl schließt beim Lesen. */
  private modusWechsel(): void {
    if (!this.view.editable) this.menueSchliessen?.();
    this.darstellen();
  }

  update(knoten: PMKnoten): boolean {
    if (knoten.type !== this.knoten.type) return false;
    this.knoten = knoten;
    this.darstellen();
    return true;
  }

  stopEvent(e: Event): boolean {
    const ziel = e.target as globalThis.Node;
    return this.typKnopf.contains(ziel) || this.kopf.contains(ziel);
  }

  ignoreMutation(m: ViewMutationRecord): boolean {
    return m.type !== 'selection' && !this.contentDOM.contains(m.target);
  }

  destroy(): void {
    this.modusAbmelden();
    this.abbau.abort();
  }

  private darstellen(): void {
    const typ = this.knoten.attrs.typ as string;
    const titel = this.knoten.attrs.titel as string;
    this.dom.dataset.hinweis = darstellungsTyp(typ);
    this.typKnopf.replaceChildren(symbol(HINWEIS_SYMBOLE[darstellungsTyp(typ)]));
    this.typKnopf.title = `${typName(typ)}: ${T.hinweis.typWaehlen}`;
    this.typKnopf.disabled = !this.view.editable;
    if (document.activeElement !== this.titel) this.titel.value = titel;
    this.titel.readOnly = !this.view.editable;
    this.kopf.classList.toggle('kt-ohne-titel', !titel && document.activeElement !== this.titel);
  }

  /** Zeigt das Titelfeld (auch ohne Titel) und setzt den Fokus hinein. */
  private titelZeigen(): void {
    this.kopf.classList.remove('kt-ohne-titel');
    this.titel.focus();
  }

  private attributeSetzen(neu: Record<string, unknown>): void {
    const pos = this.getPos();
    if (pos === undefined) return;
    this.view.dispatch(this.view.state.tr.setNodeMarkup(pos, undefined, { ...this.knoten.attrs, ...neu }));
  }

  private titelTaste(e: KeyboardEvent): void {
    if (e.key !== 'Enter' && e.key !== 'Escape' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const pos = this.getPos();
    if (pos === undefined) return;
    const { tr } = this.view.state;
    this.view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1))));
    this.view.focus();
  }

  /** Typwahl am Symbol: schwebt über allem am Seitenkörper, so schneidet sie kein Rahmen ab. */
  private typMenue(): void {
    if (this.menueSchliessen) return this.menueSchliessen();
    if (!this.view.editable) return;
    const aktuell = this.knoten.attrs.typ as string;
    const teile: MenueTeil[] = [
      ...HINWEIS_TYPEN.map((typ): MenueTeil => ({
        art: 'eintrag',
        titel: T.hinweis.typen[typ],
        symbol: HINWEIS_SYMBOLE[typ],
        aktiv: typ === aktuell,
        daten: { hinweis: typ },
        aktion: () => this.attributeSetzen({ typ, schreibweise: null }),
      })),
      { art: 'trenner' },
      { art: 'eintrag', titel: T.hinweis.titel, symbol: 'fa-solid fa-heading', aktion: () => this.titelZeigen() },
    ];
    const menue = menueZeigen(this.typKnopf, teile, {
      klasse: 'kt-hinweis-menue',
      titel: T.hinweis.typWaehlen,
      signal: this.abbau.signal,
      beimSchliessen: () => (this.menueSchliessen = null),
    });
    this.menueSchliessen = () => menue.schliessen();
  }
}
