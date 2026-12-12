<!--
  Karte "Cloud" der Desktop-App (Einstellungen > Anbindungen). Nicht verbunden: ein Satz, das Feld für den Code
  aus der Cloud, "Verbinden" und "Cloud öffnen". Verbunden: Konto und Gerät mit "Trennen". Adressen von
  Sync-Dienst und Cloud, das Zertifikat der Zertifizierungsstelle und der Gerätename stehen unter "Erweitert"; sie sind
  vorgegeben und gelten geändert sofort. Den Schlüssel kennt nur die Rust-Seite (`zugang.svelte.ts`).
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { tastatur } from '../../kern/tastaturart';
  import { TauriAblage } from '../../ablage/tauri';
  import { anbindungen } from '../../kern/anbindungen.svelte';
  import { TAURI_TEXTE } from '../../texte/tauri';
  import ZustandsLampe from '../bausteine/ZustandsLampe.svelte';
  import { ablage } from '../dienste/ablage';
  import { melden } from '../zustand/meldungen.svelte';
  import AdressZeile from './AdressZeile.svelte';
  import { einbettungen } from './einbettungen.svelte';
  import KoppelFormular from './KoppelFormular.svelte';
  import { kartenLampe, kartenZustand } from './sync';
  import { appZugang, zugang, type ZugangFehler } from './zugang.svelte';

  const T = TAURI_TEXTE.cloud;
  const E = TAURI_TEXTE.erweitert;
  const H = TAURI_TEXTE.zertifizierungsstelle;
  const N = TAURI_TEXTE.einbettung;
  const tauri = ablage instanceof TauriAblage ? ablage : null;

  const stand = $derived(zugang.stand);
  const konfiguration = $derived(zugang.konfiguration);
  const kopf = $derived(kartenZustand(stand, anbindungen.dienst));
  const lampe = $derived(kartenLampe(kopf));
  // Fehlt eine Adresse, steht "Erweitert" von selbst offen: ohne Sync-Dienst geht Verbinden nicht, ohne Cloud
  // nicht der Weg zu ihrer Seite Geräte.
  const adresseFehlt = $derived(konfiguration !== null && (!konfiguration.syncDienst || !konfiguration.cloud));
  let erweitertGewaehlt = $state<boolean | null>(null);
  const erweitert = $derived(erweitertGewaehlt ?? adresseFehlt);
  // Trennen erst nach ausdrücklicher Bestätigung in der Karte (der Dialog bleibt offen).
  let trennenFragen = $state(false);
  let zertifizierungsstelleFehler = $state<ZugangFehler | null>(null);

  onMount(() => {
    if (tauri) void appZugang().auffrischen();
  });

  async function trennen(): Promise<void> {
    trennenFragen = false;
    const r = await appZugang().abmelden();
    if (!r) melden(T.fehler.unbekannt, 'fehler');
    else melden(r.getrennt ? T.getrennt : T.nichtGetrennt, r.getrennt ? 'erfolg' : 'info');
  }

  async function zertifizierungsstelleWaehlen(): Promise<void> {
    zertifizierungsstelleFehler = null;
    const r = await appZugang().zertifizierungsstelleWaehlen(H.dialog, H.filter);
    if (!r.ok) zertifizierungsstelleFehler = r.fehler;
  }
</script>

