/**
 * Gemeinsame Ansicht für Blöcke, die aus Quelltext eine Grafik zeigen (Diagramm, SVG): Grafik,
 * Werkzeuge beim Überfahren, Bearbeiten im Code-Editor neben der Grafik und Vorschau nach Tipp-Pause.
 * Lässt sich der Code beim Bearbeiten nicht zeichnen, bleibt der letzte Stand stehen, darunter ein Hinweis.
 * Ist die Grafik niedrig, heißt der Block `niedrig`: Mit dem Finger stehen die Werkzeuge dann über ihr (bloecke.css).
 */
import type { Editor } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { NodeSelection, type Transaction } from '@tiptap/pm/state';
import type { NodeView } from '@tiptap/pm/view';
import { closeHistory } from '@tiptap/pm/history';
import type { EditorKontext } from '../../../vertrag';
import type { Befund } from '../../../../integration/befund';
import { CodeBereich } from '../../../code-editor/bereich';
import type { CodeSprache } from '../../../code-editor/editor';
import { TEXTE_CODE_EDITOR } from '../../../../texte/code-editor';
import { element, verzoegert, werkzeugLeiste } from './dom';
import { menueZeigen, type MenueTeil } from './schwebend';
import { abgeleitet, beimAbbau, editorSignal, spaeter } from '../../../abbau';
import { eingabeAnmelden, entwurfEmpfangen, type KnotenEntwurf } from '../../../eingaben';

/** Ereignis an der Ansicht eines Knotens, das die Bearbeitung öffnet (Slash, Enter, Eingaberegel). */
export const BEARBEITEN_EREIGNIS = 'kt-bearbeiten';

/** Pause nach dem Tippen, bis Vorschau und Dokument nachziehen. */
export const TIPP_PAUSE_MS = 400;

export function bearbeitungAnstossen(editor: Editor, pos: number): void {
  if (editor.isDestroyed) return;
  const dom = editor.view.nodeDOM(pos);
  if (dom instanceof HTMLElement) dom.dispatchEvent(new CustomEvent(BEARBEITEN_EREIGNIS));
}

/** Enter auf einem ausgewählten Knoten dieses Typs öffnet die Bearbeitung. */
export function enterOeffnetBearbeitung(editor: Editor, typName: string): boolean {
  const { selection } = editor.state;
  if (!(selection instanceof NodeSelection) || selection.node.type.name !== typName || !editor.isEditable) return false;
  bearbeitungAnstossen(editor, selection.from);
  return true;
}

export interface QuelltextTexte {
  quelltext: string;
  fertig: string;
}

export abstract class QuelltextAnsicht implements NodeView {
  readonly dom: HTMLElement;
  protected readonly grafik: HTMLElement;
  protected readonly leiste: HTMLElement;
  /** Hinweis unter der Vorschau, solange der Code beim Bearbeiten nicht zu zeichnen ist. */
  private readonly standHinweis: HTMLElement;
  private bereich: CodeBereich | null = null;
  /** Läuft, solange der Quelltext offen ist; bricht mit dem Beenden oder dem Abbau ab. */
  private bearbeitung: AbortController | null = null;
  /** Alles, was die Ansicht anmeldet oder öffnet, hängt hieran; destroy bricht nur ab. */
  protected readonly abbau = new AbortController();
  private readonly spaeterUebernehmen = verzoegert(TIPP_PAUSE_MS, (text: string) => {
    this.darstellen(text);
    this.quelltextUebernehmen(text);
  });

