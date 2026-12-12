/**
 * Umzug ganzer Knoten: Ziehen, "Nach oben" und "Nach unten" und Rückgängig davon räumen Blöcke an einer
 * Stelle und setzen dieselben Knoten an einer anderen ein. Die Abbildung der Änderung kennt sie danach nur als gelöscht;
 * hier findet sich ein solcher Knoten wieder, damit Zustand an ihm mitzieht (Klappen, Stellen der Kommentare).
 */
import type { Transaction } from '@tiptap/pm/state';

/**
 * Neue Stelle des Knotens, der vor `tr` an `pos` stand, wenn er mit `tr` als Ganzes umgezogen ist: derselbe Knoten,
 * nicht nur ein gleicher. Eine Kopie beim Ziehen teilt ihre Knoten mit dem Original; wo eine solche Kopie schon stand
 * und stehen bleibt, ist er nicht hingezogen. Null, wenn er nirgends neu steht.
 */
export function umgezogeneStelle(tr: Transaction, pos: number): number | null {
  const knoten = tr.before.nodeAt(pos);
  if (!knoten) return null;
  const geblieben = new Set<number>();
  tr.before.descendants((k, p) => {
    if (k === knoten && p !== pos) {
      const abgebildet = tr.mapping.mapResult(p, 1);
      if (!abgebildet.deleted) geblieben.add(abgebildet.pos);
    }
    return !k.isTextblock;
  });
  let ziel: number | null = null;
  tr.doc.descendants((k, p) => {
    if (ziel === null && k === knoten && !geblieben.has(p)) ziel = p;
    return ziel === null && !k.isTextblock;
  });
  return ziel;
}
