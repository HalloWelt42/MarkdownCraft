<!-- Über der Leinwand beim Messen: Zug, Längen an den Strecken und Winkel an den Ecken. -->
<script lang="ts">
  import { zwischenpunkt } from '../../malerei/konstruktion/geometrie';
  import { alsPfad } from '../../malerei/konstruktion/zeichnen';
  import { gradText, laengeText } from './namen';
  import type { Studio } from './studio.svelte';

  let { studio, matrix }: { studio: Studio; matrix: string } = $props();
  const m = $derived(studio.messen);
  const pfad = $derived.by(() => {
    const f = m.form;
    if (f?.art === 'flaeche') return f.ringe.map((r) => alsPfad(r, true)).join('');
    if (f) return alsPfad([f.a, f.b], false);
    return m.zug.length > 1 ? alsPfad(m.zug, m.zu) : '';
  });
  const punkte = $derived((m.form && m.form.art !== 'flaeche' ? [m.form.a, m.form.b] : m.form ? [] : m.zug).map((p) => studio.zumSchirm(p)));
  const schilder = $derived.by(() => {
    const w = m.werte;
    const mass = studio.bild.massstab;
    if (!w || m.form) return [];
    const strecken = w.strecken.map((l, i) => {
      const a = punkte[i];
      const b = punkte[(i + 1) % punkte.length];
      const mitte = zwischenpunkt(a, b);
      // Kurze Strecken bleiben ohne Schild, sonst deckt es sie zu.
      return Math.hypot(b.x - a.x, b.y - a.y) < 44 ? null : { x: mitte.x, y: mitte.y - 8, text: laengeText(l, mass) };
    });
    const winkel = w.winkel.map((g, i) => (g === null ? null : { x: punkte[i].x, y: punkte[i].y + 22, text: gradText(g) }));
    return [...strecken, ...winkel].filter((s) => !!s);
  });
  const fang = $derived(m.fang?.art ? studio.zumSchirm(m.fang.p) : null);
</script>

{#if pfad}<g transform={matrix}><path class="flaeche" class:zu={m.zu || m.form?.art === 'flaeche'} d={pfad} fill-rule="evenodd" /><path class="zug unten" d={pfad} /><path class="zug" d={pfad} /></g>{/if}
{#each punkte as p, i (i)}<circle class="punkt" cx={p.x} cy={p.y} r="4.5" />{/each}
{#if fang}<path class="fang unten" d="M{fang.x - 9} {fang.y}h18M{fang.x} {fang.y - 9}v18" /><path class="fang" d="M{fang.x - 9} {fang.y}h18M{fang.x} {fang.y - 9}v18" />{/if}
{#each schilder as s, i (i)}<text x={s.x} y={s.y}>{s.text}</text>{/each}

<style>
  path, circle { fill: none; vector-effect: non-scaling-stroke; }
  .zug { stroke: #b3224f; stroke-width: 1.8px; }
  .zug.unten, .fang.unten { stroke: rgba(255, 255, 255, 0.88); stroke-width: 4.4px; }
  .flaeche.zu { fill: rgba(179, 34, 79, 0.14); }
  .punkt { fill: #b3224f; stroke: #fff; stroke-width: 1.5px; }
  .fang { stroke: #b3224f; stroke-width: 1.8px; }
  text { fill: #8c1a3e; font-size: 13px; font-weight: 600; text-anchor: middle; font-variant-numeric: tabular-nums; paint-order: stroke; stroke: rgba(255, 255, 255, 0.94); stroke-width: 4px; stroke-linejoin: round; white-space: pre; }
</style>
