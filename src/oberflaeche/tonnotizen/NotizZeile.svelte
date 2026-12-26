<!-- Eine Tonnotiz als Zeile: Name mit Dauer, darunter der Anfang des Textes mit dem Tag. -->
<script lang="ts">
  import { datum, uhrzeit } from '../../sprachen/format';
  import { dauerZiffern } from '../../tonnotizen/modell';

  interface Props {
    name: string;
    unter: string;
    dauer: number | null;
    wann: Date | null;
    symbol?: string;
    /** Liegt nur auf diesem Gerät. */
    wartet?: boolean;
    gewaehlt?: boolean;
    onclick?: () => void;
    ondblclick?: () => void;
  }
  let { name, unter, dauer, wann, symbol = 'fa-solid fa-microphone', wartet = false, gewaehlt = false, onclick, ondblclick }: Props = $props();

  const heute = $derived(wann?.toDateString() === new Date().toDateString());
  const zeit = $derived(!wann ? '' : heute ? uhrzeit(wann, { hour: '2-digit', minute: '2-digit' }) : datum(wann, { day: '2-digit', month: '2-digit', year: '2-digit' }));
</script>

<svelte:element this={onclick ? 'button' : 'div'} type={onclick ? 'button' : undefined} role={onclick ? 'button' : undefined} class="notiz" class:gewaehlt aria-pressed={ondblclick ? gewaehlt : undefined} {onclick} {ondblclick}>
  <i class={wartet ? 'fa-solid fa-mobile-screen wartet' : symbol} aria-hidden="true"></i>
  <span class="name">{name}</span>
  <span class="rechts">{dauer === null ? '' : dauerZiffern(dauer)}</span>
  <span class="unter">{unter}</span>
  <span class="rechts leise">{zeit}</span>
</svelte:element>

<style>
  .notiz {
    display: grid; grid-template-columns: 1.6rem minmax(0, 1fr) auto; align-content: center; gap: 0 var(--kt-abstand-2); flex: 1; width: 100%; min-width: 0; min-height: 3.6rem;
    padding: var(--kt-abstand-1) var(--kt-abstand-2); border: 0; border-radius: 4px; background: transparent; color: var(--kt-text); font: inherit; line-height: 1.35; text-align: left;
  }
  button.notiz:hover, button.notiz:focus-visible { background: var(--kt-flaeche-hover); }
  .notiz.gewaehlt { background: var(--kt-flaeche-aktiv); }
  i { grid-row: 1 / 3; align-self: center; color: var(--kt-art-scan); text-align: center; }
  i.wartet { color: var(--kt-box-warning); }
  .name { overflow: hidden; font-weight: 500; text-overflow: ellipsis; white-space: nowrap; }
  .unter { overflow: hidden; color: var(--kt-text-gedimmt); font-size: 0.85rem; text-overflow: ellipsis; white-space: nowrap; }
  .rechts { font-size: 0.85rem; font-variant-numeric: tabular-nums; text-align: right; }
  .leise { color: var(--kt-text-gedimmt); }
</style>
