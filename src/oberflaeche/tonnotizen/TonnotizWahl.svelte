<!-- "Tonnotiz einfügen": alle Notizen der Vertonung mit Suche; ein Tipp wählt, Doppelklick setzt gleich ein. -->
<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import { TEXTE_TON as T } from '../../texte/tonnotizen';
  import Dialog from '../bausteine/Dialog.svelte';
  import { NotizListe } from './liste.svelte';
  import { amEnde } from './nachladen';
  import NotizZeile from './NotizZeile.svelte';
  import { tonnotizen } from './notizen.svelte';
  import { notizSymbol, unterzeile } from './zeile';

  let { antwort }: { antwort: (wahl: { id: string; name: string } | null) => void } = $props();

  let suche = $state('');
  let gewaehlt = $state<string | null>(null);
  const liste = new NotizListe();
  const wahl = $derived(liste.eintraege.find((n) => n.id === gewaehlt) ?? null);

  $effect(() => {
    void tonnotizen.stand;
    const text = suche.trim();
    const uhr = setTimeout(() => void liste.laden({ suche: text }), text ? 200 : 0);
    return () => clearTimeout(uhr);
  });
  $effect(() => () => liste.abbauen());
</script>

<Dialog titel={T.waehlen} onschliessen={() => antwort(null)} breite="mittel">
  <input use:tastatur={'suche'} class="kt-eingabe filter" type="search" bind:value={suche} placeholder={T.suchen} aria-label={T.suchen} data-anfang="filter" />
  <div class="notizen">
    {#each liste.eintraege as n (n.id)}
      <NotizZeile name={n.name} unter={unterzeile(n)} dauer={n.dauer} wann={n.aufgenommen} symbol={notizSymbol(n)} gewaehlt={gewaehlt === n.id} onclick={() => (gewaehlt = n.id)} ondblclick={() => antwort(n)} />
    {:else}
      <p class="leer">{liste.fehler || (!liste.geladen ? T.laedt : suche.trim() ? T.keineTreffer : T.leer)}</p>
    {/each}
    <div use:amEnde={() => void liste.mehr()}></div>
  </div>
  {#snippet fuss()}
    <button class="kt-knopf" onclick={() => antwort(null)}>{T.abbrechen}</button>
    <button class="kt-knopf primaer" disabled={!wahl} onclick={() => antwort(wahl)}>{T.einsetzen}</button>
  {/snippet}
</Dialog>

<style>
  .filter { margin-bottom: var(--kt-abstand-2); }
  .notizen { height: 50vh; overflow-y: auto; }
  .leer { margin: 0; padding: var(--kt-abstand-3) var(--kt-abstand-2); color: var(--kt-text-gedimmt); }
</style>
