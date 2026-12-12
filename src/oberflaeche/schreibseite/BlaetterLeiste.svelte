<!--
  Leiste zum Blättern unten auf der Schreibseite (Stufe 3, Stufe 4): eine für das lose Blatt, das Blatt eines
  Stapels und die Seite eines Hefts. Was sie zeigt, rechnet `handschrift/blaettern.ts` (`leistenBild`): Pfeile zur
  vorigen und nächsten Seite oder zum vorigen und nächsten Blatt, die Stelle (im Stapel dazu die Seite im Blatt) und auf
  der letzten Seite "+". Steht dahinter nichts mehr, nimmt "+" den Platz des Pfeils nach vorn ein, wie im Heft. Im
  Stapel folgt hinter einem Trenner "Blatt wegwischen". Die Schreibseite führt die Schritte aus.

  Die Leiste passt bei jeder Breite und Schriftgröße ganz ins Fenster, nichts wird abgeschnitten oder gekürzt: Reicht
  der Platz für eine Zeile nicht (geteilter Bildschirm, Telefon, große Schrift), steht die Stelle in einer eigenen Zeile
  über den Tasten (`eng`). Ob sie passt, misst die Leiste an der Breite ihrer Teile, nicht an festen Grenzen.
  `platz` ist die Höhe, die sie unten belegt, samt Abstand zum Rand; die Schreibseite hält ihn für das Seitenende frei.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import type { LeistenBild, Ziel } from '../../handschrift/blaettern';
  import { T } from '../../texte/huelle';
  import { leisteUnten } from '../bausteine/schicht.svelte';

  interface Props {
    bild: LeistenBild;
    blaettern: (richtung: 1 | -1) => void;
    anfuegen: () => void;
    /** Nur im Stapel: das offene Blatt wegwischen. */
    wegwischen?: () => void;
    /** Belegte Höhe unten (Leiste samt Abstand zum Rand und zur Seite darüber), in Pixeln. */
    platz?: number;
  }

  let { bild, blaettern, anfuegen, wegwischen, platz = $bindable(0) }: Props = $props();

  const zurueckName = (z: Ziel) => (z === 'blatt' ? T.handschrift.voriges : T.handschrift.vorigeSeite);
  const vorName = (z: Ziel) => (z === 'blatt' ? T.handschrift.naechstes : T.handschrift.naechsteSeite);

  let ortEl: HTMLDivElement;
  let leisteEl: HTMLDivElement;
  /** Die Stelle steht in einer eigenen Zeile über den Tasten, weil eine Zeile nicht reicht. */
  let eng = $state(false);

  /** Breite eines Teils samt Außenabstand. */
  function aussen(el: Element): number {
    const s = getComputedStyle(el);
    return (el as HTMLElement).offsetWidth + parseFloat(s.marginLeft) + parseFloat(s.marginRight);
  }

  /** Breite der Teile nebeneinander (Lücken zwischen ihnen eingerechnet). */
  function nebeneinander(el: Element): number {
    const teile = [...el.children].filter((k) => !k.classList.contains('kt-unsichtbar'));
    const luecke = parseFloat(getComputedStyle(el).columnGap) || 0;
    return teile.reduce((summe, k) => summe + (k.classList.contains('stellen') ? nebeneinander(k) : aussen(k)), 0) + luecke * Math.max(0, teile.length - 1);
  }

  /** Braucht die Leiste in einer Zeile mehr Platz, als der Ort ihr lässt? */
  function messen(): void {
    if (!ortEl || !leisteEl) return;
    const s = getComputedStyle(leisteEl);
    const rand = parseFloat(s.paddingLeft) + parseFloat(s.paddingRight) + parseFloat(s.borderLeftWidth) + parseFloat(s.borderRightWidth);
    const o = getComputedStyle(ortEl);
    const frei = ortEl.clientWidth - parseFloat(o.paddingLeft) - parseFloat(o.paddingRight);
    eng = nebeneinander(leisteEl) + rand > frei + 0.5;
    platz = ortEl.offsetHeight;
  }

  // Neu messen, wenn sich Ort, Leiste oder ein Teil in der Größe ändert (Fenster, Schriftgröße, andere Zahlen).
  $effect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const beobachter = new ResizeObserver(() => messen());
    beobachter.observe(ortEl, { box: 'border-box' });
    beobachter.observe(leisteEl);
    for (const teil of leisteEl.querySelectorAll('button, .stelle')) beobachter.observe(teil);
    return () => beobachter.disconnect();
  });

  // Andere Tasten oder Zahlen: nach dem Zeichnen neu messen.
  $effect(() => {
    void bild;
    void wegwischen;
    void tick().then(messen);
  });

  const stelleVorlesen = $derived(bild.stelle ? (bild.stelleArt === 'blatt' ? T.handschrift.blattVon : T.handschrift.seiteVon)(bild.stelle.i, bild.stelle.n) : '');
  const seiteVorlesen = $derived(bild.seite ? T.handschrift.seiteVon(bild.seite.i, bild.seite.n) : '');
