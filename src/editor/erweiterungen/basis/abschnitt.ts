/**
 * Abschnitt einer Überschrift: die Geschwister im selben Container nach der Überschrift bis zur
 * nächsten gleich hohen oder höheren Überschrift; ein Aufklapper mit Überschrift als Titel zählt wie eine Überschrift.
 * Eine Stelle für alle, die Abschnitte kennen: Klappen verbirgt ihn, Ziehen nimmt ihn mit, "Nach oben" und "Nach unten"
 * rücken ihn an der nächsten Überschrift gleicher oder höherer Ebene vorbei (`abschnittsSchritt`).
 */
import type { Node as PMKnoten } from '@tiptap/pm/model';
import { BASIS_KNOTEN as KNOTEN } from './knotennamen';

/** Beendet `kind` den Abschnitt einer Überschrift der Ebene `ebene`? */
function beendetAbschnitt(kind: PMKnoten, ebene: number): boolean {
  if (kind.type.name === KNOTEN.ueberschrift) return (kind.attrs.level as number) <= ebene;
  if (kind.type.name !== KNOTEN.aufklapper) return false;
  const titelEbene = kind.firstChild?.attrs.ebene as number | null | undefined;
  return !!titelEbene && titelEbene <= ebene;
}

/**
 * Leere Absätze (etwa der Platz zum Weiterschreiben am Ende) schreibt die Datei nicht; ein Abschnitt nur aus
 * ihnen ist in der Datei keiner.
 */
function leererAbsatz(kind: PMKnoten): boolean {
  return kind.type.name === KNOTEN.absatz && kind.content.size === 0;
}

/** Kinder des Abschnitts der Überschrift, die als `index`-tes Kind von `eltern` steht. */
function* kinderDesAbschnitts(eltern: PMKnoten, index: number): Generator<PMKnoten> {
  const ebene = eltern.child(index).attrs.level as number;
  for (let i = index + 1; i < eltern.childCount; i++) {
    const kind = eltern.child(i);
    if (beendetAbschnitt(kind, ebene)) return;
    yield kind;
  }
}

export interface Abschnitt {
  /** Ende der Überschrift, zugleich Anfang des Abschnitts. */
  von: number;
  /** Ende des Abschnitts (Anfang der nächsten gleich hohen oder höheren Überschrift bzw. Ende des Containers). */
  bis: number;
  /** Hält der Abschnitt nur leere Absätze? Dann gibt es nichts zu klappen und nichts mitzunehmen. */
  leer: boolean;
}

/** Abschnitt der Überschrift, die als `index`-tes Kind von `eltern` an `pos` steht. */
export function abschnittIn(eltern: PMKnoten, index: number, pos: number): Abschnitt {
  const von = pos + eltern.child(index).nodeSize;
  let bis = von;
  let leer = true;
  for (const kind of kinderDesAbschnitts(eltern, index)) {
    if (!leererAbsatz(kind)) leer = false;
    bis += kind.nodeSize;
  }
  return { von, bis, leer };
}

/** Abschnitt der Überschrift an `pos`; null, wenn dort keine Überschrift beginnt. */
export function abschnittAn(doc: PMKnoten, pos: number): Abschnitt | null {
  if (doc.nodeAt(pos)?.type.name !== KNOTEN.ueberschrift) return null;
  const $pos = doc.resolve(pos);
  return abschnittIn($pos.parent, $pos.index(), pos);
}

/**
 * Nächste Stelle, an der ein Abschnitt der Ebene `ebene` endet, hinter dem `index`-ten Kind von `eltern` (das an `pos`
 * beginnt): Index und Anfang der nächsten gleich hohen oder höheren Überschrift, sonst Anzahl der Kinder und Ende des
 * Containers.
 */
function naechsteGrenze(eltern: PMKnoten, index: number, pos: number, ebene: number): { index: number; pos: number } {
  let i = index;
  let stelle = pos;
  do {
    stelle += eltern.child(i).nodeSize;
    i++;
  } while (i < eltern.childCount && !beendetAbschnitt(eltern.child(i), ebene));
  return { index: i, pos: stelle };
}

/**
 * Stelle, an die die Überschrift an `pos` mit ihrem Abschnitt bei einem Schritt nach oben (-1) bzw. nach unten (1) rückt
 * ("Nach oben", "Nach unten" im Blockmenü): an der nächsten Überschrift gleicher oder höherer Ebene vorbei,
 * nie in den Abschnitt des Nachbarn hinein. Nach unten hinter den Nachbarn und alles, was ihm bis zur nächsten solchen
 * Überschrift folgt (sonst ans Ende des Containers), nach oben vor die vorige solche Überschrift. Ein Schritt hin und
 * einer zurück stellen die alte Folge wieder her. Text vor der ersten Überschrift überspringt kein Schritt, er gehörte
 * danach zum Abschnitt. Null ohne Überschrift an `pos` oder ohne Nachbarn in dieser Richtung.
 */
export function abschnittsSchritt(doc: PMKnoten, pos: number, richtung: -1 | 1): number | null {
  const ueberschrift = doc.nodeAt(pos);
  if (ueberschrift?.type.name !== KNOTEN.ueberschrift) return null;
  const $pos = doc.resolve(pos);
  const eltern = $pos.parent;
  const ebene = ueberschrift.attrs.level as number;
  if (richtung < 0) {
    let stelle = pos;
    for (let i = $pos.index() - 1; i >= 0; i--) {
      stelle -= eltern.child(i).nodeSize;
      if (beendetAbschnitt(eltern.child(i), ebene)) return stelle;
    }
    return null;
  }
  const eigenes = naechsteGrenze(eltern, $pos.index(), pos, ebene);
  if (eigenes.index >= eltern.childCount) return null;
  return naechsteGrenze(eltern, eigenes.index, eigenes.pos, ebene).pos;
}

/**
 * Die Überschrift an `pos` und die Blöcke ihres Abschnitts, die die Datei schreibt (ohne leere Absätze), als Knoten.
 * Gleiche Knoten in gleicher Folge heißen: derselbe Abschnitt, auch an anderer Stelle. Leer ohne Überschrift.
 */
export function abschnittsKnoten(doc: PMKnoten, pos: number): PMKnoten[] {
  const ueberschrift = doc.nodeAt(pos);
  if (ueberschrift?.type.name !== KNOTEN.ueberschrift) return [];
  const $pos = doc.resolve(pos);
  return [ueberschrift, ...[...kinderDesAbschnitts($pos.parent, $pos.index())].filter((k) => !leererAbsatz(k))];
}
