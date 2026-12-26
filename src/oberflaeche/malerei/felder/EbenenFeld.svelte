<!-- Ebenen: oberste zuerst, am Griff umordnen, darunter die Angaben der gewählten Ebene und der Hintergrund. -->
<script lang="ts">
  import { flip } from 'svelte/animate';
  import { MISCHMODI } from '../../../malerei/mischmodi';
  import { gruppeVon, istSichtbar, type Gruppe } from '../../../malerei/gruppen';
  import type { Ebene } from '../../../malerei/modell';
  import { KOERNER } from '../../../malerei/pinsel/modell';
  import { M } from '../../../texte/malerei';
  import EbenenBild from '../EbenenBild.svelte';
  import Liste from '../Liste.svelte';
  import { prozent } from '../namen';
  import Namensfeld from '../Namensfeld.svelte';
  import Regler from '../Regler.svelte';
  import type { Studio } from '../studio.svelte';
  import Umschalter from '../Umschalter.svelte';

  let { studio }: { studio: Studio } = $props();
  const a = $derived(studio.aktive);
  const stelle = $derived(studio.bild.ebenen.findIndex((e) => e.id === a.id));
  const sichtbare = $derived(studio.bild.ebenen.filter((e) => istSichtbar(studio.bild, e)).length);
  let benennt = $state('');
  /** Höhe der Zeile vor dem Umbenennen: Das niedrigere Eingabefeld soll die Liste nicht verschieben. */
  let zeilenhoehe = $state(0);
  function benennen(id: string, e: MouseEvent): void {
    zeilenhoehe = (e.currentTarget as HTMLElement).closest<HTMLElement>('.ebene')?.offsetHeight ?? 0;
    benennt = id;
  }
  let zieht = $state('');
  let liste = $state<HTMLElement>();

  type Zeile = { ebene: string } | { gruppe: string };
  /** Die Liste von oben nach unten: Vor der obersten Ebene einer Gruppe steht deren Zeile. */
  const zeilen = $derived.by(() => {
    const aus: ({ id: string; g: Gruppe; anzahl: number; e?: undefined } | { id: string; e: Ebene; g?: Gruppe })[] = [];
    let letzte: string | null = null;
    for (const e of [...studio.bild.ebenen].reverse()) {
      const g = gruppeVon(studio.bild, e);
      if (g && g.id !== letzte) aus.push({ id: g.id, g, anzahl: studio.bild.ebenen.filter((x) => x.gruppe === g.id).length });
      letzte = g?.id ?? null;
      if (!g?.zu) aus.push({ id: e.id, e, g });
    }
    return aus;
  });
  const zeileVon = (el: HTMLElement): Zeile => (el.dataset.gruppe ? { gruppe: el.dataset.gruppe } : { ebene: el.dataset.ebene as string });

  function ordnen(e: PointerEvent, was: Zeile): void {
    e.preventDefault();
    zieht = 'gruppe' in was ? was.gruppe : was.ebene;
    let zuletzt = '';
    const bewegt = (z: PointerEvent): void => {
      if (z.pointerId !== e.pointerId || !liste) return;
      const ueber = [...liste.querySelectorAll<HTMLElement>('[data-ebene], [data-gruppe]')].find((el) => {
        const r = el.getBoundingClientRect();
        return z.clientY >= r.top && z.clientY < r.bottom;
      });
      const ziel = ueber && zeileVon(ueber);
      const id = ziel ? ('gruppe' in ziel ? ziel.gruppe : ziel.ebene) : '';
      // Jede Zeile zählt einmal, bis der Zeiger sie verlässt: Sonst sprängen zwei Zeilen hin und her.
      if (id === zuletzt) return;
      zuletzt = id;
      if (ziel && id !== zieht) studio.ordnen(was, ziel);
    };
    const ende = (z: PointerEvent): void => {
      if (z.pointerId !== e.pointerId) return;
      zieht = '';
      studio.angabenFertig();
      window.removeEventListener('pointermove', bewegt);
      for (const n of ['pointerup', 'pointercancel'] as const) window.removeEventListener(n, ende);
    };
    window.addEventListener('pointermove', bewegt);
    for (const n of ['pointerup', 'pointercancel'] as const) window.addEventListener(n, ende);
  }
  function gruppenname(g: Gruppe, neu: string | null): void {
    benennt = '';
    if (neu && neu !== g.name) studio.gruppeAendern(g.id, { name: neu });
  }
  function name(e: Ebene, neu: string | null): void {
    benennt = '';
    if (neu && neu !== e.name) studio.ebeneAendern(e.id, { name: neu });
  }
