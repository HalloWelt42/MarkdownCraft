<!--
  Karte am markierten Text: übersetzt die Markierung in die Zielsprache (wählbar im Kopf), zeigt das Ergebnis
  mit Modell und Dauer und setzt es auf Wunsch ein: "Ersetzen" statt der Markierung, "Darunter einfügen" unter ihren
  Block; dazu Kopieren und Vorlesen. Code, Formeln, Seitenverweise und Adressen in der Markierung bleiben wörtlich.
-->
<script lang="ts">
  import type { Editor, Range } from '@tiptap/core';
  import { onDestroy, onMount, untrack } from 'svelte';
  import type { SprachAnbindung, SprachUebersetzung } from '../vertrag';
  import { T } from '../../texte/editor-menues';
  import { zerlegen, zusammensetzen } from '../../sprache/zerlegung';
  import { uebersetzungEinsetzen } from './sprache';

  interface Props {
    editor: Editor;
    sprache: SprachAnbindung;
    bereich: Range;
    /** Markdown der Markierung. */
    markdown: string;
    schliessen: () => void;
  }

  let { editor, sprache, bereich, markdown, schliessen }: Props = $props();

  // Die Karte gilt für eine Markierung: Markdown und Anbindung stehen fest, solange sie offen ist.
  const zerlegung = untrack(() => zerlegen(markdown));
  const sprachen = untrack(() => sprache.sprachen());
  let nach = $state(untrack(() => sprache.zielsprache()));
  let laeuft = $state(false);
  let fehler = $state('');
  let ergebnis = $state<{ markdown: string; text: string; u: SprachUebersetzung } | null>(null);
  let auftrag: AbortController | null = null;

  /** Lesbarer Text der Übersetzung (ohne Markdown-Zeichen), Blöcke mit Leerzeile getrennt. */
  function alsText(md: string): string {
    const doc = editor.storage.ktSprache.bruecke?.lesen(md);
    return doc ? doc.textBetween(0, doc.content.size, '\n\n', ' ') : md;
  }

  async function uebersetzen(): Promise<void> {
    auftrag?.abort();
    const dieser = new AbortController();
    auftrag = dieser;
    ergebnis = null;
    fehler = '';
    if (zerlegung.stuecke.length === 0) {
      fehler = T.sprache.nichts;
      return;
    }
    laeuft = true;
    try {
      const u = await sprache.uebersetzen(zerlegung.stuecke.map((s) => s.text), nach, dieser.signal);
      if (dieser.signal.aborted) return;
      const md = zusammensetzen(zerlegung, u.stuecke);
      ergebnis = { markdown: md, text: alsText(md), u };
    } catch (f) {
      if (dieser.signal.aborted) return;
      fehler = f instanceof Error ? f.message : String(f);
    } finally {
      if (auftrag === dieser) laeuft = false;
    }
  }

  function zielWaehlen(id: string): void {
    nach = id;
    sprache.zielspracheSetzen(id);
    void uebersetzen();
  }

  function einsetzen(wie: 'ersetzen' | 'darunter'): void {
    if (!ergebnis) return;
    const md = ergebnis.markdown;
    schliessen();
    uebersetzungEinsetzen(editor, bereich, md, wie);
  }

  let kopiert = $state(false);
  async function kopieren(): Promise<void> {
    if (!ergebnis) return;
    try {
      await navigator.clipboard.writeText(ergebnis.text);
      kopiert = true;
    } catch {
      fehler = T.sprache.kopierenFehler;
    }
  }

  onMount(() => void uebersetzen());
  onDestroy(() => auftrag?.abort());
</script>

