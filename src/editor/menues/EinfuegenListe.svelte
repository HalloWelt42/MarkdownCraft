<!-- Slash-Einträge nach Gruppen, für das Einfügen-Menü der Werkzeugleiste; in einer Tabellenzelle nur die im Text. -->
<script lang="ts">
  import MenueEintrag from './MenueEintrag.svelte';
  import type { Editor } from '@tiptap/core';
  import { SLASH_GRUPPEN_TITEL } from '../../texte/editor-menues';
  import type { SlashEintrag } from '../vertrag';
  import { eintraegeAn, eintragAnSchreibmarke, mitWahl } from './slash';
  import { slashFiltern } from './suche';

  let { editor, fertig }: { editor: Editor; fertig: () => void } = $props();

  // Die Liste entsteht beim Öffnen des Menüs, also an der Schreibmarke von dann.
  const gruppen = $derived(slashFiltern(eintraegeAn(editor.storage.ktSlash?.eintraege ?? [], editor.state), ''));

  function einfuegen(eintrag: SlashEintrag) {
    fertig();
    eintragAnSchreibmarke(editor, eintrag);
  }
</script>

{#each gruppen as gruppe (gruppe.gruppe)}
  <div class="kt-menue-kopf" role="presentation">{SLASH_GRUPPEN_TITEL[gruppe.gruppe]}</div>
  {#each gruppe.eintraege as eintrag (eintrag.id)}
    {#if eintrag.wahl}
      <!-- Mit Wahl (etwa die Farbe eines Status): der Eintrag führt die Vorgabe aus, die Knöpfe dahinter die Wahl. -->
      <div class="mit-wahl">
        <MenueEintrag symbol={eintrag.symbol} titel={eintrag.titel} hinweis={eintrag.beschreibung} role="menuitem" onmousedown={(e) => e.preventDefault()} onclick={() => einfuegen(eintrag)} />
        <span class="wahl" role="group" aria-label={eintrag.wahl.titel}>
          {#each eintrag.wahl.optionen as option (option.id)}
            <button
              type="button"
              class={option.klasse}
              role="menuitem"
              title={option.titel}
              aria-label={`${eintrag.titel}: ${option.titel}`}
              onmousedown={(e) => e.preventDefault()}
              onclick={() => einfuegen(mitWahl(eintrag, option))}
            ></button>
          {/each}
        </span>
      </div>
    {:else}
      <MenueEintrag symbol={eintrag.symbol} titel={eintrag.titel} hinweis={eintrag.beschreibung} role="menuitem" onmousedown={(e) => e.preventDefault()} onclick={() => einfuegen(eintrag)} />
    {/if}
  {/each}
{/each}

<style>
  /* Die Farbwahl steht rechts neben dem Eintrag; wird es eng (große Schrift), rückt sie rechtsbündig in eine eigene
     Zeile darunter, statt den Titel zu quetschen. */
  .mit-wahl {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
  }
  .mit-wahl > :global(.kt-menue-eintrag) {
    flex: 1 1 auto;
    width: auto;
  }
  .wahl {
    flex: none;
    margin-left: auto;
    display: flex;
    gap: 2px;
    padding-right: var(--kt-abstand-2);
  }
</style>
