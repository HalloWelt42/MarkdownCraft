<!-- Kontextleiste beim Konstruieren: Werkzeuge, Maße und was mit der Auswahl geht. -->
<script lang="ts">
  import { BAUSTEINE } from '../../malerei/arbeitsplatz';
  import { istBehaelter, KOMBI_WEISEN, type KombiWeise } from '../../malerei/konstruktion/modell';
  import { KONSTRUKTION_WERKZEUGE } from '../../malerei/wahl';
  import { M } from '../../texte/malerei';
  import { bedienung, KONSTRUKTION_TASTEN, mitKuerzel } from './befehle';
  import Masse from './Masse.svelte';
  import { KOMBI_SYMBOL } from './namen';
  import type { Studio } from './studio.svelte';

  let { studio, inLeisten }: { studio: Studio; /** Stehen die Werkzeuge schon in einer Leiste? */ inLeisten: boolean } = $props();

  const k = $derived(studio.konstruktion);
  const o = $derived(k.eines);
  const mehrere = $derived(k.gewaehlt.length > 1);
  const waehlt = $derived(k.wahl.werkzeug === 'waehlen');
  const objektFeld = $derived(bedienung(studio, 'objekt'));
  const fang = $derived(bedienung(studio, 'einrasten'));
  const weisen = $derived<readonly KombiWeise[]>(k.kombinierbar || o?.art === 'kombi' ? KOMBI_WEISEN : []);
</script>

{#snippet taste(symbol: string, titel: string, tun: (e: MouseEvent & { currentTarget: HTMLElement }) => void, an = false)}
  <button type="button" class="mal-taste" class:an title={titel} aria-label={titel} aria-pressed={an} onclick={tun}><i class={symbol} aria-hidden="true"></i></button>
{/snippet}

<!-- Immer zwei Zeilen, damit die Höhe nicht springt, wenn Maße dazukommen. -->
<div class="zeilen">
  {#if !inLeisten}
    <div class="reihe">
      {#each KONSTRUKTION_WERKZEUGE as w (w)}
        {@const id = KONSTRUKTION_TASTEN[w]}
        {@render taste(BAUSTEINE[id].symbol, studio.mitMaus ? mitKuerzel(M.bausteine[id], id) : M.bausteine[id], () => k.werkzeugWaehlen(w), k.wahl.werkzeug === w)}
      {/each}
      <span class="trenner"></span>
      {@render taste(BAUSTEINE.einrasten.symbol, M.bausteine.einrasten, () => fang.tun(), fang.an)}
      {@render taste(BAUSTEINE.objekt.symbol, M.bausteine.objekt, (e) => objektFeld.tun(e.currentTarget), objektFeld.an)}
    </div>
  {/if}
  <div class="reihe">
    {#if k.entwurf}
      <Masse {studio} erste />
      {#if k.entwurf.wartet}
        <button type="button" class="kt-knopf" onclick={() => k.verwerfen()}>{M.abbrechen}</button>
        <button type="button" class="kt-knopf primaer" onclick={() => k.abschliessen()}>{M.platz.fertig}</button>
      {/if}
    {:else}
      {#if k.geoeffnet}{@render taste('fa-solid fa-arrow-turn-up', M.konstruktion.gruppeZu, () => k.schliessen())}{/if}
      {#if waehlt && !studio.mitMaus}{@render taste('fa-solid fa-list-check', M.konstruktion.mehrere, () => (k.mehrfach = !k.mehrfach), k.mehrfach)}{/if}
      {#if k.knotenOffen}
        {@render taste('fa-solid fa-check', M.konstruktion.knotenZu, () => k.schliessen())}
        {#if k.knotenGlatt === null}<span class="hinweis">{M.konstruktion.knotenHinweis}</span>
        {:else}
          {@render taste('fa-solid fa-circle-nodes', M.konstruktion.knotenGlatt, () => k.knotenRunden(true), k.knotenGlatt)}
          {@render taste('fa-solid fa-angle-up', M.konstruktion.knotenEcke, () => k.knotenRunden(false), !k.knotenGlatt)}
          {@render taste('fa-solid fa-circle-minus', M.konstruktion.knotenWeg, () => k.loeschen())}
        {/if}
        <span class="trenner"></span>
      {:else if o?.art === 'kurve'}{@render taste('fa-solid fa-bezier-curve', M.konstruktion.knotenAuf, () => k.oeffnen(o.id))}
      {:else if o?.art === 'text'}{@render taste('fa-solid fa-i-cursor', M.konstruktion.textAuf, () => k.oeffnen(o.id))}{/if}
      {#if o}<Masse {studio} erste />{/if}
      {#if k.umwandelbar}{@render taste('fa-solid fa-bezier-curve', M.konstruktion.inKurve, () => k.inKurve())}{/if}
      {#if o?.art === 'kurve' && o.teile.length > 1 && !k.knotenOffen}{@render taste('fa-solid fa-object-ungroup', M.konstruktion.aufloesen, () => k.aufloesen())}{/if}
      {#if o && istBehaelter(o)}
        {@render taste('fa-solid fa-pen', M.konstruktion.gruppeAuf, () => k.oeffnen(o.id))}
        {@render taste('fa-solid fa-object-ungroup', M.konstruktion.aufloesen, () => k.aufloesen())}
      {/if}
      {#if mehrere}{@render taste('fa-solid fa-object-group', M.konstruktion.gruppieren, () => k.gruppieren())}{/if}
      {#each weisen as w (w)}{@render taste(KOMBI_SYMBOL[w], M.konstruktion.weisen[w], () => k.kombinieren(w), o?.art === 'kombi' && o.weise === w)}{/each}
      {#if k.gewaehlt.length}
        {@render taste('fa-regular fa-clone', M.duplizieren, () => k.duplizieren())}
        {@render taste('fa-solid fa-trash-can', M.entfernen, () => k.loeschen())}
      {/if}
      {#if !k.gewaehlt.length && !k.geoeffnet}
        <span class="hinweis">{M.konstruktion.hinweise[k.wahl.werkzeug]}</span>
      {/if}
    {/if}
  </div>
</div>

<style>
  .zeilen { display: flex; flex-direction: column; align-items: center; gap: 2px; min-width: 0; max-width: 100%; }
  /* Reicht die Breite nicht, werden erst die Maße schmaler, dann rollt die Zeile; umbrechen darf sie nie. */
  .reihe { display: flex; justify-content: safe center; align-items: center; gap: 2px; max-width: 100%; min-height: max(30px, var(--kt-tippziel)); overflow-x: auto; scrollbar-width: none; }
  .reihe > :global(*) { flex: none; }
  .reihe > :global(.zahlfeld) { flex: 0 1 auto; min-width: min-content; }
  .trenner { width: 1px; align-self: stretch; margin: 6px 3px; background: var(--kt-linie); }
  .hinweis { padding: 0 12px; font-size: 0.88rem; white-space: nowrap; }
  .kt-knopf { margin: 0 2px; }
</style>
