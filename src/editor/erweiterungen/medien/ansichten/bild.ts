/**
 * Ansicht eines Bildes (auch Skizze und Zeichnung): Ausrichtung, Größe über die Wahl in der Leiste (Stufen in Prozent
 * der Spalte, Originalgröße) und die Griffe an den Ecken, Bildunterschrift, Alt-Text, Ersetzen, ein Bild aus dem Netz
 * bei der Seite speichern, Herunterladen, Löschen, Vollbild per Doppelklick. Skizze und Zeichnung öffnen ihren Editor
 * statt des Vollbilds.
 */
import type { NodeViewRenderer, NodeViewRendererProps } from '@tiptap/core';
import type { NodeView } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import { TEXTE_MEDIEN } from '../../../../texte/editor-medien';
import { element, symbol } from '../bedienung/dom';
import { eingabeBauen, leisteBauen, type Leiste, type LeistenEintrag } from '../bedienung/leiste';
import { breitenGriffe } from '../bedienung/griffe';
import { groessenKnopf, type Groesse } from '../bedienung/groesse';
import { bildImVollbild } from '../bedienung/vollbild';
import { dateienWaehlen } from '../bedienung/dateiwahl';
import { AUSWAHL_TYPEN, istSkizze, istZeichnung } from '../dateiarten';
import type { Ausrichtung } from '../medientitel';
import type { MedienDienst } from '../dienst';
import { skizzeBearbeiten, zeichnungBearbeiten } from '../editoren';
import { Umgebung, aenderungIgnorieren, bezugsBreite, ereignisAnhalten } from './umgebung';
import { NetzbildKnopf } from './netzbild-knopf';

const L = TEXTE_MEDIEN.leiste;

type Eingabe = 'unterschrift' | 'alt' | null;

class BildAnsicht implements NodeView {
  readonly dom: HTMLElement;
  private readonly u: Umgebung;
  private readonly rahmen: HTMLElement;
  private readonly bild: HTMLImageElement;
  private readonly fehlt: HTMLElement;
  private readonly unterschrift: HTMLElement;
  private readonly eingabeOrt: HTMLElement;
  private readonly leiste: Leiste;
  private readonly netzbild: NetzbildKnopf;
  private adresse: string | null = null;
  private ladeZaehler = 0;
  private offeneEingabe: Eingabe = null;

  constructor(props: NodeViewRendererProps, private readonly dienst: MedienDienst) {
    this.u = new Umgebung(props);
    this.bild = element('img', { klasse: 'kt-bild-anzeige', attribute: { draggable: 'false' } });
    this.fehlt = element('div', { klasse: 'kt-medium-fehlt' }, [symbol('fa-regular fa-image'), element('span')]);
    this.netzbild = new NetzbildKnopf(dienst, this.u, () => this.leiste.aktualisieren());
    this.leiste = leisteBauen(this.leistenEintraege(), this.u.signal);
    this.rahmen = element('div', { klasse: 'kt-medium-rahmen' }, [this.bild, this.fehlt]);
    // Die Griffe messen den Rahmen beim Ziehen: erst bauen, wenn es ihn gibt.
    this.rahmen.append(...this.griffe());
    this.unterschrift = element('figcaption', { klasse: 'kt-bild-unterschrift' });
    this.eingabeOrt = element('div', { klasse: 'kt-medien-eingabe-ort' });
    this.dom = element('figure', { klasse: 'kt-medium kt-bild-block' }, [this.leiste.element, this.rahmen, this.unterschrift, this.eingabeOrt]);
    this.ereignisseVerbinden();
    this.darstellen(true);
  }