  constructor(
    protected node: PmNode,
    protected readonly editor: Editor,
    protected readonly getPos: () => number | undefined,
    protected readonly kontext: EditorKontext,
    klasse: string,
    private readonly texte: QuelltextTexte,
  ) {
    this.dom = element('div', `kt-quelltext-block ${klasse}`);
    this.dom.contentEditable = 'false';
    this.grafik = element('div', 'kt-quelltext-grafik');
    this.leiste = werkzeugLeiste('kt-quelltext-leiste');
    this.standHinweis = element('div', 'kt-quelltext-hinweis fehler kt-quelltext-stand', { 'aria-live': 'polite' });
    this.standHinweis.hidden = true;
    const vorschau = element('div', 'kt-quelltext-vorschau');
    vorschau.append(this.grafik, this.standHinweis);
    this.dom.append(vorschau, this.leiste);
    this.grafik.addEventListener('click', () => {
      if (this.editor.isEditable && !this.bearbeitet) this.bearbeiten();
    });
    this.dom.addEventListener(BEARBEITEN_EREIGNIS, () => this.bearbeiten());
    entwurfEmpfangen(this.dom, this.abbau.signal, (entwurf) => this.entwurfAnnehmen(entwurf));
    // Grafik und Werkzeuge ändern ihre Größe mit Inhalt, Breite, Schrift und Bearbeiten.
    if (typeof ResizeObserver !== 'undefined') {
      const groessenWache = new ResizeObserver(() => this.hoeheEinordnen());
      groessenWache.observe(this.grafik);
      groessenWache.observe(this.leiste);
      beimAbbau(this.abbau.signal, () => groessenWache.disconnect());
    }
    // Die letzten Anschläge vor dem Abbau verfallen; der Wechsel der Seite übernimmt sie vorher (`eingabeAnmelden`).
    beimAbbau(this.abbau.signal, () => this.spaeterUebernehmen.abbrechen());
  }

  /**
   * Niedrig heißt: Oben rechts in der Grafik reichten die Werkzeuge über ihre halbe Höhe. Mit dem Finger
   * träfe das Tippen, das den Quelltext öffnen soll, dann einen Knopf; die Werkzeuge stehen darum über der Grafik, in
   * einem Streifen so hoch wie sie selbst. Ihr Abstand vom Rand ist oben und rechts derselbe (bloecke.css); rechts
   * bleibt er auch über der Grafik, darum zählt er von dort. Ohne sichtbare Werkzeuge (Lesen, Bearbeiten) ist nichts
   * niedrig.
   */
  private hoeheEinordnen(): void {
    const werkzeuge = this.leiste.offsetHeight;
    const rand = parseFloat(getComputedStyle(this.leiste).right) || 0;
    this.dom.classList.toggle('niedrig', werkzeuge > 0 && rand + werkzeuge > this.grafik.offsetHeight / 2);
    this.dom.style.setProperty('--kt-werkzeuge-hoehe', `${werkzeuge}px`);
  }

  /** Muss nach dem Konstruktor der Unterklasse aufgerufen werden. */
  protected starten(): void {
    this.leiste.replaceChildren(...this.werkzeuge());
    this.darstellen(this.quelltext());
  }

  protected abstract darstellen(quelltext: string): void;
  protected abstract werkzeuge(): HTMLElement[];
  /** Hervorhebung, Vorschläge und Prüfung im Code-Editor. */
  protected abstract sprache(): CodeSprache;
  /** Hat sich etwas geändert, das neu gezeichnet werden muss? */
  protected abstract mussNeuZeichnen(alt: PmNode, neu: PmNode): boolean;

  protected quelltext(): string {
    return (this.node.attrs.quelltext as string) ?? '';
  }

  protected get bearbeitet(): boolean {
    return this.bereich !== null;
  }

  /**
   * Beim Bearbeiten: Ging das Zeichnen schief, bleibt die letzte Grafik stehen und darunter steht `meldung`
   * (null nimmt den Hinweis weg). Außerhalb der Bearbeitung zeigt der Block seine Meldung selbst.
   */
  protected standZeigen(meldung: string | null): void {
    const zeigen = meldung !== null && this.bearbeitet;
    this.standHinweis.hidden = !zeigen;
    this.standHinweis.textContent = zeigen ? `${meldung} ${TEXTE_CODE_EDITOR.letzterStand}` : '';
  }

