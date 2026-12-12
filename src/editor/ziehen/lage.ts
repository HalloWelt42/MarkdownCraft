/**
 * Lage beim Ziehen: welche Blöcke unter dem Zeiger liegen, die Ablage für einen gezogenen Inhalt
 * und die Linie, die sie zeigt. Die Regeln selbst stehen in `ablage.ts`; hier wird nur gemessen.
 */
import type { Node as PmNode, ResolvedPos, Slice } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';
import {
  LISTENEINTRAEGE, blockStelle, bleibtStehen, einzelnGreifbar, istBlockInhalt, textStelle, type Ablage, type BlockTreffer, type Quelle,
} from './ablage';

export interface Punkt {
  x: number;
  y: number;
}

/** Rechteck im Fenster (Linie der Ablage). */
export interface Rechteck {
  x: number;
  y: number;
  breite: number;
  hoehe: number;
}

/** Stärke der Ablagelinie in Pixeln. */
export const LINIE_DICKE = 2;

interface Kind {
  pos: number;
  node: PmNode;
  r: DOMRect;
}

function rahmenVon(view: EditorView, pos: number): DOMRect | null {
  const dom = view.nodeDOM(pos);
  if (!(dom instanceof HTMLElement)) return null;
  const r = dom.getBoundingClientRect();
  return r.width > 0 || r.height > 0 ? r : null;
}

/** Sichtbare Kinder eines Knotens mit Rahmen (zugeklappte und verborgene fehlen). */
function kinder(view: EditorView, eltern: PmNode, anfang: number): Kind[] {
  const liste: Kind[] = [];
  eltern.forEach((node, versatz) => {
    if (!node.isBlock) return;
    const r = rahmenVon(view, anfang + versatz);
    if (r) liste.push({ pos: anfang + versatz, node, r });
  });
  return liste;
}

/** Stehen die Kinder nebeneinander (Spalten, Zellen einer Zeile) statt untereinander? */
function nebeneinander(liste: readonly Kind[]): boolean {
  if (liste.length < 2) return false;
  const [a, b] = liste;
  return b.r.left >= a.r.right - 1 && b.r.top < a.r.bottom - 1;
}

function enthaelt(r: DOMRect, p: Punkt): boolean {
  return p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;
}

function abstand(r: DOMRect, p: Punkt, quer: boolean): number {
  const [von, bis, wert] = quer ? [r.left, r.right, p.x] : [r.top, r.bottom, p.y];
  return wert < von ? von - wert : wert > bis ? wert - bis : 0;
}

/** Knoten mit Blöcken als Kindern, in die der Zeiger hineinreicht (Liste, Hinweisbox, Aufklapper, Spalte, Zelle). */
function istBehaelter(node: PmNode): boolean {
  return !node.isTextblock && !node.isAtom && node.childCount > 0 && node.firstChild!.isBlock;
}

/**
 * Blöcke unter dem Punkt vom innersten zum äußersten. Liegt der Punkt zwischen zwei Blöcken (Abstand, Rand, über dem
 * ersten oder unter dem letzten), gilt der nächstgelegene. Die Zeile eines Listeneintrags steht für den Eintrag.
 * Hinter einem Block heißt hinter allem Verborgenen bis zum nächsten sichtbaren (`nach`): Was hinter einer zugeklappten
 * Überschrift landet, kommt hinter ihren Abschnitt, nicht unsichtbar hinein.
 */
export function blockTreffer(view: EditorView, punkt: Punkt): BlockTreffer[] {
  const pfad: BlockTreffer[] = [];
  let eltern: PmNode = view.state.doc;
  let anfang = 0;
  for (;;) {
    const liste = kinder(view, eltern, anfang);
    if (liste.length === 0) break;
    const quer = nebeneinander(liste);
    const drin = liste.find((k) => enthaelt(k.r, punkt));
    const kind = drin ?? liste.reduce((a, b) => (abstand(b.r, punkt, quer) < abstand(a.r, punkt, quer) ? b : a));
    const vorher = quer ? punkt.x < kind.r.left + kind.r.width / 2 : punkt.y < kind.r.top + kind.r.height / 2;
    const nach = liste[liste.indexOf(kind) + 1]?.pos ?? anfang + eltern.content.size;
    const zeileEinesEintrags = LISTENEINTRAEGE.includes(eltern.type.name) && kind.pos === anfang;
    if (!zeileEinesEintrags) pfad.unshift({ pos: kind.pos, vorher, nach });
    else if (pfad.length) pfad[0] = { ...pfad[0], vorher };
    if (!drin || !istBehaelter(kind.node)) break;
    eltern = kind.node;
    anfang = kind.pos + 1;
  }
  return pfad;
}

/**
 * Innerster einzeln greifbarer Block am Punkt (Finger auf einem Block ohne Text); links neben dem Text zählt nur die
 * Höhe (Finger auf dem Rand).
 */
