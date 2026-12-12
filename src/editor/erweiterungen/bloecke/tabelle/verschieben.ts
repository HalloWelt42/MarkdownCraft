/**
 * Zeilen und Spalten per Ziehen am Griff verschieben. Mit der Maus beginnt das Ziehen nach einer kleinen
 * Bewegung, mit dem Finger nach langem Drücken; ein kurzer Klick bzw. ein Tippen bleibt das Öffnen des Menüs.
 * Während des Ziehens folgt eine halbdurchsichtige Vorschau dem Zeiger, eine Linie zeigt das Ziel, und am Rand rollen
 * Tabellenrahmen und Seite mit. Gesperrte Ziele (Kopfzeile bzw. Kopfspalte, verbundene Zellen) zeigen keine Linie.
 * Beim Loslassen verschiebt ein einziger Schritt die Zeile bzw. Spalte, Escape bricht ab.
 */
import type { Editor } from '@tiptap/core';
import type { EditorView } from '@tiptap/pm/view';
import { TableMap } from '@tiptap/pm/tables';
import { element } from '../gemeinsam/dom';
import * as aktion from './aktionen';
import { naechsteGrenze, rollBereich, spaltenGrenzen, tabellenRahmen, zeilenGrenzen } from './geometrie';
import { TABELLEN_VORGABEN } from './vorgaben';
import { abgeleitet, beimAbbau } from '../../../abbau';

type Art = 'zeile' | 'spalte';

/** Aus der Lücke zwischen zwei Linien (0 = vor der ersten) den Platz, an den die Linie `von` kommt. */
export function zielAusLuecke(von: number, luecke: number): number {
  return luecke > von ? luecke - 1 : luecke;
}

/** Je Lücke, ob dort abgelegt werden darf (die Lücken direkt vor und hinter der Linie selbst sind kein Ziel). */
export function erlaubteLuecken(anzahl: number, von: number, darf: (nach: number) => boolean): boolean[] {
  const erlaubt: boolean[] = [];
  for (let luecke = 0; luecke <= anzahl; luecke++) {
    erlaubt.push(luecke !== von && luecke !== von + 1 && darf(zielAusLuecke(von, luecke)));
  }
  return erlaubt;
}

/** Lücken, in die die Zeile bzw. Spalte des Ziels gezogen werden darf (Sperren wie beim Verschieben im Menü). */
export function ziehZiele(editor: Editor, ziel: aktion.ZellZiel, art: Art): boolean[] {
  const anzahl = art === 'zeile' ? aktion.zeilenAnzahl(ziel) : aktion.spaltenAnzahl(ziel);
  const von = art === 'zeile' ? ziel.zeile : ziel.spalte;
  return erlaubteLuecken(anzahl, von, (nach) => aktion.verschiebbarNach(editor, ziel, art, nach) === null);
}

function zellenDerLinie(tabelle: HTMLTableElement, view: EditorView, ziel: aktion.ZellZiel, art: Art): HTMLElement[] {
  const karte = TableMap.get(ziel.tabelle);
  const bereich = art === 'zeile'
    ? { left: 0, right: karte.width, top: ziel.zeile, bottom: ziel.zeile + 1 }
    : { left: ziel.spalte, right: ziel.spalte + 1, top: 0, bottom: karte.height };
  return karte.cellsInRect(bereich)
    .map((pos) => view.nodeDOM(ziel.tabellePos + 1 + pos) as HTMLElement | null)
    .filter((el): el is HTMLElement => !!el && tabelle.contains(el));
}

/** Halbdurchsichtige Kopie der Zeile bzw. Spalte in derselben Schrift wie der Text. */
function vorschauBauen(view: EditorView, zellen: HTMLElement[], art: Art): HTMLElement {
  const huelle = element('div', 'kt-tabelle-vorschau kt-nicht-drucken', { 'aria-hidden': 'true' });
  const stil = getComputedStyle(view.dom);
  huelle.style.font = stil.font;
  huelle.style.color = stil.color;
  const tabelle = element('table', 'kt-tabelle');
  const rumpf = element('tbody');
  const zeileMit = (zelle: HTMLElement) => {
    const kopie = zelle.cloneNode(true) as HTMLElement;
    const r = zelle.getBoundingClientRect();
    kopie.style.width = `${r.width}px`;
    kopie.style.height = `${r.height}px`;
    kopie.removeAttribute('rowspan');
    kopie.removeAttribute('colspan');
    return kopie;
  };
  if (art === 'zeile') {
    const zeile = element('tr');
    for (const zelle of zellen) zeile.append(zeileMit(zelle));
    rumpf.append(zeile);
  } else {
    for (const zelle of zellen) {
      const zeile = element('tr');
      zeile.append(zeileMit(zelle));
      rumpf.append(zeile);
    }
  }
  tabelle.append(rumpf);
  huelle.append(tabelle);
  return huelle;
}

