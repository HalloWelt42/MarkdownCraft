<!--
  Regler der angepassten Breite: schmaler Balken am oberen Rand der Seite, unter dem Kopf und über dem
  Inhalt. Die Spur zeigt den möglichen Bereich, das Band die Breite des Textes; zwei Griffe an dessen Rändern ziehen
  symmetrisch (ein Griff bewegt beide Seiten). Beim Ziehen und bei Tasten steht die Breite in Zeichen je Zeile in der
  Mitte: Sie hängt weder am Fenster noch am Bild und sagt, wie sich die Seite liest.
  Sichtbar am Rechner beim Überfahren des oberen Rands und bei Tastaturfokus, am Finger nach Tippen auf den oberen Rand
  und kurz nach dem Öffnen; sonst ruhig ausgeblendet. Griffe als Regler (role slider) mit Pfeiltasten, Bild auf/ab,
  Pos1 und Ende; Doppelklick setzt auf die lesbare Zeilenlänge zurück.
-->
<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { breiteAusGriff, breiteNachTaste, zeichenInPx } from '../../kern/seitenbreite';
  import { T } from '../../texte/huelle';
  import { anzeige } from '../zustand/anzeige.svelte';
  import { seitenbreite, ZEIGEN_NACH_OEFFNEN_MS } from '../zustand/seitenbreite.svelte';

  /** Fläche der Seite (unter dem Kopf); dort lauscht der Regler auf Zeiger am oberen Rand. */
  let { rahmen }: { rahmen: HTMLElement } = $props();

  /** Nach dem Verlassen des oberen Rands bleibt der Regler so lange stehen. */
  const NACHLAUF_MS = 700;
  /** Am Finger nach Tippen auf den oberen Rand bzw. nach dem letzten Griff. */
  const FINGER_MS = 4000;
  /** Angabe nach einer Taste. */
  const ANGABE_MS = 1500;

  let regler: HTMLDivElement;
  /** Fokus zeigt den Regler nur, wenn er von der Tastatur kommt; nach Klick oder Ziehen verbirgt er sich wieder. */
  let tastaturZuletzt = false;
  const tasteGedrueckt = () => (tastaturZuletzt = true);
  const zeigerGedrueckt = () => (tastaturZuletzt = false);
  let nah = $state(false);
  let fokus = $state(false);
  let ziehen = $state<'links' | 'rechts' | null>(null);
  let angabeBis = $state(0);
  let zeitBis = $state(0);
  let jetzt = $state(Date.now());

  const messung = $derived(seitenbreite.messung);
  const grenzen = $derived(seitenbreite.grenzen);
  const zeichen = $derived(seitenbreite.zeichen ?? 0);
  const sichtbar = $derived(nah || fokus || !!ziehen || zeitBis > jetzt);
  const angabe = $derived(!!ziehen || angabeBis > jetzt);
  const mitte = $derived(messung?.mitteX ?? 0);
  const breitePx = $derived(messung ? zeichenInPx(zeichen, messung.zeichenPx) : 0);
  const spurPx = $derived(messung && grenzen ? zeichenInPx(grenzen.max, messung.zeichenPx) : 0);

  /** Nach Ablauf einer Frist neu bewerten, was sichtbar ist. */
  let uhren: ReturnType<typeof setTimeout>[] = [];
  function spaeter(ms: number): void {
    uhren.push(setTimeout(() => (jetzt = Date.now()), ms + 20));
  }
  function zeigenFuer(ms: number): void {
    jetzt = Date.now();
    zeitBis = Math.max(zeitBis, jetzt + ms);
    spaeter(ms);
  }

  // Bitten aus dem Zustand (Einschalten im Menü, Öffnen am Finger).
  $effect(() => {
    const bitte = seitenbreite.zeigenBis;
    if (bitte) untrack(() => zeigenFuer(bitte.bis - Date.now()));
  });

  /** Höhe des oberen Rands, der den Regler weckt: der Balken selbst. */
  function amRand(e: PointerEvent): boolean {
    return e.clientY - rahmen.getBoundingClientRect().top < regler.offsetHeight;
  }

  let nachlauf: ReturnType<typeof setTimeout> | undefined;
  function zeigerBewegt(e: PointerEvent): void {
    if (e.pointerType !== 'mouse') return;
    if (amRand(e)) {
      clearTimeout(nachlauf);
      nachlauf = undefined;
      nah = true;
    } else if (nah && !nachlauf) {
      nachlauf = setTimeout(() => ((nah = false), (nachlauf = undefined)), NACHLAUF_MS);
    }
  }
  function zeigerWeg(e: PointerEvent): void {
    if (e.pointerType !== 'mouse' || ziehen) return;
    clearTimeout(nachlauf);
    nachlauf = setTimeout(() => ((nah = false), (nachlauf = undefined)), NACHLAUF_MS);
  }
  function getippt(e: PointerEvent): void {
    if (e.pointerType !== 'mouse' && amRand(e)) zeigenFuer(FINGER_MS);
  }

  // ---- Ziehen ----
  let mitteImFenster = 0;
  function griffDruck(e: PointerEvent, seite: 'links' | 'rechts'): void {
    if (e.button !== 0 || !messung) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    (e.currentTarget as HTMLElement).focus({ preventScroll: true });
    fokus = false;
    mitteImFenster = rahmen.getBoundingClientRect().left + messung.mitteX;
    ziehen = seite;
  }
  function griffZug(e: PointerEvent): void {
    if (!ziehen || !messung) return;
    seitenbreite.zeichenSetzen(breiteAusGriff(e.clientX, mitteImFenster, messung.zeichenPx), false);
  }
  function griffLos(): void {
    if (!ziehen) return;
    ziehen = null;
    if (seitenbreite.wahl?.art === 'angepasst') seitenbreite.zeichenSetzen(seitenbreite.wahl.zeichen);
    if (anzeige.beruehrung) zeigenFuer(FINGER_MS);
  }

  function taste(e: KeyboardEvent, seite: 'links' | 'rechts'): void {
    if (!grenzen || e.altKey || e.ctrlKey || e.metaKey) return;
    const neu = breiteNachTaste(e.key, seite, zeichen, grenzen);
    if (neu === null) return;
    e.preventDefault();
    // Tasten am Griff zeigen den Regler, auch wenn der Fokus von einem Klick kam und der Zeiger längst weg ist.
    fokus = true;
    seitenbreite.zeichenSetzen(neu);
    jetzt = Date.now();
    angabeBis = jetzt + ANGABE_MS;
    spaeter(ANGABE_MS);
  }

  onMount(() => {
    window.addEventListener('keydown', tasteGedrueckt, true);
    window.addEventListener('pointerdown', zeigerGedrueckt, true);
    rahmen.addEventListener('pointermove', zeigerBewegt);
    rahmen.addEventListener('pointerleave', zeigerWeg);
    rahmen.addEventListener('pointerdown', getippt, true);
    // Am Finger gibt es kein Überfahren: Beim Öffnen einer Seite mit angepasster Breite zeigt er sich kurz.
    if (anzeige.beruehrung) seitenbreite.kurzZeigen(ZEIGEN_NACH_OEFFNEN_MS);
    return () => {
      window.removeEventListener('keydown', tasteGedrueckt, true);
      window.removeEventListener('pointerdown', zeigerGedrueckt, true);
      rahmen.removeEventListener('pointermove', zeigerBewegt);
      rahmen.removeEventListener('pointerleave', zeigerWeg);
      rahmen.removeEventListener('pointerdown', getippt, true);
      clearTimeout(nachlauf);
      for (const u of uhren) clearTimeout(u);
      uhren = [];
    };
  });
