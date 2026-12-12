<!--
  "Handschrift einbinden" (Stufe 6): alle Notizen des Bereichs mit Bild, Titel und Ort, Suche darüber; ein Tipp
  wählt, "Einbinden" setzt die Notiz als Bild in die Seite. Die Bilder entstehen wie auf den Kacheln des Bereichs
  Handschrift (`handschrift/vorschauen.svelte.ts`) in den Farben des Schemas.
-->
<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import { T } from '../../texte/huelle';
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import Dialog from '../bausteine/Dialog.svelte';
  import { bewertung } from '../logik/palette';
  import { notizenZurWahl } from '../dienste/handschrift-block';
  import { vorschauen } from '../handschrift/vorschauen.svelte';

  let { antwort }: { antwort: (datei: string | null) => void } = $props();

  let filter = $state('');
  let gewaehlt = $state<string | null>(null);
  const alle = $derived(notizenZurWahl());
  const liste = $derived(alle.filter((n) => !filter.trim() || bewertung(n.titel, [n.ort], filter) > 0));

  function einbinden(datei: string | null = gewaehlt): void {
    if (datei) antwort(datei);
  }
</script>

<Dialog titel={T.handschriftBlock.waehlen} onschliessen={() => antwort(null)} breite="mittel">
  {#if alle.length === 0}
    <p class="leer">{T.handschriftBlock.leer}</p>
  {:else}
    <input use:tastatur={'suche'} class="kt-eingabe filter" bind:value={filter} placeholder={T.handschriftBlock.filter} aria-label={T.handschriftBlock.filter} data-anfang="filter" />
    <ul class="notizen" aria-label={T.handschriftBlock.waehlen}>
      {#each liste as n (n.datei)}
        {@const vorschau = vorschauen.von(n.datei)}
        {#snippet ort()}{n.ort}{/snippet}
        <li>
          <!-- Aus dem Baustein: Titel und Ort brechen um, bei Enge steht das Bild frei darüber. -->
          <MenueEintrag klasse={['notiz', { gewaehlt: gewaehlt === n.datei }]} titel={n.titel} unter={n.ort ? ort : undefined}
            aria-pressed={gewaehlt === n.datei} onclick={() => (gewaehlt = n.datei)} ondblclick={() => einbinden(n.datei)}>
            {#snippet bild()}
              <span class="bild" aria-hidden="true">
                {#if vorschau?.svg}{@html vorschau.svg}{/if}
              </span>
            {/snippet}
          </MenueEintrag>
        </li>
      {:else}
        <li class="leer">{T.handschriftBlock.keine}</li>
      {/each}
    </ul>
  {/if}

  {#snippet fuss()}
    <button class="kt-knopf" onclick={() => antwort(null)}>{T.dialog.abbrechen}</button>
    <button class="kt-knopf primaer" disabled={!gewaehlt} onclick={() => einbinden()}>{T.handschriftBlock.einbinden}</button>
  {/snippet}
</Dialog>

<style>
  .filter { margin-bottom: var(--kt-abstand-2); }
  .notizen { list-style: none; margin: 0; padding: 0; max-height: 55vh; overflow-y: auto; }
  /* Das Bild steht vorn: Seine Breite begrenzt den Titel daneben (themen/basis.css). */
  .notizen { --kt-menue-vorn: 3rem; }
  .notizen :global(.notiz) { min-height: max(var(--kt-zeile), var(--kt-tippziel)); padding: var(--kt-abstand-1) var(--kt-abstand-2); font-size: inherit; }
  .notizen :global(.notiz.gewaehlt) { background: var(--kt-flaeche-aktiv); }
  .bild {
    flex: none;
    width: 3rem;
    aspect-ratio: 3 / 4;
    overflow: hidden;
    border-radius: 3px;
    background: var(--kt-flaeche-inhalt);
    box-shadow: 0 0 0 1px var(--kt-linie);
  }
  .bild :global(svg) { display: block; width: 100%; height: 100%; }
  .notizen :global(.notiz .kt-menue-titel) { font-size: 0.95rem; }
  .notizen :global(.notiz .kt-menue-unter) { font-size: 0.8rem; }
  .leer { margin: 0; padding: var(--kt-abstand-3) var(--kt-abstand-2); color: var(--kt-text-gedimmt); font-size: 0.9rem; }
</style>
