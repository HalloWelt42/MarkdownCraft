/**
 * Formeln: im Text `$x$` (Knoten `inlineMath`) und als Block `$$` (Knoten `blockMath`).
 * Eigene Tokenizer nach der Pandoc-Regel, LaTeX wörtlich, Darstellung mit KaTeX (bei Bedarf geladen),
 * Bearbeiten per Klick im schwebenden Feld, Eingaberegeln `$x$` und `$$` + Enter. Die Formel-Werkstatt
 * (große Überlagerung) öffnet per Doppelklick, per Knopf im kleinen Feld und per Befehl `formelWerkstattEinfuegen`;
 * den Stift dort und Meldungen dazu liefert der Kontext.
 */
import { InputRule, Node, type Editor } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import type { NodeView } from '@tiptap/pm/view';
import { TEXTE_BLOECKE } from '../../../../texte/editor-bloecke';
import type { EditorKontext } from '../../../vertrag';
import { formelDarstellen } from '../../../../integration/formel/katex';
import {
  blockFormelLesen, blockFormelSchreiben, leereZeilenEntfernen, leerzeilenZusammenfassen, textFormelSchreiben,
  textFormelStart, FormelLauf, type SchutzLage,
} from '../../../../integration/formel/pandoc';
import { element } from '../gemeinsam/dom';
import { BEARBEITEN_EREIGNIS, einfuegenUndOeffnen, enterOeffnetBearbeitung, knotenPosition } from '../gemeinsam/quelltext-ansicht';
import { abgeleitet, editorSignal, spaeter } from '../../../abbau';
import { angelegtenEntfernen, eingabeAnmelden, entwurfEmpfangen, type KnotenEntwurf, type OffeneEingabe } from '../../../eingaben';
import { formelFeldZeigen, type FormelFeldGriff } from './feld';
import { formelWerkstattOeffnen } from './werkstatt';
import { startMitUmfeld } from '../../../../markdown/startsuche';

const T = TEXTE_BLOECKE.formel;

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    formel: {
      /** Formel im Text einfügen und Feld öffnen. */
      formelEinfuegen: (latex?: string) => ReturnType;
      /** Formelblock einfügen und Feld öffnen. */
      formelBlockEinfuegen: (latex?: string) => ReturnType;
      /** Neue Formel in der Formel-Werkstatt: im leeren Absatz als Block, sonst im Text. */
      formelWerkstattEinfuegen: () => ReturnType;
    };
  }
}

/** `$x$` beim Tippen des schließenden Dollars; kein Leerraum innen, kein maskiertes Dollar davor. */
export const TEXT_FORMEL_EINGABE = /(?:^|[^\\$])(\$([^\s$](?:[^$]*[^\s$\\])?)\$)$/;

/** Ereignis an der Ansicht einer Formel, das die Formel-Werkstatt öffnet. */
export const WERKSTATT_EREIGNIS = 'kt-formel-werkstatt';

function werkstattAnstossen(editor: Editor, pos: number): void {
  if (editor.isDestroyed) return;
  const dom = editor.view.nodeDOM(pos);
  if (dom instanceof HTMLElement) dom.dispatchEvent(new CustomEvent(WERKSTATT_EREIGNIS));
}

class FormelAnsicht implements NodeView {
  readonly dom: HTMLElement;
  private feldOffen = false;
  private feldGriff: FormelFeldGriff | null = null;
  private werkstattOffen = false;
  /** Die Formel ist nur für einen Entwurf vom Neuladen wieder angelegt und noch nicht übernommen (`angelegtUebernehmen`). */
  private angelegt = false;
  private auftrag = 0;
  /** Feld, Werkstatt und spätes KaTeX-Ergebnis hängen hieran; destroy bricht nur ab. */
  private readonly abbau = new AbortController();
  /** Solange Feld oder Werkstatt offen sind: angemeldet als offene Eingabe des Editors. */
  private eingabe: AbortController | null = null;

  constructor(
    private node: PmNode,
    private readonly editor: Editor,
    private readonly getPos: () => number | undefined,
    private readonly abgesetzt: boolean,
    private readonly kontext: EditorKontext,
  ) {
    this.dom = element(abgesetzt ? 'div' : 'span', abgesetzt ? 'kt-formel kt-formel-block' : 'kt-formel kt-formel-text');
    this.dom.contentEditable = 'false';
    this.dom.addEventListener('click', () => this.oeffnen());
    this.dom.addEventListener(BEARBEITEN_EREIGNIS, () => this.oeffnen());
    this.dom.addEventListener('dblclick', (e) => {
      e.preventDefault();
      this.werkstattOeffnen();
    });
    this.dom.addEventListener(WERKSTATT_EREIGNIS, () => this.werkstattOeffnen());
    entwurfEmpfangen(this.dom, this.abbau.signal, (entwurf, angelegt) => this.entwurfAnnehmen(entwurf, angelegt));
    // Gezogen: Das offene Feld übernimmt seinen Stand und geht zu, es stünde sonst über der Stelle, an die die Formel
    // soll, und nähme sie dort als Text auf.
    this.dom.addEventListener('dragstart', () => this.feldGriff?.schliessen());
    this.darstellen();
  }

