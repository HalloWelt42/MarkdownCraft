<!--
  Inhalt der Stelle eines Fadens in der Kommentarspalte: bei einer Textstelle das Zitat, bei einem Block
  Symbol und Art mit einem Auszug (Quelltext in fester Breite), bei der ganzen Seite "Ganze Seite" mit dem Titel. Ist die
  Stelle nicht mehr da, steht das davor. Die Fläche drumherum (Taste, Farbe) gibt der Faden bzw. die Eingabe.
-->
<script lang="ts">
  import type { BlockArt } from '../../kern/kommentare/bloecke';
  import { istBlockAnker, istSeitenAnker, istTextAnker, type KommentarAnker } from '../../kern/kommentare/modell';
  import { dokumente } from '../../kern/dokument.svelte';
  import { T } from '../../texte/huelle';

  interface Props {
    anker: KommentarAnker;
    verloren?: boolean;
  }

  let { anker, verloren = false }: Props = $props();

  const SYMBOLE: Record<BlockArt, string> = {
    diagramm: 'fa-solid fa-diagram-project',
    svg: 'fa-solid fa-bezier-curve',
    code: 'fa-solid fa-code',
    formel: 'fa-solid fa-square-root-variable',
    tabelle: 'fa-solid fa-table',
    hinweis: 'fa-solid fa-circle-info',
    bild: 'fa-regular fa-image',
    ton: 'fa-solid fa-music',
    video: 'fa-solid fa-film',
    pdf: 'fa-regular fa-file-pdf',
    zeichnung: 'fa-solid fa-pen-ruler',
    handschrift: 'fa-solid fa-signature',
    einbettung: 'fa-solid fa-display',
  };
  /** Auszüge aus Quelltext stehen in fester Breite. */
  const QUELLTEXT = new Set<BlockArt>(['diagramm', 'code', 'formel', 'svg']);

  const block = $derived(istBlockAnker(anker) ? anker.block : null);
  const artName = $derived(block ? ((T.kommentare.blockArt as Record<string, string>)[block.art] ?? block.art) : '');
</script>

{#if istTextAnker(anker)}
  {#if verloren}
    <span class="hinweis" title={T.kommentare.verlorenText}><i class="fa-solid fa-link-slash"></i>{T.kommentare.verloren}</span>
  {/if}
  <span class="zitat" class:durch={verloren}>{anker.zitat}</span>
{:else if block}
  <span class="art" title={verloren ? T.kommentare.blockVerlorenText : undefined}>
    <i class={verloren ? 'fa-solid fa-link-slash' : (SYMBOLE[block.art] ?? 'fa-regular fa-square')}></i>{verloren ? T.kommentare.blockVerloren(artName) : artName}
  </span>
  {#if block.auszug}<span class="zitat" class:quelltext={QUELLTEXT.has(block.art)} class:durch={verloren}>{block.auszug}</span>{/if}
{:else if istSeitenAnker(anker)}
  <span class="art"><i class="fa-regular fa-file-lines"></i>{T.kommentare.ganzeSeite}</span>
  {#if dokumente.zustand.aktuell?.titel}<span class="zitat">{dokumente.zustand.aktuell.titel}</span>{/if}
{/if}

<style>
  .hinweis, .art {
    display: inline-flex;
    align-items: center;
    gap: var(--kt-abstand-1);
    font-weight: 600;
    color: var(--kt-text);
  }
  .art i { width: 1rem; text-align: center; }
  .zitat {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
    white-space: pre-line;
  }
  .quelltext { font-family: var(--kt-schrift-code, ui-monospace, monospace); font-size: 0.74rem; font-variant-ligatures: none; }
  .durch { text-decoration: line-through; color: var(--kt-text-gedimmt); }
</style>
