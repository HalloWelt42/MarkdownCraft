/**
 * Ansicht für Inhalte im iframe mit fester Höhe: PDF und Einbettung. Ein schmaler Kopf mit Symbol und Name
 * dient zum Auswählen (Klicks im iframe erreicht der Editor nicht), unten zieht ein Griff die Höhe.
 */
import type { NodeViewRendererProps } from '@tiptap/core';
import type { NodeView } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import { TEXTE_MEDIEN } from '../../../../texte/editor-medien';
import { element, symbol } from '../bedienung/dom';
import { leisteBauen, type Leiste, type LeistenEintrag } from '../bedienung/leiste';
import { hoehenGriff } from '../bedienung/griffe';
import type { MedienDienst } from '../dienst';
import { Umgebung, aenderungIgnorieren, ereignisAnhalten } from './umgebung';

export interface RahmenInhalt {
  /** Symbol und Name im Kopf. */
  kopf(knoten: PMNode): { symbol: string; text: string };
  /** Höhe der Fläche in Pixeln; null = so hoch wie der Inhalt (Adressfeld, Hinweis). */
  hoehe(knoten: PMNode): number | null;
  /** Baut den Inhalt (iframe, Platzhalter oder Adressfeld). */
  inhalt(knoten: PMNode, u: Umgebung): HTMLElement | Promise<HTMLElement>;
  /** Platzhalter, solange ein Inhalt noch entsteht (etwa ein Kartenbild, das geholt wird); ohne Angabe keiner. */
  laedt?(knoten: PMNode): HTMLElement | null;
  /** Schlüssel des Inhalts; ändert er sich, wird der Inhalt neu gebaut. */
  quelle(knoten: PMNode): string;
  leiste(u: Umgebung): LeistenEintrag[];
}

export class RahmenAnsicht implements NodeView {
  readonly dom: HTMLElement;
  readonly u: Umgebung;
  private readonly kopfSymbol: HTMLElement;
  private readonly kopfText: HTMLElement;
  private readonly flaeche: HTMLElement;
  private readonly leiste: Leiste;
  private quelle: string | null = null;
  private bauZaehler = 0;

  constructor(props: NodeViewRendererProps, dienst: MedienDienst, art: string, private readonly angaben: RahmenInhalt) {
    this.u = new Umgebung(props);
    this.kopfSymbol = element('span', { klasse: 'kt-medium-kopf-symbol' });
    this.kopfText = element('span', { klasse: 'kt-medium-kopf-text' });
    const kopf = element('div', { klasse: 'kt-medium-kopf' }, [this.kopfSymbol, this.kopfText]);
    this.flaeche = element('div', { klasse: 'kt-medium-flaeche' });
    this.leiste = leisteBauen(angaben.leiste(this.u), this.u.signal);
    const griff = hoehenGriff({
      rahmen: this.flaeche,
      live: (pixel) => {
        this.flaeche.style.height = `${pixel}px`;
      },
      fertig: (pixel) => this.u.attributeSetzen({ hoehe: pixel }),
      titel: TEXTE_MEDIEN.leiste.hoehe,
    });
    const rahmen = element('div', { klasse: 'kt-medium-rahmen' }, [kopf, this.flaeche, griff]);
    this.dom = element('div', { klasse: `kt-medium kt-rahmen-block kt-${art}-block` }, [this.leiste.element, rahmen]);
    this.darstellen();
  }

  private darstellen(): void {
    const knoten = this.u.knoten;
    const kopf = this.angaben.kopf(knoten);
    this.kopfSymbol.replaceChildren(symbol(kopf.symbol));
    this.kopfText.textContent = kopf.text;
    this.hoeheSetzen();
    this.leiste.aktualisieren();
    const quelle = this.angaben.quelle(knoten);
    if (quelle !== this.quelle) {
      this.quelle = quelle;
      void this.inhaltNeu();
    }
  }

  /** Baut den Inhalt neu; ein späterer Aufruf gewinnt, wenn der frühere noch lädt. */
  async inhaltNeu(): Promise<void> {
    const zaehler = ++this.bauZaehler;
    const werdend = this.angaben.inhalt(this.u.knoten, this.u);
    const platzhalter = werdend instanceof Promise ? (this.angaben.laedt?.(this.u.knoten) ?? null) : null;
    if (platzhalter) this.flaeche.replaceChildren(platzhalter);
    const inhalt = await werdend;
    if (zaehler !== this.bauZaehler || this.u.signal.aborted) return;
    this.flaeche.replaceChildren(inhalt);
    this.hoeheSetzen();
    this.leiste.aktualisieren();
  }

  private hoeheSetzen(): void {
    const hoehe = this.angaben.hoehe(this.u.knoten);
    this.flaeche.style.height = hoehe === null ? '' : `${hoehe}px`;
    this.dom.classList.toggle('kt-freie-hoehe', hoehe === null);
  }

  update(knoten: PMNode): boolean {
    if (knoten.type !== this.u.knoten.type) return false;
    this.u.knoten = knoten;
    this.darstellen();
    return true;
  }

  /** Später fertige Inhalte (Anzeigeadresse) werden nach dem Abbau verworfen. */
  /** Bricht das Signal der Ansicht ab; was sie anmeldet oder öffnet, hängt daran. */
  destroy(): void {
    this.u.abbauen();
  }

  stopEvent = ereignisAnhalten;
  ignoreMutation = aenderungIgnorieren;
}
