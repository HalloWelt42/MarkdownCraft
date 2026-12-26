<!--
  Seitenmenü (drei Punkte): ist das Haus gewandert, steht "Zur Startseite" ganz oben; im engen Kopf dann
  Netz und Speicherzustand, die Tasten der Datei (`datei`), dann Ansicht, Gliederung und Kommentare; im schlanken Kopf
  zuerst die Ansicht. Unter Ansicht stehen immer Fokus und Schreibmaschine mit Haken und Kürzel aus dem
  Befehlsregister. Danach Link, Markdown, Favorit, die Breite der Seite (Normal, Voll, angepasst; je Seite gemerkt),
  Alle auf- bzw. zuklappen (nur, wenn es etwas zu klappen gibt), Exportieren (HTML, PDF, PNG, Markdown, bei einer Seite mit
  Unterseiten auch der Ordner als ZIP), Drucken, Im Ordner suchen, Kopie, Papierkorb; im Fuß Wörter, Zeichen und Änderungsdatum.
  Wörtlicher Text kopiert und lädt als Text; im Einzeldatei-Modus, wo die Seitenleiste fehlt, stehen hier
  Einstellungen und Hilfe.
-->
<script lang="ts">
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import type { Snippet } from 'svelte';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { dokumente } from '../../kern/dokument.svelte';
  import { machbar } from '../../kern/netz.svelte';
  import { T } from '../../texte/huelle';
  import Pfad from '../bausteine/Pfad.svelte';
  import Schwebend from '../bausteine/Schwebend.svelte';
  import { wannText, woerter, zeichen } from '../logik/text';
  import * as aktion from '../dienste/aktionen';
  import { drucken, htmlExportieren, htmlExportMoeglich, dateiHerunterladen, ordnerZipExportieren, pdfExportieren, pngExportieren, zipExportMoeglich } from '../dienste/export';
  import { aktuellerText, inhaltsText } from '../dienste/text';
  import { alleAufklappenGeht, alleKlappen, alleZuklappenGeht, breitenArt, breiteWaehlen, grundBreite, paletteOeffnen, uebersetzenLage, vorlesenLage, vorlesenUmschalten, type BreitenArt } from '../befehle';
  import type { AnbindungLage } from '../../kern/anbindungen.svelte';
  import { vorleser } from '../dienste/vorleser.svelte';
  import { seitenbreite } from '../zustand/seitenbreite.svelte';
  import { hilfeOeffnen } from '../hilfe/zustand.svelte';
  import { dialogOeffnen } from '../zustand/dialoge.svelte';
  import { melden } from '../zustand/meldungen.svelte';
  import { einzelModus } from '../zustand/modus';
  import { gliederungMoeglich, gliederungSichtbar, gliederungUmschalten, kommentareMoeglich, kommentareSichtbar, kommentareUmschalten } from '../zustand/flaechen';
  import { ansichtenFuer, ansichtGesperrt, ansichtWaehlbar, gezeigteAnsicht } from './ansichten';
  import ZustandImMenue from './ZustandImMenue.svelte';
  import { schreibfeldMoeglich, schreibfeldUmschalten, stift } from '../zustand/schreibfeld.svelte';
  import { textSeiteZuSehen } from '../zustand/schreibansicht';
  import { befehl, gueltigesKuerzel } from '../../kern/befehle';
  import Tasten from '../bausteine/Tasten.svelte';
  import { kommentarSeiteGeht, seiteKommentieren } from '../kommentare/kommentare.svelte';

  interface Props {
    anker: HTMLElement | null;
    /** Schlanker oder enger Kopf: die Ansichten stehen hier statt im Kopf. */
    mitAnsicht?: boolean;
    /** Enger Kopf: Netz, Speicherzustand und Gliederung stehen hier statt im Kopf. */
    eng?: boolean;
    /** Das Haus ist aus dem Kopf gewandert: "Zur Startseite" steht als erster Eintrag hier. */
    mitHaus?: boolean;
    /** Tasten des Dateikopfs, die im engen Kopf hierher wandern (bekommt `tun`). */
    datei?: Snippet<[(handlung: () => unknown) => void]>;
    /** Lage zum Anker: unter den drei Punkten rechtsbündig, am Zeiger eines Rechtsklicks nach rechts. */
    lage?: 'unten-rechts' | 'unten-links';
    onschliessen: () => void;
  }

  let { anker, mitAnsicht = false, eng = false, mitHaus = false, datei, lage = 'unten-rechts', onschliessen }: Props = $props();

  const dok = $derived(dokumente.zustand.aktuell);
  const bereich = $derived(arbeitsbereich.zustand.bereich);
  const imBaum = $derived(!!dok?.pfad && !!aktion.offeneSeitenId());
  const schreiben = $derived(!!bereich?.faehigkeiten.schreiben);
  const favorit = $derived(!!dok?.pfad && arbeitsbereich.zustand.favoriten.includes(dok.pfad));
  const reinText = $derived(dok?.art === 'text');
  /** Hat die offene Seite Unterseiten, geht sie als Ordner ins ZIP. */
  const ordnerId = $derived.by(() => {
    const id = imBaum ? aktion.offeneSeitenId() : null;
    return id && zipExportMoeglich() && arbeitsbereich.knoten(id)?.ordner ? id : null;
  });
  const einzeln = einzelModus();
  const uebersetzen = $derived(uebersetzenLage());
  const vorlesen = $derived(vorlesenLage());
  /** Kurz unter dem Eintrag, warum er gerade nicht geht; der ganze Grund des Dienstes steht beim Überfahren. */
  function sperrText(lage: AnbindungLage): string {
    return lage.art === 'gesperrt' ? T.sperre[lage.ursache] : '';
  }
  function grundVon(lage: AnbindungLage): string | undefined {
    return lage.art === 'gesperrt' ? lage.grund || undefined : undefined;
  }
  const gezeigt = $derived(gezeigteAnsicht(dok));
  // Stand beim Öffnen des Menüs; wörtlicher Text zählt ganz, Markdown ohne Vorspann und Zeichen.
  const text = inhaltsText();
  const statistik = { woerter: woerter(text), zeichen: zeichen(text) };
  // Nur, was gerade geht: Aufklappen, wenn etwas zu ist, Zuklappen, wenn etwas offen ist.
  const aufklappen = alleAufklappenGeht();
  const zuklappen = alleZuklappenGeht();
  const mitGliederung = $derived(eng && gliederungMoeglich());
  const ansichtWahl = $derived(mitAnsicht && !!dok && ansichtWaehlbar(dok));
  const mitKommentaren = $derived(eng && kommentareMoeglich());
  /** Schalter der Schreibansicht: Titel, Symbol, Kürzel und Zustand kommen aus dem Befehlsregister. */
  const schreibSchalter = $derived(
    textSeiteZuSehen() ? ['ansicht.fokus', 'ansicht.schreibmaschine', 'ansicht.abschreiben'].flatMap((id) => befehl(id) ?? []).filter((b) => !b.verfuegbar || b.verfuegbar()) : [],
  );
  // Breite: Textbreite der Darstellung, Voll und, wo sie etwas bewirkt, angepasst je Seite.
  const breite = $derived(breitenArt());
  const breiten = $derived<{ art: BreitenArt; titel: string; symbol: string }[]>([
    { art: 'grund', titel: T.darstellung.breiten[grundBreite()], symbol: 'fa-solid fa-align-center' },
    { art: 'voll', titel: T.darstellung.breiten.voll, symbol: 'fa-solid fa-arrows-left-right' },
    ...(seitenbreite.wirkt ? [{ art: 'angepasst' as const, titel: T.seitenbreite.angepasst, symbol: 'fa-solid fa-left-right' }] : []),
  ]);

  async function textKopieren(): Promise<void> {
    try {
      await navigator.clipboard.writeText(aktuellerText());
      melden(T.einzel.textKopiert, 'erfolg');
    } catch {
      melden(T.meldung.kopierenFehler, 'fehler');
    }
  }

  function tun(handlung: () => unknown): void {
    onschliessen();
    void handlung();
  }
