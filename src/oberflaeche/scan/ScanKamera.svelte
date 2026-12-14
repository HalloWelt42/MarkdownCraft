<!--
  Kamera der Scanmappe (Stufe B, Entwurf Scanner 01): Das Bild der Rückkamera mit der erkannten Seite als
  Viereck. "Automatisch" löst aus, sobald die Seite still liegt, und wartet dann auf das Umblättern; der Auslöser
  nimmt jederzeit von Hand auf. Jede Aufnahme wird gerade gerückt, zugeschnitten und sofort als nächste Seite der Mappe
  gespeichert; mit "Doppelseite teilen" entstehen aus einer Buchaufnahme zwei Seiten.

  Tasten: Leertaste oder Eingabe nimmt auf, Esc schließt.
-->
<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { Ausloeser, type Lage } from '../../scan/ausloeser';
  import { seiteFinden, type Fund, type GrauBild, type Viereck } from '../../scan/erkennen';
  import { T } from '../../texte/huelle';
  import { melden } from '../zustand/meldungen.svelte';
  import { meldungenAusweichen } from '../bausteine/schicht.svelte';
  import { aufnehmen, kameraOeffnen, kameraSchliessen, kleinesGrau, lichtMoeglich, lichtSetzen, type KameraFehler } from './kamera';
  import * as handlung from './mappe.svelte';

  let { pfad, onschliessen, onstattdessen }: {
    pfad: string;
    onschliessen: () => void;
    /** Ohne eigene Kamera: die Kamera des Systems über das Dateifeld. */
    onstattdessen: () => void;
  } = $props();

  const S = T.scan;
  const A = T.scan.aufnahme;
  /** Abstand zwischen zwei Erkennungen in ms. */
  const TAKT_MS = 120;

  let video = $state<HTMLVideoElement | null>(null);
  let strom: MediaStream | null = null;
  let fehler = $state<KameraFehler | null>(null);
  let bereit = $state(false);
  let licht = $state<boolean | null>(null);
  let lage = $state<Lage>('suchen');
  /** Ecken der erkannten Seite in Pixeln des Videos. */
  let ecken = $state<Viereck | null>(null);
  let mass = $state({ breite: 0, hoehe: 0 });
  let anzahl = $state(0);
  let letzte = $state<string | null>(null);
  let blitz = $state(false);
  let nimmtAuf = false;

  const ausloeser = new Ausloeser();
  let zuletzt: { grau: GrauBild; fund: Fund | null; faktor: number } | null = null;
  let leinwand: { c: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null = null;
  let bild = 0;
  let letzterTakt = 0;
  let wach: { release: () => Promise<void> } | null = null;
  /** Speichern nacheinander, damit die Nummern der Reihenfolge der Aufnahmen folgen. */
  let speichern: Promise<unknown> = Promise.resolve();

  const automatisch = $derived(einstellungen.scan.automatisch);
  const doppelseite = $derived(einstellungen.scan.doppelseite);

  onMount(() => {
    void starten();
  });

  async function starten(): Promise<void> {
    const r = await kameraOeffnen();
    if (!r.ok) {
      fehler = r.fehler;
      return;
    }
    strom = r.strom;
    if (!video) return;
    video.srcObject = strom;
    try {
      await video.play();
    } catch {
      // Ohne Abspielen gibt es keine Bilder; der Fehler zeigt sich als leeres Bild mit Auslöser.
    }
    licht = lichtMoeglich(strom) ? false : null;
    bereit = true;
    try {
      wach = await (navigator as Navigator & { wakeLock?: { request: (art: 'screen') => Promise<{ release: () => Promise<void> }> } })
        .wakeLock?.request('screen') ?? null;
    } catch {
      wach = null;
    }
    bild = requestAnimationFrame(takt);
  }

  function takt(jetzt: number): void {
    bild = requestAnimationFrame(takt);
    if (!video || nimmtAuf || jetzt - letzterTakt < TAKT_MS) return;
    letzterTakt = jetzt;
    const klein = kleinesGrau(video, leinwand);
    if (!klein) return;
    leinwand = klein.ziel;
    const fund = seiteFinden(klein.grau);
    zuletzt = { grau: klein.grau, fund, faktor: klein.faktor };
    mass = { breite: video.videoWidth, hoehe: video.videoHeight };
    ecken = fund ? (fund.ecken.map((p) => ({ x: p.x * klein.faktor, y: p.y * klein.faktor })) as Viereck) : null;
    lage = ausloeser.bild(fund, klein.grau, jetzt, automatisch);
    if (lage === 'ausloesen') void ausloesen();
  }

  async function ausloesen(): Promise<void> {
    if (!video || nimmtAuf || !bereit) return;
    nimmtAuf = true;
    blitz = true;
    setTimeout(() => (blitz = false), 160);
    const stand = zuletzt;
    if (stand) ausloeser.ausgeloest(stand.grau);
    lage = 'umblaettern';
    try {
      const fund = stand?.fund;
      const v = fund ? (fund.ecken.map((p) => ({ x: p.x * stand.faktor, y: p.y * stand.faktor })) as Viereck) : null;
      const blobs = await aufnehmen(video, v, doppelseite);
      const zeit = Date.now();
      const dateien = blobs.map((b, i) => new File([b], `kamera-${zeit}-${i + 1}.jpg`, { type: 'image/jpeg' }));
      if (letzte) URL.revokeObjectURL(letzte);
      letzte = URL.createObjectURL(blobs[blobs.length - 1]);
      anzahl += dateien.length;
      speichern = speichern.then(() => handlung.seitenHinzufuegen(pfad, dateien, 'kamera', { leise: true }));
    } catch {
      melden(A.fehler, 'fehler');
    } finally {
      nimmtAuf = false;
    }
  }

  async function lichtUmschalten(): Promise<void> {
    if (!strom || licht === null) return;
    if (await lichtSetzen(strom, !licht)) licht = !licht;
  }

  async function schliessen(): Promise<void> {
    aufraeumen();
    await speichern;
    if (anzahl) melden(S.hinzugefuegt(anzahl), 'info');
    onschliessen();
  }

  function aufraeumen(): void {
    cancelAnimationFrame(bild);
    kameraSchliessen(strom);
    strom = null;
    void wach?.release().catch(() => undefined);
    wach = null;
  }

  onDestroy(() => {
    aufraeumen();
    if (letzte) URL.revokeObjectURL(letzte);
  });

  function tasten(e: KeyboardEvent): void {
    if (e.defaultPrevented) return;
    if (e.key === 'Escape') void schliessen();
    else if ((e.key === ' ' || e.key === 'Enter') && bereit && !(e.target as HTMLElement)?.closest?.('button')) void ausloesen();
    else return;
    e.preventDefault();
  }

  const statusText = $derived(
    fehler ? '' : !bereit ? '' : lage === 'umblaettern' ? A.umblaettern : lage === 'suchen' ? A.suchen : automatisch ? A.halten : A.erkannt,
  );
  const punkte = $derived(ecken ? ecken.map((p) => `${p.x},${p.y}`).join(' ') : '');
  const fehlerText = $derived(fehler ? A[fehler] : '');
</script>

<svelte:window onkeydown={tasten} />

<div class="kamera" use:meldungenAusweichen role="dialog" aria-modal="true" aria-label={S.kamera}>
  <div class="oben">
    <button class="taste" title={S.schliessen} aria-label={S.schliessen} onclick={() => void schliessen()}><i class="fa-solid fa-xmark"></i></button>
    <span class="luecke"></span>
    {#if !fehler}
      <button class="taste" class:an={automatisch} role="switch" aria-checked={automatisch} title={A.automatischText}
        onclick={() => (einstellungen.scan.automatisch = !automatisch)}>
        <i class="fa-solid fa-wand-magic-sparkles"></i><span>{A.automatisch}</span>
      </button>
      {#if licht !== null}
        <button class="taste" class:an={licht} role="switch" aria-checked={licht} title={A.licht} aria-label={A.licht}
          onclick={() => void lichtUmschalten()}><i class="fa-solid fa-bolt"></i></button>
      {/if}
      <button class="taste" class:an={doppelseite} role="switch" aria-checked={doppelseite} title={A.doppelseite} aria-label={A.doppelseite}
        onclick={() => (einstellungen.scan.doppelseite = !doppelseite)}><i class="fa-solid fa-book-open"></i></button>
    {/if}
  </div>

  <div class="sucher">
    <!-- svelte-ignore a11y_media_has_caption -->
    <video bind:this={video} autoplay muted playsinline></video>
    {#if ecken && mass.breite}
      <svg class="rahmen" viewBox="0 0 {mass.breite} {mass.hoehe}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        <polygon points={punkte} class:still={lage === 'umblaettern'} />
        {#each ecken as p, i (i)}<circle cx={p.x} cy={p.y} r={Math.max(mass.breite, mass.hoehe) / 90} />{/each}
        {#if doppelseite}
          <line x1={(ecken[0].x + ecken[1].x) / 2} y1={(ecken[0].y + ecken[1].y) / 2} x2={(ecken[3].x + ecken[2].x) / 2} y2={(ecken[3].y + ecken[2].y) / 2} />
        {/if}
      </svg>
    {/if}
    {#if statusText}<div class="status" role="status">{statusText}</div>{/if}
    {#if fehler}
      <div class="fehler">
        <i class="fa-solid fa-camera"></i>
        <p>{fehlerText}</p>
        <button class="taste hell" onclick={() => { aufraeumen(); onstattdessen(); }}><i class="fa-solid fa-camera"></i><span>{A.stattdessen}</span></button>
      </div>
    {/if}
    {#if blitz}<div class="blitz"></div>{/if}
  </div>

  <div class="unten">
    {#if fehler}<span></span>{:else}
    <div class="letzte" style:background-image={letzte ? `url('${letzte}')` : undefined} aria-label={A.anzahl(anzahl)} title={A.anzahl(anzahl)}>
      {#if anzahl}<span>{anzahl}</span>{/if}
    </div>
    <button class="ausloeser" title={A.ausloesen} aria-label={A.ausloesen} disabled={!bereit} onclick={() => void ausloesen()}></button>
    {/if}
    <button class="taste fertig" onclick={() => void schliessen()}>{S.fertig}</button>
  </div>
</div>

<style>
  .kamera {
    position: fixed; inset: 0; z-index: 45; display: flex; flex-direction: column; background: #0b0b0c; color: #f2f2f2;
    padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
  }
  .oben { display: flex; align-items: center; gap: var(--kt-abstand-2); padding: var(--kt-abstand-3) var(--kt-abstand-3) var(--kt-abstand-2); }
  .luecke { flex: 1; }
  .taste {
    display: inline-flex; align-items: center; gap: var(--kt-abstand-2); min-height: 2.75rem; min-width: 2.75rem; justify-content: center;
    padding: 0 var(--kt-abstand-3); border: 0; border-radius: var(--kt-radius, 4px); background: transparent; color: inherit; font: inherit; cursor: pointer;
  }
  .taste.an { background: rgba(255, 255, 255, 0.18); }
  .taste.hell { background: #f2f2f2; color: #0b0b0c; }
  .sucher { position: relative; flex: 1; min-height: 0; overflow: hidden; }
  video, .rahmen { position: absolute; inset: 0; width: 100%; height: 100%; }
  video { object-fit: contain; }
  .rahmen polygon { fill: rgba(79, 140, 255, 0.12); stroke: #4f8cff; stroke-width: 3px; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
  .rahmen polygon.still { fill: rgba(255, 255, 255, 0.08); stroke: rgba(255, 255, 255, 0.6); }
  .rahmen circle { fill: #4f8cff; }
  .rahmen line { stroke: #4f8cff; stroke-width: 2px; stroke-dasharray: 8 6; vector-effect: non-scaling-stroke; }
  .status {
    position: absolute; left: 50%; top: var(--kt-abstand-3); transform: translateX(-50%); max-width: calc(100% - 2rem);
    padding: var(--kt-abstand-2) var(--kt-abstand-3); border-radius: 4px; background: rgba(0, 0, 0, 0.6); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .fehler {
    position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: var(--kt-abstand-3); padding: var(--kt-abstand-5); text-align: center;
  }
  .fehler > i { font-size: 2.5rem; opacity: 0.6; }
  .fehler p { max-width: 28rem; margin: 0; }
  .blitz { position: absolute; inset: 0; background: #fff; opacity: 0.7; pointer-events: none; }
  .unten { display: flex; align-items: center; justify-content: space-between; padding: var(--kt-abstand-4) var(--kt-abstand-5) var(--kt-abstand-5); }
  .letzte { position: relative; width: 3.25rem; height: 4.5rem; border-radius: 3px; background: center / cover no-repeat rgba(255, 255, 255, 0.08); }
  .letzte span {
    position: absolute; right: -0.5rem; top: -0.5rem; padding: 0 0.45rem; border-radius: 0.7rem; background: #4f8cff; color: #fff;
    font-size: 0.8rem; font-weight: 600; font-variant-numeric: tabular-nums;
  }
  .ausloeser {
    width: 4.6rem; height: 4.6rem; border: 0; border-radius: 50%; background: #f2f2f2; cursor: pointer;
    box-shadow: inset 0 0 0 4px #0b0b0c, 0 0 0 3px #f2f2f2;
  }
  .ausloeser:active { background: #cfcfcf; }
  .ausloeser:disabled { opacity: 0.4; cursor: default; }
  .fertig { color: #9cc0ff; font-weight: 600; }
</style>
