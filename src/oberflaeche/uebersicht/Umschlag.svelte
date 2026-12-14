<!--
  Umschlag einer Mappe: Farbe, Art des Umschlags, Symbol und Etikett mit Name und Zeilen. Die Farben sind
  die der Mappe selbst, auf hellem wie dunklem Grund gleich, wie echte Mappen im Regal.
-->
<script lang="ts">
  import { farbWert, type Umschlag } from '../../uebersicht/umschlag';

  interface Props {
    umschlag: Umschlag;
    name: string;
    /** Ohne Etikett (kleine Probe, Stapel auf dem Start); das Symbol steht dann mittig. */
    ohneEtikett?: boolean;
  }

  let { umschlag, name, ohneEtikett = false }: Props = $props();
</script>

<div class="umschlag {umschlag.umschlag}" class:ohne={ohneEtikett} style:--c={farbWert(umschlag.farbe)} aria-hidden="true">
  <span class="seiten"></span>
  <i class="symbol {umschlag.symbol}"></i>
  {#if !ohneEtikett}
    <div class="etikett"><b>{name}</b>{#if umschlag.etikett.length}<small>{umschlag.etikett.join(', ')}</small>{/if}</div>
  {/if}
</div>

<style>
  .umschlag {
    position: relative;
    aspect-ratio: 210 / 260;
    border-radius: 3px 6px 6px 3px;
    background-color: var(--c);
    box-shadow: inset 9px 0 0 rgba(0, 0, 0, 0.2), 0 2px 5px rgba(0, 0, 0, 0.18);
    overflow: hidden;
  }
  .karton { background-image: repeating-linear-gradient(45deg, rgba(255, 255, 255, 0.05) 0 2px, rgba(0, 0, 0, 0.05) 2px 4px); }
  .leinen { background-image: repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.07) 0 1px, transparent 1px 3px), repeating-linear-gradient(90deg, rgba(0, 0, 0, 0.08) 0 1px, transparent 1px 3px); }
  .kariert { background-image: linear-gradient(rgba(255, 255, 255, 0.22) 1px, transparent 1px), linear-gradient(90deg, rgba(255, 255, 255, 0.22) 1px, transparent 1px); background-size: 12px 12px; }
  .liniert { background-image: linear-gradient(rgba(255, 255, 255, 0.25) 1px, transparent 1px); background-size: 100% 14px; }
  .klar { background-color: color-mix(in srgb, var(--c) 45%, transparent); box-shadow: inset 9px 0 0 color-mix(in srgb, var(--c) 70%, transparent), 0 2px 5px rgba(0, 0, 0, 0.12); }
  .klar::before { content: ''; position: absolute; left: 22%; top: 14%; width: 66%; height: 76%; background: #fdfcf8; opacity: 0.7; border-radius: 2px; }
  .symbol { position: absolute; right: 12px; top: 12px; color: rgba(255, 255, 255, 0.92); font-size: 1.35em; }
  .ohne .symbol { right: auto; left: 50%; top: 50%; transform: translate(-30%, -50%); font-size: 1.6em; }
  .etikett {
    position: absolute;
    left: 22px;
    right: 12px;
    bottom: 16px;
    background: #fdfcf8;
    color: #1f2328;
    border-radius: 2px;
    padding: 6px 8px;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
    text-align: left;
  }
  .etikett b, .etikett small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .etikett b { font-weight: 600; }
  .etikett small { color: #5b616b; font-size: 0.8em; }
  .seiten {
    position: absolute;
    right: 6px;
    top: 6px;
    bottom: 6px;
    width: 4px;
    background: repeating-linear-gradient(#fdfcf8 0 2px, #d8d3c6 2px 3px);
    border-radius: 1px;
    opacity: 0.85;
  }
</style>
