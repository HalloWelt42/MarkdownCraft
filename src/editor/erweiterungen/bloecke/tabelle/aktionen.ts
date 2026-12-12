/**
 * Aktionen an Zeilen, Spalten und Zellen einer Tabelle. Ziel ist immer eine Zelle (Position vor der Zelle);
 * daraus folgen Tabelle, Zeile und Spalte. Grundlage sind die Befehle von prosemirror-tables.
 */
import type { Editor } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { Fragment, Slice } from '@tiptap/pm/model';
import { EditorState, Selection, TextSelection, type Command, type Transaction } from '@tiptap/pm/state';
import { CellSelection, TableMap, mergeCells, moveTableColumn, moveTableRow, splitCell } from '@tiptap/pm/tables';
import type { Ausrichtung, ZellFarbe } from './markdown';
import { zellenVergleichen } from './sortieren';
import { ausrichtungDerSpalten } from './zeilen';
import { anhaengen as anhaengenTr, groesseSetzen, kopfAn, linieEntfernen, nurKopfzellen, zellePosition, type TabellenGroesse } from './groesse';

export interface ZellZiel {
  /** Position direkt vor dem Tabellenknoten. */
  tabellePos: number;
  tabelle: PmNode;
  /** Position direkt vor der Zelle. */
  zellePos: number;
  zeile: number;
  spalte: number;
}

/** Ziel aus einer Position in oder vor einer Zelle. */
export function zielAusPosition(doc: PmNode, pos: number): ZellZiel | null {
  const $pos = doc.resolve(Math.min(Math.max(pos, 0), doc.content.size));
  for (let tiefe = $pos.depth; tiefe > 0; tiefe--) {
    const knoten = $pos.node(tiefe);
    if (knoten.type.spec.tableRole !== 'cell' && knoten.type.spec.tableRole !== 'header_cell') continue;
    const zellePos = $pos.before(tiefe);
    const tabelle = $pos.node(tiefe - 2);
    const tabellePos = $pos.before(tiefe - 2);
    const rechteck = TableMap.get(tabelle).findCell(zellePos - tabellePos - 1);
    return { tabellePos, tabelle, zellePos, zeile: rechteck.top, spalte: rechteck.left };
  }
  return null;
}

/** Ziel neu bestimmen, nachdem sich das Dokument geändert hat. */
function frisch(editor: Editor, ziel: ZellZiel): ZellZiel | null {
  return zielAusPosition(editor.state.doc, ziel.zellePos + 1);
}

function zellenPositionen(ziel: ZellZiel, art: 'zeile' | 'spalte'): number[] {
  const karte = TableMap.get(ziel.tabelle);
  const start = ziel.tabellePos + 1;
  const index = art === 'zeile' ? ziel.zeile : ziel.spalte;
  const bereich = art === 'zeile'
    ? { left: 0, right: karte.width, top: index, bottom: index + 1 }
    : { left: index, right: index + 1, top: 0, bottom: karte.height };
  return karte.cellsInRect(bereich).map((p) => start + p);
}

function auswahlSetzen(editor: Editor, anker: number, kopf: number): void {
  const { state, view } = editor;
  view.dispatch(state.tr.setSelection(CellSelection.create(state.doc, anker, kopf)));
}

/** Gehört die Zelle an `zellePos` zu einer Zellauswahl? */
export function zelleInAuswahl(editor: Editor, zellePos: number): boolean {
  const auswahl = editor.state.selection;
  if (!(auswahl instanceof CellSelection)) return false;
  let drin = false;
  auswahl.forEachCell((_, pos) => (drin ||= pos === zellePos));
  return drin;
}

/** Anzahl der Zellen einer Zellauswahl (0 ohne). */
export function auswahlAnzahl(editor: Editor): number {
  const auswahl = editor.state.selection;
  if (!(auswahl instanceof CellSelection)) return 0;
  let anzahl = 0;
  auswahl.forEachCell(() => anzahl++);
  return anzahl;
}

/** Zellauswahl als Rechteck von der Zelle `anker` bis zur Zelle `kopf` (Positionen vor den Zellen). */
export function rechteckWaehlen(editor: Editor, anker: number, kopf: number): void {
  auswahlSetzen(editor, anker, kopf);
}

