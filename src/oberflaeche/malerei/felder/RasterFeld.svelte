<!-- Raster und Hilfslinien beim Zeichnen; sie stehen nie im Bild. -->
<script lang="ts">
  import { FOLGEN, type Hilfslinie } from '../../../malerei/hilfslinien';
  import { M } from '../../../texte/malerei';
  import { MALEREI } from '../../../malerei/vorgaben';
  import { laengeText } from '../namen';
  import Liste from '../Liste.svelte';
  import Regler from '../Regler.svelte';
  import { RASTER, type Studio } from '../studio.svelte';
  import Umschalter from '../Umschalter.svelte';
  import Zahlfeld from '../Zahlfeld.svelte';

  let { studio }: { studio: Studio } = $props();
  const R = MALEREI.konstruktion.raster;
  const r = $derived(studio.raster);
  const h = $derived(studio.wahl.hilfslinien);
  const linien = $derived(studio.bild.hilfslinien);
  const mass = $derived(studio.bild.massstab);
  const flucht = $derived(studio.flucht);
  const NEU = [['fa-grip-lines-vertical', 'senkrecht', 90], ['fa-grip-lines', 'waagrecht', 0], ['fa-slash', 'schraeg', 135]] as const;
  const symbol = (l: Hilfslinie): string => (l.w === 90 ? NEU[0][0] : l.w === 0 ? NEU[1][0] : NEU[2][0]);

  function stellen(l: Hilfslinie, teil: Partial<Hilfslinie>): void {
    studio.hilfslinieLaufend(l.id, teil);
    studio.angabenFertig();
  }
  function fluchtStellen(y: number, nr?: number, x?: number): void {
    studio.fluchtLaufend(y, nr, x);
    studio.angabenFertig();
  }
  /** Angezeigt wird der Winkel wie überall gegen den Uhrzeigersinn. */
  const gedreht = (w: number): number => (((180 - w) % 180) + 180) % 180;
</script>

<div class="mal-inhalt">
  <div class="mal-wahl" role="group">
    {#each RASTER as art (art)}<button type="button" class:an={r.art === art} aria-pressed={r.art === art} onclick={() => (studio.raster.art = art)}>{M.raster.arten[art]}</button>{/each}
  </div>
  {#if r.art === 'quadrat' || r.art === 'iso'}
    <Regler beschriftung={M.raster.abstand} wert={r.abstand} min={R.min} max={R.max} schritt={R.schritt} anzeige={laengeText(r.abstand, studio.bild.massstab)} onwert={(w) => (studio.raster.abstand = w)} />
  {:else if r.art === 'flucht'}
    <div class="mal-wahl" role="group" aria-label={M.raster.punkte}>
      {#each [1, 2] as const as n (n)}<button type="button" class:an={flucht.x.length === n} aria-pressed={flucht.x.length === n} disabled={h.gesperrt} onclick={() => studio.fluchtZahl(n)}>{M.raster.punktzahl(n)}</button>{/each}
    </div>
    <div class="flucht">
      <Zahlfeld beschriftung={M.raster.horizont} wert={flucht.y / mass.px} einheit={mass.einheit} stellen={2} gesperrt={h.gesperrt} onwert={(n) => fluchtStellen(n * mass.px)} />
      {#each flucht.x as x, i (i)}
        <Zahlfeld beschriftung={M.raster.punkt(i + 1)} wert={x / mass.px} einheit={mass.einheit} stellen={2} gesperrt={h.gesperrt} onwert={(n) => fluchtStellen(flucht.y, i, n * mass.px)} />
      {/each}
    </div>
  {/if}

  <h3 class="mal-abschnitt">{M.raster.hilfslinien}</h3>
  <div class="mal-reihe-tasten">
    {#each NEU as [zeichen, name, w] (name)}
      <button type="button" class="mal-taste" title={M.raster[name]} aria-label={M.raster[name]} onclick={() => studio.hilfslinieDazu(w)}><i class="fa-solid {zeichen}" aria-hidden="true"></i></button>
    {/each}
    <button type="button" class="mal-taste letzte" title={M.raster.alleWeg} aria-label={M.raster.alleWeg} disabled={!linien.length || h.gesperrt} onclick={() => studio.angaben({ hilfslinien: [] })}><i class="fa-solid fa-trash" aria-hidden="true"></i></button>
  </div>
  {#each linien as l (l.id)}
    <div class="zeile">
      <i class="fa-solid {symbol(l)}" aria-hidden="true"></i>
      <Zahlfeld beschriftung={l.w === 90 ? 'X' : 'Y'} wert={(l.w === 90 ? l.x : l.y) / mass.px} einheit={mass.einheit} stellen={2} gesperrt={h.gesperrt} onwert={(n) => stellen(l, l.w === 90 ? { x: n * mass.px } : { y: n * mass.px })} />
      <Zahlfeld beschriftung={M.raster.winkel} wert={gedreht(l.w)} einheit="°" stellen={1} gesperrt={h.gesperrt} onwert={(n) => stellen(l, { w: gedreht(n) })} />
      <button type="button" class="mal-taste" title={M.raster.weg} aria-label={M.raster.weg} disabled={h.gesperrt} onclick={() => studio.hilfslinieWeg(l.id)}><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
    </div>
  {/each}
  <Umschalter an={h.zeigen} beschriftung={M.raster.zeigen} onwechsel={(an) => (h.zeigen = an)} />
  <Umschalter an={h.gesperrt} beschriftung={M.raster.sperren} onwechsel={(an) => (h.gesperrt = an)} />
  <Liste untereinander beschriftung={M.raster.folgen} wert={h.folgen} werte={FOLGEN} name={(f) => M.raster.folgt[f]} onwahl={(f) => (h.folgen = f)} />
</div>

<style>
  .flucht { display: flex; flex-direction: column; gap: 4px; }
  .mal-reihe-tasten .letzte { margin-left: auto; }
  .zeile { display: grid; grid-template-columns: 16px minmax(0, 1.2fr) minmax(0, 1fr) auto; align-items: center; gap: 4px; }
  .zeile > i { color: var(--kt-text-gedimmt); font-size: 0.8rem; text-align: center; }
</style>
