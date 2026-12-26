<!-- Über der Leinwand: Raster, Hilfslinien, Symmetrie, entstehende Auswahl, Griffe zum Verwandeln, Pinselkreis und Lupe. -->
<script lang="ts">
  import { eckenOrte, GRIFFE, griffOrte, type Griff } from '../../malerei/verwandeln';
  import { fluchtStrahlen } from '../../malerei/flucht';
  import { imBlatt as linieImBlatt, type Hilfslinie } from '../../malerei/hilfslinien';
  import { MALEREI } from '../../malerei/vorgaben';
  import { ansichtMatrix } from '../../malerei/gl/maler';
  import { M } from '../../texte/malerei';
  import { feldOffen } from './befehle';
  import KonstruktionUeber from './KonstruktionUeber.svelte';
  import MessenUeber from './MessenUeber.svelte';
  import { istPinselWerkzeug, type Ort, type Studio } from './studio.svelte';

  let { studio, schwebt }: { studio: Studio; schwebt: Ort | null } = $props();

  let svg = $state<SVGSVGElement>();
  const { b, h } = $derived({ b: studio.bild.breite, h: studio.bild.hoehe });
  const matrix = $derived.by(() => {
    const m = ansichtMatrix(studio.ansicht);
    return `matrix(${m[0]} ${m[1]} ${m[3]} ${m[4]} ${m[6]} ${m[7]})`;
  });

  /** Linien des Rasters im Blatt. */
  const raster = $derived.by(() => {
    const { art, abstand } = studio.raster;
    const zuege: string[] = [];
    if (art === 'quadrat') {
      for (let x = abstand; x < b; x += abstand) zuege.push(`M${x} 0V${h}`);
      for (let y = abstand; y < h; y += abstand) zuege.push(`M0 ${y}H${b}`);
    } else if (art === 'drittel') {
      zuege.push(`M${b / 3} 0V${h}M${(b * 2) / 3} 0V${h}M0 ${h / 3}H${b}M0 ${(h * 2) / 3}H${b}`);
    } else if (art === 'iso') {
      const s = b * Math.tan(Math.PI / 6);
      for (let y = -s; y < h + s; y += abstand) zuege.push(`M0 ${y}L${b} ${y + s}M0 ${y}L${b} ${y - s}`);
      for (let x = 0; x < b; x += abstand * Math.cos(Math.PI / 6)) zuege.push(`M${x} 0V${h}`);
    } else if (art === 'flucht') {
      const r = 12 * (b + h);
      const { fluchtpunkte } = studio;
      for (const p of fluchtpunkte) for (const w of fluchtStrahlen(p, b, h)) zuege.push(`M${p.x} ${p.y}l${r * Math.cos((w * Math.PI) / 180)} ${r * Math.sin((w * Math.PI) / 180)}`);
      zuege.push(`M0 ${fluchtpunkte[0].y}H${b}`);
    }
    return zuege.join('');
  });

  const achsen = $derived.by(() => {
    const s = studio.symmetrie;
    const r = b + h;
    if (s.art === 'aus') return '';
    const zeilen: number[] = s.art === 'senkrecht' ? [90, 270] : s.art === 'waagrecht' ? [0, 180] : s.art === 'vier' ? [0, 90, 180, 270] : Array.from({ length: s.felder }, (_, i) => 90 + (360 / s.felder) * i);
    return zeilen.map((w) => `M${s.x} ${s.y}l${r * Math.cos((w * Math.PI) / 180)} ${r * Math.sin((w * Math.PI) / 180)}`).join('');
  });

  const H = MALEREI.konstruktion.hilfslinie;
  /** Hilfslinien samt Griff: Er steht neben dem Blatt, damit der Stift beim Malen nichts fasst. */
  const amRand = (l: Hilfslinie): Ort => ({ x: Math.min(b, Math.max(0, l.x)), y: Math.min(h, Math.max(0, l.y)) });
  let gefasst = $state<string | null>(null);
  const hilfslinien = $derived(studio.hilfslinien.flatMap((l) => {
    // Eine gefasste Linie behält ihren Griff auch außerhalb des Blatts, sonst bricht der Zug mit ihm ab.
    const enden = linieImBlatt(l, b, h) ?? (l.id === gefasst ? [amRand(l), amRand(l)] : null);
    if (!enden) return [];
    const [p, q] = enden.map((o) => studio.zumSchirm(o));
    const lang = Math.hypot(p.x - q.x, p.y - q.y) || 1;
    const [dx, dy] = [((p.x - q.x) / lang) * H.griff, ((p.y - q.y) / lang) * H.griff];
    return [{ l, d: `M${enden[0].x} ${enden[0].y}L${enden[1].x} ${enden[1].y}`, griffe: [{ x: p.x + dx, y: p.y + dy }, { x: q.x - dx, y: q.y - dy }] }];
  }));
  function hilfslinieFassen(e: PointerEvent, l: Hilfslinie): void {
    const art = e.pointerType === 'mouse' ? 'maus' : 'stift';
    let draussen = false;
    gefasst = l.id;
    // Der Griff steht neben dem Blatt: Es zählt der Weg des Zeigers, nicht sein Ort.
    const von = imBlatt(e);
    ziehen(e, (p) => {
      const ziel = { x: l.x + p.x - von.x, y: l.y + p.y - von.y };
      studio.hilfslinieZiehen(l.id, ziel, art);
      const weg = H.weg / studio.ansicht.zoom;
      const jetzt = studio.bild.hilfslinien.find((x) => x.id === l.id);
      draussen = !!jetzt && !linieImBlatt(jetzt, b, h) && (ziel.x < -weg || ziel.y < -weg || ziel.x > b + weg || ziel.y > h + weg);
    }, () => {
      gefasst = null;
      // Ganz hinausgezogen ist sie weg, knapp daneben kommt sie an den Rand zurück.
      const jetzt = studio.bild.hilfslinien.find((x) => x.id === l.id);
      if (draussen) studio.hilfslinieWeg(l.id);
      else if (jetzt && !linieImBlatt(jetzt, b, h)) studio.hilfslinieLaufend(l.id, amRand(jetzt));
      studio.angabenFertig();
    });
  }

  /** Fluchtpunkte lassen sich fassen, solange das Feld Raster offen ist; beim Malen steht der Griff so nicht im Weg. */
  const flucht = $derived(feldOffen(studio, 'raster') && !studio.wahl.hilfslinien.gesperrt ? studio.fluchtpunkte : []);
  function fluchtFassen(e: PointerEvent, nr: number): void {
    ziehen(e, (p) => studio.fluchtLaufend(p.y, nr, p.x), () => studio.angabenFertig());
  }

  const v = $derived(studio.verwandelt);
  /** Griffe auf dem Schirm; 34 px über der Kante steht der zum Drehen. */
  const griffe = $derived.by(() => {
    if (!v) return null;
    const orte = v.ecken ? { ...griffOrte(v.umfang, v.lage, 0), ...eckenOrte(v.ecken) } : griffOrte(v.umfang, v.lage, 34 / studio.ansicht.zoom);
    if (v.ecken) orte.drehen = orte.n;
    return Object.fromEntries(GRIFFE.map((g) => [g, studio.zumSchirm(orte[g])])) as Record<(typeof GRIFFE)[number], Ort>;
  });
  const pfad = $derived(studio.auswahlZug ? studio.auswahlPfad(studio.auswahlZug) : null);
  const kreis = $derived(schwebt && istPinselWerkzeug(studio.werkzeug) && !v ? (studio.aktuell.groesse * studio.ansicht.zoom) / 2 : 0);
  const quelle = $derived(studio.klonquelle && istPinselWerkzeug(studio.werkzeug) && studio.aktuell.pinsel.wirkung === 'klonen' ? studio.zumSchirm(studio.klonquelle) : null);
  const mitte = $derived(studio.symmetrie.art !== 'aus' ? studio.zumSchirm(studio.symmetrie) : null);

  function imBlatt(e: PointerEvent): Ort {
    const r = (svg as SVGSVGElement).getBoundingClientRect();
    return studio.zumBlatt({ x: e.clientX - r.left, y: e.clientY - r.top });
  }
  /** Zieht mit einem Zeiger, bis er abhebt. */
  function ziehen(e: PointerEvent, weiter: (p: Ort) => void, ende?: () => void): void {
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget as SVGElement;
    el.setPointerCapture(e.pointerId);
    const bewegt = (z: Event) => weiter(imBlatt(z as PointerEvent));
    const fertig = () => {
      el.removeEventListener('pointermove', bewegt);
      for (const n of ['pointerup', 'pointercancel']) el.removeEventListener(n, fertig);
      ende?.();
    };
    el.addEventListener('pointermove', bewegt);
    for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, fertig);
  }
  function griff(e: PointerEvent, g: Griff): void {
    studio.griffFassen(g, imBlatt(e));
    ziehen(e, (p) => studio.griffZiehen(p), () => studio.griffLoslassen());
  }
  function mitteZiehen(e: PointerEvent): void {
    ziehen(e, (p) => {
      studio.symmetrie.x = Math.min(b, Math.max(0, p.x));
      studio.symmetrie.y = Math.min(h, Math.max(0, p.y));
    });
  }
