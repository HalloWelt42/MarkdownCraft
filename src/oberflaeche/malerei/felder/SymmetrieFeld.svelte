<!-- Symmetrie: Art, Zahl der Felder und Mitte. Der Punkt auf dem Bild verschiebt die Mitte. -->
<script lang="ts">
  import { FELDER, SYMMETRIEN } from '../../../malerei/symmetrie';
  import { M } from '../../../texte/malerei';
  import Regler from '../Regler.svelte';
  import type { Studio } from '../studio.svelte';

  let { studio }: { studio: Studio } = $props();
  const s = $derived(studio.symmetrie);
</script>

<div class="mal-inhalt">
  <div class="mal-wahl" role="group">
    {#each SYMMETRIEN as art (art)}<button type="button" class:an={s.art === art} aria-pressed={s.art === art} onclick={() => (studio.symmetrie.art = art)}>{M.symmetrien[art]}</button>{/each}
  </div>
  {#if s.art === 'kreis' || s.art === 'kaleidoskop'}
    <Regler beschriftung={M.symmetrie.felder} wert={s.felder} min={FELDER.min} max={FELDER.max} schritt={1} anzeige={String(s.felder)} onwert={(w) => (studio.symmetrie.felder = w)} />
  {/if}
  {#if s.art !== 'aus'}<button type="button" class="kt-knopf" onclick={() => { studio.symmetrie.x = studio.bild.breite / 2; studio.symmetrie.y = studio.bild.hoehe / 2; }}>{M.symmetrie.mitte}</button>{/if}
</div>
