<!--
  Stiftmenü (Entwurf Stifte 01): alle Stifte nach Gruppen mit Strichprobe, Name und Art, je ein Stern für die
  Lieblinge. Darunter die Einstellungen des gewählten Stifts: Farbe, Breite in Stufen und fein, bei breiter
  Spitze Federwinkel und Linkshand, bei druckabhängigen Stiften das Druckgefühl, bei Kalligrafie die Übungslinien. Die
  Probierfläche zeichnet genau wie das Blatt, ohne es zu berühren. Was hier fehlt, wirkt beim Stift nicht (keine toten
  Regler).
-->
<script lang="ts">
  import { stilPfad } from '../../handschrift/geometrie';
  import type { Gefuehl, Punkt, StrichArt } from '../../handschrift/modell';
  import { GEFUEHLE } from '../../handschrift/modell';
  import { hatGefuehl, hatWinkel, paletteVon, pxMm, STIFT_GRUPPEN, STIFTE, stiftVon, winkelBegrenzt, winkelFuerHand } from '../../handschrift/stifte';
  import { istLiebling, wahlVon } from '../../handschrift/stiftwahl';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { zahl } from '../../sprachen/format';
  import { T } from '../../texte/huelle';
  import Schalter from '../bausteine/Schalter.svelte';
  import Schwebend from '../bausteine/Schwebend.svelte';
  import { aktiveArt, artWaehlen, lieblingUmschalten, werteAendern, werteVon } from './stiftbedienung';
  import StrichProbe from './StrichProbe.svelte';
  import { tinteStil } from './tinte';
  import { schreibzustand } from './zustand.svelte';
  import type { StrichStil } from '../../handschrift/geometrie';

  interface Props {
    anker: HTMLElement | null;
    /** Bildschirmpunkte je Blattpixel beim Schreiben: Die Probierfläche zeichnet so groß wie das Blatt. */
    massstab: number;
    /** Übungslinien auf das offene Blatt legen (nur mit offenem Blatt). */
    onuebungslinien?: (federMm: number) => void;
    onschliessen: () => void;
  }

  let { anker, massstab, onuebungslinien, onschliessen }: Props = $props();

  const wahl = einstellungen.schreibseite;
  const WINKEL = [0, 30, 40, 45, 60, 90];

  const art = $derived(aktiveArt(wahl));
  const stift = $derived(stiftVon(art));
  const werte = $derived(werteVon(wahl, art));
  const liebling = $derived(istLiebling(wahl.lieblinge, wahlVon(art, werte)));

  function farbName(id: string): string {
    return T.schreibseite.farben[id] ?? T.schreibseite.markerFarben[id] ?? id;
  }

  const mm = (px: number): string => T.stifte.mm(zahl(pxMm(px), { maximumFractionDigits: 2 }));
  const stufeMm = (px: number): string => zahl(pxMm(px), { maximumFractionDigits: 1 });

  function sternFuer(a: StrichArt): boolean {
    return istLiebling(wahl.lieblinge, wahlVon(a, werteVon(wahl, a)));
  }

  // ---------- Schmierzettel ----------

  /** Stil, mit dem der gewählte Stift jetzt zeichnet (Linkshand eingerechnet). */
  function aktuellerStil(ohneDruck: boolean): StrichStil {
    return {
      werkzeug: art,
      staerke: werte.staerke,
      ohneDruck,
      ...(hatWinkel(art) && werte.winkel !== undefined ? { winkel: winkelFuerHand(werte.winkel, wahl.linkshand) } : {}),
      ...(hatGefuehl(art) ? { gefuehl: werte.gefuehl } : {}),
    };
  }

  const probe = $derived(schreibzustand.schmierzettel);
  let probeEl = $state<SVGSVGElement | null>(null);

  // Auf dem Schmierzettel rollt nichts mit (wie auf dem Blatt): Safari beachtet `touch-action` an SVG nicht verlässlich,
  // nur nicht passive Touch-Ereignisse halten das Menü still. Dazu keine Lupe, Auswahl oder Zoom des Browsers.
  $effect(() => {
    const el = probeEl;
    if (!el) return;
    const sperren = (e: Event) => e.preventDefault();
    const namen = ['touchstart', 'touchmove', 'gesturestart', 'contextmenu', 'selectstart'] as const;
    for (const n of namen) el.addEventListener(n, sperren, { passive: false });
    return () => namen.forEach((n) => el.removeEventListener(n, sperren));
  });
  let laeuft: { id: number; start: number } | null = null;

  function probePunkt(e: PointerEvent): Punkt {
    const r = (probeEl as SVGSVGElement).getBoundingClientRect();
    return {
      x: (e.clientX - r.left) / massstab,
      y: (e.clientY - r.top) / massstab,
      t: e.timeStamp - (laeuft?.start ?? e.timeStamp),
      druck: e.pointerType === 'pen' ? e.pressure : 0.5,
      azimut: 0,
      hoehe: 1,
    };
  }

  function probeRunter(e: PointerEvent): void {
    if (laeuft || (e.pointerType === 'mouse' && e.button !== 0)) return;
    laeuft = { id: e.pointerId, start: e.timeStamp };
    try {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    } catch {
      // Ohne Fang (der Zeiger ist schon fort): Die Probe folgt ihm, solange er über der Fläche bleibt.
    }
    schreibzustand.schmierzettel = [...probe, { punkte: [probePunkt(e)], stil: aktuellerStil(e.pointerType !== 'pen'), farbe: werte.farbe }];
    e.preventDefault();
  }

  function probeWeiter(e: PointerEvent): void {
    if (laeuft?.id !== e.pointerId) return;
    const letzter = probe[probe.length - 1];
    // Zwischenpunkte, falls der Browser sie bündelt; eine leere Liste (künstliche Ereignisse) heißt: nur dieser Punkt.
    const gebuendelt = e.getCoalescedEvents?.() ?? [];
    const neu = (gebuendelt.length ? gebuendelt : [e]).map(probePunkt);
    schreibzustand.schmierzettel = [...probe.slice(0, -1), { ...letzter, punkte: [...letzter.punkte, ...neu] }];
  }

  function probeHoch(e: PointerEvent): void {
    if (laeuft?.id === e.pointerId) laeuft = null;
  }

  /** Jeder Strich des Zettels mit seinem eigenen Stift: so lassen sich Stifte nebeneinander vergleichen. */
  const probePfade = $derived(probe.map((z) => ({ d: stilPfad(z.punkte, z.stil, true), stil: tinteStil(z.farbe, undefined, z.stil.werkzeug), marker: z.stil.werkzeug === 'marker' })));
