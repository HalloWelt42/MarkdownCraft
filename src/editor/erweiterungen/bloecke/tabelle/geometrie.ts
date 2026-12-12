/**
 * Lage einer Tabelle auf dem Bildschirm: Grenzen der Zeilen und Spalten, sichtbarer Ausschnitt im
 * waagerecht rollenden Rahmen und der senkrechte Rollbereich. Alles in Fensterkoordinaten, gemessen am DOM.
 */
import type { Node as PmNode } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';
import { TableMap } from '@tiptap/pm/tables';

/** Nächster Vorfahre, der senkrecht rollt (der Rollbereich der Seite), oder null für das Fenster. */
export function rollBereich(start: HTMLElement): HTMLElement | null {
  for (let el = start.parentElement; el; el = el.parentElement) {
    const { overflowY } = getComputedStyle(el);
    if (overflowY === 'auto' || overflowY === 'scroll') return el;
  }
  return null;
}

/** Rahmen der Tabelle (`.tableWrapper`), der waagerecht rollt; ohne ihn die Tabelle selbst. */
export function tabellenRahmen(tabelle: HTMLElement): HTMLElement {
  return (tabelle.closest('.tableWrapper') as HTMLElement | null) ?? tabelle;
}

/** Sichtbarer Teil der Tabelle: waagerecht auf den rollenden Rahmen beschnitten. */
export function sichtbarerTeil(tabelle: HTMLElement): { left: number; right: number; top: number; bottom: number } {
  const t = tabelle.getBoundingClientRect();
  const r = tabellenRahmen(tabelle).getBoundingClientRect();
  return { left: Math.max(t.left, r.left), right: Math.min(t.right, r.right), top: t.top, bottom: t.bottom };
}

/** Oberkanten aller Zeilen und zuletzt die Unterkante der letzten (Länge = Zeilen + 1). */
export function zeilenGrenzen(tabelle: HTMLTableElement): number[] {
  const zeilen = [...tabelle.rows];
  if (!zeilen.length) return [];
  return [...zeilen.map((z) => z.getBoundingClientRect().top), zeilen[zeilen.length - 1].getBoundingClientRect().bottom];
}

/**
 * Linke Kanten aller Spalten und zuletzt die rechte Kante der letzten (Länge = Spalten + 1). Gemessen an Zellen ohne
 * Verbindung über Spalten; liegt in einer Spalte keine solche, wird die verbundene Zelle gleichmäßig geteilt.
 */
export function spaltenGrenzen(view: EditorView, tabelle: PmNode, tabellePos: number): number[] {
  const karte = TableMap.get(tabelle);
  const kanten: number[] = [];
  const zelleRahmen = (pos: number) => (view.nodeDOM(tabellePos + 1 + pos) as HTMLElement | null)?.getBoundingClientRect() ?? null;
  for (let spalte = 0; spalte < karte.width; spalte++) {
    let kante: number | null = null;
    for (let zeile = 0; zeile < karte.height && kante === null; zeile++) {
      const pos = karte.map[zeile * karte.width + spalte];
      const lage = karte.findCell(pos);
      if (lage.left !== spalte) continue;
      const rahmen = zelleRahmen(pos);
      if (!rahmen) continue;
      kante = rahmen.left;
    }
    if (kante === null) {
      const pos = karte.map[spalte];
      const lage = karte.findCell(pos);
      const rahmen = zelleRahmen(pos);
      kante = rahmen ? rahmen.left + ((spalte - lage.left) * rahmen.width) / (lage.right - lage.left) : (kanten[spalte - 1] ?? 0);
    }
    kanten.push(kante);
  }
  const letzte = karte.map[karte.width - 1];
  kanten.push(zelleRahmen(letzte)?.right ?? kanten[kanten.length - 1] ?? 0);
  return kanten;
}

/** Index der nächstgelegenen Grenze zu `wert` (für Einfügelinie und Größe). */
export function naechsteGrenze(grenzen: number[], wert: number): number {
  let beste = 0;
  for (let i = 1; i < grenzen.length; i++) if (Math.abs(grenzen[i] - wert) < Math.abs(grenzen[beste] - wert)) beste = i;
  return beste;
}
