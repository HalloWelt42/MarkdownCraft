<!--
  Neues Heft (Stufe 4) nach dem Entwurf: Name, Format (A4, A5, Quadrat), Ausrichtung (nicht bei Quadrat) und
  Papier mit Vorschau (Wahl in der Papierwahl). "Anlegen" legt das Heft mit einer ersten Seite an und öffnet sie zum Schreiben.
-->
<script lang="ts">
  import { HEFT_VORGABE, hatLage, type HeftWahl } from '../../handschrift/heft';
  import { LAGEN, SEITENFORMATE } from '../../handschrift/vorgaben';
  import { tastatur } from '../../kern/tastaturart';
  import { T } from '../../texte/huelle';
  import Dialog from '../bausteine/Dialog.svelte';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import PapierDialog from '../papier/PapierDialog.svelte';
  import PapierMuster from '../papier/PapierMuster.svelte';
  import { heftAnlegen } from './heft';

  let { onschliessen }: { onschliessen: () => void } = $props();

  let name = $state(T.handschrift.heftName);
  let wahl = $state<HeftWahl>({ ...HEFT_VORGABE, papier: $state.snapshot(einstellungen.papierwahl.neue) });
  let papierOffen = $state(false);
  let beschaeftigt = $state(false);
  const mitLage = $derived(hatLage(wahl.format));

  async function anlegen(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    if (beschaeftigt) return;
    beschaeftigt = true;
    try {
      onschliessen();
      await heftAnlegen(name, wahl);
    } finally {
      beschaeftigt = false;
    }
  }
</script>

<Dialog titel={T.handschrift.neuesHeft} {onschliessen} breite="schmal">
  <form id="heft-anlegen" class="form" onsubmit={anlegen}>
    <label class="feld">
      <span class="beschriftung">{T.handschrift.name}</span>
      <!-- Der vorgeschlagene Name ist markiert: Tippen ersetzt ihn. -->
      <input use:tastatur={'name'} class="kt-eingabe" bind:value={name} data-anfang="ja" onfocus={(e) => e.currentTarget.select()} />
    </label>
    <div class="feld">
      <span class="beschriftung" id="heft-format">{T.handschrift.format}</span>
      <div class="kt-segment" role="radiogroup" aria-labelledby="heft-format">
        {#each SEITENFORMATE as f (f.id)}
          <button type="button" role="radio" class:aktiv={wahl.format === f.id} aria-checked={wahl.format === f.id}
            onclick={() => (wahl.format = f.id)}>{T.handschrift.formate[f.id]}</button>
        {/each}
      </div>
    </div>
    {#if mitLage}
      <div class="feld">
        <span class="beschriftung" id="heft-lage">{T.handschrift.ausrichtung}</span>
        <div class="kt-segment" role="radiogroup" aria-labelledby="heft-lage">
          {#each LAGEN as l (l)}
            <button type="button" role="radio" class:aktiv={wahl.lage === l} aria-checked={wahl.lage === l}
              onclick={() => (wahl.lage = l)}>{T.handschrift.lagen[l]}</button>
          {/each}
        </div>
      </div>
    {/if}
    <div class="feld">
      <span class="beschriftung">{T.handschrift.papier}</span>
      <button type="button" class="papier" onclick={() => (papierOffen = true)} aria-haspopup="dialog">
        <PapierMuster papier={wahl.papier} kennung="kt-papier-heft" />
        <span>{T.papier.vorlagen[wahl.papier.vorlage] ?? wahl.papier.vorlage}<br /><span class="kt-gedimmt kt-klein">{T.papier.sorten[wahl.papier.sorte]}</span></span>
      </button>
    </div>
  </form>

  {#snippet fuss()}
    <button class="kt-knopf" type="button" onclick={onschliessen}>{T.dialog.abbrechen}</button>
    <button class="kt-knopf primaer" type="submit" form="heft-anlegen" disabled={beschaeftigt}>
      <i class="fa-solid fa-plus"></i>{T.handschrift.anlegen}
    </button>
  {/snippet}
</Dialog>

{#if papierOffen}
  <PapierDialog start={wahl.papier} ziel="neue" onuebernehmen={(p) => ((wahl.papier = p), (papierOffen = false))} onschliessen={() => (papierOffen = false)} />
{/if}

<style>
  .papier { display: flex; align-items: center; gap: var(--kt-abstand-3); width: 100%; padding: var(--kt-abstand-2); border: 0; border-radius: 4px; background: var(--kt-flaeche-hover); color: var(--kt-text); text-align: left; }
  .papier:hover { background: var(--kt-flaeche-aktiv); }
  .papier :global(.muster) { width: 3rem; flex: none; }
  .form { display: flex; flex-direction: column; gap: var(--kt-abstand-3); }
  .feld { display: flex; flex-direction: column; gap: var(--kt-abstand-1); }
  .beschriftung { font-size: 0.85rem; font-weight: 500; }
  .kt-segment { display: flex; }
  .kt-segment > button { flex: 1; justify-content: center; }
  .primaer { gap: var(--kt-abstand-2); }
</style>
