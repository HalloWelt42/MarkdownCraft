<!--
  Quelltextansicht mit CodeMirror 6: dieselbe Datei als reines Markdown mit Hervorhebung.
  Änderungen gehen sofort an das Dokument; beim Wechsel zurück übernimmt der Editor den Stand.
-->
<script lang="ts">
  import { tastaturAttribute } from '../../kern/tastaturart';
  import { onMount } from 'svelte';
  import { EditorState } from '@codemirror/state';
  import { EditorView, drawSelection, keymap } from '@codemirror/view';
  import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
  import { search, searchKeymap } from '@codemirror/search';
  import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
  import { markdown } from '@codemirror/lang-markdown';
  import { languages } from '@codemirror/language-data';
  import { tags as t } from '@lezer/highlight';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { dokumente } from '../../kern/dokument.svelte';
  import { sitzung } from '../zustand/sitzung.svelte';
  import { aenderungMelden } from '../dienste/text';
  import { gliederungAktualisieren, gliederungPlanen } from '../dienste/gliederung';
  import { springen } from '../dienste/aktionen';

  let ziel: HTMLDivElement;

  const hervorhebung = HighlightStyle.define([
    { tag: t.heading, fontWeight: '700', color: 'var(--kt-text)' },
    { tag: t.emphasis, fontStyle: 'italic' },
    { tag: t.strong, fontWeight: '700' },
    { tag: t.strikethrough, textDecoration: 'line-through' },
    { tag: [t.link, t.url], color: 'var(--kt-akzent)' },
    { tag: [t.processingInstruction, t.contentSeparator, t.meta], color: 'var(--kt-syn-meta)' },
    { tag: t.monospace, color: 'var(--kt-syn-zeichenkette)' },
    { tag: t.quote, color: 'var(--kt-text-gedimmt)' },
    { tag: t.comment, color: 'var(--kt-syn-kommentar)' },
    { tag: [t.keyword, t.tagName], color: 'var(--kt-syn-schluessel)' },
    { tag: [t.string, t.special(t.string)], color: 'var(--kt-syn-zeichenkette)' },
    { tag: [t.number, t.bool, t.null], color: 'var(--kt-syn-zahl)' },
    { tag: [t.function(t.variableName), t.function(t.propertyName)], color: 'var(--kt-syn-funktion)' },
    { tag: [t.typeName, t.className], color: 'var(--kt-syn-typ)' },
    { tag: t.variableName, color: 'var(--kt-syn-variable)' },
    { tag: [t.attributeName, t.propertyName], color: 'var(--kt-syn-attribut)' },
    { tag: t.operator, color: 'var(--kt-syn-operator)' },
  ]);

  const thema = EditorView.theme({
    // Auf Berührungsgeräten mindestens 16 px, sonst vergrößert Safari beim Tippen die ganze Seite.
    '&': { color: 'var(--kt-text)', backgroundColor: 'transparent', fontSize: 'max(0.9rem, var(--kt-eingabe-mindestschrift))' },
    '&.cm-focused': { outline: 'none' },
    '.cm-scroller': { fontFamily: 'var(--kt-schrift-code)', lineHeight: '1.65', overflow: 'visible' },
    '.cm-content': { padding: '0', caretColor: 'var(--kt-text)' },
    '.cm-line': { padding: '0' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--kt-text)' },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': { backgroundColor: 'var(--kt-textauswahl)' },
    '.cm-panels': { backgroundColor: 'var(--kt-flaeche-schwebend)', color: 'var(--kt-text)', fontFamily: 'var(--kt-schrift-ui)' },
    '.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--kt-linie)', position: 'sticky', top: '0' },
    '.cm-panel.cm-search': { padding: 'var(--kt-abstand-2)', fontSize: '0.85rem' },
    '.cm-panel.cm-search input, .cm-panel.cm-search button': { fontFamily: 'var(--kt-schrift-ui)' },
    '.cm-textfield': {
      border: '1px solid var(--kt-linie)', borderRadius: '4px', backgroundColor: 'var(--kt-flaeche-eingabe)', color: 'var(--kt-text)',
      padding: '0.15rem var(--kt-abstand-2)', fontSize: 'max(0.85rem, var(--kt-eingabe-mindestschrift))',
      minHeight: 'var(--kt-tippziel)',
    },
    '.cm-button': {
      border: '1px solid var(--kt-linie)', borderRadius: '4px', backgroundImage: 'none', backgroundColor: 'var(--kt-flaeche-inhalt)',
      color: 'var(--kt-text)', padding: '0.15rem var(--kt-abstand-2)', fontSize: '0.85rem', minHeight: 'var(--kt-tippziel)',
    },
    '.cm-button:hover': { backgroundColor: 'var(--kt-flaeche-hover)' },
    '.cm-searchMatch': { backgroundColor: 'var(--kt-mark-gelb)' },
    '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: 'var(--kt-mark-orange)' },
  });

  onMount(() => {
    const dok = dokumente.zustand.aktuell;
    const anfang = sitzung.editor?.markdown() ?? dok?.text ?? '';
    const view = new EditorView({
      parent: ziel,
      state: EditorState.create({
        doc: anfang,
        extensions: [
          history(),
          drawSelection(),
          search({ top: true }),
          keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
          markdown({ codeLanguages: languages }),
          syntaxHighlighting(hervorhebung),
          EditorView.lineWrapping,
          EditorState.readOnly.of(!arbeitsbereich.zustand.bereich?.faehigkeiten.schreiben),
          EditorView.contentAttributes.of({ ...tastaturAttribute('kennung'), 'aria-label': dok?.titel ?? '' }),
          thema,
          EditorView.updateListener.of((u) => {
            if (!u.docChanged) return;
            aenderungMelden();
            gliederungPlanen();
          }),
        ],
      }),
    });
    sitzung.quelltext = view;
    gliederungAktualisieren();
    const anker = sitzung.anker;
    if (anker) {
      sitzung.anker = undefined;
      requestAnimationFrame(() => springen(anker));
    }
    return () => {
      if (sitzung.quelltext === view) sitzung.quelltext = null;
      view.destroy();
      gliederungAktualisieren();
    };
  });
</script>

<div class="quelltext" bind:this={ziel}></div>

<style>
  .quelltext {
    min-height: 8rem;
  }
</style>
