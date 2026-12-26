<!--
  Taste, die erst nach 1 Sekunde Halten wirkt (Löschen, Verwerfen). Beim Halten füllt sie sich, darüber steht, was
  geschieht; Loslassen vorher bricht ab. Kurzes Tippen zeigt denselben Hinweis für einen Moment.
-->
<script lang="ts">
  const HALTEN_MS = 1000;
  const HINWEIS_MS = 3000;

  interface Props {
    symbol: string;
    /** Kurzer Name für Vorlesegeräte und beim Überfahren. */
    titel: string;
    /** Folgen, solange gehalten wird. */
    folgen: string[];
    onhalten: () => void;
    klasse?: string;
    disabled?: boolean;
  }
  let { symbol, titel, folgen, onhalten, klasse = 'kt-knopf', disabled = false }: Props = $props();

  let haelt = $state(false);
  let zeigt = $state(false);
  let uhr: ReturnType<typeof setTimeout> | undefined;
  let hinweisUhr: ReturnType<typeof setTimeout> | undefined;

  function beginnen(): void {
    clearTimeout(hinweisUhr);
    haelt = zeigt = true;
    uhr = setTimeout(() => {
      haelt = zeigt = false;
      onhalten();
    }, HALTEN_MS);
  }
  function lassen(): void {
    if (!haelt) return;
    clearTimeout(uhr);
    haelt = false;
    hinweisUhr = setTimeout(() => (zeigt = false), HINWEIS_MS);
  }
  function taste(e: KeyboardEvent): void {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    if (e.type === 'keyup') lassen();
    else if (!e.repeat) beginnen();
  }
  $effect(() => () => {
    clearTimeout(uhr);
    clearTimeout(hinweisUhr);
  });
</script>

<span class="halten">
  <button type="button" class={[klasse, 'taste', { haelt }]} {disabled} title={titel} aria-label={titel} style:--halten-ms={`${HALTEN_MS}ms`}
    onpointerdown={(e) => e.button === 0 && beginnen()} onpointerup={lassen} onpointerleave={lassen} onpointercancel={lassen}
    oncontextmenu={(e) => { e.preventDefault(); e.stopPropagation(); }} onkeydown={taste} onkeyup={taste} onblur={lassen}>
    <span class="fuellung" aria-hidden="true"></span><i class={symbol} aria-hidden="true"></i>
  </button>
  {#if zeigt}
    <span class="kt-schwebend hinweis" role="status">{#each folgen as f (f)}<span>{f}</span>{/each}</span>
  {/if}
</span>

<style>
  .halten { position: relative; display: inline-flex; flex: none; }
  .taste { position: relative; overflow: hidden; touch-action: manipulation; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  .taste i { position: relative; }
  .fuellung { position: absolute; inset: auto 0 0 0; height: 0; background: var(--kt-gefahr); opacity: 0.35; }
  .haelt .fuellung { height: 100%; transition: height var(--halten-ms) linear; }
  .hinweis {
    position: absolute; right: 0; bottom: calc(100% + 0.5rem); z-index: 5; display: flex; flex-direction: column; gap: var(--kt-abstand-1);
    width: max-content; max-width: min(18rem, calc(100vw - 2rem)); padding: var(--kt-abstand-2) var(--kt-abstand-3);
    font-size: 0.85rem; font-weight: 400; line-height: 1.4; text-align: left; white-space: normal; pointer-events: none;
  }
</style>
