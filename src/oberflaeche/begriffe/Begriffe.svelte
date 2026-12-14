<!--
  Seite "Begriffe" des Bereichs (Adresse `~begriffe`): Liste mit Suche; je Begriff Ziel, Varianten,
  Beschreibung und Zahl der Verwendungen, Aktionen Umbenennen, Umlenken, Zusammenlegen, Entfernen (mit
  Vorschau der Stellen) und Anlegen.
-->
<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import type { Begriff } from '../../kern/vertrag';
  import { T } from '../../texte/huelle';
  import { begriffeFiltern } from '../logik/begriffe';
  import { bestaetigen, dialogOeffnen } from '../zustand/dialoge.svelte';
  import { melden } from '../zustand/meldungen.svelte';
  import * as aktion from '../dienste/aktionen';
  import { begriffeDienst, begriffeStand } from '../dienste/begriffe.svelte';
  import Sonderkopf from '../kopf/Sonderkopf.svelte';
  import BegriffZeile from './BegriffZeile.svelte';

  let suche = $state('');
  const schreibbar = $derived(!!arbeitsbereich.zustand.bereich?.faehigkeiten.schreiben);

  const alle = $derived.by((): Begriff[] => {
    void begriffeStand.n;
    void arbeitsbereich.zustand.baum;
    return begriffeDienst.liste();
  });
  const liste = $derived(begriffeFiltern(alle, suche));

  function aendern(modus: 'umbenennen' | 'umlenken' | 'zusammenlegen', b: Begriff): void {
    dialogOeffnen({ art: 'begriff', modus, name: b.name });
  }

  async function entfernen(b: Begriff): Promise<void> {
    const dienst = begriffeDienst;
    const ja = await bestaetigen({
      titel: T.begriffe.entfernenFrage(b.name), text: T.begriffe.entfernenText, knopf: T.begriffe.entfernenKnopf, gefahr: true,
      fundstellen: dienst.folgenEntfernen(b.name), fundstellenTitel: T.begriffe.stellenLeer,
    });
    if (!ja) return;
    const erg = await dienst.entfernen(b.name);
    melden(erg.ok ? T.begriffe.entfernt(b.name) : T.begriffe.dialog.fehler, erg.ok ? 'erfolg' : 'fehler');
  }
</script>

{#snippet neu(knapp: boolean)}
  {#if schreibbar}
    <button class="kt-knopf" title={knapp ? T.begriffe.neu : undefined} aria-label={knapp ? T.begriffe.neu : undefined}
      onclick={() => aktion.begriffAnlegen()}><i class="fa-solid fa-plus"></i>{#if !knapp}{T.begriffe.neu}{/if}</button>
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
          <button class="kt-knopf primaer" onclick={() => aktion.begriffAnlegen()}><i class="fa-solid fa-plus"></i>{T.begriffe.neu}</button>
        {/if}
      </div>
    {:else}
      <input use:tastatur={'suche'} class="kt-eingabe suche" type="search" bind:value={suche} placeholder={T.begriffe.suche} aria-label={T.begriffe.suche} />
      {#if liste.length === 0}
        <p class="keine">{T.begriffe.keineTreffer}</p>
      {:else}
        <ul class="liste">
          {#each liste as b (b.name)}
            <BegriffZeile begriff={b} {schreibbar} zusammenlegbar={alle.length > 1} onaendern={(modus) => aendern(modus, b)} onentfernen={() => entfernen(b)} />
          {/each}
        </ul>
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
  .liste { list-style: none; margin: 0; padding: 0; }
  .keine { color: var(--kt-text-gedimmt); }
  .leer { padding: var(--kt-abstand-6) 0; text-align: center; color: var(--kt-text-gedimmt); }
  .leer > i { font-size: 2.5rem; color: var(--kt-platzhalter); }
  .leer h2 { margin: var(--kt-abstand-3) 0 var(--kt-abstand-1); font-size: 1.1rem; font-weight: 500; color: var(--kt-text); }
  .leer p { margin: 0 auto var(--kt-abstand-3); max-width: 26rem; font-size: 0.9rem; }
</style>
