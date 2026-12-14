<!--
  Trenner zwischen Vorlage und Text: Ziehen am Griff (Zeiger oder Finger) oder Pfeiltasten auf dem Griff
  verschieben die Teilung in ihren Grenzen; nebeneinander tauscht eine Taste die Seiten. Untereinander steht die
  Vorlage immer oben (Mitschrift), dort gibt es nichts zu tauschen.
-->
<script lang="ts">
  import { ABSCHREIBEN_GRENZEN, einstellungen } from '../../kern/einstellungen.svelte';
  import { T } from '../../texte/huelle';

  let { quer, flaeche }: { quer: boolean; flaeche: () => HTMLElement | null | undefined } = $props();

  const e = $derived(einstellungen.abschreiben);
  const G = ABSCHREIBEN_GRENZEN.anteil;

  function setzen(anteil: number): void {
    e.anteil = Math.round(Math.min(G.max, Math.max(G.min, anteil)));
  }

  function ziehen(ev: PointerEvent): void {
    const f = flaeche();
    if (!f) return;
    ev.preventDefault();
    const griff = ev.currentTarget as HTMLElement;
    griff.setPointerCapture(ev.pointerId);
    const r = f.getBoundingClientRect();
    const bewegen = (m: PointerEvent) => {
      // Untereinander zählt die Höhe von oben, nebeneinander die Breite von der Seite der Vorlage aus.
      const anteil = quer
        ? ((m.clientY - r.top) / r.height) * 100
        : ((e.vorlageRechts ? r.right - m.clientX : m.clientX - r.left) / r.width) * 100;
      setzen(anteil);
    };
    const ende = () => {
      griff.removeEventListener('pointermove', bewegen);
      griff.removeEventListener('pointerup', ende);
      griff.removeEventListener('pointercancel', ende);
    };
    griff.addEventListener('pointermove', bewegen);
    griff.addEventListener('pointerup', ende);
    griff.addEventListener('pointercancel', ende);
  }

  function taste(ev: KeyboardEvent): void {
    const vor = quer ? 'ArrowDown' : e.vorlageRechts ? 'ArrowLeft' : 'ArrowRight';
    const zurueck = quer ? 'ArrowUp' : e.vorlageRechts ? 'ArrowRight' : 'ArrowLeft';
    if (ev.key !== vor && ev.key !== zurueck) return;
    ev.preventDefault();
    setzen(e.anteil + (ev.key === vor ? 5 : -5));
  }
</script>

<div class="trenner kt-nicht-drucken" class:quer>
  <span class="griff">
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <span class="ziehen" role="separator" tabindex="0" aria-orientation={quer ? 'horizontal' : 'vertical'} aria-valuenow={e.anteil}
      aria-valuemin={G.min} aria-valuemax={G.max} aria-label={T.abschreiben.teilungZiehen} title={T.abschreiben.teilungZiehen}
      onpointerdown={ziehen} onkeydown={taste}>
      <i class="fa-solid fa-grip-lines" class:senkrecht={!quer}></i>
    </span>
    {#if !quer}
      <button class="kt-symbolknopf" title={T.abschreiben.tauschen} aria-label={T.abschreiben.tauschen} onclick={() => (e.vorlageRechts = !e.vorlageRechts)}>
        <i class="fa-solid fa-right-left"></i>
      </button>
    {/if}
  </span>
</div>

<style>
  .trenner {
    position: relative;
    flex: none;
    width: 1px;
    background: var(--kt-linie-stark);
    z-index: 5;
  }
  .trenner.quer { width: auto; height: 1px; }
  .griff {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    padding: 2px;
    border-radius: 6px;
    background: var(--kt-flaeche-schwebend);
    box-shadow: var(--kt-schatten);
  }
  .quer .griff { flex-direction: row; }
  .ziehen {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: var(--kt-tippziel, 2rem);
    min-height: 1.75rem;
    color: var(--kt-text-gedimmt);
    cursor: row-resize;
    touch-action: none;
    border-radius: 4px;
  }
  .trenner:not(.quer) .ziehen { min-width: 1.75rem; min-height: var(--kt-tippziel, 2rem); cursor: col-resize; }
  .ziehen:hover, .ziehen:focus-visible { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  .senkrecht { transform: rotate(90deg); }
</style>
