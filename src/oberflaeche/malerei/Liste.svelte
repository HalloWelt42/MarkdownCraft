<!-- Auswahlliste mit Beschriftung davor. -->
<script lang="ts" generics="T extends string">
  interface Props {
    beschriftung: string;
    wert: T;
    werte: readonly T[];
    name: (w: T) => string;
    onwahl: (w: T) => void;
    gesperrt?: boolean;
    /** Beschriftung nur für Vorlesehilfen. */
    ohneText?: boolean;
    /** Für lange Einträge: die Auswahl unter der Beschriftung, über die ganze Breite. */
    untereinander?: boolean;
  }
  let { beschriftung, wert, werte, name, onwahl, gesperrt = false, ohneText = false, untereinander = false }: Props = $props();
</script>

<label class="mal-zeile" class:untereinander>
  {#if !ohneText}<span class="text mal-name">{beschriftung}</span>{/if}
  <select class="mal-auswahlliste fuellt" aria-label={beschriftung} disabled={gesperrt} value={wert} onchange={(e) => onwahl(e.currentTarget.value as T)}>
    {#each werte as w (w)}<option value={w}>{name(w)}</option>{/each}
  </select>
</label>

<style>
  .text { flex: 0 0 43%; font-size: 0.85rem; }
  .untereinander { flex-direction: column; align-items: stretch; gap: 3px; }
  .untereinander > .mal-auswahlliste { flex: none; }
</style>
