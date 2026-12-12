<script lang="ts">
  import { T } from '../../texte/editor-menues';

  let {
    href,
    oeffnen,
    bearbeiten,
    kopieren,
    entfernen,
    vorschau,
    behalten,
    loslassen,
  }: {
    href: string;
    oeffnen: () => void;
    bearbeiten: () => void;
    kopieren: () => void;
    entfernen: () => void;
    /** Schalter "Als Vorschau zeigen"; fehlt, wenn er hier nichts bewirken kann. */
    vorschau?: { an: boolean; umschalten: () => void };
    /** Zeiger ist über der Leiste: nicht ausblenden. */
    behalten: () => void;
    loslassen: () => void;
  } = $props();
</script>

<div class="kt-schwebend kt-leiste vorschau" role="toolbar" aria-label={T.link.vorschau} tabindex="-1" onmouseenter={behalten} onmouseleave={loslassen}>
  <button type="button" class="adresse" title={T.link.oeffnen} onclick={oeffnen}>
    <i class="fa-solid fa-link" aria-hidden="true"></i>
    <span>{href}</span>
  </button>
  <span class="kt-trenner-senkrecht"></span>
  <button type="button" class="kt-symbolknopf" title={T.link.bearbeiten} aria-label={T.link.bearbeiten} onclick={bearbeiten}>
    <i class="fa-solid fa-pen" aria-hidden="true"></i>
  </button>
  {#if vorschau}
    {@const titel = vorschau.an ? T.link.vorschauAus : T.link.alsVorschau}
    <button type="button" class="kt-symbolknopf" class:aktiv={vorschau.an} title={titel} aria-label={titel} aria-pressed={vorschau.an} onclick={vorschau.umschalten}>
      <i class="fa-regular fa-newspaper" aria-hidden="true"></i>
    </button>
  {/if}
  <button type="button" class="kt-symbolknopf" title={T.link.kopieren} aria-label={T.link.kopieren} onclick={kopieren}>
    <i class="fa-regular fa-copy" aria-hidden="true"></i>
  </button>
  <button type="button" class="kt-symbolknopf" title={T.link.entfernen} aria-label={T.link.entfernen} onclick={entfernen}>
    <i class="fa-solid fa-link-slash" aria-hidden="true"></i>
  </button>
</div>

<style>
  .vorschau {
    max-width: min(26rem, calc(100vw - 1rem));
  }
  .adresse {
    display: inline-flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    min-width: 0;
    height: var(--kt-knopf);
    padding: 0 var(--kt-abstand-2);
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-text-gedimmt);
    font-size: 0.85rem;
  }
  .adresse:hover,
  .adresse:focus-visible {
    background: var(--kt-flaeche-hover);
    color: var(--kt-text);
  }
  .adresse i {
    color: var(--kt-symbol);
    flex: none;
  }
  .adresse span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
