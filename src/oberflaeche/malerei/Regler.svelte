<!--
  Regler der Malfläche: stehend in den Seitenleisten, liegend in Feldern und waagrechten Leisten. Die ganze
  Fläche nimmt den Finger an. Zieht er zur Seite weg, geht es feiner.
-->
<script lang="ts">
  interface Props {
    wert: number;
    min: number;
    max: number;
    schritt?: number;
    beschriftung: string;
    /** Wert als Text, etwa "35 %". */
    anzeige: string;
    symbol?: string;
    stehend?: boolean;
    /** Kleine Werte bekommen mehr Weg (Pinselgröße). */
    gekruemmt?: boolean;
    gesperrt?: boolean;
    onwert: (wert: number) => void;
    onfertig?: () => void;
  }

  let { wert, min, max, schritt = 0.01, beschriftung, anzeige, symbol, stehend = false, gekruemmt = false, gesperrt = false, onwert, onfertig }: Props = $props();

  let flaeche: HTMLDivElement;
  let zieht = $state(false);
  let letzter = { x: 0, y: 0 };
  let anteil = 0;

  const hoch = $derived(gekruemmt ? 2.4 : 1);
  const stelle = $derived(Math.min(1, Math.max(0, (wert - min) / (max - min))) ** (1 / hoch));

  function setzen(a: number): void {
    anteil = Math.min(1, Math.max(0, a));
    const roh = min + anteil ** hoch * (max - min);
    const gestuft = Math.min(max, Math.max(min, Math.round(roh / schritt) * schritt));
    const neu = Number(gestuft.toFixed(4));
    if (neu !== wert) onwert(neu);
  }
  function runter(e: PointerEvent): void {
    if (gesperrt) return;
    flaeche.setPointerCapture(e.pointerId);
    const r = flaeche.getBoundingClientRect();
    letzter = { x: e.clientX, y: e.clientY };
    zieht = true;
    const hier = stehend ? 1 - (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
    // Am Griff anfassen verstellt nichts, daneben springt der Regler dorthin.
    if (Math.abs(hier - stelle) * (stehend ? r.height : r.width) > 16) setzen(hier);
    else anteil = stelle;
  }
  function bewegt(e: PointerEvent): void {
    if (!zieht) return;
    const r = flaeche.getBoundingClientRect();
    const quer = stehend ? Math.max(r.left - e.clientX, e.clientX - r.right, 0) : Math.max(r.top - e.clientY, e.clientY - r.bottom, 0);
    const weg = stehend ? (letzter.y - e.clientY) / r.height : (e.clientX - letzter.x) / r.width;
    letzter = { x: e.clientX, y: e.clientY };
    setzen(anteil + weg / (1 + quer / 60));
  }
  function hochGenommen(): void {
    if (!zieht) return;
    zieht = false;
    onfertig?.();
  }
  function getippt(e: KeyboardEvent): void {
    const auf = e.key === 'ArrowUp' || e.key === 'ArrowRight';
    if (!auf && e.key !== 'ArrowDown' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    e.stopPropagation();
    const weite = Math.max(schritt, e.shiftKey ? (max - min) / 10 : gekruemmt ? wert * 0.06 : (max - min) / 100);
    onwert(Number(Math.min(max, Math.max(min, Math.round((wert + (auf ? weite : -weite)) / schritt) * schritt)).toFixed(4)));
    onfertig?.();
  }
</script>

<div bind:this={flaeche} class="regler" class:stehend class:zieht class:gesperrt style:--stelle={stelle} title={beschriftung}
  role="slider" tabindex={gesperrt ? -1 : 0} aria-label={beschriftung} aria-valuemin={min} aria-valuemax={max} aria-valuenow={wert} aria-valuetext={anzeige}
  aria-orientation={stehend ? 'vertical' : 'horizontal'} aria-disabled={gesperrt}
  onpointerdown={runter} onpointermove={bewegt} onpointerup={hochGenommen} onpointercancel={hochGenommen} onkeydown={getippt}>
  <span class="fuellung"></span>
  {#if symbol}<i class={symbol} aria-hidden="true"></i>{:else}<span class="name">{beschriftung}</span>{/if}
  <span class="wert">{anzeige}</span>
</div>

<style>
  .regler {
    position: relative; display: flex; align-items: center; justify-content: space-between; gap: 8px; overflow: hidden;
    min-height: max(28px, var(--kt-tippziel)); min-width: 0; width: 100%; padding: 0 8px;
    border-radius: 5px; background: var(--kt-flaeche-hover); color: var(--kt-text); font-size: 0.82rem;
    touch-action: none; cursor: ew-resize; user-select: none; -webkit-user-select: none;
  }
  .fuellung { position: absolute; inset: 0 auto 0 0; width: calc(var(--stelle) * 100%); background: var(--kt-akzent-flaeche); border-right: 3px solid var(--kt-akzent); }
  .regler:focus-visible, .regler.zieht { background: var(--kt-flaeche-aktiv); }
  .name, .wert, i { position: relative; pointer-events: none; }
  .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .wert { font-variant-numeric: tabular-nums; white-space: nowrap; }
  i { font-size: 0.85rem; color: var(--kt-symbol); }
  .gesperrt { opacity: 0.4; cursor: default; }
  .stehend { flex-direction: column; justify-content: space-between; width: var(--mal-taste, 34px); min-height: 92px; height: 100%; padding: 6px 0; gap: 0; cursor: ns-resize; font-size: 0.7rem; }
  .stehend .fuellung { inset: auto 0 0 0; width: auto; height: calc(var(--stelle) * 100%); border-right: 0; border-top: 3px solid var(--kt-akzent); }
</style>
