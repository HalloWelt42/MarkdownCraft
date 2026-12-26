<!--
  Kleine Karte beim Überfahren eines internen Links: Titel, Ort, erste Zeilen, bei Handschrift ein Bild.
  Klick auf die Karte öffnet die Seite. Fehlt das Ziel, bietet sie "Seite anlegen" an.
  Im Bearbeiten stehen unten Bearbeiten und Entfernen des Links. Geht der Link über einen Begriff, zeigt
  die Karte den Begriff wie im Entwurf Begriffe 01: woher er kommt, Beschreibung, Ziel, unten "Öffnen" und
  "In Begriffe zeigen".
-->
<script lang="ts">
  import { T } from '../../texte/editor-menues';
  import type { KartenInhalt } from './vorschaukarte';

  let {
    inhalt,
    fehlt,
    oeffnen,
    anlegen,
    bearbeiten,
    entfernen,
    vorschau,
    begriffZeigen,
    behalten,
    loslassen,
  }: {
    inhalt: KartenInhalt;
    /** Ziel löst nicht auf: kein Öffnen, dafür Anlegen. */
    fehlt: boolean;
    oeffnen: () => void;
    anlegen?: () => void;
    bearbeiten?: () => void;
    entfernen?: () => void;
    /** Schalter "Als Vorschau zeigen"; fehlt, wenn er hier nichts bewirken kann. */
    vorschau?: { an: boolean; umschalten: () => void };
    /** "In Begriffe zeigen" (nur bei einem Link über einen Begriff). */
    begriffZeigen?: () => void;
    behalten: () => void;
    loslassen: () => void;
  } = $props();
</script>

<div class="kt-schwebend karte" role="dialog" aria-label={T.link.karte} tabindex="-1" onmouseenter={behalten} onmouseleave={loslassen}>
  {#if fehlt}
    <div class="kopf">
      <span class="titel">{inhalt.titel}</span>
      <span class="text kt-gedimmt">{T.link.fehlt}</span>
    </div>
  {:else if inhalt.begriff}
    {@const b = inhalt.begriff}
    <button type="button" class="kopf oeffnen" title={T.link.oeffnen} onclick={oeffnen}>
      <span class="titel">{b.name}</span>
      <span class="herkunft"><i class={b.inMappe ? 'fa-regular fa-folder' : 'fa-solid fa-layer-group'} aria-hidden="true"></i>{b.herkunft}</span>
      {#if b.beschreibung}<span class="beschreibung">{b.beschreibung}</span>{/if}
      {#if b.ziel}<span class="ziel"><i class="fa-regular fa-file-lines" aria-hidden="true"></i>{b.ziel}</span>{/if}
    </button>
  {:else}
    <button type="button" class="kopf oeffnen" title={T.link.oeffnen} onclick={oeffnen}>
      <span class="titel">{inhalt.titel}</span>
      {#if inhalt.ort}<span class="ort">{inhalt.ort}</span>{/if}
      {#if inhalt.bild}
        <img class="bild" src={inhalt.bild} alt={inhalt.titel} />
      {:else if inhalt.text}
        <span class="text">{inhalt.text}</span>
      {:else}
        <span class="text kt-gedimmt">{T.link.keineVorschau}</span>
      {/if}
    </button>
  {/if}
  {#if anlegen || bearbeiten || entfernen || vorschau || (inhalt.begriff && !fehlt)}
    <div class="fuss">
      {#if inhalt.begriff && !fehlt}
        <button type="button" class="kt-knopf flach" onclick={oeffnen}>
          <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>{T.link.oeffnen}
        </button>
      {/if}
      {#if anlegen}
        <button type="button" class="kt-knopf flach" onclick={anlegen}>
          <i class="fa-solid fa-plus" aria-hidden="true"></i>{T.link.anlegen}
        </button>
      {/if}
      <span class="platz"></span>
      {#if begriffZeigen && inhalt.begriff}
        <button type="button" class="kt-symbolknopf" title={T.link.begriffZeigen} aria-label={T.link.begriffZeigen} onclick={begriffZeigen}>
          <i class="fa-solid fa-book-bookmark" aria-hidden="true"></i>
        </button>
      {/if}
      {#if vorschau}
        {@const titel = vorschau.an ? T.link.vorschauAus : T.link.alsVorschau}
        <button type="button" class="kt-symbolknopf" class:aktiv={vorschau.an} title={titel} aria-label={titel} aria-pressed={vorschau.an} onclick={vorschau.umschalten}>
          <i class="fa-regular fa-newspaper" aria-hidden="true"></i>
        </button>
      {/if}
      {#if bearbeiten}
        <button type="button" class="kt-symbolknopf" title={T.link.bearbeiten} aria-label={T.link.bearbeiten} onclick={bearbeiten}>
          <i class="fa-solid fa-pen" aria-hidden="true"></i>
        </button>
      {/if}
      {#if entfernen}
        <button type="button" class="kt-symbolknopf" title={T.link.entfernen} aria-label={T.link.entfernen} onclick={entfernen}>
          <i class="fa-solid fa-link-slash" aria-hidden="true"></i>
        </button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .karte {
    width: 20rem;
    max-width: calc(100vw - 1rem);
    padding: var(--kt-abstand-1);
  }
  .kopf {
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: 100%;
    padding: var(--kt-abstand-2);
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-text);
    text-align: left;
    font: inherit;
  }
  .oeffnen {
    cursor: pointer;
  }
  .oeffnen:hover,
  .oeffnen:focus-visible {
    background: var(--kt-flaeche-hover);
    outline: none;
  }
  .titel {
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ort {
    font-size: 0.8rem;
    color: var(--kt-text-gedimmt);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .text {
    margin-top: var(--kt-abstand-1);
    font-size: 0.85rem;
    line-height: 1.45;
    display: -webkit-box;
    -webkit-line-clamp: 4;
    line-clamp: 4;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .herkunft, .ziel {
    display: inline-flex;
    align-items: baseline;
    gap: var(--kt-abstand-2);
    font-size: 0.8rem;
    color: var(--kt-text-gedimmt);
    overflow-wrap: anywhere;
  }
  .herkunft { margin-top: 2px; }
  .beschreibung, .ziel { margin-top: var(--kt-abstand-1); }
  .beschreibung { font-size: 0.85rem; line-height: 1.45; overflow-wrap: anywhere; }
  .bild {
    display: block;
    width: 100%;
    height: auto;
    margin-top: var(--kt-abstand-1);
    max-height: 14rem;
    object-fit: contain;
    border-radius: 3px;
    background: var(--kt-flaeche-inhalt);
    /* Das Bild einer Notiz ist ein Stück Papier: eine feine Linie statt eines Kastens (Entwurf). */
    box-shadow: 0 0 0 1px var(--kt-linie);
  }
  .fuss {
    display: flex;
    align-items: center;
    gap: 2px;
    margin-top: var(--kt-abstand-1);
    padding-top: var(--kt-abstand-1);
    border-top: 1px solid var(--kt-linie);
  }
  .fuss .kt-knopf {
    font-weight: 400;
    color: var(--kt-text-gedimmt);
  }
  .fuss .kt-knopf:hover {
    color: var(--kt-text);
  }
  .platz {
    flex: 1;
  }
</style>
