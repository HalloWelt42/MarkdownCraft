<!-- Ansicht: Zoom mit festen Stufen, Drehung und Spiegelung der Ansicht. Am Bild selbst ändert sich nichts. -->
<script lang="ts">
  import { MALEREI } from '../../../malerei/vorgaben';
  import { M } from '../../../texte/malerei';
  import { bedienung, mitKuerzel, type TastenId } from '../befehle';
  import Regler from '../Regler.svelte';
  import type { Studio } from '../studio.svelte';

  let { studio }: { studio: Studio } = $props();
  const { zoomMin, zoomMax } = MALEREI.ansicht;
  const STUFEN = [0.5, 1, 2, 4];
  const TASTEN = [['zoomRaus', 'fa-magnifying-glass-minus'], ['zoomRein', 'fa-magnifying-glass-plus'], ['einpassen', 'fa-expand'], ['ansichtFest', 'fa-anchor'], ['aufrecht', 'fa-compass'], ['spiegeln', 'fa-left-right'], ['allesAus', 'fa-eye-slash']] as const satisfies readonly (readonly [TastenId, string])[];
  const zoom = $derived(studio.ansicht.zoom);
  const stelle = $derived(Math.log2(zoom));
</script>

<div class="mal-inhalt">
  <Regler beschriftung={M.ansicht.zoom} wert={stelle} min={Math.log2(zoomMin)} max={Math.log2(zoomMax)} anzeige="{Math.round(zoom * 100)} %" onwert={(w) => studio.zoomen(2 ** w / zoom)} />
  <div class="mal-wahl" role="group" aria-label={M.ansicht.zoom}>
    {#each STUFEN as s (s)}<button type="button" class:an={Math.abs(zoom - s) < 0.005} onclick={() => studio.zoomen(s / zoom)}>{s * 100} %</button>{/each}
  </div>
  <div class="mal-reihe-tasten">
    {#each TASTEN as [id, symbol] (id)}
      {@const b = bedienung(studio, id)}
      {@const titel = studio.mitMaus ? mitKuerzel(M.bausteine[id], id) : M.bausteine[id]}
      <button type="button" class="mal-taste" class:an={b.an} title={titel} aria-label={M.bausteine[id]} aria-pressed={b.an} disabled={b.gesperrt} onclick={() => b.tun()}><i class="fa-solid {symbol}" aria-hidden="true"></i></button>
    {/each}
  </div>
</div>
