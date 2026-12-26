<!-- Zeile mit Beschriftung und Schalter. -->
<script lang="ts">
  import Schalter from '../bausteine/Schalter.svelte';

  let { an, beschriftung, onwechsel }: { an: boolean; beschriftung: string; onwechsel: (an: boolean) => void } = $props();
</script>

<div class="mal-zeile zwischen"><span class="text">{beschriftung}</span><Schalter {an} {beschriftung} {onwechsel} /></div>

<style>
  .mal-zeile { min-height: 30px; }
  .text { font-size: 0.85rem; min-width: 0; }
</style>
