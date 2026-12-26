<!--
  Eine Zeile im Seitenbaum: Pfeil oder Punkt, Symbol, Titel (oder Umbenennen-Feld), Plus und Menü. Ob das
  Menü offen ist, hält der Baum (es öffnet sich auch per Rechtsklick und langem Drücken).
-->
<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import type { Zeile } from '../logik/baum';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { T } from '../../texte/huelle';
  import { sitzung } from '../zustand/sitzung.svelte';
  import * as aktion from '../dienste/aktionen';
  import NeuMenue from './NeuMenue.svelte';
  import ZeilenMenue from './ZeilenMenue.svelte';
  import SymbolWahl from '../bausteine/SymbolWahl.svelte';
  import { istHandschriftKnoten } from '../../kern/seitenbaum';
  import { artKlasse, artVonKnoten, ART_SYMBOL } from '../logik/arten';

  interface Props {
    zeile: Zeile;
    aktiv: boolean;
    fokus: boolean;
    gezogen: boolean;
    /** Neu angelegt: kurz hervorgehoben. */
    neu: boolean;
    kindZiel: 'erlaubt' | 'gesperrt' | null;
    menueOffen: boolean;
    onmenue: (offen: boolean) => void;
    onfokus: (id: string) => void;
  }

  let { zeile, aktiv, fokus, gezogen, neu, kindZiel, menueOffen, onmenue, onfokus }: Props = $props();

  const knoten = $derived(zeile.knoten);
  const umbenennen = $derived(sitzung.umbenennenId === knoten.id);
  const mitOrdner = $derived(!!arbeitsbereich.zustand.bereich?.faehigkeiten.ordner && !!arbeitsbereich.zustand.bereich?.faehigkeiten.schreiben);
  let menueKnopf = $state<HTMLButtonElement | null>(null);
  /** Menü hinter dem Plus der Zeile. */
  let neuKnopf = $state<HTMLButtonElement | null>(null);
  let neuOffen = $state(false);
  let symbolOrt = $state<HTMLElement | null>(null);
  let symbolWahl = $state(false);
  let feld = $state<HTMLInputElement>();
  let entwurf = $state('');

  $effect(() => {
    if (umbenennen) {
      entwurf = knoten.titel;
      queueMicrotask(() => feld?.select());
    }
  });

  function umschalten(e: MouseEvent): void {
    e.stopPropagation();
    aktion.aufklappenUmschalten(knoten.id);
  }

  async function umbenennenFertig(): Promise<void> {
    if (sitzung.umbenennenId !== knoten.id) return;
    const titel = entwurf;
    sitzung.umbenennenId = null;
    await aktion.umbenennen(knoten.id, titel);
  }

  function feldTasten(e: KeyboardEvent): void {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      void umbenennenFertig();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      sitzung.umbenennenId = null;
    }
  }

  const art = $derived(artVonKnoten(knoten));

  function symbolKlasse(): string {
    if (knoten.art === 'ordner') return zeile.offen ? 'fa-regular fa-folder-open' : 'fa-regular fa-folder';
    if (knoten.art === 'datei') return 'fa-regular fa-file';
    if (istHandschriftKnoten(knoten)) return 'fa-solid fa-signature';
    if (knoten.heft) return 'fa-solid fa-book';
    if (knoten.mappe) return ART_SYMBOL.scan;
    if (knoten.malerei) return ART_SYMBOL.malerei;
    if (knoten.kalender) return ART_SYMBOL.kalender;
    return 'fa-regular fa-file-lines';
  }
</script>

<div
  class="zeile"
  class:aktiv
  class:gezogen
  class:neu
  class:kind-erlaubt={kindZiel === 'erlaubt'}
  class:kind-gesperrt={kindZiel === 'gesperrt'}
  class:menue-offen={menueOffen || neuOffen}
  role="treeitem"
  aria-level={zeile.ebene}
  aria-setsize={zeile.anzahl}
  aria-posinset={zeile.index + 1}
  aria-expanded={zeile.hatKinder ? zeile.offen : undefined}
  aria-selected={aktiv}
  aria-current={aktiv ? 'page' : undefined}
  tabindex={fokus ? 0 : -1}
  data-knoten-id={knoten.id}
  style:padding-left="calc({zeile.ebene - 1}rem + var(--kt-abstand-1))"
  onfocus={() => onfokus(knoten.id)}
