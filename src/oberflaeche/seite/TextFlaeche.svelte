<!--
  Schlichter Texteditor für wörtlichen Text (.txt und andere reine Textdateien): CodeMirror ohne Sprache und
  ohne Markdown-Werkzeuge, Zeilenumbruch an, Schrift aus der Einstellung "Schrift" (Sans, Serif oder Mono). Gespeichert
  wird die Datei Zeichen für Zeichen (`reintext.ts`). "Lesen" zeigt denselben Text vorformatiert; der Editor bleibt
  dabei verborgen erhalten, damit Rückgängig und Auswahl bleiben. Hineingezogene Dateien öffnen als Dokument, statt
  dass ihr Inhalt in die offene Datei gerät.
  Bearbeiten ist intern die Ansicht 'quelltext' (`kopf/ansichten.ts`), so findet die Suche den Text. Den Dateitext samt
  BOM und Zeilenenden liefert die Fläche über `dienste/text.ts` (Export, Kopieren, Speichern unter, Konflikt).
-->
<script lang="ts">
  import { tastaturAttribute } from '../../kern/tastaturart';
  import { onMount } from 'svelte';
  import type { EditorState, Extension } from '@codemirror/state';
  import { EditorView, drawSelection, keymap } from '@codemirror/view';
  import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
  import { search, searchKeymap } from '@codemirror/search';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { dokumente } from '../../kern/dokument.svelte';
  import { T } from '../../texte/huelle';
  import { sitzung } from '../zustand/sitzung.svelte';
  import { dateiAblageUmleiten } from '../start/oeffnen';
  import { reinTextAnmelden } from '../dienste/text';
  import { textAus, textForm, textZustand, zeilenendenAngleichen, type TextForm } from './reintext';

  let ziel: HTMLDivElement;
  let lesenText = $state('');
  let holenText: (() => string) | null = null;
  const lesen = $derived(sitzung.ansicht === 'lesen');

  $effect(() => {
    if (lesen && holenText) lesenText = holenText();
  });

  const thema = EditorView.theme({
    // Auf Berührungsgeräten mindestens 16 px, sonst vergrößert Safari beim Tippen die ganze Seite.
    '&': { color: 'var(--kt-text)', backgroundColor: 'transparent', fontSize: 'max(1rem, var(--kt-eingabe-mindestschrift))' },
    '&.cm-focused': { outline: 'none' },
    '.cm-scroller': { fontFamily: 'var(--kt-schrift-text)', lineHeight: 'var(--kt-zeilenhoehe-text)', overflow: 'visible' },
    // Die ganze Fläche nimmt den Klick, auch unter einer kurzen oder leeren Datei.
    '.cm-content': { padding: '0', minHeight: '8rem', caretColor: 'var(--kt-text)' },
    '.cm-line': { padding: '0' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--kt-text)' },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': { backgroundColor: 'var(--kt-textauswahl)' },
    '.cm-panels': { backgroundColor: 'var(--kt-flaeche-schwebend)', color: 'var(--kt-text)', fontFamily: 'var(--kt-schrift-ui)' },
    '.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--kt-linie)', position: 'sticky', top: '0' },
    '.cm-panel.cm-search': { padding: 'var(--kt-abstand-2)', fontSize: '0.85rem' },
    '.cm-panel.cm-search input, .cm-panel.cm-search button': { fontFamily: 'var(--kt-schrift-ui)' },
    '.cm-textfield': {
      border: '1px solid var(--kt-linie)', borderRadius: '4px', backgroundColor: 'var(--kt-flaeche-eingabe)', color: 'var(--kt-text)',
      padding: '0.15rem var(--kt-abstand-2)', fontSize: 'max(0.85rem, var(--kt-eingabe-mindestschrift))', minHeight: 'var(--kt-tippziel)',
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
    const meinDok = dokumente.zustand.aktuell;
    if (!meinDok) return;
    let form: TextForm;
    let still = false;
    const holen = (): string => textAus(view.state, form);
    // Rechtschreibung nur für Fließtext, nicht für Daten wie Protokolle oder JSON.
    const prosa = /\.(txt|text)$/i.test(meinDok.pfad ?? '.txt');

    function erweiterungen(): Extension[] {
      return [
        history(),
        drawSelection(),
        search({ top: true }),
        keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
        EditorView.lineWrapping,
        EditorView.clipboardInputFilter.of((text, state) => zeilenendenAngleichen(text, state.lineBreak)),
        EditorView.editable.of(!!arbeitsbereich.zustand.bereich?.faehigkeiten.schreiben),
        EditorView.contentAttributes.of({ ...tastaturAttribute(prosa ? 'fliesstext' : 'kennung'), 'aria-label': meinDok?.titel || T.einzel.textBeschriftung }),
        thema,
        EditorView.updateListener.of((u) => {
          if (!u.docChanged || still) return;
          sitzung.textStand++;
          const doc = dokumente.zustand.aktuell;
          // Nur echte Abweichungen melden; zurück auf den gespeicherten Stand löst den Zustand "ungespeichert" wieder.
          if (doc && doc === meinDok && !(doc.zustand === 'gespeichert' && holen() === doc.text)) dokumente.geaendert(holen);
        }),
      ];
    }

    function zustandAus(text: string): EditorState {
      const z = textZustand(text, erweiterungen());
      form = z.form;
      return z.state;
    }

    const view = new EditorView({ parent: ziel, state: zustandAus(meinDok.text) });
    sitzung.quelltext = view;
    holenText = holen;
    lesenText = holen();
    // Ein neues Dokument ohne Ort: gleich lostippen.
    if (meinDok.pfad === undefined) view.focus();

    /** Text, der schon in der Datei steht (neu geladen, Konflikt gelöst); kein Speichern. */
    function vonAussen(text: string): void {
      if (holen() === text) return;
      const neu = textForm(text);
      still = true;
      try {
        if (neu.bom === form.bom && neu.trenner === form.trenner) {
          view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: view.state.toText(neu.bom ? text.slice(1) : text) } });
        } else {
          view.setState(zustandAus(text));
        }
      } finally {
        still = false;
      }
      lesenText = holen();
      sitzung.textStand++;
    }
    const abNeu = dokumente.beiNeuGeladen(vonAussen);
    const abAblage = dateiAblageUmleiten(ziel);
    const abText = reinTextAnmelden({ holen, setzen: vonAussen });

    return () => {
      abNeu();
      abAblage();
      abText();
      holenText = null;
      // Baut die Fläche ab, während das Dokument offen bleibt (Begriffe, Handschrift), geht nichts verloren.
      const doc = dokumente.zustand.aktuell;
      const text = holen();
      if (doc === meinDok && text !== doc.text) {
        dokumente.geaendert(() => text);
        void dokumente.sichernWennAutomatisch();
      }
      if (sitzung.quelltext === view) sitzung.quelltext = null;
      view.destroy();
    };
  });
</script>

<div class="text" class:verborgen={lesen} bind:this={ziel}></div>
{#if lesen}
  <pre class="lesen">{lesenText}</pre>
{/if}

<style>
  .text {
    min-height: 8rem;
  }
  .verborgen {
    display: none;
  }
  .lesen {
    margin: 0;
    font-family: var(--kt-schrift-text);
    font-size: 1rem;
    line-height: var(--kt-zeilenhoehe-text);
    color: var(--kt-text);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    tab-size: 4;
  }
</style>
