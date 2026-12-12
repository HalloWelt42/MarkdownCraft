<!--
  Unter jeder Seite: "Links auf diese Seite" mit dem Satz um den Link und, mit Begriffen,
  "Erwähnungen ohne Link" mit "Verlinken" je Fundstelle.
-->
<script lang="ts">
  import type { RelPfad } from '../../ablage/schnittstelle';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { T } from '../../texte/huelle';
  import { sitzung } from '../zustand/sitzung.svelte';
  import * as aktion from '../dienste/aktionen';
  import { begriffeDienst, begriffeStand } from '../dienste/begriffe.svelte';
  import { erwaehnungVerlinken } from '../dienste/erwaehnungen';

  let { pfad }: { pfad: RelPfad } = $props();

  const schreibbar = $derived(!!arbeitsbereich.zustand.bereich?.faehigkeiten.schreiben && sitzung.ansicht !== 'lesen');

  const liste = $derived.by(() => {
    void arbeitsbereich.zustand.baum;
    void begriffeStand.n;
    return arbeitsbereich.rueckverweise(pfad).filter((t) => t.pfad !== pfad);
  });

  let stand = $state(0);
  const erwaehnungen = $derived.by(() => {
    void stand;
    void begriffeStand.n;
    void arbeitsbereich.zustand.baum;
    return begriffeDienst.erwaehnungenOhneLink(pfad).filter((f) => f.pfad !== pfad);
  });

  let laeuft = $state<RelPfad | null>(null);

  async function verlinken(fund: (typeof erwaehnungen)[number]): Promise<void> {
    if (laeuft) return;
    laeuft = fund.pfad;
    try {
      await erwaehnungVerlinken(fund, pfad);
    } finally {
      laeuft = null;
      stand++;
    }
  }
</script>

{#if liste.length > 0}
  <section class="rueck kt-nicht-drucken" aria-label={T.seite.rueckverweise}>
    <h2>{T.seite.rueckverweise}</h2>
    <ul>
      {#each liste as t (t.pfad)}
        <li>
          <button class="eintrag" onclick={() => aktion.seiteOeffnen(t.pfad, t.anker)}>
            <span class="zeile">
              <i class="fa-regular fa-file-lines"></i>
              <span class="titel">{t.titel}</span>
              {#if t.ort}<span class="ort">{t.ort}</span>{/if}
            </span>
            {#if t.ausschnitt}<span class="ausschnitt">{t.ausschnitt}</span>{/if}
          </button>
        </li>
      {/each}
    </ul>
  </section>
{/if}

{#if erwaehnungen.length > 0}
  <section class="rueck kt-nicht-drucken" aria-label={T.seite.erwaehnungen}>
    <h2>{T.seite.erwaehnungen}</h2>
    <ul>
      {#each erwaehnungen as f (f.pfad)}
        <li class="mit-knopf">
          <button class="eintrag" onclick={() => aktion.seiteOeffnen(f.pfad)}>
            <span class="zeile">
              <i class="fa-regular fa-file-lines"></i>
              <span class="titel">{f.titel}</span>
              {#if f.anzahl > 1}<span class="ort">{T.dialog.stellenAnzahl(f.anzahl)}</span>{/if}
            </span>
            {#if f.ausschnitt}<span class="ausschnitt">{f.ausschnitt}</span>{/if}
          </button>
          {#if schreibbar}
            <button class="kt-knopf flach verlinken" disabled={!!laeuft} onclick={() => verlinken(f)}>
              <i class="fa-solid fa-link"></i>{T.seite.verlinken}
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  .rueck {
    margin-top: var(--kt-abstand-5);
    padding-top: var(--kt-abstand-4);
    border-top: 1px solid var(--kt-linie);
  }
  h2 {
    margin: 0 0 var(--kt-abstand-2);
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--kt-text-gedimmt);
  }
  ul { list-style: none; margin: 0; padding: 0; }
  .mit-knopf { display: flex; align-items: flex-start; gap: var(--kt-abstand-1); }
  .eintrag {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    flex: 1;
    width: 100%;
    min-width: 0;
    min-height: max(var(--kt-zeile), var(--kt-tippziel));
    padding: var(--kt-abstand-1) var(--kt-abstand-2);
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-text);
    font-size: 0.9rem;
    text-align: left;
  }
  .eintrag:hover, .eintrag:focus-visible { background: var(--kt-flaeche-hover); }
  .zeile { display: flex; align-items: center; gap: var(--kt-abstand-2); min-width: 0; }
  i { color: var(--kt-symbol); flex: none; }
  .titel { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
  .ort { margin-left: auto; flex: none; max-width: 40%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--kt-text-gedimmt); font-size: 0.8rem; }
  .ausschnitt { padding-left: calc(1em + var(--kt-abstand-2)); color: var(--kt-text-gedimmt); font-size: 0.85rem; overflow-wrap: anywhere; }
  .verlinken { flex: none; font-size: 0.85rem; }
  .verlinken i { margin-right: var(--kt-abstand-1); }
</style>
