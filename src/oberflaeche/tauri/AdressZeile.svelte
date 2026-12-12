<!--
  Eine Adresse unter "Erweitert" der Karte "Cloud": Sync-Dienst oder Cloud. Prüfen sagt, wer dort antwortet,
  und bei vertauschten Adressen in einem Satz, was hingehört (mit der Standardadresse des anderen Felds als Beispiel).
  Übernehmen gilt sofort, ohne Neustart; "Standard" holt die Adresse zurück, die diese Version mitbringt (nur, wenn
  gerade eine andere gilt).
-->
<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import { TAURI_TEXTE } from '../../texte/tauri';
  import ZustandsLampe from '../bausteine/ZustandsLampe.svelte';
  import { befundLampe, herkunftVon, pruefBefund, type AdressFeld, type PruefBefund } from './sync';
  import { appZugang } from './zugang.svelte';

  let {
    feld,
    wert,
    standard,
    beispiel = '',
  }: {
    feld: AdressFeld;
    /** Adresse, die gilt. */
    wert: string | undefined;
    /** Adresse, die diese Version mitbringt. */
    standard: string | undefined;
    /** Was stattdessen hierher gehört, wenn hier das andere steht (Standardadresse des anderen Felds). */
    beispiel?: string;
  } = $props();

  const E = TAURI_TEXTE.erweitert;

  let eingabe = $state('');
  let geladen = $state<string | undefined>(undefined);
  let prueft = $state(false);
  let befund = $state<PruefBefund | null>(null);
  let abgelehnt = $state(false);

  // Kommt ein neuer Wert von der Rust-Seite, steht er im Feld.
  $effect.pre(() => {
    if (wert !== geladen) {
      geladen = wert;
      eingabe = wert ?? '';
    }
  });

  const leer = $derived(eingabe.trim() === '');
  const gueltig = $derived(leer || herkunftVon(eingabe) !== undefined);
  const geaendert = $derived(leer ? !!wert : herkunftVon(eingabe) !== herkunftVon(wert));
  const standardMoeglich = $derived(!!standard && herkunftVon(standard) !== herkunftVon(wert));
  const befundText = $derived(
    befund === 'fremd' ? E.befund.fremd[feld] : befund === 'vertauscht' ? E.befund.vertauscht[feld](beispiel) : befund ? E.befund[befund] : '',
  );

  async function pruefen(): Promise<void> {
    if (!herkunftVon(eingabe)) {
      abgelehnt = true;
      return;
    }
    prueft = true;
    const art = await appZugang().pruefen(eingabe);
    prueft = false;
    befund = art ? pruefBefund(feld, art) : null;
    abgelehnt = art === null;
  }

  async function uebernehmen(neu: string): Promise<void> {
    befund = null;
    abgelehnt = false;
    if (!(await appZugang().adresseSetzen(feld, neu))) {
      abgelehnt = true;
      return;
    }
    if (neu.trim()) await pruefen();
  }

  function tasteImFeld(e: KeyboardEvent): void {
    if (e.key === 'Enter' && geaendert && gueltig) {
      e.preventDefault();
      void uebernehmen(eingabe);
    }
  }
</script>

<div class="adresse">
  <div class="zeile">
    <label class="etikett" for="adresse-{feld}">{E[feld]}</label>
    <input
      use:tastatur={'adresse'}
      id="adresse-{feld}"
      class="kt-eingabe"
      type="url"
      autocomplete="off"
      placeholder={E.platzhalter[feld]}
      bind:value={eingabe}
      oninput={() => ((befund = null), (abgelehnt = false))}
      onkeydown={tasteImFeld}
    />
    <span class="tasten">
      <button class="kt-knopf flach" type="button" disabled={prueft || leer} onclick={pruefen}>
        <i class="fa-solid fa-rotate" class:fa-spin={prueft} aria-hidden="true"></i>{prueft ? E.prueft : E.pruefen}
      </button>
      <button class="kt-knopf primaer" type="button" disabled={!geaendert || !gueltig} onclick={() => void uebernehmen(eingabe)}>{E.uebernehmen}</button>
      {#if standardMoeglich}
        <button class="kt-knopf flach" type="button" onclick={() => void uebernehmen(standard ?? '')}>{E.standard}</button>
      {/if}
    </span>
  </div>
  {#if befund}
    <p class="meldung" role="status"><ZustandsLampe farbe={befundLampe(befund)} text={befundText} /></p>
  {:else if abgelehnt || !gueltig}
    <p class="meldung">{E.ungueltig}</p>
  {/if}
</div>

<style>
  .adresse { display: flex; flex-direction: column; gap: var(--kt-abstand-1); }
  .zeile { display: flex; flex-wrap: wrap; align-items: center; gap: var(--kt-abstand-2); }
  .etikett { flex: 0 0 8.5rem; font-size: 0.85rem; }
  .zeile input { flex: 1 1 14rem; min-width: 0; }
  .tasten { display: inline-flex; flex-wrap: wrap; gap: var(--kt-abstand-2); }
  .meldung {
    display: flex;
    margin: 0;
    color: var(--kt-text-gedimmt);
    font-size: 0.85rem;
  }
</style>