export class Verschieben {
  private readonly vorschau: HTMLElement;
  private readonly linie = element('div', 'kt-tabelle-einfuegelinie kt-nicht-drucken', { 'aria-hidden': 'true' });
  private readonly erlaubt: boolean[];
  private readonly versatz: { x: number; y: number };
  private readonly rahmen: HTMLElement;
  private readonly bereich: HTMLElement | null;
  private zeiger: { x: number; y: number };
  private luecke = -1;
  private rollen = 0;
  /** Bricht mit dem Ende des Zugs oder dem Abbau der Griffe ab; Vorschau, Linie, Mitrollen und Escape hängen daran. */
  private readonly laeuft: AbortController;

  constructor(
    private readonly editor: Editor,
    private readonly tabelle: HTMLTableElement,
    private readonly ziel: aktion.ZellZiel,
    private readonly art: Art,
    start: { x: number; y: number },
    private readonly beimEnde: () => void,
    signal: AbortSignal,
  ) {
    this.laeuft = abgeleitet(signal);
    const view = editor.view;
    const zellen = zellenDerLinie(tabelle, view, ziel, art);
    this.erlaubt = ziehZiele(editor, ziel, art);
    this.vorschau = vorschauBauen(view, zellen, art);
    const links = Math.min(...zellen.map((z) => z.getBoundingClientRect().left));
    const oben = Math.min(...zellen.map((z) => z.getBoundingClientRect().top));
    this.versatz = { x: start.x - links, y: start.y - oben };
    this.zeiger = start;
    this.rahmen = tabellenRahmen(tabelle);
    this.bereich = rollBereich(view.dom);
    document.body.append(this.vorschau, this.linie);
    document.body.classList.add('kt-tabelle-zieht');
    document.addEventListener('keydown', this.beiTaste, { capture: true, signal: this.laeuft.signal });
    beimAbbau(this.laeuft.signal, () => {
      cancelAnimationFrame(this.rollen);
      document.body.classList.remove('kt-tabelle-zieht');
      this.vorschau.remove();
      this.linie.remove();
    });
    this.bewegen(start.x, start.y);
    this.rollen = requestAnimationFrame(this.mitrollen);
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

  bewegen(x: number, y: number): void {
    if (this.beendet) return;
    this.zeiger = { x, y };
    this.vorschau.style.left = `${this.art === 'zeile' ? this.tabelle.getBoundingClientRect().left : x - this.versatz.x}px`;
    const oben = Math.max(this.tabelle.getBoundingClientRect().top, this.bereich?.getBoundingClientRect().top ?? 0);
    this.vorschau.style.top = `${this.art === 'zeile' ? y - this.versatz.y : oben}px`;
    this.linieSetzen();
  }

  private grenzen(): number[] {
    return this.art === 'zeile' ? zeilenGrenzen(this.tabelle) : spaltenGrenzen(this.editor.view, this.ziel.tabelle, this.ziel.tabellePos);
  }

  private linieSetzen(): void {
    const grenzen = this.grenzen();
    const luecke = naechsteGrenze(grenzen, this.art === 'zeile' ? this.zeiger.y : this.zeiger.x);
    this.luecke = this.erlaubt[luecke] ? luecke : -1;
    this.linie.hidden = this.luecke < 0;
    if (this.luecke < 0) return;
    const t = this.tabelle.getBoundingClientRect();
    const r = this.rahmen.getBoundingClientRect();
    if (this.art === 'zeile') {
      const links = Math.max(t.left, r.left);
      this.linie.style.left = `${links}px`;
      this.linie.style.width = `${Math.min(t.right, r.right) - links}px`;
      this.linie.style.top = `${grenzen[luecke] - 1}px`;
      this.linie.style.height = '';
    } else {
      this.linie.style.left = `${grenzen[luecke] - 1}px`;
      this.linie.style.top = `${t.top}px`;
      this.linie.style.height = `${t.height}px`;
      this.linie.style.width = '';
    }
  }

  /** Rollt am Rand des Tabellenrahmens waagerecht und am Rand des Rollbereichs senkrecht mit. */
  private readonly mitrollen = () => {
    if (this.beendet) return;
    const { rand, schritt } = TABELLEN_VORGABEN.mitrollen;
    const { x, y } = this.zeiger;
    const r = this.rahmen.getBoundingClientRect();
    let bewegt = false;
    if (this.art === 'spalte' && this.rahmen.scrollWidth > this.rahmen.clientWidth) {
      const vorher = this.rahmen.scrollLeft;
      if (x < r.left + rand) this.rahmen.scrollLeft -= schritt;
      else if (x > r.right - rand) this.rahmen.scrollLeft += schritt;
      bewegt = this.rahmen.scrollLeft !== vorher;
    }
    const oben = this.bereich ? this.bereich.getBoundingClientRect().top : 0;
    const unten = this.bereich ? this.bereich.getBoundingClientRect().bottom : window.innerHeight;
    // Spalten wandern waagerecht, Zeilen senkrecht: nur in dieser Richtung rollt es mit.
    const senkrecht = this.art !== 'zeile' ? 0 : y < oben + rand ? -schritt : y > unten - rand ? schritt : 0;
    if (senkrecht) {
      const roller = this.bereich ?? document.scrollingElement;
      const vorher = roller?.scrollTop ?? 0;
      roller?.scrollBy(0, senkrecht);
      bewegt ||= (roller?.scrollTop ?? 0) !== vorher;
    }
    if (bewegt) this.bewegen(x, y);
    this.rollen = requestAnimationFrame(this.mitrollen);
  };

  /** Loslassen: an erlaubter Stelle verschieben, sonst nichts. */
  loslassen(): void {
    if (this.beendet) return;
    const luecke = this.luecke;
    const von = this.art === 'zeile' ? this.ziel.zeile : this.ziel.spalte;
    this.aufraeumen();
    if (luecke >= 0) aktion.verschiebenNach(this.editor, this.ziel, this.art, zielAusLuecke(von, luecke));
  }

  abbrechen(): void {
    if (!this.beendet) this.aufraeumen();
  }

  private aufraeumen(): void {
    this.laeuft.abort();
    this.beimEnde();
  }
}

/**
 * Geste am Griff: entscheidet zwischen Klick (Menü) und Ziehen. Maus und Stift ziehen nach `ziehSchwelle` Pixeln,
 * der Finger nach dem Langdruck; bewegt sich der Finger vorher, passiert nichts. Nach einem Ziehen wird der folgende
 * Klick verschluckt, damit sich das Menü nicht öffnet. Die Sperre gilt bis zu diesem Klick oder bis zur nächsten
 * Berührung, nie nach einer Uhr: Eine Uhr des vorigen Zugs hob sonst die Sperre des nächsten auf, und nach zwei
 * schnellen Zügen stand das Menü offen und sperrte jedes weitere Ziehen.
 */
export function griffZiehenAnbinden(
  griff: HTMLElement,
  beginnen: (start: { x: number; y: number }) => Verschieben | null,
  /** Signal der Griffe: Es meldet die Geste ab und bricht einen laufenden Zug ab. */
  signal: AbortSignal,
): void {
  let start: { x: number; y: number; zeiger: number; art: string } | null = null;
  let laufend: Verschieben | null = null;
  let langdruck: ReturnType<typeof setTimeout> | undefined;
  let klickSperre = false;

  const losgehen = (): Verschieben | null => {
    if (!start) return null;
    laufend = beginnen({ x: start.x, y: start.y });
    if (laufend) klickSperre = true;
    return laufend;
  };
  const ende = () => {
    clearTimeout(langdruck);
    if (start && griff.hasPointerCapture(start.zeiger)) griff.releasePointerCapture(start.zeiger);
    start = null;
  };
  const runter = (e: PointerEvent) => {
    if (e.button !== 0) return;
    // Jede neue Berührung beginnt ohne Sperre: Blieb nach dem letzten Ziehen der Klick aus (Finger), gilt sie nicht mehr.
    klickSperre = false;
    clearTimeout(langdruck);
    start = { x: e.clientX, y: e.clientY, zeiger: e.pointerId, art: e.pointerType };
    griff.setPointerCapture(e.pointerId);
    if (e.pointerType === 'touch') langdruck = setTimeout(() => void losgehen(), TABELLEN_VORGABEN.langdruck.dauerMs);
  };
  const bewegt = (e: PointerEvent) => {
    if (!start || e.pointerId !== start.zeiger) return;
    if (laufend) return laufend.bewegen(e.clientX, e.clientY);
    const weg = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    if (start.art === 'touch') {
      if (weg > TABELLEN_VORGABEN.langdruck.toleranzPx) ende();
      return;
    }
    if (weg > TABELLEN_VORGABEN.ziehSchwelle) {
      const zug = losgehen();
      if (zug) zug.bewegen(e.clientX, e.clientY);
      else ende();
    }
  };
  const hoch = (e: PointerEvent) => {
    if (!start || e.pointerId !== start.zeiger) return;
    const zug = laufend;
    laufend = null;
    ende();
    zug?.loslassen();
  };
  const abbruch = () => {
    laufend?.abbrechen();
    laufend = null;
    ende();
  };
  const klick = (e: MouseEvent) => {
    if (!klickSperre) return;
    klickSperre = false;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const ohneMenue = (e: Event) => e.preventDefault();
  griff.addEventListener('pointerdown', runter, { signal });
  griff.addEventListener('pointermove', bewegt, { signal });
  griff.addEventListener('pointerup', hoch, { signal });
  griff.addEventListener('pointercancel', abbruch, { signal });
  griff.addEventListener('lostpointercapture', abbruch, { signal });
  griff.addEventListener('click', klick, { capture: true, signal });
  griff.addEventListener('contextmenu', ohneMenue, { signal });
  beimAbbau(signal, abbruch);
}