{#if tauri}
  <article class="karte" aria-labelledby="cloud-titel">
    <div class="kopf">
      <i class="symbol fa-solid fa-cloud" aria-hidden="true"></i>
      <span class="titel" id="cloud-titel">{T.titel}</span>
      <ZustandsLampe farbe={lampe} text={T.zustand[kopf]} />
    </div>
    {#if stand?.konto}
      <p class="meldung">
        <span>{T.verbunden(stand.konto, stand.geraet?.name ?? '')}</span>
        {#if !trennenFragen}<button class="kt-knopf flach" onclick={() => (trennenFragen = true)}>{T.trennen}</button>{/if}
      </p>
      {#if trennenFragen}
        <p class="meldung">{T.trennenFrage.text(stand.geraet?.name ?? '')}</p>
        <p class="meldung">
          <button class="kt-knopf flach" onclick={() => (trennenFragen = false)}>{T.trennenFrage.abbrechen}</button>
          <button class="kt-knopf gefahr" onclick={trennen}>{T.trennenFrage.knopf}</button>
        </p>
      {/if}
    {:else if stand && !stand.verfuegbar}
      <p class="meldung">{konfiguration?.syncDienst ? T.ohneTresor : T.ohneDienst}</p>
    {:else if stand}
      {#if stand.ungueltig}<p class="meldung">{T.neu}</p>{/if}
      <KoppelFormular />
    {/if}

    <button class="kt-knopf flach aufklappen" aria-expanded={erweitert} aria-controls="cloud-erweitert" onclick={() => (erweitertGewaehlt = !erweitert)}>
      <i class="fa-solid {erweitert ? 'fa-chevron-down' : 'fa-chevron-right'}" aria-hidden="true"></i>{E.titel}
    </button>
    {#if erweitert && konfiguration}
      <div class="erweitert" id="cloud-erweitert">
        <!-- Ein Prüfergebnis gilt nur für die Verbindung, unter der es entstand. -->
        {#key stand?.konto}
          <AdressZeile feld="syncDienst" wert={konfiguration.syncDienst} standard={konfiguration.standard.syncDienst} beispiel={konfiguration.standard.syncDienst} />
          <AdressZeile feld="cloud" wert={konfiguration.cloud} standard={konfiguration.standard.cloud} beispiel={konfiguration.standard.cloud} />
        {/key}
        {#if stand}
          <div class="zeile">
            <span class="etikett">{H.titel}</span>
            <span class="wert">{H.quelle[stand.vertrauen.quelle]}</span>
            <span class="tasten">
              <button class="kt-knopf flach" onclick={zertifizierungsstelleWaehlen}>{H.waehlen}</button>
              {#if stand.vertrauen.quelle === 'einstellung'}
                <button class="kt-knopf flach" onclick={() => void appZugang().zertifizierungsstelleZuruecksetzen()}>{H.zuruecksetzen}</button>
              {/if}
            </span>
          </div>
          {#if stand.vertrauen.unlesbar}<p class="meldung">{H.unlesbar}</p>{/if}
          {#if zertifizierungsstelleFehler}<p class="meldung" role="alert">{T.fehler[zertifizierungsstelleFehler.art]}</p>{/if}
          {#if !stand.konto}
            <div class="zeile">
              <label class="etikett" for="cloud-geraet">{E.geraet}</label>
              <input
                use:tastatur={'name'}
                id="cloud-geraet"
                class="kt-eingabe"
                autocomplete="off"
                maxlength="60"
                placeholder={T.geraetVorschlag(stand.rechner)}
                bind:value={zugang.geraetename}
              />
            </div>
          {/if}
        {/if}
      </div>
    {/if}
    {#if stand?.konto && einbettungen.neustartNoetig}
      <p class="meldung">
        {N.neustart}
        <button class="kt-knopf flach" onclick={() => void tauri.neuStarten()}>{N.neustarten}</button>
      </p>
    {/if}
  </article>
{/if}

<style>
  .karte {
    display: flex;
    flex-direction: column;
    gap: var(--kt-abstand-2);
    padding: var(--kt-abstand-3) 0;
    border-bottom: 1px solid var(--kt-linie);
  }
  .kopf { display: flex; flex-wrap: wrap; align-items: center; gap: var(--kt-abstand-2) var(--kt-abstand-3); }
  .symbol { width: 1.25rem; text-align: center; color: var(--kt-symbol); }
  .titel { font-weight: 500; flex: 1 1 12rem; min-width: 0; }
  .meldung {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--kt-abstand-2);
    margin: 0;
    color: var(--kt-text-gedimmt);
    font-size: 0.85rem;
  }
  .aufklappen { align-self: flex-start; }
  .erweitert {
    display: flex;
    flex-direction: column;
    gap: var(--kt-abstand-3);
    padding-top: var(--kt-abstand-2);
    border-top: 1px solid var(--kt-linie);
  }
  .zeile { display: flex; flex-wrap: wrap; align-items: center; gap: var(--kt-abstand-2); }
  .etikett { flex: 0 0 8.5rem; font-size: 0.85rem; }
  .wert { flex: 1 1 10rem; min-width: 0; color: var(--kt-text-gedimmt); font-size: 0.85rem; }
  .zeile input { flex: 1 1 14rem; min-width: 0; }
  .tasten { display: inline-flex; flex-wrap: wrap; gap: var(--kt-abstand-2); }
</style>
