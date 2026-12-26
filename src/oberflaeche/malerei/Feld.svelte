<!--
  Rahmen eines Felds: am Kopf ziehen heftet es an, sonst schließt es beim nächsten Strich. An den Rand
  gezogen dockt es an (`Dock.svelte`) und nimmt dem Blatt Platz weg, statt es zu verdecken.
-->
<script lang="ts">
  import { meldungenAusweichen, RAHMEN_UNTEN } from '../bausteine/schicht.svelte';
  import type { Component } from 'svelte';
  import type { FeldId, FestesFeld } from '../../malerei/wahl';
  import { M } from '../../texte/malerei';
  import type { Studio } from './studio.svelte';

  interface Props {
    studio: Studio;
    id: FeldId;
    /** Ort als Anteil der freien Fläche, wenn es angeheftet ist. */
    fest?: FestesFeld;
    anker?: DOMRect | null;
    flaeche: HTMLElement;
    weg: boolean;
    Inhalt: Component<{ studio: Studio }>;
  }
  let { studio, id, fest, anker = null, flaeche, weg, Inhalt }: Props = $props();

  const RAND = 8;
  /** Fest für die Lebenszeit: Beim ersten Ziehen geht das Feld ins angeheftete über, die Bewegung läuft hier weiter. */
  // svelte-ignore state_referenced_locally
  const kennung = id;
  /** So nah am Rand losgelassen, dockt ein Feld an. */
  const DOCKEN = 28;
  let rahmen: HTMLDivElement;
  const zu = $derived(!!fest?.rand && !!fest.zu);
  let b = $state(0);
  let h = $state(0);
  const frei = $derived({ b: Math.max(0, studio.groesse.b - b - RAND * 2), h: Math.max(0, studio.groesse.h - h - RAND * 2) });

  /** Neben die Taste, die es geöffnet hat: unter eine obere, rechts neben eine linke, und immer im Bild. */
  const ort = $derived.by(() => {
    if (fest?.rand) return { x: 0, y: 0 };
    if (fest) return { x: RAND + fest.x * frei.b, y: RAND + fest.y * frei.h };
    if (!anker) return { x: RAND + frei.b, y: RAND + 60 };
    const r = flaeche.getBoundingClientRect();
    const a = { l: anker.left - r.left, o: anker.top - r.top, r: anker.right - r.left, u: anker.bottom - r.top };
    const waagrecht = a.o < 70 || a.u > studio.groesse.h - 70;
    const x = waagrecht ? (a.l + a.r) / 2 - b / 2 : a.l < studio.groesse.b / 2 ? a.r + 10 : a.l - b - 10;
    const y = waagrecht ? (a.o < 70 ? a.u + 10 : a.o - h - 10) : (a.o + a.u) / 2 - h / 2;
    return { x: Math.min(RAND + frei.b, Math.max(RAND, x)), y: Math.min(RAND + frei.h, Math.max(RAND, y)) };
  });
  const anteil = (w: number, ganz: number): number => (ganz > 0 ? Math.min(1, Math.max(0, (w - RAND) / ganz)) : 0);

  function heften(x: number, y: number, rand?: FestesFeld['rand']): void {
    const stelle: FestesFeld = { id: kennung, x: anteil(x, frei.b), y: anteil(y, frei.h), ...(rand ? { rand } : {}) };
    const i = studio.wahl.felder.findIndex((f) => f.id === kennung);
    if (i >= 0) studio.wahl.felder[i] = stelle;
    else {
      studio.wahl.felder.push(stelle);
      studio.feld = null;
    }
  }
  function loesen(): void {
    studio.wahl.felder = studio.wahl.felder.filter((f) => f.id !== id);
  }
  function schliessen(): void {
    if (fest) loesen();
    else studio.feld = null;
  }

  function ziehen(e: PointerEvent): void {
    if ((e.target as Element).closest('button')) return;
    const kasten = rahmen.getBoundingClientRect();
    const aussen = flaeche.getBoundingClientRect();
    const start = { x: e.clientX, y: e.clientY, fx: kasten.left - aussen.left, fy: kasten.top - aussen.top };
    const angedockt = !!fest?.rand;
    let gezogen = false;
    // Am Fenster: Beim Anheften entsteht das Element neu.
    const bewegt = (z: PointerEvent) => {
      if (z.pointerId !== e.pointerId) return;
      const [dx, dy] = [z.clientX - start.x, z.clientY - start.y];
      // Ein angedocktes Feld löst sich erst nach deutlichem Ziehen.
      if (!gezogen && Math.hypot(dx, dy) <= (angedockt ? 24 : 6)) return;
      gezogen = true;
      heften(start.fx + dx, start.fy + dy);
    };
    const ende = (z: PointerEvent) => {
      if (z.pointerId !== e.pointerId) return;
      const x = z.clientX - aussen.left;
      if (gezogen && (x < DOCKEN || x > aussen.width - DOCKEN)) heften(start.fx + z.clientX - start.x, start.fy + z.clientY - start.y, x < DOCKEN ? 'links' : 'rechts');
      window.removeEventListener('pointermove', bewegt);
      for (const n of ['pointerup', 'pointercancel'] as const) window.removeEventListener(n, ende);
    };
    window.addEventListener('pointermove', bewegt);
    for (const n of ['pointerup', 'pointercancel'] as const) window.addEventListener(n, ende);
  }
