<!-- Über der Leinwand beim Konstruieren: Entwurf, Auswahl, Griffe und Fangpunkt. Fassen tut sie die Malfläche selbst. -->
<script lang="ts">
  import { massLinien, umriss, weit, winkelVon, zwischenpunkt } from '../../malerei/konstruktion/geometrie';
  import type { FangArt } from '../../malerei/konstruktion/einrasten';
  import type { Objekt } from '../../malerei/konstruktion/modell';
  import { alsPfad } from '../../malerei/konstruktion/zeichnen';
  import { MALEREI } from '../../malerei/vorgaben';
  import { M } from '../../texte/malerei';
  import { RAHMENGRIFFE } from './konstruktion.svelte';
  import { laengeText } from './namen';
  import type { Ort, Studio } from './studio.svelte';

  let { studio, matrix }: { studio: Studio; matrix: string } = $props();
  const k = $derived(studio.konstruktion);

  /** Umriss eines Objekts als Pfad, bei Gruppen die ihrer Teile. */
  function form(o: Objekt): string {
    if (o.art === 'gruppe') return o.kinder.map(form).join('');
    if (o.art === 'mass') {
      const { a, b, hilfen } = massLinien(o);
      return [[a, b], ...hilfen].map((p) => alsPfad(p, false)).join('');
    }
    return umriss(o).map((z) => alsPfad(z.punkte, z.zu)).join('');
  }
  const entwurf = $derived(k.entwurfObjekt);
  const formen = (o: Objekt): number => (o.art === 'gruppe' ? o.kinder.reduce((n, x) => n + formen(x), 0) : 1);
  const gewaehlt = $derived(k.auswahl.reduce((n, o) => n + formen(o), 0) > MALEREI.konstruktion.umrisseHoechstens ? '' : k.auswahl.map(form).join(''));
  const griffe = $derived.by(() => {
    const g = k.griffe;
    if (!g) return [];
    if ('form' in g) return g.form.map((x) => ({ ...studio.zumSchirm(x), art: x.art as string, an: x.art === 'punkt' && !!k.knotenOffen && x.nr === k.knoten }));
    return RAHMENGRIFFE.map((n) => ({ ...studio.zumSchirm(g.orte[n]), art: n === 'drehen' ? 'drehen' : 'punkt' }));
  });
  /** Vom Knoten zu seinen Griffen, und von einem Ende des Verlaufs zum anderen. */
  const hebel = $derived.by(() => {
    const [knoten, enden] = [griffe.find((g) => 'an' in g && g.an), griffe.filter((g) => g.art.startsWith('verlauf'))];
    const zuege = knoten ? griffe.filter((g) => g.art === 'ein' || g.art === 'aus').map((g) => [knoten, g]) : enden.length === 2 ? [enden] : [];
    return zuege.map((z) => alsPfad(z, false)).join('');
  });
  const rahmen = $derived.by(() => {
    const r = k.auswahlrahmen;
    if (!r) return null;
    const [a, b] = r;
    return alsPfad([a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }], true);
  });
  const fang = $derived(k.fang?.art ? { ...studio.zumSchirm(k.fang.p), art: k.fang.art, winkel: k.fang.winkel } : null);
  /** Fangzeichen um den Punkt, je Art ein eigenes. */
  const ZEICHEN: Record<FangArt, string> = {
    ende: 'M-6 -6H6V6H-6Z', mitte: 'M0 -7L7 6H-7Z', zentrum: 'M-7 0H7M0 -7V7M-5 -5L5 5M-5 5L5 -5', viertel: 'M0 -7L7 0L0 7L-7 0Z',
    schnitt: 'M-6 -6L6 6M-6 6L6 -6', raster: 'M-6 0H6M0 -6V6', linie: 'M-6 6L6 -6M-6 -1V6H1', winkel: 'M-6 6H7M-6 6L4 -6', hilfslinie: 'M-8 0H8M-3 -4L3 4', flucht: 'M-7 -6L6 0L-7 6',
  };
  /** Länge neben der Strecke, die gerade entsteht. */
  const schild = $derived.by(() => {
    const e = k.entwurf;
    if (!e || !entwurf || e.art === 'mass') return null;
    const von = e.punkte[e.punkte.length - 1];
    if (weit(von, e.jetzt) < 0.5) return null;
    const kasten = e.art === 'rechteck' || e.art === 'ellipse';
    const m = studio.bild.massstab;
    const text = kasten ? `${laengeText(Math.abs(e.jetzt.x - von.x), m)} × ${laengeText(Math.abs(e.jetzt.y - von.y), m)}` : `${laengeText(weit(von, e.jetzt), m)}  ${Math.round((360 - winkelVon(von, e.jetzt)) % 360)}°`;
    return { ...studio.zumSchirm(zwischenpunkt(von, e.jetzt) as Ort), text };
  });
