<!--
  Suche im Notizkalender: Popover am Suchknopf. Treffer zeigen Tag, Uhrzeit und Text; ein Tipp öffnet die
  Woche des Tags und den Eintrag.
-->
<script lang="ts">
  import { STICKER } from '../../kalender/angaben';
  import { teile } from '../../kalender/datum';
  import { eintraegeSuchen, SUCHE_GRENZE } from '../../kalender/suche';
  import { tastatur } from '../../kern/tastaturart';
  import { sprache } from '../../sprachen/sprachen';
  import { T } from '../../texte/huelle';
  import Schwebend from '../bausteine/Schwebend.svelte';
  import type { KalenderSicht } from './sicht.svelte';

  interface Props {
    anker: HTMLElement | null;
    sicht: KalenderSicht;
    onschliessen: () => void;
  }

  let { anker, sicht, onschliessen }: Props = $props();
  const K = T.kalender;
  let wort = $state('');
  const angaben = $derived(sicht.umgebung?.angaben);
  const treffer = $derived(angaben ? eintraegeSuchen(angaben, wort, sprache()) : []);

  function symbol(art: string, sticker?: string): string {
    if (art === 'sticker') return STICKER.find(([id]) => id === sticker)?.[1] ?? 'fa-solid fa-star';
    return { termin: 'fa-regular fa-clock', ganztag: 'fa-regular fa-calendar', aufgabe: 'fa-regular fa-square-check', geburtstag: 'fa-solid fa-cake-candles' }[art] ?? 'fa-regular fa-calendar';
  }

  function datum(t: string): string {
    const { tag, monat, jahr } = teile(t);
    return `${K.datum(tag, K.monate[monat - 1])} ${jahr}`;
  }

  /** Fokus ins Feld, sobald das Popover steht (es wird nach dem Aufbau an seinen Platz gehängt). */
  function fokusDanach(el: HTMLInputElement): void {
    requestAnimationFrame(() => el.focus());
  }

  function oeffnen(id: string, tag: string): void {
    onschliessen();
    sicht.tagOeffnen(tag, id);
  }
</script>

<Schwebend {anker} {onschliessen} lage="unten-rechts" art="popover" beschriftung={K.suche.titel} klasse="kalender-suche">
  <div class="suche">
    <input class="kt-eingabe" type="search" use:tastatur={'suche'} use:fokusDanach bind:value={wort} placeholder={K.suche.feld} aria-label={K.suche.feld} />
    {#if wort.trim()}
      <p class="anzahl" role="status">{treffer.length ? K.suche.treffer(treffer.length) : K.suche.leer}</p>
      <ul>
        {#each treffer.slice(0, SUCHE_GRENZE) as { id, eintrag: e } (id)}
          <li>
            <button onclick={() => oeffnen(id, e.tag)}>
              <i class={symbol(e.art, e.sticker)} aria-hidden="true"></i>
              <span class="wann">{e.von ? `${datum(e.tag)}, ${e.von}` : datum(e.tag)}</span>
              <span class="was">{e.text}</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</Schwebend>

<style>
  .suche { width: min(24rem, calc(100vw - 32px)); display: grid; gap: 8px; padding: 10px; }
  .anzahl { margin: 0; font-size: 0.85em; color: var(--kt-text-gedimmt); }
  ul { list-style: none; margin: 0; padding: 0; max-height: min(55vh, 26rem); overflow-y: auto; }
  li button {
    width: 100%; display: grid; grid-template-columns: 1.4rem 9.5rem 1fr; align-items: center; gap: 8px; text-align: left;
    min-height: max(34px, var(--kt-tippziel)); padding: 4px 6px; border: 0; border-radius: 4px; background: none; color: var(--kt-text); font: inherit;
  }
  li button:hover, li button:focus-visible { background: var(--kt-flaeche-hover); outline: none; }
  i { color: var(--kt-text-gedimmt); text-align: center; }
  .wann { color: var(--kt-text-gedimmt); font-variant-numeric: tabular-nums; font-size: 0.9em; }
  .was { min-width: 0; overflow-wrap: anywhere; }
</style>
