<!-- Schnellmenü: acht frei wählbare Tasten im Kreis um den Finger. -->
<script lang="ts">
  import { BAUSTEINE } from '../../malerei/arbeitsplatz';
  import { M } from '../../texte/malerei';
  import { bedienung, istTaste, mitKuerzel } from './befehle';
  import type { Studio } from './studio.svelte';

  let { studio }: { studio: Studio } = $props();
  const RADIUS = 92;
  const RAND = RADIUS + 40;
  const zwischen = (w: number, ganz: number): number => Math.min(Math.max(w, RAND), Math.max(RAND, ganz - RAND));
  const mitte = $derived(studio.schnellmenue && { x: zwischen(studio.schnellmenue.x, studio.groesse.b), y: zwischen(studio.schnellmenue.y, studio.groesse.h) });
</script>

{#if mitte}
  <button type="button" class="daneben" aria-label={M.schliessen} onclick={() => (studio.schnellmenue = null)} oncontextmenu={(e) => { e.preventDefault(); studio.schnellmenue = null; }}></button>
  <div class="rund" role="menu" tabindex="-1" aria-label={M.bausteine.schnellmenue} oncontextmenu={(e) => e.preventDefault()} style:left="{mitte.x}px" style:top="{mitte.y}px">
    {#each studio.wahl.schnell as id, i (i)}
      {#if istTaste(id)}
        {@const b = bedienung(studio, id)}
        {@const w = (i / studio.wahl.schnell.length) * Math.PI * 2 - Math.PI / 2}
        <button type="button" role="menuitem" class="mal-flaeche knopf" class:an={b.an} disabled={b.gesperrt} title={studio.mitMaus ? mitKuerzel(M.bausteine[id], id) : M.bausteine[id]} aria-label={M.bausteine[id]}
          style:left="{Math.cos(w) * RADIUS}px" style:top="{Math.sin(w) * RADIUS}px"
          onclick={(e) => { studio.schnellmenue = null; b.tun(e.currentTarget); }}><i class={BAUSTEINE[id].symbol} aria-hidden="true"></i></button>
      {/if}
    {/each}
  </div>
{/if}

<style>
  .daneben { position: absolute; inset: 0; z-index: 5; border: 0; background: transparent; }
  .rund { position: absolute; z-index: 6; width: 0; height: 0; }
  .knopf { position: absolute; width: 56px; height: 56px; margin: -28px 0 0 -28px; padding: 0; font-size: 1.15rem; border-radius: 8px; }
  .knopf:hover, .knopf:focus-visible { background: var(--kt-flaeche-hover); }
  .knopf.an { background: color-mix(in srgb, var(--kt-akzent) 20%, var(--kt-flaeche-schwebend)); color: var(--kt-akzent); }
  .knopf:disabled { color: var(--kt-text-gedimmt); }
</style>