</script>

<svg bind:this={svg} class="ueber" aria-hidden="true">
  <defs><clipPath id="mal-blatt"><rect width={b} height={h} /></clipPath></defs>
  <g transform={matrix} clip-path="url(#mal-blatt)">
    {#if raster}<path class="linie unten" d={raster} /><path class="linie" d={raster} />{/if}
    {#each hilfslinien as x (x.l.id)}<path class="linie unten" d={x.d} /><path class="hilfslinie" class:gefasst={gefasst === x.l.id} d={x.d} />{/each}
    {#if achsen}<path class="linie unten" d={achsen} /><path class="achse" d={achsen} />{/if}
  </g>
  {#if pfad}<g transform={matrix}><path class="auswahl unten" d={pfad} /><path class="auswahl" d={pfad} /></g>{/if}
  {#if griffe}
    <path class="auswahl unten" d="M{griffe.nw.x} {griffe.nw.y}L{griffe.no.x} {griffe.no.y}L{griffe.so.x} {griffe.so.y}L{griffe.sw.x} {griffe.sw.y}ZM{griffe.n.x} {griffe.n.y}L{griffe.drehen.x} {griffe.drehen.y}" />
    <path class="rahmen" d="M{griffe.nw.x} {griffe.nw.y}L{griffe.no.x} {griffe.no.y}L{griffe.so.x} {griffe.so.y}L{griffe.sw.x} {griffe.sw.y}ZM{griffe.n.x} {griffe.n.y}L{griffe.drehen.x} {griffe.drehen.y}" />
    {#each GRIFFE.filter((g) => g !== 'drehen' || !v?.ecken) as g (g)}
      <!-- Kleiner Punkt, große Tippfläche. -->
      <g class="griff" role="presentation" onpointerdown={(e) => griff(e, g)}>
        <circle class="tippen" cx={griffe[g].x} cy={griffe[g].y} r="20" />
        <circle class="punkt" cx={griffe[g].x} cy={griffe[g].y} r={g === 'drehen' ? 8 : 6} />
      </g>
    {/each}
  {/if}
  {#if studio.werkzeug === 'konstruktion'}<KonstruktionUeber {studio} {matrix} />{:else if studio.werkzeug === 'messen'}<MessenUeber {studio} {matrix} />{/if}
  {#if !studio.wahl.hilfslinien.gesperrt && !v}
    {#each hilfslinien as x (x.l.id)}
      {#each x.griffe as g, i (i)}
        <g class="griff" role="presentation" onpointerdown={(e) => hilfslinieFassen(e, x.l)}>
          <circle class="tippen" cx={g.x} cy={g.y} r={studio.mitMaus ? 9 : 13} />
          <circle class="hilfsgriff" class:gefasst={gefasst === x.l.id} cx={g.x} cy={g.y} r="5" />
        </g>
      {/each}
    {/each}
  {/if}
  {#each v ? [] : flucht as p, i (i)}
    {@const g = studio.zumSchirm(p)}
    <g class="griff" role="presentation" onpointerdown={(e) => fluchtFassen(e, i)}>
      <title>{M.raster.arten.flucht}</title>
      <circle class="tippen" cx={g.x} cy={g.y} r="20" />
      <circle class="punkt" cx={g.x} cy={g.y} r="6" />
    </g>
  {/each}
  {#if mitte}
    <g class="griff" role="presentation" onpointerdown={mitteZiehen}>
      <title>{M.symmetrie.achse}</title>
      <!-- Knapp, denn neben der Mitte beginnen viele Striche. -->
      <circle class="tippen" cx={mitte.x} cy={mitte.y} r="10" />
      <circle class="punkt" cx={mitte.x} cy={mitte.y} r="6" />
    </g>
  {/if}
  {#if quelle}<path class="auswahl unten" d="M{quelle.x - 10} {quelle.y}h20M{quelle.x} {quelle.y - 10}v20" /><path class="rahmen" d="M{quelle.x - 10} {quelle.y}h20M{quelle.x} {quelle.y - 10}v20" />{/if}
  {#if schwebt && kreis}
    <circle class="kreis unten" cx={schwebt.x} cy={schwebt.y} r={Math.max(2, kreis)} /><circle class="kreis" cx={schwebt.x} cy={schwebt.y} r={Math.max(2, kreis)} />
  {/if}
  {#if studio.lupe}
    {@const l = studio.lupe}
    <circle class="lupe" cx={l.x} cy={l.y - 64} r="34" style:fill={l.farbe ?? 'transparent'} />
    <circle class="lupenrand" cx={l.x} cy={l.y - 64} r="42" style:stroke={studio.wahl.farbe} />
  {/if}
</svg>

<style>
  .ueber { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 1; pointer-events: none; overflow: hidden; }
  path, circle { fill: none; vector-effect: non-scaling-stroke; }
  .linie { stroke: rgba(20, 60, 120, 0.42); stroke-width: 1px; }
  .linie.unten { stroke: rgba(255, 255, 255, 0.5); stroke-width: 2px; }
  .hilfslinie { stroke: #0a9bb5; stroke-width: 1.2px; }
  .hilfslinie.gefasst { stroke-width: 2.2px; }
  .hilfsgriff { fill: #0a9bb5; stroke: #fff; stroke-width: 1.5px; }
  .hilfsgriff.gefasst { fill: #077086; }
  .achse { stroke: #d6336c; stroke-width: 1px; stroke-dasharray: 8 5; }
  .auswahl { stroke: #111; stroke-width: 1.2px; stroke-dasharray: 6 5; }
  .auswahl.unten { stroke: #fff; stroke-width: 2.6px; stroke-dasharray: none; }
  .rahmen { stroke: #1f6fd6; stroke-width: 1.4px; }
  .kreis { stroke: rgba(0, 0, 0, 0.75); stroke-width: 1px; }
  .kreis.unten { stroke: rgba(255, 255, 255, 0.7); stroke-width: 2.4px; }
  .griff { pointer-events: auto; touch-action: none; cursor: grab; }
  .tippen { fill: transparent; }
  .punkt { fill: #fff; stroke: #1f6fd6; stroke-width: 2px; }
  .lupe { stroke: #fff; stroke-width: 3px; }
  .lupenrand { stroke-width: 13px; }
</style>
