<!--
  Fußleiste der Buchseite (Entwurf Buchseiten 01). Ganze Seite: wie viel ausgefüllt ist, "Rahmen ändern" und
  "Los" zur ersten offenen Kachel. Rahmen ändern: entfernen und übernehmen. Offene Kachel: ganze Seite, vorige und
  nächste, dazwischen alle Kacheln; passen sie nicht nebeneinander, rollen sie waagrecht. In einer offenen Kachel liegt
  außerdem ein Schleier über dem Rest der Seite, und links oben steht, wie stark sie vergrößert ist.
-->
<script lang="ts">
  import { zahl } from '../../sprachen/format';
  import { T } from '../../texte/huelle';
  import { leisteUnten } from '../bausteine/schicht.svelte';
  import type { BuchSicht } from './buchsicht.svelte';

  let { sicht }: { sicht: BuchSicht } = $props();

  /** So weit reicht der freie Rand um eine offene Kachel (Pixel der Fläche). */
  const RAND = 6;

  const kacheln = $derived(sicht.kacheln);
  const fertig = $derived(kacheln.filter((k) => k.voll).length);
  const offen = $derived(sicht.kachel);
  const gewaehlt = $derived(kacheln.find((k) => k.kachel.id === sicht.gewaehlt)?.kachel);
  const loch = $derived.by(() => {
    const r = sicht.ansicht.kachel;
    return r ? `M${r.x0 - RAND} ${r.y0 - RAND}V${r.y1 + RAND}H${r.x1 + RAND}V${r.y0 - RAND}z` : '';
  });

  let reihe = $state<HTMLDivElement | null>(null);
  // Die offene Kachel bleibt in der rollenden Reihe zu sehen (ohne scrollIntoView, das auch die Seite rollte).
  $effect(() => {
    const ort = reihe;
    const taste = offen && ort?.querySelector<HTMLElement>(`[data-zu="${offen.id}"]`);
    if (ort && taste) ort.scrollLeft = taste.offsetLeft - (ort.clientWidth - taste.offsetWidth) / 2;
  });
</script>

{#if offen}
  <svg class="schleier" aria-hidden="true"><path fill-rule="evenodd" d={`M-10-10H9999V9999H-10z${loch}`} /></svg>
  <span class="lupe">{T.buchseite.fach(zahl(sicht.ansicht.fach, { minimumFractionDigits: 1, maximumFractionDigits: 1 }))}</span>
{/if}
<div class="ort kt-nicht-drucken">
  <div class="fuss" role="toolbar" aria-label={T.buchseite.kacheln} use:leisteUnten>
    {#if offen}
      {@const vorige = sicht.nachbar(-1)}
      {@const naechste = sicht.nachbar(1)}
      <button title={T.buchseite.ganzeSeite} aria-label={T.buchseite.ganzeSeite} onclick={() => sicht.zeigen(null)}><i class="fa-solid fa-table-cells-large"></i></button>
      <button title={T.buchseite.vorige} aria-label={T.buchseite.vorige} disabled={!vorige} onclick={() => sicht.blaettern(-1)}><i class="fa-solid fa-chevron-left"></i></button>
      <div class="namen" bind:this={reihe}>
        {#each kacheln as { kachel: k, voll } (k.id)}
          <button class="kachel" class:voll class:jetzt={k.id === offen.id} data-zu={k.id} aria-label={T.buchseite.kachel(k.name, voll)}
            aria-current={k.id === offen.id ? 'true' : undefined} onclick={() => sicht.zeigen(k.id)}>{k.name}</button>
        {/each}
      </div>
      <button title={T.buchseite.naechste} aria-label={T.buchseite.naechste} disabled={!naechste} onclick={() => sicht.blaettern(1)}><i class="fa-solid fa-chevron-right"></i></button>
    {:else if sicht.rahmen}
      <span class="text">{T.buchseite.neuerRahmen}</span>
      <button title={T.buchseite.rahmenWeg} aria-label={T.buchseite.rahmenWeg} disabled={!gewaehlt || sicht.beschrieben(gewaehlt)}
        onclick={() => sicht.rahmenEntfernen()}><i class="fa-regular fa-trash-can"></i></button>
      <button class="los" onclick={() => sicht.rahmenUmschalten()}>{T.buchseite.uebernehmen}</button>
    {:else}
      <span class="text">{T.buchseite.ausgefuellt(fertig, kacheln.length)}</span>
      <button onclick={() => sicht.rahmenUmschalten()}><i class="fa-solid fa-crop-simple"></i>{T.buchseite.rahmen}</button>
      <button class="los" disabled={!kacheln.length} onclick={() => sicht.los()}><i class="fa-solid fa-pen"></i>{fertig ? T.buchseite.weiter : T.buchseite.los}</button>
    {/if}
  </div>
</div>

<style>
  .schleier { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  .schleier path { fill: var(--buch-tisch); opacity: 0.62; }
  .lupe {
    position: absolute;
    left: 14px;
    top: 12px;
    z-index: 5;
    padding: 5px 10px;
    border-radius: 4px;
    background: var(--kt-flaeche-schwebend);
    box-shadow: var(--kt-schatten);
    color: var(--kt-text-gedimmt);
    font-size: 15px;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }
  .ort {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 5;
    display: flex;
    justify-content: center;
    padding: 0 8px 16px;
    pointer-events: none;
  }
  .fuss {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    max-width: 100%;
    padding: 5px;
    border-radius: 6px;
    background: var(--kt-flaeche-schwebend);
    box-shadow: var(--kt-schatten);
    white-space: nowrap;
    pointer-events: auto;
  }
  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    gap: 9px;
    min-width: 44px;
    height: 44px;
    padding: 0 9px;
    border: 0;
    border-radius: 4px;
    background: none;
    color: var(--kt-text);
    font: inherit;
    font-size: 17px;
    cursor: pointer;
    touch-action: manipulation;
  }
  button:hover:not(:disabled), button:focus-visible { background: var(--kt-flaeche-hover); }
  button:disabled { opacity: 0.35; cursor: default; }
  .text { overflow: hidden; padding: 0 10px; color: var(--kt-text-gedimmt); font-size: 17px; font-variant-numeric: tabular-nums; text-overflow: ellipsis; }
  button.los, button.los:hover:not(:disabled), button.los:focus-visible { padding: 0 16px; background: var(--kt-akzent); color: var(--kt-akzent-text); font-weight: 600; }
  .namen { display: flex; gap: 4px; min-width: 0; overflow-x: auto; scrollbar-width: none; position: relative; }
  .namen::-webkit-scrollbar { display: none; }
  button.kachel, button.kachel:hover:not(:disabled) { min-width: 52px; background: var(--buch-offen); font-weight: 500; touch-action: pan-x; }
  button.kachel.voll, button.kachel.voll:hover:not(:disabled) { background: var(--buch-fertig); }
  button.kachel.jetzt, button.kachel.jetzt:hover:not(:disabled) { background: var(--buch-offen-voll); color: #fff; }
  button.kachel.voll.jetzt, button.kachel.voll.jetzt:hover:not(:disabled) { background: var(--buch-fertig-voll); }
</style>
