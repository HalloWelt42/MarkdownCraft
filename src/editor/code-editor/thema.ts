/**
 * Aussehen des Code-Editors: Hervorhebung in den Farben der Codeblöcke (dieselben Variablen `--kt-syn-*` wie die
 * Hervorhebung in bloecke.css, also in jedem Farbschema hell und dunkel passend) und ein Thema aus den Flächen der App.
 * Markdown im Rohblock färbt wie die Quelltextansicht der Seite: Links in der Akzentfarbe, Zitate gedimmt.
 */
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import type { Extension } from '@codemirror/state';
import { tags as t } from '@lezer/highlight';

/** Gleiche Zuordnung wie die Klassen der Codeblöcke: Tag- und Attributnamen wie `.hljs-name`, `.hljs-attr` usw. */
const hervorhebung = HighlightStyle.define([
  { tag: [t.comment, t.lineComment, t.blockComment], color: 'var(--kt-syn-kommentar)', fontStyle: 'italic' },
  { tag: [t.keyword, t.controlKeyword, t.definitionKeyword, t.moduleKeyword, t.bool, t.null], color: 'var(--kt-syn-schluessel)' },
  { tag: [t.string, t.special(t.string), t.regexp, t.inserted, t.content], color: 'var(--kt-syn-zeichenkette)' },
  { tag: [t.number, t.integer, t.float, t.color, t.unit], color: 'var(--kt-syn-zahl)' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.heading, t.labelName], color: 'var(--kt-syn-funktion)' },
  { tag: [t.typeName, t.className, t.namespace, t.atom], color: 'var(--kt-syn-typ)' },
  { tag: [t.variableName, t.definition(t.variableName)], color: 'var(--kt-syn-variable)' },
  { tag: [t.tagName, t.attributeName, t.propertyName], color: 'var(--kt-syn-attribut)' },
  { tag: [t.operator, t.punctuation, t.separator, t.derefOperator], color: 'var(--kt-syn-operator)' },
  { tag: [t.meta, t.angleBracket, t.processingInstruction, t.documentMeta, t.link, t.character], color: 'var(--kt-syn-meta)' },
  { tag: t.attributeValue, color: 'var(--kt-syn-zeichenkette)' },
  { tag: t.invalid, color: 'var(--kt-gefahr)' },
  { tag: t.deleted, color: 'var(--kt-gefahr)' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strong, fontWeight: '600' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: t.url, color: 'var(--kt-akzent)' },
  { tag: t.monospace, color: 'var(--kt-syn-zeichenkette)' },
  { tag: t.quote, color: 'var(--kt-text-gedimmt)' },
]);