/**
 * Richtet die Spalten einer Zellauswahl aus. Markdown kennt die Ausrichtung nur je Spalte, also gilt sie für die
 * ganzen Spalten; die Zellauswahl bleibt dabei stehen. Ein einziger Schritt, so stellt Rückgängig auch die Auswahl
 * wieder her, wie sie war.
 */
export function auswahlAusrichten(editor: Editor, ausrichtung: Ausrichtung | null): void {
  const { state, view } = editor;
  const auswahl = state.selection;
  if (!(auswahl instanceof CellSelection)) return;
  const tabelle = auswahl.$anchorCell.node(-1);
  const start = auswahl.$anchorCell.start(-1);
  const karte = TableMap.get(tabelle);
  const rechteck = karte.rectBetween(auswahl.$anchorCell.pos - start, auswahl.$headCell.pos - start);
  // Verbundene Zellen stehen mehrfach in der Karte; jede Zelle wird einmal geändert.
  const zellen = new Set<number>();
  for (let zeile = 0; zeile < karte.height; zeile++) {
    for (let spalte = rechteck.left; spalte < rechteck.right; spalte++) zellen.add(karte.map[zeile * karte.width + spalte]);
  }
  const tr = state.tr;
  for (const relativ of zellen) {
    const zelle = tabelle.nodeAt(relativ);
    if (zelle && zelle.attrs.align !== ausrichtung) tr.setNodeMarkup(start + relativ, undefined, { ...zelle.attrs, align: ausrichtung });
  }
  if (tr.docChanged) view.dispatch(tr);
}

/** Gemeinsame Ausrichtung der Spalten einer Zellauswahl, null bei keiner oder verschiedenen. */
export function auswahlAusrichtung(editor: Editor): Ausrichtung | null {
  const auswahl = editor.state.selection;
  if (!(auswahl instanceof CellSelection)) return null;
  const werte = new Set<unknown>();
  auswahl.forEachCell((zelle) => werte.add(zelle.attrs.align ?? null));
  return werte.size === 1 ? ([...werte][0] as Ausrichtung | null) : null;
}

/** Wählt die ganze Zeile oder Spalte aus. */
export function linieWaehlen(editor: Editor, ziel: ZellZiel, art: 'zeile' | 'spalte'): void {
  const positionen = zellenPositionen(ziel, art);
  auswahlSetzen(editor, positionen[0], positionen[positionen.length - 1]);
}

/** Setzt die Schreibmarke an den Anfang des Inhalts der Zielzelle (die Zelle selbst nimmt keinen Text auf). */
export function cursorInZelle(editor: Editor, ziel: ZellZiel): void {
  const { state, view } = editor;
  view.dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(ziel.zellePos + 1))));
}

export function hatVerbundeneZellen(tabelle: PmNode): boolean {
  let verbunden = false;
  tabelle.descendants((knoten) => {
    if (knoten.attrs.colspan > 1 || knoten.attrs.rowspan > 1) verbunden = true;
    return !verbunden && knoten.type.spec.tableRole !== 'cell' && knoten.type.spec.tableRole !== 'header_cell';
  });
  return verbunden;
}

export function zeilenAnzahl(ziel: ZellZiel): number {
  return TableMap.get(ziel.tabelle).height;
}

export function spaltenAnzahl(ziel: ZellZiel): number {
  return TableMap.get(ziel.tabelle).width;
}

export function kopfzeileAn(ziel: ZellZiel): boolean {
  return kopfAn(ziel.tabelle, 'zeile');
}

export function kopfspalteAn(ziel: ZellZiel): boolean {
  return kopfAn(ziel.tabelle, 'spalte');
}

export function einfuegen(editor: Editor, ziel: ZellZiel, wo: 'links' | 'rechts' | 'oben' | 'unten'): void {
  cursorInZelle(editor, ziel);
  const befehle = editor.chain().focus();
  if (wo === 'links') befehle.addColumnBefore();
  else if (wo === 'rechts') befehle.addColumnAfter();
  else if (wo === 'oben') befehle.addRowBefore();
  else befehle.addRowAfter();
  befehle.run();
}

