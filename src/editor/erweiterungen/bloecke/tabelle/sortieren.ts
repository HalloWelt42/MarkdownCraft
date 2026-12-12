/**
 * Sortieren im Lesemodus: Klick auf eine Kopfzelle ordnet die Zeilen darunter nur in der Anzeige
 * (aufsteigend, absteigend, wieder wie in der Datei). Das Dokument bleibt unberührt: Die Zeilen werden im
 * DOM umgestellt, während der Beobachter von ProseMirror ruht. Beim Bearbeiten und bei jeder
 * Inhaltsänderung kehrt die Reihenfolge der Datei zurück.
 * Die Vergleichsregel gilt auch für das Sortieren im Bearbeiten (aktionen.ts).
 */
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { TEXTE_BLOECKE } from '../../../../texte/editor-bloecke';
import { ohneBeobachter } from '../../../beobachter';
import './sortieren.css';
import { sprache } from '../../../../sprachen/sprachen';

export type Richtung = 'auf' | 'ab';

const vergleicher = new Intl.Collator(sprache(), { numeric: true, sensitivity: 'base' });

/** Vergleich zweier Zellentexte: Zahlen der Größe nach, leere Zellen immer ans Ende. */
export function zellenVergleichen(a: string, b: string, richtung: Richtung): number {
  if (!a || !b) return a ? -1 : b ? 1 : 0;
  const ergebnis = vergleicher.compare(a, b);
  return richtung === 'auf' ? ergebnis : -ergebnis;
}

/** Neue Reihenfolge als Indizes; gleiche Werte behalten ihre Folge. */
export function reihenfolge(werte: string[], richtung: Richtung): number[] {
  return werte.map((_, i) => i).sort((x, y) => zellenVergleichen(werte[x], werte[y], richtung) || x - y);
}

/** Nächster Zustand beim Klick: aufsteigend, absteigend, unsortiert. */
export function naechsteRichtung(spalteVorher: number | null, richtungVorher: Richtung | null, spalte: number): Richtung | null {
  if (spalteVorher !== spalte || richtungVorher === null) return 'auf';
  return richtungVorher === 'auf' ? 'ab' : null;
}

const SORTIERBAR = 'kt-tabelle-sortierbar';
const ARIA: Record<Richtung, string> = { auf: 'ascending', ab: 'descending' };

interface Sortierung {
  spalte: number;
  richtung: Richtung;
}

function zeilenVon(koerper: HTMLTableSectionElement): HTMLTableRowElement[] {
  return [...koerper.children].filter((k): k is HTMLTableRowElement => k instanceof HTMLTableRowElement);
}

/** Kopfzeile und Zeilen darunter, falls die Tabelle sortierbar ist (Kopfzeile, keine verbundenen Zellen). */
function aufbau(tabelle: HTMLTableElement): { kopf: HTMLTableRowElement; zeilen: HTMLTableRowElement[]; koerper: HTMLTableSectionElement } | null {
  const koerper = tabelle.tBodies[0];
  if (!koerper) return null;
  const [kopf, ...zeilen] = zeilenVon(koerper);
  if (!kopf || zeilen.length < 2) return null;
  if (![...kopf.cells].every((z) => z.tagName === 'TH')) return null;
  const verbunden = [kopf, ...zeilen].some((zeile) => [...zeile.cells].some((z) => z.colSpan > 1 || z.rowSpan > 1));
  return verbunden ? null : { kopf, zeilen, koerper };
}

/**
 * Zeilen in der Reihenfolge des Dokuments. Die Wahrheit ist ProseMirror, nicht eine gemerkte Liste:
 * So stimmt die Folge auch, wenn Zeilen neu gezeichnet, eingefügt oder entfernt wurden. Null, wenn eine
 * Zeile nicht zum Dokument gehört.
 */
function dateiFolge(view: EditorView, zeilen: HTMLTableRowElement[]): HTMLTableRowElement[] | null {
  const mitPos: { zeile: HTMLTableRowElement; pos: number }[] = [];
  for (const zeile of zeilen) {
    try {
      mitPos.push({ zeile, pos: view.posAtDOM(zeile, 0) });
    } catch {
      return null;
    }
  }
  return mitPos.sort((a, b) => a.pos - b.pos).map((x) => x.zeile);
}

/**
 * Stellt die Zeilen in die gewünschte Folge; nur, wenn sie davon abweicht. ProseMirror liest das nicht als Eingabe
 * (`ohneBeobachter`): Beim Wechsel ins Bearbeiten deutete es die Umstellung sonst als Änderung des Dokuments.
 */
function anordnen(view: EditorView, koerper: HTMLTableSectionElement, kopf: HTMLTableRowElement, zeilen: HTMLTableRowElement[]): void {
  const jetzt = zeilenVon(koerper);
  if (jetzt[0] === kopf && zeilen.every((z, i) => jetzt[i + 1] === z)) return;
  ohneBeobachter(view, () => {
    for (const zeile of zeilen) koerper.appendChild(zeile);
  });
}

class SortierAnsicht {
  private readonly sortierungen = new Map<HTMLTableElement, Sortierung>();
  private readonly markiert = new Set<HTMLTableElement>();
  private editierbar: boolean;

  constructor(private readonly view: EditorView) {
    this.editierbar = view.editable;
    this.markieren();
  }

