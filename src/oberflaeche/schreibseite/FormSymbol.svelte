<!--
  Kleines Bild einer Formart für die Leiste und das Menü. Font Awesome hat kein Dreieck und keine Ellipse als
  Umriss, darum zeichnen alle Arten gleich als Linie in der Farbe der Schrift; "Automatisch" ist der Zauberstab.
-->
<script lang="ts">
  let { art }: { art: string } = $props();
</script>

{#if art === 'auto'}
  <i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i>
{:else}
  <svg class="symbol" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
    {#if art === 'linie'}<path d="M4 16 16 4" />
    {:else if art === 'pfeil'}<path d="M4 16 16 4M9 4h7v7" />
    {:else if art === 'rechteck'}<rect x="3" y="5" width="14" height="10" rx="0.5" />
    {:else if art === 'ellipse'}<circle cx="10" cy="10" r="6.5" />
    {:else}<path d="M10 3.5 17 16H3Z" />{/if}
  </svg>
{/if}

<style>
  .symbol { width: 1.15em; height: 1.15em; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
</style>
