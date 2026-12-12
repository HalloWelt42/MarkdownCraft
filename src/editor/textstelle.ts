/**
 * Was an einer Stelle des Dokuments stehen darf. Manche Behälter fassen genau einen Absatz, etwa eine
 * Tabellenzelle (GFM): Dort gehen nur Inhalte im Text (Formel, Bild im Text, Emoji, Datum, Status), keine Blöcke.
 * Maßgeblich ist allein das Schema, nicht der Name des Behälters.
 */
import { Fragment, Slice, type Node as PmNode, type ResolvedPos, type Schema } from '@tiptap/pm/model';

/** Fasst der Behälter um den Textblock an `$pos` nur diesen einen Absatz? */
export function nurTextAn($pos: ResolvedPos): boolean {
  if ($pos.depth < 1 || !$pos.parent.isTextblock) return false;
  const behaelter = $pos.node($pos.depth - 1);
  const absatz = $pos.parent.type.schema.nodes.paragraph;
  if (!absatz) return false;
  const zwei = Fragment.from([absatz.create(), absatz.create()]);
  return !behaelter.type.validContent(zwei);
}

/** Steckt in den Blöcken eine Tabelle, ihre Zeilen oder Zellen? Die setzen die Tabellenbefehle selbst ein. */
function hatTabellenteile(inhalt: Fragment): boolean {
  let gefunden = false;
  inhalt.forEach((k) => (gefunden ||= !!k.type.spec.tableRole));
  return gefunden;
}

/**
 * Eingefügte oder abgelegte Blöcke als Text eines Absatzes: Textblöcke werden durch Zeilenumbrüche verbunden, ihr
 * Inhalt (Text, Auszeichnung, Formeln, Bilder im Text) bleibt. Für Stellen, die nur einen Absatz fassen; sonst teilte
 * das Einfügen den Behälter (eine Liste in einer Zelle zerschnitte die Tabelle). Text und ein einzelner Absatz bleiben
 * unverändert, ebenso Tabellenteile.
 */
export function alsTextEinfuegen(slice: Slice, schema: Schema): Slice {
  const { content } = slice;
  const erstes = content.firstChild;
  if (!erstes || erstes.isInline || hatTabellenteile(content)) return slice;
  if (content.childCount === 1 && erstes.type === schema.nodes.paragraph) return slice;
  const umbruch = schema.nodes.hardBreak;
  const teile: PmNode[] = [];
  content.descendants((k) => {
    if (!k.isTextblock) return true;
    if (teile.length && umbruch) teile.push(umbruch.create());
    k.content.forEach((kind) => teile.push(kind));
    return false;
  });
  return new Slice(Fragment.from(schema.nodes.paragraph.create(null, teile)), 1, 1);
}
