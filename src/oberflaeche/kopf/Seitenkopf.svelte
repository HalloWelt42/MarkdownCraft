<!--
  Seitenkopf (Höhe var(--kt-kopf), keine Linie): Leiste einblenden, Startseite, Pfad, Speicherzustand, Ansicht,
  Teilung zum Abschreiben, Gliederung, Kommentare, Seitenmenü. Bleibt stehen, während der Inhalt rollt. Je nach Breite (Aufteilung) stehen die
  Ansichten mit Beschriftung, nur als Symbole oder, im schlanken Kopf des Telefons, im Seitenmenü. Passen die Zusätze
  (Netz, Speicherzustand, Ansicht, Gliederung, Kommentare) nicht neben den Mindestplatz des Pfads (gemessen), wandern sie
  ins Seitenmenü; ein Punkt am Menü zeigt dann den Zustand. Reicht es auch dann nicht, wandert das Haus als erster
  Eintrag ins Seitenmenü, und reicht es selbst dann nicht, steht vom Pfad nur noch der Titel.
  Eine Handschrift-Notiz hat keinen Seitenkopf, sondern die Kopfleiste der Schreibseite.
  Im Einzeldatei-Modus steht hier statt dessen der schlanke Kopf der Datei. Die Taste zur Startseite steht in
  beiden Köpfen an derselben Stelle, damit der Weg zurück immer erreichbar ist, auch bei zugeklappter Leiste;
  nur wenn es ganz eng ist, steht sie als erster Eintrag im Seitenmenü.
-->
<script lang="ts">
  import { dokumente } from '../../kern/dokument.svelte';
  import { T } from '../../texte/huelle';
  import { anzeige } from '../zustand/anzeige.svelte';
  import {
    gliederungMoeglich, gliederungSichtbar, gliederungUmschalten, kommentareMoeglich, kommentareSichtbar, kommentareUmschalten, leisteSichtbar,
    leisteUmschalten,
  } from '../zustand/flaechen';
  import { kommentare } from '../kommentare/kommentare.svelte';
  import { einzelModus } from '../zustand/modus';
  import * as aktion from '../dienste/aktionen';
  import AnsichtWahl from './AnsichtWahl.svelte';
  import Breadcrumbs from './Breadcrumbs.svelte';
  import Einzelkopf from './Einzelkopf.svelte';
  import MenueKnopf from './MenueKnopf.svelte';
  import Seitenmenue from './Seitenmenue.svelte';
  import Speicherzustand from './Speicherzustand.svelte';
  import Netzhinweis from './Netzhinweis.svelte';
  import { KopfPlatz } from './kopfplatz.svelte';
  import { schreibfeldUmschalten, stift, stiftImKopf } from '../zustand/schreibfeld.svelte';
  import { abschreibenMoeglich } from '../zustand/abschreiben.svelte';
  import TeilWahl from '../abschreiben/TeilWahl.svelte';

  const dok = $derived(dokumente.zustand.aktuell);
  const leisteOffen = $derived(leisteSichtbar());
  const gliederungOffen = $derived(gliederungSichtbar());
  const kommentareOffen = $derived(kommentareSichtbar());
  const kopf = $derived(anzeige.aufteilung.kopf);
  const einzeln = $derived(einzelModus());

  let menueKnopf = $state<HTMLButtonElement | null>(null);
  let menueOffen = $state(false);
  const platz = new KopfPlatz();
  const eng = $derived(platz.eng);
  const ohneHaus = $derived(platz.ohneHaus);
  const pfadUmfang = $derived(platz.nurTitel ? 'titel' : kopf === 'schlank' || eng ? 'knapp' : 'voll');
</script>

