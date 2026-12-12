<!-- Zeigt ein Kürzel als Tastenkappen ("Mod+K" wird zu ⌘ K bzw. Strg K). -->
<script lang="ts">
  import { anzeigeTeile } from '../logik/zweitKuerzel';

  let { kuerzel }: { kuerzel: string } = $props();
</script>

<span class="tasten">
  {#each anzeigeTeile(kuerzel) as teil, i (i)}
    <kbd class="kt-kbd">{teil}</kbd>
  {/each}
</span>

<style>
  .tasten {
    display: inline-flex;
    gap: 2px;
    flex: none;
  }
</style>
