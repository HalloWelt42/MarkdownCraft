/**
 * Ansichten für Video und Audio: Wiedergabe mit Bedienleiste des Browsers, Objektleiste beim Auswählen.
 * Video hat Ausrichtung und Breite (Wahl in der Leiste und Griffe an den Ecken, Seitenverhältnis fest), Audio nur
 * Datei-Aktionen.
 */
import type { NodeViewRenderer, NodeViewRendererProps } from '@tiptap/core';
import type { NodeView } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import { TEXTE_MEDIEN } from '../../../../texte/editor-medien';
import { element, symbol } from '../bedienung/dom';
import { leisteBauen, type Leiste, type LeistenEintrag } from '../bedienung/leiste';
import { breitenGriffe } from '../bedienung/griffe';
import { groessenKnopf } from '../bedienung/groesse';
import { dateienWaehlen } from '../bedienung/dateiwahl';
import { AUSWAHL_TYPEN } from '../dateiarten';
import type { Ausrichtung } from '../medientitel';
import type { MedienDienst } from '../dienst';
import { beimAbbau } from '../../../abbau';
import { Umgebung, aenderungIgnorieren, bezugsBreite, ereignisAnhalten } from './umgebung';

const L = TEXTE_MEDIEN.leiste;

type Art = 'video' | 'audio';

class AbspielAnsicht implements NodeView {
  readonly dom: HTMLElement;
  private readonly u: Umgebung;
  private readonly rahmen: HTMLElement;
  private readonly spieler: HTMLMediaElement;
  private readonly fehlt: HTMLElement;
  private readonly leiste: Leiste;
  private ladeZaehler = 0;

  constructor(props: NodeViewRendererProps, private readonly dienst: MedienDienst, private readonly art: Art) {
    this.u = new Umgebung(props);
    this.spieler = element(art, { klasse: `kt-${art}-anzeige`, attribute: { controls: '', preload: 'metadata' } });
    this.fehlt = element('div', { klasse: 'kt-medium-fehlt' }, [symbol(art === 'video' ? 'fa-solid fa-film' : 'fa-solid fa-music'), element('span')]);
    this.fehlt.hidden = true;
    this.leiste = leisteBauen(this.leistenEintraege(), this.u.signal);
    this.rahmen = element('div', { klasse: 'kt-medium-rahmen' }, [this.spieler, this.fehlt]);
    // Die Griffe messen den Rahmen beim Ziehen: erst bauen, wenn es ihn gibt.
    if (art === 'video') this.rahmen.append(...this.griffe());
    this.dom = element('figure', { klasse: `kt-medium kt-${art}-block` }, [this.leiste.element, this.rahmen]);
    this.spieler.addEventListener('error', () => this.fehlendZeigen());
    // Abgebaut: Der Spieler hört auf und lädt nicht weiter.
    beimAbbau(this.u.signal, () => {
      this.spieler.pause();
      this.spieler.removeAttribute('src');
    });
    this.darstellen(true);
  }

  private ausrichtung(): Ausrichtung {
    return this.u.knoten.attrs.ausrichtung as Ausrichtung;
  }

  private leistenEintraege(): LeistenEintrag[] {
    const ausrichten = (wert: Ausrichtung, symbolName: string, titel: string) => ({
      symbol: `fa-solid ${symbolName}`,
      titel,
      aktion: () => this.u.attributeSetzen({ ausrichtung: wert }),
      aktiv: () => this.ausrichtung() === wert,
    });
    const dateiAktionen: LeistenEintrag[] = [
      { symbol: 'fa-solid fa-arrows-rotate', titel: L.ersetzen, aktion: () => void this.ersetzen() },
      { symbol: 'fa-solid fa-download', titel: L.herunterladen, liest: true, aktion: () => void this.dienst.herunterladen(String(this.u.knoten.attrs.src)) },
      { symbol: 'fa-regular fa-trash-can', titel: L.loeschen, aktion: () => this.u.loeschen(), gefahr: true },
    ];
    if (this.art === 'audio') return dateiAktionen;
    // Ohne Breite füllt ein Video die Spalte: Das ist die Stufe 100 %, eine Originalgröße gibt es nicht.
    const groesse = groessenKnopf({
      aktuell: () => (typeof this.u.knoten.attrs.breite === 'number' ? this.u.knoten.attrs.breite : 100),
      setzen: (wert) => this.u.attributeSetzen({ breite: wert === 'ohne' ? null : wert }),
      ohneBreite: null,
    });
    return [ausrichten('left', 'fa-align-left', L.links), ausrichten('center', 'fa-align-center', L.mitte), ausrichten('right', 'fa-align-right', L.rechts), groesse, 'trenner', ...dateiAktionen];
  }

  private griffe(): HTMLElement[] {
    return breitenGriffe({
      rahmen: this.rahmen,
      signal: this.u.signal,
      bezug: () => bezugsBreite(this.dom),
      ausrichtung: () => this.ausrichtung(),
      live: (prozent) => {
        this.rahmen.style.width = `${prozent}%`;
      },
      fertig: (prozent) => this.u.attributeSetzen({ breite: prozent }),
      titel: L.groesseZiehen,
    });
  }

  private darstellen(neuLaden: boolean): void {
    const attrs = this.u.knoten.attrs;
    this.dom.dataset.ausrichtung = this.art === 'video' ? this.ausrichtung() : 'center';
    this.spieler.title = String(attrs.titel ?? '');
    this.spieler.setAttribute('aria-label', String(attrs.titel ?? ''));
    if (this.art === 'video') {
      this.rahmen.style.width = typeof attrs.breite === 'number' ? `${attrs.breite}%` : '';
      this.dom.classList.toggle('kt-mit-breite', typeof attrs.breite === 'number');
    }
    this.leiste.aktualisieren();
    if (neuLaden) void this.laden();
  }

  private async laden(): Promise<void> {
    const zaehler = ++this.ladeZaehler;
    const adresse = await this.dienst.adresse(String(this.u.knoten.attrs.src ?? ''));
    if (zaehler !== this.ladeZaehler) return;
    if (!adresse) {
      this.fehlendZeigen();
      return;
    }
    this.fehlt.hidden = true;
    this.spieler.hidden = false;
    this.spieler.src = adresse;
  }

  private fehlendZeigen(): void {
    this.spieler.hidden = true;
    this.fehlt.hidden = false;
    const text = this.fehlt.querySelector('span');
    if (text) text.textContent = `${TEXTE_MEDIEN.medium.fehlt}: ${String(this.u.knoten.attrs.src ?? '')}`;
  }

  private async ersetzen(): Promise<void> {
    const [datei] = await dateienWaehlen({ typen: AUSWAHL_TYPEN[this.art], mehrere: false });
    if (!datei) return;
    const verweis = await this.dienst.ablegen(datei);
    if (verweis) this.u.attributeSetzen({ src: verweis });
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

export function videoAnsicht(dienst: MedienDienst): NodeViewRenderer {
  return (props) => new AbspielAnsicht(props, dienst, 'video');
}

export function audioAnsicht(dienst: MedienDienst): NodeViewRenderer {
  return (props) => new AbspielAnsicht(props, dienst, 'audio');
}