export function verschieben(editor: Editor, ziel: ZellZiel, art: 'zeile' | 'spalte', schritt: -1 | 1): boolean {
  return verschiebenNach(editor, ziel, art, (art === 'zeile' ? ziel.zeile : ziel.spalte) + schritt);
}

/**
 * Führt einen Befehl von prosemirror-tables gegen einen Zustand ohne Erweiterungen aus, dessen Dokument das von `tr`
 * ist und dessen Auswahl `auswahl` (im Dokument von `tr`). Die Schritte und die Auswahl danach kommen in `tr`; null,
 * wenn der Befehl nicht greift. So bestimmt der Aufrufer, an welcher Tabelle die Befehle arbeiten (sie lesen sonst
 * die Auswahl des Editors), und Vorarbeit und Befehl bleiben ein Rückgängig-Schritt.
 */
function tabellenBefehl(tr: Transaction, auswahl: Selection, befehl: Command): Transaction | null {
  const schatten = EditorState.create({ doc: tr.doc, selection: auswahl });
  let probe: Transaction | null = null;
  if (!befehl(schatten, (t) => (probe = t)) || !probe) return null;
  const fertig: Transaction = probe;
  for (const schritt of fertig.steps) tr.step(schritt);
  return tr.setSelection(Selection.fromJSON(tr.doc, fertig.selection.toJSON()));
}

/**
 * Schritt, der die Zeile bzw. Spalte des Ziels an den Platz `nach` bringt, oder null, wenn die Tabellenbefehle es nicht
 * schaffen (verbundene Zellen). Die Befehle lesen Zeilen und Spalten aus der Tabelle der Auswahl, nicht aus `pos`
 *: Stand die Schreibmarke außerhalb dieser Tabelle, etwa nach Rückgängig oder beim Ziehen an einer nur
 * überfahrenen Tabelle, scheiterte jedes Ziel oder traf die falsche Tabelle. Deshalb steht ihre Schreibmarke hier in
 * der Zielzelle.
 */
export function verschiebeTransaktion(state: EditorState, ziel: ZellZiel, art: 'zeile' | 'spalte', nach: number): Transaction | null {
  const von = art === 'zeile' ? ziel.zeile : ziel.spalte;
  const optionen = { from: von, to: nach, pos: ziel.zellePos + 1 };
  const befehl = art === 'zeile' ? moveTableRow(optionen) : moveTableColumn(optionen);
  return tabellenBefehl(state.tr, TextSelection.near(state.doc.resolve(ziel.zellePos + 1)), befehl);
}

/** Verschiebt die Zeile bzw. Spalte des Ziels an den Platz `nach` (ein Schritt, auch beim Ziehen über mehrere). */
export function verschiebenNach(editor: Editor, ziel: ZellZiel, art: 'zeile' | 'spalte', nach: number): boolean {
  if (verschiebeSperreNach(ziel, art, nach)) return false;
  const tr = verschiebeTransaktion(editor.state, ziel, art, nach);
  if (!tr) return false;
  editor.view.dispatch(tr);
  editor.commands.focus();
  return true;
}

/** Warum eine Zeile oder Spalte nicht dorthin kann: Rand der Tabelle, Kopfzeile bzw. -spalte, verbundene Zellen. */
export type VerschiebeSperre = 'rand' | 'kopf' | 'verbunden' | null;

export function verschiebeSperre(ziel: ZellZiel, art: 'zeile' | 'spalte', schritt: -1 | 1): VerschiebeSperre {
  return verschiebeSperreNach(ziel, art, (art === 'zeile' ? ziel.zeile : ziel.spalte) + schritt);
}

