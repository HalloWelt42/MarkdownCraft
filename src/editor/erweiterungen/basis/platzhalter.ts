/**
 * Platzhalter: "Tippe / für Befehle" im aktuellen leeren Absatz der obersten Ebene (die Einschränkung auf
 * die oberste Ebene setzt `inhalt.css`), ein eigener Text für die ganz leere Seite und für den Titel
 * eines Aufklappers.
 */
import Placeholder from '@tiptap/extension-placeholder';
import { TEXTE_EDITOR_BASIS as T } from '../../../texte/editor-basis';
import { BASIS_KNOTEN } from './knotennamen';

export const Platzhalter = Placeholder.configure({
  showOnlyCurrent: true,
  showOnlyWhenEditable: true,
  includeChildren: false,
  emptyEditorClass: 'kt-seite-leer',
  emptyNodeClass: 'kt-leer',
  placeholder: ({ editor, node }) => {
    if (editor.isEmpty) return T.platzhalter.leereSeite;
    if (node.type.name === BASIS_KNOTEN.aufklapperTitel) return T.platzhalter.aufklapperTitel;
    return node.type.name === 'paragraph' ? T.platzhalter.absatz : '';
  },
});
