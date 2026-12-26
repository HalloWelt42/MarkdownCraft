<!--
  Eine Zone der Oberfläche mit ihren Bausteinen. Beim Anordnen zeigt sie auch leer, wo etwas hinpasst, und
  jeder Baustein lässt sich fassen und ziehen (`anordnen.svelte.ts`).
-->
<script lang="ts">
  import { leisteUnten } from '../bausteine/schicht.svelte';
  import { flip } from 'svelte/animate';
  import { TASTENGROESSEN, type Arbeitsplatz, type Zone } from '../../malerei/arbeitsplatz';
  import { M } from '../../texte/malerei';
  import type { Anordnen } from './anordnen.svelte';
  import Baustein from './Baustein.svelte';
  import type { Studio } from './studio.svelte';

  let { studio, platz, zone, anordnen, weg, hoehe = $bindable(0) }: { studio: Studio; platz: Arbeitsplatz; zone: Zone; anordnen: Anordnen; weg: boolean; hoehe?: number } = $props();

  const stehend = $derived(zone === 'links' || zone === 'rechts');
  const bausteine = $derived(platz.zonen[zone]);
  /** Doppelte (Lücke, Trenner) bekommen eine Nummer dazu, damit jeder seinen Schlüssel hat. */
  const eintraege = $derived(bausteine.map((id, i) => ({ id, i, schluessel: `${id}-${bausteine.slice(0, i).filter((x) => x === id).length}` })));
  $effect(() => {
    if (!bausteine.length && !studio.anordnen) hoehe = 0;
  });
  const stelle = $derived(anordnen.ziel?.zone === zone ? anordnen.ziel.index : -1);
</script>

{#if bausteine.length || studio.anordnen}
  <div bind:offsetHeight={hoehe} class="leiste mal-flaeche {zone}" use:leisteUnten={zone === 'unten' && !weg} class:stehend class:weg class:bearbeiten={studio.anordnen} class:breit={zone === 'oben' || bausteine.includes('luecke')} data-zone={zone}
    role="toolbar" aria-label={M.zonen[zone]} aria-orientation={stehend ? 'vertical' : 'horizontal'}
    style:--mal-taste="{TASTENGROESSEN[platz.tasten]}px" style:--deckung={platz.deckkraft}>
    {#each eintraege as e (e.schluessel)}
      <div class="platz {e.id}" class:marke={stelle === e.i} class:gewaehlt={anordnen.gewaehlt?.zone === zone && anordnen.gewaehlt.index === e.i} class:dehnt={e.id === 'luecke'} data-index={e.i} animate:flip={{ duration: studio.anordnen ? 160 : 0 }}>
        <Baustein {studio} id={e.id} {stehend} />
        {#if studio.anordnen}
          <button type="button" class="fassen" title={M.bausteine[e.id]} aria-label={M.bausteine[e.id]} onpointerdown={(z) => anordnen.fassen(z, e.id, { zone, index: e.i })}></button>
        {/if}
      </div>
    {/each}
    {#if studio.anordnen}<span class="ende" class:marke={stelle >= bausteine.length}>{#if !bausteine.length}{M.zonen[zone]}{/if}</span>{/if}
  </div>
{/if}

<style>
  .leiste {
    position: absolute; z-index: 3; display: flex; align-items: center; gap: 1px; padding: 2px; opacity: var(--deckung);
    transition: opacity 0.16s; user-select: none; -webkit-user-select: none; touch-action: manipulation;
  }
  .leiste.weg { opacity: 0; pointer-events: none; }
  .oben, .unten { left: 50%; transform: translateX(-50%); max-width: calc(100% - 12px); flex-wrap: wrap; justify-content: center; }
  .oben { top: 6px; }
  .unten { bottom: calc(6px + env(safe-area-inset-bottom, 0px)); }
  .oben.breit { width: calc(100% - 12px); justify-content: flex-start; }
  .unten.breit { width: calc(100% - 12px); }
  .stehend { flex-direction: column; top: calc(var(--mal-oben, 60px) + 6px); bottom: calc(var(--mal-unten, 0px) + 6px + env(safe-area-inset-bottom, 0px)); height: fit-content; max-height: calc(100% - var(--mal-oben, 60px) - var(--mal-unten, 0px) - 12px); margin-block: auto; overflow: hidden auto; scrollbar-width: none; }
  .links { left: calc(var(--mal-links, 0px) + 6px); }
  .rechts { right: calc(var(--mal-rechts, 0px) + 6px); }
  .platz { position: relative; display: flex; flex: none; min-width: 0; min-height: 0; }
  .platz.dehnt { flex: 1 1 0; }
  .platz.trenner { align-self: stretch; }
  /* Regler und Streifen nehmen, was frei ist, bevor eine Leiste umbricht. */
  .platz:is(.lieblinge, .zuletzt, .palette) { flex: 0 1 auto; }
  :is(.oben, .unten) .platz:is(.lieblinge, .zuletzt, .palette) { flex: 100 1 150px; max-width: max-content; }
  .oben .platz:is(.groesse, .deckkraft, .fluss, .glaettung, .fingerGroesse, .fingerStaerke, .farbton), .unten .platz:is(.groesse, .deckkraft, .fluss, .glaettung, .fingerGroesse, .fingerStaerke, .farbton) { flex: 1000 1 104px; max-width: 190px; }
  .stehend .platz:is(.groesse, .deckkraft, .fluss, .glaettung, .fingerGroesse, .fingerStaerke, .farbton) { flex: 0 1 140px; min-height: 92px; }
  .bearbeiten { opacity: 1; background: var(--kt-flaeche-leiste); min-width: 40px; min-height: 40px; touch-action: none; }
  .bearbeiten.oben, .bearbeiten.unten { width: calc(100% - 12px); }
  .bearbeiten .platz.dehnt { min-width: 26px; min-height: 26px; background: repeating-linear-gradient(45deg, var(--kt-linie) 0 2px, transparent 2px 7px); border-radius: 5px; }
  .bearbeiten .platz.trenner { min-width: 18px; min-height: 18px; justify-content: center; }
  .fassen { position: absolute; inset: 0; border: 0; border-radius: 6px; background: transparent; cursor: grab; touch-action: none; }
  .fassen:hover, .fassen:focus-visible { background: color-mix(in srgb, var(--kt-akzent) 14%, transparent); }
  .gewaehlt .fassen { background: color-mix(in srgb, var(--kt-akzent) 26%, transparent); }
  .marke::before { content: ''; position: absolute; background: var(--kt-akzent); border-radius: 2px; inset: 4px auto 4px -3px; width: 4px; z-index: 1; }
  .stehend .marke::before { inset: -3px 4px auto 4px; width: auto; height: 4px; }
  .ende { position: relative; display: flex; align-items: center; min-width: 26px; min-height: 26px; padding: 0 6px; font-size: 0.75rem; color: var(--kt-text-gedimmt); }
  .stehend .ende { writing-mode: vertical-rl; padding: 6px 0; }
</style>
