<!--
  Menü "Mehr" der Schreibseite: Die Schreibseite hat keinen Seitenkopf, darum stehen hier, was er
  zeigte (das Haus steht in der Schreibleiste): Netz und Speicherzustand, im Einzeldokument "Speichern
  unter" und "Im Ordner öffnen", dazu Seitenleiste und Darstellung. Dann "Formen beim Halten", "Mit Maus
  zeichnen" (nur wo eine Maus ist), Breite einpassen, "Ganze Seite zeigen" (jedes Blatt hat Seiten), Link,
  Favorit, PDF und PNG (je Blattseite eine Seite, im Stapel und Heft wahlweise alle), InkML exportieren und
  importieren, die Datei herunterladen, dann wie bei jeder Seite Verschieben, Kopie und
  Papierkorb. Eine Seite eines Hefts (Stufe 4) hat statt Verschieben, Kopie und Papierkorb die Handlungen des Hefts: Seite davor oder
  danach einfügen, eine Stelle nach vorn oder hinten, Seite in den Papierkorb (ohne Netz ausgeblendet). Am
  Telefon (Lesefassung) entfällt, was zeichnet oder umbaut.
-->
<script lang="ts">
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { dokumente } from '../../kern/dokument.svelte';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { T } from '../../texte/huelle';
  import Pfad from '../bausteine/Pfad.svelte';
  import Schwebend from '../bausteine/Schwebend.svelte';
  import * as aktion from '../dienste/aktionen';
  import { dateiHerunterladen, pdfExportieren, pngExportieren } from '../dienste/export';
  import { machbar } from '../../kern/netz.svelte';
  import { dialogOeffnen } from '../zustand/dialoge.svelte';
  import ZustandImMenue from '../kopf/ZustandImMenue.svelte';
  import { inkmlExportieren, inkmlImportieren } from './dienst';
  import { hatMaus } from './geraet';
  import { schreibzustand } from './zustand.svelte';
  import * as heftAktion from '../handschrift/heft';
  import { hefte } from '../handschrift/hefte.svelte';
  import { leisteMoeglich, leisteSichtbar, leisteUmschalten } from '../zustand/flaechen';
  import { einzelModus } from '../zustand/modus';
  import { sitzung } from '../zustand/sitzung.svelte';
  import { imOrdnerOeffnen, ordnerZugaenglich, speicherOrte, speichernUnterOeffnen } from '../start/oeffnen';
  import { speicherwahl } from '../dienste/speicherwahl.svelte';
  import { erreichbareSpeicher } from '../dienste/uebernehmen';

  interface Props {
    anker: HTMLElement | null;
    /** Lesefassung (Telefon): nichts, was zeichnet oder umbaut. */
    lesen: boolean;
    onschliessen: () => void;
  }

  let { anker, lesen, onschliessen }: Props = $props();

  const maus = hatMaus();
  const dok = $derived(dokumente.zustand.aktuell);
  const bereich = $derived(arbeitsbereich.zustand.bereich);
  const id = $derived(aktion.offeneSeitenId());
  const imBaum = $derived(!!dok?.pfad && !!id);
  const favorit = $derived(!!dok?.pfad && arbeitsbereich.zustand.favoriten.includes(dok.pfad));
  const umbau = $derived(!!bereich?.faehigkeiten.schreiben && !!bereich?.faehigkeiten.ordner);
  const lesbar = $derived(!schreibzustand.unlesbar);
  const einzeln = $derived(einzelModus());
  /** Im Einzeldokument: "Speichern unter", wo ein Ort bereitsteht, und "Im Ordner öffnen". */
  const orte = $derived(einzeln ? [...speicherOrte(), ...erreichbareSpeicher(speicherwahl.spalten)] : []);
  const mitOrdner = $derived(einzeln && ordnerZugaenglich(bereich));
  const leisteOffen = $derived(leisteSichtbar());
  /** Seite eines Hefts (Stufe 4): Heft, Seiten und Stelle. */
  /** Buchseite: Ablage und PDF gehören zum Buch, hier steht nur, was Schreiben und Ansicht betrifft. */
  const buch = $derived.by(() => {
    void schreibzustand.stand;
    return !!schreibzustand.flaeche?.blatt.buch;
  });
  const heftU = $derived(dok?.pfad ? hefte.umgebung(dok.pfad) : undefined);

  function tun(handlung: () => unknown): void {
    onschliessen();
    void handlung();
  }
