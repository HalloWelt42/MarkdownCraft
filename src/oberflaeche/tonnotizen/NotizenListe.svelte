<!--
  Alle Tonnotizen: Suche, Ordner, neueste zuerst; der Rest lädt beim Rollen. Oben stehen Aufnahmen, die nur
  auf diesem Gerät liegen. Fehlt die Vertonung, nimmt MarkdownCraft selbst auf und sagt das.
-->
<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import { TEXTE_TON as T } from '../../texte/tonnotizen';
  import { ordnerMitInhalt } from '../../tonnotizen/modell';
  import { tonnotizenOeffnen } from '../dienste/aktionen';
  import { dialogOeffnen } from '../zustand/dialoge.svelte';
  import Sonderkopf from '../kopf/Sonderkopf.svelte';
  import HalteTaste from './HalteTaste.svelte';
  import { NotizListe } from './liste.svelte';
  import { amEnde } from './nachladen';
  import NotizZeile from './NotizZeile.svelte';
  import { tonnotizen } from './notizen.svelte';
  import { aufnehmenMoeglich, rekorder } from './rekorder.svelte';
  import { notizSymbol, unterzeile } from './zeile';

  let { ordner }: { ordner?: string } = $props();

  const liste = new NotizListe();
  const bereit = $derived(tonnotizen.bereit());
  const alleOrdner = $derived(ordnerMitInhalt(liste.ordner));
  const leererOrdner = $derived(!!ordner && liste.geladen && !tonnotizen.suche.trim() && alleOrdner.some((o) => o.ordner === ordner && o.anzahl === 0));

  $effect(() => {
    void tonnotizen.stand;
    if (!bereit) return;
    const wahl = { ordner, suche: tonnotizen.suche.trim() };
    const uhr = setTimeout(() => void liste.laden(wahl), wahl.suche ? 200 : 0);
    return () => clearTimeout(uhr);
  });
  $effect(() => () => {
    liste.abbauen();
    tonnotizen.suche = '';
  });

  async function ordnerWeg(): Promise<void> {
    if (ordner && (await tonnotizen.ordnerLoeschen(ordner))) void tonnotizenOeffnen();
  }
</script>

<Sonderkopf titel={T.titel} symbol="fa-solid fa-microphone">
  {#snippet rechts(knapp)}
    <button class="kt-knopf primaer" disabled={!aufnehmenMoeglich() || rekorder.laeuft || tonnotizen.speichert} title={aufnehmenMoeglich() ? T.neueAufnahme : T.mikrofonGehtNicht} aria-label={T.neueAufnahme}
      onclick={() => void tonnotizen.aufnehmen(ordner ?? '')}>
      <i class="fa-solid fa-microphone" aria-hidden="true"></i>{knapp ? '' : T.aufnehmen}
    </button>
  {/snippet}
</Sonderkopf>
{#if !bereit}
  <p class="hinweis" role="status"><i class="fa-solid fa-plug-circle-xmark" aria-hidden="true"></i>{T.nichtErreichbar}</p>
{/if}
<div class="rollbereich">
  <div class="spalte">
    <div class="leiste">
      <input use:tastatur={'suche'} class="kt-eingabe" type="search" bind:value={tonnotizen.suche} disabled={!bereit} placeholder={T.suchen} aria-label={T.suchen} />
      <button class="kt-knopf ordner" aria-haspopup="dialog" title={T.ordnerWaehlen} disabled={!bereit} onclick={() => dialogOeffnen({ art: 'tonordner' })}>
        <i class="fa-solid fa-folder" aria-hidden="true"></i><span>{ordner === undefined ? T.alle : ordner || T.ohneOrdner}</span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i>
      </button>
      {#if leererOrdner}
        <button class="kt-knopf" onclick={() => void ordnerWeg()}><i class="fa-solid fa-folder-minus" aria-hidden="true"></i>{T.ordnerWeg}</button>
      {/if}
    </div>
    {#each tonnotizen.wartend as a (a.id)}
      <div class="wartet">
        <NotizZeile name={a.name} unter={tonnotizen.sendet === a.id ? T.wirdGesendet : a.an && a.versucht ? T.nachfragen(a.an.name) : T.aufDemGeraet} dauer={a.dauer} wann={new Date(a.beginn)} wartet />
        <button class="kt-knopf" title={T.nachreichen} aria-label={T.nachreichen} disabled={!bereit || !!tonnotizen.sendet} onclick={() => void tonnotizen.senden(a, true)}><i class="fa-solid fa-arrow-up-from-bracket" aria-hidden="true"></i></button>
        <HalteTaste symbol="fa-solid fa-trash" titel={T.verwerfen} folgen={[T.verwerfenHalten(a.name)]} disabled={tonnotizen.sendet === a.id} onhalten={() => void tonnotizen.verwerfen(a)} />
      </div>
    {/each}
    {#each liste.eintraege as n (n.id)}
      <NotizZeile name={n.name} unter={unterzeile(n)} dauer={n.dauer} wann={n.aufgenommen} symbol={notizSymbol(n)} onclick={() => void tonnotizenOeffnen({ id: n.id })} />
    {:else}
      {#if bereit}<p class="leer">{liste.fehler || (!liste.geladen ? T.laedt : tonnotizen.suche.trim() ? T.keineTreffer : T.leer)}</p>{/if}
    {/each}
    <div use:amEnde={() => void liste.mehr()}></div>
  </div>
</div>

<style>
  .hinweis { display: flex; align-items: center; gap: var(--kt-abstand-3); flex: none; margin: 0; padding: var(--kt-abstand-2) var(--kt-inhalt-rand); background: var(--kt-box-warning-flaeche); font-size: 0.92rem; line-height: 1.4; }
  .hinweis i { color: var(--kt-box-warning); }
  .rollbereich { flex: 1; min-height: 0; overflow-x: hidden; overflow-y: auto; }
  .spalte { max-width: calc(48.75rem + 2 * var(--kt-inhalt-rand)); margin: 0 auto; padding: var(--kt-abstand-2) var(--kt-inhalt-rand) 6rem; }
  .leiste { position: sticky; top: 0; z-index: 2; display: flex; flex-wrap: wrap; gap: var(--kt-abstand-2); padding: var(--kt-abstand-2) 0; background: var(--kt-flaeche-inhalt); }
  .leiste input { flex: 2 1 12rem; min-width: 0; }
  .ordner { display: flex; align-items: center; gap: var(--kt-abstand-2); flex: 1 1 8rem; min-width: 0; }
  .ordner span { flex: 1; min-width: 0; overflow: hidden; text-align: left; text-overflow: ellipsis; white-space: nowrap; }
  .leiste > :global(*) { min-height: max(var(--kt-knopf), var(--kt-tippziel)); }
  .wartet { display: flex; align-items: center; gap: var(--kt-abstand-2); }
  .wartet :global(.kt-knopf) { min-height: max(var(--kt-knopf), var(--kt-tippziel)); }
  .leer { padding: var(--kt-abstand-4) var(--kt-abstand-2); color: var(--kt-text-gedimmt); }
  @media (max-width: 48rem) {
    .hinweis { padding-left: var(--kt-rand-telefon); padding-right: var(--kt-rand-telefon); }
    .spalte { padding-left: var(--kt-rand-telefon); padding-right: var(--kt-rand-telefon); }
  }
</style>
