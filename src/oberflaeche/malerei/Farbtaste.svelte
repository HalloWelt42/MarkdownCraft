<!-- Eine Farbe zum Antippen; die gewählte trägt einen Punkt in lesbarer Gegenfarbe. -->
<script lang="ts">
  import { leuchtdichte, rgbVon } from '../../malerei/farbe/umrechnen';

  let { farbe, gewaehlt = false, onclick, titel = farbe }: { farbe: string; gewaehlt?: boolean; onclick: () => void; titel?: string } = $props();
</script>

<button type="button" class="mal-farbe" class:gewaehlt style:--farbe={farbe} style:--punkt={leuchtdichte(rgbVon(farbe)) > 0.4 ? '#000' : '#fff'} title={titel} aria-label={titel} aria-pressed={gewaehlt} {onclick}></button>

<style>
  .gewaehlt { background: radial-gradient(circle, var(--punkt) 0 4px, var(--farbe) 4.8px); }
</style>
