/**
 * Ablegen beim Ziehen im Editor, reine Logik ohne DOM: wo ein gezogener Inhalt landet und die
 * Verschiebung als ein einziger Schritt. Ablagelinie, Ablegen mit der Maus und Ziehen mit dem Finger nutzen genau
 * diese Stelle; die Lage unter dem Zeiger liefert `lage.ts`.
 *
 * Blöcke landen nach der Höhe des Zeigers: obere Hälfte eines Blocks davor, untere dahinter (nebeneinander stehende
 * Spalten nach der Breite). Zuerst gilt der innerste Block unter dem Zeiger, passt der Inhalt dort nicht hin, der
 * nächste umgebende. Inhalt im Text (Formel, Status, Bild im Text, markierter Text) landet an der Textstelle.
 *
 * Eine gegriffene Überschrift nimmt ihren Abschnitt mit, auch zugeklappt; eine Auswahl mehrerer Blöcke, die an einer
 * zugeklappten Überschrift endet, deren verborgenen Abschnitt (`mitAbschnitt`).
 */
import { Fragment, type Mark as PmMarke, type Node as PmNode, type Slice } from '@tiptap/pm/model';
import { closeHistory } from '@tiptap/pm/history';
import { NodeSelection, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { dropPoint } from '@tiptap/pm/transform';
import { abschnittAn } from '../erweiterungen/basis/abschnitt';
import { istZugeklappt } from '../erweiterungen/basis/klappen';

/** Ein Block unter dem Zeiger: Anfang im Dokument und ob der Zeiger in seiner vorderen Hälfte steht. */
export interface BlockTreffer {
  pos: number;
  vorher: boolean;
  /**
   * Grenze hinter dem Block, wie man sie sieht: vor dem nächsten sichtbaren Geschwister bzw. am Ende des Containers,
   * also hinter allem Verborgenen dazwischen (einem zugeklappten Abschnitt). Ohne Angabe direkt hinter dem Block.
   */
  nach?: number;
}

/**
 * Woher ein Zug im Dokument kommt: der Bereich, den Verschieben räumt. Eine Auswahl ist eine Quelle, eine gegriffene
 * Überschrift mit ihrem Abschnitt auch (`mitAbschnitt`).
 */
export interface Quelle {
  readonly from: number;
  readonly to: number;
  /** Der gegriffene Knoten (Griff, Finger, Knoten im Text); nach dem Ablegen ist er ausgewählt. */
  readonly node?: PmNode;
  /** Räumt den Bereich in `tr`. */
  replace(tr: Transaction): void;
}

/** Was gezogen wird: woher und welcher Inhalt landet. */
export interface Gezogen {
  quelle: Quelle;
  slice: Slice;
}

/** `block`: zwischen zwei Blöcken (Linie quer), `text`: an einer Textstelle (Linie wie eine Schreibmarke). */
export type AblageArt = 'block' | 'text';

export interface Ablage {
  pos: number;
  art: AblageArt;
}

/**
 * Listeneinträge: Ihr erster Textblock ist die Zeile des Eintrags selbst. Zeigt der Zeiger darauf, gilt der Eintrag
 * (davor, dahinter), nicht ein neuer Absatz im Eintrag. Dieselbe Liste nutzt der Griff (kein eigener Griff für die
 * Zeile eines Eintrags).
 */
export const LISTENEINTRAEGE: readonly string[] = ['listItem', 'taskItem'];

/**
 * Lässt sich der Block einzeln greifen (Griff, Finger)? Jeder Block, auch in Listen, Hinweisboxen, Aufklappern und
 * Spalten, und jeder Listeneintrag; nicht Teile eines Blocks (Titel und Inhalt eines Aufklappers, eine einzelne Spalte,
 * Zeilen und Zellen) und keine Blöcke in einer Tabelle: Die Tabelle hat dort eigene Griffe und zieht als Ganzes.
 * `ahnen`: die umgebenden Knoten ohne das Dokument.
 */
export function einzelnGreifbar(node: PmNode, ahnen: readonly PmNode[]): boolean {
  if (!node.type.isInGroup('block') && !LISTENEINTRAEGE.includes(node.type.name)) return false;
  return !ahnen.some((a) => a.type.spec.tableRole);
}

/** Inhalt aus ganzen Blöcken (Griff, Bild, abgesetzte Formel), nicht ein Stück Text oder ein Knoten im Text. */
export function istBlockInhalt(slice: Slice): boolean {
  if (slice.openStart !== 0 || slice.openEnd !== 0 || slice.content.childCount === 0) return false;
  let bloecke = true;
  slice.content.forEach((kind) => {
    if (!kind.isBlock) bloecke = false;
  });
  return bloecke;
}

/**
 * Inhalt, wie er an der Grenze `pos` (zwischen zwei Kindern desselben Knotens) stehen darf: unverändert oder in der
 * Hülle, die dort nötig ist (ein Absatz zwischen Listeneinträgen wird ein Listeneintrag); null, wenn er dort nicht passt.
 */
export function inhaltAn(doc: PmNode, pos: number, slice: Slice): Fragment | null {
  const $pos = doc.resolve(pos);
  const index = $pos.index();
  const eltern = $pos.parent;
  if (eltern.canReplace(index, index, slice.content)) return slice.content;
  if (slice.content.childCount !== 1) return null;
  const huelle = eltern.contentMatchAt(index).findWrapping(slice.content.firstChild!.type);
  if (!huelle?.length || !eltern.canReplaceWith(index, index, huelle[0])) return null;
  return huelle.reduceRight((inhalt, typ) => Fragment.from(typ.create(null, inhalt)), slice.content);
}

/** Inhalt aus lauter Listeneinträgen (Griff an einem Eintrag). */
function nurListeneintraege(slice: Slice): boolean {
  let eintraege = slice.content.childCount > 0;
  slice.content.forEach((kind) => {
    if (!LISTENEINTRAEGE.includes(kind.type.name)) eintraege = false;
  });
  return eintraege;
}

/**
 * Listeneinträge an einer Grenze neben einer Liste kämen in eine eigene Liste, die Markdown nur mit einem Trenner
 * (`<!-- -->`) von der Liste daneben scheiden kann. Nimmt die Liste davor (an ihrem Ende) oder danach (an ihrem
 * Anfang) sie auf, landen sie dort; die Linie steht dann unter dem letzten bzw. über dem ersten Eintrag.
 */
function inDieListeNebenan(doc: PmNode, grenze: number, slice: Slice): number {
  if (!nurListeneintraege(slice)) return grenze;
  const $grenze = doc.resolve(grenze);
  if ($grenze.parent.canReplace($grenze.index(), $grenze.index(), slice.content)) return grenze;
  const { nodeBefore: davor, nodeAfter: danach } = $grenze;
  if (davor?.type.isInGroup('list') && davor.canReplace(davor.childCount, davor.childCount, slice.content)) return grenze - 1;
  if (danach?.type.isInGroup('list') && danach.canReplace(0, 0, slice.content)) return grenze + 1;
  return grenze;
}

/**
 * Am Ende des Dokuments steht oft ein leerer Absatz zum Weiterschreiben (hinter Code, Tabelle, Bild). Was hinter ihm
 * abgelegt würde, kommt davor; sonst bliebe zwischen dem letzten Block und dem Abgelegten eine leere Zeile stehen. Gilt
 * auch für "Nach unten" im Blockmenü.
 */
export function amEnde(doc: PmNode, grenze: number): number {
  const letzter = doc.lastChild;
  return grenze === doc.content.size && letzter?.isTextblock && letzter.content.size === 0 ? grenze - letzter.nodeSize : grenze;
}

/**
 * Eine gegriffene Überschrift (Knotenauswahl) nimmt ihren Abschnitt mit (`abschnitt.ts`, wie Klappen ihn verbirgt),
 * auch zugeklappt, beim Verschieben wie beim Kopieren. Endet eine Auswahl ganzer Blöcke (mehrere am Griff) an einer
 * zugeklappten Überschrift, kommt deren verborgener Abschnitt ebenso mit: Nichts Verborgenes bleibt an der alten Stelle
 * zurück. Der leere Absatz zum Weiterschreiben am Ende des Dokuments bleibt stehen (`amEnde`). Ohne Abschnitt, bei
 * anderem Inhalt oder markiertem Text bleibt es bei `quelle` und `slice`.
 */
export function mitAbschnitt(state: EditorState, quelle: Quelle, slice: Slice): Gezogen {
  const { doc } = state;
  const ueberschrift = quelle instanceof NodeSelection ? quelle.from : zugeklappteAmEnde(state, quelle.to);
  const abschnitt = ueberschrift === null ? null : abschnittAn(doc, ueberschrift);
  if (!abschnitt || abschnitt.leer) return { quelle, slice };
  const von = quelle.from;
  const bis = amEnde(doc, abschnitt.bis);
  const bereich: Quelle = {
    from: von,
    to: bis,
    node: quelle.node,
    replace: (tr) => void tr.deleteRange(tr.mapping.map(von), tr.mapping.map(bis)),
  };
  return { quelle: bereich, slice: doc.slice(von, bis) };
}

/** Anfang der zugeklappten Überschrift, mit der eine Auswahl ganzer Blöcke bei `bis` endet; sonst null. */
function zugeklappteAmEnde(state: EditorState, bis: number): number | null {
  const $bis = state.doc.resolve(bis);
  const letzter = $bis.parent.isTextblock ? null : $bis.nodeBefore;
  return letzter && istZugeklappt(state, bis - letzter.nodeSize) ? bis - letzter.nodeSize : null;
}

/**
 * Stelle für ganze Blöcke aus den Treffern unter dem Zeiger (innerster zuerst): die erste Grenze, an die der Inhalt
 * passt; sonst die nächste passende Stelle nach der Regel von ProseMirror, null ohne jede.
 */
export function blockStelle(doc: PmNode, treffer: readonly BlockTreffer[], slice: Slice): number | null {
  let erste: number | null = null;
  for (const t of treffer) {
    const knoten = doc.nodeAt(t.pos);
    if (!knoten) continue;
    const grenze = amEnde(doc, t.vorher ? t.pos : (t.nach ?? t.pos + knoten.nodeSize));
    erste ??= grenze;
    if (inhaltAn(doc, grenze, slice)) return inDieListeNebenan(doc, grenze, slice);
  }
  return erste === null ? null : dropPoint(doc, erste, slice);
}

/**
 * Liegt `pos` mitten in einem Link, die Stelle an seinem näheren Rand: Abgelegtes teilt keinen Link in zwei (aus
 * `[[Alpha]]` würde sonst `[[Alpha|Al]]...[[Alpha|pha]]`).
 */
function nebenLink(doc: PmNode, pos: number): number {
  const $pos = doc.resolve(pos);
  if (!$pos.parent.inlineContent) return pos;
  const anfang = $pos.start();
  // Läufe gleicher Link-Marke nebeneinander; der Lauf, in dem `pos` liegt (nicht an seinem Rand).
  let lauf: { von: number; bis: number; marke: PmMarke } | null = null;
  let treffer: { von: number; bis: number } | null = null;
  $pos.parent.forEach((kind, abstand) => {
    const von = anfang + abstand;
    const bis = von + kind.nodeSize;
    const marke = kind.marks.find((m) => m.type.name === 'link');
    if (marke && lauf && lauf.bis === von && marke.eq(lauf.marke)) lauf.bis = bis;
    else lauf = marke ? { von, bis, marke } : null;
    if (lauf && lauf.von < pos && pos < lauf.bis) treffer = lauf;
  });
  const t = treffer as { von: number; bis: number } | null;
  return t ? (pos - t.von <= t.bis - pos ? t.von : t.bis) : pos;
}

/** Stelle für Inhalt im Text an der Textstelle unter dem Zeiger, nie mitten in einem Link. */
export function textStelle(doc: PmNode, pos: number, slice: Slice): number {
  return nebenLink(doc, dropPoint(doc, pos, slice) ?? pos);
}

/**
 * Fügt ganze Blöcke an der Grenze `pos` ein, in der Hülle, die dort nötig ist (`inhaltAn`); passen sie dort nicht,
 * setzt ProseMirror sie an die nächste mögliche Stelle. Für alles, was an einer Ablagelinie quer landet: gezogene
 * Blöcke und Dateien von außen (Medien).
 */
export function bloeckeEinfuegen(tr: Transaction, pos: number, slice: Slice): Transaction {
  const bloecke = inhaltAn(tr.doc, pos, slice);
  return bloecke ? tr.insert(pos, bloecke) : tr.replace(pos, pos, slice);
}

/** Ablegen an der Stelle änderte nichts: Sie liegt im gezogenen Inhalt selbst oder direkt an seinem Rand. */
export function bleibtStehen(ablage: Ablage, quelle: Quelle | null, kopieren = false): boolean {
  return !!quelle && !kopieren && ablage.pos >= quelle.from && ablage.pos <= quelle.to;
}

/**
 * Verschiebt (oder kopiert) `slice` aus `quelle` an die Ablage, als ein einziger Schritt für Rückgängig. Danach ist der
 * abgelegte Inhalt ausgewählt: der gegriffene Knoten (bei einem Abschnitt seine Überschrift) bzw. ein einzelner Knoten
 * als Knoten, sonst als Text. Null, wenn sich nichts ändert.
 */
export function verschiebung(
  state: EditorState,
  quelle: Quelle | null,
  slice: Slice,
  ablage: Ablage,
  kopieren = false,
): Transaction | null {
  if (bleibtStehen(ablage, quelle, kopieren)) return null;
  const tr = closeHistory(state.tr);
  if (quelle && !kopieren) quelle.replace(tr);
  const pos = tr.mapping.map(ablage.pos);
  const einzeln = slice.openStart === 0 && slice.openEnd === 0 && slice.content.childCount === 1 ? slice.content.firstChild : null;
  const vorher = tr.doc;
  if (ablage.art === 'block') bloeckeEinfuegen(tr, pos, slice);
  else if (einzeln) tr.replaceRangeWith(pos, pos, einzeln);
  else tr.replaceRange(pos, pos, slice);
  // Nichts eingefügt, oder alles steht wie vorher (die Regel von ProseMirror fand nur die alte Stelle).
  if (tr.doc.eq(vorher) || tr.doc.eq(state.doc)) return null;
  const $pos = tr.doc.resolve(pos);
  const gegriffen = quelle?.node ?? einzeln;
  if (gegriffen && NodeSelection.isSelectable(gegriffen) && $pos.nodeAfter?.sameMarkup(gegriffen)) {
    tr.setSelection(NodeSelection.create(tr.doc, pos));
  } else {
    let ende = pos;
    tr.mapping.maps[tr.mapping.maps.length - 1].forEach((_von, _bis, _neuVon, neuBis) => (ende = neuBis));
    tr.setSelection(TextSelection.between($pos, tr.doc.resolve(ende)));
  }
  return tr.setMeta('uiEvent', 'drop');
}
