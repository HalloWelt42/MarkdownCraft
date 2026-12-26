<!--
  Seitenleiste (nur bei Bereichen mit Ordner, im Einzeldatei-Modus gibt es sie nicht): oben der Wechsler (Speicher und Bereich) und Einklappen, Suche, Übersicht, Begriffe, Handschrift und Importieren;
  in der Mitte (rollend) Favoriten und Seitenbaum. Neues entsteht über das Plus am Kopf "Seiten" (`NeuMenue`);
  der Kopf haftet oben, damit es auch tief im Baum zur Hand ist. Unten fest Darstellung, Einstellungen und Hilfe. Rechts ein Griff
  zum Ändern der Breite.
-->
<script lang="ts">
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { befehl, gueltigesKuerzel } from '../../kern/befehle';
  import { T } from '../../texte/huelle';
  import { M } from '../../texte/malerei';
  import { neuesBild } from '../malerei/bilder.svelte';
  import Schwebend from '../bausteine/Schwebend.svelte';
  import Tasten from '../bausteine/Tasten.svelte';
  import { anzeige, LEISTE_BREITE, leisteBreiteBegrenzen } from '../zustand/anzeige.svelte';
  import { dialogOeffnen } from '../zustand/dialoge.svelte';
  import { sitzung } from '../zustand/sitzung.svelte';
  import * as aktion from '../dienste/aktionen';
  import { inNeuemTab, klickWillNeuenTab } from '../dienste/tabs.svelte';
  import { leisteUmschalten, paletteOeffnen } from '../befehle';
  import { hilfeOeffnen } from '../hilfe/zustand.svelte';
  import { knotenAnzeige } from '../logik/baum';
  import DarstellungsWahl from './DarstellungsWahl.svelte';
  import NeuMenue from './NeuMenue.svelte';
  import Seitenbaum from './Seitenbaum.svelte';
  import TonAbschnitt from '../tonnotizen/TonAbschnitt.svelte';
  import { AUSGABE } from '$ausgabe';
  import Wechsler from './Wechsler.svelte';
  import { istTelefon } from '../schreibseite/geraet';
  import { istHandschriftKnoten, ohneKalender } from '../../kern/seitenbaum';
  import { kalenderBereich } from '../kalender/kalenderbereich.svelte';
  import { ART_SYMBOL, artKlasse, artVonKnoten } from '../logik/arten';
  import { meldungenAusweichen, RAHMEN_UNTEN, spalteNeben } from '../bausteine/schicht.svelte';
  import { meldungsplatz } from '../zustand/meldungsplatz.svelte';

  /** Am Telefon zeichnet nichts: dort gibt es keine neue Handschrift-Notiz. */
  const telefon = istTelefon();

  const bereich = $derived(arbeitsbereich.zustand.bereich);
  const mitOrdner = $derived(!!bereich?.faehigkeiten.ordner && !!bereich?.faehigkeiten.schreiben);
  /**
   * Kalender erscheinen nur in der Übersicht: Im Kalender-Bereich gibt es keinen Abschnitt "Seiten" und nichts
   * zum Anlegen (es entstünde unsichtbar im Kalender), "Übersicht" führt wie im Kopf des Kalenders zurück in den Bereich,
   * aus dem man kam. In jedem anderen Bereich fehlen Kalender im Baum und unter den Favoriten.
   */
  const imKalender = $derived(kalenderBereich.ist(bereich));
  const anlegen = $derived(mitOrdner && !imKalender);
  function uebersicht(): void {
    if (imKalender) void kalenderBereich.zurueck();
    else void aktion.uebersichtOeffnen();
  }
  const baum = $derived(ohneKalender(arbeitsbereich.zustand.baum));
  const favoriten = $derived(
    arbeitsbereich.zustand.favoriten
      .map((pfad) => ({ pfad, knoten: arbeitsbereich.knoten(pfad) }))
      .filter((f) => f.knoten && !f.knoten.kalender)
      // Name wie im Baum: gleichnamige Seiten eines Ordners (`probe.md`, `probe.txt`) mit Endung.
      .map((f) => ({ ...f, name: (f.knoten && knotenAnzeige(arbeitsbereich.zustand.baum, f.knoten.id)) || f.knoten?.titel })),
  );
  const suchKuerzel = $derived(gueltigesKuerzel(befehl('navigation.palette')?.kuerzel));
  const einstellungsKuerzel = $derived(gueltigesKuerzel(befehl('ansicht.einstellungen')?.kuerzel));
  const hilfeKuerzel = $derived(gueltigesKuerzel(befehl('hilfe.oeffnen')?.kuerzel));

  let darstellungKnopf = $state<HTMLButtonElement | null>(null);
  let rollfeld = $state<HTMLElement | null>(null);
  let neuKnopf = $state<HTMLButtonElement | null>(null);
  let neuOffen = $state(false);
  let griffAktiv = $state(false);

  function remJePixel(): number {
    return 1 / parseFloat(getComputedStyle(document.documentElement).fontSize);
  }

  function griffRunter(e: PointerEvent): void {
    if (e.button !== 0) return;
    e.preventDefault();
    const start = e.clientX;
    const breite = einstellungen.leisteBreite;
    const faktor = remJePixel();
    griffAktiv = true;
    const bewegen = (m: PointerEvent) => {
      const neu = breite + (m.clientX - start) * faktor;
      einstellungen.leisteBreite = Math.round(leisteBreiteBegrenzen(neu, anzeige.leisteHoechstens) * 4) / 4;
    };
    const hoch = () => {
      griffAktiv = false;
      window.removeEventListener('pointermove', bewegen);
      window.removeEventListener('pointerup', hoch);
    };
    window.addEventListener('pointermove', bewegen);
    window.addEventListener('pointerup', hoch);
  }

  function griffTasten(e: KeyboardEvent): void {
    const schritt = e.key === 'ArrowLeft' ? -LEISTE_BREITE.schritt : e.key === 'ArrowRight' ? LEISTE_BREITE.schritt : 0;
    if (!schritt) return;
    e.preventDefault();
    einstellungen.leisteBreite = leisteBreiteBegrenzen(einstellungen.leisteBreite + schritt, anzeige.leisteHoechstens);
  }

  const aktivPfad = $derived(aktion.sichtbareSeite());
