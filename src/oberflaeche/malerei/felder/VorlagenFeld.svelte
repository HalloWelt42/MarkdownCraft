<!-- Vorlagen: fertige Teilfiguren merken und in jedes Bild einsetzen. -->
<script lang="ts">
  import { tastatur } from '../../../kern/tastaturart';
  import { onMount } from 'svelte';
  import type { AblageFehler } from '../../../ablage/schnittstelle';
  import { M } from '../../../texte/malerei';
  import { fehlerText } from '../../logik/fehler';
  import { melden } from '../../zustand/meldungen.svelte';
  import Namensfeld from '../Namensfeld.svelte';
  import type { Studio } from '../studio.svelte';
  import type { VorlagenEintrag } from '../vorlagen.svelte';

  let { studio }: { studio: Studio } = $props();
  const T = M.vorlagen;
  const v = $derived(studio.vorlagen);
  /** Ab so vielen lohnt sich das Suchen. */
  const SUCHE_AB = 9;
  let ordnen = $state(false);
  let benannt = $state<string | null>(null);
  let suche = $state('');
  let laeuft = $state(false);
  const gezeigt = $derived(v.liste.filter((e) => e.vorlage.name.toLowerCase().includes(suche.trim().toLowerCase())));

  onMount(() => void v.laden());

  const pruefen = (f: AblageFehler | null, was: 'speichern' | 'loeschen'): void => {
    if (f) melden(fehlerText(f, was), 'fehler');
  };
  async function merken(): Promise<void> {
    laeuft = true;
    const neu = await studio.alsVorlage(T.name(v.liste.length + 1));
    if (!neu) melden(M.meldung.ebeneLeer(studio.aktive.name), 'info');
    else {
      pruefen(await v.dazu(neu), 'speichern');
      suche = '';
      benannt = v.liste.find((e) => e.vorlage === neu)?.pfad ?? null;
    }
    laeuft = false;
  }
  async function einsetzen(e: VorlagenEintrag): Promise<void> {
    if (!(await studio.vorlageEinsetzen(e.vorlage))) melden(M.meldung.beigabenFehler, 'fehler');
  }
  async function entfernen(e: VorlagenEintrag): Promise<void> {
    const f = await v.entfernen(e);
    pruefen(f, 'loeschen');
    if (!f) melden(T.entfernt(e.vorlage.name), 'info', { titel: M.bausteine.zurueck, ausfuehren: () => void v.zurueckholen(e).then((x) => pruefen(x, 'speichern')) });
  }
  async function umbenennen(e: VorlagenEintrag, name: string | null): Promise<void> {
    benannt = null;
    if (name && name !== e.vorlage.name) pruefen(await v.umbenennen(e, name), 'speichern');
  }
</script>

<div class="mal-inhalt">
  <div class="mal-zeile">
    <button type="button" class="kt-knopf fuellt" disabled={laeuft} onclick={merken}><i class="fa-solid fa-plus" aria-hidden="true"></i>{studio.konstruktion.aktiv && studio.konstruktion.gewaehlt.length || studio.hatAuswahl ? T.ausAuswahl : T.ausEbene}</button>
    <button type="button" class="mal-taste" class:an={ordnen} title={T.ordnen} aria-label={T.ordnen} aria-pressed={ordnen} disabled={!v.liste.length} onclick={() => (ordnen = !ordnen)}><i class="fa-solid fa-pen" aria-hidden="true"></i></button>
  </div>
  {#if v.liste.length >= SUCHE_AB}<input use:tastatur={'suche'} class="mal-eingabe" type="search" placeholder={T.suchen} aria-label={T.suchen} bind:value={suche} />{/if}
  <div class="liste">
    {#each gezeigt as e (e.pfad)}
      <div class="vorlage">
        <button type="button" class="bild" title="{T.einsetzen}: {e.vorlage.name}" aria-label="{T.einsetzen}: {e.vorlage.name}" onclick={() => einsetzen(e)}><img src={e.bild} alt="" /></button>
        {#if benannt === e.pfad}<Namensfeld wert={e.vorlage.name} onfertig={(name) => umbenennen(e, name)} />
        {:else if ordnen}
          <div class="ordnen">
            <button type="button" class="name" title={T.umbenennen} onclick={() => (benannt = e.pfad)}>{e.vorlage.name}</button>
            <button type="button" class="mal-taste weg" title={M.entfernen} aria-label="{M.entfernen}: {e.vorlage.name}" onclick={() => entfernen(e)}><i class="fa-solid fa-trash-can" aria-hidden="true"></i></button>
          </div>
        {:else}<span class="mal-name">{e.vorlage.name}</span>{/if}
      </div>
    {/each}
  </div>
  {#if v.geladen && !v.liste.length}<p class="mal-hinweis">{T.leer}</p>{/if}
</div>

<style>
  .kt-knopf { justify-content: center; }
  .liste { display: grid; grid-template-columns: repeat(auto-fill, minmax(76px, 1fr)); gap: 6px; }
  .vorlage { position: relative; display: flex; flex-direction: column; gap: 2px; min-width: 0; font-size: 0.8rem; }
  .vorlage > .mal-name, .ordnen { min-height: max(28px, var(--kt-tippziel)); }
  .vorlage > .mal-name { display: block; line-height: max(28px, var(--kt-tippziel)); text-align: center; }
  .bild { display: block; aspect-ratio: 1; padding: 5px; border: 0; border-radius: 5px; background: #fff; }
  .bild:hover, .bild:focus-visible { background: #e6ecf5; }
  img { display: block; width: 100%; height: 100%; object-fit: contain; }
  .ordnen { display: flex; align-items: center; --mal-taste: max(28px, var(--kt-tippziel)); }
  .weg { position: absolute; top: 0; right: 0; background: var(--kt-flaeche-schwebend); }
  .name { flex: 1 1 0; min-width: 0; min-height: 28px; padding: 0 2px; border: 0; border-radius: 4px; background: transparent; color: var(--kt-text); font-size: inherit; text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .name:hover, .name:focus-visible { background: var(--kt-flaeche-hover); }
</style>
