<!-- Mischpalette: Farben auftragen, mit dem Finger oder Stift wie Pigment verrühren und wieder aufnehmen. -->
<script lang="ts" module>
  /** Klein gerechnet und groß gezeigt: So bleibt das Rühren auch auf älteren Tablets flüssig. */
  const [B, H] = [140, 92];
  /** Bleibt, solange die App offen ist. */
  let feld: Float32Array | null = null;
</script>

<script lang="ts">
  import { onMount } from 'svelte';
  import { pigmentMischen } from '../../../malerei/farbe/pigment';
  import { hexAus, rgbVon, type Rgb } from '../../../malerei/farbe/umrechnen';
  import { M } from '../../../texte/malerei';
  import type { Studio } from '../studio.svelte';

  let { studio }: { studio: Studio } = $props();
  const ARTEN = ['auftragen', 'mischen', 'aufnehmen'] as const;
  const SYMBOLE = { auftragen: 'fa-solid fa-paintbrush', mischen: 'fa-solid fa-hand-sparkles', aufnehmen: 'fa-solid fa-eye-dropper' };
  const RADIUS = 11;
  const GRUND = 0.965;
  let art = $state<(typeof ARTEN)[number]>('auftragen');
  let c: HTMLCanvasElement;
  let letzter: { x: number; y: number } | null = null;
  let traegt: Rgb = { r: 1, g: 1, b: 1 };

  const pixel = (x: number, y: number): Rgb => {
    const i = (Math.min(H - 1, Math.max(0, Math.round(y))) * B + Math.min(B - 1, Math.max(0, Math.round(x)))) * 3;
    const f = feld as Float32Array;
    return { r: f[i], g: f[i + 1], b: f[i + 2] };
  };
  function malen(): void {
    const k = c.getContext('2d');
    if (!k || !feld) return;
    const bild = k.createImageData(B, H);
    for (let i = 0; i < B * H; i++) {
      for (let n = 0; n < 3; n++) bild.data[i * 4 + n] = feld[i * 3 + n] * 255;
      bild.data[i * 4 + 3] = 255;
    }
    k.putImageData(bild, 0, 0);
  }
  function tupfen(x: number, y: number): void {
    const f = feld as Float32Array;
    if (art === 'mischen') traegt = pigmentMischen(traegt, pixel(x, y), 0.22);
    const staerke = art === 'auftragen' ? 0.55 : 0.42;
    for (let py = Math.max(0, Math.floor(y - RADIUS)); py <= Math.min(H - 1, y + RADIUS); py++) {
      for (let px = Math.max(0, Math.floor(x - RADIUS)); px <= Math.min(B - 1, x + RADIUS); px++) {
        const d = Math.hypot(px - x, py - y) / RADIUS;
        if (d >= 1) continue;
        const i = (py * B + px) * 3;
        const neu = pigmentMischen({ r: f[i], g: f[i + 1], b: f[i + 2] }, traegt, staerke * (1 - d * d));
        [f[i], f[i + 1], f[i + 2]] = [neu.r, neu.g, neu.b];
      }
    }
  }
  const ort = (e: PointerEvent): { x: number; y: number } => {
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * B, y: ((e.clientY - r.top) / r.height) * H };
  };
  function runter(e: PointerEvent): void {
    e.preventDefault();
    c.setPointerCapture(e.pointerId);
    letzter = ort(e);
    traegt = art === 'auftragen' ? rgbVon(studio.wahl.farbe) : pixel(letzter.x, letzter.y);
    bewegt(e);
  }
  function bewegt(e: PointerEvent): void {
    if (!letzter) return;
    const p = ort(e);
    if (art === 'aufnehmen') {
      studio.farbeSetzen(hexAus(pixel(p.x, p.y)));
      return;
    }
    const n = Math.max(1, Math.ceil(Math.hypot(p.x - letzter.x, p.y - letzter.y) / 2.5));
    for (let i = 1; i <= n; i++) tupfen(letzter.x + ((p.x - letzter.x) * i) / n, letzter.y + ((p.y - letzter.y) * i) / n);
    letzter = p;
    malen();
  }
  function leeren(): void {
    feld = new Float32Array(B * H * 3).fill(GRUND);
    malen();
  }
  onMount(() => (feld ? malen() : leeren()));
</script>

<div class="mal-inhalt">
  <div class="mal-wahl" role="group">
    {#each ARTEN as a (a)}<button type="button" class:an={art === a} aria-pressed={art === a} onclick={() => (art = a)}><i class={SYMBOLE[a]} aria-hidden="true"></i>{M.mischen[a]}</button>{/each}
  </div>
  <canvas bind:this={c} width={B} height={H} aria-label={M.mischen.flaeche} onpointerdown={runter} onpointermove={bewegt} onpointerup={() => (letzter = null)} onpointercancel={() => (letzter = null)}></canvas>
  <div class="mal-zeile">
    <span class="farbe fuellt" style:background={studio.wahl.farbe}></span>
    <button type="button" class="kt-knopf" onclick={leeren}>{M.mischen.leeren}</button>
  </div>
</div>

<style>
  canvas { display: block; width: 100%; aspect-ratio: 140 / 92; border-radius: 6px; touch-action: none; cursor: crosshair; }
  .farbe { height: 34px; border-radius: 5px; }
</style>
