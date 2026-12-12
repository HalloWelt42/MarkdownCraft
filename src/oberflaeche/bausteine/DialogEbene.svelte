<!--
  Ebene der Dialoge in der Wurzel der Hülle: sagt jedem Dialog darin, ob gerade etwas über ihm liegt (die
  Hilfe). Ein verdeckter Dialog bleibt offen, samt Eingaben, und ist danach unverändert wieder da. Dialoge außerhalb
  dieser Ebene (etwa die Anmeldung der App) sind nie verdeckt.
-->
<script module lang="ts">
  import { getContext, setContext, type Snippet } from 'svelte';

  const SCHLUESSEL = Symbol('dialog-ebene');

  /** Für `Dialog.svelte`: liefert, ob der Dialog gerade verdeckt ist; außerhalb der Ebene nie. */
  export function dialogVerdeckt(): () => boolean {
    return getContext<(() => boolean) | undefined>(SCHLUESSEL) ?? (() => false);
  }
</script>

<script lang="ts">
  let { verdeckt, children }: { verdeckt: boolean; children: Snippet } = $props();

  setContext(SCHLUESSEL, () => verdeckt);
</script>

{@render children()}