</script>

{#snippet griff(seite: 'links' | 'rechts')}
  <div
    class="griff {seite}"
    class:zieht={ziehen === seite}
    style:left="{seite === 'links' ? mitte - breitePx / 2 : mitte + breitePx / 2}px"
    role="slider"
    tabindex="0"
    aria-label={seite === 'links' ? T.seitenbreite.griffLinks : T.seitenbreite.griffRechts}
    aria-orientation="horizontal"
    aria-valuemin={grenzen?.min}
    aria-valuemax={grenzen?.max}
    aria-valuenow={zeichen}
    aria-valuetext={T.seitenbreite.zeichen(zeichen)}
    title={T.seitenbreite.griffTitel}
    onpointerdown={(e) => griffDruck(e, seite)}
    onpointermove={griffZug}
    onpointerup={griffLos}
    onpointercancel={griffLos}
    onlostpointercapture={griffLos}
    ondblclick={() => seitenbreite.zuruecksetzen()}
    onkeydown={(e) => taste(e, seite)}
  ></div>
{/snippet}

<div
  class="regler kt-nicht-drucken"
  class:sichtbar
  bind:this={regler}
  role="group"
  aria-label={T.seitenbreite.regler}
  onfocusin={() => (fokus = tastaturZuletzt)}
  onfocusout={() => (fokus = false)}
>
  <div class="spur" style:left="{mitte - spurPx / 2}px" style:width="{spurPx}px" aria-hidden="true"></div>
  <div class="band" style:left="{mitte - breitePx / 2}px" style:width="{breitePx}px" aria-hidden="true"></div>
  {@render griff('links')}
  {@render griff('rechts')}
  {#if angabe}
    <div class="angabe" style:left="{mitte}px" aria-hidden="true">{T.seitenbreite.zeichen(zeichen)}</div>
  {/if}
</div>

<style>
  .regler {
    --regler-hoehe: max(var(--kt-tippziel), 2rem);
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    z-index: 20;
    height: var(--regler-hoehe);
    pointer-events: none;
    opacity: 0;
    transition: opacity 0.15s;
  }
  .regler.sichtbar {
    opacity: 1;
    background: var(--kt-flaeche-inhalt);
  }
  .spur, .band {
    position: absolute;
    top: 50%;
    border-radius: 2px;
    transform: translateY(-50%);
  }
  .spur { height: 2px; background: var(--kt-linie); }
  .band { height: 4px; background: var(--kt-linie-stark); }
  .griff {
    position: absolute;
    top: 0;
    width: max(var(--kt-tippziel), 1.5rem);
    height: 100%;
    border-radius: 4px;
    transform: translateX(-50%);
    cursor: ew-resize;
    touch-action: none;
    outline: none;
  }
  .regler.sichtbar .griff { pointer-events: auto; }
  .griff::before {
    content: '';
    position: absolute;
    top: 50%;
    left: 50%;
    width: 0.25rem;
    height: 1.25rem;
    border-radius: 2px;
    background: var(--kt-text-gedimmt);
    transform: translate(-50%, -50%);
  }
  /* Wahl und Fokus über die Fläche, nie über einen Rahmen. */
  .griff:hover, .griff:focus-visible { background: var(--kt-flaeche-hover); }
  .griff.zieht { background: var(--kt-flaeche-aktiv); }
  .griff:is(:hover, :focus-visible, .zieht)::before { background: var(--kt-text); }
  .angabe {
    position: absolute;
    top: 50%;
    padding: 0 var(--kt-abstand-2);
    background: var(--kt-flaeche-inhalt);
    color: var(--kt-text-gedimmt);
    font-family: var(--kt-schrift-ui);
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
    line-height: 1.5;
    white-space: nowrap;
    transform: translate(-50%, -50%);
  }
  @media (prefers-reduced-motion: reduce) {
    .regler { transition: none; }
  }
</style>
