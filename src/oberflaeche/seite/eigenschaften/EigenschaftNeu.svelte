<!--
  Neue Eigenschaft: Name, Art und Wert in einem Formular wie in den Einstellungen. Enter fügt hinzu, Esc
  bricht ab. Was nicht geht (Name leer, schon vorhanden, Titel, Symbol oder Schlagwörter, ungültiger Wert), steht
  unter den Feldern; das betroffene Feld bekommt den Fokus. Ein neues Datum beginnt mit heute.
  Vor jedem Wechsel der Seite oder Ansicht gilt ein angefangenes Formular wie Enter: Geht es, kommt die
  Eigenschaft dazu, sonst steht der Grund unter den Feldern, der Wechsel bleibt aus, und erst er holt den Fokus ins
  Formular. Ein leeres Formular hält nichts auf, "Abbrechen" verwirft. Den Stand hält die Karte (`stand`), damit er das
  Neuladen übersteht.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { tastatur, type Tastaturart } from '../../../kern/tastaturart';
  import { T } from '../../../texte/huelle';
  import { datumGueltig, type Wert, type WertArt } from '../../../markdown/eigenschaften';
  import { ARTEN, datumHeute, eingabeFehlerText, nameFehler, neuAngefangen, wertAusEingabe, type NeuStand } from '../../logik/eigenschaften';
  import { vorVerlassenAnmelden } from '../../dienste/verlassen';

  let {
    vorhanden,
    stand = $bindable(),
    fokus = true,
    rahmen = $bindable(),
    onhinzu,
    onschliessen,
  }: {
    vorhanden: readonly string[];
    /** Name, Art und Eingabe für den Wert (gehört der Karte). */
    stand: NeuStand;
    /** Beim Öffnen in den Namen (nach dem Neuladen nur, wenn das Formular den Fokus hatte). */
    fokus?: boolean;
    rahmen?: HTMLDivElement;
    onhinzu: (name: string, wert: Wert) => void;
    onschliessen: () => void;
  } = $props();

  const TASTATUR: Record<Exclude<WertArt, 'janein' | 'datum'>, Tastaturart> = { text: 'zeile', zahl: 'zahl', liste: 'zeile', link: 'adresse' };

  let fehler = $state<string | null>(null);
  /** Feld, an dem der Fehler liegt. */
  let fehlerFeld: 'name' | 'wert' = 'name';
  let namensFeld: HTMLInputElement;
  let wertFeld = $state<HTMLInputElement | HTMLButtonElement>();

  onMount(() => {
    if (fokus) namensFeld.focus();
    return vorVerlassenAnmelden({
      abschliessen: () => !neuAngefangen(stand) || pruefenUndHinzufuegen(),
      verwerfen: onschliessen,
      fokussieren: fehlerFokussieren,
    });
  });

  function artGewaehlt(neu: WertArt): void {
    if (neu === 'datum' && !datumGueltig(stand.text)) stand.text = datumHeute();
    else if (stand.art === 'datum') stand.text = '';
    stand.art = neu;
    fehler = null;
  }

  /** Fügt hinzu, wenn alles geht; sonst steht der Grund unter den Feldern (false). */
  function pruefenUndHinzufuegen(): boolean {
    const ungueltigerName = nameFehler(stand.name, vorhanden);
    if (ungueltigerName) {
      fehler = eingabeFehlerText(ungueltigerName, stand.name);
      fehlerFeld = 'name';
      return false;
    }
    const wert = wertAusEingabe(stand);
    if ('fehler' in wert) {
      fehler = eingabeFehlerText(wert.fehler, stand.text);
      fehlerFeld = 'wert';
      return false;
    }
    onhinzu(stand.name.trim(), wert);
    return true;
  }

  function fehlerFokussieren(): void {
    (fehlerFeld === 'name' ? namensFeld : wertFeld)?.focus();
  }

  function hinzufuegen(): void {
    if (!pruefenUndHinzufuegen()) fehlerFokussieren();
  }

  function tasten(e: KeyboardEvent): void {
    if (e.key === 'Enter') {
      e.preventDefault();
      hinzufuegen();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onschliessen();
    }
  }

  function escAbbrechen(e: KeyboardEvent): void {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    onschliessen();
  }
</script>

<div class="neu" bind:this={rahmen}>
  <div class="felder">
    <input use:tastatur={'kennung'} bind:this={namensFeld} bind:value={stand.name} class="kt-eingabe name" placeholder={T.eigenschaften.name}
      aria-label={T.eigenschaften.nameBeschriftung} onkeydown={tasten} oninput={() => (fehler = null)} />
    <select class="kt-eingabe art" value={stand.art} aria-label={T.eigenschaften.art} onkeydown={tasten}
      onchange={(e) => artGewaehlt(e.currentTarget.value as WertArt)}>
      {#each ARTEN as a (a)}
        <option value={a}>{T.eigenschaften.arten[a]}</option>
      {/each}
    </select>
    {#if stand.art === 'janein'}
      <button type="button" class="kt-knopf schalter" bind:this={wertFeld} role="switch" aria-checked={stand.an} aria-label={T.eigenschaften.wert}
        onkeydown={escAbbrechen} onclick={() => (stand.an = !stand.an)}>
        <i class={stand.an ? 'fa-solid fa-square-check' : 'fa-regular fa-square'} aria-hidden="true"></i>{stand.an ? T.eigenschaften.ja : T.eigenschaften.nein}
      </button>
    {:else if stand.art === 'datum'}
      <input use:tastatur={'kennung'} bind:this={wertFeld} bind:value={stand.text} type="date" class="kt-eingabe wert" aria-label={T.eigenschaften.wert}
        onkeydown={tasten} oninput={() => (fehler = null)} />
    {:else}
      <input use:tastatur={TASTATUR[stand.art]} bind:this={wertFeld} bind:value={stand.text} class="kt-eingabe wert"
        placeholder={stand.art === 'liste' ? T.eigenschaften.eintraege : T.eigenschaften.wert} aria-label={T.eigenschaften.wert}
        onkeydown={tasten} oninput={() => (fehler = null)} />
    {/if}
  </div>
  {#if fehler}<p class="fehler" role="alert">{fehler}</p>{/if}
  <div class="aktionen">
    <button class="kt-knopf flach" onkeydown={escAbbrechen} onclick={onschliessen}>{T.eigenschaften.abbrechen}</button>
    <button class="kt-knopf primaer" onkeydown={escAbbrechen} onclick={hinzufuegen}>{T.eigenschaften.hinzufuegen}</button>
  </div>
</div>

<style>
  .neu {
    display: flex;
    flex-direction: column;
    gap: var(--kt-abstand-2);
    padding: var(--kt-abstand-2);
    border-radius: 4px;
    background: var(--kt-flaeche-hover);
  }
  .felder { display: flex; flex-wrap: wrap; gap: var(--kt-abstand-2); }
  .name { flex: 1 1 8rem; width: auto; min-width: 0; }
  .art { flex: 0 1 auto; width: auto; min-width: 0; max-width: 100%; }
  .wert { flex: 2 1 10rem; width: auto; min-width: 0; }
  .schalter { flex: 2 1 10rem; justify-content: flex-start; }
  .schalter > i { color: var(--kt-symbol); }
  .schalter[aria-checked='true'] > i { color: var(--kt-akzent); }
  .fehler { margin: 0; color: var(--kt-gefahr); font-size: 0.85rem; overflow-wrap: anywhere; }
  .aktionen { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--kt-abstand-2); }
</style>
