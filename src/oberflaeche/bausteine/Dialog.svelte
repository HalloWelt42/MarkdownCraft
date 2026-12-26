<!--
  Grundgerüst aller Dialoge: abgedunkelter Hintergrund, Kopf mit Titel und Schließen, rollender Rumpf,
  optionaler Fuß. Esc schließt, Tab bleibt im Dialog, der Fokus kehrt danach zurück. Liegt die Hilfe darüber
  (`DialogEbene`), ist der Dialog verborgen, bleibt aber offen; danach hat das Element den Fokus wieder, das
  ihn vorher hatte. Stehen Meldungen da, lässt der Dialog unten ihren Platz frei und liegt nie unter ihnen; ein Tipp auf
  den Hintergrund schließt nur, wenn er dort beginnt und endet und das Fenster still lag.
-->
<script lang="ts">
  import { anzeige } from '../zustand/anzeige.svelte';
  import { onMount, tick, untrack, type Snippet } from 'svelte';
  import { T } from '../../texte/huelle';
  import { ruheHalten } from '../../kern/ruhe';
  import { dialogVerdeckt } from './DialogEbene.svelte';
  import { fokusFalle, fokussierbare, portal } from './portal';
  import { hintergrundSchliesst, meldungenAusweichen } from './schicht.svelte';

  interface Props {
    titel: string;
    onschliessen: () => void;
    /** `vergleich`: zwei Spalten nebeneinander, am Telefon über den ganzen Bildschirm. */
    breite?: 'schmal' | 'mittel' | 'breit' | 'vergleich';
    /** Rumpf füllt die Höhe selbst (eigene Rollfelder, etwa Tabs). */
    voll?: boolean;
    /** Grund, unter dem der offene Dialog ein Neuladen aufhält (kern/ruhe.ts). */
    ruheGrund?: string;
    children: Snippet;
    fuss?: Snippet;
  }

  let { titel, onschliessen, breite = 'mittel', voll = false, ruheGrund = 'dialog', children, fuss }: Props = $props();

  let fenster: HTMLDivElement;
  const kennung = `dialog-${Math.random().toString(36).slice(2, 9)}`;
  const verdeckt = dialogVerdeckt();

  // Vor dem Verbergen den Fokus merken (danach stünde er schon auf der Seite), nach dem Aufdecken zurückgeben.
  let fokusVorher: HTMLElement | null = null;
  $effect.pre(() => {
    const zu = verdeckt();
    untrack(() => {
      if (zu) {
        const aktiv = document.activeElement;
        fokusVorher = aktiv instanceof HTMLElement && fenster?.contains(aktiv) ? aktiv : fenster ?? null;
        return;
      }
      const ziel = fokusVorher;
      fokusVorher = null;
      if (ziel) void tick().then(() => (ziel.isConnected ? ziel : fenster)?.focus({ preventScroll: true }));
    });
  });

  function tasten(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onschliessen();
      return;
    }
    fokusFalle(e, fenster);
  }

  // Solange ein Dialog offen ist, lädt keine neue Version und keine Anmeldung die Seite neu.
  onMount(() => ruheHalten(ruheGrund));

  onMount(() => {
    const vorher = document.activeElement as HTMLElement | null;
    void tick().then(() => {
      const anfang = fenster.querySelector<HTMLElement>('[data-anfang]') ?? fokussierbare(fenster).find((el) => !el.dataset.schliessen);
      // Mit dem Finger öffnet ein Filterfeld über einer Liste nicht gleich die Bildschirmtastatur: Wählen geht mit
      // Tippen auf die Liste, Filtern erst nach einem Tipp ins Feld.
      const nurFilter = anfang?.dataset.anfang === 'filter' && anzeige.beruehrung;
      (nurFilter ? fenster : (anfang ?? fenster)).focus();
    });
    return () => vorher?.focus?.({ preventScroll: true });
  });
</script>

