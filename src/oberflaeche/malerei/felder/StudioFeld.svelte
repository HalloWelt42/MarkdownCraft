<!--
  Pinselstudio: jede Eigenschaft des gewählten Pinsels. Ein mitgelieferter Pinsel behält seine Fassung ab
  Werk, die Änderung liegt darüber und lässt sich zurücksetzen.
-->
<script lang="ts">
  import { katalogPinsel, pinselFinden } from '../../../malerei/pinsel/katalog';
  import {
    DREHUNGEN, istNass, KOERNER, pinselKopie, SCHALTER_NAMEN, SPITZEN, WERT_GRUPPEN, WERT_NAMEN, WERTE, WIRKUNGEN, type Pinsel, type WertAngabe, type WertGruppe, type WertName,
  } from '../../../malerei/pinsel/modell';
  import { M } from '../../../texte/malerei';
  import { maskenUmfang } from '../../../malerei/auswahl';
  import { deckungAus, EIGENE_SPITZE, spitzeAus } from '../../../malerei/pinsel/spitze';
  import { pinselWeg } from '../../../malerei/wahl';
  import { PINSEL_ENDUNG, pinselSchreiben } from '../../../malerei/format/pinseldatei';
  import { dateiAusgeben } from '../../dienste/ausgabe';
  import { melden } from '../../zustand/meldungen.svelte';
  import Liste from '../Liste.svelte';
  import { pinselName, prozent } from '../namen';
  import Namensfeld from '../Namensfeld.svelte';
  import Probe from '../Probe.svelte';
  import Regler from '../Regler.svelte';
  import type { Studio } from '../studio.svelte';
  import Umschalter from '../Umschalter.svelte';
  import { wegMelden } from '../weg';

  let { studio }: { studio: Studio } = $props();
  let gruppe = $state<WertGruppe>('strich');
  let benennt = $state(false);

  const p = $derived(studio.aktuell.pinsel);
  const eigen = $derived(studio.wahl.eigenePinsel.some((x) => x.id === p.id));
  const mitgeliefert = $derived(!!katalogPinsel(p.id));
  /** Größe, Deckkraft und die Werte nasser Farbe zeigen sich nur, wo sie wirken. */
  const gruppen = $derived(WERT_GRUPPEN.filter((g) => g !== 'nass' || istNass(p)));
  const namen = $derived(WERT_NAMEN.filter((n) => WERTE[n].gruppe === gruppe && n !== 'groesse' && n !== 'deckkraft' && (gruppe !== 'korn' || p.korn !== 'keins')));

  $effect(() => {
    if (!gruppen.includes(gruppe)) gruppe = 'strich';
  });

  function anzeige(n: WertName, w: number): string {
    const a: WertAngabe = WERTE[n];
    if (a.einheit === '%') return prozent(w);
    return a.einheit === 'x' ? String(Number(w.toFixed(2))).replace('.', ',') : `${Math.round(w)}${a.einheit === '°' ? '°' : ''}`;
  }
  function aendern(teil: Partial<Pinsel>): void {
    const grund = pinselFinden(p.id, studio.wahl.eigenePinsel);
    if (!grund) return;
    const neu = { ...($state.snapshot(grund) as Pinsel), ...teil };
    const i = studio.wahl.eigenePinsel.findIndex((x) => x.id === p.id);
    if (i >= 0) studio.wahl.eigenePinsel[i] = neu;
    else studio.wahl.eigenePinsel.push(neu);
    // Am Regler der Leiste verstellte Werte gelten sonst weiter und verdeckten die Änderung.
    const stand = studio.wahl.staende[p.id];
    if (stand) for (const n of ['fluss', 'glaettung'] as const) if (n in teil) delete stand[n];
  }
  /** Eine neue Spitze ersetzt die alte im selben Pinsel; nur zusätzliche zählen gegen die Grenze. */
  const voll = $derived(!p.bild && studio.wahl.eigenePinsel.filter((x) => x.bild).length >= EIGENE_SPITZE.hoechstens);
  let bildwahl = $state<HTMLInputElement>();
  function spitzeSetzen(bild: string | null): void {
    if (bild) aendern({ spitze: 'bild', bild });
    else melden(M.studio.spitzeLeer, 'info');
  }
  const ausEbene = (): void => spitzeSetzen(studio.spitzeAusEbene());
  async function ausBild(datei: File | undefined): Promise<void> {
    if (!datei) return;
    try {
      const b = await createImageBitmap(datei);
      const k = Math.min(1, 512 / Math.max(b.width, b.height));
      const c = document.createElement('canvas');
      [c.width, c.height] = [Math.max(1, Math.round(b.width * k)), Math.max(1, Math.round(b.height * k))];
      const f = c.getContext('2d') as CanvasRenderingContext2D;
      f.drawImage(b, 0, 0, c.width, c.height);
      b.close();
      const d = deckungAus(f.getImageData(0, 0, c.width, c.height).data);
      const u = maskenUmfang(d, c.width, c.height, 8);
      spitzeSetzen(u && spitzeAus(d, c.width, u));
    } catch {
      melden(M.referenz.nichtLesbar, 'fehler');
    }
  }
  const ausgeben = (): void => {
    const name = pinselName(p);
    void dateiAusgeben(new File([pinselSchreiben($state.snapshot(p) as Pinsel, name)], `${name.replace(/[/\\:]/g, '-')}${PINSEL_ENDUNG}`, { type: 'application/json' }), M.studio.ausgeben);
  };
  function duplizieren(): void {
    const neu = pinselKopie($state.snapshot(p) as Pinsel, M.pinsel.kopie(pinselName(p)));
    studio.wahl.eigenePinsel.push(neu);
    studio.pinselWaehlen(neu.id);
  }
  /** Setzt einen mitgelieferten Pinsel zurück; ein eigener verschwindet, und der Pinsel ab Werk gilt wieder. */
  function weg(): void {
    const name = pinselName(p);
    wegMelden(name, mitgeliefert, pinselWeg(studio.wahl, p.id, mitgeliefert));
  }
