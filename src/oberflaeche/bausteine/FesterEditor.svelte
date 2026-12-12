<!--
  Hält einen Editor für Kinder fest, die ihn auch beim Abbau noch brauchen (Werkzeugleiste, Suchen und
  Ersetzen). `sitzung.editor` ist zu diesem Zeitpunkt schon leer; ein neuer Editor baut über {#key} neu auf.
-->
<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import type { MarkdownCraftEditor } from '../../editor/vertrag';

  let { editor, children }: { editor: MarkdownCraftEditor; children: Snippet<[MarkdownCraftEditor]> } = $props();

  const fest = untrack(() => editor);
</script>

{@render children(fest)}
