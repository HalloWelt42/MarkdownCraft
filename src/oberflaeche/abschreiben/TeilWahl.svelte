<!--
  Teilung zum Abschreiben im Seitenkopf (Entwurf Abschreiben 01): Solange nicht geteilt ist, eine Taste;
  geteilt das Segment Einzeln, Nebeneinander, Untereinander (Symbole, die Namen als Hinweis; mit Beschriftung wurde
  der Kopf so breit, dass Speicherzustand und Ansicht ins Seitenmenü wanderten) und untereinander der Schalter Mitschrift. Nebeneinander
  gibt es nur am Rechner mit genug Breite, sonst fehlt die Wahl (am Tablet steht die Vorlage immer oben).
-->
<script lang="ts">
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { T } from '../../texte/huelle';
  import Schalter from '../bausteine/Schalter.svelte';
  import { abschreibenAktiv, abschreibenUmschalten, abschrift, nebenMoeglich, teilen, teilungBeenden, teilungWirksam } from '../zustand/abschreiben.svelte';

  let { beschriftet }: { beschriftet: boolean } = $props();

  let ort = $state<HTMLElement | null>(null);
  const aktiv = $derived(abschreibenAktiv());
  const teilung = $derived(teilungWirksam());

  $effect(() => {
    abschrift.anker = ort;
    return () => {
      if (abschrift.anker === ort) abschrift.anker = null;
    };
  });
</script>

<div class="teilwahl" bind:this={ort}>
  {#if aktiv}
    <div class="kt-segment" role="radiogroup" aria-label={T.abschreiben.teilen}>
      <button role="radio" aria-checked="false" title={T.abschreiben.einzeln} aria-label={T.abschreiben.einzeln} onclick={teilungBeenden}>
        <i class="fa-regular fa-square"></i>
      </button>
      {#if nebenMoeglich()}
        <button class:aktiv={teilung === 'neben'} role="radio" aria-checked={teilung === 'neben'} title={T.abschreiben.neben} aria-label={T.abschreiben.neben}
          onclick={() => teilen('neben')}>
          <i class="fa-solid fa-table-columns"></i>
        </button>
      {/if}
      <button class:aktiv={teilung === 'unter'} role="radio" aria-checked={teilung === 'unter'} title={T.abschreiben.unter} aria-label={T.abschreiben.unter}
        onclick={() => teilen('unter')}>
        <i class="fa-solid fa-table-columns quer"></i>
      </button>
    </div>
    {#if teilung === 'unter'}
      <span class="mitschrift" title={T.abschreiben.mitschriftHinweis}>
        <Schalter an={einstellungen.abschreiben.mitschrift} beschriftung={T.abschreiben.mitschrift}
          onwechsel={(an) => (einstellungen.abschreiben.mitschrift = an)} />
        {#if beschriftet}<span>{T.abschreiben.mitschrift}</span>{/if}
      </span>
    {/if}
  {:else}
    <button class="kt-symbolknopf" title={T.abschreiben.teilen} aria-label={T.abschreiben.teilen} onclick={abschreibenUmschalten}>
      <i class="fa-solid fa-book-open-reader"></i>
    </button>
  {/if}
</div>

<style>
  .teilwahl { display: flex; align-items: center; gap: var(--kt-abstand-2); flex: none; }
  .kt-segment > button { padding: 0 var(--kt-abstand-2); }
  .quer { transform: rotate(90deg); }
  .mitschrift { display: inline-flex; align-items: center; gap: var(--kt-abstand-2); font-size: 0.85rem; color: var(--kt-text-gedimmt); white-space: nowrap; }
</style>