  private latex(): string {
    return (this.node.attrs.latex as string) ?? '';
  }

  private darstellen(): void {
    const nummer = ++this.auftrag;
    const ziel = element(this.abgesetzt ? 'div' : 'span', 'kt-formel-satz');
    // Solange KaTeX lädt und setzt, ist die Formel beschäftigt (die Druckansicht wartet darauf).
    this.dom.setAttribute('aria-busy', 'true');
    void formelDarstellen(ziel, this.latex(), this.abgesetzt || Boolean(this.node.attrs.doppelt)).then((ergebnis) => {
      if (nummer !== this.auftrag || this.abbau.signal.aborted) return;
      this.dom.removeAttribute('aria-busy');
      this.dom.classList.toggle('leer', ergebnis === 'leer');
      if (ergebnis === 'leer') ziel.textContent = T.leer;
      else if (ergebnis === 'nicht-geladen') ziel.textContent = this.latex();
      this.dom.replaceChildren(ziel);
    });
  }

  private abgesetztDargestellt(): boolean {
    return this.abgesetzt || Boolean(this.node.attrs.doppelt);
  }

  /** Öffnet das kleine Feld; `start` ist ein Entwurf vom Neuladen, sonst steht die Formel darin. */
  private oeffnen(start?: string): void {
    if (this.feldOffen || this.werkstattOffen || !this.editor.isEditable) return;
    this.feldOffen = true;
    this.dom.classList.add('bearbeitet');
    this.feldGriff = formelFeldZeigen(this.dom, {
      latex: this.latex(),
      start,
      abgesetzt: this.abgesetztDargestellt(),
      fertig: (latex, zurueck) => this.uebernehmen(latex, zurueck),
      loeschen: this.abgesetzt ? () => this.entfernen() : undefined,
      signal: this.abbau.signal,
      werkstatt: (laufend) => {
        this.feldOffen = false;
        this.feldGriff = null;
        this.werkstattOeffnen(laufend);
      },
    });
    // Vor dem Wechsel der Seite schließt das Feld wie "Fertig", ohne den Fokus zu holen; beim Löschen der Seite verfällt
    // die Eingabe.
    const griff = this.feldGriff;
    this.eingabeMelden({
      uebernehmen: () => {
        griff.schliessen();
        return true;
      },
      verwerfen: () => griff.verwerfen(),
      entwurf: () => this.entwurf('feld', griff.text()),
    });
  }

  /**
   * Was eine offene Eingabe noch nicht übernommen hat; null, wenn sie die Formel unverändert zeigt. Eine neue, leere
   * Formel im Text kommt nicht in die Datei: Nach dem Laden legt der Editor sie für den Entwurf wieder an.
   */
  private entwurf(art: 'feld' | 'werkstatt', text: string): KnotenEntwurf | null {
    const pos = this.getPos();
    const vorher = this.latex();
    if (pos == null || text === vorher) return null;
    const ungeschrieben = !this.abgesetzt && !textFormelSchreiben(vorher, Boolean(this.node.attrs.doppelt));
    return { art, pos, vorher, text, ...(ungeschrieben ? { ungeschrieben } : {}) };
  }

  /** Ein Entwurf vom Neuladen öffnet seine Eingabe wieder, solange die Formel im Dokument noch dieselbe ist. */
  private entwurfAnnehmen(entwurf: KnotenEntwurf, angelegt: boolean): void {
    if (entwurf.vorher !== this.latex()) return;
    this.angelegt = angelegt;
    if (entwurf.art === 'werkstatt') this.werkstattOeffnen(entwurf.text);
    else if (entwurf.art === 'feld') this.oeffnen(entwurf.text);
  }

  /** Meldet die offene Eingabe an (Feld oder Werkstatt); sie gilt bis `eingabeBeendet` oder zum Abbau. */
  private eingabeMelden(offen: OffeneEingabe): void {
    this.eingabe?.abort();
    const eingabe = abgeleitet(this.abbau.signal);
    this.eingabe = eingabe;
    eingabeAnmelden(this.editor.view, offen, eingabe.signal);
  }

