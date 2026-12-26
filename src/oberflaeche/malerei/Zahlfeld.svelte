<!-- Zahl zum Eintippen: zeigt den laufenden Wert, bis jemand tippt; Komma und Punkt gelten beide. -->
<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import { zahl } from '../../sprachen/format';

  interface Props {
    wert: number;
    beschriftung: string;
    einheit?: string;
    stellen?: number;
    /** Schon beim Tippen übernehmen, nicht erst danach. */
    laufend?: boolean;
    gesperrt?: boolean;
    onwert: (wert: number) => void;
    onfertig?: () => void;
  }
  let { wert, beschriftung, einheit = '', stellen = 0, laufend = false, gesperrt = false, onwert, onfertig }: Props = $props();

  let feld: HTMLInputElement;
  let entwurf = $state<string | null>(null);
  const text = $derived(zahl(wert, { maximumFractionDigits: stellen, useGrouping: false }));
  const gelesen = (t: string): number | null => {
    const n = Number(t.trim().replace(',', '.'));
    return t.trim() && Number.isFinite(n) ? n : null;
  };

  function tippen(t: string): void {
    entwurf = t;
    const n = gelesen(t);
    if (laufend && n !== null) onwert(n);
  }
  function uebernehmen(): void {
    const n = entwurf === null || entwurf === text ? null : gelesen(entwurf);
    entwurf = null;
    if (n !== null && !laufend) onwert(n);
  }
  function getippt(e: KeyboardEvent): void {
    if (e.key === 'Enter') {
      uebernehmen();
      feld.blur();
      onfertig?.();
    } else if (e.key === 'Escape') {
      entwurf = null;
      feld.blur();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const n = gelesen(entwurf ?? text) ?? wert;
      entwurf = null;
      // Mit Alt in Zehnteln, wo das Feld Nachkommastellen zeigt.
      const schritt = e.shiftKey ? 10 : e.altKey && stellen ? 0.1 : 1;
      onwert(Number((n + (e.key === 'ArrowUp' ? schritt : -schritt)).toFixed(6)));
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }
  /** Beginnt die Eingabe mit einer Ziffer, die schon auf der Malfläche getippt wurde. */
  export function beginnen(ziffer: string): void {
    feld.focus();
    tippen(ziffer);
  }
</script>

<label class="zahlfeld" class:gesperrt title={beschriftung}>
  <span class="name">{beschriftung}</span>
  <input use:tastatur={'zahl'} bind:this={feld} type="text" autocomplete="off" disabled={gesperrt} value={entwurf ?? text} oninput={(e) => tippen(e.currentTarget.value)} onfocus={() => feld.select()} onblur={uebernehmen} onkeydown={getippt} />
  {#if einheit}<span class="einheit">{einheit}</span>{/if}
</label>

<style>
  .zahlfeld { display: flex; align-items: center; gap: 4px; min-width: 0; min-height: max(28px, var(--kt-tippziel)); padding: 0 6px; border-radius: 5px; background: var(--kt-flaeche-hover); font-size: 0.82rem; cursor: text; }
  .zahlfeld:focus-within { background: var(--kt-flaeche-aktiv); }
  .zahlfeld.gesperrt { cursor: default; opacity: 0.55; }
  .name, .einheit { color: var(--kt-text-gedimmt); white-space: nowrap; }
  input { flex: 1 1 3em; width: 3em; min-width: 0; padding: 4px 0; border: 0; outline: none; background: transparent; color: var(--kt-text); font-size: max(0.88rem, var(--kt-eingabe-mindestschrift)); font-variant-numeric: tabular-nums; text-align: right; }
</style>
