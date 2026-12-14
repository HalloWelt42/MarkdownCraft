<!--
  Werkzeuge des Notizkalenders (Entwurf Kalender 01): nur, was ein Kalender braucht. Füller, Textmarker,
  Radierer und Auswählen, vier Tinten (beim Textmarker seine Farben), Rückgängig, dazu "Eintrag" für einen getippten
  Eintrag (Wiederholen bleibt auf der Tastatur). Die Leiste schwebt über dem Buch und klappt zu einer runden Taste in der
  Ecke unten rechts ein, damit der Kalender den Platz hat; die Wahl gilt für alle Kalender des Geräts
  (Einstellungen, `kalender`).
-->
<script lang="ts">
  import { farbenFuer } from '../../handschrift/auswahl';
  import { KALENDER_TINTEN, KALENDER_WERKZEUGE, type KalenderWerkzeug } from '../../kalender/wahl';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { T } from '../../texte/huelle';
  import { leisteUnten } from '../bausteine/schicht.svelte';
  import type { Schreibflaeche } from '../schreibseite/flaeche';
  import type { KalenderSicht } from './sicht.svelte';

  interface Props {
    sicht: KalenderSicht;
    flaeche: Schreibflaeche | null;
    kannZurueck: boolean;
    kannVor?: boolean;
    /** Darf hier geschrieben werden (Bereich schreibbar)? Sonst nur blättern. */
    schreiben: boolean;
  }

  let { sicht, flaeche, kannZurueck, schreiben }: Props = $props();

  const W = T.kalender.werkzeuge;
  const wahl = einstellungen.kalender;
  const SYMBOL: Record<KalenderWerkzeug, string> = {
    fueller: 'fa-solid fa-pen-nib', marker: 'fa-solid fa-highlighter', radierer: 'fa-solid fa-eraser', lasso: 'fa-solid fa-draw-polygon',
  };
  const markerFarben = farbenFuer('marker');
  const marker = $derived(wahl.werkzeug === 'marker');
  const farben = $derived(marker ? markerFarben.map((f) => f.id) : [...KALENDER_TINTEN]);
  const farbe = $derived(marker ? wahl.marker : wahl.tinte);

  function farbName(id: string): string {
    return T.schreibseite.farben[id] ?? T.schreibseite.markerFarben[id] ?? id;
  }

  function farbeWaehlen(id: string): void {
    if (marker) wahl.marker = id;
    else {
      wahl.tinte = id;
      if (wahl.werkzeug !== 'fueller') wahl.werkzeug = 'fueller';
    }
  }

</script>

{#if schreiben}
  {#if wahl.werkzeugeZu}
    <button class="zu kt-schwebend kt-nicht-drucken" title={W.ausklappen} aria-label={W.ausklappen} aria-expanded="false" use:leisteUnten
      onclick={() => (wahl.werkzeugeZu = false)}>
      <i class={SYMBOL[wahl.werkzeug]}></i>
      {#if wahl.werkzeug === 'fueller' || marker}<span class="punkt" style:background={`var(--kt-${farbe})`}></span>{/if}
    </button>
  {:else}
    <div class="werkzeuge kt-schwebend kt-leiste kt-nicht-drucken" role="toolbar" aria-label={W.leiste} use:leisteUnten>
      {#each KALENDER_WERKZEUGE as w (w)}
        <button class="taste" class:aktiv={wahl.werkzeug === w} aria-pressed={wahl.werkzeug === w} title={W[w]} aria-label={W[w]}
          onclick={() => (wahl.werkzeug = w)}><i class={SYMBOL[w]}></i></button>
      {/each}
      <span class="kt-trenner-senkrecht" aria-hidden="true"></span>
      {#if wahl.werkzeug === 'fueller' || marker}
        {#each farben as id (id)}
          {@const name = farbName(id)}
          <button class="taste" class:aktiv={farbe === id} aria-pressed={farbe === id} title={name} aria-label={name} onclick={() => farbeWaehlen(id)}>
            <span class="farbe" style:background={`var(--kt-${id})`}></span>
          </button>
        {/each}
        <span class="kt-trenner-senkrecht" aria-hidden="true"></span>
      {/if}
      <button class="taste" title={W.rueckgaengig} aria-label={W.rueckgaengig} disabled={!kannZurueck} onclick={() => flaeche?.rueckgaengig()}><i class="fa-solid fa-rotate-left"></i></button>
      <span class="kt-trenner-senkrecht" aria-hidden="true"></span>
      <button class="taste eintrag" title={`${W.eintrag} (E)`} aria-haspopup="dialog" onclick={() => sicht.neuerEintrag()}>
        <i class="fa-regular fa-calendar-plus"></i><span class="name">{W.eintrag}</span>
      </button>
      <span class="kt-trenner-senkrecht" aria-hidden="true"></span>
      <button class="taste" title={W.einklappen} aria-label={W.einklappen} aria-expanded="true" onclick={() => (wahl.werkzeugeZu = true)}>
        <i class="fa-solid fa-angles-down"></i>
      </button>
    </div>
  {/if}
{/if}

<style>
  .werkzeuge {
    position: absolute;
    left: 50%;
    bottom: 16px;
    transform: translateX(-50%);
    z-index: 6;
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 4px;
    width: max-content;
    max-width: calc(100% - 16px);
    overflow-x: auto;
    scrollbar-width: none;
  }
  .taste {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    flex: none;
    min-width: max(var(--kt-knopf), var(--kt-tippziel));
    height: max(var(--kt-knopf), var(--kt-tippziel));
    padding: 0 6px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--kt-text-gedimmt);
    font: inherit;
    cursor: pointer;
  }
  .taste:hover:not(:disabled) { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  .taste.aktiv { background: var(--kt-flaeche-aktiv); color: var(--kt-text); }
  .taste:disabled { opacity: 0.4; cursor: default; }
  .taste.eintrag { color: var(--kt-text); font-weight: 500; padding: 0 10px; }
  /* Eingeklappt: eine runde Taste unten mittig, wo die Leiste stand, mit dem gewählten Werkzeug und seiner Farbe.
     So bleiben die Register rechts und die Eselsohren in den Ecken frei. */
  .zu {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    bottom: 16px;
    z-index: 6;
    width: max(48px, var(--kt-tippziel));
    height: max(48px, var(--kt-tippziel));
    border: 0;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--kt-text);
    font-size: 1.1rem;
    cursor: pointer;
  }
  .zu .punkt { position: absolute; right: 9px; bottom: 9px; width: 12px; height: 12px; border-radius: 50%; box-shadow: 0 0 0 2px var(--kt-flaeche-inhalt); }
  .farbe {
    display: block;
    width: 1.35rem;
    height: 1.35rem;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--kt-text) 14%, transparent);
  }
</style>