</script>

<aside
  class="leiste kt-nicht-drucken"
  class:ueberlagert={anzeige.leisteUeberlagert}
  class:weicht={anzeige.leisteUeberlagert && sitzung.leisteWeicht}
  use:meldungenAusweichen={{ aktiv: anzeige.leisteUeberlagert || meldungsplatz.spaltenWeichen, unten: RAHMEN_UNTEN }}
  use:spalteNeben={!anzeige.leisteUeberlagert}
  style:width={anzeige.leisteUeberlagert ? undefined : `${einstellungen.leisteBreite}rem`}
  aria-label={T.leiste.seiten}
>
  <div class="oben">
    <Wechsler />
    <button class="kt-symbolknopf" title={T.leiste.einklappen} aria-label={T.leiste.einklappen} onclick={leisteUmschalten}>
      <i class="fa-solid fa-angles-left"></i>
    </button>
  </div>

  <nav class="menue">
    <button class="eintrag" onclick={() => paletteOeffnen('alles')}>
      <i class="fa-solid fa-magnifying-glass"></i><span>{T.leiste.suche}</span>
      {#if suchKuerzel}<span class="rechts kt-nebenwerkzeug"><Tasten kuerzel={suchKuerzel} /></span>{/if}
    </button>
    <!-- Übersicht aller Dokumente und Mappen. -->
    <button class="eintrag" class:aktiv={sitzung.sonderansicht?.art === 'uebersicht'} aria-current={sitzung.sonderansicht?.art === 'uebersicht' ? 'page' : undefined}
      onclick={uebersicht}>
      <i class="fa-solid fa-layer-group"></i><span>{T.uebersicht.titel}</span>
    </button>
    {#if !imKalender}
      <button class="eintrag" class:aktiv={sitzung.sonderansicht?.art === 'begriffe'} aria-current={sitzung.sonderansicht?.art === 'begriffe' ? 'page' : undefined}
        onclick={aktion.begriffeOeffnen}>
        <i class="fa-solid fa-book-bookmark"></i><span>{T.leiste.begriffe}</span>
      </button>
      <!-- Bereich Handschrift: lose Blätter und Stapel. -->
      <button class="eintrag" class:aktiv={sitzung.sonderansicht?.art === 'handschrift'} aria-current={sitzung.sonderansicht?.art === 'handschrift' ? 'page' : undefined}
        onclick={() => aktion.handschriftOeffnen()}>
        <i class="{ART_SYMBOL.handschrift} {artKlasse('handschrift')} art"></i><span>{T.handschrift.titel}</span>
      </button>
    {/if}
    {#if anlegen}
      <!-- Importieren: Dateien, Ordner oder ZIP mit Vorschau, nichts wird überschrieben. -->
      <button class="eintrag" onclick={() => dialogOeffnen({ art: 'importieren', eltern: null })}>
        <i class="fa-solid fa-file-import importieren art"></i><span>{T.importieren.leiste}</span>
      </button>
    {/if}
  </nav>

  <div class="rollfeld" bind:this={rollfeld}>
    {#if favoriten.length > 0}
      <section class="abschnitt">
        <h2 class="abschnitt-kopf">{T.leiste.favoriten}</h2>
        <ul class="favoriten">
          {#each favoriten as f (f.pfad)}
            <li>
              <button class="eintrag favorit" class:aktiv={aktivPfad === f.pfad}
                onclick={(e) => (klickWillNeuenTab(e) ? inNeuemTab(f.pfad) : aktion.seiteOeffnen(f.pfad))}
                onauxclick={(e) => { if (e.button === 1 && klickWillNeuenTab(e)) { e.preventDefault(); void inNeuemTab(f.pfad); } }}
                onmousedown={(e) => e.button === 1 && klickWillNeuenTab(e) && e.preventDefault()}>
                <span class="fav-symbol {f.knoten && artVonKnoten(f.knoten) ? `${artKlasse(artVonKnoten(f.knoten) ?? 'markdown')} mit-art` : ''}">{#if f.knoten?.symbol}{f.knoten.symbol}{:else}<i class={f.knoten && istHandschriftKnoten(f.knoten) ? 'fa-solid fa-signature' : 'fa-regular fa-file-lines'}></i>{/if}</span>
                <span class="titel">{f.name}</span>
              </button>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    {#if !imKalender}
      <section class="abschnitt">
        <div class="abschnitt-kopf mit-knopf">
          <h2>{T.leiste.seiten}</h2>
          {#if anlegen}
            <button bind:this={neuKnopf} class="kt-symbolknopf neu" title={T.leiste.neu} aria-label={T.leiste.neu} aria-haspopup="menu" aria-expanded={neuOffen}
              onclick={() => (neuOffen = !neuOffen)}>
              <i class="fa-solid fa-plus"></i>
            </button>
          {/if}
        </div>
        {#if arbeitsbereich.zustand.laedt && baum.length === 0}
          <p class="leer">{T.leiste.laedt}</p>
        {:else if baum.length === 0}
          <div class="leer">
            <p>{T.leiste.keineSeiten}</p>
            {#if mitOrdner}
              <!-- Ein leerer Bereich zeigt beide Wege zur ersten Seite, gleichwertig nebeneinander. -->
              <div class="erste">
                <button class="kt-wahltaste {artKlasse('markdown')}" onclick={() => aktion.neueSeite(null)}>
                  <i class={ART_SYMBOL.markdown}></i>{T.leiste.ersteSeite}
                </button>
                {#if !telefon}
                  <button class="kt-wahltaste {artKlasse('handschrift')}" onclick={() => aktion.neueHandschrift(null)}>
                    <i class={ART_SYMBOL.handschrift}></i>{T.schreibseite.ersteNotiz}
                  </button>
                  <button class="kt-wahltaste {artKlasse('malerei')}" onclick={() => neuesBild()}>
                    <i class={ART_SYMBOL.malerei}></i>{M.erstes}
                  </button>
                {/if}
              </div>
            {/if}
          </div>
        {:else}
          <Seitenbaum knoten={baum} {rollfeld} />
        {/if}
      </section>
      {#if AUSGABE.faehigkeiten.anbindungen}<TonAbschnitt />{/if}
    {/if}
  </div>

  <div class="unten">
    <button bind:this={darstellungKnopf} class="eintrag" aria-haspopup="dialog" aria-expanded={sitzung.darstellungOffen}
      onclick={() => (sitzung.darstellungOffen = !sitzung.darstellungOffen)}>
      <i class="fa-solid fa-palette"></i><span>{T.leiste.darstellung}</span>
    </button>
    <button class="eintrag" onclick={() => dialogOeffnen({ art: 'einstellungen', tab: 'darstellung' })}>
      <i class="fa-solid fa-gear"></i><span>{T.leiste.einstellungen}</span>
      {#if einstellungsKuerzel}<span class="rechts kt-nebenwerkzeug"><Tasten kuerzel={einstellungsKuerzel} /></span>{/if}
    </button>
    <button class="eintrag" onclick={() => hilfeOeffnen()}>
      <i class="fa-solid fa-circle-question"></i><span>{T.hilfe.titel}</span>
      {#if hilfeKuerzel}<span class="rechts kt-nebenwerkzeug"><Tasten kuerzel={hilfeKuerzel} /></span>{/if}
    </button>
  </div>

  {#if !anzeige.leisteUeberlagert}
    <!-- Fokussierbarer Trenner (Fenstertrenner nach WAI-ARIA): Pfeiltasten ändern die Breite. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div
      class="griff"
      class:aktiv={griffAktiv}
      role="separator"
      aria-orientation="vertical"
      aria-label={T.leiste.breite}
      aria-valuemin={LEISTE_BREITE.min}
      aria-valuemax={LEISTE_BREITE.max}
      aria-valuenow={einstellungen.leisteBreite}
      tabindex="0"
      onpointerdown={griffRunter}
      onkeydown={griffTasten}
    ></div>
  {/if}
</aside>

{#if neuOffen}
  <NeuMenue anker={neuKnopf} onschliessen={() => (neuOffen = false)} />
{/if}
{#if sitzung.darstellungOffen}
  <Schwebend anker={darstellungKnopf} art="popover" lage={anzeige.leisteUeberlagert ? 'oben-links' : 'rechts'} klasse="darstellung"
    beschriftung={T.darstellung.titel} onschliessen={() => (sitzung.darstellungOffen = false)}>
    <DarstellungsWahl />
    <div class="darstellung-fuss">
      <button class="kt-knopf flach" onclick={() => { sitzung.darstellungOffen = false; dialogOeffnen({ art: 'einstellungen', tab: 'darstellung' }); }}>
        <i class="fa-solid fa-gear"></i>{T.darstellung.alleEinstellungen}
      </button>
    </div>
  </Schwebend>
{/if}

<style>
  .leiste {
    position: relative;
    display: flex;
    flex-direction: column;
    flex: none;
    height: 100%;
    min-width: 0;
    background: var(--kt-flaeche-leiste);
    color: var(--kt-text-leiste);
    border-right: 1px solid var(--kt-linie);
  }
  /* Fest neben dem Inhalt, der für die Meldungen zu schmal ist: Sie weicht unten wie eine Schicht. */
  .leiste:not(.ueberlagert) { padding-bottom: var(--kt-meldungen-frei, 0px); }
  /*
   * Über der Seite liegend endet sie über den Meldungen; reicht der Platz dann nicht für alles, rollt die
   * ganze Leiste.
   */
  .leiste.ueberlagert {
    position: absolute;
    inset: 0 auto var(--kt-meldungen-frei, 0px) 0;
    height: auto;
    overflow-y: auto;
    z-index: 40;
    width: min(20rem, 88vw);
    box-shadow: var(--kt-schatten);
    transition: transform 0.15s ease-out;
  }
  /* Eine Seite wird aus dem Baum in den Text gezogen: Die Leiste gibt den Text frei, bis der Finger hochgeht. */
  .leiste.ueberlagert.weicht {
    transform: translateX(-100%);
    box-shadow: none;
  }
  .oben {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-1);
    min-height: var(--kt-kopf);
    padding: var(--kt-abstand-1) var(--kt-leiste-polster);
  }
  .menue, .unten {
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding: var(--kt-abstand-1) var(--kt-leiste-polster);
  }
  .menue { padding-bottom: var(--kt-abstand-2); border-bottom: 1px solid var(--kt-linie); }
  .unten { border-top: 1px solid var(--kt-linie); padding-top: var(--kt-abstand-2); padding-bottom: var(--kt-abstand-2); }
  .eintrag {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-3);
    width: 100%;
    min-height: max(var(--kt-zeile), var(--kt-tippziel));
    padding: 0 var(--kt-abstand-2);
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-text-leiste);
    font-size: 0.875rem;
    font-weight: 500;
    text-align: left;
  }
  .eintrag:hover, .eintrag:focus-visible, .eintrag[aria-expanded='true'] { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  .eintrag.aktiv { background: var(--kt-flaeche-aktiv); color: var(--kt-text); }
  .eintrag > i { width: 1.1rem; text-align: center; color: var(--kt-symbol); flex: none; }
  .eintrag > span:not(.rechts) { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .rechts { margin-left: auto; flex: none; }

  .rollfeld {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    /* Oben ohne Polster, sonst schiene der Baum über dem haftenden Kopf durch. */
    padding: 0 var(--kt-leiste-polster) var(--kt-abstand-4);
    scroll-padding-top: calc(max(1.75rem, var(--kt-tippziel)) + var(--kt-abstand-2));
  }
  .abschnitt:first-child { padding-top: var(--kt-abstand-2); }
  .abschnitt + .abschnitt { margin-top: var(--kt-abstand-3); }
  .abschnitt-kopf, .abschnitt-kopf h2 {
    margin: 0;
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--kt-text-gedimmt);
  }
  .abschnitt-kopf {
    display: flex;
    align-items: center;
    min-height: 1.5rem;
    padding: 0 var(--kt-abstand-2);
    margin-bottom: var(--kt-abstand-1);
  }
  .mit-knopf h2 { flex: 1; }
  .neu { width: 1.75rem; height: 1.75rem; margin-right: calc(-1 * var(--kt-abstand-1)); font-size: 0.85rem; }
  .neu[aria-expanded='true'] { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  .abschnitt-kopf.mit-knopf {
    position: sticky;
    top: 0;
    z-index: 2;
    min-height: max(1.75rem, var(--kt-tippziel));
    background: var(--kt-flaeche-leiste);
  }
  .favoriten { list-style: none; margin: 0; padding: 0; }
  .eintrag > i.art, .fav-symbol.mit-art { color: var(--kt-art); }
  .eintrag > i.importieren { color: var(--kt-akzent); }
  .erste { display: flex; flex-direction: column; align-items: stretch; gap: var(--kt-abstand-1); }
  .erste .kt-wahltaste { font-size: 0.85rem; }
  .fav-symbol { display: inline-flex; justify-content: center; width: 1.1rem; flex: none; color: var(--kt-symbol); font-size: 0.85rem; }
  .favorit .titel { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .leer {
    padding: var(--kt-abstand-2) var(--kt-abstand-2);
    color: var(--kt-text-gedimmt);
    font-size: 0.8rem;
  }
  .leer p { margin: 0 0 var(--kt-abstand-2); }

  .griff {
    position: absolute;
    top: 0;
    right: -3px;
    bottom: 0;
    width: 5px;
    cursor: col-resize;
    z-index: 2;
  }
  .griff::after {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    left: 2px;
    width: 1px;
    background: transparent;
    transition: background 0.12s;
  }
  .griff:hover::after, .griff:focus-visible::after, .griff.aktiv::after { left: 1px; width: 3px; background: var(--kt-linie-stark); }

  :global(.darstellung) {
    width: min(22rem, calc(100vw - 1rem));
    max-width: none;
    padding: var(--kt-abstand-4);
  }
  .darstellung-fuss {
    margin-top: var(--kt-abstand-3);
    padding-top: var(--kt-abstand-2);
    border-top: 1px solid var(--kt-linie);
  }
</style>
