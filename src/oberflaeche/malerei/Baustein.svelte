<!-- Ein Baustein der Leisten: Taste, Regler, Farbstreifen, Lücke oder Trenner. Was er tut, steht in `befehle.ts`. -->
<script lang="ts">
  import { BAUSTEINE, type BausteinId } from '../../malerei/arbeitsplatz';
  import { hsvZuRgb, hexAus, rgbVon, rgbZuHsv } from '../../malerei/farbe/umrechnen';
  import { paletteFinden, PALETTEN } from '../../malerei/farbe/paletten';
  import { pinselFinden } from '../../malerei/pinsel/katalog';
  import { WERTE } from '../../malerei/pinsel/modell';
  import { M } from '../../texte/malerei';
  import { angeboten, bedienung, istTaste, mitKuerzel } from './befehle';
  import Farbtaste from './Farbtaste.svelte';
  import { FINGER_SYMBOL, pinselName, prozent } from './namen';
  import Regler from './Regler.svelte';
  import type { Studio } from './studio.svelte';

  let { studio, id, stehend }: { studio: Studio; id: BausteinId; stehend: boolean } = $props();

  const art = $derived(BAUSTEINE[id].art);
  const symbol = $derived(BAUSTEINE[id].symbol);
  const name = $derived(M.bausteine[id]);
  const taste = $derived(istTaste(id) ? bedienung(studio, id) : null);
  const farbe = $derived(rgbZuHsv(rgbVon(studio.wahl.farbe)));
  const palette = $derived((paletteFinden(studio.wahl.palette, studio.wahl.eigenePaletten) ?? PALETTEN[0]).farben);
  /** Auf Tasten mit eigenem Pinsel steht im Hinweis, welcher gerade gilt. */
  const lang = $derived(id === 'pinsel' || id === 'wischen' || id === 'radieren' ? `${name}: ${pinselName(studio.pinselFuer(id).pinsel)}` : id === 'finger' ? `${name}: ${M.fingerRollen[studio.wahl.finger.rolle]}` : name);
  /** Mit Maus und Tastatur nennt der Hinweis auch das Kürzel. */
  const hinweis = $derived(studio.mitMaus ? mitKuerzel(lang, id) : lang);
</script>

