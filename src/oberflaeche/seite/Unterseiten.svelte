<!--
  Ruhige Zeile "Unterseiten" am Ende der Seite: Liste der Unterseiten und "+ Unterseite". Ohne
  Unterseiten erscheint sie erst beim Überfahren des Seitenendes (auf Geräten ohne Zeiger immer). Zeigt die
  Seite ihre Unterseiten schon im Text (Unterseiten-Block), bleibt nur "+ Unterseite", ebenso zurückhaltend.
-->
<script lang="ts">
  import type { RelPfad } from '../../ablage/schnittstelle';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { anzeigeTitel, gleichnamigeSeiten } from '../../kern/seitenbaum';
  import { T } from '../../texte/huelle';
  import * as aktion from '../dienste/aktionen';

  let { pfad, ohneListe = false }: { pfad: RelPfad; ohneListe?: boolean } = $props();

  const knoten = $derived.by(() => {
    void arbeitsbereich.zustand.baum;
    return arbeitsbereich.knoten(pfad);
  });
  const kinder = $derived(ohneListe ? [] : (knoten?.kinder ?? []).filter((k) => k.art === 'seite'));
  // Name wie im Baum: gleichnamige Seiten eines Ordners (`probe.md`, `probe.txt`) mit Endung.
  const gleichnamig = $derived(gleichnamigeSeiten(knoten?.kinder ?? []));
  const mitOrdner = $derived(!!arbeitsbereich.zustand.bereich?.faehigkeiten.ordner && !!arbeitsbereich.zustand.bereich?.faehigkeiten.schreiben);
</script>

{#if knoten && (kinder.length > 0 || mitOrdner)}
  <section class="unterseiten kt-nicht-drucken" class:leer={kinder.length === 0} aria-label={T.seite.unterseiten}>
    <h2>{T.seite.unterseiten}</h2>
    {#if kinder.length > 0}
      <ul>
        {#each kinder as k (k.id)}
          <li>
            <button onclick={() => aktion.knotenOeffnen(k)}>
              {#if k.symbol}<span class="symbol">{k.symbol}</span>{:else}<i class="fa-regular fa-file-lines"></i>{/if}
              <span class="titel">{anzeigeTitel(k, gleichnamig) || T.baum.ohneTitel}</span>
              {#if k.kinder.length > 0}<span class="anzahl">{T.baum.unterseitenAnzahl(k.kinder.length)}</span>{/if}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    {#if mitOrdner}
      <button class="neu" onclick={() => knoten && aktion.neueSeite(knoten.id)}><i class="fa-solid fa-plus"></i>{T.seite.unterseiteNeu}</button>
    {/if}
  </section>
{/if}

<style>
  .unterseiten {
    margin-top: var(--kt-abstand-6);
    padding-top: var(--kt-abstand-4);
    border-top: 1px solid var(--kt-linie);
  }
  /* Ohne Unterseiten nur beim Überfahren: Platz bleibt, damit nichts springt. */
  .unterseiten.leer { opacity: 0; transition: opacity 0.15s; }
  .unterseiten.leer:hover, .unterseiten.leer:focus-within { opacity: 1; }
  @media (hover: none) {
    .unterseiten.leer { opacity: 1; }
  }
  h2 {
    margin: 0 0 var(--kt-abstand-2);
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--kt-text-gedimmt);
  }
  ul { list-style: none; margin: 0; padding: 0; }
  button {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    width: 100%;
    min-height: max(var(--kt-zeile), var(--kt-tippziel));
    padding: 0 var(--kt-abstand-2);
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-text);
    font-size: 0.9rem;
    text-align: left;
  }
  button:hover, button:focus-visible { background: var(--kt-flaeche-hover); }
  i, .symbol { flex: none; width: 1rem; text-align: center; color: var(--kt-symbol); }
  .titel { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
  .anzahl { margin-left: auto; flex: none; color: var(--kt-text-gedimmt); font-size: 0.8rem; }
  .neu { width: auto; color: var(--kt-text-gedimmt); }
  .neu:hover, .neu:focus-visible { color: var(--kt-text); }
</style>
