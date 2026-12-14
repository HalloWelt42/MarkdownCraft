<!--
  Strichprobe: ein kurzer Bogen in Art, Farbe und Breite eines Stifts, gezeichnet wie auf dem Blatt. Alle
  Proben eines Stifts teilen einen Maßstab nach seiner größten Breite, damit die Stufen nebeneinander unterscheidbar
  bleiben und die breiteste in den Kasten passt.
-->
<script lang="ts">
  import type { Gefuehl, StrichArt } from '../../handschrift/modell';
  import { probePfad } from '../../handschrift/probe';
  import { stiftVon } from '../../handschrift/stifte';
  import { tinteStil } from './tinte';

  interface Props {
    art: StrichArt;
    farbe: string;
    staerke: number;
    winkel?: number;
    gefuehl?: Gefuehl;
    breite?: number;
    hoehe?: number;
  }

  let { art, farbe, staerke, winkel, gefuehl, breite = 46, hoehe = 28 }: Props = $props();

  /** Die breiteste Stufe des Stifts füllt gut zwei Fünftel der Höhe; dünne Stifte höchstens dreifach vergrößert. */
  const massstab = $derived(Math.min(3, (hoehe * 0.42) / Math.max(...stiftVon(art).breiten, stiftVon(art).spanne.max * 0.6)));
  const d = $derived(probePfad({ werkzeug: art, staerke, ohneDruck: false, winkel, gefuehl }, breite, hoehe, massstab));
</script>

<svg class="probe" class:marker={art === 'marker'} width={breite} height={hoehe} viewBox={`0 0 ${breite / massstab} ${hoehe / massstab}`} aria-hidden="true">
  <path {d} style={tinteStil(farbe, undefined, art)} />
</svg>

<style>
  .probe { display: block; flex: none; overflow: visible; }
  :global(html[data-art='hell']) .probe.marker { mix-blend-mode: multiply; }
</style>
