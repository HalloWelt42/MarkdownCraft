<!--
  Seite "Begriffe" des Bereichs (Adresse `~begriffe`): Liste mit Suche; je Begriff Ziel, Varianten,
  Beschreibung und Zahl der Verwendungen, Aktionen Umbenennen, Umlenken, Zusammenlegen, Andere Mappe, Entfernen (mit
  Vorschau der Stellen) und Anlegen. Gibt es Begriffe für Mappen, gliedert sich die Liste nach dem ganzen
  Bereich und den Mappen, darüber eine Wahl zum Eingrenzen.
-->
<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import type { Begriff } from '../../kern/vertrag';
  import { T } from '../../texte/huelle';
  import { begriffeFiltern, mappeAnzeige, nachMappen, namensvettern } from '../logik/begriffe';
  import { mappeSchluessel } from '../../kern/begriffe/tabelle';
  import { bestaetigen, dialogOeffnen } from '../zustand/dialoge.svelte';
  import { melden } from '../zustand/meldungen.svelte';
  import * as aktion from '../dienste/aktionen';
  import { begriffeDienst, begriffeStand } from '../dienste/begriffe.svelte';
  import Sonderkopf from '../kopf/Sonderkopf.svelte';
  import BegriffZeile from './BegriffZeile.svelte';
  import { begriffWunschNehmen } from '../zustand/begriffeSicht.svelte';

  // "In Begriffe zeigen" aus der Linkvorschau: eingegrenzt auf die Mappe, der Name in der Suche.
  const wunsch = begriffWunschNehmen();
  let suche = $state(wunsch?.name ?? '');
  /** Eingrenzen auf eine Mappe (`''` ganzer Bereich); null zeigt alle. */
  let eingegrenzt = $state<string | null>(wunsch ? wunsch.mappe : null);
  const schreibbar = $derived(!!arbeitsbereich.zustand.bereich?.faehigkeiten.schreiben);

  const alle = $derived.by((): Begriff[] => {
    void begriffeStand.n;
    void arbeitsbereich.zustand.baum;
    return begriffeDienst.liste();
  });
  /** Mit Mappen: Es gibt mindestens einen Begriff, der nur in einer Mappe gilt. */
  const mitMappen = $derived(alle.some((b) => b.mappe !== ''));
  const gruppenAlle = $derived(nachMappen(alle));
  const gezeigt = $derived(eingegrenzt === null || !mitMappen ? alle : alle.filter((b) => mappeSchluessel(b.mappe) === mappeSchluessel(eingegrenzt ?? '')));
  const liste = $derived(begriffeFiltern(gezeigt, suche));
  const gruppen = $derived(mitMappen ? nachMappen(liste) : [{ mappe: '', begriffe: liste }]);

  function mappeName(m: string): string {
    return mappeAnzeige(m, (pfad) => arbeitsbereich.knoten(pfad)?.titel);
  }

  function auchIn(b: Begriff): string {
    return namensvettern(alle, b.name, b.mappe).map((m) => (m ? mappeName(m) : T.begriffe.ganzerBereich)).join(', ');
  }

  function aendern(modus: 'umbenennen' | 'umlenken' | 'zusammenlegen' | 'mappe', b: Begriff): void {
    dialogOeffnen({ art: 'begriff', modus, name: b.name, mappe: b.mappe });
  }

  /** Neuer Begriff: "Gilt für" steht auf der eingegrenzten Mappe, sonst auf dem ganzen Bereich. */
  function anlegen(): void {
    void aktion.begriffAnlegenIn('', eingegrenzt ?? '');
  }

  async function entfernen(b: Begriff): Promise<void> {
    const dienst = begriffeDienst;
    const ja = await bestaetigen({
      titel: T.begriffe.entfernenFrage(b.name), text: T.begriffe.entfernenText, knopf: T.begriffe.entfernenKnopf, gefahr: true,
      fundstellen: dienst.folgenEntfernen(b), fundstellenTitel: T.begriffe.stellenLeer,
    });
    if (!ja) return;
    const erg = await dienst.entfernen(b);
    melden(erg.ok ? T.begriffe.entfernt(b.name) : T.begriffe.dialog.fehler, erg.ok ? 'erfolg' : 'fehler');
  }
</script>