  private art(): 'skizze' | 'zeichnung' | 'bild' {
    const src = String(this.u.knoten.attrs.src ?? '');
    return istSkizze(src) ? 'skizze' : istZeichnung(src) ? 'zeichnung' : 'bild';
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
    const bearbeitbar = () => this.art() !== 'bild';
    return [
      { symbol: 'fa-solid fa-pen', titel: L.bearbeiten, aktion: () => void this.bearbeiten(), sichtbar: bearbeitbar },
      ausrichten('left', 'fa-align-left', L.links),
      ausrichten('center', 'fa-align-center', L.mitte),
      ausrichten('right', 'fa-align-right', L.rechts),
      groessenKnopf({ aktuell: () => this.groesse(), setzen: (groesse) => this.groesseSetzen(groesse), ohneBreite: 'originalgroesse' }),
      'trenner',
      { symbol: 'fa-regular fa-closed-captioning', titel: L.unterschrift, aktion: () => this.eingabeZeigen('unterschrift'), aktiv: () => this.offeneEingabe === 'unterschrift' },
      { symbol: 'fa-solid fa-universal-access', titel: L.altText, aktion: () => this.eingabeZeigen('alt'), aktiv: () => this.offeneEingabe === 'alt' },
      'trenner',
      { symbol: 'fa-solid fa-expand', titel: L.vollbild, liest: true, aktion: () => this.vollbild(), sichtbar: () => this.adresse !== null },
      { symbol: 'fa-solid fa-arrows-rotate', titel: L.ersetzen, aktion: () => void this.ersetzen(), sichtbar: () => !bearbeitbar() },
      this.netzbild.knopf(),
      { symbol: 'fa-solid fa-download', titel: L.herunterladen, liest: true, aktion: () => void this.dienst.herunterladen(String(this.u.knoten.attrs.src)) },
      { symbol: 'fa-regular fa-trash-can', titel: L.loeschen, aktion: () => this.u.loeschen(), gefahr: true },
    ];
  }

  private griffe(): HTMLElement[] {
    return breitenGriffe({
      rahmen: this.rahmen,
      signal: this.u.signal,
      bezug: () => bezugsBreite(this.dom),
      ausrichtung: () => this.ausrichtung(),
      live: (prozent) => this.breiteZeigen(`${prozent}%`),
      fertig: (prozent) => this.groesseSetzen(prozent),
      titel: L.groesseZiehen,
    });
  }

  /** Geltende Stufe: Prozent aus dem Titel, ohne Breite die Originalgröße; Pixel aus `<img width>` sind keine Stufe. */
  private groesse(): Groesse | null {
    const attrs = this.u.knoten.attrs;
    if (typeof attrs.breite === 'number') return attrs.breite;
    return this.breite() === '' ? 'ohne' : null;
  }

  /** Speichert die Größe in der Schreibweise von MarkdownCraft (`width=60`, ohne Angabe die Originalgröße). */
  private groesseSetzen(groesse: Groesse): void {
    this.u.attributeSetzen({ breite: groesse === 'ohne' ? null : groesse, pixelBreite: null });
  }

  private breiteZeigen(breite: string): void {
    this.rahmen.style.width = breite;
    this.dom.classList.toggle('kt-mit-breite', breite !== '');
  }

  private ereignisseVerbinden(): void {
    // Ein Doppelklick gilt dem Bild nur, wenn es beim ersten Klick schon ausgewählt war. Browser und ProseMirror zählen
    // auch einen Klick als zweiten, dessen erster auf etwas anderem lag (an derselben Stelle des Fensters); der wählt
    // das Bild nur aus (auswahl.ts), statt das Vollbild zu öffnen.
    let doppelklickGilt = true;
    this.bild.addEventListener('mousedown', (ereignis) => {
      if (ereignis.detail === 2) doppelklickGilt = this.dom.classList.contains('ProseMirror-selectednode');
    });
    this.bild.addEventListener('dblclick', (ereignis) => {
      ereignis.preventDefault();
      if (this.u.bearbeitbar() && !doppelklickGilt) return;
      if (this.art() !== 'bild' && this.u.bearbeitbar()) void this.bearbeiten();
      else this.vollbild();
    });
    this.bild.addEventListener('click', () => {
      if (!this.u.bearbeitbar()) this.vollbild();
    });
    this.bild.addEventListener('error', () => this.fehlendZeigen());
    this.unterschrift.addEventListener('click', () => {
      if (this.u.bearbeitbar()) this.eingabeZeigen('unterschrift');
    });
  }

  private darstellen(neuLaden: boolean): void {
    const attrs = this.u.knoten.attrs;
    this.dom.dataset.ausrichtung = this.ausrichtung();
    this.dom.dataset.art = this.art();
    this.bild.alt = String(attrs.alt ?? '');
    this.breiteZeigen(this.breite());
    this.unterschrift.textContent = attrs.unterschrift ? String(attrs.unterschrift) : '';
    this.unterschrift.hidden = !attrs.unterschrift;
    this.leiste.aktualisieren();
    if (neuLaden) void this.laden();
  }

