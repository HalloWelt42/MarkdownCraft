<!-- Kleines Bild einer Ebene; entsteht neu, wenn sich ihre Pixel geändert haben und gerade niemand malt. -->
<script lang="ts">
  import type { Studio } from './studio.svelte';

  interface Props {
    studio: Studio;
    /** Kennung der Fläche: eine Ebene oder ihre Maske. */
    ebene: string;
    maske?: boolean;
    /** Wird gerade bemalt. */
    an?: boolean;
  }
  let { studio, ebene, maske = false, an = false }: Props = $props();
  let c = $state<HTMLCanvasElement>();
  const HOEHE = 72;
  const breite = $derived(Math.round(Math.min(112, Math.max(48, (HOEHE * studio.bild.breite) / studio.bild.hoehe))));
  const stand = $derived(studio.bildstand[ebene] ?? 0);
  const malt = $derived(studio.malt);

  $effect(() => {
    void stand;
    const b = breite;
    if (!c || malt || !studio.bereit) return;
    const flaeche = c;
    const wecker = setTimeout(() => {
      flaeche.width = b;
      flaeche.height = HOEHE;
      studio.kleinZeichnen(flaeche, ebene);
    }, 60);
    return () => clearTimeout(wecker);
  });
</script>

<canvas bind:this={c} class:maske class:an style:width="{breite / 2}px" aria-hidden="true"></canvas>

<style>
  canvas { flex: none; height: 36px; border-radius: 3px; background: repeating-conic-gradient(#d8d8d8 0 25%, #f6f6f6 0 50%) 0 0 / 10px 10px; }
  .maske { background: #000; opacity: 0.75; }
  .maske.an { opacity: 1; }
</style>
