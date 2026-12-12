/**
 * Vorspann der Datei im Dokument: ein Attribut des Wurzelknotens, das die Markdown-Brücke beim Laden mit dem
 * wörtlichen Vorspann füllt und beim Schreiben ausgibt. Eine Änderung daran (Eigenschaften, Schlagwörter, Symbol) ist
 * so ein Schritt im Verlauf wie eine Änderung am Text, Rückgängig nimmt sie zurück. Gezeigt wird das Attribut nicht.
 */
import { Extension } from '@tiptap/core';
import { VORSPANN_ATTRIBUT } from '../../../markdown/vorspann';

export const Vorspann = Extension.create({
  name: 'ktVorspann',
  addGlobalAttributes() {
    return [{ types: ['doc'], attributes: { [VORSPANN_ATTRIBUT]: { default: '', rendered: false } } }];
  },
});