/** Sperre ohne Blick auf verbundene Zellen (die prüft `verschiebbarNach` am Zustand). */
export function verschiebeSperreNach(ziel: ZellZiel, art: 'zeile' | 'spalte', nach: number): VerschiebeSperre {
  const von = art === 'zeile' ? ziel.zeile : ziel.spalte;
  const grenze = art === 'zeile' ? zeilenAnzahl(ziel) : spaltenAnzahl(ziel);
  if (nach < 0 || nach >= grenze || nach === von) return 'rand';
  const kopfAn = art === 'zeile' ? kopfzeileAn(ziel) : kopfspalteAn(ziel);
  // Die Kopfzeile bleibt oben und die Kopfspalte links, sonst würde aus der Tabelle eine andere Form.
  if (kopfAn && (von === 0 || nach === 0)) return 'kopf';
  return null;
}

/** Ganze Prüfung für das Ziehen: Sperre und ob die Tabellenbefehle es bei verbundenen Zellen schaffen. */
export function verschiebbarNach(editor: Editor, ziel: ZellZiel, art: 'zeile' | 'spalte', nach: number): VerschiebeSperre {
  const sperre = verschiebeSperreNach(ziel, art, nach);
  if (sperre) return sperre;
  return verschiebeTransaktion(editor.state, ziel, art, nach) ? null : 'verbunden';
}

export function kannVerschieben(ziel: ZellZiel, art: 'zeile' | 'spalte', schritt: -1 | 1): boolean {
  return verschiebeSperre(ziel, art, schritt) === null;
}

/** Leert alle Zellen einer Zellauswahl; die Auswahl bleibt stehen (Zellauswahl am Finger). */
function auswahlLeeren(editor: Editor): void {
  const { state, view } = editor;
  const auswahl = state.selection;
  if (!(auswahl instanceof CellSelection)) return;
  const tr = state.tr;
  auswahl.forEachCell((zelle, pos) => {
    const leer = zelle.type.createAndFill()?.content;
    if (!leer || zelle.content.eq(leer)) return;
    tr.replace(tr.mapping.map(pos + 1), tr.mapping.map(pos + zelle.nodeSize - 1), new Slice(leer, 0, 0));
  });
  tr.setSelection(CellSelection.create(tr.doc, tr.mapping.map(auswahl.$anchorCell.pos), tr.mapping.map(auswahl.$headCell.pos)));
  view.dispatch(tr);
  editor.commands.focus();
}

export function leeren(editor: Editor, ziel: ZellZiel, art: 'zeile' | 'spalte' | 'zelle'): void {
  if (art === 'zelle') {
    // In einer Zellauswahl gilt "Leeren" allen ausgewählten Zellen, sonst der einen.
    if (zelleInAuswahl(editor, ziel.zellePos)) return auswahlLeeren(editor);
    auswahlSetzen(editor, ziel.zellePos, ziel.zellePos);
  } else {
    linieWaehlen(editor, ziel, art);
  }
  editor.chain().focus().deleteSelection().run();
}

/** Lässt sich die Zeile bzw. Spalte entfernen? Die letzte bleibt (sonst "Tabelle löschen"). */
export function kannEntfernen(ziel: ZellZiel, art: 'zeile' | 'spalte'): boolean {
  return (art === 'zeile' ? zeilenAnzahl(ziel) : spaltenAnzahl(ziel)) > 1;
}

/**
 * Wird beim Entfernen die nächste Zeile bzw. Spalte zum Kopf? Nur dann gibt es etwas anzukündigen: Besteht sie schon
 * aus Kopfzellen (etwa die zweite Spalte einer Tabelle, die nur aus der Kopfzeile besteht), ändert sich nichts.
 */
export function kopfRueckt(ziel: ZellZiel, art: 'zeile' | 'spalte'): boolean {
  const index = art === 'zeile' ? ziel.zeile : ziel.spalte;
  return index === 0 && kopfAn(ziel.tabelle, art) && kannEntfernen(ziel, art) && !nurKopfzellen(ziel.tabelle, art, 1);
}