<!-- Das Haus wandert nur, wo es ein Seitenmenü gibt (mit offenem Dokument). -->
{#snippet haus(wandert: boolean)}
  <button class="kt-symbolknopf" data-kopf={wandert ? 'haus' : undefined} title={T.leiste.zurStart} aria-label={T.leiste.zurStart}
    onclick={() => void aktion.bereichSchliessen()}>
    <i class="fa-solid fa-house"></i>
  </button>
{/snippet}

{#if einzeln}
  <Einzelkopf />
{:else}
<header class="kopf kt-nicht-drucken" data-stufe={platz.stufe} {@attach platz.beobachten}>
  {#if !leisteOffen}
    <button class="kt-symbolknopf" title={T.leiste.ausklappen} aria-label={T.leiste.ausklappen} onclick={leisteUmschalten}>
      <i class={anzeige.leisteUeberlagert ? 'fa-solid fa-bars' : 'fa-solid fa-angles-right'}></i>
    </button>
  {/if}
  {#if dok}
    <div class="kt-kopf-ort" class:weg={ohneHaus} data-kopf="ort" inert={ohneHaus} aria-hidden={ohneHaus ? 'true' : undefined}>
      {@render haus(true)}
    </div>
  {:else}
    {@render haus(false)}
  {/if}
  <Breadcrumbs umfang={pfadUmfang} />
  {#if dok}
    <div class="kt-kopf-ort" class:weg={eng} data-kopf="ort" inert={eng} aria-hidden={eng ? 'true' : undefined}>
      <div class="rechts" data-kopf="zusatz">
        <Netzhinweis />
        <Speicherzustand />
        {#if kopf !== 'schlank'}
          <AnsichtWahl beschriftet={kopf === 'voll'} />
        {/if}
        {#if abschreibenMoeglich()}
          <TeilWahl beschriftet={kopf === 'voll'} />
        {/if}
        {#if stiftImKopf()}
        <button
          class="kt-symbolknopf"
          class:aktiv={stift.offen}
          title={T.schreibfeld.stift}
          aria-label={T.schreibfeld.stift}
          aria-pressed={stift.offen}
          onclick={schreibfeldUmschalten}
        >
          <i class="fa-solid fa-pen-nib"></i>
        </button>
        {/if}
        {#if gliederungMoeglich()}
        <button
          class="kt-symbolknopf"
          class:aktiv={gliederungOffen}
          title={T.kopf.gliederung}
          aria-label={T.kopf.gliederung}
          aria-pressed={gliederungOffen}
          onclick={gliederungUmschalten}
        >
          <i class="fa-solid fa-list"></i>
        </button>
        {/if}
        {#if kommentareMoeglich()}
        {@const offen = kommentare.offen}
        <button
          class="kt-symbolknopf kommentare"
          class:aktiv={kommentareOffen}
          title={offen > 0 ? T.kopf.kommentareOffen(offen) : T.kopf.kommentare}
          aria-label={offen > 0 ? T.kopf.kommentareOffen(offen) : T.kopf.kommentare}
          aria-pressed={kommentareOffen}
          onclick={kommentareUmschalten}
        >
          <i class="fa-regular fa-comment"></i>{#if offen > 0}<span class="zahl" aria-hidden="true">{offen > 99 ? '99+' : offen}</span>{/if}
        </button>
        {/if}
      </div>
    </div>
    <MenueKnopf bind:knopf={menueKnopf} offen={menueOffen} mitZustand={eng} onclick={() => (menueOffen = !menueOffen)} />
  {:else}
    <!-- Auch ohne offene Seite (leerer Bereich): Netz und "Neue Version" bleiben sichtbar. -->
    <div class="rechts"><Netzhinweis /></div>
  {/if}
</header>

{#if menueOffen}
  <Seitenmenue anker={menueKnopf} mitAnsicht={kopf === 'schlank' || eng} {eng} mitHaus={ohneHaus} onschliessen={() => (menueOffen = false)} />
{/if}
{/if}

<style>
  .kopf {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    flex: none;
    min-height: var(--kt-kopf);
    padding: var(--kt-abstand-1) var(--kt-abstand-3);
    background: var(--kt-flaeche-inhalt);
    min-width: 0;
  }
  .kommentare { position: relative; }
  /* Zahl der offenen Fäden klein in der Ecke der Taste, ohne Rahmen und Schein. */
  .kommentare .zahl {
    position: absolute;
    top: 0.1rem;
    right: 0.05rem;
    min-width: 0.9rem;
    padding: 0 0.15rem;
    border-radius: 0.45rem;
    background: var(--kt-akzent);
    color: var(--kt-akzent-text);
    font-size: 0.6rem;
    font-weight: 600;
    line-height: 0.9rem;
    text-align: center;
  }
  .rechts {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    flex: none;
  }
  @media (max-width: 48rem) {
    .kopf { padding-left: var(--kt-rand-telefon); padding-right: var(--kt-rand-telefon); }
  }
</style>
