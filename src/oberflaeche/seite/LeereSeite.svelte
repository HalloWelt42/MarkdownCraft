<!-- Vorschläge für eine leere Seite: Leer, Notiz, Aufgaben, Besprechung. -->
<script lang="ts">
  import { T } from '../../texte/huelle';
  import { VORLAGEN, type VorlagenId } from '../../inhalte/vorlagen';
  import { rumpfErsetzen } from '../logik/vorspann';
  import { sitzung } from '../zustand/sitzung.svelte';
  import { aktuellerText, textErsetzen } from '../dienste/text';

  let { onfertig }: { onfertig: () => void } = $props();

  const WAHL: { id: VorlagenId | 'leer'; symbol: string }[] = [
    { id: 'leer', symbol: 'fa-regular fa-file' },
    { id: 'notiz', symbol: 'fa-regular fa-note-sticky' },
    { id: 'aufgaben', symbol: 'fa-solid fa-list-check' },
    { id: 'besprechung', symbol: 'fa-solid fa-users' },
  ];

  function waehlen(id: VorlagenId | 'leer'): void {
    if (id !== 'leer') textErsetzen(rumpfErsetzen(aktuellerText(), VORLAGEN[id]()));
    onfertig();
    queueMicrotask(() => sitzung.editor?.fokus());
  }
</script>

<div class="leer kt-nicht-drucken">
  <p>{T.seite.leer}</p>
  <div class="wahl">
    {#each WAHL as w (w.id)}
      <button class="kt-knopf flach" onclick={() => waehlen(w.id)}>
        <i class={w.symbol}></i>{T.seite.vorlagen[w.id]}
      </button>
    {/each}
  </div>
</div>

<style>
  .leer {
    margin-top: var(--kt-abstand-4);
    color: var(--kt-text-gedimmt);
    font-size: 0.9rem;
  }
  p { margin: 0 0 var(--kt-abstand-2); }
  .wahl {
    display: flex;
    flex-wrap: wrap;
    gap: var(--kt-abstand-1);
  }
  .wahl :global(i) { color: var(--kt-symbol); }
</style>
