/**
 * Größe einer Tabelle ändern: Zeilen und Spalten am Ende anhängen (Plus-Leisten, Ziehen an der Ecke) und
 * leere Zeilen und Spalten am Ende wieder entfernen. Gefüllte Zeilen und Spalten fallen dabei nie weg, ebenso wenig
 * solche, die eine verbundene Zelle schneidet. Alles geschieht in einer Transaktion, also einem Rückgängig-Schritt.
 *
 * Neue Zeilen übernehmen die Ausrichtung ihrer Spalte (zeilen.ts), neue Spalten in einer Kopfzeile werden Kopfzellen:
 * So bleibt eine Markdown-Tabelle eine Markdown-Tabelle.
 */
import type { Node as PmNode } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import { Transform } from '@tiptap/pm/transform';
import { addColumn, addRow, removeColumn, removeRow, rowIsHeader, TableMap, type TableRect } from '@tiptap/pm/tables';
import { ausrichtungUebernehmen } from './zeilen';

export interface TabellenGroesse {
  zeilen: number;
  spalten: number;
}

export function groesseVon(tabelle: PmNode): TabellenGroesse {
  const karte = TableMap.get(tabelle);
  return { zeilen: karte.height, spalten: karte.width };
}

/** Tabelle an `tabellePos` im aktuellen Stand der Transaktion als Rechteck über die ganze Tabelle. */
export function tabellenRechteck(tr: Transaction, tabellePos: number): TableRect | null {
  const tabelle = tr.doc.nodeAt(tabellePos);
  if (!tabelle || tabelle.type.spec.tableRole !== 'table') return null;
  const map = TableMap.get(tabelle);
  return { map, table: tabelle, tableStart: tabellePos + 1, left: 0, top: 0, right: map.width, bottom: map.height };
}

/** Zelle ohne Inhalt: nur leere Textblöcke (ein leerer Absatz). */
export function inhaltLeer(zelle: PmNode): boolean {
  let leer = true;
  zelle.forEach((block) => {
    if (!block.isTextblock || block.childCount > 0) leer = false;
  });
  return leer;
}

/** Leer im Sinne des Verkleinerns: kein Inhalt und keine Farbe (die Farbe ist auch etwas, das verloren ginge). */
function zelleLeer(zelle: PmNode): boolean {
  return inhaltLeer(zelle) && !zelle.attrs.farbe;
}

/** Ist die Zeile bzw. Spalte `index` leer und von keiner verbundenen Zelle geschnitten? */
function linieEntbehrlich(tabelle: PmNode, karte: TableMap, art: 'zeile' | 'spalte', index: number): boolean {
  const laenge = art === 'zeile' ? karte.width : karte.height;
  for (let i = 0; i < laenge; i++) {
    const pos = art === 'zeile' ? karte.map[index * karte.width + i] : karte.map[i * karte.width + index];
    const rechteck = karte.findCell(pos);
    const eigen = art === 'zeile' ? rechteck.top === index && rechteck.bottom === index + 1 : rechteck.left === index && rechteck.right === index + 1;
    const zelle = tabelle.nodeAt(pos);
    if (!eigen || !zelle || !zelleLeer(zelle)) return false;
  }
  return true;
}

/** Wie viele Zeilen bzw. Spalten am Ende entbehrlich sind; die erste bleibt immer. */
export function entbehrlichAmEnde(tabelle: PmNode, art: 'zeile' | 'spalte'): number {
  const karte = TableMap.get(tabelle);
  const anzahl = art === 'zeile' ? karte.height : karte.width;
  let n = 0;
  for (let index = anzahl - 1; index > 0 && linieEntbehrlich(tabelle, karte, art, index); index--) n++;
  return n;
}

/** Kleinste Größe, auf die sich die Tabelle verkleinern lässt, ohne Inhalt zu verlieren. */
export function kleinsteGroesse(tabelle: PmNode): TabellenGroesse {
  const { zeilen, spalten } = groesseVon(tabelle);
  return { zeilen: zeilen - entbehrlichAmEnde(tabelle, 'zeile'), spalten: spalten - entbehrlichAmEnde(tabelle, 'spalte') };
}

/** Gewünschte Größe auf das Machbare begrenzen: nie unter die kleinste Größe, nie unter 1 x 1. */
export function machbareGroesse(tabelle: PmNode, wunsch: TabellenGroesse): TabellenGroesse {
  const klein = kleinsteGroesse(tabelle);
  return { zeilen: Math.max(klein.zeilen, Math.round(wunsch.zeilen), 1), spalten: Math.max(klein.spalten, Math.round(wunsch.spalten), 1) };
}

function zeileAnfuegen(tr: Transaction, rechteck: TableRect): void {
  const neu = rechteck.map.height;
  addRow(tr, rechteck, neu);
  ausrichtungUebernehmen(tr, rechteck.tableStart, neu, neu - 1);
}

function spalteAnfuegen(tr: Transaction, rechteck: TableRect): void {
  const kopfzeile = rowIsHeader(rechteck.map, rechteck.table, 0);
  const neu = rechteck.map.width;
  // addColumn bildet Positionen über alle Schritte der Transaktion ab; hier gelten sie aber für den jetzigen Stand.
  const teil = new Transform(tr.doc);
  addColumn(teil as unknown as Transaction, rechteck, neu);
  for (const schritt of teil.steps) tr.step(schritt);
  if (!kopfzeile) return;
  // Besteht die Tabelle nur aus der Kopfzeile, legt addColumn eine normale Zelle an; die Kopfzeile bleibt aber Kopf.
  const tabelle = tr.doc.nodeAt(rechteck.tableStart - 1);
  if (!tabelle) return;
  const karte = TableMap.get(tabelle);
  const pos = karte.map[neu];
  const zelle = tabelle.nodeAt(pos);
  const kopfTyp = tabelle.type.schema.nodes.tableHeader;
  if (zelle && kopfTyp && zelle.type !== kopfTyp) tr.setNodeMarkup(rechteck.tableStart + pos, kopfTyp, zelle.attrs);
}

