<!--
  Ordner der Tonnotizen in einem eigenen Fenster: suchen nach Name, Titel und Gesprochenem, sortieren, öffnen,
  anlegen und leere löschen. Mit `antwort` wählt es den Ordner, in den eine Notiz soll.
-->
<script lang="ts">
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { tastatur } from '../../kern/tastaturart';
  import { TEXTE_TON as T } from '../../texte/tonnotizen';
  import { ORDNER_SORTIERUNGEN, ordnerFinden, ordnerMitInhalt, ordnerSortieren } from '../../tonnotizen/modell';
  import Dialog from '../bausteine/Dialog.svelte';
  import { tonnotizenOeffnen } from '../dienste/aktionen';
  import { sitzung } from '../zustand/sitzung.svelte';
  import HalteTaste from './HalteTaste.svelte';
  import { tonnotizen } from './notizen.svelte';
  import { OrdnerSuche } from './ordnerSuche.svelte';

  interface Props {
    onschliessen: () => void;
    /** Ordner der Notiz, die umziehen soll. */
    aktuell?: string;
    antwort?: (ordner: string) => void;
  }
  let { onschliessen, aktuell, antwort }: Props = $props();

  let suche = $state('');
  let neu = $state('');
  const stand = new OrdnerSuche();
  const offen = $derived(sitzung.sonderansicht?.art === 'tonnotizen' ? sitzung.sonderansicht.ordner : undefined);
  const gewaehlt = $derived(antwort ? aktuell : offen);
  /** Zum Umziehen taugt jeder Ordner, zum Öffnen nur einer, der selbst etwas zeigt. */
  const grund = $derived(antwort ? stand.ordner.filter((o) => o.ordner) : ordnerMitInhalt(stand.ordner));
  const gezeigt = $derived(ordnerSortieren(ordnerFinden(grund, suche, stand.treffer), einstellungen.tonOrdner));
  const treffer = $derived(stand.treffer);
  const lose = $derived(stand.alle - stand.ordner.reduce((n, o) => n + (o.ordner ? o.anzahl : 0), 0));

  $effect(() => {
    void tonnotizen.stand;
    const text = suche.trim();
    const uhr = setTimeout(() => void stand.laden(text), text ? 250 : 0);
    return () => clearTimeout(uhr);
  });
  $effect(() => () => stand.abbauen());

  function waehlen(ordner: string | undefined): void {
    if (antwort) return antwort(ordner ?? '');
    // Hat der Ordner Treffer, zeigt die Ansicht gleich diese.
    const darin = ordner === undefined ? !!treffer?.size : !!treffer?.get(ordner);
    onschliessen();
    tonnotizen.suche = darin ? suche.trim() : '';
    void tonnotizenOeffnen({ ordner });
  }
  async function anlegen(): Promise<void> {
    const name = neu.trim();
    if (!name) return;
    if (antwort) return antwort(name);
    if (await tonnotizen.ordnerAnlegen(name)) neu = '';
  }
  async function loeschen(ordner: string): Promise<void> {
    if ((await tonnotizen.ordnerLoeschen(ordner)) && offen === ordner) void tonnotizenOeffnen();
  }
</script>

<Dialog titel={antwort ? T.ordnerWaehlen : T.ordner} {onschliessen} breite="mittel">
  <div class="leiste">
    <input use:tastatur={'suche'} class="kt-eingabe" type="search" bind:value={suche} placeholder={T.ordnerSuchen} aria-label={T.ordnerSuchen} data-anfang="filter" />
    <select class="kt-eingabe" bind:value={einstellungen.tonOrdner} aria-label={T.sortierung}>
      {#each ORDNER_SORTIERUNGEN as s (s)}<option value={s}>{T.sortierungen[s]}</option>{/each}
    </select>
  </div>
  <div class="ordner" class:mitTaste={!antwort}>
    {#if !antwort}
      <div class="zeile"><MenueEintrag symbol="fa-solid fa-microphone" titel={T.alle} zusatz={stand.geladen ? stand.alle : ''} klasse={{ aktiv: false }} onclick={() => waehlen(undefined)} /></div>
    {/if}
    <div class="zeile"><MenueEintrag symbol="fa-solid fa-inbox" titel={T.ohneOrdner} zusatz={treffer?.get('') ? T.treffer(treffer.get('') ?? 0) : stand.geladen ? lose : ''} haken={gewaehlt === ''} aria-pressed={gewaehlt === ''} onclick={() => waehlen('')} /></div>
    {#each gezeigt as o (o.ordner)}
      {@const n = treffer?.get(o.ordner)}
      <div class="zeile">
        <MenueEintrag symbol="fa-solid fa-folder" titel={o.ordner} zusatz={n ? T.treffer(n) : o.anzahl} haken={gewaehlt === o.ordner} aria-pressed={gewaehlt === o.ordner} onclick={() => waehlen(o.ordner)} />
        {#if !antwort && !o.anzahl}
          <HalteTaste klasse="kt-symbolknopf" symbol="fa-solid fa-trash" titel={T.ordnerWeg} folgen={[T.ordnerWegHalten(o.ordner)]} disabled={!tonnotizen.bereit()} onhalten={() => void loeschen(o.ordner)} />
        {/if}
      </div>
    {:else}
      {#if stand.fehler || !stand.geladen || suche.trim()}<p class="leer">{stand.fehler || (stand.geladen ? T.keinOrdner : T.laedt)}</p>{/if}
    {/each}
  </div>
  <form onsubmit={(e) => { e.preventDefault(); void anlegen(); }}>
    <input use:tastatur={'name'} class="kt-eingabe" maxlength="150" bind:value={neu} placeholder={T.neuerOrdner} aria-label={T.ordnerName} />
    <button class="kt-knopf" disabled={!neu.trim() || !tonnotizen.bereit()}>{T.anlegen}</button>
  </form>
</Dialog>

<style>
  .leiste, form { display: flex; gap: var(--kt-abstand-2); }
  .leiste { margin-bottom: var(--kt-abstand-2); }
  form { margin-top: var(--kt-abstand-2); }
  .leiste > *, form > * { min-height: max(var(--kt-knopf), var(--kt-tippziel)); }
  .leiste input, form input { flex: 1 1 0; min-width: 0; }
  .leiste select { flex: 0 1 auto; width: auto; min-width: 0; }
  .ordner { height: 50vh; overflow-y: auto; }
  .zeile { display: flex; align-items: center; gap: var(--kt-abstand-1); }
  .zeile > :global(.kt-menue-eintrag) { flex: 1; min-width: 0; }
  /* Der Platz für den Papierkorb steht in jeder Zeile, so stehen die Zahlen untereinander. */
  .mitTaste .zeile { display: grid; grid-template-columns: minmax(0, 1fr) max(var(--kt-knopf), var(--kt-tippziel)); }
  .zeile :global(.kt-symbolknopf) { width: max(var(--kt-knopf), var(--kt-tippziel)); height: max(var(--kt-knopf), var(--kt-tippziel)); }
  .leer { margin: 0; padding: var(--kt-abstand-3) var(--kt-abstand-2); color: var(--kt-text-gedimmt); }
</style>