const thema = EditorView.theme({
  // Auf Berührungsgeräten mindestens 16 px, sonst vergrößert Safari beim Tippen die ganze Seite.
  '&': {
    color: 'var(--kt-text)', backgroundColor: 'var(--kt-flaeche-eingabe)', borderRadius: '4px',
    fontSize: 'max(0.85rem, var(--kt-eingabe-mindestschrift))', minHeight: '12rem', maxHeight: 'min(70vh, 40rem)',
  },
  // Als Feld (Formelfeld, Rohblock): so hoch wie der Text, ab etwa zehn Zeilen rollt er.
  '&.kt-code-feld': { minHeight: '0', maxHeight: 'min(40vh, 16rem)' },
  '&.cm-focused': { outline: 'none', backgroundColor: 'var(--kt-flaeche-inhalt)' },
  '.cm-placeholder': { color: 'var(--kt-platzhalter)' },
  '.cm-scroller': { fontFamily: 'var(--kt-schrift-code)', lineHeight: '1.55', overflow: 'auto' },
  '.cm-content': { padding: 'var(--kt-abstand-2) 0', caretColor: 'var(--kt-text)', tabSize: '2' },
  '.cm-line': { padding: '0 var(--kt-abstand-3) 0 var(--kt-abstand-2)' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--kt-text)' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection': {
    backgroundColor: 'var(--kt-textauswahl)',
  },
  '.cm-gutters': {
    backgroundColor: 'transparent', color: 'var(--kt-text-gedimmt)', border: 'none', borderRadius: '4px 0 0 4px',
    fontVariantNumeric: 'tabular-nums',
  },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 var(--kt-abstand-1) 0 var(--kt-abstand-2)', minWidth: '2ch' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--kt-text)' },
  '&.cm-focused .cm-activeLine': { backgroundColor: 'var(--kt-flaeche-hover)' },
  '.cm-activeLine': { backgroundColor: 'transparent' },
  '&.cm-focused .cm-matchingBracket': { backgroundColor: 'var(--kt-akzent-flaeche)', color: 'inherit' },
  '&.cm-focused .cm-nonmatchingBracket': { backgroundColor: 'var(--kt-gefahr-flaeche)', color: 'inherit' },
  '.cm-lintRange-error': { backgroundImage: 'none', textDecoration: 'underline wavy var(--kt-gefahr)', textUnderlineOffset: '3px' },
  '.cm-lintRange-warning, .cm-lintRange-info': {
    backgroundImage: 'none', textDecoration: 'underline wavy var(--kt-warnung)', textUnderlineOffset: '3px',
  },
  '.cm-lint-marker': { width: '0.8em', height: '0.8em' },
  '.cm-tooltip': {
    border: '1px solid var(--kt-linie)', borderRadius: '4px', backgroundColor: 'var(--kt-flaeche-schwebend)', color: 'var(--kt-text)',
    fontFamily: 'var(--kt-schrift-ui)', boxShadow: 'var(--kt-schatten)',
  },
  '.cm-tooltip-lint': { padding: '0' },
  '.cm-diagnostic': { padding: 'var(--kt-abstand-1) var(--kt-abstand-2)', fontSize: '0.85rem' },
  '.cm-diagnostic-error': { borderLeft: '3px solid var(--kt-gefahr)' },
  '.cm-diagnostic-warning, .cm-diagnostic-info': { borderLeft: '3px solid var(--kt-warnung)' },
  // Vorschläge: groß genug für den Finger (auf Berührungsgeräten ist --kt-tippziel 44 px).
  '.cm-tooltip.cm-tooltip-autocomplete > ul': {
    fontFamily: 'var(--kt-schrift-code)', fontSize: 'max(0.85rem, var(--kt-eingabe-mindestschrift))',
    maxHeight: 'min(16rem, 40vh)', minWidth: '12rem', maxWidth: 'min(28rem, calc(100vw - 2rem))',
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li': {
    display: 'flex', alignItems: 'center', gap: 'var(--kt-abstand-2)', minHeight: 'max(1.9em, var(--kt-tippziel))',
    padding: '0 var(--kt-abstand-2)', lineHeight: '1.3',
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--kt-auswahl)', color: 'var(--kt-text)' },
  '.cm-completionLabel': { flex: '0 0 auto' },
  '.cm-completionDetail': {
    marginLeft: 'auto', paddingLeft: 'var(--kt-abstand-3)', fontStyle: 'normal', fontFamily: 'var(--kt-schrift-ui)',
    color: 'var(--kt-text-gedimmt)', fontSize: '0.85em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
  },
  '.cm-completionMatchedText': { textDecoration: 'none', fontWeight: '700' },
  '.cm-completionIcon': { display: 'none' },
  '.kt-code-farbprobe': {
    display: 'inline-block', width: '0.9em', height: '0.9em', borderRadius: '2px', verticalAlign: '-0.1em',
    boxShadow: 'inset 0 0 0 1px var(--kt-linie-stark)', flex: '0 0 auto',
  },
  '.cm-line .kt-code-farbprobe': { margin: '0 0.25em 0 0.1em' },
});

export function codeThema(): Extension {
  return [thema, syntaxHighlighting(hervorhebung)];
}