/** Entfernt die Zeile bzw. Spalte des Ziels in einem Schritt; die Schreibmarke bleibt in der Nachbarzelle. */
export function loeschen(editor: Editor, ziel: ZellZiel, art: 'zeile' | 'spalte'): boolean {
  const index = art === 'zeile' ? ziel.zeile : ziel.spalte;
  const tr = editor.state.tr;
  if (!linieEntfernen(tr, ziel.tabellePos, art, index)) return false;
  const tabelle = tr.doc.nodeAt(ziel.tabellePos);
  if (tabelle) {
    const karte = TableMap.get(tabelle);
    const zeile = art === 'zeile' ? Math.min(index, karte.height - 1) : ziel.zeile;
    const spalte = art === 'spalte' ? Math.min(index, karte.width - 1) : ziel.spalte;
    const pos = zellePosition(tabelle, ziel.tabellePos, Math.min(zeile, karte.height - 1), Math.min(spalte, karte.width - 1));
    if (pos !== null) tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1)));
  }
  editor.view.dispatch(tr);
  editor.commands.focus();
  return true;
}

/**
 * Hängt am Ende der Tabelle eine Zeile bzw. Spalte an und setzt die Schreibmarke in die neue Zelle, die in der
 * Spalte bzw. Zeile von `bei` liegt (ohne `bei` in die erste neue Zelle).
 */
export function anhaengen(editor: Editor, tabellePos: number, art: 'zeile' | 'spalte', bei?: { zeile: number; spalte: number }): boolean {
  const tr = editor.state.tr;
  if (!anhaengenTr(tr, tabellePos, art)) return false;
  const tabelle = tr.doc.nodeAt(tabellePos);
  if (tabelle) {
    const karte = TableMap.get(tabelle);
    const zeile = art === 'zeile' ? karte.height - 1 : Math.min(bei?.zeile ?? 0, karte.height - 1);
    const spalte = art === 'spalte' ? karte.width - 1 : Math.min(bei?.spalte ?? 0, karte.width - 1);
    const pos = zellePosition(tabelle, tabellePos, zeile, spalte);
    if (pos !== null) tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1)));
  }
  editor.view.dispatch(tr.scrollIntoView());
  editor.commands.focus();
  return true;
}

/**
 * Auswahl nach dem Verkleinern: Lag ein Ende der Auswahl in einer entfernten Zelle, rückt es in die nächste
 * verbliebene. Eine Zellauswahl bleibt eine Zellauswahl über die verbliebenen Zellen (oder wird die Schreibmarke in
 * der einen Zelle, die übrig ist); sonst steht die Schreibmarke in der Zelle des Kopfs. Ohne diese Regel bildete
 * ProseMirror die Auswahl auf eine Textauswahl über mehrere Zellen ab: Die Blase ginge auf, Griffe und Rand wichen ihr,
 * und die Ecke wäre nicht mehr zu greifen. Liefert null, wenn die Auswahl bleiben kann.
 */
function auswahlNachGroesse(tr: Transaction, auswahl: Selection, doc: PmNode, tabellePos: number, groesse: TabellenGroesse): Selection | null {
  const zelle = auswahl instanceof CellSelection;
  const anker = zielAusPosition(doc, zelle ? auswahl.$anchorCell.pos + 1 : auswahl.anchor);
  const kopf = zielAusPosition(doc, zelle ? auswahl.$headCell.pos + 1 : auswahl.head);
  const hier = (z: ZellZiel | null): z is ZellZiel => z?.tabellePos === tabellePos;
  const entfernt = (z: ZellZiel | null) => hier(z) && (z.zeile >= groesse.zeilen || z.spalte >= groesse.spalten);
  if (!entfernt(anker) && !entfernt(kopf)) return null;
  const tabelle = tr.doc.nodeAt(tabellePos);
  if (!tabelle) return null;
  const stelle = (z: ZellZiel) => zellePosition(tabelle, tabellePos, Math.min(z.zeile, groesse.zeilen - 1), Math.min(z.spalte, groesse.spalten - 1));
  const kopfPos = hier(kopf) ? stelle(kopf) : null;
  const ankerPos = hier(anker) ? stelle(anker) : null;
  if (zelle && ankerPos !== null && kopfPos !== null && ankerPos !== kopfPos) return CellSelection.create(tr.doc, ankerPos, kopfPos);
  const pos = kopfPos ?? ankerPos;
  return pos === null ? null : TextSelection.near(tr.doc.resolve(pos + 1));
}

