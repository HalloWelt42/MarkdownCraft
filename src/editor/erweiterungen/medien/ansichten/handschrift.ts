/**
 * Handschrift-Block (Stufe 6): ein Bild auf eine `.handschrift.svg` erscheint als Bild der Notiz in den Farben
 * des Schemas, nur ihre beschriebene Fläche (`handschrift/vorschau.ts`). Ein Tipp auf das Bild öffnet die Schreibseite
 * der Hülle (am Telefon nur zum Lesen); nach dem Zurückkehren entsteht die Ansicht neu und liest die Datei frisch.
 * Breite in Prozent, Ausrichtung, Bildunterschrift und Alt-Text wie bei Bildern; die Auswahl zeigt Leiste und Griffe,
 * aber keine Fläche über der Schrift. Die Datei selbst bleibt ein gewöhnliches Bild, das jedes Programm zeigt.
 */
import type { NodeViewRenderer, NodeViewRendererProps } from '@tiptap/core';
import type { NodeView } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import { blattLesen } from '../../../../handschrift/format/svg';
import { notizBild } from '../../../../handschrift/vorschau';
import { istHandschrift } from '../../../../kern/pfade';
import { TEXTE_MEDIEN } from '../../../../texte/editor-medien';
import { element, fehltHinweis } from '../bedienung/dom';
import { eingabeBauen, leisteBauen, type Leiste } from '../bedienung/leiste';
import { breitenGriffe } from '../bedienung/griffe';
import type { Ausrichtung } from '../medientitel';
import type { MedienDienst } from '../dienst';
import { Umgebung, aenderungIgnorieren, bezugsBreite, ereignisAnhalten } from './umgebung';

const L = TEXTE_MEDIEN.leiste;
const H = TEXTE_MEDIEN.handschrift;

type Eingabe = 'unterschrift' | 'alt' | null;

