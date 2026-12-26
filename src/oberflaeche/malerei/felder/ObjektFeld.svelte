<!-- Objekt: Aussehen, Maße und Anordnung der Auswahl; ohne Auswahl gilt es für neue Objekte. Darunter Einrasten und Einheit. -->
<script lang="ts">
  import { LAENGEN_SCHRITTE, WINKEL_SCHRITTE } from '../../../malerei/konstruktion/einrasten';
  import { blaetter, istFuellbar } from '../../../malerei/konstruktion/geometrie';
  import { AUSRICHTUNGEN, EINHEITEN, einheitWechseln, STELLEN, type Ausrichtung } from '../../../malerei/konstruktion/masse';
  import { ECKEN, GRENZEN, KAPPEN, PFEILE, STRICHARTEN } from '../../../malerei/konstruktion/modell';
  import { zahl } from '../../../sprachen/format';
  import { M } from '../../../texte/malerei';
  import Liste from '../Liste.svelte';
  import Masse from '../Masse.svelte';
  import { laengeText, prozent } from '../namen';
  import Regler from '../Regler.svelte';
  import type { Studio } from '../studio.svelte';
  import Umschalter from '../Umschalter.svelte';
  import Zahlfeld from '../Zahlfeld.svelte';

  let { studio }: { studio: Studio } = $props();
  const T = M.konstruktion;
  const k = $derived(studio.konstruktion);
  const w = $derived(k.wahl);
  const teile = $derived(blaetter(k.auswahl));
  const da = $derived(k.auswahl.length > 0);
  const erstes = $derived(teile[0]);
  const geschlossen = $derived(k.auswahl.some((o) => o.art === 'gruppe' || o.art === 'flaeche' || istFuellbar(o)));
  const pfad = $derived(teile.find((o) => o.art === 'pfad'));
  /** Freie Kurve aus einem Stück; was aus Verrechnen entstand, bleibt geschlossen. */
  const kurve = $derived(teile.find((o) => o.art === 'kurve' && o.teile.length === 1 && o.teile[0].knoten.length > 1));
  const mass = $derived(teile.find((o) => o.art === 'mass'));
  const nurFlaeche = $derived(da && teile.every((o) => o.art === 'flaeche' || o.art === 'bild'));
  const verlauf = $derived(k.eines?.verlauf);
  const deckung = $derived(k.auswahl[0]?.deckung ?? 1);
  let stufe = $state(0);
  const staerke = $derived(erstes?.staerke ?? w.staerke);
  const massstab = $derived(studio.bild.massstab);
  const rahmen = $derived(k.rahmen);
  /** Zwischen zwei Objekten gibt es nichts zu verteilen. */
  const zuWenige = $derived(k.auswahl.length < 3);
  const AUSRICHTEN: Record<Ausrichtung, string> = {
    links: 'fa-align-left', mitteX: 'fa-align-center', rechts: 'fa-align-right', oben: 'fa-align-left mal-quer', mitteY: 'fa-align-center mal-quer', unten: 'fa-align-right mal-quer',
  };
</script>

