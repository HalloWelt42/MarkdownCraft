/**
 * Rand der Tabelle beim Bearbeiten: schmale Plus-Leisten unter und rechts neben der Tabelle hängen eine
 * Zeile bzw. Spalte an, die Ecke unten rechts ändert per Ziehen die Größe. Nach außen kommen Zeilen und Spalten
 * dazu, nach innen gehen nur leere wieder weg; eine Anzeige nennt die neue Größe, Loslassen ist ein Schritt.
 * Platz für die Leisten hält der Tabellenrahmen beim Bearbeiten frei (bloecke.css), sie rollen also mit.
 */
import type { Editor } from '@tiptap/core';
import { TEXTE_BLOECKE } from '../../../../texte/editor-bloecke';
import { element, symbol } from '../gemeinsam/dom';
import * as aktion from './aktionen';
import { sichtbarerTeil, spaltenGrenzen, tabellenRahmen, zeilenGrenzen } from './geometrie';
import { groesseVon, machbareGroesse, type TabellenGroesse } from './groesse';
import { abgeleitet, beimAbbau } from '../../../abbau';

const T = TEXTE_BLOECKE.tabelle;

/** Aus Grenzen und Zeigerlage die gewünschte Anzahl: nächste Grenze, jenseits des Endes in Schritten der letzten Linie. */
export function anzahlAusZeiger(grenzen: number[], wert: number): number {
  const anzahl = grenzen.length - 1;
  if (anzahl < 1) return 1;
  const ende = grenzen[anzahl];
  const schritt = Math.max(1, grenzen[anzahl] - grenzen[anzahl - 1]);
  if (wert >= ende) return anzahl + Math.round((wert - ende) / schritt);
  let beste = 1;
  for (let i = 1; i <= anzahl; i++) if (Math.abs(grenzen[i] - wert) < Math.abs(grenzen[beste] - wert)) beste = i;
  return beste;
}

/** Lage der Kante nach `anzahl` Linien, auch jenseits der vorhandenen. */
function kanteNach(grenzen: number[], anzahl: number): number {
  const vorhanden = grenzen.length - 1;
  if (anzahl <= vorhanden) return grenzen[anzahl];
  const schritt = Math.max(1, grenzen[vorhanden] - grenzen[vorhanden - 1]);
  return grenzen[vorhanden] + (anzahl - vorhanden) * schritt;
}

function randKnopf(klasse: string, symbolKlassen: string, titel: string): HTMLButtonElement {
  const knopf = element('button', `kt-tabelle-rand ${klasse} kt-nicht-drucken`, { type: 'button', title: titel, 'aria-label': titel });
  knopf.append(symbol(symbolKlassen));
  knopf.hidden = true;
  knopf.addEventListener('mousedown', (e) => e.preventDefault());
  return knopf;
}

interface Ort {
  tabelle: HTMLTableElement;
  tabellePos: number;
  zelle: { zeile: number; spalte: number };
}

/** Ziehen an der Ecke mit Vorschau der neuen Fläche und Anzeige der Größe. */
class GroesseZiehen {
  private readonly flaeche = element('div', 'kt-tabelle-groesse-vorschau kt-nicht-drucken', { 'aria-hidden': 'true' });
  private readonly anzeige = element('div', 'kt-tabelle-groesse-anzeige kt-schwebend kt-nicht-drucken', { role: 'status' });
  private readonly zeilenRand: number[];
  private readonly spaltenRand: number[];
  private readonly vorher: TabellenGroesse;
  private groesse: TabellenGroesse;
  /** Abstand des Zeigers zur Ecke der Tabelle beim Greifen: Die Größe springt beim ersten Bewegen nicht. */
  private readonly griff: { x: number; y: number };
  /** Bricht mit dem Ende des Zugs oder dem Abbau des Rands ab; Vorschau, Anzeige und Taste Escape hängen daran. */
  private readonly laeuft: AbortController;

