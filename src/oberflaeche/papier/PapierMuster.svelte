<!-- Kleines Bild einer Seite Papier: Vorlage, Sorte und Oberfläche, für Knöpfe und Listen. -->
<script lang="ts">
  import { MM } from '../../handschrift/papier/katalog';
  import type { Papier } from '../../handschrift/papier/papier';
  import { APP_VARIABLEN, seiteMitGrund } from '../../handschrift/papier/zeichnung';
  import { SEITENFORMATE } from '../../handschrift/vorgaben';

  let { papier, kennung }: { papier: Papier; kennung: string } = $props();

  const A5 = SEITENFORMATE.find((f) => f.id === 'a5') ?? SEITENFORMATE[0];
  const svg = $derived(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${A5.breiteMm} ${A5.hoeheMm}" aria-hidden="true" focusable="false">`
      + seiteMitGrund(papier, A5.breiteMm, A5.hoeheMm, { ziel: 'ansicht', app: APP_VARIABLEN, kennung, mindestensPx: 0.3 * MM })
      + '</svg>',
  );
</script>

<span class="muster">{@html svg}</span>

<style>
  .muster { display: block; aspect-ratio: 148 / 210; box-shadow: 0 1px 3px rgb(0 0 0 / 0.18); border-radius: 2px; overflow: hidden; }
  .muster :global(svg) { display: block; width: 100%; height: 100%; }
</style>