</script>

<div class="ort kt-nicht-drucken" bind:this={ortEl}>
  <div class="blaettern kt-schwebend kt-leiste" class:eng role="toolbar" aria-label={T.handschrift.blaettern} bind:this={leisteEl} use:leisteUnten>
    <button class="kt-symbolknopf" title={zurueckName(bild.zurueckZiel)} aria-label={zurueckName(bild.zurueckZiel)}
      disabled={!bild.zurueck} onclick={() => blaettern(-1)}><i class="fa-solid fa-chevron-left"></i></button>
    {#if bild.stelle || bild.seite}
      <!-- Vorgelesen wird "Seite 2 von 3" (im Stapel "Blatt 1 von 2, Seite 2 von 3"), beim Wechsel höflich angesagt. -->
      <span class="stellen" role="status" aria-live="polite" aria-atomic="true">
        {#if bild.stelle}
          <span class="stelle" aria-hidden="true">{T.handschrift.stelle(bild.stelle.i, bild.stelle.n)}</span>
          <span class="kt-unsichtbar">{stelleVorlesen}</span>
        {/if}
        {#if bild.seite}
          <span class="stelle seitenstelle" aria-hidden="true">{T.handschrift.seiteStelle(bild.seite.i, bild.seite.n)}</span>
          <span class="kt-unsichtbar">{seiteVorlesen}</span>
        {/if}
      </span>
    {/if}
    {#if bild.anfuegen}
      <!-- Wie im Entwurf des Hefts: auf der letzten Seite fügt die Taste eine neue an (ohne Netz gesperrt). -->
      <button class="kt-symbolknopf" title={T.handschrift.seiteAnfuegen} aria-label={T.handschrift.seiteAnfuegen}
        onclick={anfuegen}><i class="fa-solid fa-plus"></i></button>
    {/if}
    {#if !bild.anfuegenStattVor}
      <button class="kt-symbolknopf" title={vorName(bild.vorZiel)} aria-label={vorName(bild.vorZiel)}
        disabled={!bild.vor} onclick={() => blaettern(1)}><i class="fa-solid fa-chevron-right"></i></button>
    {/if}
    {#if wegwischen}
      <span class="kt-trenner-senkrecht" aria-hidden="true"></span>
      <button class="kt-symbolknopf" title={T.handschrift.wegwischen} aria-label={T.handschrift.wegwischen}
        onclick={wegwischen}><i class="fa-solid fa-trash-can"></i></button>
    {/if}
  </div>
</div>

<style>
  /* Der Ort reicht über die ganze Breite und trägt die Abstände; nur die Leiste selbst nimmt Zeiger an. */
  .ort {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 5;
    display: flex;
    justify-content: center;
    padding: var(--kt-abstand-3) var(--kt-abstand-4);
    pointer-events: none;
  }
  .blaettern {
    max-width: 100%;
    pointer-events: auto;
  }
  .blaettern .kt-symbolknopf { flex: none; width: max(var(--kt-knopf), var(--kt-tippziel)); height: max(var(--kt-knopf), var(--kt-tippziel)); touch-action: manipulation; }
  .stellen { display: flex; align-items: center; gap: 2px; }
  .stelle {
    flex: none;
    min-width: 3.75rem;
    padding: 0 var(--kt-abstand-1);
    color: var(--kt-text-gedimmt);
    font-size: 0.875rem;
    font-variant-numeric: tabular-nums;
    text-align: center;
    white-space: nowrap;
  }
  /* Zu eng für eine Zeile: die Stelle oben in eigener Zeile, die Tasten darunter in der gewohnten Reihenfolge. */
  .blaettern.eng { flex-wrap: wrap; justify-content: center; }
  .blaettern.eng .stellen { order: -1; flex: 1 0 100%; flex-wrap: wrap; justify-content: center; padding-top: var(--kt-abstand-1); }
</style>
