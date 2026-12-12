<!--
  Ansichten der offenen Seite als Segment: Markdown Bearbeiten, Lesen, Quelltext; wörtlicher Text Bearbeiten und Lesen.
  Gibt es keine Wahl (Handschrift hat nur ihre Schreibseite), steht nichts da.
-->
<script lang="ts">
  import { dokumente } from '../../kern/dokument.svelte';
  import { T } from '../../texte/huelle';
  import * as aktion from '../dienste/aktionen';
  import { ansichtenFuer, ansichtGesperrt, ansichtWaehlbar, gezeigteAnsicht } from './ansichten';

  let { beschriftet }: { beschriftet: boolean } = $props();

  const dok = $derived(dokumente.zustand.aktuell);
  const gezeigt = $derived(gezeigteAnsicht(dok));
</script>

{#if dok && ansichtWaehlbar(dok)}
  <div class="kt-segment ansicht" role="radiogroup" aria-label={T.kopf.ansicht}>
    {#each ansichtenFuer(dok) as a (a.id)}
      {@const gesperrt = ansichtGesperrt(dok, a.id)}
      <button
        class:aktiv={gezeigt === a.id}
        role="radio"
        aria-checked={gezeigt === a.id}
        title={gesperrt ? T.kopf.nurQuelltext : a.titel}
        disabled={gesperrt}
        onclick={() => void aktion.ansichtSetzen(a.id)}
      >
        <i class={a.symbol}></i>{#if beschriftet}<span class="beschriftung">{a.titel}</span>{/if}
      </button>
    {/each}
  </div>
{/if}

<style>
  .ansicht button:disabled { opacity: 0.4; cursor: default; }
  .ansicht button { padding: 0 var(--kt-abstand-2); }
</style>