</script>

<div class="mal-inhalt">
  <div class="mal-zeile">
    <span class="mal-hinweis fuellt" title={M.ebenen.anzahlHinweis}>{M.ebenen.anzahl(studio.plaetze, studio.hoechstens)}</span>
    <span class="mal-reihe-tasten">
      <button type="button" class="mal-taste" title={M.bausteine.ebeneNeu} aria-label={M.bausteine.ebeneNeu} disabled={studio.plaetze >= studio.hoechstens} onclick={() => studio.ebeneDazu()}><i class="fa-solid fa-plus" aria-hidden="true"></i></button>
      <button type="button" class="mal-taste" title={M.ebenen.neueKonstruktion} aria-label={M.ebenen.neueKonstruktion} disabled={studio.plaetze >= studio.hoechstens} onclick={() => studio.konstruktion.ebeneNeu()}><i class="fa-solid fa-compass-drafting" aria-hidden="true"></i></button>
      <button type="button" class="mal-taste" title={M.duplizieren} aria-label={M.duplizieren} disabled={studio.plaetze >= studio.hoechstens} onclick={() => studio.ebeneVerdoppeln()}><i class="fa-regular fa-clone" aria-hidden="true"></i></button>
      <button type="button" class="mal-taste" title={M.ebenen.vereinen} aria-label={M.ebenen.vereinen} disabled={stelle < 1} onclick={() => studio.ebeneVereinen()}><i class="fa-solid fa-arrows-down-to-line" aria-hidden="true"></i></button>
      <button type="button" class="mal-taste" title={M.ebenen.alleVereinen} aria-label={M.ebenen.alleVereinen} disabled={sichtbare < 2} onclick={() => studio.ebenenZusammenfuehren()}><i class="fa-solid fa-compress" aria-hidden="true"></i></button>
    </span>
  </div>
  <div class="liste" bind:this={liste}>
    {#each zeilen as z (z.id)}
      <div class="ebene" class:gruppe={!z.e} class:drin={!!z.e && !!z.g} class:an={z.e ? z.id === a.id : z.g.zu && a.gruppe === z.id} class:zieht={zieht === z.id} class:schnitt={z.e?.schnitt} data-ebene={z.e?.id} data-gruppe={z.e ? undefined : z.id} style:min-height={benennt === z.id ? `${zeilenhoehe}px` : null} animate:flip={{ duration: 140 }}>
      {#if !z.e}
        {@const g = z.g}
        <button type="button" class="griff" title={M.ebenen.ziehen} aria-label={M.ebenen.ziehen} onpointerdown={(p) => ordnen(p, { gruppe: g.id })}><i class="fa-solid fa-grip-vertical" aria-hidden="true"></i></button>
        {#if benennt === g.id}
          <Namensfeld wert={g.name} onfertig={(n) => gruppenname(g, n)} />
        {:else}
          <button type="button" class="waehlen" aria-expanded={!g.zu} title={g.zu ? M.gruppe.auf : M.gruppe.zu} onclick={() => studio.gruppeAendern(g.id, { zu: !g.zu })}>
            <i class="fa-solid {g.zu ? 'fa-chevron-right' : 'fa-chevron-down'} pfeil" aria-hidden="true"></i><i class="fa-solid {g.zu ? 'fa-folder' : 'fa-folder-open'}" aria-hidden="true"></i>
            <span class="mal-name">{g.name}</span><span class="klein">{z.anzahl}</span>
          </button>
          <button type="button" class="mal-taste" title={M.umbenennen} aria-label={M.umbenennen} onclick={(m) => benennen(g.id, m)}><i class="fa-solid fa-pen" aria-hidden="true"></i></button>
          <button type="button" class="mal-taste" title={M.gruppe.aufloesen} aria-label={M.gruppe.aufloesen} onclick={() => studio.gruppeAufloesen(g.id)}><i class="fa-solid fa-folder-minus" aria-hidden="true"></i></button>
        {/if}
        <button type="button" class="mal-taste" title={g.sichtbar ? M.ebenen.ausblenden : M.ebenen.zeigen} aria-label={g.sichtbar ? M.ebenen.ausblenden : M.ebenen.zeigen} aria-pressed={g.sichtbar} onclick={() => studio.gruppeAendern(g.id, { sichtbar: !g.sichtbar })}><i class="fa-solid {g.sichtbar ? 'fa-eye' : 'fa-eye-slash'}" aria-hidden="true"></i></button>
      {:else}
        {@const e = z.e}
        <button type="button" class="griff" title={M.ebenen.ziehen} aria-label={M.ebenen.ziehen} onpointerdown={(p) => ordnen(p, { ebene: e.id })}><i class="fa-solid fa-grip-vertical" aria-hidden="true"></i></button>
        {#if benennt === e.id}
          <span class="bild"><EbenenBild {studio} ebene={e.id} /></span>
          <Namensfeld wert={e.name} onfertig={(n) => name(e, n)} />
        {:else}
          <button type="button" class="waehlen" aria-pressed={e.id === a.id} onclick={(m) => (e.id === a.id ? benennen(e.id, m) : studio.ebeneWaehlen(e.id))} title={e.id === a.id ? M.umbenennen : e.name}>
            <EbenenBild {studio} ebene={e.id} />
            <span class="texte"><span class="mal-name">{e.name}</span><span class="klein mal-name">{#if e.zeichnung}<i class="fa-solid fa-compass-drafting" title={M.konstruktion.ebene} aria-hidden="true"></i> {/if}{#if e.gesperrt || e.alphaSperre}<i class="fa-solid {e.gesperrt ? 'fa-lock' : 'fa-chess-board'}" aria-hidden="true"></i> {/if}{M.modi[e.modus]}, {prozent(e.deckkraft)}</span></span>
          </button>
        {/if}
        {#if e.maske}
          <button type="button" class="maske" class:aus={!e.maske.an} title={M.maske.bemalen} aria-label={M.maske.bemalen} aria-pressed={studio.maskeOffen && e.id === a.id} onclick={() => { const zu = studio.maskeOffen && e.id === a.id; studio.ebeneWaehlen(e.id); studio.maskeBemalen(!zu); }}><EbenenBild {studio} ebene={e.maske.id} maske an={studio.maskeOffen && e.id === a.id} /></button>
        {/if}
        {#if e.id === a.id && benennt !== e.id}
          <button type="button" class="mal-taste" title={M.ebenen.umbenennen} aria-label={M.ebenen.umbenennen} onclick={(m) => benennen(e.id, m)}><i class="fa-solid fa-pen" aria-hidden="true"></i></button>
          <button type="button" class="mal-taste" title={M.ebenen.loeschen} aria-label={M.ebenen.loeschen} onclick={() => studio.ebeneEntfernen(e.id)}><i class="fa-solid fa-trash-can" aria-hidden="true"></i></button>
        {/if}
        <button type="button" class="mal-taste" title={e.sichtbar ? M.ebenen.ausblenden : M.ebenen.zeigen} aria-label={e.sichtbar ? M.ebenen.ausblenden : M.ebenen.zeigen} class:blass={z.g?.sichtbar === false} aria-pressed={e.sichtbar} onclick={() => studio.ebeneAendern(e.id, { sichtbar: !e.sichtbar })}><i class="fa-solid {e.sichtbar ? 'fa-eye' : 'fa-eye-slash'}" aria-hidden="true"></i></button>
      {/if}
      </div>
    {/each}
  </div>
  <Regler beschriftung={M.bausteine.deckkraft} wert={a.deckkraft} min={0} max={1} anzeige={prozent(a.deckkraft)} onwert={(deckkraft) => studio.ebeneLaufend(a.id, { deckkraft })} onfertig={() => studio.angabenFertig()} />
  <Liste beschriftung={M.ebenen.modus} wert={a.modus} werte={MISCHMODI} name={(x) => M.modi[x]} onwahl={(modus) => studio.ebeneAendern(a.id, { modus })} />
  <div class="mal-wahl paare" role="group">
    {#if a.zeichnung}<button type="button" title={M.ebenen.inPixelHinweis} onclick={() => studio.ebeneInPixel()}>{M.ebenen.inPixel}</button>
    {:else}<button type="button" class:an={a.alphaSperre} aria-pressed={a.alphaSperre} onclick={() => studio.ebeneAendern(a.id, { alphaSperre: !a.alphaSperre })}>{M.bausteine.alphaSperre}</button>{/if}
    <button type="button" class:an={a.schnitt} aria-pressed={a.schnitt} disabled={stelle === 0 && !a.schnitt} onclick={() => studio.ebeneAendern(a.id, { schnitt: !a.schnitt })}>{M.ebenen.schnitt}</button>
    <button type="button" class:an={!!a.maske} title={M.felder.maske} onclick={() => (a.maske ? (studio.feld = { id: 'maske', anker: null }) : studio.maskeDazu())}>{M.bausteine.maske}</button>
    <button type="button" class:an={a.gesperrt} aria-pressed={a.gesperrt} onclick={() => studio.ebeneAendern(a.id, { gesperrt: !a.gesperrt })}>{M.ebenen.sperren}</button>
    <button type="button" class:an={!!a.gruppe} aria-pressed={!!a.gruppe} title={a.gruppe ? M.gruppe.heraus : M.gruppe.neu} onclick={() => studio.gruppeWechseln()}>{M.gruppe.titel}</button>
    <button type="button" title={M.bausteine.ebeneLeeren} onclick={() => studio.ebeneLeeren()}>{M.ebenen.leeren}</button>
  </div>
  <h3 class="mal-abschnitt">{M.ebenen.hintergrund}</h3>
  <div class="mal-zeile">
    <button type="button" class="mal-farbe" style:--farbe={studio.bild.hintergrund} title={M.konstruktion.farbeNehmen} aria-label={M.farbe.aktuell} onclick={() => studio.angaben({ hintergrund: studio.wahl.farbe })}></button>
    <div class="fuellt"><Umschalter an={studio.bild.hintergrundSichtbar} beschriftung={M.ebenen.zeigen} onwechsel={(hintergrundSichtbar) => studio.angaben({ hintergrundSichtbar })} /></div>
  </div>
  <Liste beschriftung={M.ebenen.papier} wert={studio.bild.papier} werte={KOERNER} name={(k) => M.koerner[k]} onwahl={(papier) => studio.angaben({ papier })} />
  {#if studio.bild.papier !== 'keins'}
    <Regler beschriftung={M.ebenen.papierStaerke} wert={studio.bild.papierStaerke} min={0} max={1} anzeige={prozent(studio.bild.papierStaerke)} onwert={(papierStaerke) => studio.angabenLaufend({ papierStaerke })} onfertig={() => studio.angabenFertig()} />
  {/if}
</div>

<style>
  .liste { display: flex; flex-direction: column; gap: 2px; max-height: 300px; overflow: hidden auto; overscroll-behavior: contain; }
  .ebene { display: flex; align-items: center; flex: none; min-width: 0; border-radius: 6px; background: var(--kt-flaeche-hover); --mal-taste: max(28px, var(--kt-tippziel)); }
  .ebene.an { background: var(--kt-akzent-flaeche); }
  .ebene.zieht { opacity: 0.6; }
  .ebene.schnitt { margin-left: 14px; }
  .ebene.drin { margin-left: 14px; }
  .ebene.drin.schnitt { margin-left: 28px; }
  .gruppe { min-height: 34px; }
  .pfeil { width: 0.8em; font-size: 0.7rem; color: var(--kt-text-gedimmt); }
  .blass { opacity: 0.4; }
  .griff { flex: none; width: 26px; align-self: stretch; padding: 0; border: 0; background: transparent; color: var(--kt-text-gedimmt); touch-action: none; cursor: grab; }
  .waehlen { flex: 1 1 0; min-width: 0; display: flex; align-items: center; gap: 8px; padding: 4px 0; border: 0; background: transparent; color: var(--kt-text); text-align: left; font-size: 0.86rem; }
  .bild { display: inline-flex; flex: none; padding: 4px 8px 4px 0; }
  .texte { display: flex; flex-direction: column; min-width: 0; }
  .paare { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .maske { flex: none; display: inline-flex; padding: 2px; border: 0; background: transparent; }
  .maske.aus { opacity: 0.35; }
  .klein { font-size: 0.74rem; color: var(--kt-text-gedimmt); }
</style>