{#if art === 'taste' && taste && angeboten(id)}
  <button type="button" class="mal-taste" class:an={taste.an} class:breit={id === 'ansicht' && !stehend} class:mehr={taste.mehr} disabled={taste.gesperrt} title={hinweis} aria-label={lang} aria-pressed={taste.an}
    onclick={(e) => taste.tun(e.currentTarget)}>
    {#if id === 'farbe'}
      <span class="farben" style:--farbe={studio.wahl.farbe} style:--zweite={studio.wahl.zweitfarbe}><span></span></span>
    {:else if id === 'ansicht'}
      <span class="zoom">{Math.round(studio.ansicht.zoom * 100)}<small>%</small></span>
    {:else}
      <i class={symbol} aria-hidden="true"></i>
      {#if id === 'finger'}<i class="ecke {FINGER_SYMBOL[studio.wahl.finger.rolle]}" aria-hidden="true"></i>{/if}
    {/if}
  </button>
{:else if art === 'regler'}
  {@const p = studio.aktuell}
  <div class="regler" class:stehend>
    {#if id === 'groesse'}
      <Regler {stehend} {symbol} beschriftung={hinweis} gekruemmt wert={p.groesse} min={1} max={600} schritt={1} anzeige={String(p.groesse)} onwert={(groesse) => studio.pinselStand({ groesse })} />
    {:else if id === 'deckkraft'}
      <Regler {stehend} {symbol} beschriftung={name} wert={p.deckkraft} min={0.01} max={1} anzeige={prozent(p.deckkraft)} onwert={(deckkraft) => studio.pinselStand({ deckkraft })} />
    {:else if id === 'fluss' || id === 'glaettung'}
      <Regler {stehend} {symbol} beschriftung={name} wert={p.pinsel[id]} min={WERTE[id].min} max={1} anzeige={prozent(p.pinsel[id])} onwert={(w) => studio.pinselStand({ [id]: w })} />
    {:else if id === 'fingerGroesse'}
      <Regler {stehend} {symbol} beschriftung={name} gekruemmt wert={studio.wahl.finger.groesse} min={1} max={600} schritt={1} anzeige={String(studio.wahl.finger.groesse)} onwert={(w) => (studio.wahl.finger.groesse = w)} />
    {:else if id === 'fingerStaerke'}
      <Regler {stehend} {symbol} beschriftung={name} wert={studio.wahl.finger.staerke} min={0.01} max={1} anzeige={prozent(studio.wahl.finger.staerke)} onwert={(w) => (studio.wahl.finger.staerke = w)} />
    {:else if id === 'farbton'}
      <Regler {stehend} {symbol} beschriftung={name} wert={farbe.h} min={0} max={359} schritt={1} anzeige="{Math.round(farbe.h)}°" onwert={(h) => studio.farbeSetzen(hexAus(hsvZuRgb({ ...farbe, h })))} />
    {/if}
  </div>
{:else if art === 'streifen'}
  <div class="streifen" class:stehend role="group" aria-label={name}>
    {#if id === 'lieblinge'}
      {#each studio.wahl.lieblinge as p (p)}
        {@const pinsel = pinselFinden(p, studio.wahl.eigenePinsel)}
        {#if pinsel}
          <button type="button" class="liebling" class:an={studio.aktuell.pinsel.id === p} title={pinselName(pinsel)} onclick={() => studio.pinselWaehlen(p)}>{pinselName(pinsel)}</button>
        {/if}
      {/each}
    {:else}
      {#each id === 'zuletzt' ? studio.wahl.zuletzt : palette as f, i (i)}
        <Farbtaste farbe={f} gewaehlt={f === studio.wahl.farbe} onclick={() => studio.farbeSetzen(f)} />
      {/each}
    {/if}
  </div>
{:else if art === 'luecke'}
  <span class="luecke"></span>
{:else}
  <span class="trenner" class:stehend></span>
{/if}

<style>
  .breit { width: calc(var(--mal-taste, 34px) * 1.4); }
  .farben { position: relative; width: 64%; height: 64%; border-radius: 50%; background: var(--zweite); border: 1px solid color-mix(in srgb, var(--kt-text) 20%, transparent); overflow: hidden; }
  .farben span { position: absolute; inset: 0; background: var(--farbe); clip-path: polygon(0 0, 100% 0, 100% 40%, 40% 100%, 0 100%); }
  .zoom { font-size: 0.8rem; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .zoom small { font-size: 0.8em; }
  .ecke { position: absolute; right: 2px; bottom: 3px; font-size: 0.55rem; color: var(--kt-akzent); }
  /* Dahinter steckt eine Auswahl: kleines Dreieck in der Ecke. */
  .mehr::after { content: ''; position: absolute; right: 3px; bottom: 3px; width: 5px; height: 5px; background: var(--kt-symbol); clip-path: polygon(100% 0, 100% 100%, 0 100%); }
  .mehr.an::after { background: var(--kt-akzent); }
  .regler { flex: 1 1 100%; min-width: 0; }
  .regler.stehend { flex: 1 1 140px; min-width: 0; min-height: 92px; max-height: 160px; }
  .streifen { display: flex; align-items: center; gap: 4px; flex: 0 1 auto; min-width: 0; max-width: 340px; overflow: auto; scrollbar-width: none; padding: 0 4px; }
  /* Weiter geht es hinter dem Rand: Er läuft aus, statt ein Wort hart zu kappen. */
  .streifen:not(.stehend) { padding-right: 18px; mask-image: linear-gradient(to left, transparent 0, #000 18px); -webkit-mask-image: linear-gradient(to left, transparent 0, #000 18px); }
  .streifen.stehend { flex-direction: column; max-width: none; max-height: 320px; padding: 4px 0; }
  .liebling { flex: none; min-height: max(28px, var(--kt-tippziel)); padding: 0 8px; border: 0; border-radius: 5px; background: transparent; color: var(--kt-text); font-size: 0.82rem; white-space: nowrap; }
  .liebling:hover, .liebling:focus-visible { background: var(--kt-flaeche-hover); }
  .liebling.an { background: var(--kt-akzent-flaeche); color: var(--kt-akzent); }
  .stehend .liebling { padding: 0 4px; max-width: 76px; overflow: hidden; text-overflow: ellipsis; }
  .luecke { flex: 1 1 0; min-width: 0; min-height: 0; }
  .trenner { flex: none; width: 1px; align-self: stretch; margin: 6px 3px; background: var(--kt-linie); }
  .trenner.stehend { width: auto; height: 1px; margin: 3px 6px; }
</style>
