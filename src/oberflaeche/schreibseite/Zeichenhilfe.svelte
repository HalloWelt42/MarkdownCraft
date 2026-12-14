<!--
  Lineal und Geodreieck über der Fläche (Stufe 2, Entwurf Stifte 01). Die Anzeige liegt durchlässig über dem
  Blatt: Finger und Maus erreichen die Hilfe über die Fläche (`gesten.ts`, `flaeche.ts`), der Stift zeichnet durch sie
  hindurch. Die Skala zeigt Millimeter des Blatts im jeweiligen Zoom, die Gradzahl steht immer aufrecht. Darunter die
  kleine Leiste zum Einrasten, Geraderücken und Weglegen.
-->
<script lang="ts">
  import { MM } from '../../handschrift/papier/katalog';
  import { anzeigeWinkel, gradOrt, griffOrt, LAENGEN_RASTER, LINEAL_NULL, masse, RASTEN, type HilfeLage } from '../../handschrift/zeichenhilfe';
  import { zahl } from '../../sprachen/format';
  import { T } from '../../texte/huelle';
  import { schreibzustand } from './zustand.svelte';
  import { zeichenhilfe as hilfe } from './hilfeZustand.svelte';

  interface Props {
    /** So viel Platz unten (CSS-Pixel) belegt die Leiste zum Blättern; die kleine Leiste der Hilfe steht darüber. */
    untenFrei?: number;
  }
  let { untenFrei = 0 }: Props = $props();

  const lage = $derived(hilfe.lage);
  /** Bildschirmpixel je Millimeter des Blatts: folgt dem Zoom (die Fläche meldet ihn über `stand`). */
  const mmPx = $derived.by(() => {
    void schreibzustand.stand;
    return MM * (schreibzustand.flaeche?.zoom ?? 1);
  });
  const mass = $derived(lage ? masse(lage.art, hilfe.breite) : null);
  const gradStelle = $derived(lage ? gradOrt(lage, hilfe.breite) : null);
  const griff = $derived(lage ? griffOrt(lage, hilfe.breite) : null);
  const grad = $derived(lage ? Math.abs(anzeigeWinkel(lage.winkel)) : 0);
  const gradText = $derived(`${zahl(grad, { maximumFractionDigits: 1 })}°`);

  /** Teilstriche: so fein, wie es der Zoom erlaubt (mindestens 4 Pixel Abstand), beschriftet je Zentimeter oder gröber. */
  function teilung(px: number): { schritt: number; mittel: number; lang: number; text: number } {
    const schritt = px >= 4 ? 1 : px * 5 >= 4 ? 5 : 10;
    const text = px * 10 >= 22 ? 10 : px * 50 >= 22 ? 50 : 100;
    return { schritt, mittel: schritt === 1 ? 5 : 50, lang: 10, text };
  }

  interface Strich { x1: number; y1: number; x2: number; y2: number; breit: boolean }
  interface Wort { x: number; y: number; text: string }

  /** Skala des Lineals entlang der oberen Kante, die Null `LINEAL_NULL` Pixel nach dem Anfang. */
  function linealSkala(laenge: number, px: number): { striche: Strich[]; worte: Wort[] } {
    const t = teilung(px);
    const striche: Strich[] = [];
    const worte: Wort[] = [];
    const bis = Math.floor((laenge - 50) / px);
    for (let mm = 0; mm <= bis; mm += t.schritt) {
      const x = LINEAL_NULL + mm * px;
      const l = mm % t.lang === 0 ? 18 : mm % t.mittel === 0 ? 12 : 7;
      striche.push({ x1: x, y1: 0, x2: x, y2: l, breit: mm % t.lang === 0 });
      if (mm % t.text === 0) worte.push({ x, y: 31, text: zahl(mm / 10) });
    }
    return { striche, worte };
  }

  /** Geodreieck: Millimeter beidseits der Mitte auf der Zeichenkante, Winkel im Halbkreis um die Mitte. */
  function geoSkala(laenge: number, tiefe: number, px: number): { striche: Strich[]; worte: Wort[] } {
    const t = teilung(px);
    const striche: Strich[] = [];
    const worte: Wort[] = [];
    const halb = laenge / 2;
    for (let mm = 0; mm * px <= halb - 6; mm += t.schritt) {
      for (const s of mm ? [-1, 1] : [1]) {
        const x = s * mm * px;
        const l = mm % t.lang === 0 ? 14 : mm % t.mittel === 0 ? 10 : 6;
        striche.push({ x1: x, y1: 0, x2: x, y2: l, breit: mm % t.lang === 0 });
        if (mm && mm % t.text === 0) worte.push({ x, y: 25, text: zahl(mm / 10) });
      }
    }
    // Die Winkelskala beginnt unter der Reihe der Zentimeterzahlen, damit sich keine Zahlen überlagern.
    const r = tiefe * 0.47;
    const innen = (x: number, y: number) => y > 30 && y < tiefe - Math.abs(x) - 4;
    for (let g = 0; g <= 180; g++) {
      const a = (g * Math.PI) / 180;
      const l = g % 10 === 0 ? 14 : g % 5 === 0 ? 9 : 5;
      const x1 = Math.cos(a) * r;
      const y1 = Math.sin(a) * r;
      if (!innen(x1, y1)) continue;
      striche.push({ x1, y1, x2: Math.cos(a) * (r - l), y2: Math.sin(a) * (r - l), breit: g % 10 === 0 });
      const xt = Math.cos(a) * (r - 24);
      const yt = Math.sin(a) * (r - 24);
      if (g % 10 === 0 && g > 0 && g < 180 && yt > 36 && innen(xt, yt + 6)) worte.push({ x: xt, y: yt + 3, text: String(g) });
    }
    return { striche, worte };
  }

  const skala = $derived.by(() => {
    if (!lage || !mass) return { striche: [], worte: [] };
    return lage.art === 'lineal' ? linealSkala(mass.laenge, mmPx) : geoSkala(mass.laenge, mass.tiefe, mmPx);
  });

  function form(h: HilfeLage, laenge: number, tiefe: number): string {
    return h.art === 'lineal' ? `M0 0 H${laenge} V${tiefe} H0 Z` : `M${-laenge / 2} 0 H${laenge / 2} L0 ${tiefe} Z`;
  }
