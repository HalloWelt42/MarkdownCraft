<!-- Die neuesten Notizen eines aufgeklappten Ordners in der Seitenleiste; alle zeigt die Ansicht. Ein leerer lässt sich hier löschen. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { TEXTE_TON as T } from '../../texte/tonnotizen';
  import type { Tonnotiz } from '../../tonnotizen/modell';
  import { tonnotizenOeffnen } from '../dienste/aktionen';
  import { sitzung } from '../zustand/sitzung.svelte';
  import { NotizListe } from './liste.svelte';
  import { tonnotizen } from './notizen.svelte';

  let { ordner, zeile }: { ordner: string; zeile: Snippet<[Tonnotiz]> } = $props();
  const HIER = 20;
  const liste = new NotizListe();

  $effect(() => {
    void tonnotizen.stand;
    if (tonnotizen.bereit()) void liste.laden({ ordner }, HIER);
  });
  $effect(() => () => liste.abbauen());

  async function loeschen(): Promise<void> {
    if (!(await tonnotizen.ordnerLoeschen(ordner))) return;
    const offen = sitzung.sonderansicht;
    if (offen?.art === 'tonnotizen' && offen.ordner === ordner) void tonnotizenOeffnen();
  }
</script>

{#each liste.eintraege.slice(0, HIER) as n (n.id)}{@render zeile(n)}{/each}
{#if liste.gesamt > HIER}
  <button class="eintrag" onclick={() => void tonnotizenOeffnen({ ordner })}>{T.mehr}</button>
{:else if liste.geladen && !liste.gesamt}
  <button class="eintrag" disabled={!tonnotizen.bereit()} onclick={() => void loeschen()}><i class="fa-solid fa-folder-minus" aria-hidden="true"></i>{T.ordnerWeg}</button>
{/if}