<div class="kt-schwebend karte" role="dialog" aria-label={T.sprache.karte}>
  <div class="kopf">
    <i class="fa-solid fa-language" aria-hidden="true"></i>
    {#if ergebnis?.u.von}
      <span>{sprache.sprachName(ergebnis.u.von)}</span>
      <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
    {/if}
    <select class="ziel" aria-label={T.sprache.zielsprache} value={nach} onchange={(e) => zielWaehlen(e.currentTarget.value)}>
      {#each sprachen as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
    </select>
    <button type="button" class="kt-symbolknopf zu" title={T.sprache.schliessen} aria-label={T.sprache.schliessen} onclick={schliessen}>
      <i class="fa-solid fa-xmark" aria-hidden="true"></i>
    </button>
  </div>
  <div class="ergebnis" aria-live="polite">
    {#if laeuft}
      <span class="leise"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> {T.sprache.laeuft}</span>
    {:else if fehler}
      <span class="leise">{fehler}</span>
    {:else if ergebnis}
      {#each ergebnis.text.split('\n\n') as absatz, i (i)}<p>{absatz}</p>{/each}
    {/if}
  </div>
  {#if ergebnis}
    <div class="woher">
      <span>{ergebnis.u.modell} {T.sprache.ueberKiZentrale}</span><span class="punkt">{T.sprache.sekunden(ergebnis.u.ms / 1000)}</span>
      {#if ergebnis.u.unveraendert.length}<span class="hinweis">{T.sprache.teilweise(ergebnis.u.unveraendert.length)}</span>{/if}
    </div>
  {/if}
  <div class="fuss">
    <button type="button" class="kt-knopf primaer" disabled={!ergebnis || !editor.isEditable} onmousedown={(e) => e.preventDefault()} onclick={() => einsetzen('ersetzen')}>
      <i class="fa-solid fa-arrows-rotate" aria-hidden="true"></i>{T.sprache.ersetzen}
    </button>
    <button type="button" class="kt-knopf rand" disabled={!ergebnis || !editor.isEditable} onmousedown={(e) => e.preventDefault()} onclick={() => einsetzen('darunter')}>
      <i class="fa-solid fa-arrow-turn-down" aria-hidden="true"></i>{T.sprache.darunter}
    </button>
    <div class="rechts">
      <button type="button" class="kt-symbolknopf" class:aktiv={kopiert} disabled={!ergebnis} title={kopiert ? T.sprache.kopiert : T.sprache.kopieren} aria-label={T.sprache.kopieren} onclick={kopieren}>
        <i class={kopiert ? 'fa-solid fa-check' : 'fa-regular fa-copy'} aria-hidden="true"></i>
      </button>
      {#if sprache.vorlesenMoeglich()}
        <button type="button" class="kt-symbolknopf" disabled={!ergebnis} title={T.sprache.vorlesen} aria-label={T.sprache.vorlesen} onclick={() => ergebnis && sprache.textVorlesen(ergebnis.text, nach)}>
          <i class="fa-solid fa-volume-high" aria-hidden="true"></i>
        </button>
      {/if}
    </div>
  </div>
</div>

<style>
  .karte {
    width: 28.75rem;
    max-width: calc(100vw - 1.25rem);
  }
  .kopf {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    padding: 0.625rem 0.75rem 0.375rem;
    font-size: 0.9em;
    color: var(--kt-text-gedimmt);
  }
  .ziel {
    height: 1.75rem;
    border: 1px solid var(--kt-linie);
    border-radius: 4px;
    background: var(--kt-flaeche-inhalt);
    color: var(--kt-text);
    padding: 0 0.375rem;
    font: inherit;
  }
  .zu {
    margin-left: auto;
  }
  .ergebnis {
    padding: 0.375rem 0.875rem 0.625rem;
    font-size: 1.05em;
    line-height: 1.5;
    max-height: 40vh;
    overflow-y: auto;
    user-select: text;
  }
  .ergebnis p {
    margin: 0 0 0.5em;
  }
  .ergebnis p:last-child {
    margin-bottom: 0;
  }
  .leise {
    color: var(--kt-text-gedimmt);
  }
  .woher {
    padding: 0 0.875rem 0.5rem;
    font-size: 0.82em;
    color: var(--kt-text-gedimmt);
  }
  .woher .punkt::before {
    content: ' \00B7  ';
  }
  .woher .hinweis {
    display: block;
    margin-top: 0.25rem;
    color: var(--kt-warnung);
  }
  .fuss {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
    padding: 0.5rem 0.625rem 0.625rem;
    border-top: 1px solid var(--kt-linie);
  }
  .fuss .rand {
    border-color: transparent;
  }
  .rechts {
    margin-left: auto;
    display: flex;
    gap: 2px;
  }
</style>
