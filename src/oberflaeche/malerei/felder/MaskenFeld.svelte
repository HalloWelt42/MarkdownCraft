<!-- Masken: Ebenenmaske oder Auswahl, verrechnet mit Auswahl, Muster, Formen und Masken anderer Ebenen. -->
<script lang="ts">
  import { AUSWAHL_WEISEN, type AuswahlWeise } from '../../../malerei/auswahl';
  import { MUSTER_ARTEN, MUSTER_GRENZEN, musterMaske, type MusterArt } from '../../../malerei/muster';
  import { M } from '../../../texte/malerei';
  import { melden } from '../../zustand/meldungen.svelte';
  import EbenenBild from '../EbenenBild.svelte';
  import Liste from '../Liste.svelte';
  import MengenBild from '../MengenBild.svelte';
  import { prozent } from '../namen';
  import Regler from '../Regler.svelte';
  import type { Mengenquelle, Studio } from '../studio.svelte';

  let { studio }: { studio: Studio } = $props();
  const T = M.maske;
  const e = $derived(studio.aktive);
  let ziel = $state<'maske' | 'auswahl'>('maske');
  let gewuenscht = $state<Mengenquelle>('muster');
  const w = $derived(studio.wahl.muster);

  const quellen = $derived<{ id: Mengenquelle; name: string }[]>([
    { id: 'muster', name: T.quellen.muster },
    ...(ziel === 'maske' && studio.hatAuswahl ? [{ id: 'auswahl' as const, name: T.quellen.auswahl }] : []),
    ...(studio.hatMaskenablage ? [{ id: 'kopie' as const, name: T.quellen.kopie }] : []),
    ...[...studio.bild.ebenen].reverse().flatMap((x) => [
      ...(x.maske && (ziel === 'auswahl' || x.id !== e.id) ? [{ id: `maske:${x.id}` as const, name: T.quelleMaske(x.name) }] : []),
      { id: `ebene:${x.id}` as const, name: T.quelleEbene(x.name) },
    ]),
  ]);
  const quelle = $derived(quellen.some((q) => q.id === gewuenscht) ? gewuenscht : 'muster');
  const kannRechnen = $derived(ziel === 'auswahl' || !!e.maske);

  function rechnen(weise: AuswahlWeise): void {
    if (!studio.verrechnen(ziel, quelle, weise)) melden(M.meldung.auswahlLeer, 'info');
  }
  function kachel(): void {
    if (studio.wahl.eigeneMuster.length >= MUSTER_GRENZEN.eigene) melden(T.kachelVoll(MUSTER_GRENZEN.eigene), 'info');
    else if (!studio.kachelDazu()) melden(T.kachelLeer, 'info');
  }

  /** `an` gehört dazu, weil das gewählte Muster in der Akzentfarbe steht. */
  interface Zeigen { art: MusterArt; kachel?: string; an: boolean }
  /** Kleines Bild eines Musters; eine Weite nimmt dort ein Drittel ein. */
  function zeigen(c: HTMLCanvasElement, wahl: Zeigen): { update: (n: Zeigen) => void } {
    const malen = (x: Zeigen): void => {
      const k = c.getContext('2d');
      if (!k) return;
      const m = musterMaske(c.width, c.height, { art: x.art, abstand: 20, anteil: 0.5, winkel: x.art === 'linien' ? 45 : 0 }, studio.wahl.eigeneMuster.find((y) => y.id === x.kachel));
      const bild = k.createImageData(c.width, c.height);
      const [r, g, b] = getComputedStyle(c).color.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0];
      for (let i = 0; i < m.length; i++) bild.data.set([r, g, b, m[i]], i * 4);
      k.putImageData(bild, 0, 0);
    };
    malen(wahl);
    return { update: malen };
  }
</script>