  /**
   * Moduswechsel und Inhaltsänderung setzen zurück; andere Änderungen (Auswahl, Dekorationen) lassen
   * die Sortierung stehen und ziehen sie nach, falls ProseMirror Zeilen neu gezeichnet hat.
   */
  update(view: EditorView, vorher: EditorState): void {
    const wechsel = view.editable !== this.editierbar || view.state.doc !== vorher.doc;
    this.editierbar = view.editable;
    if (!wechsel) return this.nachziehen();
    this.allesZuruecksetzen();
    this.markieren();
  }

  destroy(): void {
    this.allesZuruecksetzen();
    this.entmarkieren();
  }

  /** Klick auf eine Kopfzelle im Lesemodus. */
  kopfzelleGewaehlt(zelle: HTMLTableCellElement): boolean {
    const tabelle = zelle.closest('table');
    if (this.view.editable || !tabelle || !this.markiert.has(tabelle)) return false;
    const teile = aufbau(tabelle);
    if (!teile || zelle.parentElement !== teile.kopf) return false;
    const spalte = zelle.cellIndex;
    const alt = this.sortierungen.get(tabelle);
    const richtung = naechsteRichtung(alt?.spalte ?? null, alt?.richtung ?? null, spalte);
    if (richtung === null) this.sortierungen.delete(tabelle);
    else this.sortierungen.set(tabelle, { spalte, richtung });
    this.darstellen(tabelle);
    return true;
  }

  /** Zeigt die Tabelle in ihrer Sortierung (ohne: in der Folge der Datei) samt Pfeil an der Kopfzelle. */
  private darstellen(tabelle: HTMLTableElement): void {
    const teile = aufbau(tabelle);
    const datei = teile ? dateiFolge(this.view, teile.zeilen) : null;
    if (!teile || !datei) {
      this.sortierungen.delete(tabelle);
      return;
    }
    const s = this.sortierungen.get(tabelle);
    for (const z of teile.kopf.cells) {
      if (s && z.cellIndex === s.spalte) z.setAttribute('aria-sort', ARIA[s.richtung]);
      else z.removeAttribute('aria-sort');
    }
    if (!s) return anordnen(this.view, teile.koerper, teile.kopf, datei);
    const werte = datei.map((zeile) => zeile.cells[s.spalte]?.textContent?.trim() ?? '');
    anordnen(this.view, teile.koerper, teile.kopf, reihenfolge(werte, s.richtung).map((i) => datei[i]));
  }

  private nachziehen(): void {
    for (const tabelle of [...this.sortierungen.keys()]) {
      if (tabelle.isConnected) this.darstellen(tabelle);
      else this.sortierungen.delete(tabelle);
    }
  }

  private allesZuruecksetzen(): void {
    const tabellen = [...this.sortierungen.keys()];
    this.sortierungen.clear();
    for (const tabelle of tabellen) if (tabelle.isConnected) this.darstellen(tabelle);
  }

  /** Im Lesemodus tragen sortierbare Tabellen eine Klasse und ihre Kopfzellen sind per Tastatur erreichbar. */
  private markieren(): void {
    this.entmarkieren();
    if (this.view.editable) return;
    for (const tabelle of this.view.dom.querySelectorAll('table')) {
      const teile = aufbau(tabelle);
      if (!teile) continue;
      tabelle.classList.add(SORTIERBAR);
      for (const z of teile.kopf.cells) {
        z.tabIndex = 0;
        z.title = TEXTE_BLOECKE.tabelle.lesenSortieren(z.textContent?.trim() ?? '');
      }
      this.markiert.add(tabelle);
    }
  }

  private entmarkieren(): void {
    for (const tabelle of this.markiert) {
      tabelle.classList.remove(SORTIERBAR);
      const kopf = tabelle.tBodies[0] ? zeilenVon(tabelle.tBodies[0])[0] : undefined;
      for (const z of kopf?.cells ?? []) {
        z.removeAttribute('tabindex');
        z.removeAttribute('title');
        z.removeAttribute('aria-sort');
      }
    }
    this.markiert.clear();
  }
}

function kopfzelleAus(ziel: EventTarget | null, view: EditorView): HTMLTableCellElement | null {
  const el = ziel as HTMLElement | null;
  if (!el?.closest || el.closest('a')) return null;
  const zelle = el.closest('th');
  return zelle && view.dom.contains(zelle) ? zelle : null;
}

const SCHLUESSEL = new PluginKey('ktTabellenSortierung');

export const TabellenSortierung = Extension.create({
  name: 'ktTabellenSortierung',
  addProseMirrorPlugins() {
    let ansicht: SortierAnsicht | null = null;
    const waehlen = (view: EditorView, ziel: EventTarget | null, ereignis: Event): boolean => {
      if (view.editable || !ansicht) return false;
      const zelle = kopfzelleAus(ziel, view);
      if (!zelle || !ansicht.kopfzelleGewaehlt(zelle)) return false;
      ereignis.preventDefault();
      return true;
    };
    return [
      new Plugin({
        key: SCHLUESSEL,
        view: (view) => (ansicht = new SortierAnsicht(view)),
        props: {
          handleDOMEvents: {
            click: (view, e) => waehlen(view, e.target, e),
            keydown: (view, e) => (e.key === 'Enter' || e.key === ' ' ? waehlen(view, e.target, e) : false),
          },
        },
      }),
    ];
  },
});