  private eingabeBeendet(): void {
    this.eingabe?.abort();
    this.eingabe = null;
  }

  /** Öffnet die Formel-Werkstatt; aus dem kleinen Feld wandert dessen laufende Eingabe mit. */
  private werkstattOeffnen(start: string = this.latex()): void {
    if (this.werkstattOffen || !this.editor.isEditable) return;
    if (this.feldOffen) {
      this.feldGriff?.zurWerkstatt();
      return;
    }
    this.werkstattOffen = true;
    this.dom.classList.add('bearbeitet');
    const werkstatt = formelWerkstattOeffnen({
      latex: start,
      original: this.latex(),
      abgesetzt: this.abgesetztDargestellt(),
      stift: this.kontext.formelStift,
      melden: (text, art) => this.kontext.melden(text, art),
      signal: this.abbau.signal,
      fertig: (latex, zurueck) => {
        this.werkstattOffen = false;
        // Abbrechen lässt die Formel, wie sie ist (eine neue, leere Formel im Text entfällt dabei).
        this.uebernehmen(latex ?? this.latex(), zurueck);
      },
    });
    // Vor dem Wechsel der Seite: Ungeändertes schließt, sonst fragt die Werkstatt nach (Verwerfen oder bleiben); wer
    // bleibt, bekommt den Fokus zurück. Beim Löschen der Seite schließt sie ohne Frage.
    this.eingabeMelden({
      uebernehmen: () => werkstatt.verlassen(),
      verwerfen: () => werkstatt.verwerfen(),
      fokussieren: () => werkstatt.fokussieren(),
      entwurf: () => this.entwurf('werkstatt', werkstatt.latex()),
    });
  }

  /** LaTeX so, wie es in der Datei stehen wird (siehe Pandoc-Regel zu Leerzeilen). */
  private latexFuerDatei(eingabe: string): string {
    return this.abgesetzt ? leereZeilenEntfernen(eingabe) : leerzeilenZusammenfassen(eingabe).trim();
  }

  private uebernehmen(eingabe: string, zurueck: boolean): void {
    const bisher = this.latex();
    // Gleich nach der Pandoc-Regel (etwa nur Leerraum am Rand von `$$ x $$`) gilt als unverändert: bleibt byte-gleich.
    // Das Feld gibt seinen Text ohne Leerraum am Rand zurück, auch bei einer abgesetzten Formel (Zeilen mit Einzug).
    const neu = this.latexFuerDatei(eingabe);
    const latex = neu.trim() === this.latexFuerDatei(bisher).trim() ? bisher : neu;
    this.feldOffen = false;
    this.feldGriff = null;
    this.eingabeBeendet();
    this.dom.classList.remove('bearbeitet');
    const angelegt = this.angelegt;
    this.angelegt = false;
    const pos = this.getPos();
    if (pos == null) return;
    if (angelegt) return this.angelegtUebernehmen(pos, latex, zurueck);
    if (!latex && !this.abgesetzt) return this.entfernen(zurueck);
    const { state, view } = this.editor;
    const tr = latex === bisher ? state.tr : state.tr.setNodeMarkup(pos, undefined, { ...this.node.attrs, latex });
    if (zurueck) {
      const nach = pos + this.node.nodeSize;
      tr.setSelection(this.abgesetzt ? NodeSelection.create(tr.doc, pos) : TextSelection.create(tr.doc, nach));
    }
    view.dispatch(tr);
    if (zurueck) view.focus();
  }

  /**
   * Für einen Entwurf vom Neuladen wieder angelegt (eine neue Formel im Text): Sie war keine Änderung und
   * geht ebenso wieder. Mit LaTeX kommt sie neu, als ein Schritt, den Rückgängig ganz zurücknimmt; leer bleibt sie weg.
   * Diese Ansicht ist danach abgebaut.
   */
  private angelegtUebernehmen(pos: number, latex: string, zurueck: boolean): void {
    const { view } = this.editor;
    const formel = latex ? this.node.type.create({ ...this.node.attrs, latex }) : null;
    angelegtenEntfernen(view, pos);
    if (formel) {
      const tr = view.state.tr.insert(pos, formel);
      if (zurueck) tr.setSelection(TextSelection.create(tr.doc, pos + formel.nodeSize));
      view.dispatch(tr);
    }
    if (zurueck) view.focus();
  }