</script>

<!-- Haken bündig rechts, in derselben Spalte wie der Haken der Schalter (Fokus, Schreibmaschine). -->
{#snippet haken()}<i class="fa-solid fa-check"></i>{/snippet}

<Schwebend {anker} {onschliessen} {lage} beschriftung={T.kopf.seitenmenue} klasse="seitenmenue">
  {#if mitHaus}
    <MenueEintrag symbol="fa-solid fa-house" titel={T.leiste.zurStart} role="menuitem" onclick={() => tun(aktion.bereichSchliessen)} />
    <hr class="kt-trenner" />
  {/if}
  {#if eng && dok}
    <ZustandImMenue {tun} />
    {#if datei}{@render datei(tun)}{/if}
    <hr class="kt-trenner" />
  {/if}
  {#if dok && (ansichtWahl || mitGliederung || mitKommentaren || schreibSchalter.length > 0)}
    <div class="kt-menue-kopf">{T.kopf.ansicht}</div>
    {#each ansichtWahl ? ansichtenFuer(dok) : [] as a (a.id)}
      {@const gesperrt = ansichtGesperrt(dok, a.id)}
      <MenueEintrag klasse={{ aktiv: gezeigt === a.id }} symbol={a.symbol} titel={a.titel} rechts={gezeigt === a.id ? haken : undefined} hinweis={gesperrt ? T.kopf.nurQuelltext : undefined} role="menuitemradio" aria-checked={gezeigt === a.id} disabled={gesperrt} onclick={() => tun(() => aktion.ansichtSetzen(a.id))} />
    {/each}
    {#if mitGliederung}
      {@const offen = gliederungSichtbar()}
      <MenueEintrag symbol="fa-solid fa-list" titel={T.kopf.gliederung} rechts={offen ? haken : undefined} role="menuitemcheckbox" aria-checked={offen} onclick={() => tun(gliederungUmschalten)} />
    {/if}
    {#if mitKommentaren}
      {@const offen = kommentareSichtbar()}
      <MenueEintrag symbol="fa-regular fa-comment" titel={T.kopf.kommentare} rechts={offen ? haken : undefined} role="menuitemcheckbox" aria-checked={offen} onclick={() => tun(kommentareUmschalten)} />
    {/if}
    {#each schreibSchalter as b (b.id)}
      {@const an = !!b.an?.()}
      {@const taste = gueltigesKuerzel(b.kuerzel)}
      <MenueEintrag symbol={b.symbol} titel={b.kurz ?? b.titel} rechtsKlasse="schalter" role="menuitemcheckbox" aria-checked={an} onclick={() => tun(b.ausfuehren)}>
        {#snippet rechts()}
          {#if taste}<Tasten kuerzel={taste} />{/if}
          <i class="fa-solid fa-check" class:aus={!an}></i>
        {/snippet}
      </MenueEintrag>
    {/each}
    <hr class="kt-trenner" />
  {/if}
  {#if dok && (uebersetzen.art !== 'fehlt' || vorlesen.art !== 'fehlt')}
    <div class="kt-menue-kopf">{T.seiteUebersetzen.gruppe}</div>
    <!-- Gesperrt mit Grund statt verschwunden, solange ein Dienst nicht antwortet. -->
    {#snippet uebersetzenSperre()}{sperrText(uebersetzen)}{/snippet}
    {#snippet vorlesenSperre()}{sperrText(vorlesen)}{/snippet}
    {#if uebersetzen.art !== 'fehlt'}
      <MenueEintrag symbol="fa-solid fa-language" titel={T.seiteUebersetzen.menue} role="menuitem" disabled={uebersetzen.art === 'gesperrt'} hinweis={grundVon(uebersetzen)} unter={uebersetzen.art === 'gesperrt' ? uebersetzenSperre : undefined} onclick={() => tun(() => dialogOeffnen({ art: 'uebersetzen' }))} />
    {/if}
    {#if vorlesen.art !== 'fehlt'}
      <MenueEintrag symbol="fa-solid fa-volume-high" titel={vorleser.offen ? T.vorlesen.befehlStopp : T.vorlesen.befehl} role="menuitem" disabled={vorlesen.art === 'gesperrt'} hinweis={grundVon(vorlesen)} unter={vorlesen.art === 'gesperrt' ? vorlesenSperre : undefined} onclick={() => tun(vorlesenUmschalten)}>
        {#snippet rechts()}<Tasten kuerzel="Mod+Alt+V" />{/snippet}
      </MenueEintrag>
    {/if}
    <hr class="kt-trenner" />
  {/if}
  {#if schreibfeldMoeglich()}
    <MenueEintrag symbol="fa-solid fa-pen-nib" titel={T.schreibfeld.stift} rechts={stift.offen ? haken : undefined} role="menuitemcheckbox" aria-checked={stift.offen} onclick={() => tun(schreibfeldUmschalten)} />
    <hr class="kt-trenner" />
  {/if}
  {#if imBaum && dok?.pfad}
    {@const pfad = dok.pfad}
    <MenueEintrag symbol="fa-solid fa-link" titel={T.seitenmenue.linkKopieren} role="menuitem" onclick={() => tun(() => aktion.linkKopieren(pfad))} />
  {/if}
  {#if reinText}
    <MenueEintrag symbol="fa-regular fa-clipboard" titel={T.einzel.textKopieren} role="menuitem" onclick={() => tun(textKopieren)} />
  {:else}
    <MenueEintrag symbol="fa-regular fa-clipboard" titel={T.seitenmenue.alsMarkdown} role="menuitem" onclick={() => tun(aktion.alsMarkdownKopieren)} />
  {/if}
  {#if dok && kommentarSeiteGeht()}
    <MenueEintrag symbol="fa-regular fa-file-lines" titel={T.kommentare.seiteKommentieren} role="menuitem" onclick={() => tun(seiteKommentieren)} />
  {/if}
  {#if imBaum && dok?.pfad}
    {@const pfad = dok.pfad}
    <MenueEintrag symbol={favorit ? 'fa-solid fa-star' : 'fa-regular fa-star'} titel={favorit ? T.seitenmenue.favoritAus : T.seitenmenue.favoritAn} role="menuitem" onclick={() => tun(() => aktion.favoritUmschalten(pfad))} />
  {/if}
  <hr class="kt-trenner" />
  <div class="kt-menue-kopf">{T.seitenbreite.kopf}</div>
  {#each breiten as b (b.art)}
    <MenueEintrag klasse={{ aktiv: breite === b.art }} symbol={b.symbol} titel={b.titel} rechts={breite === b.art ? haken : undefined} role="menuitemradio" aria-checked={breite === b.art} onclick={() => tun(() => breiteWaehlen(b.art))} />
  {/each}
  {#if aufklappen || zuklappen}
    <hr class="kt-trenner" />
  {/if}
  {#if aufklappen}
    <MenueEintrag symbol="fa-solid fa-angles-down" titel={T.seitenmenue.alleAufklappen} role="menuitem" onclick={() => tun(() => alleKlappen(false))} />
  {/if}
  {#if zuklappen}
    <MenueEintrag symbol="fa-solid fa-angles-right" titel={T.seitenmenue.alleZuklappen} role="menuitem" onclick={() => tun(() => alleKlappen(true))} />
  {/if}
  <hr class="kt-trenner" />
  <div class="kt-menue-kopf">{T.seitenmenue.exportieren}</div>
  {#if htmlExportMoeglich()}
    <MenueEintrag symbol="fa-solid fa-file-code" titel={T.seitenmenue.html} role="menuitem" onclick={() => tun(htmlExportieren)} />
  {/if}
  {#if machbar('pdf')}
    <MenueEintrag symbol="fa-solid fa-file-pdf" titel={T.seitenmenue.pdf} role="menuitem" onclick={() => tun(pdfExportieren)} />
    <MenueEintrag symbol="fa-solid fa-file-image" titel={T.seitenmenue.png} role="menuitem" onclick={() => tun(pngExportieren)} />
  {/if}
  <MenueEintrag symbol="fa-solid fa-file-arrow-down" titel={reinText ? T.einzel.textHerunterladen : T.seitenmenue.markdown} role="menuitem" onclick={() => tun(dateiHerunterladen)} />
  {#if ordnerId}
    {@const id = ordnerId}
    <MenueEintrag symbol="fa-solid fa-file-zipper" titel={T.seitenmenue.ordnerZip} role="menuitem" onclick={() => tun(() => ordnerZipExportieren(id))} />
  {/if}
  <MenueEintrag symbol="fa-solid fa-print" titel={T.seitenmenue.drucken} role="menuitem" onclick={() => tun(drucken)} />
  <hr class="kt-trenner" />
  {#if einzeln}
    <MenueEintrag symbol="fa-solid fa-gear" titel={T.leiste.einstellungen} role="menuitem" onclick={() => tun(() => dialogOeffnen({ art: 'einstellungen', tab: 'darstellung' }))} />
    <MenueEintrag symbol="fa-solid fa-circle-question" titel={T.hilfe.titel} role="menuitem" onclick={() => tun(() => hilfeOeffnen())} />
  {:else}
    <MenueEintrag symbol="fa-solid fa-folder-tree" titel={T.seitenmenue.imOrdnerSuchen} role="menuitem" onclick={() => tun(() => paletteOeffnen('inhalte'))} />
  {/if}
  {#if imBaum && schreiben && bereich?.faehigkeiten.ordner}
    {@const id = aktion.offeneSeitenId()}
    {#if id}
      <MenueEintrag symbol="fa-solid fa-plus" titel={T.baum.unterseite} role="menuitem" onclick={() => tun(() => aktion.neueSeite(id))} />
      {#if schreiben}
        <MenueEintrag symbol="fa-solid fa-right-left" titel={T.baum.verschieben} role="menuitem" onclick={() => tun(() => dialogOeffnen({ art: 'verschieben', id }))} />
        <MenueEintrag symbol="fa-regular fa-copy" titel={T.seitenmenue.kopie} role="menuitem" onclick={() => tun(() => aktion.duplizieren(id))} />
      {/if}
    {/if}
  {/if}
  {#if imBaum && schreiben}
    {@const id = aktion.offeneSeitenId()}
    {#if id}
      <hr class="kt-trenner" />
      <MenueEintrag klasse="gefahr" symbol="fa-regular fa-trash-can" titel={T.seitenmenue.papierkorb} role="menuitem" onclick={() => tun(() => aktion.inPapierkorb(id))} />
    {/if}
  {/if}
  <hr class="kt-trenner" />
  <div class="fuss">
    <span>{T.seitenmenue.woerter(statistik.woerter)} · {T.seitenmenue.zeichen(statistik.zeichen)}</span>
    {#if dok?.fassung}<span>{T.seitenmenue.geaendert(wannText(dok.fassung.geaendert))}</span>{/if}
    <!-- Ganz lesbar, auch am Telefon (ohne Hinweis beim Überfahren): bricht an den Schrägstrichen um. -->
    {#if dok?.pfad}<Pfad pfad={dok.pfad} />{/if}
  </div>
</Schwebend>

<style>
  :global(.seitenmenue) { min-width: min(15rem, calc(100vw - 1rem)); }
  .fuss {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    padding: var(--kt-abstand-1) var(--kt-abstand-3) var(--kt-abstand-2);
    color: var(--kt-text-gedimmt);
    font-size: 0.75rem;
  }
  /* Der Zusatz steht in MenueEintrag (eigene Komponente), daher global unter dem Seitenmenü. */
  :global(.seitenmenue .schalter) { display: inline-flex; align-items: center; gap: var(--kt-abstand-2); padding-left: var(--kt-abstand-3); }
  :global(.seitenmenue .schalter) .aus { visibility: hidden; }
</style>