</script>

<!-- Haken bündig rechts, in derselben Spalte wie der Haken der Schalter (Fokus, Schreibmaschine). -->
{#snippet haken()}<i class="fa-solid fa-check"></i>{/snippet}

<Schwebend {anker} {onschliessen} lage="unten-rechts" beschriftung={T.schreibseite.mehr} klasse="seitenmenue">
  {#if dok}<ZustandImMenue {tun} />{/if}
  {#if orte.length > 0}
    <MenueEintrag symbol="fa-regular fa-floppy-disk" titel={T.einzel.speichernUnter} role="menuitem" aria-haspopup="dialog" onclick={() => tun(speichernUnterOeffnen)} />
  {/if}
  {#if mitOrdner}
    <MenueEintrag symbol="fa-regular fa-folder-open" titel={T.einzel.imOrdnerOeffnen} role="menuitem" onclick={() => tun(imOrdnerOeffnen)} />
  {/if}
  <hr class="kt-trenner" />
  {#if leisteMoeglich()}
    <MenueEintrag symbol="fa-solid fa-table-columns" titel={T.schreibseite.seitenleiste} rechts={leisteOffen ? haken : undefined} role="menuitemcheckbox" aria-checked={leisteOffen} onclick={() => tun(leisteUmschalten)} />
  {/if}
  <MenueEintrag symbol="fa-solid fa-palette" titel={T.leiste.darstellung} role="menuitem" aria-haspopup="dialog" onclick={() => tun(() => {
    sitzung.speichernUnterOffen = false;
    sitzung.darstellungOffen = true;
  })} />
  <hr class="kt-trenner" />
  {#if !lesen && lesbar}
    {@const an = einstellungen.schreibseite.formenHalten}
    <MenueEintrag symbol="fa-solid fa-wand-magic-sparkles" titel={T.schreibseite.formenHalten} rechts={an ? haken : undefined} role="menuitemcheckbox" aria-checked={an} onclick={() => tun(() => (einstellungen.schreibseite.formenHalten = !an))} />
  {/if}
  {#if !lesen && lesbar}
    {@const an = einstellungen.schreibseite.doppelTippen}
    <MenueEintrag symbol="fa-solid fa-eraser" titel={T.schreibseite.doppelTippen} rechts={an ? haken : undefined} role="menuitemcheckbox" aria-checked={an} onclick={() => tun(() => (einstellungen.schreibseite.doppelTippen = !an))} />
  {/if}
  {#if maus && !lesen && lesbar}
    {@const an = einstellungen.schreibseite.mausZeichnet}
    <MenueEintrag symbol="fa-solid fa-computer-mouse" titel={T.schreibseite.mausZeichnet} rechts={an ? haken : undefined} role="menuitemcheckbox" aria-checked={an} onclick={() => tun(() => (einstellungen.schreibseite.mausZeichnet = !an))} />
  {/if}
  {#if lesbar}
    <MenueEintrag symbol="fa-solid fa-expand" titel={buch ? T.buchseite.einpassen : T.schreibseite.einpassen} role="menuitem" onclick={() => tun(() => schreibzustand.flaeche?.einpassen(true))} />
    <MenueEintrag symbol="fa-solid fa-compress" titel={T.handschrift.ganzeSeite} role="menuitem" onclick={() => tun(() => (buch ? schreibzustand.flaeche?.kachelZeigen(null) : schreibzustand.flaeche?.ganzeSeite()))} />
  {/if}
  {#if imBaum && dok?.pfad}
    {@const pfad = dok.pfad}
    <MenueEintrag symbol="fa-solid fa-link" titel={T.seitenmenue.linkKopieren} role="menuitem" onclick={() => tun(() => aktion.linkKopieren(pfad))} />
    <MenueEintrag symbol={favorit ? 'fa-solid fa-star' : 'fa-regular fa-star'} titel={favorit ? T.seitenmenue.favoritAus : T.seitenmenue.favoritAn} role="menuitem" onclick={() => tun(() => aktion.favoritUmschalten(pfad))} />
  {/if}
  <hr class="kt-trenner" />
  <div class="kt-menue-kopf">{T.seitenmenue.exportieren}</div>
  {#if lesbar && !buch && machbar('pdf')}
    <MenueEintrag symbol="fa-solid fa-file-pdf" titel={T.seitenmenue.pdf} role="menuitem" onclick={() => tun(pdfExportieren)} />
    <MenueEintrag symbol="fa-solid fa-file-image" titel={T.seitenmenue.png} role="menuitem" onclick={() => tun(pngExportieren)} />
  {/if}
  {#if lesbar}
    <MenueEintrag symbol="fa-solid fa-file-export" titel={T.schreibseite.inkmlExport} role="menuitem" onclick={() => tun(inkmlExportieren)} />
  {/if}
  <MenueEintrag symbol="fa-solid fa-file-arrow-down" titel={T.schreibseite.herunterladen} role="menuitem" onclick={() => tun(dateiHerunterladen)} />
  {#if !lesen && lesbar && !buch && bereich?.faehigkeiten.schreiben}
    <MenueEintrag symbol="fa-solid fa-file-import" titel={T.schreibseite.inkmlImport} role="menuitem" onclick={() => tun(inkmlImportieren)} />
  {/if}
  {#if heftU && umbau && !lesen}
    {@const u = heftU}
    {@const datei = u.seiten[u.index].datei}
    <hr class="kt-trenner" />
    <MenueEintrag symbol="fa-solid fa-arrow-left" titel={T.handschrift.seiteDavor} role="menuitem" onclick={() => tun(() => heftAktion.seiteEinfuegen(u.heft.ordner, u.index))} />
    <MenueEintrag symbol="fa-solid fa-arrow-right" titel={T.handschrift.seiteDanach} role="menuitem" onclick={() => tun(() => heftAktion.seiteEinfuegen(u.heft.ordner, u.index + 1))} />
    <MenueEintrag symbol="fa-solid fa-angles-left" titel={T.handschrift.nachVorn} role="menuitem" disabled={u.index === 0} onclick={() => tun(() => heftAktion.seiteVerschieben(datei, u.index - 1, true))} />
    <MenueEintrag symbol="fa-solid fa-angles-right" titel={T.handschrift.nachHinten} role="menuitem" disabled={u.index >= u.seiten.length - 1} onclick={() => tun(() => heftAktion.seiteVerschieben(datei, u.index + 1, true))} />
    <hr class="kt-trenner" />
    <MenueEintrag klasse="gefahr" symbol="fa-regular fa-trash-can" titel={T.handschrift.seitePapierkorb} role="menuitem" onclick={() => tun(() => heftAktion.seiteWegwerfen(datei))} />
  {:else if imBaum && id && umbau && !heftU && !buch}
    {@const knoten = id}
    <hr class="kt-trenner" />
    <MenueEintrag symbol="fa-solid fa-right-left" titel={T.baum.verschieben} role="menuitem" onclick={() => tun(() => dialogOeffnen({ art: 'verschieben', id: knoten }))} />
    <MenueEintrag symbol="fa-regular fa-copy" titel={T.seitenmenue.kopie} role="menuitem" onclick={() => tun(() => aktion.duplizieren(knoten))} />
    <hr class="kt-trenner" />
    <MenueEintrag klasse="gefahr" symbol="fa-regular fa-trash-can" titel={T.seitenmenue.papierkorb} role="menuitem" onclick={() => tun(() => aktion.inPapierkorb(knoten))} />
  {/if}
  {#if dok?.pfad}
    <hr class="kt-trenner" />
    <!-- Ganz lesbar, auch am Telefon (ohne Hinweis beim Überfahren): bricht an den Schrägstrichen um. -->
    <div class="fuss"><Pfad pfad={dok.pfad} /></div>
  {/if}
</Schwebend>

<style>
  .fuss { padding: var(--kt-abstand-1) var(--kt-abstand-3) var(--kt-abstand-2); color: var(--kt-text-gedimmt); font-size: 0.75rem; }
</style>