/** Setzt die Größe der Tabelle in einem Schritt (Ziehen an der Ecke); liefert die erreichte Größe. */
export function groesseAendern(editor: Editor, tabellePos: number, wunsch: TabellenGroesse): TabellenGroesse | null {
  const { doc, selection } = editor.state;
  const tr = editor.state.tr;
  const erreicht = groesseSetzen(tr, tabellePos, wunsch);
  if (!erreicht || !tr.docChanged) return erreicht;
  // Die Auswahl bleibt in der Tabelle; sonst landete sie hinter ihr oder über mehreren Zellen, und Griffe und Rand
  // verschwänden mitten im Bearbeiten.
  const neu = auswahlNachGroesse(tr, selection, doc, tabellePos, erreicht);
  if (neu) tr.setSelection(neu);
  editor.view.dispatch(tr);
  return erreicht;
}

export function ausrichten(editor: Editor, ziel: ZellZiel, ausrichtung: Ausrichtung | null): void {
  linieWaehlen(editor, ziel, 'spalte');
  editor.chain().focus().setCellAttribute('align', ausrichtung).run();
  const neu = frisch(editor, ziel);
  if (neu) cursorInZelle(editor, neu);
}

export function einfaerben(editor: Editor, ziel: ZellZiel, art: 'zeile' | 'spalte' | 'auswahl', farbe: ZellFarbe | null): void {
  if (art !== 'auswahl') linieWaehlen(editor, ziel, art);
  else if (!(editor.state.selection instanceof CellSelection)) auswahlSetzen(editor, ziel.zellePos, ziel.zellePos);
  editor.chain().focus().setCellAttribute('farbe', farbe).run();
}

export function spaltenAusrichtung(ziel: ZellZiel): Ausrichtung | null {
  const zelle = ziel.tabelle.nodeAt(ziel.zellePos - ziel.tabellePos - 1);
  return (zelle?.attrs.align as Ausrichtung | null) ?? null;
}

export function zellFarbe(ziel: ZellZiel): ZellFarbe | null {
  const zelle = ziel.tabelle.nodeAt(ziel.zellePos - ziel.tabellePos - 1);
  return (zelle?.attrs.farbe as ZellFarbe | null) ?? null;
}

export function kopfUmschalten(editor: Editor, ziel: ZellZiel, art: 'zeile' | 'spalte'): void {
  cursorInZelle(editor, ziel);
  if (art === 'zeile') editor.chain().focus().toggleHeaderRow().run();
  else editor.chain().focus().toggleHeaderColumn().run();
}

export function tabelleLoeschen(editor: Editor, ziel: ZellZiel): void {
  cursorInZelle(editor, ziel);
  editor.chain().focus().deleteTable().run();
}

export function kannVerbinden(editor: Editor): boolean {
  return editor.state.selection instanceof CellSelection && mergeCells(editor.state);
}

/**
 * Verbindet die Zellen einer Zellauswahl in einem Schritt. Eine Zelle hält genau einen Absatz: Der Text
 * aller Zellen kommt in die erste, getrennt durch Zeilenumbrüche, dann verbindet der Tabellenbefehl die nun leeren
 * übrigen Zellen mit ihr.
 */
