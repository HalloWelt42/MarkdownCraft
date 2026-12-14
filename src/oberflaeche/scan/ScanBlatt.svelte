<!--
  Eine Seite groß: das Bild so groß, wie Platz ist, darüber die Rahmen der Bereiche (Stufe E). Im Modus
  "Bereiche" zieht ein Finger, Stift oder die Maus einen neuen Rahmen; er kommt in Anteilen der Seite zurück, so passt
  er zu jedem angezeigten Bild. Die Lage des Bildes misst die Ansicht selbst (object-fit contain), auch nach jeder
  Größenänderung.
-->
<script lang="ts">
  import type { TextRahmen } from '../../scan/text';

  interface Props {
    adresse: string | null;
    alt: string;
    /** Rahmen der Bereiche auf dieser Seite, mit ihrer Nummer in der Sammlung; `hervor` hebt einen hervor. */
    rahmen?: { nummer: number; rahmen: TextRahmen; hervor?: boolean }[];
    /** Ziehen legt einen Bereich an. */
    zeichnen?: boolean;
    onbereich?: (r: TextRahmen) => void;
    /** Ein Rahmen wurde angetippt. */
    onwahl?: (nummer: number) => void;
    /** Breite und Höhe des Bildes in Pixeln, sobald es geladen ist. */
    onmasse?: (b: number, h: number) => void;
  }

  let { adresse, alt, rahmen = [], zeichnen = false, onbereich, onwahl, onmasse }: Props = $props();

  let huelle = $state<HTMLDivElement | null>(null);
  let bild = $state<HTMLImageElement | null>(null);
  /** Lage des gezeichneten Bildes in der Hülle (px). */
  let lage = $state<{ x: number; y: number; b: number; h: number } | null>(null);

  function messen(): void {
    if (!huelle || !bild || !bild.naturalWidth) return;
    const hb = huelle.clientWidth;
    const hh = huelle.clientHeight;
    const s = Math.min(hb / bild.naturalWidth, hh / bild.naturalHeight);
    const b = bild.naturalWidth * s;
    const h = bild.naturalHeight * s;
    lage = { x: (hb - b) / 2, y: (hh - h) / 2, b, h };
  }

  function geladen(): void {
    messen();
    if (bild?.naturalWidth) onmasse?.(bild.naturalWidth, bild.naturalHeight);
  }

  $effect(() => {
    if (!huelle) return;
    const beobachter = new ResizeObserver(messen);
    beobachter.observe(huelle);
    return () => beobachter.disconnect();
  });

  // ---------- Ziehen ----------

  let start = $state<{ x: number; y: number } | null>(null);
  let jetzt = $state<{ x: number; y: number } | null>(null);

  function anteil(e: PointerEvent): { x: number; y: number } | null {
    if (!lage || !huelle) return null;
    const r = huelle.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - r.left - lage.x) / lage.b)),
      y: Math.min(1, Math.max(0, (e.clientY - r.top - lage.y) / lage.h)),
    };
  }

  function runter(e: PointerEvent): void {
    if (!zeichnen || e.button > 0) return;
    const p = anteil(e);
    if (!p) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    start = p;
    jetzt = p;
  }

  function ziehen(e: PointerEvent): void {
    if (start) jetzt = anteil(e) ?? jetzt;
  }

  function hoch(): void {
    if (start && jetzt) {
      const r = { x: Math.min(start.x, jetzt.x), y: Math.min(start.y, jetzt.y), b: Math.abs(jetzt.x - start.x), h: Math.abs(jetzt.y - start.y) };
      // Ein Tipp ist kein Bereich.
      if (r.b > 0.02 && r.h > 0.01) onbereich?.(r);
    }
    start = null;
    jetzt = null;
  }

  const entwurf = $derived(
    start && jetzt ? { x: Math.min(start.x, jetzt.x), y: Math.min(start.y, jetzt.y), b: Math.abs(jetzt.x - start.x), h: Math.abs(jetzt.y - start.y) } : null,
  );

  const stil = (r: TextRahmen) =>
    lage ? `left:${lage.x + r.x * lage.b}px;top:${lage.y + r.y * lage.h}px;width:${r.b * lage.b}px;height:${r.h * lage.h}px` : 'display:none';
</script>

<div class="huelle" class:zeichnen bind:this={huelle} onpointerdown={runter} onpointermove={ziehen} onpointerup={hoch} onpointercancel={hoch}
  role="presentation">
  {#if adresse}<img bind:this={bild} src={adresse} {alt} onload={geladen} draggable="false" />{/if}
  {#each rahmen as r (r.nummer)}
    <button class="rahmen" class:hervor={r.hervor} style={stil(r.rahmen)} aria-label={String(r.nummer)}
      onpointerdown={(e) => e.stopPropagation()} onclick={() => onwahl?.(r.nummer)}><span class="marke">{r.nummer}</span></button>
  {/each}
  {#if entwurf}<span class="rahmen entwurf" style={stil(entwurf)}></span>{/if}
</div>

<style>
  .huelle { position: relative; flex: 1; min-width: 0; min-height: 0; align-self: stretch; overflow: hidden; touch-action: auto; }
  .huelle.zeichnen { cursor: crosshair; touch-action: none; user-select: none; -webkit-user-select: none; }
  img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; pointer-events: none; }
  .rahmen {
    position: absolute; padding: 0; border: 2px solid var(--kt-akzent); border-radius: 2px;
    background: color-mix(in srgb, var(--kt-akzent) 10%, transparent); cursor: pointer;
  }
  .rahmen.hervor { background: color-mix(in srgb, var(--kt-akzent) 22%, transparent); }
  .rahmen.entwurf { border-style: dashed; pointer-events: none; }
  .marke {
    position: absolute; top: -2px; left: -2px; min-width: 1.4em; padding: 0 0.3em; border-radius: 2px 0 2px 0;
    background: var(--kt-akzent); color: var(--kt-akzent-text); font-size: 0.8rem; font-weight: 600; line-height: 1.4; text-align: center;
  }
</style>
