/**
 * Codeblock mit Hervorhebung (lowlight). Leiste beim Überfahren: Ausführen (nur mit Anbindung),
 * Sprachwahl (suchbar), Zeilenumbruch, Kopieren. Mod+Enter im Block führt aus. Markdown: Code-Zaun, Infozeile
 * wörtlich (Sprache als erstes Wort, Rest erhalten); die Ausgabe eines Laufs steht nie in der Datei.
 *
 * Zeilenumbruch je Block: Vorgabe ist Umbruch an, auch für jeden Block ohne Angabe. Der Knopf schaltet den
 * Block auf seitliches Rollen; das steht als `wrap=off` in der Infozeile hinter der Sprache (`docs/FORMAT.md`).
 */
import { Extension, type Editor, type JSONContent, type MarkdownToken } from '@tiptap/core';
import { CodeBlockLowlight } from '@tiptap/extension-code-block-lowlight';
import type { Node as PmNode } from '@tiptap/pm/model';
import { NodeSelection, Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import type { EditorView, NodeView, ViewMutationRecord } from '@tiptap/pm/view';
import { TEXTE_BLOECKE } from '../../../../texte/editor-bloecke';
import type { EditorKontext } from '../../../vertrag';
import { svgInfoLesen } from '../../../../integration/svg/kern';
import { kuerzelText } from '../../../../kern/befehle';
import { element, ersteWort, symbolKnopf, werkzeugLeiste, zaunFuer, zaunInfo } from '../gemeinsam/dom';
import { ausfuehrSprache, CodeAusgabe } from './ausfuehren';
import { lowlight, sprachId, sprachTitel } from './sprachen';
import { sprachwahlZeigen, type SprachWahl } from './sprachwahl';
import { abgeleitet, beimAbbau } from '../../../abbau';

const T = TEXTE_BLOECKE.code;
const KOPIERT_ANZEIGE_MS = 2000;
const AUSFUEHREN_KUERZEL = 'Mod+Enter';

/** Ansicht je Block-DOM, für Mod+Enter. */
const ANSICHTEN = new WeakMap<Node, CodeAnsicht>();

export function codeText(node: JSONContent): string {
  return (node.content ?? []).map((teil) => teil.text ?? '').join('');
}

/** Wort der Infozeile für einen Block, der seitlich rollt statt umzubrechen; `wrap=on` ist die Vorgabe und entfällt. */
export const OHNE_UMBRUCH = 'wrap=off';
const UMBRUCH_WORT = /(?:^|\s+)wrap=(on|off)(?=\s|$)/gi;
const IST_UMBRUCH_WORT = /^wrap=(on|off)$/i;

/** Infozeile eines Code-Zauns, zerlegt. */
export interface CodeInfo {
  sprache: string | null;
  /** Alles hinter Sprache und Umbruch, unverändert. */
  rest: string;
  umbruch: boolean;
}

/**
 * Zerlegt die Infozeile. Die Sprache ist das erste Wort, wie in CommonMark und für Diagramm und SVG (die so auch
 * `mermaid wrap=off` als Diagramm lesen); ist das erste Wort `wrap=...`, hat der Block keine Sprache. Der Umbruch steht
 * an jeder Stelle; mehrere Angaben fasst der Block zu einer zusammen, die erste gilt. Der Rest bleibt wörtlich, ohne
 * Umbruch-Angaben, damit Schreiben und erneutes Lesen denselben Block ergeben.
 */
export function infoLesen(info: string): CodeInfo {
  const ganz = info.trim();
  const erstes = ersteWort(ganz);
  const sprache = erstes && !IST_UMBRUCH_WORT.test(erstes) ? erstes : null;
  const hinter = sprache ? ganz.slice(sprache.length) : ganz;
  const angaben = [...hinter.matchAll(UMBRUCH_WORT)];
  const umbruch = angaben[0]?.[1].toLowerCase() !== 'off';
  const rest = hinter.replace(UMBRUCH_WORT, '').trim();
  return { sprache, rest, umbruch };
}

/** Infozeile aus Sprache, Umbruch und Rest; Umbruch an (Vorgabe) steht nicht da. */
export function infoZeile(sprache: string | null | undefined, rest: string | null | undefined, umbruch = true): string {
  return [sprache ?? '', umbruch ? '' : OHNE_UMBRUCH, rest ?? ''].filter(Boolean).join(' ');
}

export function zaunSchreiben(info: string, inhalt: string): string {
  const zaun = zaunFuer(inhalt);
  return inhalt ? `${zaun}${info}\n${inhalt}\n${zaun}` : `${zaun}${info}\n${zaun}`;
}

function istZaun(token: MarkdownToken): boolean {
  return /^ {0,3}(```|~~~)/.test(token.raw ?? '');
}

class CodeAnsicht implements NodeView {
  readonly dom: HTMLElement;
  readonly contentDOM: HTMLElement;
  private readonly leiste: HTMLElement;
  private readonly sprachKnopf: HTMLButtonElement;
  private readonly umbruchKnopf: HTMLButtonElement;
  private readonly kopierKnopf: HTMLButtonElement;
  private readonly ausfuehrKnopf: HTMLButtonElement;
  private kopiertZeit: ReturnType<typeof setTimeout> | undefined;
  private ausgabe: CodeAusgabe | null = null;
  private lauf: AbortController | null = null;
  /** Lauf, Sprachwahl und Anzeige "kopiert" hängen hieran; destroy bricht nur ab. */
  private readonly abbau = new AbortController();

  constructor(
    private node: PmNode,
    private readonly editor: Editor,
    private readonly getPos: () => number | undefined,
    private readonly kontext: EditorKontext,
  ) {
    this.dom = element('div', 'kt-code');
    this.leiste = werkzeugLeiste('kt-code-leiste');
    this.sprachKnopf = element('button', 'kt-knopf flach kt-code-sprache', { type: 'button', title: T.sprache });
    this.sprachKnopf.addEventListener('mousedown', (e) => e.preventDefault());
    this.sprachKnopf.addEventListener('click', () => this.spracheWaehlen());
    // Umbruch ändert die Datei: beim Lesen ausgeblendet wie die Sprachwahl (bloecke.css).
    this.umbruchKnopf = symbolKnopf('fa-solid fa-arrow-turn-down', T.umbruch, () => this.umbruchUmschalten());
    this.umbruchKnopf.classList.add('kt-code-umbruch');
    this.kopierKnopf = symbolKnopf('fa-regular fa-copy', T.kopieren, () => void this.kopieren());
    this.ausfuehrKnopf = symbolKnopf('fa-solid fa-play', T.ausfuehren(kuerzelText(AUSFUEHREN_KUERZEL)), () => this.knopfAusfuehren());
    this.ausfuehrKnopf.classList.add('kt-code-ausfuehren');
    this.leiste.append(this.sprachKnopf, this.umbruchKnopf, this.kopierKnopf);
    const pre = element('pre');
    this.contentDOM = element('code');
    pre.append(this.contentDOM);
    pre.spellcheck = false;
    this.dom.append(this.leiste, pre);
    // Die Anbindung kann kommen und gehen: beim Überfahren und Betreten neu nachsehen.
    this.dom.addEventListener('pointerenter', () => this.ausfuehrenZeigen());
    this.dom.addEventListener('focusin', () => this.ausfuehrenZeigen());
    ANSICHTEN.set(this.dom, this);
    beimAbbau(this.abbau.signal, () => clearTimeout(this.kopiertZeit));
    this.beschriften();
    this.ausfuehrenZeigen();
  }

  /** Sprache für die Ausführung, wenn die Anbindung da ist und sie kennt; sonst null. */
  private ausfuehrbar(): string | null {
    const dienst = this.kontext.codeAusfuehren;
    return dienst ? ausfuehrSprache(this.node.attrs.language as string | null, dienst.sprachen()) : null;
  }

  /** Knopf nur, wenn ausführbar (oder ein Lauf läuft); ohne Anbindung ist nichts zu sehen. */
  private ausfuehrenZeigen(): void {
    const zeigen = this.lauf !== null || this.ausfuehrbar() !== null;
    const da = this.ausfuehrKnopf.parentNode === this.leiste;
    if (zeigen && !da) this.leiste.prepend(this.ausfuehrKnopf);
    if (!zeigen && da) this.ausfuehrKnopf.remove();
    if (!zeigen) return;
    const laeuft = this.lauf !== null;
    const leer = !this.node.textContent.trim();
    const zeichen = this.ausfuehrKnopf.querySelector('i');
    zeichen?.classList.toggle('fa-play', !laeuft);
    zeichen?.classList.toggle('fa-stop', laeuft);
    const titel = laeuft ? T.abbrechen : leer ? T.ausfuehrenLeer : T.ausfuehren(kuerzelText(AUSFUEHREN_KUERZEL));
    this.ausfuehrKnopf.title = titel;
    this.ausfuehrKnopf.setAttribute('aria-label', titel);
    this.ausfuehrKnopf.disabled = !laeuft && leer;
  }

  private knopfAusfuehren(): void {
    if (this.lauf) this.lauf.abort();
    else void this.ausfuehren();
  }

  /** Mod+Enter: führt aus, wenn möglich; während eines Laufs geschluckt. Sonst bleibt die Taste frei. */
  tasteAusfuehren(): boolean {
    if (this.lauf) return true;
    if (!this.ausfuehrbar() || !this.node.textContent.trim()) return false;
    void this.ausfuehren();
    return true;
  }

  private async ausfuehren(): Promise<void> {
    const dienst = this.kontext.codeAusfuehren;
    const sprache = this.ausfuehrbar();
    const code = this.node.textContent;
    if (!dienst || !sprache || !code.trim() || this.lauf) return;
    const steuerung = abgeleitet(this.abbau.signal);
    this.lauf = steuerung;
    const ausgabe = this.ausgabeHolen();
    ausgabe.laeuft();
    this.ausfuehrenZeigen();
    try {
      const ergebnis = await dienst.ausfuehren(sprache, code, steuerung.signal);
      if (this.lauf === steuerung) ausgabe.ergebnis(ergebnis);
    } catch (fehler) {
      if (this.lauf !== steuerung) return;
      if (steuerung.signal.aborted) ausgabe.abgebrochen();
      else ausgabe.fehler(fehler instanceof Error && fehler.message ? fehler.message : String(fehler));
    } finally {
      if (this.lauf === steuerung) this.lauf = null;
      this.ausfuehrenZeigen();
    }
  }

  private ausgabeHolen(): CodeAusgabe {
    if (!this.ausgabe) {
      const ausgabe = new CodeAusgabe({
        abbrechen: () => this.lauf?.abort(),
        schliessen: () => this.ausgabeSchliessen(),
        zurZeile: (zeile) => this.zurZeile(zeile),
        kopieren: (text) => this.inZwischenablage(text),
        uebernehmen: this.editor.isEditable ? (text) => this.ausgabeUebernehmen(text) : null,
      });
      beimAbbau(this.abbau.signal, () => ausgabe.abbauen());
      this.ausgabe = ausgabe;
      this.dom.append(ausgabe.dom);
    }
    return this.ausgabe;
  }

  /**
   * Ausgabe als eigener Textblock (Sprache `text`) direkt unter dem Codeblock. Ein Zeilenende am Schluss,
   * wie print() es anhängt, fällt weg; der neue Block ist ein gewöhnlicher Codeblock und landet so in der Datei.
   */
  private ausgabeUebernehmen(text: string): void {
    const pos = this.getPos();
    const typ = this.editor.state.schema.nodes.codeBlock;
    const inhalt = text.replace(/\n$/, '');
    if (pos == null || !typ || !inhalt || !this.editor.isEditable) return;
    const nach = pos + this.node.nodeSize;
    const knoten = typ.create({ language: 'text' }, this.editor.state.schema.text(inhalt));
    const tr = this.editor.state.tr.insert(nach, knoten);
    tr.setSelection(TextSelection.create(tr.doc, nach + 1 + inhalt.length)).scrollIntoView();
    this.editor.view.dispatch(tr);
    this.editor.view.focus();
  }

  private async inZwischenablage(text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      this.kontext.melden(T.kopierenFehler, 'fehler');
      return false;
    }
  }

  private ausgabeSchliessen(): void {
    this.lauf?.abort();
    this.lauf = null;
    this.ausgabe?.abbauen();
    this.ausgabe?.dom.remove();
    this.ausgabe = null;
    this.ausfuehrenZeigen();
  }

  /** Schreibmarke an den Anfang der Zeile `zeile` (ab 1) im Block. */
  private zurZeile(zeile: number): void {
    const pos = this.getPos();
    if (pos == null) return;
    const zeilen = this.node.textContent.split('\n');
    const nummer = Math.min(Math.max(zeile, 1), zeilen.length);
    const versatz = zeilen.slice(0, nummer - 1).reduce((summe, z) => summe + z.length + 1, 0);
    this.editor.chain().focus().setTextSelection(pos + 1 + versatz).run();
  }

  private beschriften(): void {
    const sprache = this.node.attrs.language as string | null;
    this.sprachKnopf.textContent = sprachTitel(sprache) ?? T.automatisch;
    this.contentDOM.className = sprache ? `language-${sprache}` : '';
    const umbruch = this.node.attrs.umbruch !== false;
    this.dom.classList.toggle('rollt', !umbruch);
    this.umbruchKnopf.classList.toggle('aktiv', umbruch);
    this.umbruchKnopf.setAttribute('aria-pressed', String(umbruch));
  }

  private spracheWaehlen(): void {
    if (!this.editor.isEditable) return;
    const sprache = this.node.attrs.language as string | null;
    sprachwahlZeigen(this.sprachKnopf, sprachId(sprache) ?? sprache, (wahl) => this.wahlAnwenden(wahl), this.abbau.signal);
  }

  private wahlAnwenden(wahl: SprachWahl): void {
    const pos = this.getPos();
    if (pos == null) return;
    const text = this.node.textContent;
    const { state } = this.editor;
    if (wahl.art === 'sprache') {
      this.attributeSetzen(pos, { language: wahl.id });
    } else if (wahl.art === 'diagramm' && state.schema.nodes.diagramm) {
      const knoten = state.schema.nodes.diagramm.create({ quelltext: text });
      this.editor.view.dispatch(state.tr.replaceWith(pos, pos + this.node.nodeSize, knoten));
    } else if (wahl.art === 'svg' && state.schema.nodes.svgBlock) {
      const einstellungen = svgInfoLesen(`svg ${this.node.attrs.info ?? ''}`);
      const knoten = state.schema.nodes.svgBlock.create({ quelltext: text, ...einstellungen });
      this.editor.view.dispatch(state.tr.replaceWith(pos, pos + this.node.nodeSize, knoten));
    }
    this.editor.commands.focus();
  }

  /** Schaltet den Umbruch dieses Blocks um; er steht in der Datei und gilt so auch beim Lesen. */
  private umbruchUmschalten(): void {
    const pos = this.getPos();
    if (pos == null || !this.editor.isEditable) return;
    this.attributeSetzen(pos, { umbruch: this.node.attrs.umbruch === false });
  }

  /**
   * Ändert Attribute des Blocks. Ist er als Ganzes ausgewählt (Mod+Alt+P), bleibt er es und mit ihm die gemerkte Stelle
   * im Code; `setNodeMarkup` allein höbe die Auswahl auf, und der Rückweg landete am Anfang des Codes.
   */
  private attributeSetzen(pos: number, attrs: Record<string, unknown>): void {
    const { state } = this.editor;
    const tr = state.tr.setNodeMarkup(pos, undefined, { ...this.node.attrs, ...attrs });
    if (state.selection instanceof NodeSelection && state.selection.from === pos) tr.setSelection(NodeSelection.create(tr.doc, pos));
    this.editor.view.dispatch(tr);
  }

  private async kopieren(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.node.textContent);
    } catch {
      this.kontext.melden(T.kopierenFehler, 'fehler');
      return;
    }
    const zeichen = this.kopierKnopf.querySelector('i');
    zeichen?.classList.replace('fa-copy', 'fa-check');
    zeichen?.classList.replace('fa-regular', 'fa-solid');
    this.kopierKnopf.title = T.kopiert;
    clearTimeout(this.kopiertZeit);
    this.kopiertZeit = setTimeout(() => {
      zeichen?.classList.replace('fa-check', 'fa-copy');
      zeichen?.classList.replace('fa-solid', 'fa-regular');
      this.kopierKnopf.title = T.kopieren;
    }, KOPIERT_ANZEIGE_MS);
  }

  update(node: PmNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.beschriften();
    this.ausfuehrenZeigen();
    return true;
  }

  stopEvent(ereignis: Event): boolean {
    const ziel = ereignis.target as Node;
    return this.leiste.contains(ziel) || !!this.ausgabe?.dom.contains(ziel);
  }

  ignoreMutation(mutation: ViewMutationRecord): boolean {
    if (mutation.type === 'selection') return false;
    return !this.contentDOM.contains(mutation.target);
  }

  destroy(): void {
    this.abbau.abort();
  }
}

/** Mod+Enter im Codeblock; vor dem harten Umbruch, der die Taste sonst zum Verlassen des Blocks nutzt. */
const ausfuehrTaste = Extension.create({
  name: 'codeAusfuehren',
  priority: 1000,
  addKeyboardShortcuts() {
    return {
      'Mod-Enter': ({ editor }) => {
        const { $from } = editor.state.selection;
        if ($from.parent.type.name !== 'codeBlock') return false;
        const dom = editor.view.nodeDOM($from.before());
        return (dom && ANSICHTEN.get(dom)?.tasteAusfuehren()) ?? false;
      },
    };
  },
});

/**
 * Den ganzen Codeblock auswählen (im Befehlsregister mit Mod+Alt+P): Tab rückt im Code ein und verlässt ihn
 * nie; mit dem Block als Auswahl führt Tab zu seinen Tasten (Sprache, Umbruch, Kopieren, Ausführen). Die Stelle im Code
 * bleibt gemerkt, solange der Block ausgewählt ist: Kommt der Fokus aus den Tasten in den Text zurück (Umschalt+Tab),
 * oder drückt man Esc (im Text oder an einer Taste des Blocks), steht die Schreibmarke wieder dort. Sonst ersetzte das
 * nächste Zeichen den ganzen Block.
 */
const stelleSchluessel = new PluginKey<number | null>('ktCodeStelle');

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    ktCodeAuswahl: {
      /** Wählt den Codeblock mit der Schreibmarke als Ganzes aus; außerhalb eines Codeblocks geht es nicht. */
      codeblockAuswaehlen: () => ReturnType;
    };
  }
}

/** Schreibmarke zurück an die gemerkte Stelle im Code; false, wenn keine gemerkt ist. */
function zurueckInDenCode(view: EditorView): boolean {
  const stelle = stelleSchluessel.getState(view.state);
  if (stelle == null) return false;
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, stelle)).setMeta(stelleSchluessel, null));
  return true;
}

const codeblockAuswahl = Extension.create({
  name: 'codeBlockAuswaehlen',

  addCommands() {
    return {
      codeblockAuswaehlen:
        () =>
        ({ state, tr, dispatch }) => {
          const { $head } = state.selection;
          if (!(state.selection instanceof TextSelection) || $head.parent.type.name !== 'codeBlock') return false;
          if (dispatch) tr.setSelection(NodeSelection.create(tr.doc, $head.before())).setMeta(stelleSchluessel, $head.pos);
          return true;
        },
    };
  },

  addKeyboardShortcuts() {
    return { Escape: ({ editor }) => zurueckInDenCode(editor.view) };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin<number | null>({
        key: stelleSchluessel,
        state: {
          init: () => null,
          // Gemerkt bleibt die Stelle nur, solange genau ihr Block ausgewählt ist.
          apply(tr, alt, _vorher, nachher) {
            const neu = tr.getMeta(stelleSchluessel) as number | null | undefined;
            if (neu !== undefined) return neu;
            if (alt === null) return null;
            const stelle = tr.mapping.map(alt);
            const { selection } = nachher;
            const imBlock = selection instanceof NodeSelection && selection.node.type.name === 'codeBlock' && selection.from < stelle && stelle < selection.to;
            return imBlock ? stelle : null;
          },
        },
        // Esc an einer Taste des ausgewählten Blocks: zurück in den Text, dort holt `focus` die Stelle.
        view(view) {
          const taste = (e: KeyboardEvent) => {
            const { selection } = view.state;
            if (e.key !== 'Escape' || e.defaultPrevented || e.target === view.dom || stelleSchluessel.getState(view.state) == null) return;
            if (!(selection instanceof NodeSelection) || !view.nodeDOM(selection.from)?.contains(e.target as Node)) return;
            e.preventDefault();
            view.focus();
          };
          view.dom.addEventListener('keydown', taste);
          return { destroy: () => view.dom.removeEventListener('keydown', taste) };
        },
        props: {
          handleDOMEvents: {
            focus: (view, e) => {
              if (e.target === view.dom) zurueckInDenCode(view);
              return false;
            },
          },
        },
      }),
    ];
  },
});

export function codeBlock(kontext: EditorKontext) {
  return CodeBlockLowlight.extend({
    addAttributes() {
      return {
        ...this.parent?.(),
        /** Alles hinter Sprache und Umbruch in der Infozeile, unverändert. */
        info: { default: '', rendered: false },
        /**
         * Bricht lange Zeilen um (Vorgabe, auch ohne Angabe in der Datei); false: der Block rollt seitlich.
         * Im HTML (Zwischenablage) als `data-umbruch="aus"`, damit Ausschneiden und Einfügen ihn behalten.
         */
        umbruch: {
          default: true,
          parseHTML: (el: HTMLElement) => el.getAttribute('data-umbruch') !== 'aus',
          renderHTML: (attrs: { umbruch?: boolean }) => (attrs.umbruch === false ? { 'data-umbruch': 'aus' } : {}),
        },
      };
    },

    parseMarkdown: (token, h) => {
      const zaun = istZaun(token);
      if (!zaun && token.codeBlockStyle !== 'indented') return [];
      const { sprache, rest, umbruch } = infoLesen(zaun ? zaunInfo(token.raw) : '');
      const text = (token.text as string | undefined) ?? '';
      return h.createNode('codeBlock', { language: sprache, info: rest, umbruch }, text ? [h.createTextNode(text)] : []);
    },

    renderMarkdown: (node) =>
      zaunSchreiben(infoZeile(node.attrs?.language, node.attrs?.info, node.attrs?.umbruch !== false), codeText(node)),

    addNodeView() {
      return ({ node, editor, getPos }) => new CodeAnsicht(node, editor, getPos, kontext);
    },

    addExtensions() {
      return [...(this.parent?.() ?? []), ausfuehrTaste, codeblockAuswahl];
    },
  }).configure({
    lowlight,
    defaultLanguage: null,
    enableTabIndentation: true,
    tabSize: 2,
  });
}
