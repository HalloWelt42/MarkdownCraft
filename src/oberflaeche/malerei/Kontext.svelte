<!-- Unten in der Mitte: was zum laufenden Werkzeug gehört. Leer, wenn es nichts einzustellen gibt. -->
<script lang="ts">
  import { leisteUnten } from '../bausteine/schicht.svelte';
  import { AUSWAHL_ARTEN, AUSWAHL_WEISEN, type AuswahlArt } from '../../malerei/auswahl';
  import { eckenDrehen, eckenSpiegeln, einpassen } from '../../malerei/verwandeln';
  import { MALEREI } from '../../malerei/vorgaben';
  import { M } from '../../texte/malerei';
  import KonstruktionLeiste from './KonstruktionLeiste.svelte';
  import { prozent } from './namen';
  import MengenBild from './MengenBild.svelte';
  import MessenLeiste from './MessenLeiste.svelte';
  import Regler from './Regler.svelte';
  import { FUELL_ARTEN, istPinselWerkzeug, type Studio } from './studio.svelte';

  let { studio, inLeisten }: { studio: Studio; /** Stehen die Werkzeuge der Konstruktion in einer Leiste? */ inLeisten: boolean } = $props();

  const ART_SYMBOLE: Record<AuswahlArt, string> = { lasso: 'fa-solid fa-draw-polygon', rechteck: 'fa-regular fa-square', ellipse: 'fa-regular fa-circle', zauberstab: 'fa-solid fa-wand-sparkles' };
  const klont = $derived(istPinselWerkzeug(studio.werkzeug) && studio.aktuell.pinsel.wirkung === 'klonen');
  const art = $derived(studio.verwandelt ? 'verschieben' : studio.filter ? 'filter' : studio.werkzeug === 'konstruktion' ? 'konstruktion' : studio.werkzeug === 'messen' ? 'messen' : studio.werkzeug === 'auswahl' || studio.hatAuswahl ? 'auswahl' : studio.werkzeug === 'fuellen' ? 'fuellen' : klont ? 'klonen' : null);

  const SCHRITT = MALEREI.auswahl.schritt;
  const lage = (teil: 'sx' | 'sy'): void => {
    const v = studio.verwandelt;
    if (v?.ecken) studio.eckenSetzen(eckenSpiegeln(v.ecken, teil === 'sx'));
    else if (v) studio.lageSetzen({ ...v.lage, [teil]: -v.lage[teil] });
  };
  function drehen(): void {
    const v = studio.verwandelt;
    if (v?.ecken) studio.eckenSetzen(eckenDrehen(v.ecken));
    else if (v) studio.lageSetzen({ ...v.lage, drehung: v.lage.drehung + Math.PI / 2 });
  }
</script>

