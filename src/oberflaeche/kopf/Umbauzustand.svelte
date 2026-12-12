<!--
  Vorgemerkte Umbauten im Kopf, neben Netz und Speicherzustand: ruhig "2 vorgemerkt", solange sie warten,
  merklich "1 zu klären", wenn der Speicher eine Handlung beim Nachholen nicht annimmt. Ein Tipp öffnet die Liste.
  Schmal steht nur das Symbol mit der Zahl.
-->
<script lang="ts">
  import { T } from '../../texte/huelle';
  import { dialogOeffnen } from '../zustand/dialoge.svelte';
  import { umbauStand } from '../dienste/umbauten.svelte';

  const anzahl = $derived(umbauStand.liste.length);
  const klaeren = $derived(umbauStand.zuKlaeren);
</script>

{#if anzahl > 0}
  {#if klaeren > 0}
    <button class="merklich zeiger" title={T.umbau.klaerenTitel} aria-label="{T.umbau.klaeren(klaeren)}. {T.umbau.klaerenTitel}"
      onclick={() => dialogOeffnen({ art: 'umbauten' })}>
      <i class="fa-solid fa-circle-question" aria-hidden="true"></i><span class="zahl">{klaeren}</span><span class="lang">{T.umbau.klaerenKurz}</span>
    </button>
  {:else}
    <button class="ruhig zeiger" title={T.umbau.vorgemerktTitel} aria-label="{T.umbau.vorgemerkt(anzahl)}. {T.umbau.vorgemerktTitel}"
      onclick={() => dialogOeffnen({ art: 'umbauten' })}>
      <i class="fa-regular fa-clock" aria-hidden="true"></i><span class="zahl">{anzahl}</span><span class="lang">{T.umbau.vorgemerktKurz}</span>
    </button>
  {/if}
{/if}

<style>
  .ruhig, .merklich {
    display: inline-flex;
    align-items: center;
    gap: var(--kt-abstand-1);
    padding: 0 var(--kt-abstand-1);
    border: 0;
    background: transparent;
    font: inherit;
    white-space: nowrap;
  }
  .ruhig { color: var(--kt-platzhalter); font-size: 0.8rem; }
  .merklich { color: var(--kt-text-leiste); font-size: 0.85rem; font-weight: 500; }
  .merklich i { color: var(--kt-akzent); }
  .zeiger {
    min-height: max(1.5rem, var(--kt-tippziel));
    min-width: var(--kt-tippziel);
    justify-content: center;
    cursor: pointer;
    border-radius: 4px;
  }
  .zeiger:hover, .zeiger:focus-visible { background: var(--kt-flaeche-hover); }
  @media (max-width: 48rem) {
    .lang { display: none; }
  }
</style>