export function verbindenTransaktion(state: EditorState): Transaction | null {
  const auswahl = state.selection;
  if (!(auswahl instanceof CellSelection) || !mergeCells(state)) return null;
  const tabelle = auswahl.$anchorCell.node(-1);
  const start = auswahl.$anchorCell.start(-1);
  const karte = TableMap.get(tabelle);
  const rechteck = karte.rectBetween(auswahl.$anchorCell.pos - start, auswahl.$headCell.pos - start);
  const zellen: number[] = [];
  for (let zeile = rechteck.top; zeile < rechteck.bottom; zeile++) {
    for (let spalte = rechteck.left; spalte < rechteck.right; spalte++) {
      const pos = karte.map[zeile * karte.width + spalte];
      if (!zellen.includes(pos)) zellen.push(pos);
    }
  }
  const umbruch = state.schema.nodes.hardBreak;
  const teile: PmNode[] = [];
  for (const pos of zellen) {
    const inhalt = tabelle.nodeAt(pos)?.firstChild?.content;
    if (!inhalt?.size) continue;
    if (teile.length && umbruch) teile.push(umbruch.create());
    inhalt.forEach((k) => teile.push(k));
  }
  const tr = state.tr;
  // Von hinten nach vorn, so bleiben die Lagen davor gültig: übrige Zellen leeren, die erste füllen.
  for (const pos of [...zellen].reverse()) {
    const zelle = tabelle.nodeAt(pos);
    const absatz = zelle?.firstChild;
    if (!zelle || !absatz) continue;
    const von = start + pos + 2;
    const neu = pos === zellen[0] ? Fragment.fromArray(teile) : Fragment.empty;
    if (!neu.eq(absatz.content)) tr.replaceWith(von, von + absatz.content.size, neu);
  }
  const anker = tr.mapping.map(auswahl.$anchorCell.pos);
  const kopf = tr.mapping.map(auswahl.$headCell.pos);
  return tabellenBefehl(tr, CellSelection.create(tr.doc, anker, kopf), mergeCells);
}

export function kannTeilen(editor: Editor, ziel: ZellZiel): boolean {
  const zelle = ziel.tabelle.nodeAt(ziel.zellePos - ziel.tabellePos - 1);
  return Boolean(zelle && (zelle.attrs.colspan > 1 || zelle.attrs.rowspan > 1));
}

export function verbinden(editor: Editor): void {
  const tr = verbindenTransaktion(editor.state);
  if (tr) editor.view.dispatch(tr);
  editor.commands.focus();
}

/**
 * Teilt die verbundene Zelle des Ziels in einem Schritt (auch wenn gerade andere Zellen ausgewählt sind); jeder Teil
 * bekommt die Ausrichtung seiner Spalte. Null, wenn die Zelle nicht verbunden ist.
 */
export function teilenTransaktion(state: EditorState, ziel: ZellZiel): Transaction | null {
  const bereich = TableMap.get(ziel.tabelle).findCell(ziel.zellePos - ziel.tabellePos - 1);
  const tr = tabellenBefehl(state.tr, CellSelection.create(state.doc, ziel.zellePos), splitCell);
  if (tr) ausrichtungDerSpalten(tr, ziel.tabellePos + 1, bereich);
  return tr;
}

export function teilen(editor: Editor, ziel: ZellZiel): void {
  const tr = teilenTransaktion(editor.state, ziel);
  if (tr) editor.view.dispatch(tr);
  editor.commands.focus();
}

// ---------- Sortieren ----------

function kopfZeilenAnzahl(tabelle: PmNode): number {
  let anzahl = 0;
  for (let i = 0; i < tabelle.childCount; i++) {
    const zeile = tabelle.child(i);
    let alleKopfzellen = true;
    zeile.forEach((zelle) => {
      if (zelle.type.name !== 'tableHeader') alleKopfzellen = false;
    });
    if (!alleKopfzellen) break;
    anzahl++;
  }
  return anzahl;
}

/** Sortiert die Zeilen unter der Kopfzeile nach der Spalte des Ziels; leere Zellen ans Ende. */
export function sortieren(editor: Editor, ziel: ZellZiel, richtung: 'auf' | 'ab'): boolean {
  const { tabelle } = ziel;
  if (hatVerbundeneZellen(tabelle)) return false;
  const kopf = kopfZeilenAnzahl(tabelle);
  const zeilen: PmNode[] = [];
  tabelle.forEach((zeile) => zeilen.push(zeile));
  const text = (zeile: PmNode) => zeile.maybeChild(ziel.spalte)?.textContent.trim() ?? '';
  const rumpf = zeilen.slice(kopf).sort((a, b) => zellenVergleichen(text(a), text(b), richtung));
  const neu = tabelle.type.create(tabelle.attrs, [...zeilen.slice(0, kopf), ...rumpf], tabelle.marks);
  const { state, view } = editor;
  view.dispatch(state.tr.replaceWith(ziel.tabellePos, ziel.tabellePos + tabelle.nodeSize, neu));
  editor.commands.focus();
  return true;
}
