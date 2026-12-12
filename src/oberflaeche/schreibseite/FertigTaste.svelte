<!--
  "Fertig" im Kopf der Schreibseite (Stufe 6): nur wenn die Notiz aus einem Handschrift-Block einer Textseite
  geöffnet wurde; führt dorthin zurück, an die alte Stelle. Steht hinter dem Seitenmenü und wandert nie ins Menü,
  damit der Weg zurück auch am Telefon und mit großer Schrift sichtbar bleibt; im schlanken Kopf (Telefon) nur mit Haken.
-->
<script lang="ts">
  import { dokumente } from '../../kern/dokument.svelte';
  import { T } from '../../texte/huelle';
  import { zurueckZurSeite } from '../dienste/handschrift-block';
  import { anzeige } from '../zustand/anzeige.svelte';
  import { sitzung } from '../zustand/sitzung.svelte';

  const pfad = $derived(dokumente.zustand.aktuell?.pfad);
  const rueckkehr = $derived(sitzung.rueckkehr && sitzung.rueckkehr.zu === pfad ? sitzung.rueckkehr : null);
  const schlank = $derived(anzeige.aufteilung.kopf === 'schlank');
</script>

{#if rueckkehr}
  <button class="kt-knopf primaer fertig" class:schlank title={T.handschriftBlock.zurueck(rueckkehr.titel)} aria-label={T.handschriftBlock.fertig}
    onclick={() => void zurueckZurSeite()}>
    <i class="fa-solid fa-check"></i>{#if !schlank}{T.handschriftBlock.fertig}{/if}
  </button>
{/if}

<style>
  .fertig { flex: none; }
  .fertig.schlank { min-width: var(--kt-tippziel); justify-content: center; padding: 0; }
</style>