</script>

<div class="mal-inhalt">
  <div class="mal-zeile">
    {#if benennt}
      <Namensfeld wert={pinselName(p)} onfertig={(name) => { benennt = false; if (name) aendern({ name }); }} />
    {:else}
      <strong class="fuellt mal-name">{pinselName(p)}</strong>
      <span class="mal-reihe-tasten">
        <button type="button" class="mal-taste" title={M.umbenennen} aria-label={M.umbenennen} disabled={mitgeliefert} onclick={() => (benennt = true)}><i class="fa-solid fa-pen" aria-hidden="true"></i></button>
        <button type="button" class="mal-taste" title={M.studio.ausgeben} aria-label={M.studio.ausgeben} onclick={ausgeben}><i class="fa-solid fa-file-export" aria-hidden="true"></i></button>
        <button type="button" class="mal-taste" title={M.duplizieren} aria-label={M.duplizieren} onclick={duplizieren}><i class="fa-regular fa-clone" aria-hidden="true"></i></button>
        <button type="button" class="mal-taste" title={mitgeliefert ? M.zuruecksetzen : M.entfernen} aria-label={mitgeliefert ? M.zuruecksetzen : M.entfernen} disabled={!eigen} onclick={weg}><i class="fa-solid {mitgeliefert ? 'fa-rotate-left' : 'fa-trash-can'}" aria-hidden="true"></i></button>
      </span>
    {/if}
  </div>
  <div class="probe"><Probe {studio} pinsel={p} hoehe={64} /></div>
  <div class="mal-wahl" role="tablist">
    {#each gruppen as g (g)}<button type="button" role="tab" aria-selected={gruppe === g} class:an={gruppe === g} onclick={() => (gruppe = g)}>{M.studio.gruppen[g]}</button>{/each}
  </div>
  {#if gruppe === 'strich'}
    <Liste beschriftung={M.studio.wirkung} wert={p.wirkung} werte={WIRKUNGEN} name={(w) => M.studio.wirkungen[w]} onwahl={(wirkung) => aendern({ wirkung })} />
  {:else if gruppe === 'spitze'}
    <Liste beschriftung={M.studio.spitze} wert={p.spitze} werte={SPITZEN.filter((x) => x !== 'bild' || !!p.bild)} name={(w) => M.studio.spitzen[w]} onwahl={(spitze) => aendern({ spitze })} />
    <div class="mal-zeile">
      <button type="button" class="kt-knopf fuellt" title={M.studio.ausEbeneHinweis} disabled={voll} onclick={ausEbene}><i class="fa-solid fa-layer-group" aria-hidden="true"></i>{M.studio.ausEbene}</button>
      <button type="button" class="kt-knopf fuellt" title={M.studio.ausBildHinweis} disabled={voll} onclick={() => bildwahl?.click()}><i class="fa-regular fa-image" aria-hidden="true"></i>{M.studio.ausBild}</button>
    </div>
    {#if voll}<p class="mal-hinweis">{M.studio.spitzenVoll(EIGENE_SPITZE.hoechstens)}</p>{/if}
    <input bind:this={bildwahl} type="file" accept="image/*" hidden onchange={(e) => { void ausBild(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
    <Liste beschriftung={M.studio.drehung} wert={p.drehung} werte={DREHUNGEN} name={(w) => M.studio.drehungen[w]} onwahl={(drehung) => aendern({ drehung })} />
  {:else if gruppe === 'korn'}
    <Liste beschriftung={M.studio.korn} wert={p.korn} werte={KOERNER} name={(w) => M.koerner[w]} onwahl={(korn) => aendern({ korn })} />
  {/if}
  {#each namen as n (n)}
    <Regler beschriftung={M.studio.werte[n]} wert={p[n]} min={WERTE[n].min} max={WERTE[n].max} schritt={WERTE[n].schritt} anzeige={anzeige(n, p[n])} onwert={(w) => aendern({ [n]: w })} />
  {/each}
  {#each SCHALTER_NAMEN.filter((s) => (gruppe === 'strich' && s === 'aufbau') || (gruppe === 'korn' && s === 'kornMit' && p.korn !== 'keins') || (gruppe === 'farbe' && s === 'farbeJeStrich') || (gruppe === 'nass' && s === 'pigment')) as s (s)}
    <Umschalter an={p[s]} beschriftung={M.studio.schalter[s]} onwechsel={(an) => aendern({ [s]: an })} />
  {/each}
</div>

<style>
  .probe { border-radius: 6px; background: var(--kt-flaeche-hover); }
</style>
