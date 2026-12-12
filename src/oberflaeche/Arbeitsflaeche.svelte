<!--
  Arbeitsfläche bei offenem Bereich: Seitenleiste, Hauptbereich (Kopf, optionale Werkzeugleiste,
  rollender Inhalt, Gliederung, Suchen und Ersetzen, optionale Statusleiste). Statt der Seite stehen dort
  die Begriffe oder die Handschrift, wenn die Adresse sie nennt; eine Handschrift-Notiz zeigt nur die Schreibseite mit
  ihrer eigenen Kopfleiste. Ist die Bildschirmtastatur offen und wird im Inhalt
  geschrieben, weichen Kopf, Werkzeugleiste und Statusleiste der schmalen Leiste über der Tastatur. Mit dem
  Stift steht an derselben Stelle das Schreibfeld. Mit "Seiten in Tabs öffnen" steht über allem die
  Tab-Leiste. Im Fokus treten Tab-Leiste und Kopf zurück und erscheinen, wenn der Zeiger über sie fährt oder die
  Tastatur hineinführt; Werkzeugleiste und Statusleiste fehlen, nur der Text bleibt.
-->
<script lang="ts">
  import Werkzeugleiste from '../editor/menues/Werkzeugleiste.svelte';
  import SuchenErsetzen from '../editor/menues/SuchenErsetzen.svelte';
  import { arbeitsbereich } from '../kern/arbeitsbereich.svelte';
  import { dokumente } from '../kern/dokument.svelte';
  import { einstellungen } from '../kern/einstellungen.svelte';
  import { T } from '../texte/huelle';
  import { anzeige } from './zustand/anzeige.svelte';
  import { sitzung } from './zustand/sitzung.svelte';
  import { gliederungSichtbar, gliederungZeigen, kommentareSichtbar, leisteSichtbar, leisteZeigen } from './zustand/flaechen';
  import * as aktion from './dienste/aktionen';
  import Seitenkopf from './kopf/Seitenkopf.svelte';
  import TabLeiste from './kopf/TabLeiste.svelte';
  import Seitenleiste from './leiste/Seitenleiste.svelte';
  import Gliederung from './seite/Gliederung.svelte';
  import Kommentarspalte from './kommentare/Kommentarspalte.svelte';
  import Seite from './seite/Seite.svelte';
  import Statusleiste from './seite/Statusleiste.svelte';
  import FesterEditor from './bausteine/FesterEditor.svelte';
  import Begriffe from './begriffe/Begriffe.svelte';
  import HandschriftUebersicht from './handschrift/Uebersicht.svelte';
  import Tastaturleiste from './seite/Tastaturleiste.svelte';
  import Schreibfeld from './seite/Schreibfeld.svelte';
  import { tastatur } from './zustand/tastatur.svelte';
  import { schreibfeldMoeglich, stift } from './zustand/schreibfeld.svelte';
  import Schreibseite from './schreibseite/Schreibseite.svelte';
  import { istTelefon } from './schreibseite/geraet';
  import { ART_SYMBOL, artKlasse } from './logik/arten';
  import { fokusWirkt } from './zustand/schreibansicht';
  import { hintergrundSchliesst, meldungenAusweichen, RAHMEN_UNTEN } from './bausteine/schicht.svelte';

  const dok = $derived(dokumente.zustand.aktuell);
  const leisteOffen = $derived(leisteSichtbar());
  const gliederungOffen = $derived(gliederungSichtbar());
  const kommentareOffen = $derived(kommentareSichtbar());
  /** Kommentarspalte über dem Text: Sie beginnt unter Seitenkopf und Werkzeugleiste, siehe `.zeile`. */
  const kommentareDarueber = $derived(!!dok && kommentareOffen && anzeige.kommentareUeberlagert && !anzeige.kommentareUnten);
  const mitOrdner = $derived(!!arbeitsbereich.zustand.bereich?.faehigkeiten.ordner && !!arbeitsbereich.zustand.bereich?.faehigkeiten.schreiben);
  const editor = $derived(sitzung.editor);
  const schlank = $derived(!!dok && tastatur.schlank);
  /** Schreibfeld unten an der Stelle der Tastatur; die Statusleiste weicht ihm. */
  const schreiben = $derived(stift.offen && schreibfeldMoeglich());
  const handschrift = $derived(dok?.art === 'handschrift');
  /** Am Telefon zeichnet nichts: dort keine neue Handschrift-Notiz. */
  const telefon = istTelefon();
  const fokus = $derived(fokusWirkt());

  function zumInhalt(e: MouseEvent): void {
    e.preventDefault();
    document.getElementById('inhalt')?.focus();
  }
