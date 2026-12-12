<!--
  "Speichern unter" eines Einzeldokuments: Dateiname (Vorschlag aus der Datei oder der ersten Zeile) und
  je Ort ein Knopf, als neue Datei auf dem Gerät und im Speicher des Browsers, soweit die Plattform sie anbietet,
  dazu jeder erreichbare zentrale Speicher; dort wählt der Dialog "Übernehmen" den Bereich.
-->
<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import { onMount } from 'svelte';
  import { T } from '../../texte/huelle';
  import Schwebend from '../bausteine/Schwebend.svelte';
  import { dateinameVorschlag, speicherOrte, speichernUnter, type SpeicherOrt } from '../start/oeffnen';
  import { speicherwahl } from '../dienste/speicherwahl.svelte';
  import { erreichbareSpeicher } from '../dienste/uebernehmen';
  import { dialogOeffnen } from '../zustand/dialoge.svelte';
  import { ablage, speicherRegister } from '../dienste/ablage';

  let { anker, onschliessen }: { anker: HTMLElement | null; onschliessen: () => void } = $props();

  const orte = speicherOrte();
  const zentrale = $derived(erreichbareSpeicher(speicherwahl.spalten));
  let name = $state(dateinameVorschlag());
  let feld = $state<HTMLInputElement>();

  const ORTE: Record<SpeicherOrt, { titel: string; text: string; symbol: string }> = {
    datei: { titel: T.einzel.alsDatei, text: T.einzel.alsDateiText, symbol: 'fa-regular fa-floppy-disk' },
    // In der App liegt dieser Speicher in den App-Daten, nicht im Browser.
    browser: ablage.orte.includes('app')
      ? { titel: T.einzel.inDerApp, text: T.einzel.inDerAppText, symbol: 'fa-solid fa-laptop' }
      : { titel: T.einzel.imBrowser, text: T.einzel.imBrowserText, symbol: 'fa-solid fa-globe' },
  };

  /** Im Klick weiterreichen: der Speicherdialog braucht die Nutzergeste. */
  function speichern(ort: SpeicherOrt): void {
    const wunsch = name.trim();
    if (!wunsch) return;
    onschliessen();
    void speichernUnter(ort, wunsch);
  }

  function inSpeicher(speicher: string): void {
    const wunsch = name.trim();
    if (!wunsch) return;
    onschliessen();
    dialogOeffnen({ art: 'uebernehmen', quelle: { art: 'offen', name: wunsch, speicher } });
  }

  function absenden(e: SubmitEvent): void {
    e.preventDefault();
    if (orte[0]) speichern(orte[0]);
    else if (zentrale[0]) inSpeicher(zentrale[0].eintrag.id);
  }

  onMount(() => {
    // Erreichbarkeit jetzt prüfen: Cloud und NAS stehen nur da, solange sie antworten.
    void speicherRegister.aktualisieren().catch(() => undefined);
    const punkt = name.lastIndexOf('.');
    queueMicrotask(() => feld?.setSelectionRange(0, punkt > 0 ? punkt : name.length));
  });
</script>

<Schwebend {anker} {onschliessen} art="popover" lage="unten-rechts" beschriftung={T.einzel.speichernUnter} klasse="speichern-unter">
  <form class="form" onsubmit={absenden}>
    <label class="feld">
      <span>{T.einzel.dateiname}</span>
      <!-- svelte-ignore a11y_autofocus -->
      <input use:tastatur={'name'} bind:this={feld} bind:value={name} class="kt-eingabe" autofocus />
    </label>
    <div class="orte">
      {#each orte as ort, i (ort)}
        <button class="ort" class:erster={i === 0} type="button" disabled={!name.trim()} onclick={() => speichern(ort)}>
          <i class={ORTE[ort].symbol}></i>
          <span><strong>{ORTE[ort].titel}</strong><span>{ORTE[ort].text}</span></span>
        </button>
      {/each}
      {#each zentrale as z, i (z.eintrag.id)}
        <button class="ort" class:erster={orte.length === 0 && i === 0} type="button" disabled={!name.trim()} onclick={() => inSpeicher(z.eintrag.id)}>
          <i class={z.eintrag.symbol}></i>
          <span><strong>{z.eintrag.name}</strong><span>{T.speichern.zentralText}</span></span>
        </button>
      {/each}
    </div>
  </form>
</Schwebend>

<style>
  :global(.speichern-unter) { width: min(20rem, calc(100vw - 1rem)); }
  .form {
    display: flex;
    flex-direction: column;
    gap: var(--kt-abstand-2);
    padding: var(--kt-abstand-2);
  }
  .feld { display: flex; flex-direction: column; gap: var(--kt-abstand-1); font-size: 0.85rem; color: var(--kt-text-gedimmt); }
  .feld .kt-eingabe { width: 100%; }
  .orte { display: flex; flex-direction: column; gap: 1px; }
  .ort {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-3);
    width: 100%;
    min-height: max(var(--kt-zeile), var(--kt-tippziel));
    padding: var(--kt-abstand-2) var(--kt-abstand-3);
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-text);
    text-align: left;
  }
  .ort:hover, .ort:focus-visible { background: var(--kt-flaeche-hover); }
  .ort.erster { background: var(--kt-flaeche-aktiv); }
  .ort:disabled { opacity: 0.5; cursor: default; }
  .ort > i { width: 1rem; flex: none; text-align: center; color: var(--kt-symbol); }
  .ort > span { display: flex; flex-direction: column; gap: 0.1rem; min-width: 0; }
  .ort strong { font-weight: 500; }
  .ort > span > span { color: var(--kt-text-gedimmt); font-size: 0.8rem; }
</style>