  /** `fokus` = false beim Wechsel der Seite: Der Fokus bleibt, wo er hingeht (Schnellsuche). */
  private entfernen(fokus = true): void {
    this.feldOffen = false;
    this.eingabeBeendet();
    const pos = this.getPos();
    if (pos == null) return;
    const kette = this.editor.chain();
    (fokus ? kette.focus() : kette).deleteRange({ from: pos, to: pos + this.node.nodeSize }).run();
  }

  update(node: PmNode): boolean {
    if (node.type !== this.node.type) return false;
    const geaendert = node.attrs.latex !== this.node.attrs.latex || node.attrs.doppelt !== this.node.attrs.doppelt;
    this.node = node;
    if (geaendert) this.darstellen();
    return true;
  }

  selectNode(): void {
    this.dom.classList.add('ausgewaehlt');
  }

  deselectNode(): void {
    this.dom.classList.remove('ausgewaehlt');
  }

  ignoreMutation(): boolean {
    return true;
  }

  stopEvent(): boolean {
    return false;
  }

  /**
   * Bricht das Signal ab: Feld und Werkstatt schließen ohne Übernahme, sie hielten sonst über ihre
   * Rückrufe den abgebauten Editor; ein spätes KaTeX-Ergebnis verfällt.
   */
  destroy(): void {
    this.abbau.abort();
  }
}


/**
 * Lage einer Formel im Text für `FORMEL_SCHUTZ` davor, aus den zuvor gelesenen Token derselben Ebene: hinter einer
 * Formel `$x$` oder am Anfang (src/integration/formel/pandoc.ts).
 */
function schutzLage(tokens: readonly { type?: string; doppelt?: unknown }[]): SchutzLage {
  const davor = tokens.at(-1);
  if (!davor) return 'amAnfang';
  return davor.type === 'inlineMath' && !davor.doppelt ? 'hinterFormel' : 'sonst';
}

/**
 * Formeln für marked, je Lauf über einen Inline-Text (seine Token-Liste) mit einem `FormelLauf`. marked fragt in jedem
 * Schritt erst die Tokenizer (`lesen`), dann, wenn keiner liest, ab dem zweiten Zeichen nach dem nächsten Anfang
 * (`start`): Der Rest gehört zum Schritt davor. Passt ein Text nicht zum Lauf seiner Token-Liste (kein Ende seines
 * Texts), beginnt mit ihm ein neuer; passt der Rest nicht zum Schritt davor, wird ohne Lauf gesucht.
 */
function formelLaeufe() {
  const laeufe = new WeakMap<object, FormelLauf>();
  let schritt: { lauf: FormelLauf; ab: number } | null = null;
  return {
    lesen(src: string, tokens: object, lage: SchutzLage) {
      let lauf = laeufe.get(tokens);
      let ab = lauf ? lauf.stelle(src) : null;
      if (!lauf || ab === null) {
        lauf = new FormelLauf(src);
        laeufe.set(tokens, lauf);
        ab = 0;
      }
      schritt = { lauf, ab };
      return lauf.lesen(ab, lage);
    },
    start(rest: string): number {
      const s = schritt;
      if (!s || s.lauf.stelle(rest) !== s.ab + 1) return textFormelStart(rest);
      return s.lauf.start(s.ab + 1);
    },
  };
}

/** Für alle Leser gemeinsam: marked liest ohne Unterbrechung, Läufe trennt ihre Token-Liste. */
const laeufe = formelLaeufe();

