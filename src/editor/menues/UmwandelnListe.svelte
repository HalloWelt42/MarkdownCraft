<!-- Liste der Blocktypen ("Umwandeln in"); der aktuelle Typ ist fett mit Haken. -->
<script lang="ts">
  import MenueEintrag from './MenueEintrag.svelte';
  import type { Editor } from '@tiptap/core';
  import { aktuellerBlocktyp, verfuegbareBlocktypen, type Blocktyp } from './aktionen';

  let {
    editor,
    fertig,
    umwandeln,
    stand = 0,
  }: {
    editor: Editor;
    fertig: () => void;
    /** Abweichende Wirkung, etwa für den Block am Griff. */
    umwandeln?: (b: Blocktyp) => void;
    /** Zähler der Editorzustände, damit die Liste neu bewertet wird. */
    stand?: number;
  } = $props();

  const typen = $derived.by(() => {
    void stand;
    return verfuegbareBlocktypen(editor);
  });
  const aktuell = $derived.by(() => {
    void stand;
    return aktuellerBlocktyp(editor);
  });

  function waehlen(b: Blocktyp) {
    fertig();
    if (umwandeln) umwandeln(b);
    else b.umwandeln(editor);
  }
</script>

{#each typen as b (b.id)}
  <MenueEintrag klasse={{ aktiv: aktuell?.id === b.id }} symbol={b.symbol} titel={b.titel} haken={aktuell?.id === b.id} role="menuitemradio" aria-checked={aktuell?.id === b.id} onmousedown={(e) => e.preventDefault()} onclick={() => waehlen(b)} />
{/each}
