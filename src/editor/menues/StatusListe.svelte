<!-- Status aus dem markierten Text (Blasenmenü): je Farbe eine Plakette zur Wahl. -->
<script lang="ts">
  import MenueEintrag from './MenueEintrag.svelte';
  import type { Editor } from '@tiptap/core';
  import { STATUS_FARB_TITEL } from '../../texte/editor-medien';
  import { STATUS_FARBEN, statusSetzen, type StatusFarbe } from './aktionen';

  let { editor, fertig }: { editor: Editor; fertig: () => void } = $props();

  function waehlen(farbe: StatusFarbe) {
    fertig();
    statusSetzen(editor, farbe);
  }
</script>

{#each STATUS_FARBEN as farbe (farbe)}
  <MenueEintrag role="menuitem" onmousedown={(e) => e.preventDefault()} onclick={() => waehlen(farbe)}>
    {#snippet vorn()}<span class="kt-status kt-{farbe}">{STATUS_FARB_TITEL[farbe]}</span>{/snippet}
  </MenueEintrag>
{/each}
