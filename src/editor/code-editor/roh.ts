/**
 * Rohblock im Code-Editor: Hervorhebung als Markdown, HTML darin als HTML, so wie die Datei den Block liest
 * (eine HTML-Zeile beginnt einen HTML-Block, eine Leerzeile beendet ihn). Ohne Vorschläge, ohne selbst geschlossene
 * Tags und ohne eigene Tasten für Listen: Der Rohblock bleibt Zeichen für Zeichen, wie er geschrieben wird.
 */
import { html } from '@codemirror/lang-html';
import { markdown } from '@codemirror/lang-markdown';
import { LanguageSupport } from '@codemirror/language';
import type { CodeSprache } from './editor';

/** Nur die Sprache HTML, ohne ihre Hilfen (Vorschläge, schließende Tags). */
const htmlOhneHilfen = new LanguageSupport(html({ matchClosingTags: false, autoCloseTags: false }).language);

export const ROH_SPRACHE: CodeSprache = {
  erweiterungen: markdown({ htmlTagLanguage: htmlOhneHilfen, completeHTMLTags: false, addKeymap: false, pasteURLAsLink: false }),
};
