/**
 * Ansicht der Spalten: Raster nach Layout, darüber eine Leiste (Anzahl, Layout, Löschen), sobald die
 * Schreibmarke in den Spalten steht. Weniger Spalten führen den Inhalt der entfernten in die letzte über.
 */
import type { NodeViewRenderer, NodeViewRendererProps } from '@tiptap/core';
import type { NodeView } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import { TEXTE_MEDIEN } from '../../../../texte/editor-medien';
import { BEDIENUNG, element } from '../bedienung/dom';
import { leisteBauen, type Leiste, type LeistenEintrag } from '../bedienung/leiste';
import { KNOTEN } from '../knoten/namen';
import { SPALTEN_MAX, SPALTEN_MIN, STANDARD_LAYOUT, istLayout, layoutsFuer, raster, type Layout } from '../knoten/spalten';
import type { MedienDienst } from '../dienst';
import { beimAbbau } from '../../../abbau';
import { Umgebung } from './umgebung';

const T = TEXTE_MEDIEN.spalten;

const LAYOUT_TITEL: Record<Layout, string> = {
  gleich: T.gleich,
  'links-schmal': T.linksSchmal,
  'rechts-schmal': T.rechtsSchmal,
  'mitte-breit': T.mitteBreit,
};

/** Kleine Vorschau eines Layouts aus Balken, als Inhalt des Layoutknopfs. */
function layoutVorschau(layout: Layout, anzahl: number): HTMLElement {
  const vorschau = element('span', { klasse: 'kt-spalten-vorschau', attribute: { 'aria-hidden': 'true' } });
  vorschau.style.gridTemplateColumns = raster(layout, anzahl);
  for (let i = 0; i < anzahl; i += 1) vorschau.append(element('span'));
  return vorschau;
}

/** Ist eine Spalte leer (nur ein leerer Absatz)? Dann entfällt sie beim Zusammenführen. */
function istLeer(spalte: PMNode): boolean {
  return spalte.childCount === 1 && spalte.firstChild?.type.name === 'paragraph' && spalte.firstChild.content.size === 0;
}

class SpaltenAnsicht implements NodeView {
  readonly dom: HTMLElement;
  readonly contentDOM: HTMLElement;
  private readonly u: Umgebung;
  private readonly leisteOrt: HTMLElement;
  private leiste: Leiste | null = null;
  private leistenAnzahl = 0;
  private readonly pruefen = () => this.auswahlPruefen();

  constructor(props: NodeViewRendererProps, dienst: MedienDienst) {
    this.u = new Umgebung(props);
    this.leisteOrt = element('div', { klasse: `kt-spalten-leiste-ort ${BEDIENUNG}`, attribute: { contenteditable: 'false' } });
    this.contentDOM = element('div', { klasse: 'kt-spalten' });
    this.dom = element('div', { klasse: 'kt-spalten-block' }, [this.leisteOrt, this.contentDOM]);
    this.u.editor.on('selectionUpdate', this.pruefen);
    this.u.editor.on('update', this.pruefen);
    beimAbbau(this.u.signal, () => {
      this.u.editor.off('selectionUpdate', this.pruefen);
      this.u.editor.off('update', this.pruefen);
    });
    this.darstellen();
  }

  private layout(): string {
    return String(this.u.knoten.attrs.layout ?? STANDARD_LAYOUT);
  }

  private darstellen(): void {
    const anzahl = this.u.knoten.childCount;
    this.contentDOM.dataset.layout = this.layout();
    this.contentDOM.style.setProperty('--kt-spalten-raster', raster(this.layout(), anzahl));
    if (anzahl !== this.leistenAnzahl) {
      this.leistenAnzahl = anzahl;
      this.leiste = leisteBauen(this.leistenEintraege(anzahl), this.u.signal);
      this.leisteOrt.replaceChildren(this.leiste.element);
    }
    this.leiste?.aktualisieren();
  }