  /** Befunde zum Code (etwa aus dem Zeichnen) im Code-Editor markieren; nur, solange `text` dort noch steht. */
  protected befundeMelden(text: string, befunde: readonly Befund[]): void {
    this.bereich?.befundeZeigen(text, befunde);
  }

  /** Ändert Attribute; `eigenerSchritt` trennt die Änderung im Verlauf von der vorigen (Einstellungen der Werkzeuge). */
  protected attributeSetzen(attrs: Record<string, unknown>, eigenerSchritt = false): void {
    const pos = this.getPos();
    if (pos == null) return;
    const tr = eigenerSchritt ? closeHistory(this.editor.state.tr) : this.editor.state.tr;
    this.editor.view.dispatch(tr.setNodeMarkup(pos, undefined, { ...this.node.attrs, ...attrs }));
  }

  private quelltextUebernehmen(text: string): void {
    if (text !== this.quelltext()) this.attributeSetzen({ quelltext: text });
  }

  /**
   * Öffnet den Quelltext. `start` ist ein Entwurf vom Neuladen: Er steht im Feld und in der Vorschau, noch
   * nicht übernommen; ins Dokument kommt er erst, wenn der Nutzer weitertippt oder abschließt (Fertig, Esc, daneben
   * klicken, Wechsel der Seite, Mod+S).
   */
  bearbeiten(start?: string): void {
    if (this.bearbeitet || !this.editor.isEditable) return;
    // Der Code steht genau so da, wie er in der Datei steht; ordnen nur auf ausdrücklichen Wunsch (CodeBereich).
    const bereich = new CodeBereich({
      text: start ?? this.quelltext(),
      sprache: this.sprache(),
      beschriftung: this.texte.quelltext,
      fertig: this.texte.fertig,
      pauseMs: TIPP_PAUSE_MS,
      beiAenderung: (text) => this.spaeterUebernehmen(text),
      beiBeenden: (zurueck) => this.beenden(zurueck),
    });
    this.dom.classList.add('bearbeitet');
    this.dom.prepend(bereich.dom);
    this.bereich = bereich;
    const bearbeitung = abgeleitet(this.abbau.signal);
    this.bearbeitung = bearbeitung;
    document.addEventListener('pointerdown', this.beiZeigerAussen, { capture: true, signal: bearbeitung.signal });
    beimAbbau(bearbeitung.signal, () => bereich.zerstoeren());
    // Vor dem Wechsel der Seite und bei Mod+S kommen die Anschläge der Tipp-Pause ins Dokument; der Quelltext bleibt
    // offen. Beim Löschen der Seite verfallen sie.
    eingabeAnmelden(this.editor.view, {
      uebernehmen: () => {
        this.festhalten(bereich);
        return true;
      },
      verwerfen: () => this.spaeterUebernehmen.abbrechen(),
      festhalten: () => this.festhalten(bereich),
      entwurf: () => this.entwurf(bereich.text()),
    }, bearbeitung.signal);
    bereich.fokus();
    if (start !== undefined && start !== this.quelltext()) this.darstellen(start);
  }

  /** Bringt den Stand des Felds sofort ins Dokument, auch einen Entwurf vom Neuladen, der noch nicht übernommen ist. */
  private festhalten(bereich: CodeBereich): void {
    this.spaeterUebernehmen.abbrechen();
    const text = bereich.text();
    if (text === this.quelltext()) return;
    this.darstellen(text);
    this.quelltextUebernehmen(text);
  }

  /** Der Quelltext im Feld, solange er nicht im Dokument steht (auch die Anschläge der Tipp-Pause). */
  private entwurf(text: string): KnotenEntwurf | null {
    const pos = this.getPos();
    const vorher = this.quelltext();
    return pos == null || text === vorher ? null : { art: 'quelltext', pos, vorher, text };
  }