/**
 * Setzt die Tabelle an `tabellePos` auf die gewünschte Größe, soweit machbar (siehe `machbareGroesse`).
 * Liefert die erreichte Größe oder null, wenn dort keine Tabelle steht.
 */
export function groesseSetzen(tr: Transaction, tabellePos: number, wunsch: TabellenGroesse): TabellenGroesse | null {
  const anfang = tr.doc.nodeAt(tabellePos);
  if (!anfang || anfang.type.spec.tableRole !== 'table') return null;
  const ziel = machbareGroesse(anfang, wunsch);
  const frisch = () => tabellenRechteck(tr, tabellePos) as TableRect;
  for (let r = frisch(); r.map.height < ziel.zeilen; r = frisch()) zeileAnfuegen(tr, r);
  for (let r = frisch(); r.map.height > ziel.zeilen; r = frisch()) removeRow(tr, r, r.map.height - 1);
  for (let r = frisch(); r.map.width < ziel.spalten; r = frisch()) spalteAnfuegen(tr, r);
  for (let r = frisch(); r.map.width > ziel.spalten; r = frisch()) removeColumn(tr, r, r.map.width - 1);
  return ziel;
}

/** Hängt eine Zeile bzw. Spalte am Ende an. */
export function anhaengen(tr: Transaction, tabellePos: number, art: 'zeile' | 'spalte'): boolean {
  const tabelle = tr.doc.nodeAt(tabellePos);
  if (!tabelle || tabelle.type.spec.tableRole !== 'table') return false;
  const jetzt = groesseVon(tabelle);
  groesseSetzen(tr, tabellePos, art === 'zeile' ? { ...jetzt, zeilen: jetzt.zeilen + 1 } : { ...jetzt, spalten: jetzt.spalten + 1 });
  return tr.docChanged;
}

/** Position direkt vor der Zelle, die bei (zeile, spalte) liegt (bei verbundenen Zellen die verbundene). */
export function zellePosition(tabelle: PmNode, tabellePos: number, zeile: number, spalte: number): number | null {
  const karte = TableMap.get(tabelle);
  if (zeile < 0 || spalte < 0 || zeile >= karte.height || spalte >= karte.width) return null;
  return tabellePos + 1 + karte.map[zeile * karte.width + spalte];
}

/**
 * Entfernt eine Zeile bzw. Spalte. Ist es die Kopfzeile bzw. Kopfspalte, wird die nächste zum Kopf: So bleibt eine
 * Markdown-Tabelle eine Markdown-Tabelle, und die Tabelle behält ihre Form. Die letzte Zeile oder Spalte bleibt.
 */
export function linieEntfernen(tr: Transaction, tabellePos: number, art: 'zeile' | 'spalte', index: number): boolean {
  const rechteck = tabellenRechteck(tr, tabellePos);
  if (!rechteck) return false;
  const anzahl = art === 'zeile' ? rechteck.map.height : rechteck.map.width;
  if (anzahl <= 1 || index < 0 || index >= anzahl) return false;
  const kopfVorher = index === 0 && kopfAn(rechteck.table, art);
  if (art === 'zeile') removeRow(tr, rechteck, index);
  else removeColumn(tr, rechteck, index);
  if (kopfVorher) zumKopfMachen(tr, tabellePos, art, 0);
  return true;
}

/** Besteht die erste Zeile bzw. Spalte nur aus Kopfzellen? */
export function kopfAn(tabelle: PmNode, art: 'zeile' | 'spalte'): boolean {
  return nurKopfzellen(tabelle, art, 0);
}

/** Besteht die Zeile bzw. Spalte `index` nur aus Kopfzellen? Außerhalb der Tabelle: nein. */
export function nurKopfzellen(tabelle: PmNode, art: 'zeile' | 'spalte', index: number): boolean {
  const karte = TableMap.get(tabelle);
  const laenge = art === 'zeile' ? karte.width : karte.height;
  if (index < 0 || index >= (art === 'zeile' ? karte.height : karte.width)) return false;
  for (let i = 0; i < laenge; i++) {
    const pos = art === 'zeile' ? karte.map[index * karte.width + i] : karte.map[i * karte.width + index];
    if (tabelle.nodeAt(pos)?.type.name !== 'tableHeader') return false;
  }
  return true;
}

function zumKopfMachen(tr: Transaction, tabellePos: number, art: 'zeile' | 'spalte', index: number): void {
  const tabelle = tr.doc.nodeAt(tabellePos);
  const kopfTyp = tabelle?.type.schema.nodes.tableHeader;
  if (!tabelle || !kopfTyp) return;
  const karte = TableMap.get(tabelle);
  const bereich = art === 'zeile'
    ? { left: 0, right: karte.width, top: index, bottom: index + 1 }
    : { left: index, right: index + 1, top: 0, bottom: karte.height };
  for (const pos of karte.cellsInRect(bereich)) {
    const zelle = tabelle.nodeAt(pos);
    if (zelle && zelle.type !== kopfTyp) tr.setNodeMarkup(tabellePos + 1 + pos, kopfTyp, zelle.attrs);
  }
}