  private leistenEintraege(anzahl: number): LeistenEintrag[] {
    const zahlen = element(
      'span',
      { klasse: 'kt-segment', attribute: { role: 'group', 'aria-label': T.anzahl } },
      Array.from({ length: SPALTEN_MAX - SPALTEN_MIN + 1 }, (_, i) => {
        const zahl = SPALTEN_MIN + i;
        const knopf = element('button', { klasse: zahl === anzahl ? 'aktiv' : '', text: String(zahl), titel: `${zahl} ${T.anzahl}`, attribute: { type: 'button' } });
        knopf.addEventListener('mousedown', (ereignis) => ereignis.preventDefault());
        knopf.addEventListener('click', () => this.anzahlSetzen(zahl));
        return knopf;
      }),
    );
    const layouts = layoutsFuer(anzahl).map((layout) => {
      const eintrag: LeistenEintrag = {
        symbol: '',
        inhalt: () => layoutVorschau(layout, anzahl),
        titel: LAYOUT_TITEL[layout],
        aktion: () => this.layoutSetzen(layout),
        aktiv: () => (istLayout(this.layout()) ? this.layout() : STANDARD_LAYOUT) === layout,
      };
      return eintrag;
    });
    return [zahlen, 'trenner', ...layouts, 'trenner', { symbol: 'fa-regular fa-trash-can', titel: T.loeschen, aktion: () => this.u.loeschen(), gefahr: true }];
  }

  private layoutSetzen(layout: Layout): void {
    const pos = this.u.pos();
    if (pos === null) return;
    this.u.editor.view.dispatch(this.u.editor.state.tr.setNodeAttribute(pos, 'layout', layout));
  }

  /** Mehr Spalten hängen leere an; weniger führen den Inhalt der entfernten in die letzte verbleibende. */
  private anzahlSetzen(anzahl: number): void {
    const pos = this.u.pos();
    const knoten = this.u.knoten;
    if (pos === null || anzahl === knoten.childCount) return;
    const { schema } = this.u.editor.state;
    const spalten: PMNode[] = [];
    knoten.forEach((spalte) => spalten.push(spalte));
    let neu: PMNode[];
    if (anzahl > spalten.length) {
      const leer = () => schema.nodes[KNOTEN.spalte].create(null, schema.nodes.paragraph.create());
      neu = [...spalten, ...Array.from({ length: anzahl - spalten.length }, leer)];
    } else {
      const bleiben = spalten.slice(0, anzahl);
      const zusammen: PMNode[] = [];
      for (const spalte of [bleiben[anzahl - 1], ...spalten.slice(anzahl)]) {
        if (!istLeer(spalte) || zusammen.length === 0) spalte.forEach((block) => zusammen.push(block));
      }
      bleiben[anzahl - 1] = schema.nodes[KNOTEN.spalte].create(null, zusammen);
      neu = bleiben;
    }
    const layout = layoutsFuer(anzahl).includes(this.layout() as Layout) ? this.layout() : STANDARD_LAYOUT;
    const ersatz = knoten.type.create({ ...knoten.attrs, layout }, neu);
    this.u.editor.view.dispatch(this.u.editor.state.tr.replaceWith(pos, pos + knoten.nodeSize, ersatz));
  }

  private auswahlPruefen(): void {
    const pos = this.u.pos();
    if (pos === null) return;
    const { from, to } = this.u.editor.state.selection;
    const drin = from > pos && to < pos + this.u.knoten.nodeSize;
    this.dom.classList.toggle('kt-aktiv', drin && this.u.bearbeitbar());
  }

  update(knoten: PMNode): boolean {
    if (knoten.type !== this.u.knoten.type) return false;
    this.u.knoten = knoten;
    this.darstellen();
    return true;
  }

  stopEvent(ereignis: Event): boolean {
    return this.leisteOrt.contains(ereignis.target as Node);
  }

  ignoreMutation(mutation: MutationRecord | { type: 'selection'; target: Node }): boolean {
    if (mutation.type === 'selection') return false;
    // Eigene Attribute (Raster, Klasse kt-aktiv) sind keine Änderung am Inhalt; sonst baut der Editor die Ansicht
    // neu und die Leiste verschwindet, sobald sie erscheinen soll.
    const eigenesAttribut = mutation.type === 'attributes' && (mutation.target === this.contentDOM || mutation.target === this.dom);
    return this.leisteOrt.contains(mutation.target) || eigenesAttribut;
  }

  /** Bricht das Signal der Ansicht ab; was sie anmeldet oder öffnet, hängt daran. */
  destroy(): void {
    this.u.abbauen();
  }
}

export function spaltenAnsicht(dienst: MedienDienst): NodeViewRenderer {
  return (props) => new SpaltenAnsicht(props, dienst);
}
