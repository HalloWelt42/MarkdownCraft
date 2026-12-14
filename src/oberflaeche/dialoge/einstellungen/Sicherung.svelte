<!--
  Reiter "Sicherung" der Einstellungen (Entwurf Sicherung 01): alles in diesem Browser als ZIP sichern,
  Erinnerung an die letzte Sicherung, eine Sicherung zum Einspielen wählen (Vorschau im Dialog, nichts wird überschrieben).
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { einstellungen, SICHERUNG_ERINNERN_STUFEN } from '../../../kern/einstellungen.svelte';
  import { T } from '../../../texte/huelle';
  import { groesseText } from '../../../texte/editor-medien';
  import { dateienWaehlen } from '../../../editor/erweiterungen/medien/bedienung/dateiwahl';
  import { dokumenteMoeglich, sicherung, zeitpunkt } from '../../sicherung/sicherung.svelte';
  import { dialogOeffnen } from '../../zustand/dialoge.svelte';

  const S = T.sicherung;
  onMount(() => void sicherung.umfangZaehlen());

  const zuletzt = $derived(sicherung.zuletzt === null ? null : zeitpunkt(sicherung.zuletzt));
  const stufen = $derived([...new Set<number>([...SICHERUNG_ERINNERN_STUFEN, einstellungen.sicherungErinnernTage])]);

  async function waehlen(): Promise<void> {
    const [datei] = await dateienWaehlen({ typen: '.zip,application/zip', mehrere: false });
    if (!datei) return;
    const gelesen = await sicherung.lesen(datei);
    if (gelesen) dialogOeffnen({ art: 'sicherung', gelesen, dateiname: datei.name });
  }
</script>

<div class="abschnitt">
  <h3 class="unterkopf">{S.gesamt}</h3>
  <div class="zeile">
    <div class="beschreibung">
      <span class="titel">{S.allesTitel}</span>
      <span class="text">{S.allesText}</span>
      <span class="umfang" aria-live="polite">
        {#if sicherung.umfang}
          <span><b>{sicherung.umfang.bereiche}</b> {S.bereiche(sicherung.umfang.bereiche)}</span>
          {#if dokumenteMoeglich()}<span><b>{sicherung.umfang.dokumente}</b> {S.dokumente(sicherung.umfang.dokumente)}</span>{/if}
          <span><b>{sicherung.umfang.dateien}</b> {S.dateien(sicherung.umfang.dateien)}</span>
          <span><b>{groesseText(sicherung.umfang.bytes)}</b></span>
        {:else}
          <span>{S.zaehlt}</span>
        {/if}
      </span>
    </div>
    <div class="bedienung">
      <button class="kt-knopf primaer" disabled={!!sicherung.packen} onclick={() => void sicherung.herunterladen()}>
        <i class="fa-solid {sicherung.packen ? 'fa-circle-notch fa-spin' : 'fa-download'}" aria-hidden="true"></i>
        {sicherung.packen ? S.packen(sicherung.packen.fertig, sicherung.packen.gesamt) : S.herunterladen}
      </button>
    </div>
  </div>
  <div class="zeile">
    <div class="beschreibung">
      <span class="titel">{S.zuletztTitel}</span>
      <span class="text">{S.zuletztText}</span>
    </div>
    <div class="bedienung rechts">
      <span class="wann">{zuletzt ? `${zuletzt.tag}, ${zuletzt.zeit}` : S.nochNie}</span>
      <select class="kt-eingabe auswahl" aria-label={S.zuletztTitel} bind:value={einstellungen.sicherungErinnernTage}>
        {#each stufen as tage (tage)}<option value={tage}>{S.erinnern(tage)}</option>{/each}
      </select>
    </div>
  </div>
</div>

<div class="abschnitt">
  <h3 class="unterkopf">{S.einspielenKopf}</h3>
  <div class="zeile">
    <div class="beschreibung">
      <span class="titel">{S.einspielenTitel}</span>
      <span class="text">{S.einspielenText}</span>
    </div>
    <div class="bedienung">
      <button class="kt-knopf" disabled={sicherung.liest} onclick={() => void waehlen()}>
        <i class="fa-solid {sicherung.liest ? 'fa-circle-notch fa-spin' : 'fa-upload'}" aria-hidden="true"></i>
        {sicherung.liest ? S.liest : S.waehlen}
      </button>
    </div>
  </div>
</div>

<style>
  .abschnitt { margin-top: var(--kt-abstand-4); }
  .abschnitt:first-child { margin-top: 0; }
  .unterkopf { margin: 0; font-size: 0.8rem; font-weight: 600; color: var(--kt-text-gedimmt); }
  .zeile {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--kt-abstand-2) var(--kt-abstand-4);
    padding: var(--kt-abstand-3) 0;
    border-bottom: 1px solid var(--kt-linie);
  }
  .beschreibung { display: flex; flex-direction: column; gap: 0.1rem; flex: 1 1 14rem; min-width: 0; }
  .titel { font-weight: 500; }
  .text { color: var(--kt-text-gedimmt); font-size: 0.85rem; }
  .umfang { display: flex; flex-wrap: wrap; gap: var(--kt-abstand-1) var(--kt-abstand-3); margin-top: var(--kt-abstand-2); font-size: 0.85rem; }
  .umfang { color: var(--kt-text-gedimmt); font-variant-numeric: tabular-nums; }
  .umfang b { color: var(--kt-text); font-weight: 500; }
  .bedienung { display: flex; align-items: center; flex: 0 1 auto; max-width: 100%; }
  .bedienung.rechts { flex-direction: column; align-items: flex-end; gap: var(--kt-abstand-1); }
  .wann { font-variant-numeric: tabular-nums; }
  .auswahl { width: auto; min-width: 9rem; max-width: 100%; }
  .kt-knopf i { margin-right: var(--kt-abstand-1); }
</style>