export const textFormel = (kontext: EditorKontext) => Node.create({
  name: 'inlineMath',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  // Greifen und Verschieben ohne vorherige Auswahl; ein Klick ohne Bewegung öffnet weiter das Feld.
  draggable: true,

  addAttributes() {
    return {
      latex: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-latex') ?? '',
        renderHTML: (attrs) => ({ 'data-latex': attrs.latex }),
      },
      /** `$$x$$` im Text: abgesetzt dargestellt, so auch zurückgeschrieben. */
      doppelt: { default: false, rendered: false },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-type="inline-math"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return ['span', { ...HTMLAttributes, 'data-type': 'inline-math' }, textFormelSchreiben(node.attrs.latex, node.attrs.doppelt)];
  },

  renderText({ node }) {
    return textFormelSchreiben(node.attrs.latex, node.attrs.doppelt);
  },

  markdownTokenizer: {
    name: 'inlineMath',
    level: 'inline',
    // Der Anfang hängt am Zeichen davor (`\$`): eigene Vorwärtssuche je Lauf (`formelLaeufe`).
    start: startMitUmfeld((src: string) => laeufe.start(src)),
    tokenize: (src, tokens) => {
      const fund = laeufe.lesen(src, tokens, schutzLage(tokens));
      return fund ? { type: 'inlineMath', raw: fund.raw, latex: fund.latex, doppelt: fund.doppelt } : undefined;
    },
  },
  parseMarkdown: (token, h) => h.createNode('inlineMath', { latex: token.latex, doppelt: Boolean(token.doppelt) }),
  renderMarkdown: (node) => textFormelSchreiben((node.attrs?.latex as string) ?? '', Boolean(node.attrs?.doppelt)),

  addCommands() {
    return {
      formelEinfuegen:
        (latex = '') =>
        ({ editor, tr, dispatch }) => {
          if (dispatch) einfuegenUndOeffnen(editor, tr, this.type.create({ latex }));
          return true;
        },
      formelWerkstattEinfuegen:
        () =>
        ({ editor, tr, dispatch }) => {
          if (!dispatch) return true;
          const { $from, empty } = tr.selection;
          const leererAbsatz = empty && $from.depth >= 1 && $from.parent.isTextblock && $from.parent.content.size === 0;
          const knoten = leererAbsatz ? editor.schema.nodes.blockMath.create({ latex: '' }) : this.type.create({ latex: '' });
          if (leererAbsatz) tr.replaceWith($from.before(), $from.after(), knoten);
          else tr.replaceSelectionWith(knoten);
          const pos = knotenPosition(tr.doc, knoten);
          if (pos === null) return true;
          if (knoten.isBlock) tr.setSelection(NodeSelection.create(tr.doc, pos));
          spaeter(editorSignal(editor), () => werkstattAnstossen(editor, pos));
          return true;
        },
    };
  },

  addKeyboardShortcuts() {
    return { Enter: () => enterOeffnetBearbeitung(this.editor, this.name) };
  },

  addInputRules() {
    return [
      new InputRule({
        find: TEXT_FORMEL_EINGABE,
        handler: ({ state, range, match }) => {
          const ganz = match[1];
          const from = range.from + (match[0].length - ganz.length);
          state.tr.replaceWith(from, range.to, this.type.create({ latex: match[2] }));
        },
      }),
    ];
  },

  addNodeView() {
    return ({ node, editor, getPos }) => new FormelAnsicht(node, editor, getPos, false, kontext);
  },
});

/** Steht der Cursor am Ende eines Absatzes, der nur `$$` enthält? */
function blockEingabeBereich(editor: Editor): { from: number; to: number } | null {
  const { selection } = editor.state;
  const { $from } = selection;
  if (!selection.empty || $from.parent.type.name !== 'paragraph' || $from.depth < 1) return null;
  if ($from.parent.textContent !== '$$' || $from.parentOffset !== 2) return null;
  return { from: $from.before(), to: $from.after() };
}

export const blockFormel = (kontext: EditorKontext) => Node.create({
  name: 'blockMath',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      latex: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-latex') ?? '',
        renderHTML: (attrs) => ({ 'data-latex': attrs.latex }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="block-math"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return ['div', { ...HTMLAttributes, 'data-type': 'block-math' }, blockFormelSchreiben(node.attrs.latex)];
  },

  markdownTokenizer: {
    name: 'blockMath',
    level: 'block',
    /** Formelblöcke unterbrechen keinen Absatz; dort gilt `$$x$$` als Formel im Text (wie bei Pandoc). */
    start: () => -1,
    tokenize: (src) => {
      const fund = blockFormelLesen(src);
      return fund ? { type: 'blockMath', raw: fund.raw, latex: fund.latex } : undefined;
    },
  },
  parseMarkdown: (token, h) => h.createNode('blockMath', { latex: token.latex }),
  renderMarkdown: (node) => blockFormelSchreiben((node.attrs?.latex as string) ?? ''),

  addCommands() {
    return {
      formelBlockEinfuegen:
        (latex = '') =>
        ({ editor, tr, dispatch }) => {
          if (dispatch) einfuegenUndOeffnen(editor, tr, this.type.create({ latex }));
          return true;
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      Enter: () => {
        if (enterOeffnetBearbeitung(this.editor, this.name)) return true;
        const bereich = blockEingabeBereich(this.editor);
        if (!bereich) return false;
        return this.editor.commands.command(({ tr, dispatch }) => {
          if (dispatch) einfuegenUndOeffnen(this.editor, tr, this.type.create({ latex: '' }), bereich);
          return true;
        });
      },
    };
  },

  addNodeView() {
    return ({ node, editor, getPos }) => new FormelAnsicht(node, editor, getPos, true, kontext);
  },
});