</script>

<div bind:this={rahmen} class="feld mal-flaeche" use:meldungenAusweichen={{ aktiv: !fest?.rand && !weg, unten: RAHMEN_UNTEN }} class:gedockt={!!fest?.rand} class:zu class:weg class:breit={id === 'studio' || id === 'pinsel' || id === 'finger'} role="dialog" aria-label={M.felder[id]} bind:offsetWidth={b} bind:offsetHeight={h}
  style:left={fest?.rand ? null : `${ort.x}px`} style:top={fest?.rand ? null : `${ort.y}px`} style:max-height={fest?.rand ? null : `calc(${studio.groesse.h - RAND * 2}px - var(--kt-meldungen-frei, 0px))`}>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="kopf" onpointerdown={ziehen}>
    <span class="titel">{M.felder[id]}</span>
    {#if fest?.rand}
      <button type="button" class="mal-taste" title={zu ? M.aufklappen : M.zuklappen} aria-label={zu ? M.aufklappen : M.zuklappen} aria-expanded={!zu} onclick={() => { const i = studio.wahl.felder.findIndex((f) => f.id === id); studio.wahl.felder[i] = { ...studio.wahl.felder[i], zu: !zu }; }}><i class="fa-solid {zu ? 'fa-chevron-down' : 'fa-chevron-up'}" aria-hidden="true"></i></button>
    {:else}
      <button type="button" class="mal-taste" title={M.andocken} aria-label={M.andocken} onclick={() => heften(ort.x, ort.y, 'rechts')}><i class="fa-solid fa-table-columns" aria-hidden="true"></i></button>
    {/if}
    <button type="button" class="mal-taste" class:an={!!fest} title={fest ? M.loesen : M.anheften} aria-label={fest ? M.loesen : M.anheften} aria-pressed={!!fest} onclick={() => (fest ? loesen() : heften(ort.x, ort.y))}><i class="fa-solid fa-thumbtack" aria-hidden="true"></i></button>
    <button type="button" class="mal-taste" title={M.schliessen} aria-label={M.schliessen} onclick={schliessen}><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
  </div>
  {#if !zu}<div class="rolle"><Inhalt {studio} /></div>{/if}
</div>

<style>
  .feld { position: absolute; z-index: 4; display: flex; flex-direction: column; width: min(300px, calc(100% - 16px)); transition: opacity 0.16s; }
  .feld.breit { width: min(340px, calc(100% - 16px)); }
  .feld.weg { opacity: 0; pointer-events: none; }
  /* Im Dock: volle Breite, eigene Flächen ohne Schatten, das letzte nimmt den Rest. */
  .feld.gedockt { position: relative; width: 100%; flex: 0 1 auto; min-height: 0; border-width: 0 0 1px; border-radius: 0; box-shadow: none; background: transparent; }
  .feld.gedockt.zu { flex: none; }
  .kopf { display: flex; align-items: center; padding: 2px 2px 2px 10px; touch-action: none; cursor: grab; user-select: none; -webkit-user-select: none; --mal-taste: max(28px, var(--kt-tippziel)); }
  .kopf .mal-taste { font-size: 0.85rem; }
  .titel { flex: 1 1 0; min-width: 0; font-weight: 600; font-size: 0.92rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .rolle { overflow: hidden auto; min-height: 0; overscroll-behavior: contain; }
</style>
