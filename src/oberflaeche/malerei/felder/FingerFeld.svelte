<!-- Finger und Gesten: Was ein Finger tut, ist eine bewusste Wahl und vom Stift getrennt. -->
<script lang="ts">
  import { SCHNELL_MOEGLICH } from '../../../malerei/arbeitsplatz';
  import { FINGER_ROLLEN, fingerArbeitet } from '../../../malerei/eingabe/gesten';
  import { KATALOG, pinselFinden } from '../../../malerei/pinsel/katalog';
  import type { Pinsel } from '../../../malerei/pinsel/modell';
  import { GESTEN, RAD_ARTEN, type GestenZiel } from '../../../malerei/wahl';
  import { M } from '../../../texte/malerei';
  import Liste from '../Liste.svelte';
  import { FINGER_SYMBOL, pinselName, prozent } from '../namen';
  import Probe from '../Probe.svelte';
  import Regler from '../Regler.svelte';
  import type { Studio } from '../studio.svelte';
  import Umschalter from '../Umschalter.svelte';

  let { studio }: { studio: Studio } = $props();
  const f = $derived(studio.wahl.finger);
  const MAUS_WEGE = ['rechts', 'mitte', 'umschalt', 'alt', 'altRad'] as const;
  const ZIELE: GestenZiel[] = ['nichts', 'schnellmenue', ...SCHNELL_MOEGLICH];
  const zielName = (z: GestenZiel): string => (z === 'nichts' ? M.finger.nichts : M.bausteine[z]);

  /** Pinsel, die zur Rolle passen: Verwischen nur mit wischenden, Radieren nur mit radierenden. */
  const passend = $derived.by((): Pinsel[] => {
    const alle = [...KATALOG, ...studio.wahl.eigenePinsel.filter((p) => p.familie === 'eigene')];
    if (f.rolle === 'wischen') return alle.filter((p) => ['schmieren', 'abstumpfen', 'weich', 'verfluessigen'].includes(p.wirkung));
    if (f.rolle === 'radieren') return alle.filter((p) => p.wirkung === 'radieren');
    return alle.filter((p) => p.wirkung === 'farbe' || p.wirkung === 'nass');
  });
  const rolle = $derived(f.rolle === 'malen' || f.rolle === 'radieren' ? f.rolle : 'wischen');
</script>

{#snippet maus()}
  <h3 class="mal-abschnitt">{M.maus.titel}</h3>
  <Liste beschriftung={M.maus.rad} wert={studio.wahl.maus.rad} werte={RAD_ARTEN} name={(r) => M.maus.raeder[r]} onwahl={(r) => (studio.wahl.maus.rad = r)} />
  <Umschalter an={studio.wahl.maus.druck} beschriftung={M.maus.druck} onwechsel={(an) => (studio.wahl.maus.druck = an)} />
  <dl class="wege">
    {#each MAUS_WEGE as w (w)}<dt>{M.maus.wege[w].womit}</dt><dd>{M.maus.wege[w].was}</dd>{/each}
  </dl>
{/snippet}

<div class="mal-inhalt">
  {#if studio.mitMaus}{@render maus()}{/if}
  <h3 class="mal-abschnitt">{M.finger.rolle}</h3>
  <div class="rollen">
    {#each FINGER_ROLLEN as r (r)}
      <button type="button" class:an={f.rolle === r} aria-pressed={f.rolle === r} onclick={() => (studio.wahl.finger.rolle = r)}><i class={FINGER_SYMBOL[r]} aria-hidden="true"></i><span>{M.fingerRollen[r]}</span></button>
    {/each}
  </div>
  {#if fingerArbeitet(f.rolle)}
    <Liste beschriftung={M.finger.pinsel} wert={f[rolle]} werte={passend.map((p) => p.id)} name={(id) => pinselName(pinselFinden(id, studio.wahl.eigenePinsel) ?? { id })} onwahl={(id) => (studio.wahl.finger[rolle] = id)} />
    <Probe {studio} pinsel={studio.fingerPinsel().pinsel} hoehe={34} />
    <Regler beschriftung={M.finger.groesse} gekruemmt wert={f.groesse} min={1} max={600} schritt={1} anzeige={String(f.groesse)} onwert={(w) => (studio.wahl.finger.groesse = w)} />
    <Regler beschriftung={M.finger.staerke} wert={f.staerke} min={0.01} max={1} anzeige={prozent(f.staerke)} onwert={(w) => (studio.wahl.finger.staerke = w)} />
    {#if f.rolle === 'wischen'}<Umschalter an={f.unten} beschriftung={M.finger.unten} onwechsel={(an) => (studio.wahl.finger.unten = an)} />{/if}
  {/if}
  <p class="mal-hinweis">{M.finger.zwei}</p>
  <h3 class="mal-abschnitt">{M.finger.gesten}</h3>
  {#each GESTEN as g (g)}
    <!-- Langes Halten gehört dem Strich, solange der Finger auf dem Bild arbeitet. -->
    <Liste beschriftung={M.gesten[g]} wert={studio.wahl.gesten[g]} werte={ZIELE} name={zielName} gesperrt={g === 'lang' && f.rolle !== 'bewegen' && f.rolle !== 'aus'} onwahl={(z) => (studio.wahl.gesten[g] = z)} />
  {/each}
  <Umschalter an={studio.wahl.doppelTippen} beschriftung={M.finger.doppelTippen} onwechsel={(an) => (studio.wahl.doppelTippen = an)} />
  <Umschalter an={studio.wahl.drehen} beschriftung={M.finger.drehen} onwechsel={(an) => (studio.wahl.drehen = an)} />
  <Umschalter an={studio.wahl.formHalten} beschriftung={M.bausteine.formHalten} onwechsel={(an) => (studio.wahl.formHalten = an)} />
  <Regler beschriftung={M.finger.druck} wert={studio.wahl.druck} min={0.3} max={3} schritt={0.05} anzeige={studio.wahl.druck.toFixed(2).replace('.', ',')} onwert={(w) => (studio.wahl.druck = w)} />
  <p class="mal-hinweis">{M.finger.druckHinweis}</p>
  {#if !studio.mitMaus}{@render maus()}{/if}
</div>

<style>
  .rollen { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; }
  .rollen button { display: flex; align-items: center; gap: 8px; min-width: 0; min-height: max(28px, var(--kt-tippziel)); padding: 4px 8px; border: 0; border-radius: 5px; background: var(--kt-flaeche-hover); color: var(--kt-text); font-size: 0.82rem; text-align: left; }
  .rollen button:hover, .rollen button:focus-visible { background: var(--kt-flaeche-aktiv); }
  .rollen button.an { background: var(--kt-akzent); color: var(--kt-akzent-text); }
  .rollen i { width: 16px; text-align: center; flex: none; }
  .wege { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 4px 12px; margin: 0; font-size: 0.82rem; }
  .wege dt { color: var(--kt-text-gedimmt); }
  .wege dd { margin: 0; }
</style>