{#snippet taste(symbol: string, titel: string, tun: () => void, an = false, gesperrt = false)}
  <button type="button" class="mal-taste" class:an title={titel} aria-label={titel} aria-pressed={an} disabled={gesperrt} onclick={tun}><i class={symbol} aria-hidden="true"></i></button>
{/snippet}

{#if art}
  <div class="kontext mal-flaeche" use:leisteUnten role="toolbar" aria-label={M.bausteine[art === 'filter' ? 'anpassen' : art === 'klonen' ? 'wischen' : art]}>
    {#if art === 'konstruktion'}
      <KonstruktionLeiste {studio} {inLeisten} />
    {:else if art === 'messen'}
      <MessenLeiste {studio} />
    {:else if art === 'verschieben'}
      {@render taste('fa-solid fa-arrows-left-right', M.verwandeln.waagrecht, () => lage('sx'))}
      {@render taste('fa-solid fa-arrows-up-down', M.verwandeln.senkrecht, () => lage('sy'))}
      {@render taste('fa-solid fa-rotate-right', M.verwandeln.drehen, drehen)}
      {@render taste('fa-solid fa-expand', M.verwandeln.einpassen, () => studio.verwandelt && studio.lageSetzen(einpassen(studio.verwandelt.umfang, studio.bild.breite, studio.bild.hoehe)), false, !!studio.verwandelt?.ecken)}
      {@render taste('fa-solid fa-draw-polygon', M.verwandeln.verzerren, () => studio.verzerren(!studio.verwandelt?.ecken), !!studio.verwandelt?.ecken)}
      {@render taste('fa-solid fa-rotate-left', M.zuruecksetzen, () => studio.offenesVerwerfen())}
      <button type="button" class="kt-knopf primaer" onclick={() => studio.verschiebenFertig()}>{M.platz.fertig}</button>
    {:else if art === 'filter'}
      <button type="button" class="kt-knopf" onclick={() => studio.filterSetzen(null)}>{M.abbrechen}</button>
      <button type="button" class="kt-knopf primaer" onclick={() => studio.offenesAbschliessen()}>{M.uebernehmen}</button>
    {:else if art === 'auswahl'}
      {#if studio.werkzeug === 'auswahl'}
        {#each AUSWAHL_ARTEN as a (a)}{@render taste(ART_SYMBOLE[a], M.auswahlArten[a], () => (studio.wahl.auswahl = a), studio.wahl.auswahl === a)}{/each}
        <span class="trenner"></span>
        {#each AUSWAHL_WEISEN as w (w)}<button type="button" class="mal-taste" class:an={studio.auswahlWeise === w} title={M.auswahlWeisen[w]} aria-label={M.auswahlWeisen[w]} aria-pressed={studio.auswahlWeise === w} onclick={() => (studio.auswahlWeise = w)}><MengenBild weise={w} /></button>{/each}
        <span class="regler">
          {#if studio.wahl.auswahl === 'zauberstab'}
            <Regler beschriftung={M.fuellen.schwelle} wert={studio.fuellSchwelle} min={0} max={1} anzeige={prozent(studio.fuellSchwelle)} onwert={(w) => (studio.fuellSchwelle = w)} />
          {:else}
            <Regler beschriftung={M.auswahl.kante} wert={studio.auswahlKante} min={0} max={100} schritt={1} anzeige={String(studio.auswahlKante)} onwert={(w) => (studio.auswahlKante = w)} />
          {/if}
        </span>
        {#if studio.wahl.auswahl === 'zauberstab'}{@render taste('fa-solid fa-circle-nodes', M.fuellen.ueberall, () => (studio.fuellUeberall = !studio.fuellUeberall), studio.fuellUeberall)}{/if}
        <span class="trenner"></span>
      {/if}
      {@render taste('fa-solid fa-fill-drip', M.auswahl.fuellen, () => studio.auswahlFuellen(), false, !studio.hatAuswahl)}
      {@render taste('fa-solid fa-trash-can', M.auswahl.loeschen, () => studio.ebeneLeeren(), false, !studio.hatAuswahl)}
      {@render taste('fa-solid fa-copy', M.bausteine.kopieren, () => studio.kopieren(), false, !studio.hatAuswahl)}
      {@render taste('fa-solid fa-up-down-left-right', M.bausteine.verschieben, () => studio.werkzeugWaehlen('verschieben'), false, !studio.hatAuswahl)}
      {@render taste('fa-solid fa-circle-half-stroke', M.bausteine.auswahlUmkehren, () => studio.auswahlUmkehren(), false, !studio.hatAuswahl)}
      {@render taste('fa-solid fa-up-right-and-down-left-from-center', M.auswahl.weiter(SCHRITT), () => studio.auswahlVersetzen(SCHRITT), false, !studio.hatAuswahl)}
      {@render taste('fa-solid fa-down-left-and-up-right-to-center', M.auswahl.enger(SCHRITT), () => studio.auswahlVersetzen(-SCHRITT), false, !studio.hatAuswahl)}
      {@render taste('fa-solid fa-crop-simple', M.blatt.aufAuswahl, () => void studio.blattZuschneiden(), false, !studio.hatAuswahl)}
      {@render taste('fa-solid fa-layer-group', M.auswahl.ausEbene, () => studio.auswahlAusEbene())}
      {#if studio.hatAuswahl}{@render taste('fa-solid fa-xmark', M.bausteine.auswahlWeg, () => studio.auswahlAufheben())}
      {:else}{@render taste('fa-solid fa-object-group', M.auswahl.alles, () => studio.auswahlAlles())}{/if}
    {:else if art === 'fuellen'}
      {#each FUELL_ARTEN as a (a)}<button type="button" class="mal-taste" class:an={studio.fuellArt === a} title={M.fuellen.arten[a]} aria-label={M.fuellen.arten[a]} aria-pressed={studio.fuellArt === a} onclick={() => (studio.fuellArt = a)}>{#if a === 'flaeche'}<i class="fa-solid fa-fill-drip" aria-hidden="true"></i>{:else}<span class="verlauf" class:rund={a === 'radial'}></span>{/if}</button>{/each}
      <span class="trenner"></span>
      {#if studio.fuellArt !== 'flaeche'}
      <span class="hinweis">{M.fuellen.ziehen}</span>
      {@render taste('fa-solid fa-right-left', M.bausteine.farbtausch, () => studio.farbenTauschen())}
      {@render taste('fa-solid fa-chess-board', M.fuellen.auslaufen, () => (studio.verlaufAus = !studio.verlaufAus), studio.verlaufAus)}
      {:else}
      <span class="regler"><Regler beschriftung={M.fuellen.schwelle} wert={studio.fuellSchwelle} min={0} max={1} anzeige={prozent(studio.fuellSchwelle)} onwert={(w) => (studio.fuellSchwelle = w)} /></span>
      {@render taste('fa-solid fa-layer-group', M.fuellen.alle, () => (studio.fuellQuelle = studio.fuellQuelle === 'alle' ? 'ebene' : 'alle'), studio.fuellQuelle === 'alle')}
      {@render taste('fa-solid fa-circle-nodes', M.fuellen.ueberall, () => (studio.fuellUeberall = !studio.fuellUeberall), studio.fuellUeberall)}
      {/if}
    {:else}
      {#if studio.klonquelle}<button type="button" class="kt-knopf" onclick={() => studio.klonquelleLoesen()}>{M.klonen.neueQuelle}</button>
      {:else}<span class="hinweis">{M.klonen.quelle}</span>{/if}
    {/if}
  </div>
{/if}

<style>
  .kontext { position: absolute; z-index: 3; left: calc(50% + (var(--mal-links, 0px) - var(--mal-rechts, 0px)) / 2); transform: translateX(-50%); bottom: calc(var(--mal-unten, 0px) + 8px + env(safe-area-inset-bottom, 0px)); display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 1px; padding: 2px; width: max-content; --mal-taste: var(--kt-tippziel); max-width: calc(100% - var(--mal-links, 0px) - var(--mal-rechts, 0px) - 16px); }
  .regler { flex: 0 1 auto; width: 170px; min-width: 130px; padding: 0 4px; }
  .verlauf { width: 58%; height: 58%; border-radius: 3px; background: linear-gradient(to right, currentColor, transparent); border: 1px solid currentColor; }
  .verlauf.rund { border-radius: 50%; background: radial-gradient(currentColor, transparent 75%); }
  .trenner { width: 1px; align-self: stretch; margin: 6px 3px; background: var(--kt-linie); }
  .hinweis { padding: 6px 10px; font-size: 0.88rem; }
  .kt-knopf { margin: 2px 4px; }
</style>
