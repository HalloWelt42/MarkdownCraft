<!-- Oberfläche: Arbeitsplatz wählen, Leisten anordnen, Tasten und Schnellmenü einstellen. -->
<script lang="ts">
  import { ARBEITSPLAETZE, istMitgeliefert, SCHNELL_MOEGLICH, TASTENGROESSEN, type Tastengroesse } from '../../../malerei/arbeitsplatz';
  import { M } from '../../../texte/malerei';
  import { Anordnen } from '../anordnen.svelte';
  import { feldUmschalten } from '../befehle';
  import Liste from '../Liste.svelte';
  import { platzName, prozent } from '../namen';
  import Namensfeld from '../Namensfeld.svelte';
  import Regler from '../Regler.svelte';
  import type { Studio } from '../studio.svelte';
  import Umschalter from '../Umschalter.svelte';

  let { studio }: { studio: Studio } = $props();
  // svelte-ignore state_referenced_locally
  const anordnen = new Anordnen(studio.wahl);
  let benennt = $state(false);
  const platz = $derived(anordnen.platz);
  const alle = $derived([...ARBEITSPLAETZE, ...studio.wahl.eigenePlaetze.filter((a) => !istMitgeliefert(a.id))]);
  const TASTEN = Object.keys(TASTENGROESSEN) as Tastengroesse[];
</script>

<div class="mal-inhalt">
  {#if benennt}
    <Namensfeld wert={platzName(platz)} onfertig={(name) => { benennt = false; if (name) anordnen.aendern((a) => ({ ...a, name })); }} />
  {:else}
    <Liste beschriftung={M.platz.wahl} wert={studio.wahl.arbeitsplatz} werte={alle.map((a) => a.id)} name={(id) => platzName(alle.find((a) => a.id === id) ?? platz)} onwahl={(id) => anordnen.waehlen(id)} />
  {/if}
  <div class="mal-zeile">
    <button type="button" class="kt-knopf primaer fuellt" onclick={() => { studio.feld = null; studio.leistenAus = false; studio.anordnen = true; }}><i class="fa-solid fa-puzzle-piece" aria-hidden="true"></i>{M.platz.anordnen}</button>
    <button type="button" class="mal-taste" title={M.duplizieren} aria-label={M.duplizieren} onclick={() => anordnen.verdoppeln(M.platz.eigenerName(platzName(platz)))}><i class="fa-regular fa-clone" aria-hidden="true"></i></button>
    {#if anordnen.eigener}
      <button type="button" class="mal-taste" title={M.umbenennen} aria-label={M.umbenennen} onclick={() => (benennt = true)}><i class="fa-solid fa-pen" aria-hidden="true"></i></button>
      <button type="button" class="mal-taste" title={M.entfernen} aria-label={M.entfernen} onclick={() => anordnen.verwerfen()}><i class="fa-solid fa-trash-can" aria-hidden="true"></i></button>
    {:else}
      <button type="button" class="mal-taste" title={M.platz.zuruecksetzen} aria-label={M.platz.zuruecksetzen} disabled={!anordnen.geaendert} onclick={() => anordnen.verwerfen()}><i class="fa-solid fa-rotate-left" aria-hidden="true"></i></button>
    {/if}
  </div>
  <Liste beschriftung={M.platz.tasten} wert={platz.tasten} werte={TASTEN} name={(t) => M.tasten[t]} onwahl={(tasten) => anordnen.aendern((a) => ({ ...a, tasten }))} />
  <Regler beschriftung={M.platz.deckkraft} wert={platz.deckkraft} min={0.3} max={1} anzeige={prozent(platz.deckkraft)} onwert={(deckkraft) => anordnen.aendern((a) => ({ ...a, deckkraft }))} />
  <Umschalter an={platz.ausblenden} beschriftung={M.platz.ausblenden} onwechsel={(ausblenden) => anordnen.aendern((a) => ({ ...a, ausblenden }))} />
  <h3 class="mal-abschnitt">{M.platz.schnell}</h3>
  <div class="schnell">
    {#each studio.wahl.schnell as id, i (i)}
      <Liste ohneText beschriftung={M.platz.platzNr(i + 1)} wert={id} werte={SCHNELL_MOEGLICH} name={(x) => M.bausteine[x]} onwahl={(neu) => (studio.wahl.schnell[i] = neu)} />
    {/each}
  </div>
  <div class="mal-wahl">
    {#each ['blatt', 'finger', 'ausgeben'] as const as f (f)}<button type="button" onclick={() => feldUmschalten(studio, f)}>{M.felder[f]}</button>{/each}
  </div>
</div>

<style>
  .schnell { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; }
  .kt-knopf { justify-content: center; }
</style>
