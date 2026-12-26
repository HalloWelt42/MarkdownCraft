<!-- Vorschaustrich eines Pinsels in der Textfarbe, damit er in Hell und Dunkel zu sehen ist. -->
<script lang="ts">
  import type { Pinsel } from '../../malerei/pinsel/modell';
  import { probeZeichnen } from './proben';
  import type { Studio } from './studio.svelte';

  let { studio, pinsel, hoehe = 40 }: { studio: Studio; pinsel: Pinsel; hoehe?: number } = $props();
  let c = $state<HTMLCanvasElement>();
  let breite = $state(0);

  $effect(() => {
    const p = $state.snapshot(pinsel) as Pinsel;
    if (!c || !breite || !studio.bereit) return;
    const flaeche = c;
    // Nach dem Bild: So öffnet das Feld sofort, und die Striche kommen einen Moment später.
    const nr = requestAnimationFrame(() => {
      flaeche.width = breite * 2;
      flaeche.height = hoehe * 2;
      const [r, g, b] = (getComputedStyle(flaeche).color.match(/[\d.]+/g) ?? ['0', '0', '0']).map(Number);
      probeZeichnen(studio, flaeche, p, `#${[r, g, b].map((w) => Math.round(w).toString(16).padStart(2, '0')).join('')}`);
    });
    return () => cancelAnimationFrame(nr);
  });
</script>

<span class="probe" bind:clientWidth={breite} style:height="{hoehe}px"><canvas bind:this={c} aria-hidden="true"></canvas></span>

<style>
  .probe { display: block; width: 100%; min-width: 0; overflow: hidden; pointer-events: none; }
  canvas { display: block; width: 100%; height: 100%; }
</style>
