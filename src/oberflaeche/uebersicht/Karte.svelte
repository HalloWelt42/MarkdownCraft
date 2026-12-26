<!--
  Ein Dokument als Karte der Übersicht: Bild (Handschrift mit echter Vorschau, sonst ein Blatt mit dem
  Symbol der Art), Band in der Farbe der Mappe, Zahl der Seiten eines Hefts, Stern für Favoriten, Titel und zwei
  Metazeilen in fester Flucht.
-->
<script lang="ts">
  import { T } from '../../texte/huelle';
  import type { Dok } from '../../uebersicht/bestand';
  import { ART_SYMBOL, artKlasse } from '../logik/arten';
  import { wannKurz, wannText } from '../logik/text';
  import { vorschauen } from '../handschrift/vorschauen.svelte';
  import { bildvorschauen } from '../malerei/bilder.svelte';
  import { seitenAdresse } from '../dienste/adresse.svelte';
  import * as aktion from '../dienste/aktionen';

  interface Props {
    dok: Dok;
    /** Zweite Zeile: Name der Mappe (über alle) oder Register (in einer Mappe). */
    ort: string;
    /** Farbe der Mappe für das Band; fehlt ohne Mappe. */
    band?: string;
    favorit: boolean;
  }

  let { dok, ort, band, favorit }: Props = $props();

  const bild = $derived(dok.vorschau ? vorschauen.von(dok.vorschau.datei, dok.vorschau.art) : undefined);
  const gemalt = $derived(dok.art === 'malerei' ? bildvorschauen.von(dok.id) : undefined);

  function klick(e: MouseEvent): void {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    void aktion.seiteOeffnen(dok.id);
  }
</script>

<a class="karte" href={seitenAdresse(dok.id)} onclick={klick} draggable="false" title={dok.titel}>
  <span class="bild" class:papier={!bild?.svg && !gemalt} class:gemalt={!!gemalt}>
    {#if bild?.svg}
      <!-- Selbst erzeugt aus den Zahlen des Blatts (handschrift/vorschau.ts), nie Text aus der Datei. -->
      {@html bild.svg}
    {:else if gemalt}
      <img src={gemalt} alt="" draggable="false" />
    {:else}
      <i class="{ART_SYMBOL[dok.art]} {artKlasse(dok.art)} art" aria-hidden="true"></i>
    {/if}
    {#if band}<span class="band" style:background={band}></span>{/if}
    {#if dok.seiten && dok.seiten > 1}<span class="anzahl" title={T.uebersicht.seiten(dok.seiten)}>{dok.seiten}</span>{/if}
  </span>
  {#if favorit}<i class="fa-solid fa-star stern" aria-label={T.uebersicht.favorit}></i>{/if}
  <span class="titel">{dok.titel}</span>
  <span class="meta"><i class="{ART_SYMBOL[dok.art]} {artKlasse(dok.art)}" aria-hidden="true"></i><span>{ort}</span></span>
  <span class="meta" title={dok.geaendert ? wannText(dok.geaendert) : ''}><i class="fa-regular fa-clock" aria-hidden="true"></i><span>{dok.geaendert ? wannKurz(dok.geaendert) : T.uebersicht.zeit.unbekannt}</span></span>
</a>

<style>
  .karte { display: flex; flex-direction: column; gap: 6px; padding: 8px; border-radius: 5px; position: relative; color: inherit; text-decoration: none; min-width: 0; }
  .karte:hover, .karte:focus-visible { background: var(--kt-flaeche-hover); outline: none; }
  .bild { aspect-ratio: 210 / 297; background: #fdfcf8; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2); border-radius: 2px; position: relative; overflow: hidden; display: block; }
  .bild :global(svg) { width: 100%; height: 100%; display: block; }
  .bild.papier { display: flex; align-items: center; justify-content: center; background: repeating-linear-gradient(#fdfcf8 0 13px, #e3e8f0 13px 14px); }
  .bild.gemalt { background: var(--kt-flaeche-aktiv); }
  .bild img { width: 100%; height: 100%; display: block; object-fit: contain; }
  /* Das Blatt ist immer hell: das Symbol in fester, ruhiger Farbe, in beiden Modi lesbar. */
  .bild .art { font-size: 1.8rem; color: #6b7280; }
  .band { position: absolute; left: 0; top: 0; bottom: 0; width: 5px; }
  .anzahl { position: absolute; right: 6px; bottom: 6px; background: rgba(31, 35, 40, 0.78); color: #fff; font-size: 0.78em; border-radius: 3px; padding: 1px 6px; font-variant-numeric: tabular-nums; }
  .stern { position: absolute; right: 14px; top: 14px; color: #e2a21e; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.3); }
  .titel { font-weight: 500; line-height: 1.25; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; min-height: 2.5em; overflow-wrap: anywhere; }
  .meta { display: flex; align-items: center; gap: 6px; font-size: 0.84em; color: var(--kt-text-gedimmt); white-space: nowrap; min-width: 0; }
  .meta span { overflow: hidden; text-overflow: ellipsis; }
  .meta i { width: 14px; text-align: center; flex: none; }
</style>
