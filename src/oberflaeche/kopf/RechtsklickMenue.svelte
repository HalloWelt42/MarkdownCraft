<!--
  Seitenmenü am Zeiger: Ein Rechtsklick auf die Fläche der offenen Seite öffnet dasselbe Menü wie die drei
  Punkte im Kopf, nur dort, wo geklickt wurde. Wann es kommt, entscheidet zustand/rechtsklick.svelte.ts; hier steht nur
  der Punkt, an dem es hängt.
-->
<script lang="ts">
  import Seitenmenue from './Seitenmenue.svelte';
  import { rechtsklick } from '../zustand/rechtsklick.svelte';

  let punkt = $state<HTMLSpanElement | null>(null);
</script>

{#if rechtsklick.ort}
  {#key rechtsklick.ort}
    <span bind:this={punkt} class="punkt" style:left="{rechtsklick.ort.x}px" style:top="{rechtsklick.ort.y}px" aria-hidden="true"></span>
    {#if punkt}
      <Seitenmenue anker={punkt} lage="unten-links" onschliessen={() => (rechtsklick.ort = null)} />
    {/if}
  {/key}
{/if}

<style>
  .punkt {
    position: fixed;
    width: 0;
    height: 0;
    pointer-events: none;
  }
</style>