{#snippet neu(knapp: boolean)}
  {#if schreibbar}
    <button class="kt-knopf" title={knapp ? T.begriffe.neu : undefined} aria-label={knapp ? T.begriffe.neu : undefined}
      onclick={anlegen}><i class="fa-solid fa-plus"></i>{#if !knapp}{T.begriffe.neu}{/if}</button>
  {/if}
{/snippet}

<!-- Im leeren Zustand steht "Neuer Begriff" nur in der Mitte, sonst nur im Kopf. -->
<Sonderkopf titel={T.begriffe.titel} symbol="fa-solid fa-book-bookmark" haus rechts={alle.length > 0 ? neu : undefined} />

<div class="rollbereich" id="inhalt" tabindex="-1">
  <div class="spalte">
    {#if alle.length === 0}
      <div class="leer">
        <i class="fa-solid fa-book-bookmark"></i>
        <h2>{T.begriffe.leer}</h2>
        <p>{T.begriffe.leerText}</p>
        {#if schreibbar}
          <button class="kt-knopf primaer" onclick={anlegen}><i class="fa-solid fa-plus"></i>{T.begriffe.neu}</button>
        {/if}
      </div>
    {:else}
      <input use:tastatur={'suche'} class="kt-eingabe suche" type="search" bind:value={suche} placeholder={T.begriffe.suche} aria-label={T.begriffe.suche} />
      {#if mitMappen}
        <div class="mappenwahl" role="radiogroup" aria-label={T.begriffe.filter}>
          <button type="button" role="radio" aria-checked={eingegrenzt === null} class:an={eingegrenzt === null} onclick={() => (eingegrenzt = null)}>
            {T.begriffe.alle} <span class="zahl">{alle.length}</span>
          </button>
          {#each gruppenAlle as g (g.mappe)}
            <button type="button" role="radio" aria-checked={eingegrenzt !== null && mappeSchluessel(eingegrenzt) === mappeSchluessel(g.mappe)}
              class:an={eingegrenzt !== null && mappeSchluessel(eingegrenzt) === mappeSchluessel(g.mappe)} onclick={() => (eingegrenzt = g.mappe)}>
              <i class={g.mappe ? 'fa-regular fa-folder' : 'fa-solid fa-layer-group'} aria-hidden="true"></i>{g.mappe ? mappeName(g.mappe) : T.begriffe.ganzerBereich}
              <span class="zahl">{g.begriffe.length}</span>
            </button>
          {/each}
        </div>
      {/if}
      {#if liste.length === 0}
        <p class="keine">{T.begriffe.keineTreffer}</p>
      {:else}
        {#each gruppen as g (g.mappe)}
          {#if mitMappen}
            <h2 class="gruppenkopf">
              <i class={g.mappe ? 'fa-regular fa-folder' : 'fa-solid fa-layer-group'} aria-hidden="true"></i>{g.mappe ? mappeName(g.mappe) : T.begriffe.ganzerBereich}
              <span class="rest">{g.mappe ? T.begriffe.giltIn(mappeName(g.mappe)) : T.begriffe.giltUeberall}</span>
            </h2>
          {/if}
          <ul class="liste">
            {#each g.begriffe as b (`${b.mappe}\u0000${b.name}`)}
              <BegriffZeile begriff={b} {schreibbar} zusammenlegbar={alle.length > 1} mitMappen={mitMappen || begriffeDienst.mappen().length > 0}
                auchIn={auchIn(b)} onaendern={(modus) => aendern(modus, b)} onentfernen={() => entfernen(b)} />
            {/each}
          </ul>
        {/each}
      {/if}
    {/if}
  </div>
</div>

<style>
  .rollbereich { flex: 1; min-height: 0; overflow-y: auto; }
  .spalte {
    max-width: calc(var(--kt-textbreite) + 2 * var(--kt-inhalt-rand));
    margin: 0 auto;
    padding: var(--kt-inhalt-oben) var(--kt-inhalt-rand) var(--kt-abstand-6);
  }
  @media (max-width: 48rem) {
    .spalte { padding-left: var(--kt-rand-telefon); padding-right: var(--kt-rand-telefon); }
  }
  .suche { margin-bottom: var(--kt-abstand-3); }
  /* Eingrenzen nach Mappe wie im Entwurf Begriffe 01; auf dem Telefon rollt die Reihe seitlich. */
  .mappenwahl { display: flex; flex-wrap: wrap; gap: var(--kt-abstand-1); margin: calc(-1 * var(--kt-abstand-1)) 0 var(--kt-abstand-1); }
  .mappenwahl button {
    display: inline-flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    min-height: max(var(--kt-zeile), var(--kt-tippziel));
    padding: 0 var(--kt-abstand-3);
    border: 0;
    border-radius: 4px;
    background: var(--kt-flaeche-hover);
    color: var(--kt-text-leiste);
    font-size: 0.85rem;
    white-space: nowrap;
  }
  .mappenwahl button.an { background: var(--kt-text); color: var(--kt-flaeche-inhalt); font-weight: 500; }
  .mappenwahl .zahl { opacity: 0.7; }
  @media (max-width: 48rem) {
    .mappenwahl { flex-wrap: nowrap; overflow-x: auto; margin-right: calc(-1 * var(--kt-rand-telefon)); padding-right: var(--kt-rand-telefon); }
  }
  .gruppenkopf {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    margin: var(--kt-abstand-4) 0 0;
    padding-bottom: var(--kt-abstand-1);
    border-bottom: 1px solid var(--kt-linie-stark);
    color: var(--kt-text-gedimmt);
    font-size: 0.8rem;
    font-weight: 600;
    letter-spacing: 0.02em;
  }
  .gruppenkopf i { width: 1rem; text-align: center; }
  .gruppenkopf .rest { margin-left: auto; font-weight: 400; text-align: right; }
  .liste { list-style: none; margin: 0; padding: 0; }
  .keine { color: var(--kt-text-gedimmt); }
  .leer { padding: var(--kt-abstand-6) 0; text-align: center; color: var(--kt-text-gedimmt); }
  .leer > i { font-size: 2.5rem; color: var(--kt-platzhalter); }
  .leer h2 { margin: var(--kt-abstand-3) 0 var(--kt-abstand-1); font-size: 1.1rem; font-weight: 500; color: var(--kt-text); }
  .leer p { margin: 0 auto var(--kt-abstand-3); max-width: 26rem; font-size: 0.9rem; }
</style>
