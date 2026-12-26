<!-- Alle Bausteine beim Anordnen: antippen legt in die gewählte Leiste, ziehen genau an die Stelle. -->
<script lang="ts">
  import { meldungenAusweichen, RAHMEN_UNTEN } from '../bausteine/schicht.svelte';
  import { BAUSTEIN_GRUPPEN, BAUSTEIN_IDS, BAUSTEINE, entfernbar, mehrfach, ZONEN } from '../../malerei/arbeitsplatz';
  import { M } from '../../texte/malerei';
  import type { Anordnen } from './anordnen.svelte';
  import { angeboten } from './befehle';
  import type { Studio } from './studio.svelte';

  let { studio, anordnen }: { studio: Studio; anordnen: Anordnen } = $props();
  const g = $derived(anordnen.gewaehlt);
  const id = $derived(g ? anordnen.platz.zonen[g.zone][g.index] : undefined);
</script>

<div class="vorrat mal-flaeche" use:meldungenAusweichen={{ unten: RAHMEN_UNTEN }} role="dialog" aria-label={M.platz.vorrat}>
  <div class="mal-zeile kopf">
    <strong class="fuellt">{M.platz.vorrat}</strong>
    {#if anordnen.geaendert}<button type="button" class="kt-knopf" onclick={() => anordnen.verwerfen()}>{M.zuruecksetzen}</button>{/if}
    <button type="button" class="kt-knopf primaer" onclick={() => { anordnen.gewaehlt = null; studio.anordnen = false; }}>{M.platz.fertig}</button>
  </div>
  {#if g && id}
    <div class="mal-zeile gewaehlt">
      <i class={BAUSTEINE[id].symbol} aria-hidden="true"></i><span class="fuellt mal-name">{M.bausteine[id]}</span>
      <button type="button" class="mal-taste" title={M.platz.links} aria-label={M.platz.links} disabled={g.index === 0} onclick={() => anordnen.ruecken(-1)}><i class="fa-solid fa-arrow-left" aria-hidden="true"></i></button>
      <button type="button" class="mal-taste" title={M.platz.rechts} aria-label={M.platz.rechts} disabled={g.index >= anordnen.platz.zonen[g.zone].length - 1} onclick={() => anordnen.ruecken(1)}><i class="fa-solid fa-arrow-right" aria-hidden="true"></i></button>
      <button type="button" class="mal-taste" title={M.entfernen} aria-label={M.entfernen} disabled={!entfernbar(id)} onclick={() => anordnen.entfernen()}><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
    </div>
  {:else}
    <p class="mal-hinweis">{M.platz.vorratHinweis}</p>
  {/if}
  <div class="mal-wahl" role="group" aria-label={g ? M.platz.nach : M.platz.ziel}>
    {#each ZONEN as z (z)}
      <button type="button" class:an={(g ? g.zone : anordnen.zone) === z} aria-pressed={(g ? g.zone : anordnen.zone) === z} onclick={() => { anordnen.inZone(z); anordnen.zone = z; }}>{M.zonen[z]}</button>
    {/each}
  </div>
  <div class="gruppen">
    {#each BAUSTEIN_GRUPPEN as gruppe (gruppe)}
      <h3 class="mal-abschnitt">{M.bausteinGruppen[gruppe]}</h3>
      <div class="teile">
        {#each BAUSTEIN_IDS.filter((x) => BAUSTEINE[x].gruppe === gruppe && angeboten(x)) as x (x)}
          <button type="button" class="teil" class:da={!mehrfach(x) && !!anordnen.ort(x)} onpointerdown={(e) => anordnen.fassen(e, x)}
            onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); anordnen.dazu(x); } }}>
            <i class={BAUSTEINE[x].symbol} aria-hidden="true"></i><span class="mal-name">{M.bausteine[x]}</span>
          </button>
        {/each}
      </div>
    {/each}
  </div>
</div>
{#if anordnen.gezogen}
  <div class="gezogen mal-flaeche" style:left="{anordnen.gezogen.x}px" style:top="{anordnen.gezogen.y}px"><i class={BAUSTEINE[anordnen.gezogen.id].symbol} aria-hidden="true"></i></div>
{/if}

<style>
  .vorrat { position: absolute; z-index: 5; left: 50%; top: 50%; transform: translate(-50%, -50%); display: flex; flex-direction: column; gap: 8px; width: min(520px, calc(100% - 140px)); min-width: min(260px, calc(100% - 16px)); max-height: calc(100% - var(--mal-oben, 60px) - var(--mal-unten, 60px) - 32px - 2 * var(--kt-meldungen-frei, 0px)); padding: 10px; }
  .kopf { flex-wrap: wrap; }
  .gewaehlt { min-height: 34px; }
  .gruppen { overflow: hidden auto; min-height: 0; touch-action: pan-y; }
  .teile { display: grid; grid-template-columns: repeat(auto-fill, minmax(138px, 1fr)); gap: 3px; }
  .teil { display: flex; align-items: center; gap: 8px; min-width: 0; min-height: max(28px, var(--kt-tippziel)); padding: 0 8px; border: 0; border-radius: 5px; background: var(--kt-flaeche-hover); color: var(--kt-text); font-size: 0.83rem; text-align: left; touch-action: pan-y; cursor: grab; }
  .teil:hover, .teil:focus-visible { background: var(--kt-flaeche-aktiv); }
  .teil i { width: 18px; text-align: center; color: var(--kt-symbol); }
  /* Steht schon in einer Leiste: Ziehen oder Tippen setzt ihn um. */
  .teil.da { background: transparent; color: var(--kt-text-gedimmt); }
  .gezogen { position: fixed; z-index: 90; width: 48px; height: 48px; margin: -58px 0 0 -24px; display: flex; align-items: center; justify-content: center; pointer-events: none; font-size: 1.1rem; }
</style>
