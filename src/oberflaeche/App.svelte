<!--
  Wurzel der Hülle: wendet die Darstellung an (System hell/dunkel live), meldet Tasten und Befehle an,
  startet den Router (Deeplinks), zeigt Startseite, "Fortsetzen" oder Arbeitsfläche, darüber die Hilfe,
  Dialoge, Schnellsuche und Meldungen. Öffnet sich die Hilfe aus einem Dialog, liegt sie über ihm.
-->
<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { ausfuehren, istTauri, registrieren, tastenAnmelden } from '../kern/befehle';
  import { arbeitsbereich } from '../kern/arbeitsbereich.svelte';
  import { anbindungen } from '../kern/anbindungen.svelte';
  import { dokumente } from '../kern/dokument.svelte';
  import { einstellungen } from '../kern/einstellungen.svelte';
  import { anwenden } from '../themen/darstellung';
  import { passendesZweitKuerzel } from './logik/zweitKuerzel';
  import { anzeige, anzeigeVerfolgen } from './zustand/anzeige.svelte';
  import { tastaturVerfolgen } from './zustand/tastatur.svelte';
  import { dialoge, dialogOeffnen, dialogSchliessen } from './zustand/dialoge.svelte';
  import { sitzung } from './zustand/sitzung.svelte';
  import { ueberlagerungenSchliessen } from './zustand/flaechen';
  import { huellenBefehle } from './befehle';
  import { druckFarbenVerfolgen } from './dienste/export';
  import { adresse, adresseStarten } from './dienste/adresse.svelte';
  import { seitenzustandMitziehen } from './dienste/seitenzustand';
  import { rueckwegMitziehen } from './dienste/handschrift-block';
  import { schreibfeldAnbinden } from './zustand/schreibfeld.svelte';
  import { kommentareAnbinden } from './kommentare/kommentare.svelte';
  import { ohneNetzAnschliessen } from './dienste/ohne-netz.svelte';
  import { umbautenAnschliessen } from './dienste/umbauten.svelte';
  import { wartendBeiAnderenMelden } from './dienste/dienstwechsel';
  import { fokusEscAnmelden } from './zustand/schreibansicht';
  import { tabsAnbinden } from './dienste/tabs.svelte';
  import { editorEbenenVerfolgen, leistenUntenVerfolgen, spaltenVerfolgen } from './zustand/meldungsplatz.svelte';
  import { entwuerfeAnbinden } from './dienste/entwuerfe';
  import { SpeicherStoerung } from './kopf/speicherstoerung';
  import { aktuelleSpeicherAnzeige } from './kopf/kopfzustand.svelte';
  import { melden, meldungSchliessen } from './zustand/meldungen.svelte';
  import * as aktion from './dienste/aktionen';
  import { T } from '../texte/huelle';
  import Fortsetzen from './start/Fortsetzen.svelte';
  import BegriffDialog from './dialoge/BegriffDialog.svelte';
  import BegriffUmzugDialog from './dialoge/BegriffUmzugDialog.svelte';
  import KalenderGestalten from './kalender/KalenderGestalten.svelte';
  import { kalender } from './kalender/kalender.svelte';
  // Erinnerungen des Kalenders melden sich, solange MarkdownCraft offen ist (meldet sich beim Öffnen eines Bereichs an).
  import './kalender/erinnern.svelte';
  import Arbeitsflaeche from './Arbeitsflaeche.svelte';
  import Meldungen from './Meldungen.svelte';
  import AufnahmeLeiste from './tonnotizen/AufnahmeLeiste.svelte';
  import OrdnerFenster from './tonnotizen/OrdnerFenster.svelte';
  import TonnotizWahl from './tonnotizen/TonnotizWahl.svelte';
  import { tonnotizenAnbinden } from './tonnotizen/notizen.svelte';
  import { verwendungAnbinden } from './tonnotizen/verwendung';
  import { AUSGABE } from '$ausgabe';
  import VorleseLeiste from './vorlesen/VorleseLeiste.svelte';
  import RechtsklickMenue from './kopf/RechtsklickMenue.svelte';
  import { rechtsklickAnbinden } from './zustand/rechtsklick.svelte';
  import { SPRACHDIENSTE_MOEGLICH } from './dienste/sprachdienst.svelte';
  import Startseite from './start/Startseite.svelte';
  import Bestaetigung from './dialoge/Bestaetigung.svelte';
  import Einstellungen from './dialoge/Einstellungen.svelte';
  import Konflikt from './dialoge/Konflikt.svelte';
  import Umbauten from './dialoge/Umbauten.svelte';
  import Schnellsuche from './dialoge/Schnellsuche.svelte';
  import VerschiebenDialog from './dialoge/VerschiebenDialog.svelte';
  import Bildname from './dialoge/Bildname.svelte';
  import HandschriftWahl from './dialoge/HandschriftWahl.svelte';
  import DienstkarteWahl from './dialoge/DienstkarteWahl.svelte';
  import TextstellenWahl from './dialoge/TextstellenWahl.svelte';
  import Ungesichert from './dialoge/Ungesichert.svelte';
  import UebernehmenDialog from './dialoge/UebernehmenDialog.svelte';
  import PdfExport from './dialoge/PdfExport.svelte';
  import OrdnerZip from './dialoge/OrdnerZip.svelte';
  import SicherungEinspielen from './dialoge/SicherungEinspielen.svelte';
  import Importieren from './dialoge/Importieren.svelte';
  import SeiteUebersetzen from './dialoge/SeiteUebersetzen.svelte';
  import Hilfe from './hilfe/Hilfe.svelte';
  import { hilfe, hilfeUeberDialog } from './hilfe/zustand.svelte';
  import DialogEbene from './bausteine/DialogEbene.svelte';

  function darstellungAnwenden(): void {
    const schema = anwenden(einstellungen, anzeige.systemDunkel);
    anzeige.dunkel = schema.art === 'dunkel';
    anzeige.schema = schema.id;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', schema.farben['flaeche-leiste']);
  }

  $effect(darstellungAnwenden);

  // Rechtsklick überall mit dem Menü der Stelle, nie dem des Browsers.
  onMount(() => rechtsklickAnbinden(window));

  // Konflikt einmal von selbst zeigen, sobald er entsteht; danach über den Knopf im Kopf.
  let konfliktGezeigt = false;
  $effect(() => {
    const konflikt = dokumente.zustand.aktuell?.zustand === 'konflikt';
    if (konflikt && !konfliktGezeigt && !dialoge.offen) dialogOeffnen({ art: 'konflikt' });
    konfliktGezeigt = konflikt;
  });

  // Endgültig gescheitertes Speichern gleich als Meldung zeigen, einmal je Ursache; der Kopf zeigt es weiter.
  const speicherStoerung = new SpeicherStoerung();
  let stoerungsMeldung: number | null = null;
  $effect(() => {
    const anzeige = aktuelleSpeicherAnzeige();
    const pfad = dokumente.zustand.aktuell?.pfad;
    untrack(() => {
      const schritt = speicherStoerung.weiter(pfad, anzeige);
      if (!schritt) return;
      if (stoerungsMeldung !== null) meldungSchliessen(stoerungsMeldung);
      stoerungsMeldung = schritt.art === 'zeigen'
        ? melden(schritt.text, 'fehler', { titel: T.kopf.erneut, ausfuehren: aktion.jetztSpeichern }, { bleibt: true, geschlossen: () => (stoerungsMeldung = null) })
        : null;
    });
  });

  // Regel für automatisches Speichern geändert (Einstellungen): offene Änderungen gleich planen bzw. anhalten.
  $effect(() => {
    void dokumente.automatisch();
    untrack(() => dokumente.regelGeaendert());
  });

  // Ein zentraler Bereich ist offen: Anbindungen gleich laden, damit "/" die Karten der Dienste schon beim ersten
  // Tippen anbietet (die Liste des Menüs entsteht beim Tippen und wartet nicht auf den Zustand).
  $effect(() => {
    if (arbeitsbereich.zustand.bereich?.art === 'zentral') untrack(() => void anbindungen.starten());
  });

  // Aufteilung wechselt (Drehen, Fenstergröße): Überlagerungen schließen, damit nichts verdeckt bleibt.
  $effect(() => {
    void anzeige.aufteilung;
    ueberlagerungenSchliessen();
  });

  function zweitKuerzel(e: KeyboardEvent): void {
    if (e.defaultPrevented || e.isComposing) return;
    const treffer = passendesZweitKuerzel(e);
    if (treffer && ausfuehren(treffer.befehl)) e.preventDefault();
  }

  onMount(() => {
    const abmelden = [
      // Vor dem Öffnen der Seite: Entwürfe im Seitenkopf vom letzten Neuladen.
      entwuerfeAnbinden(),
      anzeigeVerfolgen(),
      tastaturVerfolgen(() => sitzung.editor?.tiptap.view.dom ?? null),
      registrieren(...huellenBefehle()),
      tastenAnmelden(window),
      druckFarbenVerfolgen(darstellungAnwenden),
      adresseStarten(),
      seitenzustandMitziehen(),
      rueckwegMitziehen(),
      schreibfeldAnbinden(),
      kommentareAnbinden(),
      ohneNetzAnschliessen(),
      umbautenAnschliessen(),
      ...(AUSGABE.faehigkeiten.anbindungen ? [tonnotizenAnbinden(), verwendungAnbinden()] : []),
      fokusEscAnmelden(() => !hilfe.offen),
      tabsAnbinden(),
      // Menüs des Editors weichen den Meldungen aus wie Dialoge und Menüs der Hülle, über Leisten am unteren Rand stehen
      // die Meldungen.
      editorEbenenVerfolgen(),
      leistenUntenVerfolgen(),
      spaltenVerfolgen(),
    ];
    // Wartet noch etwas bei einer anderen Adresse des Sync-Dienstes, sagt es dieselbe Meldung wie beim Wechsel.
    void wartendBeiAnderenMelden();
    // Schutz beim Verlassen und Speichern beim Wegschalten übernimmt der Dokument-Kern.
    window.addEventListener('keydown', zweitKuerzel);
    return () => {
      abmelden.forEach((f) => f());
      window.removeEventListener('keydown', zweitKuerzel);
    };
  });
