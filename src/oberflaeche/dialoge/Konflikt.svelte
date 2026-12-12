<!-- Konflikt: beide Versionen nebeneinander, "Meine behalten" oder "Datei übernehmen". -->
<script lang="ts">
  import { dokumente } from '../../kern/dokument.svelte';
  import { T } from '../../texte/huelle';
  import Dialog from '../bausteine/Dialog.svelte';
  import { dialogSchliessen } from '../zustand/dialoge.svelte';
  import { aktuellerText, vonAussenSetzen } from '../dienste/text';

  const meine = aktuellerText();
  const datei = $derived(dokumente.zustand.aktuell?.fremdText ?? '');

  async function loesen(wahl: 'meine' | 'datei'): Promise<void> {
    dialogSchliessen();
    await dokumente.konfliktLoesen(wahl);
    if (wahl === 'datei') vonAussenSetzen(dokumente.zustand.aktuell?.text ?? datei);
  }
</script>

<Dialog titel={T.konflikt.titel} onschliessen={dialogSchliessen} breite="breit">
  <p class="text">{T.konflikt.text}</p>
  <div class="vergleich">
    <section>
      <h3>{T.konflikt.meine}</h3>
      <pre>{meine}</pre>
    </section>
    <section>
      <h3>{T.konflikt.datei}</h3>
      <pre>{datei}</pre>
    </section>
  </div>

  {#snippet fuss()}
    <button class="kt-knopf flach" onclick={dialogSchliessen}>{T.konflikt.spaeter}</button>
    <button class="kt-knopf" onclick={() => loesen('datei')}>{T.konflikt.dateiUebernehmen}</button>
    <button class="kt-knopf primaer" data-anfang="ja" onclick={() => loesen('meine')}>{T.konflikt.meineBehalten}</button>
  {/snippet}
</Dialog>

<style>
  .text { margin: 0 0 var(--kt-abstand-3); color: var(--kt-text-leiste); }
  .vergleich {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
    gap: var(--kt-abstand-3);
  }
  section { min-width: 0; }
  h3 {
    margin: 0 0 var(--kt-abstand-1);
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--kt-text-gedimmt);
  }
  pre {
    margin: 0;
    max-height: 22rem;
    overflow: auto;
    padding: var(--kt-abstand-2) var(--kt-abstand-3);
    border-radius: 4px;
    background: var(--kt-flaeche-code);
    font-family: var(--kt-schrift-code);
    font-size: 0.8rem;
    line-height: 1.5;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