{#snippet taste(symbol: string, titel: string, tun: () => void, gesperrt = false)}
  <button type="button" class="mal-taste" title={titel} aria-label={titel} disabled={gesperrt} onclick={tun}><i class="fa-solid {symbol}" aria-hidden="true"></i></button>
{/snippet}
{#snippet farbzeile(name: string, farbe: string | null, uebernehmen: () => void, weg: () => void)}
  <div class="mal-zeile">
    <span class="fuellt text">{name}</span>
    {#if farbe}<span class="mal-farbe" style:--farbe={farbe}></span>{/if}
    <button type="button" class="kt-knopf" title={T.farbeNehmen} onclick={uebernehmen}><span class="probe" style:--farbe={studio.wahl.farbe}></span>{M.uebernehmen}</button>
    <button type="button" class="mal-taste klein" title={T.ohne} aria-label="{name}: {T.ohne}" disabled={!farbe} onclick={weg}><i class="fa-solid fa-ban" aria-hidden="true"></i></button>
  </div>
{/snippet}

<div class="mal-inhalt">
  {#if da}
    {#if !nurFlaeche}{@render farbzeile(T.linie, teile.find((o) => o.farbe)?.farbe ?? null, () => k.aussehen({ farbe: studio.wahl.farbe }), () => k.aussehen({ farbe: null }))}{/if}
    {#if geschlossen}{@render farbzeile(T.fuellung, teile.find((o) => o.fuellung)?.fuellung ?? null, () => k.aussehen({ fuellung: studio.wahl.farbe }), () => k.aussehen({ fuellung: null }))}{/if}
    {#if geschlossen && k.eines}
      <Liste beschriftung={T.fuellart} wert={verlauf?.art ?? 'farbe'} werte={['farbe', 'linear', 'radial'] as const} name={(x) => T.fuellarten[x]} onwahl={(x) => k.verlaufSetzen(x === 'farbe' ? null : x)} />
    {/if}
    {#if verlauf}
      {@const stufen = verlauf.stufen}
      {@const nr = Math.min(stufe, stufen.length - 1)}
      <div class="stufen">
        {#each stufen as s, i (i)}<button type="button" class="mal-farbe" class:an={i === nr} style:--farbe={s.farbe} aria-label={T.stufe(i + 1)} title={T.stufe(i + 1)} aria-pressed={i === nr} onclick={() => { if (i === nr) k.verlaufStufen(stufen.map((x, j) => (j === i ? { ...x, farbe: studio.wahl.farbe } : x))); stufe = i; }}></button>{/each}
        {@render taste('fa-plus', T.stufeNeu, () => { const [a, b] = nr < stufen.length - 1 ? [stufen[nr], stufen[nr + 1]] : [stufen[nr - 1] ?? stufen[nr], stufen[nr]]; k.verlaufStufen([...stufen, { t: (a.t + b.t) / 2, farbe: studio.wahl.farbe, deckung: 1 }].sort((x, y) => x.t - y.t)); })}
        <button type="button" class="mal-taste" title={T.stufeWeg} aria-label={T.stufeWeg} disabled={stufen.length < 3} onclick={() => k.verlaufStufen(stufen.filter((_, i) => i !== nr))}><i class="fa-solid fa-minus" aria-hidden="true"></i></button>
        <button type="button" class="mal-taste" class:an={k.verlaufOffen} title={T.verlaufZiehen} aria-label={T.verlaufZiehen} aria-pressed={k.verlaufOffen} onclick={() => (k.verlaufOffen = !k.verlaufOffen)}><i class="fa-solid fa-arrows-left-right-to-line" aria-hidden="true"></i></button>
      </div>
      <Regler beschriftung={T.stufeOrt} wert={stufen[nr].t} min={stufen[nr - 1]?.t ?? 0} max={stufen[nr + 1]?.t ?? 1} schritt={0.01} anzeige={prozent(stufen[nr].t)} onwert={(t) => k.verlaufStufen(stufen.map((x, i) => (i === nr ? { ...x, t } : x)), true)} onfertig={() => studio.angabenFertig()} />
    {/if}
    <Regler beschriftung={T.deckkraft} wert={deckung} min={0.05} max={1} schritt={0.01} anzeige={prozent(deckung)} onwert={(x) => k.aussehen({ deckung: x < 1 ? x : undefined }, true)} onfertig={() => studio.angabenFertig()} />
  {:else}
    <p class="mal-hinweis">{T.fuerNeue}</p>
    <Umschalter an={w.gefuellt} beschriftung={T.gefuellt} onwechsel={(an) => (w.gefuellt = an)} />
  {/if}
  {#if !nurFlaeche}
    <Regler beschriftung={T.staerke} gekruemmt wert={staerke} min={0.5} max={100} schritt={0.5} anzeige={laengeText(staerke, massstab)}
      onwert={(x) => (da ? k.aussehen({ staerke: x }, true) : (w.staerke = x))} onfertig={() => da && studio.angabenFertig()} />
    <Liste beschriftung={T.strichart} wert={erstes?.strich ?? w.strich} werte={STRICHARTEN} name={(x) => T.stricharten[x]} onwahl={(strich) => (da ? k.aussehen({ strich }) : (w.strich = strich))} />
  {/if}
  {#if da && !nurFlaeche && erstes?.farbe}
    <Liste beschriftung={T.enden} wert={erstes.kappe ?? 'rund'} werte={KAPPEN} name={(x) => T.kappen[x]} onwahl={(kappe) => k.aussehen({ kappe })} />
    <Liste beschriftung={T.ecken} wert={erstes.ecke ?? 'spitz'} werte={ECKEN} name={(x) => T.eckarten[x]} onwahl={(ecke) => k.aussehen({ ecke })} />
    <Umschalter an={!!erstes.waechst} beschriftung={T.waechst} onwechsel={(an) => k.aussehen({ waechst: an || undefined })} />
  {/if}
  {#if da ? pfad && !pfad.zu : true}
    <Liste beschriftung={T.pfeil} wert={pfad?.pfeil ?? w.pfeil} werte={PFEILE} gesperrt={!da && w.werkzeug === 'kurve'} name={(x) => T.pfeile[x]} onwahl={(pfeil) => (da ? k.aussehen({ pfeil }) : (w.pfeil = pfeil))} />
  {/if}
  {#if pfad && pfad.punkte.length > 2}<Umschalter an={pfad.zu} beschriftung={T.geschlossen} onwechsel={(zu) => k.aussehen({ zu })} />
  {:else if kurve?.art === 'kurve'}<Umschalter an={kurve.teile[0].zu} beschriftung={T.geschlossen} onwechsel={(zu) => k.aussehen({ zu })} />{/if}
  {#if mass}<Regler beschriftung={T.schrift} wert={mass.schrift} min={10} max={120} schritt={1} anzeige={String(mass.schrift)} onwert={(schrift) => k.aussehen({ schrift }, true)} onfertig={() => studio.angabenFertig()} />{/if}
  {#if rahmen}
    <div class="lage">
      <Zahlfeld beschriftung="X" wert={rahmen.x / massstab.px} einheit={massstab.einheit} stellen={STELLEN[massstab.einheit]} onwert={(x) => k.schiebenUm(x * massstab.px - rahmen.x, 0)} />
      <Zahlfeld beschriftung="Y" wert={rahmen.y / massstab.px} einheit={massstab.einheit} stellen={STELLEN[massstab.einheit]} onwert={(y) => k.schiebenUm(0, y * massstab.px - rahmen.y)} />
    </div>
  {/if}
  {#if k.eines}<div class="masse"><Masse {studio} /></div>{/if}
  {#if !da && w.werkzeug === 'vieleck'}<Regler beschriftung={T.masse.ecken} wert={w.ecken} min={GRENZEN.ecken.min} max={12} schritt={1} anzeige={String(w.ecken)} onwert={(x) => (w.ecken = x)} />{/if}

  {#if da}
    <h3 class="mal-abschnitt">{T.anordnen}</h3>
    <div class="mal-reihe-tasten">
      {@render taste('fa-arrows-left-right', M.verwandeln.waagrecht, () => k.spiegeln(true))}
      {@render taste('fa-arrows-up-down', M.verwandeln.senkrecht, () => k.spiegeln(false))}
      {@render taste('fa-arrow-up-from-bracket', T.nachVorn, () => k.ordnen(true))}
      {@render taste('fa-download', T.nachHinten, () => k.ordnen(false))}
      {@render taste('fa-bars mal-quer', T.verteilen.waagrecht, () => k.verteilen(true), zuWenige)}
      {@render taste('fa-bars', T.verteilen.senkrecht, () => k.verteilen(false), zuWenige)}
    </div>
    {#if k.auswahl.length > 1}
      <div class="mal-reihe-tasten">{#each AUSRICHTUNGEN as a (a)}{@render taste(AUSRICHTEN[a], T.ausrichten[a], () => k.ausrichten(a))}{/each}</div>
    {/if}
  {/if}

  <h3 class="mal-abschnitt">{M.bausteine.einrasten}</h3>
  <div class="mal-wahl" role="group">
    {#each ['punkte', 'linien', 'hilfslinien', 'raster', 'winkel'] as const as f (f)}
      <button type="button" class:an={w.fang.an && w.fang[f]} aria-pressed={w.fang.an && w.fang[f]} disabled={!w.fang.an} onclick={() => (w.fang[f] = !w.fang[f])}>{T.fangen[f]}</button>
    {/each}
  </div>
  <Liste beschriftung={T.schritt} wert={String(w.fang.schritt)} werte={WINKEL_SCHRITTE.map(String)} name={(x) => `${x}°`} onwahl={(x) => (w.fang.schritt = Number(x))} />
  <Liste beschriftung={T.laengenschritt} wert={String(w.fang.laenge)} werte={LAENGEN_SCHRITTE.map(String)} gesperrt={!w.fang.an} name={(x) => (x === '0' ? M.raster.arten.aus : `${zahl(Number(x))} ${massstab.einheit}`)} onwahl={(x) => (w.fang.laenge = Number(x))} />

  <h3 class="mal-abschnitt">{T.massstab}</h3>
  <Liste beschriftung={T.einheit} wert={massstab.einheit} werte={EINHEITEN} name={(x) => T.einheiten[x]} onwahl={(e) => studio.angaben({ massstab: einheitWechseln(massstab, e) })} />
  {#if massstab.einheit !== 'px'}
    <Zahlfeld beschriftung={T.jeEinheit(massstab.einheit)} wert={massstab.px} einheit="px" stellen={3} onwert={(px) => px > 0 && studio.angaben({ massstab: { ...massstab, px } })} />
  {/if}
</div>

<style>
  .stufen { display: flex; flex-wrap: wrap; align-items: center; gap: 3px; }
  /* Die gewählte Stufe steht größer da, ein Rahmen wäre ein Leuchtkasten. */
  .stufen .mal-farbe { width: 24px; height: 24px; }
  .stufen .mal-farbe.an { width: 34px; height: 34px; }
  .text { font-size: 0.85rem; }
  .probe { width: 14px; height: 14px; border-radius: 50%; background: var(--farbe); border: 1px solid color-mix(in srgb, var(--kt-text) 20%, transparent); }
  .klein { --mal-taste: max(28px, var(--kt-tippziel)); }
  .lage { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; }
  .masse { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 9.5rem), 1fr)); gap: 4px; }
</style>