{#snippet taste(symbol: string, titel: string, tun: () => void, an?: boolean, gesperrt = false)}
  <button type="button" class="mal-taste" class:an title={titel} aria-label={titel} aria-pressed={an} disabled={gesperrt} onclick={tun}><i class={symbol} aria-hidden="true"></i></button>
{/snippet}
{#snippet muster(art: MusterArt, titel: string, id?: string)}
  {@const an = w.art === art && (art !== 'kachel' || w.kachel === id)}
  <button type="button" class="muster" class:an title={titel} aria-label={titel} aria-pressed={an} onclick={() => { studio.wahl.muster = { ...w, art, ...(id ? { kachel: id } : {}) }; gewuenscht = 'muster'; }}><canvas width="60" height="60" use:zeigen={{ art, kachel: id, an }}></canvas></button>
{/snippet}

<div class="mal-inhalt">
  <div class="mal-wahl" role="group" aria-label={T.ziel}>
    {#each ['maske', 'auswahl'] as const as z (z)}<button type="button" class:an={ziel === z} aria-pressed={ziel === z} onclick={() => (ziel = z)}>{T.ziele[z]}</button>{/each}
  </div>
  <div class="mal-zeile stand">
    {#if ziel === 'auswahl'}
      <span class="mal-reihe-tasten">
        {@render taste('fa-solid fa-circle-half-stroke', T.umkehren, () => studio.auswahlUmkehren(), undefined, !studio.hatAuswahl)}
        {@render taste('fa-regular fa-copy', M.bausteine.kopieren, () => studio.maskeKopieren('auswahl'), undefined, !studio.hatAuswahl)}
        {@render taste('fa-solid fa-xmark', M.bausteine.auswahlWeg, () => studio.auswahlAufheben(), undefined, !studio.hatAuswahl)}
      </span>
    {:else if e.maske}
      <EbenenBild {studio} ebene={e.maske.id} maske an />
      <span class="mal-reihe-tasten">
        {@render taste('fa-solid fa-paintbrush', T.bemalen, () => studio.maskeBemalen(!studio.maskeOffen), studio.maskeOffen)}
        {@render taste(`fa-solid ${e.maske.an ? 'fa-eye' : 'fa-eye-slash'}`, T.schalten, () => studio.maskeSchalten(!e.maske?.an))}
        {@render taste('fa-solid fa-circle-half-stroke', T.umkehren, () => studio.maskeUmkehren())}
        {@render taste('fa-regular fa-copy', M.bausteine.kopieren, () => studio.maskeKopieren('maske'))}
        {@render taste('fa-solid fa-arrows-down-to-line', T.einrechnen, () => studio.maskeWeg(true), undefined, !!e.zeichnung)}
        {@render taste('fa-solid fa-trash-can', M.entfernen, () => studio.maskeWeg())}
      </span>
    {:else}
      <button type="button" class="kt-knopf fuellt" onclick={() => studio.maskeDazu()}><i class="fa-solid fa-mask" aria-hidden="true"></i>{studio.hatAuswahl ? T.ausAuswahl : T.anlegen}</button>
    {/if}
  </div>
  {#if ziel === 'maske' && studio.maskeOffen}<p class="mal-hinweis">{T.bemalenHinweis}</p>{/if}

  <Liste beschriftung={T.quelle} wert={quelle} werte={quellen.map((q) => q.id)} name={(id) => quellen.find((q) => q.id === id)?.name ?? ''} onwahl={(q) => (gewuenscht = q)} />
  <div class="weisen" role="group" aria-label={T.quelle}>
    {#each AUSWAHL_WEISEN as weise (weise)}<button type="button" class="mal-taste" title={M.auswahlWeisen[weise]} aria-label={M.auswahlWeisen[weise]} disabled={!kannRechnen} onclick={() => rechnen(weise)}><MengenBild {weise} /></button>{/each}
  </div>
  <Regler beschriftung={M.auswahl.kante} wert={studio.auswahlKante} min={0} max={100} schritt={1} anzeige={String(studio.auswahlKante)} onwert={(x) => (studio.auswahlKante = x)} />

  {#if quelle === 'muster'}
    <h3 class="mal-abschnitt">{T.muster}</h3>
    <div class="reihe">
      {#each MUSTER_ARTEN.filter((a) => a !== 'kachel') as art (art)}{@render muster(art, T.arten[art])}{/each}
      {#each studio.wahl.eigeneMuster as k (k.id)}{@render muster('kachel', T.arten.kachel, k.id)}{/each}
      {@render taste('fa-solid fa-plus', T.kachelDazu, kachel)}
      {#if w.art === 'kachel'}{@render taste('fa-solid fa-minus', T.kachelWeg, () => { studio.wahl.eigeneMuster = studio.wahl.eigeneMuster.filter((k) => k.id !== w.kachel); studio.wahl.muster = { ...w, art: 'punkte', kachel: undefined }; })}{/if}
    </div>
    <Regler beschriftung={T.abstand} wert={w.abstand} min={MUSTER_GRENZEN.abstand.min} max={MUSTER_GRENZEN.abstand.max} schritt={1} anzeige="{Math.round(w.abstand)} px" onwert={(abstand) => (studio.wahl.muster = { ...w, abstand })} />
    {#if w.art !== 'kachel'}<Regler beschriftung={T.anteil} wert={w.anteil} min={MUSTER_GRENZEN.anteil.min} max={MUSTER_GRENZEN.anteil.max} schritt={0.01} anzeige={prozent(w.anteil)} onwert={(anteil) => (studio.wahl.muster = { ...w, anteil })} />{/if}
    <Regler beschriftung={T.winkel} wert={w.winkel} min={0} max={180} schritt={1} anzeige="{Math.round(w.winkel)}°" onwert={(winkel) => (studio.wahl.muster = { ...w, winkel })} />
  {/if}
</div>

<style>
  .stand { min-height: 36px; }
  .kt-knopf { justify-content: center; }
  .weisen { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 3px; }
  .weisen .mal-taste { width: 100%; background: var(--kt-flaeche-hover); }
  .weisen .mal-taste:hover, .weisen .mal-taste:focus-visible { background: var(--kt-flaeche-aktiv); }
  .reihe { display: flex; flex-wrap: wrap; gap: 3px; align-items: center; }
  .muster { width: 34px; height: 34px; padding: 3px; border: 0; border-radius: 5px; background: var(--kt-flaeche-hover); color: var(--kt-text); }
  .muster.an { background: var(--kt-akzent-flaeche); color: var(--kt-akzent); }
  .muster canvas { display: block; width: 28px; height: 28px; border-radius: 3px; }
</style>