/** Zeigt der Verweis auf eine Handschrift-Notiz (Endung `.handschrift.svg`, auch mit Abfrage oder Anker)? */
export function istNotizVerweis(src: unknown): boolean {
  if (typeof src !== 'string' || src.startsWith('data:')) return false;
  const pfad = src.split(/[?#]/)[0];
  try {
    return istHandschrift(decodeURIComponent(pfad));
  } catch {
    return istHandschrift(pfad);
  }
}

/** Kennungen der Papiermuster je Ansicht; das Bild im Block trägt kein Papier, die Zählung hält sie trotzdem eindeutig. */
let ansichten = 0;

class HandschriftAnsicht implements NodeView {
  readonly dom: HTMLElement;
  private readonly u: Umgebung;
  private readonly rahmen: HTMLElement;
  private readonly bild: HTMLElement;
  private readonly hinweis: HTMLElement;
  private readonly unterschrift: HTMLElement;
  private readonly eingabeOrt: HTMLElement;
  private readonly leiste: Leiste;
  private readonly kennung = `kt-hs-block-${++ansichten}`;
  private ladeZaehler = 0;
  private offeneEingabe: Eingabe = null;

  constructor(props: NodeViewRendererProps, private readonly dienst: MedienDienst) {
    this.u = new Umgebung(props);
    this.bild = element('div', { klasse: 'kt-hs-bild', attribute: { role: 'button', tabindex: '-1' } });
    this.hinweis = element('div', { klasse: 'kt-medium-fehlt kt-hs-hinweis' });
    this.hinweis.hidden = true;
    this.leiste = leisteBauen(this.leistenEintraege(), this.u.signal);
    this.rahmen = element('div', { klasse: 'kt-medium-rahmen kt-hs-rahmen' }, [this.bild, this.hinweis]);
    // Die Griffe messen den Rahmen beim Ziehen und beobachten seine Größe: erst bauen, wenn es ihn gibt.
    this.rahmen.append(...this.griffe());
    this.unterschrift = element('figcaption', { klasse: 'kt-bild-unterschrift' });
    this.eingabeOrt = element('div', { klasse: 'kt-medien-eingabe-ort' });
    this.dom = element('figure', { klasse: 'kt-medium kt-bild-block kt-hs-block', attribute: { 'data-art': 'handschrift' } }, [
      this.leiste.element,
      this.rahmen,
      this.unterschrift,
      this.eingabeOrt,
    ]);
    this.ereignisseVerbinden();
    this.darstellen(true);
  }

  private nurLesen(): boolean {
    return this.dienst.handschrift()?.nurLesen() ?? true;
  }

  private ausrichtung(): Ausrichtung {
    return this.u.knoten.attrs.ausrichtung as Ausrichtung;
  }

  private leistenEintraege() {
    const ausrichten = (wert: Ausrichtung, symbolName: string, titel: string) => ({
      symbol: `fa-solid ${symbolName}`,
      titel,
      aktion: () => this.u.attributeSetzen({ ausrichtung: wert }),
      aktiv: () => this.ausrichtung() === wert,
    });
    const oeffnenMoeglich = () => this.dienst.handschrift() !== null;
    return [
      { symbol: 'fa-solid fa-pen-nib', titel: H.schreiben, aktion: () => this.oeffnen(), sichtbar: () => oeffnenMoeglich() && !this.nurLesen() },
      { symbol: 'fa-solid fa-book-open', titel: H.ansehen, liest: true, aktion: () => this.oeffnen(), sichtbar: () => oeffnenMoeglich() && this.nurLesen() },
      ausrichten('left', 'fa-align-left', L.links),
      ausrichten('center', 'fa-align-center', L.mitte),
      ausrichten('right', 'fa-align-right', L.rechts),
      'trenner' as const,
      { symbol: 'fa-regular fa-closed-captioning', titel: L.unterschrift, aktion: () => this.eingabeZeigen('unterschrift'), aktiv: () => this.offeneEingabe === 'unterschrift' },
      { symbol: 'fa-solid fa-universal-access', titel: L.altText, aktion: () => this.eingabeZeigen('alt'), aktiv: () => this.offeneEingabe === 'alt' },
      'trenner' as const,
      { symbol: 'fa-solid fa-download', titel: L.herunterladen, liest: true, aktion: () => void this.dienst.herunterladen(this.src()) },
      { symbol: 'fa-regular fa-trash-can', titel: L.loeschen, aktion: () => this.u.loeschen(), gefahr: true },
    ];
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
      fertig: (prozent) => this.u.attributeSetzen({ breite: prozent, pixelBreite: null }),
      titel: L.groesse,
    });
  }

  private src(): string {
    return String(this.u.knoten.attrs.src ?? '');
  }

  private ereignisseVerbinden(): void {
    // Ein Tipp auf das Bild öffnet die Notiz, in jeder Ansicht; die Auswahl des Blocks geht über Rand, Griff und Menü.
    const oeffnen = (ereignis: Event) => {
      ereignis.preventDefault();
      this.oeffnen();
    };
    this.bild.addEventListener('click', oeffnen);
    this.hinweis.addEventListener('click', (ereignis) => {
      if (this.dom.dataset.zustand === 'leer') oeffnen(ereignis);
    });
    this.unterschrift.addEventListener('click', () => {
      if (this.u.bearbeitbar()) this.eingabeZeigen('unterschrift');
    });
  }

  private oeffnen(): void {
    const anbindung = this.dienst.handschrift();
    if (anbindung) anbindung.oeffnen(this.src());
  }

  private darstellen(neuLaden: boolean): void {
    const attrs = this.u.knoten.attrs;
    this.dom.dataset.ausrichtung = this.ausrichtung();
    this.rahmen.style.width = typeof attrs.breite === 'number' ? `${attrs.breite}%` : '';
    this.dom.classList.toggle('kt-mit-breite', this.rahmen.style.width !== '');
    this.bild.setAttribute('aria-label', this.titel());
    this.unterschrift.textContent = attrs.unterschrift ? String(attrs.unterschrift) : '';
    this.unterschrift.hidden = !attrs.unterschrift;
    this.leiste.aktualisieren();
    if (neuLaden) void this.laden();
    else this.titelSetzen();
  }

  /** Alternativtext: der Alt-Text des Bilds, sonst der Name der Datei ohne Endung. */
  private titel(): string {
    const alt = String(this.u.knoten.attrs.alt ?? '').trim();
    if (alt) return alt;
    const name = this.src().split(/[?#]/)[0].split('/').pop() ?? '';
    try {
      return decodeURIComponent(name).replace(/\.handschrift\.svg$/i, '');
    } catch {
      return name.replace(/\.handschrift\.svg$/i, '');
    }
  }

  private titelSetzen(): void {
    const svg = this.bild.querySelector('svg');
    if (!svg) return;
    svg.setAttribute('aria-label', this.titel());
    const titel = svg.querySelector('title');
    if (titel) titel.textContent = this.titel();
  }

  private async laden(): Promise<void> {
    const zaehler = ++this.ladeZaehler;
    // Der Druck wartet, bis kein Block mehr beschäftigt ist (`druck/fertig.ts`).
    this.dom.setAttribute('aria-busy', 'true');
    const daten = await this.dienst.lesen(this.src());
    if (zaehler !== this.ladeZaehler) return;
    this.dom.removeAttribute('aria-busy');
    if (!daten) return this.hinweisZeigen('fehlt');
    const gelesen = blattLesen(new TextDecoder().decode(daten));
    if (!gelesen.ok) return this.hinweisZeigen('unlesbar');
    const bild = notizBild(gelesen.blatt, { farben: { art: 'schema' }, titel: this.titel(), kennung: this.kennung });
    if (!bild) return this.hinweisZeigen('leer');
    this.dom.dataset.zustand = 'bild';
    this.dom.classList.remove('kt-nicht-drucken');
    this.hinweis.hidden = true;
    this.bild.hidden = false;
    // Selbst erzeugtes SVG aus Zahlen und dem maskierten Titel, nie Text aus der Datei.
    this.bild.innerHTML = bild.svg;
    // Ohne eigene Breite steht das Bild in seiner natürlichen Größe (ein Blattpixel je CSS-Pixel), höchstens so breit wie der Text.
    this.bild.style.setProperty('--kt-hs-breite', `${Math.round(bild.breite)}px`);
  }

  private hinweisZeigen(zustand: 'fehlt' | 'unlesbar' | 'leer'): void {
    this.dom.dataset.zustand = zustand;
    // Eine leere Notiz zeigt auf Papier nichts (wie im PDF); der Hinweis zum Schreiben gehört zur Bedienung.
    this.dom.classList.toggle('kt-nicht-drucken', zustand === 'leer');
    this.bild.hidden = true;
    this.bild.replaceChildren();
    const text = zustand === 'fehlt' ? `${H.fehlt}: ${this.src()}` : zustand === 'unlesbar' ? H.unlesbar : this.nurLesen() ? H.leerLesen : H.leer;
    const zeichen = zustand === 'leer' ? 'fa-solid fa-pen-nib' : 'fa-solid fa-signature';
    this.hinweis.replaceChildren(...fehltHinweis(zeichen, text).childNodes);
    this.hinweis.hidden = false;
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

  update(knoten: PMNode): boolean {
    if (knoten.type !== this.u.knoten.type || !istNotizVerweis(knoten.attrs.src)) return false;
    const neueQuelle = knoten.attrs.src !== this.u.knoten.attrs.src;
    this.u.knoten = knoten;
    this.darstellen(neueQuelle);
    return true;
  }

  deselectNode(): void {
    this.dom.classList.remove('ProseMirror-selectednode');
    this.eingabeSchliessen();
  }

  selectNode(): void {
    this.dom.classList.add('ProseMirror-selectednode');
  }

  /**
   * Das Bild ist eine Taste: Drücken, Loslassen und Klick darauf gehören der Ansicht (ein Tipp öffnet), ProseMirror wählt
   * dabei nichts aus. Das Kontextmenü (rechte Taste, langes Drücken) bleibt beim Editor, ebenso Rand, Griff und Unterschrift.
   */
  /** Bricht das Signal der Ansicht ab; was sie anmeldet oder öffnet, hängt daran. */
  destroy(): void {
    this.u.abbauen();
  }

  stopEvent = (ereignis: Event): boolean => {
    if (ereignisAnhalten(ereignis)) return true;
    if (!(ereignis.target instanceof Node) || !this.bild.contains(ereignis.target)) return false;
    if (ereignis instanceof MouseEvent && ereignis.button === 2) return false;
    return BILD_TASTE.has(ereignis.type);
  };

  ignoreMutation = aenderungIgnorieren;
}

/** Ereignisse auf dem Bild, die es als Taste behandelt (nicht ProseMirror). */
const BILD_TASTE = new Set(['mousedown', 'mouseup', 'click', 'dblclick', 'pointerdown', 'pointerup', 'dragstart']);

/**
 * Ansicht des Bildknotens: eine Handschrift-Notiz als Handschrift-Block, sonst die Bildansicht. Wechselt die Quelle
 * zwischen beiden Arten, baut ProseMirror die Ansicht neu (`update` liefert dann false).
 */
export function bildOderHandschrift(bild: NodeViewRenderer, dienst: MedienDienst): NodeViewRenderer {
  return (props) => {
    if (istNotizVerweis(props.node.attrs.src)) return new HandschriftAnsicht(props, dienst);
    const ansicht = bild(props) as NodeView;
    const weiter = ansicht.update?.bind(ansicht);
    ansicht.update = (knoten, ...rest) => (istNotizVerweis(knoten.attrs.src) ? false : (weiter?.(knoten, ...rest) ?? false));
    return ansicht;
  };
}
