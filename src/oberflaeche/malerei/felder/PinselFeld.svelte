<!-- Pinsel wählen: Familien, echte Vorschaustriche, Lieblinge. Gilt für das gewählte Werkzeug des Stifts. -->
<script lang="ts">
  import { KATALOG, pinselFinden } from '../../../malerei/pinsel/katalog';
  import { FAMILIEN, type Familie, type Pinsel } from '../../../malerei/pinsel/modell';
  import { pinselAusDatei } from '../../../malerei/format/pinseldatei';
  import { EIGENE_SPITZE } from '../../../malerei/pinsel/spitze';
  import { HOECHSTENS } from '../../../malerei/wahl';
  import { M } from '../../../texte/malerei';
  import { melden } from '../../zustand/meldungen.svelte';
  import { feldUmschalten } from '../befehle';
  import { pinselName, prozent } from '../namen';
  import Probe from '../Probe.svelte';
  import Regler from '../Regler.svelte';
  import type { Studio } from '../studio.svelte';

  let { studio }: { studio: Studio } = $props();

  const aktuell = $derived(studio.aktuell);
  // svelte-ignore state_referenced_locally
  let familie = $state<Familie>(studio.wahl.eigenePinsel.some((p) => p.id === aktuell.pinsel.id && p.familie === 'eigene') ? 'eigene' : aktuell.pinsel.familie);
  const liste = $derived.by((): Pinsel[] => {
    if (familie === 'eigene') return studio.wahl.eigenePinsel.filter((p) => p.familie === 'eigene');
    return KATALOG.filter((p) => p.familie === familie).map((p) => pinselFinden(p.id, studio.wahl.eigenePinsel) ?? p);
  });

  let wahl = $state<HTMLInputElement>();
  async function laden(datei: File | undefined): Promise<void> {
    if (!datei) return;
    const p = datei.size < 1_000_000 ? pinselAusDatei(await datei.text()) : null;
    const eigene = studio.wahl.eigenePinsel;
    if (!p) melden(M.pinsel.keinPinsel(datei.name), 'fehler');
    else if (eigene.length >= HOECHSTENS.pinsel || (p.bild && eigene.filter((x) => x.bild).length >= EIGENE_SPITZE.hoechstens)) melden(M.pinsel.voll, 'fehler');
    else {
      studio.wahl.eigenePinsel.push(p);
      studio.pinselWaehlen(p.id);
      familie = 'eigene';
    }
  }
  function liebling(id: string): void {
    const l = studio.wahl.lieblinge;
    studio.wahl.lieblinge = l.includes(id) ? l.filter((x) => x !== id) : [...l, id];
  }
</script>

<div class="mal-inhalt">
  <Regler beschriftung={M.bausteine.groesse} gekruemmt wert={aktuell.groesse} min={1} max={600} schritt={1} anzeige={String(aktuell.groesse)} onwert={(groesse) => studio.pinselStand({ groesse })} />
  <Regler beschriftung={M.bausteine.deckkraft} wert={aktuell.deckkraft} min={0.01} max={1} anzeige={prozent(aktuell.deckkraft)} onwert={(deckkraft) => studio.pinselStand({ deckkraft })} />
  <div class="zwei">
    <div class="familien" role="tablist" aria-orientation="vertical">
      {#each FAMILIEN as f (f)}
        <button type="button" role="tab" aria-selected={familie === f} class:an={familie === f} onclick={() => (familie = f)}>{M.familien[f]}</button>
      {/each}
    </div>
    <div class="liste">
      {#each liste as p (p.id)}
        {@const lieb = studio.wahl.lieblinge.includes(p.id)}
        <div class="zeile" class:an={aktuell.pinsel.id === p.id}>
          <button type="button" class="waehlen" aria-pressed={aktuell.pinsel.id === p.id} onclick={() => studio.pinselWaehlen(p.id)}>
            <span class="mal-name">{pinselName(p)}</span>
            <Probe {studio} pinsel={p} />
          </button>
          <button type="button" class="stern" class:lieb title={lieb ? M.pinsel.keinLiebling : M.pinsel.liebling} aria-label={lieb ? M.pinsel.keinLiebling : M.pinsel.liebling} aria-pressed={lieb} onclick={() => liebling(p.id)}><i class="{lieb ? 'fa-solid' : 'fa-regular'} fa-star" aria-hidden="true"></i></button>
        </div>
      {:else}
        <p class="mal-hinweis">{M.pinsel.keineEigenen}</p>
      {/each}
    </div>
  </div>
  <div class="mal-zeile">
    <button type="button" class="kt-knopf fuellt" onclick={() => feldUmschalten(studio, 'studio')}><i class="fa-solid fa-sliders" aria-hidden="true"></i>{M.pinsel.bearbeiten}</button>
    <button type="button" class="mal-taste" title={M.pinsel.laden} aria-label={M.pinsel.laden} onclick={() => wahl?.click()}><i class="fa-solid fa-file-import" aria-hidden="true"></i></button>
  </div>
  <input bind:this={wahl} type="file" hidden onchange={(e) => { void laden(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
</div>

<style>
  .zwei { display: grid; grid-template-columns: 112px minmax(0, 1fr); gap: 8px; min-height: 0; }
  .familien { display: flex; flex-direction: column; gap: 2px; }
  .familien button { min-height: max(28px, var(--kt-tippziel)); padding: 0 8px; border: 0; border-radius: 5px; background: transparent; color: var(--kt-text); text-align: left; font-size: 0.83rem; white-space: nowrap; }
  .familien button:hover, .familien button:focus-visible { background: var(--kt-flaeche-hover); }
  .familien button.an { background: var(--kt-akzent-flaeche); color: var(--kt-akzent); }
  .liste { display: flex; flex-direction: column; gap: 3px; max-height: 452px; overflow: hidden auto; overscroll-behavior: contain; }
  .zeile { position: relative; flex: none; border-radius: 6px; background: var(--kt-flaeche-hover); }
  .zeile.an { background: var(--kt-akzent-flaeche); }
  .waehlen { display: block; width: 100%; padding: 5px 8px 2px; border: 0; border-radius: 6px; background: transparent; color: var(--kt-text); text-align: left; font-size: 0.8rem; }
  .waehlen:hover, .waehlen:focus-visible { background: color-mix(in srgb, var(--kt-text) 6%, transparent); }
  .waehlen .mal-name { display: block; padding-right: 28px; }
  .stern { position: absolute; right: 0; top: 0; width: 34px; height: 30px; padding: 0; border: 0; background: transparent; color: var(--kt-text-gedimmt); font-size: 0.8rem; }
  .stern.lieb { color: #d99a16; }
  .stern:hover, .stern:focus-visible { color: var(--kt-text); }
</style>
