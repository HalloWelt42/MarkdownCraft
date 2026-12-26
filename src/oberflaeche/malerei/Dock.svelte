<!-- Rand der Malfläche mit angedockten Feldern, untereinander und in der Breite ziehbar. -->
<script lang="ts">
  import { meldungenAusweichen, spalteNeben } from '../bausteine/schicht.svelte';
  import { DOCK_BREITE, type FestesFeld } from '../../malerei/wahl';
  import { M } from '../../texte/malerei';
  import Feld from './Feld.svelte';
  import { FELD_INHALT } from './felder/inhalt';
  import type { Studio } from './studio.svelte';

  interface Props {
    studio: Studio;
    rand: 'links' | 'rechts';
    felder: FestesFeld[];
    flaeche: HTMLElement;
    weg: boolean;
  }
  let { studio, rand, felder, flaeche, weg }: Props = $props();

  function breiteZiehen(e: PointerEvent): void {
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const start = { x: e.clientX, b: studio.wahl.dockBreite };
    const bewegt = (z: PointerEvent) => setzen(start.b + (z.clientX - start.x) * (rand === 'links' ? 1 : -1));
    const fertig = () => {
      el.removeEventListener('pointermove', bewegt);
      for (const n of ['pointerup', 'pointercancel'] as const) el.removeEventListener(n, fertig);
    };
    el.addEventListener('pointermove', bewegt);
    for (const n of ['pointerup', 'pointercancel'] as const) el.addEventListener(n, fertig);
  }
  function setzen(b: number): void {
    studio.wahl.dockBreite = Math.round(Math.min(DOCK_BREITE.max, Math.max(DOCK_BREITE.min, b)));
  }
  function getippt(e: KeyboardEvent): void {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    e.stopPropagation();
    setzen(studio.wahl.dockBreite + ((e.key === 'ArrowRight') === (rand === 'links') ? 12 : -12));
  }
</script>

<div class="dock {rand}" use:spalteNeben={!weg} use:meldungenAusweichen={{ aktiv: !weg }} class:weg style:width="{studio.wahl.dockBreite}px">
  {#each felder as f (f.id)}<Feld {studio} id={f.id} fest={f} {flaeche} weg={false} Inhalt={FELD_INHALT[f.id]} />{/each}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div class="griff" role="separator" tabindex="0" aria-orientation="vertical" aria-label={M.dockBreite} aria-valuenow={studio.wahl.dockBreite} aria-valuemin={DOCK_BREITE.min} aria-valuemax={DOCK_BREITE.max} title={M.dockBreite}
    onpointerdown={breiteZiehen} onkeydown={getippt}></div>
</div>

<style>
  .dock { position: absolute; z-index: 2; top: 0; bottom: 0; display: flex; flex-direction: column; min-height: 0; overflow: hidden auto; padding-top: calc(var(--mal-oben, 0px) + 6px); padding-bottom: max(env(safe-area-inset-bottom, 0px), var(--kt-meldungen-frei, 0px)); background: var(--kt-flaeche-leiste); color: var(--kt-text); transition: opacity 0.16s; }
  .links { left: 0; border-right: 1px solid var(--kt-linie); }
  .rechts { right: 0; border-left: 1px solid var(--kt-linie); }
  .weg { opacity: 0; pointer-events: none; }
  .griff { position: absolute; top: 0; bottom: 0; width: 8px; cursor: col-resize; touch-action: none; }
  .links .griff { right: 0; }
  .rechts .griff { left: 0; }
  .griff:hover, .griff:focus-visible { background: var(--kt-flaeche-aktiv); }
</style>
