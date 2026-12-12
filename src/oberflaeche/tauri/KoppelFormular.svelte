<!--
  Verbinden mit einem Code aus der Cloud: ein Satz, das Feld "Code", "Verbinden" und "Cloud öffnen" (ihre
  Seite Geräte im Standardbrowser, dort entsteht der Code). Dasselbe Formular steht in der Karte "Cloud" und im
  Dialog, um den die App bittet, wenn der Dienst eine Verbindung verlangt. Den Gerätenamen nimmt es aus "Erweitert",
  sonst aus dem Rechnernamen. Eingelöst wird der Code beim Proxy vor dem Sync-Dienst; die Adresse der
  Cloud braucht nur "Cloud öffnen".
-->
<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import { TAURI_TEXTE } from '../../texte/tauri';
  import { codeNormal, codeVollstaendig } from './sync';
  import { appZugang, zugang, type ZugangFehler } from './zugang.svelte';

  const T = TAURI_TEXTE.cloud;

  let code = $state('');
  let verbindet = $state(false);
  let fehler = $state<ZugangFehler | null>(null);

  const mitCloud = $derived(!!zugang.konfiguration?.cloud);
  const bereit = $derived(!verbindet && codeVollstaendig(code));
  const geraetename = $derived(zugang.geraetename.trim() || T.geraetVorschlag(zugang.stand?.rechner ?? ''));
  const fehlerText = $derived(fehler ? (fehler.art === 'zu_viele' ? T.warten(fehler.wartenS) : T.fehler[fehler.art]) : '');

  async function verbinden(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    if (!bereit) return;
    verbindet = true;
    fehler = null;
    const r = await appZugang().koppeln(codeNormal(code), geraetename);
    verbindet = false;
    if (r.ok) code = '';
    else fehler = r.fehler;
  }

  async function oeffnen(): Promise<void> {
    fehler = null;
    const r = await appZugang().cloudOeffnen();
    if (!r.ok) fehler = r.fehler;
  }
</script>

<form class="formular" onsubmit={verbinden}>
  <p class="text">{T.hinweis}</p>
  <div class="zeile">
    <input
      use:tastatur={'kennung'}
      class="kt-eingabe code"
      data-anfang
      autocomplete="off"
      maxlength="16"
      aria-label={T.code}
      placeholder={T.code}
      bind:value={code}
      oninput={() => (fehler = null)}
    />
    <button class="kt-knopf primaer" type="submit" disabled={!bereit}>
      {#if verbindet}<i class="fa-solid fa-rotate fa-spin" aria-hidden="true"></i>{/if}{verbindet ? T.verbindet : T.verbinden}
    </button>
    <button class="kt-knopf flach" type="button" disabled={!mitCloud} onclick={oeffnen}>
      <i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i>{T.oeffnen}
    </button>
  </div>
  {#if zugang.konfiguration && !mitCloud}<p class="meldung">{T.ohneCloud}</p>{/if}
  {#if fehler}<p class="meldung" role="alert">{fehlerText}</p>{/if}
</form>

<style>
  .formular { display: flex; flex-direction: column; gap: var(--kt-abstand-2); margin: 0; }
  .text, .meldung { margin: 0; color: var(--kt-text-gedimmt); font-size: 0.85rem; }
  .meldung { color: var(--kt-text); }
  .zeile { display: flex; flex-wrap: wrap; align-items: center; gap: var(--kt-abstand-2); }
  .code {
    flex: 0 1 11rem;
    min-width: 7rem;
    font-family: var(--kt-schrift-code);
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .code::placeholder { font-family: var(--kt-schrift-ui); letter-spacing: normal; text-transform: none; }
</style>