<div
  class="hintergrund"
  hidden={verdeckt()}
  use:portal
  use:meldungenAusweichen
  use:hintergrundSchliesst={{ schliessen: onschliessen, flaeche: () => fenster }}
  role="presentation"
>
  <div
    bind:this={fenster}
    class="kt-schwebend fenster {breite}"
    class:voll
    role="dialog"
    aria-modal="true"
    aria-labelledby={kennung}
    tabindex="-1"
    onkeydown={tasten}
  >
    <header class="kopf">
      <h2 id={kennung}>{titel}</h2>
      <button class="kt-symbolknopf" data-schliessen="ja" title={T.dialog.schliessen} aria-label={T.dialog.schliessen} onclick={onschliessen}>
        <i class="fa-solid fa-xmark"></i>
      </button>
    </header>
    <div class="rumpf">
      {@render children()}
    </div>
    {#if fuss}
      <footer class="fuss">{@render fuss()}</footer>
    {/if}
  </div>
</div>

<style>
  /*
   * Unten endet der Hintergrund über der Bildschirmtastatur, oben unter dem Geräterand; das Fenster passt hinein.
   * Unten bleibt der Teil des Hintergrunds frei, auf dem Meldungen stehen (`--kt-meldungen-frei` aus
   * `meldungenAusweichen`).
   */
  .hintergrund {
    --kt-schicht-unten: 1rem;
    position: fixed;
    inset: 0 0 var(--kt-tastatur, 0px) 0;
    z-index: 50;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding: calc(var(--kt-rand-oben, 0px) + max(1rem, 8vh)) calc(var(--kt-rand-rechts, 0px) + 1rem)
      max(var(--kt-schicht-unten), var(--kt-meldungen-frei, 0px)) calc(var(--kt-rand-links, 0px) + 1rem);
    background: var(--kt-abdunkeln);
  }
  .hintergrund[hidden] { display: none; }
  /* Wird der Platz so knapp, dass Kopf und Fuß nicht mehr hineinpassen (Telefon, große Schrift, Tastatur und
     Meldungen), rollt das ganze Fenster, statt über seinen Rand hinaus zu ragen. */
  .fenster {
    display: flex;
    flex-direction: column;
    width: 100%;
    max-height: 100%;
    overflow-y: auto;
    border-radius: 6px;
  }
  .schmal { max-width: 28rem; }
  .mittel { max-width: 36rem; }
  .breit { max-width: 52rem; }
  .vergleich { max-width: 62.5rem; }
  .voll { height: 100%; }
  .kopf {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-3);
    padding: var(--kt-abstand-3) var(--kt-abstand-3) var(--kt-abstand-2) var(--kt-abstand-5);
  }
  h2 {
    flex: 1;
    min-width: 0;
    margin: 0;
    font-size: 1.05rem;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .rumpf {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 0 var(--kt-abstand-5) var(--kt-abstand-4);
  }
  .voll .rumpf {
    overflow: hidden;
    display: flex;
    flex-direction: column;
    padding-bottom: 0;
  }
  .fuss {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--kt-abstand-2);
    padding: var(--kt-abstand-3) var(--kt-abstand-5) var(--kt-abstand-4);
    border-top: 1px solid var(--kt-linie);
  }
  @media (max-width: 37.5rem) {
    .hintergrund:has(> .vergleich) { padding: var(--kt-rand-oben, 0px) 0 var(--kt-meldungen-frei, 0px) 0; }
    .vergleich { max-width: none; height: 100%; border-radius: 0; }
  }
  @media (max-width: 48rem) {
    .hintergrund {
      --kt-schicht-unten: 0.5rem;
      padding: calc(var(--kt-rand-oben, 0px) + 0.5rem) calc(var(--kt-rand-rechts, 0px) + 0.5rem)
        max(var(--kt-schicht-unten), var(--kt-meldungen-frei, 0px)) calc(var(--kt-rand-links, 0px) + 0.5rem);
    }
  }
</style>
