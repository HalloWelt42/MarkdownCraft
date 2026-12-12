<!--
  Eingabe eines Kommentars: neuer Kommentar, Antwort oder Bearbeiten. Das Feld wächst mit dem Text,
  Mod+Enter speichert, Esc bricht ab. Kompakt (Antwort) zeigt die Tasten erst, wenn etwas dasteht.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { kuerzelText, passt } from '../../kern/befehle';
  import { tastatur } from '../../kern/tastaturart';
  import { T } from '../../texte/huelle';

  interface Props {
    wert?: string;
    platzhalter: string;
    beschriftung: string;
    autofokus?: boolean;
    kompakt?: boolean;
    onspeichern: (text: string) => void;
    onabbrechen?: () => void;
  }

  let { wert = '', platzhalter, beschriftung, autofokus = false, kompakt = false, onspeichern, onabbrechen }: Props = $props();

  // Startwert einmal übernehmen; danach gehört der Text der Eingabe.
  const anfang = (() => wert)();
  let text = $state(anfang);
  let feld = $state<HTMLTextAreaElement | null>(null);
  const leer = $derived(text.trim() === '');

  function hoehe(): void {
    if (!feld) return;
    feld.style.height = 'auto';
    feld.style.height = `${feld.scrollHeight}px`;
  }

  onMount(() => {
    hoehe();
    if (autofokus) {
      feld?.focus({ preventScroll: true });
      feld?.setSelectionRange(text.length, text.length);
      feld?.scrollIntoView({ block: 'nearest' });
    }
  });

  function speichern(): void {
    if (leer) return;
    onspeichern(text);
    text = '';
    queueMicrotask(hoehe);
  }

  function abbrechen(): void {
    text = anfang;
    queueMicrotask(hoehe);
    onabbrechen?.();
  }

  function taste(e: KeyboardEvent): void {
    if (passt(e, 'Mod+Enter')) {
      e.preventDefault();
      speichern();
    } else if (e.key === 'Escape' && (onabbrechen || text !== anfang)) {
      e.preventDefault();
      e.stopPropagation();
      abbrechen();
    }
  }
</script>

<div class="eingabe">
  <textarea
    use:tastatur={'fliesstext'}
    bind:this={feld}
    bind:value={text}
    class="kt-eingabe"
    rows="1"
    placeholder={platzhalter}
    aria-label={beschriftung}
    onkeydown={taste}
    oninput={hoehe}
  ></textarea>
  {#if !kompakt || !leer}
    <div class="tasten">
      {#if onabbrechen || kompakt}
        <button class="kt-knopf flach" onclick={abbrechen}>{T.kommentare.abbrechen}</button>
      {/if}
      <button class="kt-knopf primaer" disabled={leer} title={T.kommentare.tastenHinweis(kuerzelText('Mod+Enter'))} onclick={speichern}>
        {T.kommentare.speichern}
      </button>
    </div>
  {/if}
</div>

<style>
  .eingabe { display: flex; flex-direction: column; gap: var(--kt-abstand-2); }
  textarea {
    display: block;
    min-height: calc(var(--kt-knopf) + 0.5rem);
    max-height: 16rem;
    padding: var(--kt-abstand-2);
    line-height: 1.4;
    resize: none;
    overflow-y: auto;
  }
  .tasten { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: var(--kt-abstand-2); }
</style>
