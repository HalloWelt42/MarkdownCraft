<!--
  Laufende Aufnahme: Punkt, Zeit, Pegel, Pause, Verwerfen, Fertig. Sie schwebt unten, damit sich währenddessen
  weiterschreiben und blättern lässt; am Telefon über die ganze Breite.
-->
<script lang="ts">
  import { TEXTE_TON as T } from '../../texte/tonnotizen';
  import { dauerZiffern } from '../../tonnotizen/modell';
  import { leisteUnten } from '../bausteine/schicht.svelte';
  import HalteTaste from './HalteTaste.svelte';
  import { tonnotizen } from './notizen.svelte';
  import { rekorder } from './rekorder.svelte';

  const BREITE = 4;
  let breite = $state(0);
  const balken = $derived(rekorder.pegel.slice(-Math.max(1, Math.floor(breite / BREITE))));
</script>

{#if rekorder.laeuft || tonnotizen.speichert}
  <div class="kt-schwebend aufnahme kt-nicht-drucken" role="toolbar" aria-label={T.nimmtAuf} use:leisteUnten>
    {#if rekorder.still && !rekorder.pausiert}<p class="still" role="alert"><i class="fa-solid fa-microphone-slash" aria-hidden="true"></i>{T.still}</p>{/if}
    <div class="reihe">
      <span class="punkt" class:ruht={rekorder.pausiert || tonnotizen.speichert} title={rekorder.pausiert ? T.angehalten : T.nimmtAuf}></span>
      <b role="timer">{dauerZiffern(rekorder.dauer)}</b>
      <span class="pegel" bind:clientWidth={breite} aria-hidden="true">
        {#each balken as p, i (i)}<span style:height={`${Math.max(6, p)}%`}></span>{/each}
      </span>
      <HalteTaste klasse="kt-knopf" symbol="fa-solid fa-trash" titel={T.verwerfenLaufend} folgen={[T.verwerfenLaufend]} disabled={!rekorder.laeuft} onhalten={() => void tonnotizen.laufendeVerwerfen()} />
      <button type="button" class="kt-knopf" disabled={!rekorder.laeuft} title={rekorder.pausiert ? T.fortsetzen : T.pause} aria-label={rekorder.pausiert ? T.fortsetzen : T.pause} onclick={() => rekorder.pause()}>
        <i class={rekorder.pausiert ? 'fa-solid fa-microphone' : 'fa-solid fa-pause'} aria-hidden="true"></i>
      </button>
      <button type="button" class="kt-knopf primaer" disabled={tonnotizen.speichert} onclick={() => void tonnotizen.fertig()}>
        <i class={tonnotizen.speichert ? 'fa-solid fa-spinner fa-spin' : 'fa-solid fa-check'} aria-hidden="true"></i>{tonnotizen.speichert ? T.speichert : T.fertig}
      </button>
    </div>
  </div>
{/if}

<style>
  .aufnahme { position: fixed; left: 50%; bottom: 1.375rem; z-index: 46; width: min(34rem, calc(100vw - 1.25rem)); padding: var(--kt-abstand-2) var(--kt-abstand-3); border-radius: 6px; transform: translateX(-50%); }
  .reihe { display: flex; align-items: center; gap: var(--kt-abstand-2); }
  .reihe :global(.kt-knopf) { min-height: max(2.25rem, var(--kt-tippziel)); }
  .punkt { flex: none; width: 0.75rem; height: 0.75rem; border-radius: 50%; background: var(--kt-gefahr); }
  .punkt.ruht { background: var(--kt-platzhalter); }
  b { min-width: 3.4rem; font-size: 1.1rem; font-variant-numeric: tabular-nums; }
  .pegel { display: flex; align-items: center; justify-content: flex-end; gap: 1.6px; flex: 1; min-width: 1.5rem; height: 2rem; overflow: hidden; }
  .pegel span { flex: none; width: 2.4px; border-radius: 1.2px; background: var(--kt-gefahr); }
  .still { display: flex; align-items: center; gap: var(--kt-abstand-2); margin: 0 0 var(--kt-abstand-2); font-size: 0.9rem; }
  .still i { color: var(--kt-box-warning); }
  @media (max-width: 48rem) {
    .aufnahme { left: 0; right: 0; bottom: 0; width: auto; padding: var(--kt-abstand-3) var(--kt-rand-telefon) var(--kt-abstand-4); border-radius: 0; transform: none; }
  }
</style>
