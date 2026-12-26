<!--
  Kacheln auf der ganzen Buchseite (Entwurf Buchseiten 01): je Aufgabe eine Fläche mit ihrem Namen, blau offen
  und grün ausgefüllt. Ein Tipp öffnet sie. Beim Ändern der Rahmen lassen sie sich schieben, an den Ecken ziehen und auf
  freier Fläche neu aufziehen. Die Ebene liegt in der Welt der Fläche (`ebeneSetzen`), alle Maße sind Blattpixel.
  Beim Ansehen gehen Finger auch an die Fläche, damit zwei Finger dort zoomen; beim Ändern behält die Ebene sie für sich.
-->
<script lang="ts">
  import type { Bereich, Kachel } from '../../handschrift/buchseite';
  import { T } from '../../texte/huelle';
  import type { BuchSicht } from './buchsicht.svelte';
  import type { Schreibflaeche } from './flaeche';

  interface Props {
    sicht: BuchSicht;
    flaeche: Schreibflaeche;
  }

  let { sicht, flaeche }: Props = $props();

  /** Weiter bewegt oder länger gehalten ist kein Tipp mehr (Pixel, Millisekunden). */
  const TIPP = { weg: 10, dauer: 600 };
  /** Ecken eines Rahmens: Anteil der Breite und Höhe. */
  const ECKEN = [[0, 0], [1, 0], [0, 1], [1, 1]] as const;

  interface Zug {
    zeiger: number;
    start: { x: number; y: number };
    /** Gezogene Kachel; null zieht einen neuen Rahmen auf. */
    kachel: Kachel | null;
    ecke: (typeof ECKEN)[number] | null;
    rahmen: Bereich;
  }

  let el = $state<HTMLDivElement | null>(null);
  let zug = $state<Zug | null>(null);
  let tipp: { zeiger: number; x: number; y: number; zeit: number; id: string } | null = null;

  $effect(() => {
    if (!el) return;
    flaeche.ebeneSetzen(el);
    return () => flaeche.ebeneSetzen(null);
  });

  // Nativ statt über Svelte: Die Fläche hört an ihrem Element, davor muss entschieden sein, wem der Zeiger gehört.
  $effect(() => {
    const ort = el;
    if (!ort) return;
    const halten = (e: Event) => {
      if (sicht.rahmen) e.stopPropagation();
    };
    ort.addEventListener('pointerdown', gesetzt);
    ort.addEventListener('touchstart', halten, { passive: true });
    ort.addEventListener('mousedown', halten);
    window.addEventListener('pointermove', bewegt);
    window.addEventListener('pointerup', gehoben);
    window.addEventListener('pointercancel', abgebrochen);
    return () => {
      ort.removeEventListener('pointerdown', gesetzt);
      ort.removeEventListener('touchstart', halten);
      ort.removeEventListener('mousedown', halten);
      window.removeEventListener('pointermove', bewegt);
      window.removeEventListener('pointerup', gehoben);
      window.removeEventListener('pointercancel', abgebrochen);
    };
  });

  const eintraege = $derived(sicht.kacheln.map((s) => (zug?.kachel?.id === s.kachel.id ? { ...s, kachel: { ...s.kachel, ...zug.rahmen } } : s)));

  function blattPunkt(e: PointerEvent): { x: number; y: number } {
    const r = el!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / flaeche.zoom, y: (e.clientY - r.top) / flaeche.zoom };
  }

  function gesetzt(e: PointerEvent): void {
    const ziel = e.target as HTMLElement;
    const id = ziel.closest<HTMLElement>('[data-kachel]')?.dataset.kachel;
    if (!sicht.rahmen) {
      // Der zweite Finger macht aus dem Tipp ein Zoomen.
      tipp = tipp || !id ? null : { zeiger: e.pointerId, x: e.clientX, y: e.clientY, zeit: e.timeStamp, id };
      return;
    }
    e.stopPropagation();
    if (zug || e.button > 0) return;
    const kachel = sicht.buch?.kacheln.find((k) => k.id === id) ?? null;
    const start = blattPunkt(e);
    const ecke = ziel.dataset.ecke === undefined ? null : ECKEN[Number(ziel.dataset.ecke)];
    sicht.gewaehlt = kachel?.id ?? null;
    zug = { zeiger: e.pointerId, start, kachel, ecke, rahmen: kachel ? { x: kachel.x, y: kachel.y, w: kachel.w, h: kachel.h } : { ...start, w: 0, h: 0 } };
  }

  function gezogen(z: Zug, p: { x: number; y: number }): Bereich {
    const dx = p.x - z.start.x;
    const dy = p.y - z.start.y;
    const k = z.kachel;
    if (k && !z.ecke) return { x: k.x + dx, y: k.y + dy, w: k.w, h: k.h };
    let [x0, y0, x1, y1] = k ? [k.x, k.y, k.x + k.w, k.y + k.h] : [z.start.x, z.start.y, p.x, p.y];
    if (k && z.ecke) {
      if (z.ecke[0]) x1 += dx;
      else x0 += dx;
      if (z.ecke[1]) y1 += dy;
      else y0 += dy;
    }
    // Über den Rand gezogen endet der Rahmen dort.
    const [b, h] = [flaeche.blatt.breite, sicht.buch?.hoehe ?? 0];
    [x0, x1] = [x0, x1].map((x) => Math.min(b, Math.max(0, x))).sort((a, c) => a - c);
    [y0, y1] = [y0, y1].map((y) => Math.min(h, Math.max(0, y))).sort((a, c) => a - c);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  function bewegt(e: PointerEvent): void {
    if (zug?.zeiger === e.pointerId) zug = { ...zug, rahmen: gezogen(zug, blattPunkt(e)) };
  }

  function gehoben(e: PointerEvent): void {
    const t = tipp;
    if (t?.zeiger === e.pointerId) {
      tipp = null;
      if (Math.hypot(e.clientX - t.x, e.clientY - t.y) <= TIPP.weg && e.timeStamp - t.zeit <= TIPP.dauer) sicht.zeigen(t.id);
    }
    const z = zug;
    if (z?.zeiger !== e.pointerId) return;
    zug = null;
    const k = z.kachel;
    const r = z.rahmen;
    if (!k || r.x !== k.x || r.y !== k.y || r.w !== k.w || r.h !== k.h) sicht.rahmenSetzen(k?.id ?? null, r);
  }

  function abgebrochen(e: PointerEvent): void {
    if (tipp?.zeiger === e.pointerId) tipp = null;
    if (zug?.zeiger === e.pointerId) zug = null;
  }

  /** Tastatur und Vorlesen lösen einen Klick ohne Zeiger aus. */
  function geklickt(e: MouseEvent, id: string): void {
    if (e.detail !== 0) return;
    if (sicht.rahmen) sicht.gewaehlt = id;
    else sicht.zeigen(id);
  }
</script>

<div class="ebene" class:aendern={sicht.rahmen} style:width={`${flaeche.blatt.breite}px`} style:height={`${sicht.buch?.hoehe ?? 0}px`} bind:this={el}
  role="group" aria-label={T.buchseite.kacheln}>
  {#each eintraege as { kachel: k, voll } (k.id)}
    {@const gewaehlt = sicht.rahmen && sicht.gewaehlt === k.id}
    <button class="kachel" class:voll class:gewaehlt data-kachel={k.id} aria-label={T.buchseite.kachel(k.name, voll)} aria-pressed={sicht.rahmen ? gewaehlt : undefined}
      style:left={`${k.x}px`} style:top={`${k.y}px`} style:width={`${k.w}px`} style:height={`${k.h}px`} onclick={(e) => geklickt(e, k.id)}>
      <span class="name">{k.name}</span>
      {#if gewaehlt}
        {#each ECKEN as [x, y], i (i)}<span class="ecke" data-ecke={i} style:left={`${x * 100}%`} style:top={`${y * 100}%`}></span>{/each}
      {/if}
    </button>
  {/each}
  {#if zug && !zug.kachel}
    <div class="kachel gewaehlt" style:left={`${zug.rahmen.x}px`} style:top={`${zug.rahmen.y}px`} style:width={`${zug.rahmen.w}px`} style:height={`${zug.rahmen.h}px`}></div>
  {/if}
</div>

<style>
  .ebene { position: absolute; left: 0; top: 0; pointer-events: none; }
  .ebene.aendern { pointer-events: auto; touch-action: none; cursor: crosshair; }
  .kachel {
    position: absolute;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: var(--buch-offen);
    font: inherit;
    cursor: pointer;
    pointer-events: auto;
    touch-action: none;
  }
  .kachel.voll { background: var(--buch-fertig); }
  .kachel.gewaehlt { background: rgba(11, 96, 216, 0.26); }
  .aendern .kachel { cursor: move; }
  .name {
    position: absolute;
    right: 0;
    top: 0;
    height: 28px;
    padding: 0 9px;
    border-radius: 5px;
    background: var(--buch-offen-voll);
    color: #fff;
    font-size: 17px;
    font-weight: 600;
    line-height: 28px;
    white-space: nowrap;
    pointer-events: none;
  }
  .voll .name { background: var(--buch-fertig-voll); }
  /* Zu greifen ist mehr als der sichtbare Punkt. */
  .ecke { position: absolute; width: 48px; height: 48px; margin: -24px 0 0 -24px; cursor: nwse-resize; }
  .ecke[data-ecke='1'], .ecke[data-ecke='2'] { cursor: nesw-resize; }
  .ecke::after { content: ''; position: absolute; left: 13px; top: 13px; width: 22px; height: 22px; border-radius: 50%; background: var(--buch-offen-voll); }
</style>
