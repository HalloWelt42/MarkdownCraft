<!-- Ausrichtung des Absatzes (Blasenmenü, Werkzeugleiste); die aktuelle ist fett mit Haken. -->
<script lang="ts">
  import MenueEintrag from './MenueEintrag.svelte';
  import type { Editor } from '@tiptap/core';
  import { aktuelleAusrichtung, ausrichten, ausrichtungen, type Ausrichtung } from './aktionen';

  let {
    editor,
    fertig,
    stand = 0,
  }: {
    editor: Editor;
    fertig: () => void;
    /** Zähler der Editorzustände, damit die Liste neu bewertet wird. */
    stand?: number;
  } = $props();

  const liste = $derived.by(() => {
    void stand;
    return ausrichtungen(editor);
  });
  const aktuell = $derived.by(() => {
    void stand;
    return aktuelleAusrichtung(editor);
  });

  function waehlen(a: Ausrichtung) {
    fertig();
    ausrichten(editor, a.id);
  }
</script>

{#each liste as a (a.id)}
  <MenueEintrag klasse={{ aktiv: aktuell === a.id }} symbol={a.symbol} titel={a.titel} haken={aktuell === a.id} role="menuitemradio" aria-checked={aktuell === a.id} onmousedown={(e) => e.preventDefault()} onclick={() => waehlen(a)} />
{/each}
