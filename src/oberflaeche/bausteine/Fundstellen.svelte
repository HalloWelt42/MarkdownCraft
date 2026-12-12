<!-- Stellen im Text je Seite (Vorschau vor Begriffs- und Linkänderungen): Titel, Satz um die Stelle, Anzahl. -->
<script lang="ts">
  import type { Fundstelle } from '../../kern/vertrag';
  import { T } from '../../texte/huelle';

  let { stellen, titel = T.dialog.stellen }: { stellen: Fundstelle[]; titel?: string } = $props();
  const summe = $derived(stellen.reduce((n, s) => n + s.anzahl, 0));
</script>

<section>
  <h3>{titel} ({T.dialog.stellenAnzahl(summe)})</h3>
  <ul class="liste">
    {#each stellen as s (s.pfad)}
      <li>
        <span class="kopf"><i class="fa-regular fa-file-lines"></i><span class="titel">{s.titel}</span><span class="anzahl">{T.dialog.stellenAnzahl(s.anzahl)}</span></span>
        {#if s.ausschnitt}<span class="ausschnitt">{s.ausschnitt}</span>{/if}
      </li>
    {/each}
  </ul>
</section>

<style>
  h3 {
    margin: 0 0 var(--kt-abstand-1);
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--kt-text-gedimmt);
  }
  .liste {
    list-style: none;
    margin: 0;
    padding: var(--kt-abstand-1) var(--kt-abstand-2);
    max-height: 14rem;
    overflow-y: auto;
    border-radius: 4px;
    background: var(--kt-flaeche-leiste);
  }
  li { padding: 0.2rem 0; font-size: 0.85rem; }
  .kopf { display: flex; align-items: baseline; gap: var(--kt-abstand-2); }
  .kopf i { flex: none; width: 1rem; text-align: center; color: var(--kt-symbol); }
  .titel { min-width: 0; overflow-wrap: anywhere; font-weight: 500; }
  .anzahl { margin-left: auto; flex: none; color: var(--kt-text-gedimmt); font-size: 0.8rem; }
  .ausschnitt { display: block; padding-left: calc(1rem + var(--kt-abstand-2)); color: var(--kt-text-gedimmt); overflow-wrap: anywhere; }
</style>