>
  {#if zeile.hatKinder}
    <button class="pfeil" tabindex="-1" title={knoten.art === 'seite' ? T.baum.unterseitenAnzahl(knoten.kinder.length) : T.baum.eintraegeAnzahl(knoten.kinder.length)}
      aria-label={zeile.offen ? T.baum.zuklappen : T.baum.aufklappen} onclick={umschalten}>
      <i class="fa-solid fa-chevron-right" class:offen={zeile.offen}></i>
    </button>
  {:else}
    <span class="pfeil punkt" aria-hidden="true"><span></span></span>
  {/if}
  <span class="symbol {art ? `${artKlasse(art)} mit-art` : ''}" aria-hidden="true" bind:this={symbolOrt}>
    {#if knoten.symbol}{knoten.symbol}{:else}<i class={symbolKlasse()}></i>{/if}
  </span>
  {#if umbenennen}
    <input use:tastatur={'name'}
      bind:this={feld}
      bind:value={entwurf}
      class="kt-eingabe umbenennen"
      aria-label={T.baum.umbenennen}
      onkeydown={feldTasten}
      onblur={umbenennenFertig}
      onpointerdown={(e) => e.stopPropagation()}
    />
  {:else}
    <span class="titel">{zeile.name || T.baum.ohneTitel}</span>
    {#if knoten.vorgemerkt}
      <!-- Ohne Netz angelegt, verschoben oder umbenannt: ruhig, ohne Rahmen. -->
      <span class="vorgemerkt" title={T.baum.vorgemerkt}><i class="fa-regular fa-clock" aria-hidden="true"></i><span class="kt-unsichtbar">{T.baum.vorgemerkt}</span></span>
    {/if}
    <span class="aktionen">
      <button
        bind:this={menueKnopf}
        class="kt-symbolknopf klein"
        tabindex="-1"
        title={T.baum.menue}
        aria-label={T.baum.menue}
        aria-haspopup="menu"
        onclick={(e) => { e.stopPropagation(); onmenue(!menueOffen); }}
      >
        <i class="fa-solid fa-ellipsis"></i>
      </button>
      <!-- Ein Heft, eine Scanmappe und ein gemaltes Bild bekommen Seiten nur über ihre eigenen Handlungen. -->
      {#if mitOrdner && knoten.art !== 'datei' && !istHandschriftKnoten(knoten) && !knoten.heft && !knoten.mappe && !knoten.malerei}
        <button
          bind:this={neuKnopf}
          class="kt-symbolknopf klein"
          tabindex="-1"
          title={T.baum.neu}
          aria-label={T.baum.neu}
          aria-haspopup="menu"
          onclick={(e) => { e.stopPropagation(); neuOffen = !neuOffen; }}
        >
          <i class="fa-solid fa-plus"></i>
        </button>
      {/if}
    </span>
  {/if}
</div>

{#if menueOffen}
  <ZeilenMenue {knoten} anker={menueKnopf} onschliessen={() => onmenue(false)} onsymbol={() => (symbolWahl = true)} />
{/if}
{#if neuOffen}
  <NeuMenue eltern={knoten} anker={neuKnopf} onschliessen={() => (neuOffen = false)} />
{/if}
{#if symbolWahl}
  <SymbolWahl anker={symbolOrt} symbol={knoten.symbol} onwahl={(s) => void aktion.symbolSetzen(knoten, s)} onschliessen={() => (symbolWahl = false)} />
{/if}

<style>
  .zeile {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-1);
    min-height: max(var(--kt-zeile), var(--kt-tippziel));
    margin-bottom: 2px;
    padding-right: var(--kt-abstand-1);
    border-radius: 4px;
    color: var(--kt-text-leiste);
    font-size: 0.875rem;
    font-weight: 500;
    cursor: pointer;
    user-select: none;
    -webkit-user-select: none;
    /* Langes Drücken gehört dem Zeilenmenü, nicht dem Auswahlmenü des Geräts. */
    -webkit-touch-callout: none;
  }
  @media (hover: hover) {
    .zeile:hover { background: var(--kt-flaeche-hover); }
  }
  .zeile:focus-visible { background: var(--kt-flaeche-aktiv); color: var(--kt-text); font-weight: 600; }
  .zeile.aktiv { background: var(--kt-flaeche-aktiv); color: var(--kt-text); }
  .zeile.gezogen { opacity: 0.4; }
  .zeile.neu { background: var(--kt-akzent-flaeche); transition: background 0.6s ease-out; }
  .zeile.kind-erlaubt { background: var(--kt-akzent-flaeche); }
  .zeile.kind-gesperrt { background: var(--kt-gefahr-flaeche); }

  .pfeil {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: max(1.25rem, var(--kt-tippziel));
    height: max(1.25rem, var(--kt-tippziel));
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-symbol);
    font-size: 0.65rem;
  }
  button.pfeil:hover { background: var(--kt-flaeche-aktiv); color: var(--kt-text); }
  .pfeil i { transition: transform 0.12s; }
  .pfeil i.offen { transform: rotate(90deg); }
  .punkt span {
    width: 0.3rem;
    height: 0.3rem;
    border-radius: 50%;
    background: var(--kt-linie-stark);
  }
  .symbol {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 1.25rem;
    color: var(--kt-symbol);
    font-size: 0.9rem;
  }
  /* Farbe der Art (oberflaeche/logik/arten.ts): Textseite, Text, Handschrift. */
  .symbol.mit-art { color: var(--kt-art); }
  .titel {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .vorgemerkt { flex: none; font-size: 0.7rem; color: var(--kt-platzhalter); }
  .umbenennen {
    flex: 1;
    min-width: 0;
    min-height: max(calc(var(--kt-zeile) - 0.25rem), var(--kt-tippziel));
    font-size: max(0.875rem, var(--kt-eingabe-mindestschrift));
  }
  .aktionen {
    display: inline-flex;
    flex: none;
    gap: 1px;
    opacity: 0;
  }
  .klein {
    width: 1.375rem;
    height: 1.375rem;
    font-size: 0.75rem;
  }
  /* Aktionen erscheinen beim Überfahren, bei Fokus und an der aktiven Zeile; in der Dichte "Dicht" immer. */
  .zeile:hover .aktionen, .zeile:focus-visible .aktionen, .zeile.aktiv .aktionen, .zeile.menue-offen .aktionen,
  :global([data-dichte='dicht']) .aktionen { opacity: 1; }
  @media (hover: none) {
    .aktionen { opacity: 1; }
  }
</style>
