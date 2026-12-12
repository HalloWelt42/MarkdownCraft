<script lang="ts">
  import { SLASH_GRUPPEN_TITEL, T } from '../../texte/editor-menues';
  import type { SlashListe } from './slash-liste.svelte';
  import { mitWahl } from './slash';
  import MenueEintrag from './MenueEintrag.svelte';

  let { liste, kennung }: { liste: SlashListe; kennung: string } = $props();

  let rolle: HTMLDivElement | undefined = $state();

  const ansage = $derived.by(() => {
    if (liste.laedt) return '';
    if (liste.eintraege.length === 0) return T.slash.nichtsGefunden;
    const aktuell = liste.aktueller;
    return `${T.slash.anzahl(liste.eintraege.length)}. ${aktuell ? T.slash.gewaehlt(aktuell.titel) : ''}`;
  });

  // Gewählten Eintrag sichtbar halten, wenn die Pfeiltasten über den Rand laufen.
  $effect(() => {
    const index = liste.gewaehlt;
    rolle?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView({ block: 'nearest' });
  });

  function indexVon(gruppenIndex: number, eintragIndex: number): number {
    let i = 0;
    for (let g = 0; g < gruppenIndex; g++) i += liste.gruppen[g].eintraege.length;
    return i + eintragIndex;
  }
</script>

<div
  class="kt-schwebend slash"
  role="listbox"
  tabindex="-1"
  id={kennung}
  aria-label={T.slash.liste}
  aria-activedescendant={liste.eintraege.length ? `${kennung}-${liste.gewaehlt}` : undefined}
  bind:this={rolle}
  onmousedown={(e) => e.preventDefault()}
>
  {#if liste.eintraege.length === 0 && !liste.laedt}
    <div class="leer">{T.slash.nichtsGefunden}</div>
  {/if}
  {#each liste.gruppen as gruppe, g (gruppe.gruppe)}
    <div class="kt-menue-kopf" role="presentation">{SLASH_GRUPPEN_TITEL[gruppe.gruppe]}</div>
    {#each gruppe.eintraege as eintrag, e (eintrag.id)}
      {@const index = indexVon(g, e)}
      {#snippet zusatz()}
        {#if eintrag.kuerzel}<span class="kt-kbd kuerzel">{eintrag.kuerzel.trim()}</span>{/if}
        {#if eintrag.wahl}
          <span class="wahl" role="group" aria-label={eintrag.wahl.titel}>
            {#each eintrag.wahl.optionen as option (option.id)}
              <button
                type="button"
                class={option.klasse}
                title={option.titel}
                aria-label={`${eintrag.titel}: ${option.titel}`}
                tabindex="-1"
                onclick={(e) => {
                  e.stopPropagation();
                  liste.waehlen(mitWahl(eintrag, option));
                }}
              ></button>
            {/each}
          </span>
        {/if}
      {/snippet}
      <!-- Aus dem Baustein: Titel und Beschreibung brechen um, Kürzel und Farbwahl rücken bei Platzmangel
           rechtsbündig in eine eigene Zeile. -->
      <MenueEintrag
        element="div"
        klasse={['eintrag', { gewaehlt: index === liste.gewaehlt }]}
        titel={eintrag.titel}
        role="option"
        tabindex={-1}
        id={`${kennung}-${index}`}
        data-index={index}
        aria-selected={index === liste.gewaehlt}
        onmousemove={() => (liste.gewaehlt = index)}
        onclick={() => liste.waehlen(eintrag)}
        onkeydown={() => {}}
        rechts={eintrag.kuerzel || eintrag.wahl ? zusatz : undefined}
      >
        {#snippet vorn()}<span class="kasten"><i class={eintrag.symbol} aria-hidden="true"></i></span>{/snippet}
        {#snippet unter()}{eintrag.beschreibung}{/snippet}
      </MenueEintrag>
    {/each}
  {/each}
  <div class="kt-unsichtbar" aria-live="polite">{ansage}</div>
</div>

<style>
  .slash {
    width: 18rem;
    max-width: calc(100vw - 1rem);
    max-height: 22rem;
    overflow-y: auto;
    padding: var(--kt-abstand-1);
  }
  .leer {
    padding: var(--kt-abstand-3);
    font-size: 0.875rem;
    color: var(--kt-text-gedimmt);
  }
  /* Einträge aus dem Baustein; der Kasten vorn ist breiter als ein Symbol und begrenzt den Titel daneben. */
  .slash {
    --kt-menue-vorn: calc(var(--kt-knopf) + 0.25rem);
  }
  .slash :global(.eintrag) {
    min-height: 0;
    padding: var(--kt-abstand-1) var(--kt-abstand-2);
    cursor: pointer;
  }
  .slash :global(.eintrag .kt-menue-titel) {
    font-weight: 500;
  }
  .slash :global(.eintrag .rechts) {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
  }
  .kasten {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: calc(var(--kt-knopf) + 0.25rem);
    height: calc(var(--kt-knopf) + 0.25rem);
    border-radius: 4px;
    background: var(--kt-flaeche-leiste);
    color: var(--kt-symbol);
    font-size: 0.95rem;
  }
  :global(.gewaehlt) .kasten {
    background: var(--kt-flaeche-inhalt);
    color: var(--kt-text);
  }
  .wahl {
    display: flex;
    gap: 2px;
  }
  .wahl button {
    width: 1rem;
    height: 1rem;
  }
  .kuerzel {
    font-family: var(--kt-schrift-code);
    font-weight: 400;
  }
</style>
