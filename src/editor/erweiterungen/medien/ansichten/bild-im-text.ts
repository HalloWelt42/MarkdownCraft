/**
 * Bild mitten im Text, auch in einer Tabellenzelle: ohne Angabe so hoch wie die Schrift. Die Größe wählt man
 * wie beim Bild als Block über die Leiste (Stufen in Prozent, Textgröße) oder zieht sie an den Griffen; Prozent beziehen
 * sich auf den Absatz darum, in einer Tabelle also auf die Zelle, sonst auf die Textbreite. Gespeichert wird die Breite
 * als `width=` im Bildtitel; die übrigen Teile des Titels bleiben, ein unveränderter Titel bleibt wörtlich. Ein Bild aus
 * dem Netz lässt sich wie das Bild als Block bei der Seite speichern.
 */
import type { NodeViewRenderer, NodeViewRendererProps } from '@tiptap/core';
import type { NodeView } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import { TEXTE_MEDIEN } from '../../../../texte/editor-medien';
import { element } from '../bedienung/dom';
import { leisteBauen, type Leiste } from '../bedienung/leiste';
import { breitenGriffe } from '../bedienung/griffe';
import { groessenKnopf, type Groesse } from '../bedienung/groesse';
import { titelLesen, titelSchreiben } from '../medientitel';
import type { MedienDienst } from '../dienst';
import { Umgebung, aenderungIgnorieren, ereignisAnhalten, textBezugsBreite } from './umgebung';
import { NetzbildKnopf } from './netzbild-knopf';

const L = TEXTE_MEDIEN.leiste;

class BildImTextAnsicht implements NodeView {
  readonly dom: HTMLElement;
  private readonly u: Umgebung;
  private readonly rahmen: HTMLElement;
  private readonly bild: HTMLImageElement;
  private readonly leiste: Leiste;
  private readonly netzbild: NetzbildKnopf;
  private ladeZaehler = 0;

  constructor(props: NodeViewRendererProps, private readonly dienst: MedienDienst) {
    this.u = new Umgebung(props);
    this.bild = element('img', { klasse: 'kt-bild-im-text-anzeige', attribute: { draggable: 'false' } });
    this.netzbild = new NetzbildKnopf(dienst, this.u, () => this.leiste.aktualisieren());
    this.leiste = leisteBauen([
      groessenKnopf({ aktuell: () => this.groesse(), setzen: (groesse) => this.groesseSetzen(groesse), ohneBreite: 'textgroesse' }),
      this.netzbild.knopf(),
    ], this.u.signal);
    this.rahmen = element('span', { klasse: 'kt-medium-rahmen' }, [this.bild]);
    this.dom = element('span', { klasse: 'kt-bild-im-text' }, [this.leiste.element, this.rahmen]);
    // Die Griffe messen den Rahmen beim Ziehen: erst bauen, wenn es ihn gibt.
    this.rahmen.append(
      ...breitenGriffe({
        rahmen: this.rahmen,
        signal: this.u.signal,
        bezug: () => textBezugsBreite(this.dom),
        ausrichtung: () => 'left',
        live: (prozent) => this.breiteZeigen(prozent),
        fertig: (prozent) => this.groesseSetzen(prozent),
        titel: L.groesseZiehen,
      }),
    );
    this.darstellen(true);
  }

  private titel(): string {
    return String(this.u.knoten.attrs.titel ?? '');
  }

  private groesse(): Groesse {
    return titelLesen(this.titel()).breite ?? 'ohne';
  }

  private groesseSetzen(groesse: Groesse): void {
    const breite = groesse === 'ohne' ? null : groesse;
    this.u.attributeSetzen({ titel: titelSchreiben({ ...titelLesen(this.titel()), breite }) });
  }

  /** Breite in Prozent des Absatzes; ohne Breite so hoch wie die Schrift. */
  private breiteZeigen(prozent: number | null): void {
    this.dom.style.width = prozent === null ? '' : `${prozent}%`;
    this.dom.classList.toggle('kt-mit-breite', prozent !== null);
  }

  private darstellen(neuLaden: boolean): void {
    const attrs = this.u.knoten.attrs;
    const titel = titelLesen(this.titel());
    this.bild.alt = String(attrs.alt ?? '');
    // Als Hinweis beim Darüberfahren nur, was kein Schlüssel der Schreibweise ist.
    this.bild.title = [...titel.weitere, titel.unterschrift ?? ''].filter(Boolean).join('; ');
    this.breiteZeigen(titel.breite);
    this.leiste.aktualisieren();
    if (!neuLaden) return;
    const zaehler = ++this.ladeZaehler;
    void this.dienst.adresse(String(attrs.src ?? '')).then((adresse) => {
      if (zaehler === this.ladeZaehler && adresse) this.bild.src = adresse;
    });
  }

  update(knoten: PMNode): boolean {
    if (knoten.type !== this.u.knoten.type) return false;
    const neueQuelle = knoten.attrs.src !== this.u.knoten.attrs.src;
    this.u.knoten = knoten;
    this.darstellen(neueQuelle);
    return true;
  }

  /** Bricht das Signal der Ansicht ab; was sie anmeldet oder öffnet, hängt daran. */
  destroy(): void {
    this.u.abbauen();
  }

  stopEvent = ereignisAnhalten;
  ignoreMutation = aenderungIgnorieren;
}

export function bildImTextAnsicht(dienst: MedienDienst): NodeViewRenderer {
  return (props) => new BildImTextAnsicht(props, dienst);
}
