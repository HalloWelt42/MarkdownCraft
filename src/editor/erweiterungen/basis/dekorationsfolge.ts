/**
 * Dekorationen einem geänderten Dokument nachführen, statt sie bei jeder Taste für das ganze Dokument neu zu
 * bauen: `DecorationSet.create` vergleicht jeden Block mit jeder Dekoration, in langen Texten kostete das je Zeichen
 * Zehntelsekunden. Neu entsteht nur, was in den geänderten Blöcken der obersten Ebene steht; davor bleibt alles, dahinter
 * rückt es mit.
 *
 * Verglichen werden die Knoten selbst (ProseMirror teilt unveränderte), nicht die Schritte: So zählen auch Änderungen
 * ohne Verschiebung (Auszeichnung, Attribut), und ein ersetztes Dokument mit gleichen Blöcken bleibt billig.
 */
import type { Node as PMKnoten } from '@tiptap/pm/model';
import { Mapping, StepMap } from '@tiptap/pm/transform';
import type { Decoration, DecorationSet } from '@tiptap/pm/view';

/** Geänderte Blöcke der obersten Ebene: [von, bisAlt) im alten, [von, bisNeu) im neuen Dokument. */
export interface GeaenderteBloecke {
  von: number;
  bisAlt: number;
  bisNeu: number;
}

export function geaenderteBloecke(alt: PMKnoten, neu: PMKnoten): GeaenderteBloecke {
  const a = alt.content.content;
  const n = neu.content.content;
  const kuerzer = Math.min(a.length, n.length);
  let vorn = 0;
  let von = 0;
  while (vorn < kuerzer && a[vorn] === n[vorn]) von += a[vorn++].nodeSize;
  let hinten = 0;
  let gleich = 0;
  while (hinten < kuerzer - vorn && a[a.length - 1 - hinten] === n[n.length - 1 - hinten]) gleich += a[a.length - 1 - hinten++].nodeSize;
  return { von, bisAlt: alt.content.size - gleich, bisNeu: neu.content.size - gleich };
}

/** Ruft `f` für jeden Knoten in den Blöcken [von, bis) der obersten Ebene, wie `descendants` mit Stellen im Dokument. */
export function knotenInBloecken(doc: PMKnoten, von: number, bis: number, f: (knoten: PMKnoten, pos: number) => boolean | void): void {
  if (von < bis) doc.nodesBetween(von, bis, (knoten, pos) => f(knoten, pos));
}

/**
 * `menge` des alten Dokuments für `neu`; `bauen` liefert die Dekorationen der geänderten Blöcke. Voraussetzung: Was eine
 * Dekoration zeigt, hängt nur an ihrem Block. Hängt es an mehr (Nummern, Klappzustand), prüft das der Aufrufer vorher.
 */
export function dekorationenNachfuehren(menge: DecorationSet, neu: PMKnoten, b: GeaenderteBloecke, bauen: (von: number, bis: number) => Decoration[]): DecorationSet {
  const { von, bisAlt, bisNeu } = b;
  // Erst weg, was in den geänderten Blöcken steht: Eine Dekoration am Rand gehört zu dem Block, in dem sie beginnt.
  const alte = menge.find(von, bisAlt).filter((d) => d.from >= von && d.to <= bisAlt && !(d.from === d.to && (d.from === von || d.from === bisAlt)));
  const bereinigt = alte.length ? menge.remove(alte) : menge;
  const gerueckt = bereinigt.map(new Mapping([new StepMap([von, bisAlt - von, bisNeu - von])]), neu);
  const frisch = bauen(von, bisNeu);
  return frisch.length ? gerueckt.add(neu, frisch) : gerueckt;
}
