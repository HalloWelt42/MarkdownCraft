<!-- Werte der Messung in der Leiste unten. Die Zeile bleibt gleich hoch, ob gemessen ist oder nicht. -->
<script lang="ts">
  import { winkelVon } from '../../malerei/konstruktion/geometrie';
  import { M } from '../../texte/malerei';
  import { MESSARTEN, type Messart } from './messen.svelte';
  import { flaecheText, gradText, laengeText } from './namen';
  import type { Studio } from './studio.svelte';

  let { studio }: { studio: Studio } = $props();
  const T = M.messen;
  const m = $derived(studio.messen);
  const mass = $derived(studio.bild.massstab);
  const SYMBOL: Record<Messart, string> = { punkte: 'fa-ruler', form: 'fa-draw-polygon' };

  const werte = $derived.by((): [string, string][] => {
    const f = m.form;
    if (f?.art === 'flaeche') return [[T.flaeche, flaecheText(f.flaeche, mass)], [T.umfang, laengeText(f.umfang, mass)]];
    if (f?.art === 'durchmesser') return [[T.durchmesser, laengeText(f.laenge, mass)], [T.radius, laengeText(f.laenge / 2, mass)], [T.umfang, laengeText(f.laenge * Math.PI, mass)], [T.flaeche, flaecheText((f.laenge / 2) ** 2 * Math.PI, mass)]];
    const [w, zug] = f ? [null, [f.a, f.b]] : [m.werte, m.zug];
    if (w && w.flaeche !== null) return [[T.flaeche, flaecheText(w.flaeche, mass)], [T.umfang, laengeText(w.laenge, mass)]];
    if (w && zug.length > 2) return [[T.laenge, laengeText(w.laenge, mass)]];
    if (zug.length !== 2) return [];
    const [a, b] = zug;
    return [[T.laenge, laengeText(Math.hypot(b.x - a.x, b.y - a.y), mass)], [T.breite, laengeText(Math.abs(b.x - a.x), mass)], [T.hoehe, laengeText(Math.abs(b.y - a.y), mass)], [T.winkel, gradText((360 - winkelVon(a, b)) % 360)]];
  });
</script>

{#each MESSARTEN as a (a)}
  <button type="button" class="mal-taste" class:an={m.art === a} title={T.arten[a]} aria-label={T.arten[a]} aria-pressed={m.art === a} onclick={() => m.artWaehlen(a)}><i class="fa-solid {SYMBOL[a]}" aria-hidden="true"></i></button>
{/each}
<div class="werte" aria-live="polite">
  {#each werte as [name, wert] (name)}<span><small>{name}</small><b>{wert}</b></span>{:else}<span class="hinweis">{T.hinweis[m.art]}</span>{/each}
</div>
<button type="button" class="mal-taste" title={M.zuruecksetzen} aria-label={M.zuruecksetzen} disabled={m.leer} onclick={() => m.leeren()}><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>

<style>
  .werte { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 14px; min-height: 30px; padding: 0 10px; font-size: 0.92rem; }
  span { white-space: nowrap; }
  small { margin-right: 5px; font-size: 0.82rem; color: var(--kt-text-gedimmt); }
  b { font-weight: 600; font-variant-numeric: tabular-nums; }
  .hinweis { white-space: normal; color: var(--kt-text-gedimmt); }
</style>
