/**
 * Grundlage des Absatzes von MarkdownCraft: Text, der mit einem Blockzeichen beginnt (`# x`, `- x`, `1. x`,
 * `---`, vier Leerzeichen), auch nach einem Zeilenumbruch, wird so geschrieben, dass er beim nächsten Laden derselbe
 * Absatz ist (src/markdown/maskierung.ts, `absatzMaskieren`). So entsteht kein anderer Block, wenn eine Eingaberegel
 * rückgängig gemacht oder Text eingefügt wurde. Darauf bauen Verzeichnis (`[TOC]`), Linkvorschau und Ausrichtung auf.
 *
 * Ausgenommen ist der Absatz einer Tabellenzelle: Die Tabelle schreibt ihn als Zelle einer Zeile
 * (bloecke/tabelle/markdown.ts, `zellText`), dort bedeuten Blockzeichen nichts, und Umbrüche werden `<br>`.
 */
import Paragraph from '@tiptap/extension-paragraph';
import { absatzMaskieren } from '../../../markdown/maskierung';

/** Elternknoten, als den Tiptap beim Schreiben einer Zelle die Tabelle nennt: Sie schreibt ihre Zellen selbst. */
const TABELLE = 'table';

export const Grundabsatz = Paragraph.extend({
  renderMarkdown(node, helpers, kontext) {
    const markdown = this.parent?.(node, helpers, kontext) ?? '';
    return kontext?.parentType === TABELLE ? markdown : absatzMaskieren(markdown);
  },
});
