<!--
  Name für ein gemaltes Bild: selbst schreiben oder einen Vorschlag antippen. Die Vorschläge macht ein
  Bildmodell im Heimnetz; ohne Sync-Dienst bleibt das Feld für den eigenen Namen.
-->
<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import { onMount } from 'svelte';
  import { anbindungen } from '../../kern/anbindungen.svelte';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { sprache } from '../../sprachen/sprachen';
  import { T } from '../../texte/huelle';
  import { M } from '../../texte/malerei';
  import Dialog from '../bausteine/Dialog.svelte';
  import Schalter from '../bausteine/Schalter.svelte';

  let { bild, titel, antwort }: { bild: Blob; titel: string; antwort: (name: string | null) => void } = $props();

  const B = M.bildname;
  /** So viele Zeilen stehen von Anfang an, damit beim Eintreffen nichts springt. */
  const ZEILEN = 5;
  // Der Dialog lebt nur für ein Bild, sein Titel ist der Anfang des Felds.
  // svelte-ignore state_referenced_locally
  let name = $state(titel);
  let vorschlaege = $state.raw<string[]>([]);
  let hinweis = $state('');
  let laeuft = $state(false);
  let abbruch: AbortController | null = null;

  const bereit = $derived(anbindungen.kannBildnamen());
  const gut = $derived(name.trim());

  // svelte-ignore state_referenced_locally
  const url = URL.createObjectURL(bild);
  onMount(() => () => {
    abbruch?.abort();
    URL.revokeObjectURL(url);
  });
  $effect(() => {
    if (bereit) void vorschlagen();
  });

  async function vorschlagen(): Promise<void> {
    abbruch?.abort();
    const eigener = (abbruch = new AbortController());
    laeuft = true;
    hinweis = '';
    try {
      const namen = await anbindungen.bildnamenHolen(bild, sprache(), M.sammlung.fehler, eigener.signal);
      if (!eigener.signal.aborted) vorschlaege = namen;
    } catch (f) {
      if (!eigener.signal.aborted) hinweis = f instanceof Error ? f.message : M.sammlung.fehler.unlesbar;
    }
    if (abbruch === eigener) laeuft = false;
  }
</script>

<Dialog titel={B.titel} onschliessen={() => antwort(null)} breite="mittel">
  <form class="name" id="bildname" onsubmit={(e) => (e.preventDefault(), gut && antwort(gut))}>
    <div class="bild"><img src={url} alt="" /></div>
    <div class="wahl">
      <input use:tastatur={'name'} class="kt-eingabe" bind:value={name} maxlength="80" aria-label={B.eigener} data-anfang onfocus={(e) => e.currentTarget.select()} />
      <div class="kopf">
        <span>{B.vorschlaege}</span>
        <button type="button" class="kt-symbolknopf" title={B.nochmal} aria-label={B.nochmal} disabled={!bereit || laeuft} onclick={vorschlagen}><i class="fa-solid fa-rotate" aria-hidden="true"></i></button>
      </div>
      <div class="liste" style:--zeilen={ZEILEN} aria-busy={laeuft}>
        {#if laeuft}<p role="status"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> {B.sucht}</p>
        {:else if hinweis || !bereit}<p role="status">{hinweis || B.ohne}</p>
        {:else}
          {#each vorschlaege as v (v)}
            <button type="button" class="vorschlag" class:an={gut === v} aria-pressed={gut === v} onclick={() => (name = v)} ondblclick={() => antwort(v)}>{v}</button>
          {/each}
        {/if}
      </div>
    </div>
  </form>
  <div class="fragen">
    <span>{B.fragen}</span>
    <Schalter an={einstellungen.malerei.nameFragen} beschriftung={B.fragen} onwechsel={(an) => (einstellungen.malerei.nameFragen = an)} />
  </div>
  {#snippet fuss()}
    <button class="kt-knopf" onclick={() => antwort(null)}>{T.dialog.abbrechen}</button>
    <button class="kt-knopf primaer" type="submit" form="bildname" disabled={!gut}>{B.uebernehmen}</button>
  {/snippet}
</Dialog>

<style>
  .name { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); gap: var(--kt-abstand-3); }
  .bild { display: flex; align-items: center; justify-content: center; min-height: 0; border-radius: 4px; background: var(--kt-flaeche-aktiv); overflow: hidden; }
  .bild img { max-width: 100%; max-height: 16rem; object-fit: contain; }
  .wahl { display: flex; flex-direction: column; gap: var(--kt-abstand-1); min-width: 0; }
  .kopf { display: flex; align-items: center; justify-content: space-between; color: var(--kt-text-gedimmt); }
  .liste { display: flex; flex-direction: column; gap: 2px; min-height: calc(var(--zeilen) * 2.25rem + (var(--zeilen) - 1) * 2px); }
  .liste p { margin: 0; padding: var(--kt-abstand-2) 0; color: var(--kt-text-gedimmt); }
  .vorschlag { min-height: 2.25rem; padding: 0.25rem 0.6rem; border: 0; border-radius: 4px; background: var(--kt-flaeche-aktiv); color: inherit; font: inherit; text-align: left; }
  .vorschlag.an { background: var(--kt-akzent-flaeche); color: var(--kt-akzent); }
  .fragen { display: flex; align-items: center; justify-content: space-between; margin-top: var(--kt-abstand-3); }
</style>