  private breite(): string {
    const attrs = this.u.knoten.attrs;
    if (typeof attrs.breite === 'number') return `${attrs.breite}%`;
    const pixel = typeof attrs.pixelBreite === 'string' ? attrs.pixelBreite.trim() : '';
    return /^\d+(?:\.\d+)?$/.test(pixel) ? `${pixel}px` : '';
  }

  private async laden(): Promise<void> {
    const zaehler = ++this.ladeZaehler;
    const src = String(this.u.knoten.attrs.src ?? '');
    const adresse = await this.dienst.adresse(src);
    if (zaehler !== this.ladeZaehler) return;
    if (!adresse) {
      this.fehlendZeigen();
      return;
    }
    this.adresse = adresse;
    this.fehlt.hidden = true;
    this.bild.hidden = false;
    this.bild.src = adresse;
    this.leiste.aktualisieren();
  }

  private fehlendZeigen(): void {
    this.adresse = null;
    this.leiste.aktualisieren();
    this.bild.hidden = true;
    this.fehlt.hidden = false;
    const text = this.fehlt.querySelector('span');
    if (text) text.textContent = `${TEXTE_MEDIEN.bild.fehlt}: ${String(this.u.knoten.attrs.src ?? '')}`;
  }

  private eingabeZeigen(art: Exclude<Eingabe, null>): void {
    if (this.offeneEingabe === art) {
      this.eingabeSchliessen();
      return;
    }
    const attrs = this.u.knoten.attrs;
    const feld = art === 'alt' ? 'alt' : 'unterschrift';
    this.offeneEingabe = art;
    this.eingabeOrt.replaceChildren(
      eingabeBauen({
        wert: String(attrs[feld] ?? ''),
        platzhalter: art === 'alt' ? TEXTE_MEDIEN.eingabe.altText : TEXTE_MEDIEN.eingabe.unterschrift,
        mehrzeilig: art === 'alt',
        uebernehmen: (wert) => {
          this.eingabeSchliessen();
          this.u.attributeSetzen({ [feld]: art === 'alt' ? wert : wert || null });
          this.u.editor.commands.focus();
        },
        abbrechen: () => {
          this.eingabeSchliessen();
          this.u.auswaehlen();
        },
      }),
    );
    this.leiste.aktualisieren();
  }

  private eingabeSchliessen(): void {
    this.offeneEingabe = null;
    this.eingabeOrt.replaceChildren();
    this.leiste.aktualisieren();
  }

  private vollbild(): void {
    if (this.adresse) bildImVollbild(this.adresse, String(this.u.knoten.attrs.alt ?? ''), this.u.signal);
  }

  private async ersetzen(): Promise<void> {
    const [datei] = await dateienWaehlen({ typen: AUSWAHL_TYPEN.bild, mehrere: false });
    if (!datei) return;
    const verweis = await this.dienst.ablegen(datei);
    if (verweis) this.u.attributeSetzen({ src: verweis });
  }

  private async bearbeiten(): Promise<void> {
    const src = String(this.u.knoten.attrs.src ?? '');
    const gespeichert = this.art() === 'skizze' ? await skizzeBearbeiten(this.dienst, src) : await zeichnungBearbeiten(this.dienst, src);
    // Nach dem Dialog gehört der Fokus wieder dem Editor, das Bild bleibt ausgewählt.
    if (!this.u.editor.isDestroyed) this.u.auswaehlen();
    if (gespeichert) void this.laden();
  }

  update(knoten: PMNode): boolean {
    if (knoten.type !== this.u.knoten.type) return false;
    const neueQuelle = knoten.attrs.src !== this.u.knoten.attrs.src;
    this.u.knoten = knoten;
    this.darstellen(neueQuelle);
    return true;
  }

  deselectNode(): void {
    this.dom.classList.remove('ProseMirror-selectednode');
    this.eingabeSchliessen();
  }

  /** Bricht das Signal der Ansicht ab; was sie anmeldet oder öffnet, hängt daran. */
  destroy(): void {
    this.u.abbauen();
  }

  selectNode(): void {
    this.dom.classList.add('ProseMirror-selectednode');
  }

  stopEvent = ereignisAnhalten;
  ignoreMutation = aenderungIgnorieren;
}

export function bildAnsicht(dienst: MedienDienst): NodeViewRenderer {
  return (props) => new BildAnsicht(props, dienst);
}
