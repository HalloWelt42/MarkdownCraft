<!-- Anpassen: wirkt als Vorschau auf Ebene oder Auswahl, bis es übernommen ist. -->
<script lang="ts">
  import { FILTER, type Filter } from '../../../malerei/gl/maler';
  import { M } from '../../../texte/malerei';
  import { prozent } from '../namen';
  import Regler from '../Regler.svelte';
  import type { Studio } from '../studio.svelte';

  let { studio }: { studio: Studio } = $props();

  interface Stelle {
    name: string;
    min: number;
    max: number;
    vorgabe: number;
    schritt?: number;
    zeigen?: (w: number) => string;
  }
  const vorzeichen = (w: number): string => `${w > 0 ? '+' : ''}${prozent(w)}`;
  const F = M.filter;
  /** Regler je Anpassung, in der Reihenfolge der Werte des Malkerns. */
  const REGLER: Record<Filter, Stelle[]> = {
    farbe: [
      { name: F.farbton, min: -0.5, max: 0.5, vorgabe: 0, schritt: 0.005, zeigen: (w) => `${Math.round(w * 360)}°` },
      { name: F.saettigung, min: -1, max: 1, vorgabe: 0, zeigen: vorzeichen },
      { name: F.helligkeit, min: -1, max: 1, vorgabe: 0, zeigen: vorzeichen },
    ],
    kontrast: [
      { name: F.kontrast, min: -1, max: 1, vorgabe: 0, zeigen: vorzeichen },
      { name: F.helligkeit, min: -1, max: 1, vorgabe: 0, zeigen: vorzeichen },
      { name: F.mitteltoene, min: -1, max: 1, vorgabe: 0, zeigen: vorzeichen },
    ],
    weich: [{ name: F.radius, min: 0, max: 1, vorgabe: 0.1, zeigen: (w) => String(Math.round(w * 120)) }],
    schaerfen: [
      { name: F.radius, min: 0.05, max: 1, vorgabe: 0.2, zeigen: (w) => String(Math.round(w * 12)) },
      { name: F.staerke, min: 0, max: 1, vorgabe: 0.5 },
    ],
    koernung: [
      { name: F.staerke, min: 0, max: 1, vorgabe: 0.25 },
      { name: F.korn, min: 1, max: 12, vorgabe: 2, schritt: 1, zeigen: String },
    ],
    umkehren: [],
    zweiton: [{ name: F.haerte, min: 0, max: 1, vorgabe: 0.2 }],
    tonwerte: [
      { name: F.schwarz, min: 0, max: 0.95, vorgabe: 0 },
      { name: F.weiss, min: 0.05, max: 1, vorgabe: 1 },
      { name: F.mitteltoene, min: -1, max: 1, vorgabe: 0, zeigen: vorzeichen },
    ],
    balance: [
      { name: F.cyanRot, min: -1, max: 1, vorgabe: 0, zeigen: vorzeichen },
      { name: F.magentaGruen, min: -1, max: 1, vorgabe: 0, zeigen: vorzeichen },
      { name: F.gelbBlau, min: -1, max: 1, vorgabe: 0, zeigen: vorzeichen },
    ],
    grau: [
      { name: F.staerke, min: 0, max: 1, vorgabe: 1 },
      { name: F.gewicht, min: -0.25, max: 1, vorgabe: 0, zeigen: vorzeichen },
    ],
    stufen: [{ name: F.stufen, min: 2, max: 16, vorgabe: 5, schritt: 1, zeigen: String }],
  };
  const SYMBOLE: Record<Filter, string> = {
    farbe: 'fa-rainbow', kontrast: 'fa-sun', weich: 'fa-droplet', schaerfen: 'fa-gem', koernung: 'fa-braille', umkehren: 'fa-repeat', zweiton: 'fa-yin-yang', tonwerte: 'fa-chart-simple', balance: 'fa-scale-balanced', grau: 'fa-circle-half-stroke', stufen: 'fa-stairs',
  };

  const f = $derived(studio.filter);
  function waehlen(art: Filter): void {
    const w = REGLER[art].map((r) => r.vorgabe);
    studio.filterSetzen({ art, werte: [w[0] ?? 0, w[1] ?? 0, w[2] ?? 0], dunkel: studio.wahl.farbe, hell: studio.wahl.zweitfarbe });
  }
  function wert(i: number, w: number): void {
    if (!f) return;
    const werte: [number, number, number] = [...f.werte];
    werte[i] = w;
    studio.filterSetzen({ ...f, werte });
  }
</script>

<div class="mal-inhalt">
  <p class="mal-hinweis">{studio.hatAuswahl ? F.zielAuswahl(studio.aktive.name) : F.ziel(studio.aktive.name)}</p>
  <div class="arten">
    {#each FILTER as art (art)}
      <button type="button" class:an={f?.art === art} aria-pressed={f?.art === art} onclick={() => waehlen(art)}><i class="fa-solid {SYMBOLE[art]}" aria-hidden="true"></i><span>{F.arten[art]}</span></button>
    {/each}
  </div>
  {#if f}
    {#each REGLER[f.art] as r, i (r.name)}
      <Regler beschriftung={r.name} wert={f.werte[i]} min={r.min} max={r.max} schritt={r.schritt ?? 0.01} anzeige={(r.zeigen ?? prozent)(f.werte[i])} onwert={(w) => wert(i, w)} />
    {/each}
    {#if f.art === 'zweiton'}<p class="mal-hinweis">{F.dunkel}</p>{/if}
  {/if}
</div>

<style>
  .arten { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; }
  .arten button { display: flex; align-items: center; gap: 5px; min-width: 0; min-height: max(28px, var(--kt-tippziel)); padding: 4px 4px; border: 0; border-radius: 5px; background: var(--kt-flaeche-hover); color: var(--kt-text); font-size: 0.82rem; text-align: left; }
  .arten button:hover, .arten button:focus-visible { background: var(--kt-flaeche-aktiv); }
  .arten button.an { background: var(--kt-akzent); color: var(--kt-akzent-text); }
  .arten span { min-width: 0; overflow-wrap: anywhere; hyphens: auto; }
  .arten i { width: 16px; text-align: center; flex: none; }
</style>