</script>

<g transform={matrix}>
  {#if gewaehlt}<path class="gewaehlt" d={gewaehlt} />{/if}
  {#if entwurf}
    <path class="entwurf" d={form(entwurf)} fill={entwurf.fuellung ?? 'none'} fill-rule="evenodd" stroke={entwurf.farbe ?? 'none'} stroke-width={entwurf.staerke} />
    <path class="gewaehlt" d={form(entwurf)} />
  {/if}
  {#if rahmen}<path class="rahmen" d={rahmen} />{/if}
</g>
{#if hebel}<path class="gewaehlt unten" d={hebel} /><path class="gewaehlt" d={hebel} />{/if}
{#each griffe as g, i (i)}
  {#if g.art === 'neu'}<circle class="neu" cx={g.x} cy={g.y} r="4" />
  {:else if g.art === 'punkt'}<rect class="griff" class:an={'an' in g && g.an} x={g.x - 5} y={g.y - 5} width="10" height="10" rx="2" />
  {:else}<circle class="griff" cx={g.x} cy={g.y} r="6" />{/if}
{/each}
{#if fang}
  <g transform="translate({fang.x} {fang.y})">
    <path class="fang unten" d={ZEICHEN[fang.art]} /><path class="fang" d={ZEICHEN[fang.art]} />
    <text class="name" x="13" y="-11">{M.konstruktion.fang[fang.art]}</text>
  </g>
{/if}
{#if schild}<text class="mass" x={schild.x} y={schild.y - 12}>{schild.text}</text>{/if}

<style>
  path, circle, rect { vector-effect: non-scaling-stroke; }
  .entwurf { vector-effect: none; stroke-linecap: round; stroke-linejoin: miter; opacity: 0.75; }
  /* Schmal und ohne hellen Saum: Die Linie der Figur bleibt daneben zu sehen, und nichts wirkt wie ein weißer Rand am Bild. */
  .gewaehlt { fill: none; stroke: #1f6fd6; stroke-width: 1.2px; }
  .gewaehlt.unten { stroke: rgba(255, 255, 255, 0.8); stroke-width: 3.4px; }
  .rahmen { fill: rgba(31, 111, 214, 0.1); stroke: #1f6fd6; stroke-width: 1px; }
  .griff { fill: #fff; stroke: #1f6fd6; stroke-width: 2px; }
  .griff.an { fill: #1f6fd6; stroke: #fff; }
  .neu { fill: #1f6fd6; stroke: #fff; stroke-width: 1.5px; }
  .fang { fill: none; stroke: #d6336c; stroke-width: 1.8px; }
  .fang.unten { stroke: rgba(255, 255, 255, 0.9); stroke-width: 4.4px; }
  text { font-size: 12px; font-weight: 600; paint-order: stroke; stroke: rgba(255, 255, 255, 0.92); stroke-width: 4px; stroke-linejoin: round; white-space: pre; }
  .name { fill: #b3224f; }
  .mass { fill: #14509e; text-anchor: middle; font-size: 13px; font-variant-numeric: tabular-nums; }
</style>
