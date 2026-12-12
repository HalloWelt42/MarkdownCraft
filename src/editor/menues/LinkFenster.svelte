<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import { onMount, untrack } from 'svelte';
  import type { Editor, Range } from '@tiptap/core';
  import type { EditorKontext } from '../vertrag';
  import { T } from '../../texte/editor-menues';
  import { Listenwahl } from './listenwahl.svelte';
  import { alsBegriffAnlegen, begriffMoeglich, linkEntfernen, linkOeffnen, linkVorschlaege, vorschlagAnwenden, vorwahl, type LinkVorschlag, type LinkZiel } from './links';
  import VorschlagsListe from './VorschlagsListe.svelte';

  let {
    editor,
    kontext,
    bereich,
    vorher,
    schliessen,
  }: {
    editor: Editor;
    kontext: EditorKontext;
    bereich: Range;
    /** Ziel des bestehenden Links; leere Adresse beim Anlegen. */
    vorher: LinkZiel;
    schliessen: () => void;
  } = $props();

  const kennung = `kt-linkfenster-${Math.random().toString(36).slice(2, 8)}`;
  let feld: HTMLInputElement | undefined = $state();
  let text = $state('');

  /** Ein leerer Bereich ist eine Einfügestelle (Slash-Eintrag "Link"): Dort kommt der Text des Ziels als Link hin. */
  const einfuegen = $derived(bereich.from === bereich.to);

  const liste = new Listenwahl<LinkVorschlag>((v) => {
    schliessen();
    void vorschlagAnwenden(editor, bereich, v, kontext, einfuegen);
  }, vorwahl);

  // Ohne Eingabe sucht das Feld nach dem ausgewählten Text, damit passende Seiten gleich oben stehen.
  const auswahlText = $derived(editor.state.doc.textBetween(bereich.from, bereich.to, ' '));
  // Nur für einen neuen Link: ein bestehender hat schon sein Ziel.
  const begriff = $derived(!vorher.href && begriffMoeglich(editor));

  $effect(() => {
    const anfrage = text.trim() || (vorher.href ? '' : auswahlText);
    untrack(() => {
      liste.setzen(anfrage ? linkVorschlaege(anfrage, kontext) : linkVorschlaege('', kontext, 6, false));
      liste.zuruecksetzen();
    });
  });

  onMount(() => {
    text = vorher.href;
    feld?.focus();
    feld?.select();
  });

  function taste(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter') {
      if (liste.taste(e)) e.preventDefault();
    }
  }

  function oeffnen() {
    schliessen();
    linkOeffnen(kontext, vorher);
  }

  function entfernen() {
    schliessen();
    linkEntfernen(editor, bereich);
  }

  function alsBegriff() {
    schliessen();
    editor.commands.setTextSelection(bereich);
    void alsBegriffAnlegen(editor);
  }
</script>

<div class="kt-schwebend fenster" role="dialog" aria-label={T.link.fenster}>
  <div class="kopf">
    <i class="fa-solid fa-link" aria-hidden="true"></i>
    <input use:tastatur={'suche'}
      class="kt-eingabe"
      type="text"
      bind:this={feld}
      bind:value={text}
      placeholder={T.link.platzhalter}
      aria-label={T.link.platzhalter}
      role="combobox"
      aria-expanded={liste.eintraege.length > 0}
      aria-controls={kennung}
      aria-activedescendant={liste.eintraege.length ? `${kennung}-${liste.gewaehlt}` : undefined}
      autocomplete="off"
      spellcheck="false"
      onkeydown={taste}
    />
  </div>
  {#if liste.eintraege.length > 0}
    <div class="vorschlaege">
      <VorschlagsListe {liste} {kennung} />
    </div>
  {/if}
  {#if begriff}
    <div class="fuss">
      <button type="button" class="kt-knopf flach" onclick={alsBegriff}>
        <i class="fa-solid fa-tag" aria-hidden="true"></i>{T.link.alsBegriff}
      </button>
    </div>
  {/if}
  {#if vorher.href}
    <div class="fuss">
      <button type="button" class="kt-knopf flach" onclick={oeffnen}>
        <i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i>{T.link.oeffnen}
      </button>
      <button type="button" class="kt-knopf flach" onclick={entfernen}>
        <i class="fa-solid fa-link-slash" aria-hidden="true"></i>{T.link.entfernen}
      </button>
    </div>
  {/if}
</div>

<style>
  .fenster {
    width: 22rem;
    max-width: calc(100vw - 1rem);
    padding: var(--kt-abstand-1);
  }
  .kopf {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    padding-left: var(--kt-abstand-2);
    color: var(--kt-symbol);
  }
  .kopf .kt-eingabe {
    border-color: transparent;
    background: transparent;
    padding-left: var(--kt-abstand-1);
  }
  .vorschlaege {
    max-height: 16rem;
    overflow-y: auto;
    margin-top: var(--kt-abstand-1);
    padding-top: var(--kt-abstand-1);
    border-top: 1px solid var(--kt-linie);
  }
  .fuss {
    display: flex;
    gap: var(--kt-abstand-1);
    margin-top: var(--kt-abstand-1);
    padding-top: var(--kt-abstand-1);
    border-top: 1px solid var(--kt-linie);
  }
  .fuss .kt-knopf {
    font-weight: 400;
    color: var(--kt-text-gedimmt);
  }
  .fuss .kt-knopf:hover {
    color: var(--kt-text);
  }
</style>
