<!--
  Nachfrage vor dem Verlassen eines Dokuments, wenn automatisches Speichern hier aus ist: welche Datei wo
  betroffen ist, dann Abbrechen (Fokus), Nicht speichern (verwirft die Änderungen) oder Speichern.
-->
<script lang="ts">
  import { T } from '../../texte/huelle';
  import Dialog from '../bausteine/Dialog.svelte';
  import type { UngesichertAnfrage, UngesichertWahl } from '../zustand/dialoge.svelte';

  let { anfrage, antwort }: { anfrage: UngesichertAnfrage; antwort: (wahl: UngesichertWahl) => void } = $props();
</script>

<Dialog titel={T.speichern.frage(anfrage.name)} onschliessen={() => antwort('abbrechen')} breite="mittel">
  <p class="text">{T.speichern.frageText}</p>
  <section>
    <h3>{T.speichern.betroffen}</h3>
    <ul class="liste">
      <li><i class="fa-regular fa-file-lines"></i><span>{anfrage.ort}</span></li>
    </ul>
  </section>

  {#snippet fuss()}
    <button class="kt-knopf" data-anfang="ja" onclick={() => antwort('abbrechen')}>{T.dialog.abbrechen}</button>
    <button class="kt-knopf gefahr" onclick={() => antwort('verwerfen')}>{T.speichern.verwerfenKnopf}</button>
    <button class="kt-knopf primaer" onclick={() => antwort('speichern')}>{T.speichern.speichernKnopf}</button>
  {/snippet}
</Dialog>

<style>
  .text { margin: 0 0 var(--kt-abstand-3); color: var(--kt-text-leiste); }
  h3 { margin: 0 0 var(--kt-abstand-1); font-size: 0.75rem; font-weight: 600; color: var(--kt-text-gedimmt); }
  .liste {
    list-style: none;
    margin: 0;
    padding: var(--kt-abstand-1) var(--kt-abstand-2);
    border-radius: 4px;
    background: var(--kt-flaeche-leiste);
  }
  li { display: flex; align-items: baseline; gap: var(--kt-abstand-2); padding: 0.15rem 0; font-size: 0.85rem; }
  li i { flex: none; width: 1rem; text-align: center; color: var(--kt-symbol); }
  li span { min-width: 0; overflow-wrap: anywhere; }
</style>