</script>

<!-- Die Hilfe liegt darüber: Bereich und offene Seite bleiben dahinter erhalten (Editor, Rückgängig, Rollstand). -->
<div class="ebene" hidden={!!hilfe.offen}>
  {#if arbeitsbereich.zustand.bereich}
    <Arbeitsflaeche />
  {:else if adresse.wartet}
    <Fortsetzen wartend={adresse.wartet} />
  {:else if !adresse.startet}
    <Startseite />
  {/if}
</div>
{#if hilfe.offen}
  <Hilfe ziel={hilfe.offen} sprung={hilfe.sprung} />
{/if}

{#if sitzung.palette}
  <Schnellsuche modus={sitzung.palette.modus} text={sitzung.palette.text} />
{/if}

<!-- Liegt die Hilfe über dem offenen Dialog, ist er verborgen und bleibt offen. -->
<DialogEbene verdeckt={hilfeUeberDialog()}>
  {#if dialoge.offen?.art === 'einstellungen'}
    <Einstellungen tab={dialoge.offen.tab} />
  {:else if dialoge.offen?.art === 'bestaetigen'}
    <Bestaetigung anfrage={dialoge.offen.anfrage} antwort={dialoge.offen.antwort} />
  {:else if dialoge.offen?.art === 'konflikt'}
    <Konflikt />
  {:else if dialoge.offen?.art === 'umbauten'}
    <Umbauten />
  {:else if dialoge.offen?.art === 'pdf'}
    {#key dialoge.offen}
      <PdfExport dateityp={dialoge.offen.dateityp} />
    {/key}
  {:else if dialoge.offen?.art === 'zip'}
    {#key dialoge.offen}
      <OrdnerZip id={dialoge.offen.id} />
    {/key}
  {:else if dialoge.offen?.art === 'sicherung'}
    {#key dialoge.offen}
      <SicherungEinspielen gelesen={dialoge.offen.gelesen} dateiname={dialoge.offen.dateiname} />
    {/key}
  {:else if dialoge.offen?.art === 'uebersetzen'}
    <SeiteUebersetzen />
  {:else if dialoge.offen?.art === 'importieren'}
    {#key dialoge.offen}
      <Importieren eltern={dialoge.offen.eltern} />
    {/key}
  {:else if dialoge.offen?.art === 'verschieben'}
    <VerschiebenDialog id={dialoge.offen.id} />
  {:else if dialoge.offen?.art === 'handschrift'}
    <HandschriftWahl antwort={dialoge.offen.antwort} />
  {:else if dialoge.offen?.art === 'bildname'}
    <Bildname bild={dialoge.offen.bild} titel={dialoge.offen.titel} antwort={dialoge.offen.antwort} />
  {:else if dialoge.offen?.art === 'tonordner'}
    <OrdnerFenster onschliessen={() => (dialoge.offen = null)} aktuell={dialoge.offen.aktuell} antwort={dialoge.offen.antwort} />
  {:else if dialoge.offen?.art === 'tonnotiz'}
    <TonnotizWahl antwort={dialoge.offen.antwort} />
  {:else if dialoge.offen?.art === 'textstellen'}
    <TextstellenWahl antwort={dialoge.offen.antwort} />
  {:else if dialoge.offen?.art === 'dienstkarte'}
    {#key dialoge.offen}
      <DienstkarteWahl dienst={dialoge.offen.dienst} antwort={dialoge.offen.antwort} />
    {/key}
  {:else if dialoge.offen?.art === 'ungesichert'}
    <Ungesichert anfrage={dialoge.offen.anfrage} antwort={dialoge.offen.antwort} />
  {:else if dialoge.offen?.art === 'uebernehmen'}
    {#key dialoge.offen}
      <UebernehmenDialog quelle={dialoge.offen.quelle} />
    {/key}
  {:else if dialoge.offen?.art === 'kalender'}
    {#key dialoge.offen}
      {@const ordner = dialoge.offen.ordner}
      {@const angaben = kalender.von(ordner)}
      {#if angaben}<KalenderGestalten {ordner} {angaben} onschliessen={dialogSchliessen} />{/if}
    {/key}
  {:else if dialoge.offen?.art === 'begriff'}
    {#key dialoge.offen}
      <BegriffDialog modus={dialoge.offen.modus} name={dialoge.offen.name} mappe={dialoge.offen.mappe} vonSeite={dialoge.offen.vonSeite ?? false} />
    {/key}
  {:else if dialoge.offen?.art === 'begriffUmzug'}
    {#key dialoge.offen}
      <BegriffUmzugDialog seite={dialoge.offen.seite} ziel={dialoge.offen.ziel} wechsel={dialoge.offen.wechsel} antwort={dialoge.offen.antwort} />
    {/key}
  {/if}
  <!-- Rückfrage über dem offenen Dialog: Er bleibt darunter stehen. -->
  {#if dialoge.darueber}
    {#key dialoge.darueber}
      <Bestaetigung anfrage={dialoge.darueber.anfrage} antwort={dialoge.darueber.antwort} />
    {/key}
  {/if}
</DialogEbene>

{#if SPRACHDIENSTE_MOEGLICH}<VorleseLeiste />{/if}
{#if AUSGABE.faehigkeiten.anbindungen}<AufnahmeLeiste />{/if}
<RechtsklickMenue />
<Meldungen />

<!-- Desktop-App: natives Menü, Fenstertitel, Öffnen von außen; im Browser nie geladen. -->
{#if istTauri}
  {#await import('./tauri/TauriBruecke.svelte') then bruecke}
    <bruecke.default />
  {/await}
{/if}

<style>
  .ebene { height: 100%; }
  .ebene[hidden] { display: none; }
  /* Ohne Zeiger zum Überfahren (Telefon, Tablet) blieben Nebenwerkzeuge in "Sparsam" unsichtbar: dort immer zeigen. */
  @media (hover: none) {
    :global(html[data-dichte='sparsam'] .kt-nebenwerkzeug) {
      opacity: 1;
    }
  }
  /*
   * Ränder des Geräts (viewport-fit=cover): seitlich und oben der sichere Bereich, unten nichts (der Inhalt rollt
   * bis an die Kante). Kein Zuschlag oben: Mit der Statusleiste "default" beginnt die Home-Bildschirm-App ohnehin unter
   * ihr, ein fester Rand kostete dort nur Platz.
   * Die Höhe folgt dem sichtbaren Bereich, damit die Bildschirmtastatur den Kopf nicht wegschiebt.
   */
  /*
   * Seitenrand auf dem Telefon (unter 48rem): ein Rand je Seite für Inhalt, Kopf und Leisten, damit Titel,
   * Text und Leisten fluchten. Die Rinne für den Griff am Block entfällt dort zugunsten der Textbreite.
   */
  :global(:root) {
    --kt-rand-telefon: 1rem;
    --kt-rand-oben: env(safe-area-inset-top, 0px);
    --kt-rand-links: env(safe-area-inset-left, 0px);
    --kt-rand-rechts: env(safe-area-inset-right, 0px);
  }
  :global(html), :global(body) {
    overflow: hidden;
    overscroll-behavior: none;
  }
  :global(#kt-app) {
    height: var(--kt-sichtbar-hoehe, 100%);
    padding: var(--kt-rand-oben) var(--kt-rand-rechts) 0 var(--kt-rand-links);
  }
  @media print {
    :global(html), :global(body), :global(#kt-app) {
      height: auto;
      overflow: visible;
      padding: 0;
    }
  }
</style>