  constructor(
    private readonly editor: Editor,
    private readonly ort: Ort,
    start: { x: number; y: number },
    private readonly beimEnde: () => void,
    signal: AbortSignal,
  ) {
    this.laeuft = abgeleitet(signal);
    const knoten = editor.state.doc.nodeAt(ort.tabellePos);
    this.zeilenRand = zeilenGrenzen(ort.tabelle);
    this.spaltenRand = knoten ? spaltenGrenzen(editor.view, knoten, ort.tabellePos) : [];
    this.griff = { x: start.x - (this.spaltenRand.at(-1) ?? start.x), y: start.y - (this.zeilenRand.at(-1) ?? start.y) };
    this.vorher = knoten ? groesseVon(knoten) : { zeilen: 1, spalten: 1 };
    this.groesse = this.vorher;
    document.body.append(this.flaeche, this.anzeige);
    document.body.classList.add('kt-tabelle-zieht', 'kt-tabelle-zieht-ecke');
    document.addEventListener('keydown', this.beiTaste, { capture: true, signal: this.laeuft.signal });
    beimAbbau(this.laeuft.signal, () => {
      document.body.classList.remove('kt-tabelle-zieht', 'kt-tabelle-zieht-ecke');
      this.flaeche.remove();
      this.anzeige.remove();
    });
  }

  private get beendet(): boolean {
    return this.laeuft.signal.aborted;
  }

  private readonly beiTaste = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    this.abbrechen();
  };

  bewegen(zeigerX: number, zeigerY: number): void {
    const x = zeigerX - this.griff.x;
    const y = zeigerY - this.griff.y;
    const knoten = this.editor.state.doc.nodeAt(this.ort.tabellePos);
    if (this.beendet || !knoten || this.zeilenRand.length < 2 || this.spaltenRand.length < 2) return;
    this.groesse = machbareGroesse(knoten, { zeilen: anzahlAusZeiger(this.zeilenRand, y), spalten: anzahlAusZeiger(this.spaltenRand, x) });
    const links = this.spaltenRand[0];
    const oben = this.zeilenRand[0];
    const rechts = kanteNach(this.spaltenRand, this.groesse.spalten);
    const unten = kanteNach(this.zeilenRand, this.groesse.zeilen);
    Object.assign(this.flaeche.style, { left: `${links}px`, top: `${oben}px`, width: `${rechts - links}px`, height: `${unten - oben}px` });
    this.anzeige.textContent = T.groesse(this.groesse.zeilen, this.groesse.spalten);
    this.anzeige.setAttribute('aria-label', T.groesseLang(this.groesse.zeilen, this.groesse.spalten));
    const abstand = 12;
    const breite = this.anzeige.offsetWidth;
    const hoehe = this.anzeige.offsetHeight;
    const ax = Math.min(Math.max(4, zeigerX + abstand), window.innerWidth - breite - 4);
    const ay = Math.min(Math.max(4, zeigerY + abstand), window.innerHeight - hoehe - 4);
    Object.assign(this.anzeige.style, { left: `${ax}px`, top: `${ay}px` });
  }

  loslassen(): void {
    if (this.beendet) return;
    const ziel = this.groesse;
    this.aufraeumen();
    if (ziel.zeilen !== this.vorher.zeilen || ziel.spalten !== this.vorher.spalten) {
      aktion.groesseAendern(this.editor, this.ort.tabellePos, ziel);
      this.editor.commands.focus();
    }
  }

  abbrechen(): void {
    if (!this.beendet) this.aufraeumen();
  }

  private aufraeumen(): void {
    this.laeuft.abort();
    this.beimEnde();
  }
}

export class RandAnsicht {
  private readonly unten = randKnopf('unten', 'fa-solid fa-plus', T.zeileAnhaengen);
  private readonly rechts = randKnopf('rechts', 'fa-solid fa-plus', T.spalteAnhaengen);
  private readonly ecke = randKnopf('ecke', 'fa-solid fa-up-right-and-down-left-from-center fa-rotate-90', T.groesseZiehen);
  private ort: Ort | null = null;
  private zug: GroesseZiehen | null = null;

  constructor(
    private readonly editor: Editor,
    /** Meldet Beginn (true) und Ende (false) des Ziehens an der Ecke; solange friert die Ansicht ein. */
    private readonly beimZiehen: (aktiv: boolean) => void,
    beiZeiger: { betreten: () => void; verlassen: () => void },
    /** Signal der Griffe: Mit ihm gehen Knöpfe, Listener und ein laufender Zug. */
    private readonly signal: AbortSignal,
  ) {
    for (const knopf of [this.unten, this.rechts, this.ecke]) {
      knopf.addEventListener('mouseenter', beiZeiger.betreten);
      knopf.addEventListener('mouseleave', beiZeiger.verlassen);
      document.body.append(knopf);
    }
    this.unten.addEventListener('click', () => this.anhaengen('zeile'));
    this.rechts.addEventListener('click', () => this.anhaengen('spalte'));
    this.ecke.addEventListener('pointerdown', this.eckeRunter);
    this.ecke.addEventListener('pointermove', this.eckeBewegt);
    this.ecke.addEventListener('pointerup', this.eckeHoch);
    this.ecke.addEventListener('pointercancel', this.eckeAbbruch);
    // Geht der Zeiger verloren, ohne dass ein Loslassen ankommt (außerhalb des Fensters, Ecke verborgen, anderer Tab),
    // endet der Zug ohne Änderung statt mit stehender Vorschau. Nach einem Loslassen ist der Zug schon weg.
    this.ecke.addEventListener('lostpointercapture', this.eckeAbbruch);
    window.addEventListener('blur', this.eckeAbbruch, { signal });
    this.ecke.addEventListener('contextmenu', (e) => e.preventDefault());
    beimAbbau(signal, () => {
      this.zug?.abbrechen();
      this.unten.remove();
      this.rechts.remove();
      this.ecke.remove();
    });
  }