export function ziehbarerBlock(view: EditorView, punkt: Punkt): { pos: number; node: PmNode } | null {
  const r = view.dom.getBoundingClientRect();
  const { doc } = view.state;
  for (const t of blockTreffer(view, { x: Math.max(punkt.x, r.left + 1), y: punkt.y })) {
    const node = doc.nodeAt(t.pos);
    const $pos = doc.resolve(t.pos);
    const ahnen = Array.from({ length: $pos.depth }, (_, i) => $pos.node(i + 1));
    if (node && einzelnGreifbar(node, ahnen)) return { pos: t.pos, node };
  }
  return null;
}

/** Über dem ersten Block gilt der Anfang des Dokuments, unter dem letzten sein Ende (nicht das Innere eines Behälters). */
function amRandDesDokuments(view: EditorView, punkt: Punkt): BlockTreffer[] | null {
  const { doc } = view.state;
  const r = view.dom.getBoundingClientRect();
  if (doc.childCount === 0) return null;
  if (punkt.y < r.top) return [{ pos: 0, vorher: true }];
  if (punkt.y > r.bottom) return [{ pos: doc.content.size - doc.lastChild!.nodeSize, vorher: false }];
  return null;
}

/** Wo `slice` beim Punkt landet, oder null (kein Ort, oder Ablegen änderte nichts). */
export function ablageBestimmen(view: EditorView, punkt: Punkt, slice: Slice, quelle: Quelle | null, kopieren = false): Ablage | null {
  const { doc } = view.state;
  let ablage: Ablage | null = null;
  if (istBlockInhalt(slice)) {
    const pos = blockStelle(doc, amRandDesDokuments(view, punkt) ?? blockTreffer(view, punkt), slice);
    ablage = pos === null ? null : { pos, art: 'block' };
  } else {
    const treffer = view.posAtCoords({ left: punkt.x, top: punkt.y });
    ablage = treffer ? { pos: textStelle(doc, treffer.pos, slice), art: 'text' } : null;
  }
  return ablage && !bleibtStehen(ablage, quelle, kopieren) ? ablage : null;
}

/**
 * Rahmen des nächsten sichtbaren Geschwisters vor (`richtung` -1) bzw. hinter (1) einer Grenze zwischen Blöcken;
 * Verborgenes dazwischen (ein zugeklappter Abschnitt) zählt nicht.
 */
function sichtbarerNachbar(view: EditorView, $pos: ResolvedPos, richtung: -1 | 1): DOMRect | null {
  const eltern = $pos.parent;
  let pos = $pos.pos;
  for (let i = richtung < 0 ? $pos.index() - 1 : $pos.index(); i >= 0 && i < eltern.childCount; i += richtung) {
    const groesse = eltern.child(i).nodeSize;
    if (richtung < 0) pos -= groesse;
    const r = rahmenVon(view, pos);
    if (r) return r;
    if (richtung > 0) pos += groesse;
  }
  return null;
}

/** Linie der Ablage: quer zwischen zwei Blöcken (senkrecht zwischen Spalten), an einer Textstelle wie die Schreibmarke. */
export function linieFuer(view: EditorView, ablage: Ablage): Rechteck | null {
  const d = LINIE_DICKE;
  // Eine Textstelle zwischen zwei Blöcken (über einem Codeblock, einer Formel, einem Bild) hat keine Zeilenhöhe: Dort
  // steht die Linie quer wie zwischen Blöcken, abgelegt wird weiter als Text (in einem neuen Absatz).
  if (ablage.art === 'text' && view.state.doc.resolve(ablage.pos).parent.inlineContent) {
    try {
      const k = view.coordsAtPos(ablage.pos);
      return { x: k.left - d / 2, y: k.top, breite: d, hoehe: k.bottom - k.top };
    } catch {
      return null;
    }
  }
  const $pos = view.state.doc.resolve(ablage.pos);
  const davor = sichtbarerNachbar(view, $pos, -1);
  const danach = sichtbarerNachbar(view, $pos, 1);
  if (davor && danach && danach.left >= davor.right - 1 && danach.top < davor.bottom - 1) {
    const x = (davor.right + danach.left) / 2 - d / 2;
    return { x, y: Math.min(davor.top, danach.top), breite: d, hoehe: Math.max(davor.bottom, danach.bottom) - Math.min(davor.top, danach.top) };
  }
  const nachbarn = [davor, danach].filter((r): r is DOMRect => r !== null);
  if (nachbarn.length === 0) {
    const eltern = $pos.depth > 0 ? rahmenVon(view, $pos.before()) : view.dom.getBoundingClientRect();
    return eltern ? { x: eltern.left, y: eltern.top + eltern.height / 2 - d / 2, breite: eltern.width, hoehe: d } : null;
  }
  const links = Math.min(...nachbarn.map((r) => r.left));
  const rechts = Math.max(...nachbarn.map((r) => r.right));
  const y = davor && danach ? (davor.bottom + danach.top) / 2 : danach ? danach.top - d : davor!.bottom + d;
  return { x: links, y: y - d / 2, breite: rechts - links, hoehe: d };
}
