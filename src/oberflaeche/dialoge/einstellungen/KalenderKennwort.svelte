<!--
  Kennwort des Notizkalenders in den Einstellungen: festlegen oder ändern. Gespeichert wird nur der
  Fingerabdruck (`kalender/kennwort.ts`); zum Ändern braucht es das bisherige Kennwort.
-->
<script lang="ts">
  import { abdruckBilden, KENNWORT_MINDESTENS, kennwortPasst } from '../../../kalender/kennwort';
  import { einstellungen } from '../../../kern/einstellungen.svelte';
  import { tastatur } from '../../../kern/tastaturart';
  import { T } from '../../../texte/huelle';
  import { melden } from '../../zustand/meldungen.svelte';

  const K = T.kalender.kennwort;
  let offen = $state(false);
  let alt = $state('');
  let neu = $state('');
  let wieder = $state('');
  let fehler = $state('');
  let laeuft = $state(false);
  const gesetzt = $derived(!!einstellungen.kalender.kennwort);

  function schliessen(): void {
    offen = false;
    alt = neu = wieder = fehler = '';
  }

  async function festlegen(): Promise<void> {
    fehler = '';
    if (neu.length < KENNWORT_MINDESTENS) return void (fehler = K.kurz(KENNWORT_MINDESTENS));
    if (neu !== wieder) return void (fehler = K.ungleich);
    laeuft = true;
    try {
      const bisher = einstellungen.kalender.kennwort;
      if (bisher && !(await kennwortPasst(alt, bisher))) return void (fehler = K.falsch);
      einstellungen.kalender.kennwort = await abdruckBilden(neu);
      melden(K.gesetzt, 'erfolg');
      schliessen();
    } finally {
      laeuft = false;
    }
  }
</script>

<div class="kennwort">
  <div class="kopf">
    <div class="beschreibung">
      <span class="titel"><i class="fa-solid fa-lock symbol" aria-hidden="true"></i>{K.titel}</span>
      <span class="text">{K.erklaerung}</span>
    </div>
    {#if !offen}
      <button class="kt-knopf" onclick={() => (offen = true)}>{gesetzt ? K.aendern : K.setzen}</button>
    {/if}
  </div>
  {#if offen}
    <form class="felder" onsubmit={(e) => { e.preventDefault(); void festlegen(); }}>
      {#if gesetzt}
        <label><span>{K.alt}</span><input class="kt-eingabe" type="password" autocomplete="current-password" use:tastatur={'kennung'} bind:value={alt} /></label>
      {/if}
      <label><span>{K.neu}</span><input class="kt-eingabe" type="password" autocomplete="new-password" use:tastatur={'kennung'} bind:value={neu} /></label>
      <label><span>{K.wiederholen}</span><input class="kt-eingabe" type="password" autocomplete="new-password" use:tastatur={'kennung'} bind:value={wieder} /></label>
      {#if fehler}<p class="fehler" role="alert">{fehler}</p>{/if}
      <div class="tasten">
        <button type="button" class="kt-knopf" onclick={schliessen}>{T.dialog.abbrechen}</button>
        <button type="submit" class="kt-knopf primaer" disabled={laeuft || !neu || !wieder}>{gesetzt ? K.aendern : K.setzen}</button>
      </div>
    </form>
  {/if}
</div>

<style>
  .kennwort { padding-top: var(--kt-abstand-3); }
  .kopf { display: flex; align-items: center; justify-content: space-between; gap: var(--kt-abstand-3); flex-wrap: wrap; }
  .beschreibung { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1 1 16rem; }
  .titel { font-weight: 500; }
  .symbol { margin-right: 8px; color: var(--kt-text-gedimmt); }
  .text { color: var(--kt-text-gedimmt); font-size: 0.9em; }
  .felder { display: grid; gap: var(--kt-abstand-2); margin-top: var(--kt-abstand-3); max-width: 24rem; }
  label { display: grid; gap: 4px; }
  label span { font-size: 0.9em; color: var(--kt-text-gedimmt); }
  .fehler { margin: 0; color: var(--kt-gefahr); }
  .tasten { display: flex; gap: var(--kt-abstand-2); justify-content: flex-end; flex-wrap: wrap; }
</style>
