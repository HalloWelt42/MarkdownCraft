<!--
  Stimme zum Vorlesen einer Tonnotiz: Suche, Reiter Alle, Privat, Fremd und Katalog, je Stimme Anhören.
  Die Wahl ist dieselbe wie in den Einstellungen und in der Vorleseleiste.
-->
<script lang="ts">
  import { anbindungen, type StimmBereich, type Stimme } from '../../kern/anbindungen.svelte';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { tastatur } from '../../kern/tastaturart';
  import { T as H } from '../../texte/huelle';
  import { TEXTE_TON as T } from '../../texte/tonnotizen';
  import Schwebend from '../bausteine/Schwebend.svelte';
  import { sprachdienst } from '../dienste/sprachdienst.svelte';
  import { melden } from '../zustand/meldungen.svelte';

  let { anker, onschliessen }: { anker: HTMLElement | null; onschliessen: () => void } = $props();

  type Reiter = 'alle' | StimmBereich;
  const NAMEN: Record<Reiter, string> = { alle: T.bereichAlle, privat: T.bereichPrivat, fremd: T.bereichFremd, katalog: T.bereichKatalog };
  let reiter = $state<Reiter>('alle');
  let suche = $state('');
  let probe = $state<string | null>(null);
  let ton: HTMLAudioElement | null = null;
  let abbruch: AbortController | null = null;

  const gruppen = $derived(sprachdienst.stimmGruppen());
  const stimmen = $derived([...gruppen.eigene, ...gruppen.fremd, ...gruppen.eingebaut]);
  const gewaehlt = $derived(sprachdienst.standardStimme());
  const sichtbar = $derived(stimmen.filter((s) => (reiter === 'alle' || s.bereich === reiter) && sprachdienst.stimmeName(s.id).toLocaleLowerCase().includes(suche.trim().toLocaleLowerCase())));

  $effect(() => {
    void sprachdienst.listenHolen();
    return still;
  });

  function still(): void {
    abbruch?.abort();
    ton?.pause();
    if (ton) URL.revokeObjectURL(ton.src);
    ton = null;
    probe = null;
  }

  async function anhoeren(s: Stimme): Promise<void> {
    const war = probe;
    still();
    if (war === s.id) return;
    probe = s.id;
    const auftrag = (abbruch = new AbortController());
    try {
      const blob = await anbindungen.stimmProbe({ text: T.probe, stimme: s.id, tempo: einstellungen.sprachdienste.tempo }, H.sprachdienst.vorlesenFehler, auftrag.signal);
      if (auftrag.signal.aborted) return;
      ton = new Audio(URL.createObjectURL(blob));
      ton.onended = still;
      await ton.play();
    } catch (fehler) {
      if (auftrag.signal.aborted) return;
      still();
      melden(fehler instanceof Error ? fehler.message : String(fehler), 'fehler');
    }
  }

  function waehlen(s: Stimme): void {
    einstellungen.sprachdienste.stimme = s.id;
    onschliessen();
  }
</script>

<Schwebend {anker} {onschliessen} art="popover" lage="unten-rechts" beschriftung={T.stimme} klasse="kt-stimmwahl">
  <input use:tastatur={'suche'} class="kt-eingabe" type="search" bind:value={suche} placeholder={T.stimmeSuchen} aria-label={T.stimmeSuchen} />
  <div class="reiter" role="group" aria-label={T.stimme}>
    {#each Object.keys(NAMEN) as Reiter[] as r (r)}
      <button type="button" class:an={reiter === r} aria-pressed={reiter === r} onclick={() => (reiter = r)}>{NAMEN[r]}</button>
    {/each}
  </div>
  <div class="stimmen">
    {#each sichtbar as s (s.id)}
      {@const name = sprachdienst.stimmeName(s.id)}
      <div class="stimme" class:an={s.id === gewaehlt}>
        <button type="button" class="kt-symbolknopf" title={T.stimmeAnhoeren(name)} aria-label={T.stimmeAnhoeren(name)} onclick={() => void anhoeren(s)}>
          <i class={probe === s.id ? 'fa-solid fa-stop' : 'fa-solid fa-play'} aria-hidden="true"></i>
        </button>
        <button type="button" class="wahl" aria-pressed={s.id === gewaehlt} onclick={() => waehlen(s)}>
          <span class="name">{name}</span><span class="art">{NAMEN[s.bereich]}</span><i class={['haken', s.id === gewaehlt && 'fa-solid fa-check']} aria-hidden="true"></i>
        </button>
      </div>
    {:else}
      <p class="leer">{sprachdienst.stimmen ? sprachdienst.listenFehler || T.keineTreffer : T.laedt}</p>
    {/each}
  </div>
</Schwebend>

<style>
  :global(.kt-stimmwahl) { display: flex; flex-direction: column; gap: var(--kt-abstand-2); width: min(20rem, calc(100vw - 1rem)); max-width: none; padding: var(--kt-abstand-2); }
  .reiter { display: flex; flex: none; border-radius: 4px; background: var(--kt-flaeche-code); }
  .reiter button { flex: 1; min-width: 0; min-height: max(2rem, var(--kt-tippziel)); padding: 0; border: 0; border-radius: 4px; background: transparent; font-size: 0.85rem; }
  .reiter button:hover, .reiter button:focus-visible { background: var(--kt-flaeche-hover); }
  .reiter button.an { background: var(--kt-akzent-flaeche); font-weight: 600; }
  .stimmen { flex: 1; height: 18rem; min-height: 6rem; overflow-y: auto; }
  .stimme { display: flex; align-items: center; border-radius: 4px; }
  .stimme:hover { background: var(--kt-flaeche-hover); }
  .stimme.an { background: var(--kt-flaeche-aktiv); }
  .stimme > .kt-symbolknopf { width: max(var(--kt-knopf), var(--kt-tippziel)); height: max(var(--kt-knopf), var(--kt-tippziel)); }
  .wahl { display: flex; align-items: center; gap: var(--kt-abstand-2); flex: 1; min-width: 0; min-height: max(2.25rem, var(--kt-tippziel)); padding: 0 var(--kt-abstand-2) 0 0; border: 0; background: transparent; text-align: left; }
  .name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .art { color: var(--kt-text-gedimmt); font-size: 0.8rem; }
  .haken { width: 1rem; color: var(--kt-akzent); }
  .leer { padding: var(--kt-abstand-2); color: var(--kt-text-gedimmt); }
</style>