</script>

<div class="zeichenhilfe kt-nicht-drucken" bind:clientWidth={hilfe.breite} bind:clientHeight={hilfe.hoehe} aria-hidden={!lage}>
  {#if lage && mass && gradStelle && griff}
    <svg class="koerper" aria-hidden="true">
      <g transform={`translate(${lage.x} ${lage.y}) rotate(${lage.winkel})`}>
        <path class="flaeche" d={form(lage, mass.laenge, mass.tiefe)} />
        {#each skala.striche as s, i (i)}<line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} class:breit={s.breit} />{/each}
        {#each skala.worte as w, i (i)}<text x={w.x} y={w.y}>{w.text}</text>{/each}
        {#if lage.art === 'geodreieck'}<circle class="mittelpunkt" cx="0" cy="0" r="3" />{/if}
      </g>
    </svg>
    <span class="gradzahl" class:rastet={lage.rastet} style:left={`${gradStelle.x}px`} style:top={`${gradStelle.y}px`}
      role="status" aria-label={T.zeichenhilfe.winkel(zahl(grad, { maximumFractionDigits: 1 }))}>{gradText}</span>
    <span class="griff" style:left={`${griff.x}px`} style:top={`${griff.y}px`} title={T.zeichenhilfe.drehen} aria-hidden="true">
      <i class="fa-solid fa-rotate"></i>
    </span>

    <div class="leiste kt-schwebend kt-leiste" role="toolbar" aria-label={T.zeichenhilfe.leiste} style:--unten-frei={`${untenFrei}px`}>
      <span class="kt-segment" role="radiogroup" aria-label={T.zeichenhilfe.rasten}>
        <i class="fa-solid fa-rotate art" aria-hidden="true"></i>
        {#each RASTEN as r (r)}
          <button type="button" role="radio" class:aktiv={hilfe.rasten === r} aria-checked={hilfe.rasten === r}
            title={T.zeichenhilfe.rasterName[r]} aria-label={T.zeichenhilfe.rasterName[r]} onclick={() => hilfe.rastenWaehlen(r)}>{T.zeichenhilfe.raster[r]}</button>
        {/each}
      </span>
      <span class="kt-segment" role="radiogroup" aria-label={T.zeichenhilfe.laenge}>
        <i class="fa-solid fa-arrows-left-right art" aria-hidden="true"></i>
        {#each LAENGEN_RASTER as r (r)}
          <button type="button" role="radio" class:aktiv={hilfe.laengenRaster === r} aria-checked={hilfe.laengenRaster === r}
            title={T.zeichenhilfe.laengenName[r]} aria-label={T.zeichenhilfe.laengenName[r]} onclick={() => hilfe.laengenRasterWaehlen(r)}>{T.zeichenhilfe.laengenRaster[r]}</button>
        {/each}
      </span>
      <button type="button" class="kt-symbolknopf" class:aktiv={hilfe.mathematik} aria-pressed={hilfe.mathematik}
        title={T.zeichenhilfe.mathematik} aria-label={T.zeichenhilfe.mathematik} onclick={() => hilfe.mathematikUmschalten()}>
        <i class="fa-solid fa-square-root-variable" aria-hidden="true"></i>
      </button>
      <button type="button" class="kt-knopf flach" title={T.zeichenhilfe.gerade} aria-label={T.zeichenhilfe.gerade} onclick={() => hilfe.gerade()}>
        <i class="fa-solid fa-ruler-horizontal"></i>0°
      </button>
      <button type="button" class="kt-symbolknopf" title={T.zeichenhilfe.weglegen} aria-label={T.zeichenhilfe.weglegen} onclick={() => hilfe.weglegen()}>
        <i class="fa-solid fa-xmark"></i>
      </button>
    </div>
  {/if}
</div>

<style>
  /* Durchlässig: Finger und Maus kommen über die Fläche zur Hilfe, der Stift zeichnet hindurch. */
  .zeichenhilfe { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
  .koerper { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
  .flaeche {
    fill: color-mix(in srgb, var(--kt-flaeche-schwebend) 80%, transparent);
    stroke: var(--kt-text-gedimmt); stroke-width: 1;
    filter: drop-shadow(0 2px 6px rgb(0 0 0 / 0.18));
  }
  line { stroke: var(--kt-text-gedimmt); stroke-width: 0.7; }
  line.breit { stroke-width: 1.1; }
  text { fill: var(--kt-text-gedimmt); font-size: 10px; text-anchor: middle; font-family: var(--kt-schrift-ui); }
  .mittelpunkt { fill: var(--kt-text-gedimmt); }
  .gradzahl {
    position: absolute; transform: translate(-50%, -50%); padding: 3px 9px; border-radius: 4px; white-space: nowrap;
    background: var(--kt-flaeche-schwebend); color: var(--kt-text); border: 1px solid var(--kt-linie);
    font-weight: 600; font-variant-numeric: tabular-nums;
  }
  .gradzahl.rastet { background: var(--kt-akzent); color: var(--kt-akzent-text); border-color: var(--kt-akzent); }
  .griff {
    position: absolute; transform: translate(-50%, -50%); width: 34px; height: 34px; border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    background: var(--kt-flaeche-schwebend); color: var(--kt-text-gedimmt); border: 1px solid var(--kt-text-gedimmt);
  }
  .leiste {
    /* Mittig mit voller Breite zur Verfügung: erst bei zu wenig Platz bricht die Leiste um. */
    position: absolute; inset-inline: 0; margin-inline: auto; width: fit-content; bottom: calc(var(--unten-frei, 0px) + var(--kt-abstand-3));
    pointer-events: auto; gap: var(--kt-abstand-2); max-width: calc(100% - 2 * var(--kt-abstand-3)); flex-wrap: wrap; justify-content: center;
  }
  .leiste button { touch-action: manipulation; }
  .leiste .kt-knopf { gap: var(--kt-abstand-1); }
  .leiste .art { align-self: center; padding: 0 var(--kt-abstand-2); color: var(--kt-text-gedimmt); font-size: 0.8rem; }
</style>
