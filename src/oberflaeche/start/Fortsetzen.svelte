<!--
  Ruhige Seite, wenn die Adresse einen Bereich nennt, dessen Ordner der Browser erst nach einem Klick
  wieder freigibt (nach Neuladen oder aus einem Lesezeichen). Ein Knopf, danach geht es an derselben Stelle weiter.
-->
<script lang="ts">
  import { T } from '../../texte/huelle';
  import { fortsetzen, wartenAufgeben, type Wartend } from '../dienste/adresse.svelte';

  let { wartend }: { wartend: Wartend } = $props();
  let beschaeftigt = $state(false);

  async function weiter(): Promise<void> {
    if (beschaeftigt) return;
    beschaeftigt = true;
    try {
      await fortsetzen();
    } finally {
      beschaeftigt = false;
    }
  }
</script>

<main class="fortsetzen" id="inhalt">
  <div class="mitte">
    <span class="symbol"><i class="fa-regular fa-folder-open"></i></span>
    <h1>{T.adresse.fortsetzenTitel(wartend.name)}</h1>
    <p>{T.adresse.fortsetzenText}</p>
    <div class="knoepfe">
      <!-- svelte-ignore a11y_autofocus -->
      <button class="kt-knopf primaer" disabled={beschaeftigt} autofocus onclick={weiter}>
        <i class="fa-solid fa-play"></i>{T.adresse.fortsetzen}
      </button>
      <button class="kt-knopf flach" disabled={beschaeftigt} onclick={wartenAufgeben}>
        <i class="fa-solid fa-house"></i>{T.adresse.zurStart}
      </button>
    </div>
  </div>
</main>

<style>
  .fortsetzen {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    overflow-y: auto;
    padding: var(--kt-abstand-6) var(--kt-abstand-4);
    background: var(--kt-flaeche-inhalt);
  }
  .mitte {
    max-width: 28rem;
    text-align: center;
  }
  .symbol {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 3rem;
    height: 3rem;
    border-radius: 4px;
    background: var(--kt-flaeche-leiste);
    color: var(--kt-symbol);
    font-size: 1.3rem;
  }
  h1 {
    margin: var(--kt-abstand-4) 0 var(--kt-abstand-2);
    font-size: 1.35rem;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  p {
    margin: 0 0 var(--kt-abstand-4);
    color: var(--kt-text-gedimmt);
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--kt-abstand-2);
  }
</style>