  get zieht(): boolean {
    return this.zug !== null;
  }

  /** Zeigt den Rand an der Tabelle der Zelle. */
  zeigen(ort: Ort): void {
    this.ort = ort;
    this.platzieren();
  }

  verbergen(): void {
    if (this.zug) return;
    this.ort = null;
    this.unten.hidden = this.rechts.hidden = this.ecke.hidden = true;
  }

  enthaelt(ziel: Node | null): boolean {
    return !!ziel && [this.unten, this.rechts, this.ecke].some((k) => k.contains(ziel));
  }

  private platzieren(): void {
    const ort = this.ort;
    if (!ort || !ort.tabelle.isConnected) return this.verbergen();
    const t = ort.tabelle.getBoundingClientRect();
    const sicht = sichtbarerTeil(ort.tabelle);
    const rahmen = tabellenRahmen(ort.tabelle).getBoundingClientRect();
    const abstand = 2;
    this.unten.hidden = this.rechts.hidden = this.ecke.hidden = false;
    const dicke = this.unten.offsetHeight;
    // Unten: so breit wie der sichtbare Teil der Tabelle. Rechts: nur, wenn das Ende der Tabelle zu sehen ist.
    this.lage(this.unten, sicht.left, t.bottom + abstand, Math.max(0, sicht.right - sicht.left), null);
    // Während eines Zugs bleibt die Ecke stehen: verborgen verlöre sie den Zeiger.
    const endeSichtbar = t.right <= rahmen.right + 1 || !!this.zug;
    this.rechts.hidden = this.ecke.hidden = !endeSichtbar;
    this.lage(this.rechts, t.right + abstand, t.top, null, t.height);
    this.lage(this.ecke, t.right + abstand, t.bottom + abstand, null, null);
    this.ecke.style.width = this.ecke.style.height = `${dicke}px`;
  }

  private lage(el: HTMLElement, x: number, y: number, breite: number | null, hoehe: number | null): void {
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    if (breite !== null) el.style.width = `${breite}px`;
    if (hoehe !== null) el.style.height = `${hoehe}px`;
  }

  aktualisieren(): void {
    if (this.ort) this.platzieren();
  }

  private anhaengen(art: 'zeile' | 'spalte'): void {
    if (!this.ort || !this.editor.isEditable) return;
    aktion.anhaengen(this.editor, this.ort.tabellePos, art, this.ort.zelle);
  }

  private readonly eckeRunter = (e: PointerEvent) => {
    // Ein zweiter Finger oder Knopf während des Ziehens beginnt keinen zweiten Zug.
    if (e.button !== 0 || this.zug || !this.ort || !this.editor.isEditable) return;
    e.preventDefault();
    this.ecke.setPointerCapture(e.pointerId);
    this.beimZiehen(true);
    this.zug = new GroesseZiehen(this.editor, this.ort, { x: e.clientX, y: e.clientY }, () => {
      this.zug = null;
      this.beimZiehen(false);
    }, this.signal);
    this.zug.bewegen(e.clientX, e.clientY);
  };

  private readonly eckeBewegt = (e: PointerEvent) => {
    // Maus ohne gedrückte Taste: das Loslassen ging verloren, der Zug endet ohne Änderung.
    if (this.zug && e.pointerType === 'mouse' && e.buttons === 0) return this.eckeAbbruch();
    this.zug?.bewegen(e.clientX, e.clientY);
  };

  private readonly eckeHoch = (e: PointerEvent) => {
    if (this.ecke.hasPointerCapture(e.pointerId)) this.ecke.releasePointerCapture(e.pointerId);
    this.zug?.loslassen();
  };

  private readonly eckeAbbruch = () => {
    this.zug?.abbrechen();
  };

}