  /** Ein Entwurf vom Neuladen öffnet den Quelltext wieder, solange der Block im Dokument noch derselbe ist. */
  private entwurfAnnehmen(entwurf: KnotenEntwurf): void {
    if (entwurf.art === 'quelltext' && entwurf.vorher === this.quelltext()) this.bearbeiten(entwurf.text);
  }

  private readonly beiZeigerAussen = (e: PointerEvent) => {
    if (!this.dom.contains(e.target as Node)) this.beenden();
  };

  beenden(zurueckInsDokument = false): void {
    const bereich = this.bereich;
    if (!bereich) return;
    this.spaeterUebernehmen.abbrechen();
    const text = bereich.text();
    this.bearbeitung?.abort();
    this.bearbeitung = null;
    bereich.dom.remove();
    this.bereich = null;
    this.dom.classList.remove('bearbeitet');
    this.standZeigen(null);
    this.quelltextUebernehmen(text);
    this.darstellen(this.quelltext());
    if (zurueckInsDokument) {
      const pos = this.getPos();
      if (pos != null) this.editor.chain().focus().setNodeSelection(pos).run();
    }
  }

  update(node: PmNode): boolean {
    if (node.type !== this.node.type) return false;
    const alt = this.node;
    this.node = node;
    this.leiste.replaceChildren(...this.werkzeuge());
    if (!this.bearbeitet && this.mussNeuZeichnen(alt, node)) this.darstellen(this.quelltext());
    return true;
  }

  selectNode(): void {
    this.dom.classList.add('ausgewaehlt');
  }

  deselectNode(): void {
    this.dom.classList.remove('ausgewaehlt');
  }

  stopEvent(ereignis: Event): boolean {
    const ziel = ereignis.target as Node;
    return Boolean(this.bereich?.dom.contains(ziel) || this.leiste.contains(ziel));
  }

  ignoreMutation(): boolean {
    return true;
  }

  /** Menü der Werkzeuge am Anker; es hängt am Signal der Ansicht und schließt mit ihrem Abbau. */
  protected menueOeffnen(anker: HTMLElement, teile: MenueTeil[], titel: string): void {
    menueZeigen(anker, teile, { titel, signal: this.abbau.signal });
  }

  destroy(): void {
    this.abbau.abort();
  }
}

/** Position eines eben eingefügten Knotens (gleiche Instanz) im Dokument. */
export function knotenPosition(doc: PmNode, knoten: PmNode): number | null {
  let gefunden: number | null = null;
  doc.descendants((n, pos) => {
    if (gefunden !== null) return false;
    if (n === knoten) gefunden = pos;
    return true;
  });
  return gefunden;
}

/** Ein Block ersetzt den leeren Absatz, in dem der Cursor steht (etwa nach dem Slash-Befehl). */
function leererAbsatz(tr: Transaction, knoten: PmNode): { from: number; to: number } | null {
  const { $from, empty } = tr.selection;
  if (!knoten.isBlock || !empty || $from.depth < 1 || !$from.parent.isTextblock || $from.parent.content.size > 0) return null;
  return { from: $from.before(), to: $from.after() };
}

/**
 * Fügt einen Blockknoten an der Auswahl ein (oder ersetzt `ersetzen`), wählt ihn aus und öffnet seine Bearbeitung,
 * sobald die Ansicht steht.
 */
export function einfuegenUndOeffnen(
  editor: Editor,
  tr: Transaction,
  knoten: PmNode,
  ersetzen?: { from: number; to: number },
): void {
  const bereich = ersetzen ?? leererAbsatz(tr, knoten);
  if (bereich) tr.replaceWith(bereich.from, bereich.to, knoten);
  else tr.replaceSelectionWith(knoten);
  const pos = knotenPosition(tr.doc, knoten);
  if (pos === null) return;
  if (knoten.isBlock) tr.setSelection(NodeSelection.create(tr.doc, pos));
  spaeter(editorSignal(editor), () => bearbeitungAnstossen(editor, pos));
}
