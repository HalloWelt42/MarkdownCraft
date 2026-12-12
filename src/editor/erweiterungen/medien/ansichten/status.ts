/**
 * Ansicht der Status-Plakette. Ausgewählt öffnet sich darunter ein kleines Feld für Text und Farbe; es schwebt am
 * Seitenkörper, so schneidet es kein Rahmen ab (etwa der einer Tabelle). Änderungen gelten sofort, Enter
 * oder Escape schließt.
 */
import { tastaturSetzen } from '../../../../kern/tastaturart';
import type { NodeViewRenderer, NodeViewRendererProps } from '@tiptap/core';
import type { NodeView } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import { STATUS_FARB_TITEL, TEXTE_MEDIEN } from '../../../../texte/editor-medien';
import { BEDIENUNG, element } from '../bedienung/dom';
import { STATUS_FARBEN } from '../knoten/status';
import type { MedienDienst } from '../dienst';
import { Umgebung, aenderungIgnorieren, ereignisAnhalten } from './umgebung';
import { schwebendZeigen, type Schwebend } from '../../bloecke/gemeinsam/schwebend';

const T = TEXTE_MEDIEN.status;

class StatusAnsicht implements NodeView {
  readonly dom: HTMLElement;
  private readonly u: Umgebung;
  private readonly plakette: HTMLElement;
  private feld: Schwebend | null = null;
  private farbKnoepfe: HTMLButtonElement[] = [];

  constructor(props: NodeViewRendererProps, dienst: MedienDienst) {
    this.u = new Umgebung(props);
    this.plakette = element('span', { klasse: 'kt-status', attribute: { 'data-platzhalter': T.platzhalter } });
    this.dom = element('span', { klasse: 'kt-status-huelle' }, [this.plakette]);
    // Gezogen: Das Feld geht zu, es stünde sonst über der Stelle, an die die Plakette soll. Es schwebt am
    // Seitenkörper, nicht in der Plakette; Ziehen im Feld erreicht sie also nie.
    this.dom.addEventListener('dragstart', () => this.feldSchliessen());
    this.darstellen();
  }

  private darstellen(): void {
    const { farbe, text } = this.u.knoten.attrs;
    this.plakette.className = `kt-status kt-${String(farbe)}`;
    this.plakette.textContent = String(text ?? '');
    for (const knopf of this.farbKnoepfe) knopf.classList.toggle('aktiv', knopf.dataset.farbe === farbe);
  }

  private feldBauen(): HTMLElement {
    const eingabe = element('input', { klasse: 'kt-eingabe', attribute: { type: 'text', placeholder: T.platzhalter, 'aria-label': T.platzhalter } });
    tastaturSetzen(eingabe, 'name');
    eingabe.value = String(this.u.knoten.attrs.text ?? '');
    eingabe.addEventListener('input', () => this.u.attributeSetzen({ text: eingabe.value }));
    eingabe.addEventListener('keydown', (ereignis) => {
      if (ereignis.key === 'Enter' || ereignis.key === 'Escape') {
        ereignis.preventDefault();
        this.feldSchliessen();
        this.u.editor.commands.focus();
      }
    });
    const farben = element(
      'div',
      { klasse: 'kt-status-farben', attribute: { role: 'group', 'aria-label': T.farbe } },
      STATUS_FARBEN.map((farbe) => {
        const knopf = element('button', { klasse: `kt-status-farbwahl kt-${farbe}`, titel: STATUS_FARB_TITEL[farbe], attribute: { type: 'button', 'data-farbe': farbe } });
        knopf.classList.toggle('aktiv', farbe === this.u.knoten.attrs.farbe);
        this.farbKnoepfe.push(knopf);
        knopf.addEventListener('mousedown', (ereignis) => ereignis.preventDefault());
        knopf.addEventListener('click', () => this.u.attributeSetzen({ farbe }));
        return knopf;
      }),
    );
    const fokus = () => {
      eingabe.focus();
      eingabe.select();
    };
    // Gleich (noch in der Geste, damit am Tablett die Tastatur aufgeht) und noch einmal, sobald der Editor seinen
    // eigenen, verzögerten Fokus gesetzt hat: Kommt der Status aus der Werkzeugleiste ("Einfügen"), holt der Editor den
    // Fokus erst danach zurück, und getippter Text ersetzte den ausgewählten Status (Gegenprüfung).
    queueMicrotask(fokus);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (eingabe.isConnected && this.feld && document.activeElement !== eingabe) fokus();
      }),
    );
    return element('div', { klasse: `kt-schwebend kt-status-feld ${BEDIENUNG}` }, [eingabe, farben]);
  }

  private feldSchliessen(): void {
    const feld = this.feld;
    this.feld = null;
    this.farbKnoepfe = [];
    feld?.schliessen();
  }

  selectNode(): void {
    this.dom.classList.add('ProseMirror-selectednode');
    if (!this.u.bearbeitbar() || this.feld) return;
    this.feld = schwebendZeigen(this.dom, this.feldBauen(), { lage: 'unten', signal: this.u.signal, beimSchliessen: () => this.feldSchliessen() });
  }

  deselectNode(): void {
    this.dom.classList.remove('ProseMirror-selectednode');
    this.feldSchliessen();
  }

  update(knoten: PMNode): boolean {
    if (knoten.type !== this.u.knoten.type) return false;
    this.u.knoten = knoten;
    this.darstellen();
    return true;
  }

  /** Bricht das Signal der Ansicht ab; was sie anmeldet oder öffnet, hängt daran. */
  destroy(): void {
    this.u.abbauen();
  }

  stopEvent = ereignisAnhalten;
  ignoreMutation = aenderungIgnorieren;
}

export function statusAnsicht(dienst: MedienDienst): NodeViewRenderer {
  return (props) => new StatusAnsicht(props, dienst);
}
