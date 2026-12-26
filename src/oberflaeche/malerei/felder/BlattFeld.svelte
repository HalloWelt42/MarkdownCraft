<!-- Maße der Leinwand mit der Folge für die Zahl der Ebenen, bevor sie gelten. -->
<script lang="ts">
  import { tastatur } from '../../../kern/tastaturart';
  import { hoechstEbenen, MALEREI } from '../../../malerei/vorgaben';
  import { M } from '../../../texte/malerei';
  import { melden } from '../../zustand/meldungen.svelte';
  import type { Studio } from '../studio.svelte';

  let { studio }: { studio: Studio } = $props();
  /** A4 trifft mit dem Maßstab neuer Bilder, 10 Pixel je Millimeter, das Papier genau. */
  const VORLAGEN = { tablet: [2048, 1536], quadrat: [2048, 2048], a4: [2970, 2100], breit: [2560, 1440], gross: [4096, 3072] } as const;
  const { min, max } = MALEREI.blatt;

  // svelte-ignore state_referenced_locally
  let breite = $state(studio.bild.breite);
  // svelte-ignore state_referenced_locally
  let hoehe = $state(studio.bild.hoehe);
  let mitwachsen = $state(false);

  const gueltig = $derived([breite, hoehe].every((w) => Number.isInteger(w) && w >= min && w <= max));
  const passen = $derived(gueltig ? hoechstEbenen(breite, hoehe) : 0);
  const zuViele = $derived(gueltig && studio.plaetze > passen);
  const anders = $derived(breite !== studio.bild.breite || hoehe !== studio.bild.hoehe);

  // Drehen, Zuschneiden und Rückgängig ändern die Maße auch ohne dieses Feld. Über die Zahlen selbst, denn das Bild
  // wechselt auch beim Speichern, und Getipptes soll dabei stehen bleiben.
  const jetzt = $derived(`${studio.bild.breite} ${studio.bild.hoehe}`);
  $effect(() => {
    [breite, hoehe] = jetzt.split(' ').map(Number);
  });

  const UMBAUTEN = [
    { titel: M.blatt.links, symbol: 'fa-rotate-left', tun: () => void studio.blattDrehen(false) },
    { titel: M.blatt.rechts, symbol: 'fa-rotate-right', tun: () => void studio.blattDrehen(true) },
    { titel: M.blatt.waagrecht, symbol: 'fa-arrows-left-right', tun: () => void studio.blattSpiegeln(true) },
    { titel: M.blatt.senkrecht, symbol: 'fa-arrows-up-down', tun: () => void studio.blattSpiegeln(false) },
  ];
  function uebernehmen(): void {
    void studio.massAendern(breite, hoehe, mitwachsen);
  }
</script>

<div class="mal-inhalt">
  <div class="mal-reihe-tasten">
    {#each UMBAUTEN as u (u.titel)}<button type="button" class="mal-taste" title={u.titel} aria-label={u.titel} disabled={!studio.bereit} onclick={u.tun}><i class="fa-solid {u.symbol}" aria-hidden="true"></i></button>{/each}
    <button type="button" class="mal-taste" title={studio.hatAuswahl ? M.blatt.aufAuswahl : M.blatt.erstWaehlen} aria-label={M.blatt.aufAuswahl} disabled={!studio.hatAuswahl || !studio.bereit} onclick={() => void studio.blattZuschneiden()}><i class="fa-solid fa-crop-simple" aria-hidden="true"></i></button>
  </div>
  <div class="mal-wahl" role="group">
    {#each Object.entries(VORLAGEN) as [id, [b, h]] (id)}
      <button type="button" class:an={breite === b && hoehe === h} title="{b} x {h}" onclick={() => ([breite, hoehe] = [b, h])}>{M.blatt.vorlagen[id as keyof typeof VORLAGEN]}</button>
    {/each}
  </div>
  <div class="mal-zeile">
    <label class="fuellt"><span class="mal-hinweis">{M.blatt.breite}</span><input use:tastatur={'zahl'} class="mal-eingabe" type="number" {min} {max} bind:value={breite} /></label>
    <button type="button" class="mal-taste tausch" title={M.blatt.drehen} aria-label={M.blatt.drehen} onclick={() => ([breite, hoehe] = [hoehe, breite])}><i class="fa-solid fa-right-left" aria-hidden="true"></i></button>
    <label class="fuellt"><span class="mal-hinweis">{M.blatt.hoehe}</span><input use:tastatur={'zahl'} class="mal-eingabe" type="number" {min} {max} bind:value={hoehe} /></label>
  </div>
  <p class="mal-hinweis" class:warnung={!gueltig || zuViele}>{!gueltig ? M.blatt.grenze(min, max) : zuViele ? M.blatt.zuViele(studio.plaetze, passen) : M.blatt.ebenen(passen)}</p>
  {#if anders}
    <h3 class="mal-abschnitt">{M.blatt.inhalt}</h3>
    <div class="mal-wahl" role="group">
      <button type="button" class:an={!mitwachsen} aria-pressed={!mitwachsen} onclick={() => (mitwachsen = false)}>{M.blatt.zuschneiden}</button>
      <button type="button" class:an={mitwachsen} aria-pressed={mitwachsen} onclick={() => (mitwachsen = true)}>{M.blatt.skalieren}</button>
    </div>
    <button type="button" class="kt-knopf primaer" disabled={!gueltig || zuViele} onclick={uebernehmen}>{M.uebernehmen}</button>
  {/if}
  <button type="button" class="kt-knopf" disabled={!gueltig || (studio.wahl.blatt.breite === breite && studio.wahl.blatt.hoehe === hoehe)} onclick={() => { studio.wahl.blatt = { breite, hoehe }; melden(M.blatt.standardGesetzt, 'erfolg'); }}>{M.blatt.standard}</button>
</div>

<style>
  label { display: flex; flex-direction: column; gap: 3px; }
  .tausch { align-self: flex-end; }
  .warnung { color: var(--kt-fehler, #c0392b); }
  .kt-knopf { justify-content: center; }
</style>