</script>

<div class="flaeche">
  <!-- Mit <base href="/"> wäre "#inhalt" ein Sprung zur Startseite: Fokus direkt setzen. -->
  <a class="kt-unsichtbar sprung" href="#inhalt" onclick={zumInhalt}>{T.app.springen}</a>
  {#if leisteOffen}
    {#if anzeige.leisteUeberlagert && !sitzung.leisteWeicht}
      <div class="abdunkeln" role="presentation"
        use:hintergrundSchliesst={{ schliessen: () => leisteZeigen(false), flaeche: () => document.querySelector<HTMLElement>('aside.leiste') }}></div>
    {/if}
    <Seitenleiste />
  {/if}

  <main class="haupt" class:fokus>
    {#if !schlank}
      <TabLeiste />
    {/if}
    {#if sitzung.sonderansicht?.art === 'begriffe'}
      <Begriffe />
    {:else if sitzung.sonderansicht?.art === 'handschrift'}
      {#key sitzung.sonderansicht.pfad}
        <HandschriftUebersicht pfad={sitzung.sonderansicht.pfad} />
      {/key}
    {:else if handschrift}
      <!-- Handschrift-Notiz: nur die Schreibseite mit ihrer eigenen Kopfleiste, ohne Seitenkopf. -->
      {#key dokumente.zustand.aktuell}
        <Schreibseite />
      {/key}
    {:else}
    {#if !schlank}
      <Seitenkopf />
    {/if}
    {#if dok && editor && einstellungen.werkzeugleiste && sitzung.ansicht === 'bearbeiten' && !schlank && !fokus}
      {#key editor}
        <FesterEditor {editor}>
          {#snippet children(ed)}
            <div class="werkzeugleiste kt-nicht-drucken"><Werkzeugleiste editor={ed} /></div>
          {/snippet}
        </FesterEditor>
      {/key}
    {/if}
    <div class="zeile" class:kommentare-darueber={kommentareDarueber}>
      {#if dok}
        <!-- Neu aufbauen nur beim Öffnen einer anderen Seite; Umbenennen ändert den Pfad am selben Dokument. -->
        {#key dokumente.zustand.aktuell}
          <Seite />
        {/key}
      {:else}
        <!-- Ohne offene Seite: beide Wege zu einer neuen Seite gleichwertig, im leeren Bereich als erste. -->
        {@const leer = !arbeitsbereich.zustand.laedt && arbeitsbereich.zustand.baum.length === 0}
        <div class="keine">
          <i class="fa-regular fa-file-lines"></i>
          <h2>{leer ? T.leiste.keineSeiten : T.seite.keineSeite}</h2>
          {#if !leer}<p>{T.seite.keineSeiteText}</p>{/if}
          {#if mitOrdner}
            <div class="wahl">
              <button class="kt-wahltaste {artKlasse('markdown')}" onclick={() => aktion.neueSeite(null)}>
                <i class={ART_SYMBOL.markdown}></i>{leer ? T.leiste.ersteSeite : T.leiste.neueSeite}
              </button>
              {#if !telefon}
                <button class="kt-wahltaste {artKlasse('handschrift')}" onclick={() => aktion.neueHandschrift(null)}>
                  <i class={ART_SYMBOL.handschrift}></i>{leer ? T.schreibseite.ersteNotiz : T.schreibseite.neuAnlegen}
                </button>
              {/if}
            </div>
          {/if}
        </div>
      {/if}
      {#if dok && gliederungOffen}
        {#if anzeige.gliederungUeberlagert}
          <div class="abdunkeln" role="presentation"
            use:hintergrundSchliesst={{ schliessen: () => gliederungZeigen(false), flaeche: () => document.querySelector<HTMLElement>('aside.gliederung') }}></div>
        {/if}
        <Gliederung />
      {/if}
      {#if dok && kommentareOffen}
        <Kommentarspalte />
      {/if}
    </div>
    {#if dok && editor && sitzung.suchenOffen && sitzung.ansicht !== 'quelltext'}
      {#key editor}
        <FesterEditor {editor}>
          {#snippet children(ed)}
            <div class="suchen kt-nicht-drucken" use:meldungenAusweichen={{ unten: RAHMEN_UNTEN }}>
              <SuchenErsetzen editor={ed} beiSchliessen={() => (sitzung.suchenOffen = false)} />
            </div>
          {/snippet}
        </FesterEditor>
      {/key}
    {/if}
    {#if schlank}
      <Tastaturleiste />
    {:else if schreiben}
      <Schreibfeld />
    {:else if dok && einstellungen.statusleiste && !fokus}
      <Statusleiste />
    {/if}
    {/if}
  </main>
</div>

<style>
  .flaeche {
    position: relative;
    display: flex;
    height: 100%;
    overflow: hidden;
    background: var(--kt-flaeche-inhalt);
  }
  .sprung:focus {
    position: fixed;
    top: var(--kt-abstand-2);
    left: var(--kt-abstand-2);
    z-index: 80;
    width: auto;
    height: auto;
    margin: 0;
    padding: var(--kt-abstand-2) var(--kt-abstand-3);
    clip: auto;
    background: var(--kt-flaeche-schwebend);
    border-radius: 4px;
  }
  /* Überlagerungen bleiben in der Arbeitsfläche, also unter dem oberen Geräterand. */
  .abdunkeln {
    position: absolute;
    inset: 0;
    z-index: 39;
    background: var(--kt-abdunkeln);
  }
  .haupt {
    position: relative;
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    min-height: 0;
  }
  /* Fokus: Der Kopf behält seinen Platz, damit der Text nicht springt, und tritt zurück. */
  .haupt > :global(:is(.kopf, .tableiste)) {
    transition: opacity 0.3s ease;
  }
  @media (hover: hover) {
    .haupt.fokus > :global(:is(.kopf, .tableiste):not(:hover):not(:focus-within)) {
      opacity: 0;
    }
  }
  /* Ohne Zeiger kein Darüberfahren: Der Kopf bleibt leise sichtbar, damit der Weg hinaus zu finden ist. */
  @media (hover: none) {
    .haupt.fokus > :global(:is(.kopf, .tableiste):not(:focus-within)) {
      opacity: 0.35;
    }
  }
  .werkzeugleiste {
    flex: none;
    min-width: 0;
    overflow-x: auto;
    padding: 0 var(--kt-abstand-3) var(--kt-abstand-1);
    border-bottom: 1px solid var(--kt-linie);
  }
  @media (max-width: 48rem) {
    .werkzeugleiste { padding-left: var(--kt-rand-telefon); padding-right: var(--kt-rand-telefon); }
  }
  .zeile {
    display: flex;
    flex: 1;
    min-height: 0;
  }
  /*
   * Die Kommentarspalte über dem Text hat keine Abdunkelung: Man arbeitet daneben im Text weiter. Läge sie über dem
   * Seitenkopf, blieben dessen Tasten rechts (Ansicht, Gliederung, Kommentare, Seitenmenü) unerreichbar, solange sie
   * offen ist. Deshalb beginnt sie unter Kopf und Werkzeugleiste.
   */
  .zeile.kommentare-darueber { position: relative; }
  /*
   * Suchen und Ersetzen schwebt oben rechts über der Seite; reicht es bis zu den Meldungen hinunter (kleines Fenster,
   * große Schrift), endet es über ihnen und rollt.
   */
  .suchen {
    position: absolute;
    top: calc(var(--kt-kopf) + var(--kt-abstand-2));
    right: var(--kt-abstand-4);
    z-index: 30;
    display: flex;
    flex-direction: column;
    max-width: calc(100% - 2 * var(--kt-abstand-4));
    max-height: calc(100% - var(--kt-kopf) - var(--kt-abstand-2) - var(--kt-meldungen-frei, 0px));
  }
  .suchen > :global(.suche) { min-height: 0; overflow-y: auto; }
  .keine {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--kt-abstand-2);
    padding: var(--kt-abstand-6) var(--kt-abstand-4);
    text-align: center;
    color: var(--kt-text-gedimmt);
  }
  .keine > i { font-size: 2.5rem; color: var(--kt-platzhalter); }
  .keine h2 { margin: var(--kt-abstand-2) 0 0; font-size: 1.1rem; font-weight: 500; color: var(--kt-text); }
  .keine p { margin: 0 0 var(--kt-abstand-2); max-width: 22rem; font-size: 0.9rem; }
  .wahl { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--kt-abstand-2); max-width: 100%; }
  @media print {
    .flaeche, .haupt, .zeile { display: block; height: auto; overflow: visible; }
  }
</style>