</script>

<Schwebend {anker} art="popover" lage="unten-links" klasse="stiftmenue" beschriftung={T.stifte.titel} {onschliessen}>
  <div class="kopf">
    <span class="titel">{T.stifte.titel}</span>
    <button class="knopf" title={T.stifte.fertig} aria-label={T.stifte.fertig} onclick={onschliessen}><i class="fa-solid fa-xmark"></i></button>
  </div>

  <div class="probierflaeche">
    <div class="etikett"><span>{T.stifte.probieren}</span>
      <button class="knopf" title={T.stifte.probeLeeren} aria-label={T.stifte.probeLeeren} disabled={!probe.length}
        onclick={() => (schreibzustand.schmierzettel = [])}><i class="fa-solid fa-broom"></i></button>
    </div>
    <svg bind:this={probeEl} class="probe" role="img" aria-label={T.stifte.probieren}
      onpointerdown={probeRunter} onpointermove={probeWeiter} onpointerup={probeHoch} onpointercancel={probeHoch}>
      <g transform={`scale(${massstab})`}>
        {#each probePfade as z, i (i)}<path d={z.d} style={z.stil} class:marker={z.marker} />{/each}
      </g>
    </svg>
  </div>

  <div class="stifte">
    {#each STIFT_GRUPPEN as gruppe (gruppe)}
      <div class="gruppe">{T.stifte.gruppen[gruppe]}</div>
      {#each STIFTE.filter((s) => s.gruppe === gruppe) as s (s.art)}
        {@const w = werteVon(wahl, s.art)}
        {@const stern = sternFuer(s.art)}
        <div class="zeile" class:aktiv={s.art === art}>
          <button class="stiftwahl" aria-pressed={s.art === art} onclick={() => artWaehlen(wahl, s.art)}>
            <StrichProbe art={s.art} farbe={w.farbe} staerke={w.staerke} winkel={w.winkel} gefuehl={w.gefuehl} breite={56} hoehe={30} />
            <span class="text"><span class="name">{T.stifte.namen[s.art]}</span><span class="art">{T.stifte.arten[s.art]}</span></span>
          </button>
          <button class="knopf stern" class:an={stern} aria-pressed={stern}
            title={stern ? T.stifte.lieblingAus(T.stifte.namen[s.art]) : T.stifte.lieblingAn(T.stifte.namen[s.art])}
            aria-label={stern ? T.stifte.lieblingAus(T.stifte.namen[s.art]) : T.stifte.lieblingAn(T.stifte.namen[s.art])}
            onclick={() => lieblingUmschalten(wahl, wahlVon(s.art, w))}><i class={stern ? 'fa-solid fa-star' : 'fa-regular fa-star'}></i></button>
        </div>
      {/each}
    {/each}
  </div>

  <div class="einstellungen">
    <div class="bereich">
      <div class="etikett"><span>{T.stifte.farbe}</span><b>{farbName(werte.farbe)}</b></div>
      <div class="tasten">
        {#each paletteVon(art) as f (f.id)}
          <button class="taste" class:aktiv={werte.farbe === f.id} aria-pressed={werte.farbe === f.id} title={farbName(f.id)} aria-label={farbName(f.id)}
            onclick={() => werteAendern(wahl, art, { farbe: f.id })}><span class="farbe" style:background={`var(--kt-${f.id})`}></span></button>
        {/each}
      </div>
    </div>

    <div class="bereich">
      <div class="etikett"><span>{T.stifte.breite}</span><b>{mm(werte.staerke)}</b></div>
      <div class="tasten">
        {#each stift.breiten as b (b)}
          <button class="taste breit" class:aktiv={Math.abs(werte.staerke - b) < 0.01} aria-pressed={Math.abs(werte.staerke - b) < 0.01}
            title={mm(b)} aria-label={mm(b)} onclick={() => werteAendern(wahl, art, { staerke: b })}>
            <StrichProbe {art} farbe={werte.farbe} staerke={b} winkel={werte.winkel} gefuehl={werte.gefuehl} breite={40} hoehe={20} />
            <span class="zahl">{stufeMm(b)}</span>
          </button>
        {/each}
      </div>
      <input class="regler" type="range" min={stift.spanne.min} max={stift.spanne.max} step={stift.schritt} value={werte.staerke}
        aria-label={T.stifte.breite} aria-valuetext={mm(werte.staerke)}
        oninput={(e) => werteAendern(wahl, art, { staerke: Number((e.currentTarget as HTMLInputElement).value) })} />
    </div>

    {#if hatWinkel(art)}
      <div class="bereich">
        <div class="etikett"><span>{T.stifte.federwinkel}</span><b>{T.stifte.grad(zahl(werte.winkel ?? 0))}</b></div>
        <div class="tasten">
          {#each WINKEL as g (g)}
            <button class="taste wort" class:aktiv={werte.winkel === g} aria-pressed={werte.winkel === g}
              onclick={() => werteAendern(wahl, art, { winkel: g })}>{T.stifte.grad(zahl(g))}</button>
          {/each}
        </div>
        <input class="regler" type="range" min="0" max="90" step="1" value={werte.winkel ?? 0} aria-label={T.stifte.federwinkel}
          aria-valuetext={T.stifte.grad(zahl(werte.winkel ?? 0))}
          oninput={(e) => werteAendern(wahl, art, { winkel: winkelBegrenzt(Number((e.currentTarget as HTMLInputElement).value)) })} />
        <div class="schalterzeile">
          <span>{T.stifte.linkshand}</span>
          <Schalter an={wahl.linkshand} beschriftung={T.stifte.linkshand} onwechsel={(an) => (wahl.linkshand = an)} />
        </div>
      </div>
    {/if}

    {#if hatGefuehl(art)}
      <div class="bereich">
        <div class="etikett"><span>{T.stifte.druckgefuehl}</span><b>{T.stifte.gefuehle[werte.gefuehl]}</b></div>
        <div class="kt-segment" role="radiogroup" aria-label={T.stifte.druckgefuehl}>
          {#each GEFUEHLE as g (g)}
            <button type="button" role="radio" class:aktiv={werte.gefuehl === g} aria-checked={werte.gefuehl === g}
              onclick={() => werteAendern(wahl, art, { gefuehl: g as Gefuehl })}>{T.stifte.gefuehle[g]}</button>
          {/each}
        </div>
      </div>
    {/if}

    {#if stift.gruppe === 'kalligrafie' && onuebungslinien}
      <button class="wortknopf" onclick={() => onuebungslinien?.(pxMm(werte.staerke))}><i class="fa-solid fa-grip-lines"></i>{T.stifte.uebungslinien}</button>
    {/if}
  </div>

  <div class="fuss">
    <button class="wortknopf" aria-pressed={liebling} onclick={() => lieblingUmschalten(wahl)}>
      <i class={liebling ? 'fa-solid fa-star stern an' : 'fa-regular fa-star stern'}></i>{liebling ? T.stifte.lieblingIst : T.stifte.lieblingMerken}
    </button>
    <button class="kt-knopf primaer fertig" onclick={onschliessen}>{T.stifte.fertig}</button>
  </div>
</Schwebend>

<style>
  :global(.stiftmenue) {
    width: min(40rem, calc(100vw - 16px));
    padding: 0;
    overflow-y: auto;
  }
  .kopf, .fuss {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--kt-abstand-2);
    padding: var(--kt-abstand-2) var(--kt-abstand-3);
  }
  .kopf { border-bottom: 1px solid var(--kt-linie); }
  .titel { font-weight: 600; color: var(--kt-text); }
  .stifte { padding: var(--kt-abstand-1) 0; border-bottom: 1px solid var(--kt-linie); }
  .gruppe { padding: var(--kt-abstand-2) var(--kt-abstand-3) 2px; font-size: 0.82rem; font-weight: 600; color: var(--kt-text-gedimmt); }
  .zeile { display: flex; align-items: center; padding-right: var(--kt-abstand-2); }
  .zeile.aktiv { background: var(--kt-flaeche-aktiv); }
  .stiftwahl {
    display: flex;
    flex: 1;
    align-items: center;
    gap: var(--kt-abstand-2);
    min-width: 0;
    min-height: var(--kt-tippziel);
    padding: 4px var(--kt-abstand-3);
    border: 0;
    background: transparent;
    color: var(--kt-text);
    text-align: left;
  }
  .zeile:not(.aktiv) .stiftwahl:hover { background: var(--kt-flaeche-hover); }
  .text { display: flex; flex-direction: column; min-width: 0; }
  .name { font-size: 1rem; }
  .art { font-size: 0.82rem; color: var(--kt-text-gedimmt); }
  .knopf {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: var(--kt-tippziel);
    height: var(--kt-tippziel);
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-symbol);
  }
  .knopf:hover:not(:disabled) { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  .knopf:disabled { opacity: 0.4; }
  .stern.an, .knopf.stern.an { color: var(--kt-warnung); }
  .einstellungen { display: flex; flex-direction: column; gap: var(--kt-abstand-3); padding: var(--kt-abstand-3); }
  .bereich { display: flex; flex-direction: column; gap: var(--kt-abstand-1); }
  .etikett { display: flex; align-items: center; justify-content: space-between; gap: var(--kt-abstand-2); color: var(--kt-text-gedimmt); }
  .etikett b { color: var(--kt-text); font-weight: 600; }
  .tasten { display: flex; flex-wrap: wrap; gap: 4px; }
  .taste {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    min-width: var(--kt-tippziel);
    min-height: var(--kt-tippziel);
    padding: 2px 6px;
    border: 0;
    border-radius: 4px;
    background: var(--kt-flaeche-hover);
    color: var(--kt-text-gedimmt);
  }
  .taste:hover { color: var(--kt-text); }
  .taste.aktiv { background: var(--kt-flaeche-aktiv); color: var(--kt-text); font-weight: 600; }
  .taste.breit { min-width: 52px; }
  .taste.wort { min-width: 52px; }
  .zahl { font-size: 0.78rem; line-height: 1; }
  .farbe {
    display: block;
    width: 1.4rem;
    height: 1.4rem;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--kt-text) 14%, transparent);
  }
  .regler { width: 100%; }
  .schalterzeile { display: flex; align-items: center; justify-content: space-between; gap: var(--kt-abstand-2); min-height: var(--kt-tippziel); color: var(--kt-text); }
  .kt-segment > button.aktiv { background: var(--kt-flaeche-schwebend); color: var(--kt-text); font-weight: 600; }
  .probierflaeche {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: var(--kt-abstand-2) var(--kt-abstand-3);
    border-bottom: 1px solid var(--kt-linie);
    /* Beim Kritzeln markiert sich nichts: keine Textauswahl, kein Aufleuchten beim Antippen. */
    -webkit-user-select: none;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
  }
  .probe:focus { outline: none; }
  .probe {
    display: block;
    width: 100%;
    height: 6.5rem;
    border: 1px solid var(--kt-linie);
    border-radius: 4px;
    background: var(--kt-flaeche-inhalt);
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
    cursor: crosshair;
  }
  :global(html[data-art='hell']) .probe path.marker { mix-blend-mode: multiply; }
  .wortknopf {
    display: inline-flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    align-self: flex-start;
    min-height: var(--kt-tippziel);
    padding: 0 var(--kt-abstand-3);
    border: 1px solid var(--kt-linie);
    border-radius: 4px;
    background: transparent;
    color: var(--kt-text);
  }
  .wortknopf:hover { background: var(--kt-flaeche-hover); }
  .fuss { border-top: 1px solid var(--kt-linie); }
  .fertig { min-height: var(--kt-tippziel); }
</style>
