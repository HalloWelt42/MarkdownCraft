/**
 * Anhang als Karte: Symbol nach Dateityp, Name, Größe (wenn bekannt), Öffnen und Herunterladen.
 * Ein PDF-Anhang lässt sich direkt im Text zeigen.
 */
import type { NodeViewRenderer, NodeViewRendererProps } from '@tiptap/core';
import type { NodeView } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import { TEXTE_MEDIEN, groesseText } from '../../../../texte/editor-medien';
import { BEDIENUNG, element, symbol, symbolKnopf } from '../bedienung/dom';
import { artAusPfad, dateiSymbol, dateinameAusPfad } from '../dateiarten';
import type { MedienDienst } from '../dienst';
import { KNOTEN } from '../knoten/namen';
import { Umgebung, aenderungIgnorieren, ereignisAnhalten } from './umgebung';

const L = TEXTE_MEDIEN.leiste;

class AnhangAnsicht implements NodeView {
  readonly dom: HTMLElement;
  private readonly u: Umgebung;
  private readonly symbolOrt: HTMLElement;
  private readonly name: HTMLElement;
  private readonly groesse: HTMLElement;
  private readonly alsPdf: HTMLButtonElement;
  private readonly loeschen: HTMLButtonElement;

  constructor(props: NodeViewRendererProps, dienst: MedienDienst) {
    this.u = new Umgebung(props);
    this.symbolOrt = element('span', { klasse: 'kt-anhang-symbol' });
    this.name = element('span', { klasse: 'kt-anhang-name' });
    this.groesse = element('span', { klasse: 'kt-anhang-groesse kt-gedimmt' });
    const href = () => String(this.u.knoten.attrs.href ?? '');
    this.alsPdf = symbolKnopf('fa-regular fa-file-pdf', L.alsPdf, () =>
      this.u.ersetzen({ type: KNOTEN.pdf, attrs: { src: href(), titel: this.anzeigeName() } }),
    );
    this.loeschen = symbolKnopf('fa-regular fa-trash-can', L.loeschen, () => this.u.loeschen());
    this.loeschen.classList.add('kt-medien-gefahr', 'kt-nur-bearbeiten');
    this.alsPdf.classList.add('kt-nur-bearbeiten');
    const aktionen = element('span', { klasse: `kt-anhang-aktionen kt-nebenwerkzeug ${BEDIENUNG}`, attribute: { contenteditable: 'false' } }, [
      symbolKnopf('fa-solid fa-arrow-up-right-from-square', L.oeffnen, () => void dienst.oeffnen(href())),
      symbolKnopf('fa-solid fa-download', L.herunterladen, () => void dienst.herunterladen(href(), this.anzeigeName())),
      this.alsPdf,
      this.loeschen,
    ]);
    const karte = element('div', { klasse: 'kt-anhang-karte' }, [this.symbolOrt, element('span', { klasse: 'kt-anhang-text' }, [this.name, this.groesse]), aktionen]);
    this.dom = element('div', { klasse: 'kt-medium kt-anhang-block' }, [karte]);
    karte.addEventListener('dblclick', () => void dienst.oeffnen(href()));
    this.darstellen();
  }

  private anzeigeName(): string {
    return String(this.u.knoten.attrs.name || dateinameAusPfad(String(this.u.knoten.attrs.href ?? '')));
  }

  private darstellen(): void {
    const attrs = this.u.knoten.attrs;
    const name = this.anzeigeName();
    this.symbolOrt.replaceChildren(symbol(dateiSymbol(dateinameAusPfad(String(attrs.href ?? '')) || name)));
    this.name.textContent = name;
    this.name.title = String(attrs.href ?? '');
    this.groesse.textContent = typeof attrs.groesse === 'number' ? groesseText(attrs.groesse) : '';
    this.alsPdf.hidden = artAusPfad(String(attrs.href ?? '')) !== 'pdf';
  }

  update(knoten: PMNode): boolean {
    if (knoten.type !== this.u.knoten.type) return false;
    this.u.knoten = knoten;
    this.darstellen();
    return true;
  }

  stopEvent = ereignisAnhalten;
  ignoreMutation = aenderungIgnorieren;
}

export function anhangAnsicht(dienst: MedienDienst): NodeViewRenderer {
  return (props) => new AnhangAnsicht(props, dienst);
}
