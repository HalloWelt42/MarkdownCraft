/**
 * Neue Tabellenzeilen übernehmen die Ausrichtung ihrer Spalte.
 *
 * Ausrichtung ist in MarkdownCraft eine Eigenschaft der Spalte (Griffmenü "Ausrichtung" setzt alle Zellen der Spalte), so wie
 * Markdown sie kennt. ProseMirror legt neue Zellen aber ohne Ausrichtung an; danach wäre die Spalte uneinheitlich, und
 * die Tabelle ließe sich nur noch als HTML schreiben. Darum ersetzen diese Befehle "Zeile darüber/darunter" (auch Tab
 * in der letzten Zelle, der "Zeile darunter" aufruft): Sie fügen die Zeile ein und geben jeder neuen Zelle die
 * Ausrichtung der Nachbarzelle in derselben Spalte.
 */
import type { Node as PmNode } from '@tiptap/pm/model';
import type { EditorState, Transaction } from '@tiptap/pm/state';
import { addRow, isInTable, selectedRect, TableMap } from '@tiptap/pm/tables';

type Befehl = (state: EditorState, dispatch?: (tr: Transaction) => void) => boolean;

/** Setzt in Zeile `neu` die Ausrichtung jeder Zelle auf die der Zelle in Zeile `vorlage` derselben Spalte. */
export function ausrichtungUebernehmen(tr: Transaction, tabellenStart: number, neu: number, vorlage: number): void {
  const tabelle = tr.doc.nodeAt(tabellenStart - 1);
  if (!tabelle) return;
  const karte = TableMap.get(tabelle);
  if (vorlage < 0 || vorlage >= karte.height || neu < 0 || neu >= karte.height) return;
  const gesetzt = new Set<number>();
  for (let spalte = 0; spalte < karte.width; spalte++) {
    const zielPos = karte.map[neu * karte.width + spalte];
    const vorlagePos = karte.map[vorlage * karte.width + spalte];
    // Eine Zelle, die über beide Zeilen reicht, ist keine neue Zelle; jede neue Zelle nur einmal.
    if (zielPos === vorlagePos || gesetzt.has(zielPos)) continue;
    gesetzt.add(zielPos);
    const ziel = tabelle.nodeAt(zielPos);
    const quelle = tabelle.nodeAt(vorlagePos);
    if (!ziel || !quelle || ziel.attrs.align === quelle.attrs.align) continue;
    tr.setNodeMarkup(tabellenStart + zielPos, null, { ...ziel.attrs, align: quelle.attrs.align ?? null });
  }
}

/**
 * Gibt den Zellen im Rechteck `bereich` (Spalten links bis rechts, Zeilen oben bis unten, wie `TableMap.findCell`) die
 * Ausrichtung ihrer Spalte, genommen von der obersten Zelle außerhalb des Bereichs, die in der Spalte beginnt. Spalten
 * ganz im Bereich bleiben, wie sie sind. Für "Zelle teilen": Der Tabellenbefehl gibt allen Teilen die Ausrichtung der
 * verbundenen Zelle; GFM kennt sie nur je Spalte und läse die anderen Spalten sonst anders zurück.
 */
export function ausrichtungDerSpalten(tr: Transaction, tabellenStart: number, bereich: { left: number; right: number; top: number; bottom: number }): void {
  const tabelle = tr.doc.nodeAt(tabellenStart - 1);
  if (!tabelle) return;
  const karte = TableMap.get(tabelle);
  for (let spalte = bereich.left; spalte < Math.min(bereich.right, karte.width); spalte++) {
    let vorlage: PmNode | null = null;
    for (let zeile = 0; zeile < karte.height && !vorlage; zeile++) {
      if (zeile >= bereich.top && zeile < bereich.bottom) continue;
      const pos = karte.map[zeile * karte.width + spalte];
      const lage = karte.findCell(pos);
      if (lage.left === spalte && lage.top === zeile) vorlage = tabelle.nodeAt(pos);
    }
    if (!vorlage) continue;
    for (let zeile = bereich.top; zeile < Math.min(bereich.bottom, karte.height); zeile++) {
      const pos = karte.map[zeile * karte.width + spalte];
      // Nur Zellen, die in dieser Spalte beginnen; eine verbundene Zelle folgt ihrer ersten Spalte.
      if (karte.findCell(pos).left !== spalte) continue;
      const zelle = tabelle.nodeAt(pos);
      if (zelle && zelle.attrs.align !== vorlage.attrs.align) tr.setNodeMarkup(tabellenStart + pos, null, { ...zelle.attrs, align: vorlage.attrs.align ?? null });
    }
  }
}

function zeileMitAusrichtung(wo: 'darueber' | 'darunter'): Befehl {
  return (state, dispatch) => {
    if (!isInTable(state)) return false;
    if (dispatch) {
      const rechteck = selectedRect(state);
      const neu = wo === 'darueber' ? rechteck.top : rechteck.bottom;
      const tr = addRow(state.tr, rechteck, neu);
      // Darüber eingefügt rückt die bisherige Zeile eins nach unten und ist dann die Nachbarin.
      ausrichtungUebernehmen(tr, rechteck.tableStart, neu, wo === 'darueber' ? neu + 1 : neu - 1);
      dispatch(tr);
    }
    return true;
  };
}

export const zeileDarueber: Befehl = zeileMitAusrichtung('darueber');
export const zeileDarunter: Befehl = zeileMitAusrichtung('darunter');
