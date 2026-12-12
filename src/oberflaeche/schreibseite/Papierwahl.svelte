<!--
  Papier des Blatts: Blanko, Liniert, Kariert, Punktiert mit Vorschau, dazu die Zeilenhöhe (Eng, Normal,
  Weit; Kästchen und Punkte im halben Abstand). Jede Wahl ist ein Befehl und lässt sich zurücknehmen.
-->
<script lang="ts">
  import type { Papier } from '../../handschrift/modell';
  import { ZEILENHOEHEN } from '../../handschrift/vorgaben';
  import { T } from '../../texte/huelle';
  import Schwebend from '../bausteine/Schwebend.svelte';
  import PapierKacheln from './PapierKacheln.svelte';
  import { schreibzustand } from './zustand.svelte';

  let { anker, onschliessen }: { anker: HTMLElement | null; onschliessen: () => void } = $props();

  const papier = $derived.by<Papier | null>(() => {
    void schreibzustand.stand;
    return schreibzustand.flaeche?.blatt.papier ?? null;
  });

  function setzen(neu: Partial<Papier>): void {
    const f = schreibzustand.flaeche;
    if (!f || !papier) return;
    f.papierSetzen({ ...papier, ...neu });
  }
</script>

<Schwebend {anker} {onschliessen} lage="unten-rechts" art="popover" beschriftung={T.schreibseite.papier} klasse="papierwahl">
  <h3>{T.schreibseite.papier}</h3>
  <PapierKacheln aktiv={papier?.art ?? null} zeilenhoehe={papier?.zeilenhoehe} kennung="kt-papier-wahl" beschriftung={T.schreibseite.papier}
    waehlen={(art) => setzen({ art })} />
  <h3>{T.schreibseite.zeilenhoehe}</h3>
  <div class="kt-segment" role="radiogroup" aria-label={T.schreibseite.zeilenhoehe}>
    {#each ZEILENHOEHEN as z (z.id)}
      <button class:aktiv={papier?.zeilenhoehe === z.wert} role="radio" aria-checked={papier?.zeilenhoehe === z.wert}
        onclick={() => setzen({ zeilenhoehe: z.wert })}>{T.schreibseite.zeilenhoehen[z.id]}</button>
    {/each}
  </div>
</Schwebend>

<style>
  :global(.papierwahl) { width: min(22rem, calc(100vw - 1rem)); padding: var(--kt-abstand-3); }
  h3 { margin: 0 0 var(--kt-abstand-2); font-size: 0.75rem; font-weight: 600; color: var(--kt-text-gedimmt); }
  h3:not(:first-child) { margin-top: var(--kt-abstand-3); }
  .kt-segment { display: flex; }
  .kt-segment > button { flex: 1; justify-content: center; }
</style>
