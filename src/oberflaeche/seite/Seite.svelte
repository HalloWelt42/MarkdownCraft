<!--
  Inhalt der offenen Seite im Rollbereich: Titel, Schlagwörter, Eigenschaften, Editor oder Quelltext,
  Vorschläge für leere Seiten, Unterseiten, Rückverweise und Erwähnungen. Nur dieser Bereich rollt. Schlagwörter und
  Eigenschaften teilen sich eine Zeile, solange beide nur ihr "hinzufügen" zeigen; die Karte steht darunter. Im
  Quelltext steht der Vorspann im Text, die Karte tritt zurück.
  Wörtlicher Text steht im schlichten Texteditor, ohne Vorspann, Schlagwörter und Rückverweise.
  Im Einzeldatei-Modus nennt der Kopf die Datei; Titel, Unterseiten und Rückverweise gibt es dort nicht.
  Im Fokus bleiben nur Titel und Text, Schlagwörter, Unterseiten und Rückverweise treten zurück. Mit der
  Schreibmaschine bekommt die Spalte oben und unten je eine halbe Fensterhöhe Platz, damit auch die erste und
  die letzte Zeile in die Mitte rollen können. Die Fensterhöhe ändert sich nicht, wenn die Bildschirmtastatur kommt
  oder Leisten gehen, so springt der Text dabei nicht; das Rollen selbst steht in `dienste/schreibmaschine.ts`.
  Breite je Seite: Die Seite setzt ihre Textbreite (eigene Wahl Normal oder Voll, sonst die der Darstellung);
  mit angepasster Breite misst sie den Platz, setzt die Breite der Spalte und zeigt den Regler am oberen Rand.
-->
<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { dokumente } from '../../kern/dokument.svelte';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { rumpf } from '../logik/vorspann';
  import { hatUnterseitenBlock } from '../logik/text';
  import { sitzung } from '../zustand/sitzung.svelte';
  import { aktuellerText, vonAussenSetzen } from '../dienste/text';
  import { abschnittBestimmen, gliederungAktualisieren } from '../dienste/gliederung';
  import { einzelModus } from '../zustand/modus';
  import { seitenbreite } from '../zustand/seitenbreite.svelte';
  import { offeneSeite } from '../dienste/seitenzustand';
  import { textbreiteWert } from '../../themen/darstellung';
  import { spalteMessen, type SpaltenMessung } from './breitenmessung';
  import { fokusWirkt, schreibmaschineWirkt } from '../zustand/schreibansicht';
  import { schreibmarkeOrt, schreibmaschineBinden, type Schreibmaschine } from '../dienste/schreibmaschine';
  import { mitschriftWirkt } from '../zustand/abschreiben.svelte';
  import BreitenRegler from './BreitenRegler.svelte';
  import EigenschaftenKarte from './eigenschaften/EigenschaftenKarte.svelte';
  import EditorFlaeche from './EditorFlaeche.svelte';
  import TextFlaeche from './TextFlaeche.svelte';
  import LeereSeite from './LeereSeite.svelte';
  import Quelltext from './Quelltext.svelte';
  import Rueckverweise from './Rueckverweise.svelte';
  import Schlagwoerter from './Schlagwoerter.svelte';
  import TitelFeld from './TitelFeld.svelte';
  import Unterseiten from './Unterseiten.svelte';

  const dok = $derived(dokumente.zustand.aktuell);
  const markdown = $derived(dok?.art !== 'text');
  const einzeln = $derived(einzelModus());
  const fokus = $derived(fokusWirkt());
  const schreibmaschine = $derived(schreibmaschineWirkt());
  /** Mitschrift: Die Zeile mit der Schreibmarke bleibt oben an der Kante unter der Vorlage. */
  const mitschrift = $derived(mitschriftWirkt());
  let maschine: Schreibmaschine | undefined;
  let rahmen = $state<HTMLDivElement>();
  let rollbereich: HTMLDivElement;
  let spalte: HTMLElement;
  let vorschlaegeAus = $state(false);

  const text = $derived.by(() => {
    void sitzung.textStand;
    void sitzung.editor;
    return aktuellerText();
  });
  const leer = $derived(rumpf(text).trim() === '');
  const mitUnterseitenBlock = $derived(markdown && hatUnterseitenBlock(text));

  let rollRahmen = 0;
  function gerollt(): void {
    if (rollRahmen) return;
    rollRahmen = requestAnimationFrame(() => {
      rollRahmen = 0;
      abschnittBestimmen();
    });
  }

  $effect(() => {
    void sitzung.ansicht;
    queueMicrotask(gliederungAktualisieren);
  });

  // ---- Angepasste Breite ----
  const angepasstGewaehlt = $derived(seitenbreite.wahl?.art === 'angepasst');

  $effect(() => {
    if (dok) seitenbreite.binden(dok, offeneSeite.binden(dok, arbeitsbereich.zustand.bereich?.id, dok.pfad));
  });

  function gleich(a: SpaltenMessung | null, b: SpaltenMessung): boolean {
    return !!a && (Object.keys(b) as (keyof SpaltenMessung)[]).every((k) => Math.abs(a[k] - b[k]) < 0.5);
  }

  /** Misst jetzt. Gleiche Werte lösen nichts aus. */
  function messen(): SpaltenMessung | null {
    if (!rollbereich || !spalte) return null;
    const bisher = untrack(() => seitenbreite.messung);
    const m = spalteMessen(rollbereich, spalte);
    if (!gleich(bisher, m)) seitenbreite.messung = m;
    return m;
  }

  let messRahmen = 0;
  function messenPlanen(): void {
    if (messRahmen) return;
    messRahmen = requestAnimationFrame(() => {
      messRahmen = 0;
      messen();
    });
  }
  // Schrift und Dichte ändern Zeichenbreite und Polster.
  $effect(() => {
    void einstellungen.schriftgroesse;
    void einstellungen.schriftart;
    void einstellungen.dichte;
    void angepasstGewaehlt;
    messenPlanen();
  });

  // Eingeschaltet (oder wieder wirksam, etwa beim Wechsel von Lesen zu Bearbeiten): gleich in die Mitte, sobald der Platz steht.
  $effect(() => {
    if (schreibmaschine || mitschrift) untrack(() => maschine?.zentrieren());
  });

  onMount(() => {
    sitzung.rollbereich = rollbereich;
    maschine = schreibmaschineBinden(rollbereich, {
      wirkt: () => mitschriftWirkt() || schreibmaschineWirkt(),
      lage: () => (mitschriftWirkt() ? 'oben' : 'mitte'),
      schreibmarke: schreibmarkeOrt,
    });
    const offenesDok = dok;
    seitenbreite.messerSetzen(messen);
    const groesse = new ResizeObserver(messenPlanen);
    groesse.observe(rollbereich);
    groesse.observe(spalte);
    document.fonts?.addEventListener('loadingdone', messenPlanen);
    // Wörtlichen Text setzt der Texteditor selbst (mit dem Zeilenende der Datei).
    const abNeu = dokumente.beiNeuGeladen((text) => {
      if (dokumente.zustand.aktuell?.art === 'text') return;
      vonAussenSetzen(text);
      gliederungAktualisieren();
    });
    return () => {
      abNeu();
      maschine?.loesen();
      if (sitzung.rollbereich === rollbereich) sitzung.rollbereich = null;
      cancelAnimationFrame(rollRahmen);
      cancelAnimationFrame(messRahmen);
      groesse.disconnect();
      document.fonts?.removeEventListener('loadingdone', messenPlanen);
      if (offenesDok) {
        seitenbreite.loesen(offenesDok);
        offeneSeite.loesen(offenesDok);
      }
    };
  });
</script>

<div class="seite" bind:this={rahmen} style:--kt-textbreite={textbreiteWert(seitenbreite.textbreite)} style:--kt-spalte-max={seitenbreite.spalteMaxPx === null ? undefined : `${seitenbreite.spalteMaxPx}px`}>
{#if seitenbreite.angepasst && rahmen}
  <BreitenRegler {rahmen} />
{/if}
<div class="rollbereich" bind:this={rollbereich} onscroll={gerollt} id="inhalt" tabindex="-1">
  <article class="spalte" class:schreibmaschine={schreibmaschine && !mitschrift} class:mitschrift bind:this={spalte}>
    {#if !einzeln}
      <TitelFeld />
    {/if}
    {#if markdown && !fokus}
      <div class="seitenkopf">
        <Schlagwoerter />
        {#if sitzung.ansicht !== 'quelltext'}
          <EigenschaftenKarte />
        {/if}
      </div>
    {/if}
    {#if !markdown}
      <TextFlaeche />
    {:else}
      {#if sitzung.ansicht === 'quelltext'}
        <Quelltext />
      {/if}
      {#if dok && !dok.nurQuelltext}
        <EditorFlaeche verborgen={sitzung.ansicht === 'quelltext'} />
      {/if}
      {#if leer && !vorschlaegeAus && sitzung.ansicht === 'bearbeiten' && sitzung.editor}
        <LeereSeite onfertig={() => (vorschlaegeAus = true)} />
      {/if}
    {/if}
    {#if dok?.pfad && !einzeln && !fokus}
      <Unterseiten pfad={dok.pfad} ohneListe={mitUnterseitenBlock} />
      {#if markdown}
        <Rueckverweise pfad={dok.pfad} />
      {/if}
    {/if}
  </article>
</div>
</div>

<style>
  .seite {
    position: relative;
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    min-height: 0;
  }
  .rollbereich {
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    /* Liegt unten eine Leiste über dem Text (Kommentare am Telefon), zählt nur der Teil darüber als sichtbar. */
    scroll-padding-bottom: var(--kt-ueberlagert-unten, 0px);
  }
  /*
   * Links bleibt Platz für den Klapp-Pfeil an Überschriften (--kt-klapp-rinne) und mit dem Finger zusätzlich für Plus
   * und Griff am Block (--kt-griff-rinne); auf dem Telefon erscheint der Griff nur auf Abruf im Block, dort nur der Pfeil.
   */
  /* Breite je Seite: --kt-textbreite und bei angepasster Breite --kt-spalte-max (samt Polster) auf .seite. */
  .spalte {
    max-width: var(--kt-spalte-max, calc(var(--kt-textbreite) + 2 * var(--kt-inhalt-rand)));
    margin: 0 auto;
    padding: var(--kt-inhalt-oben) var(--kt-inhalt-rand) calc(30vh + var(--kt-ueberlagert-unten, 0px)) max(var(--kt-inhalt-rand), calc(var(--kt-griff-rinne) + var(--kt-klapp-rinne)));
  }
  /*
   * Schlagwörter und Eigenschaften: Den Abstand zum Text und zwischen umbrochenen Zeilen (Telefon, große Schrift) gibt
   * der Rahmen, nicht seine Teile. Ohne Inhalt (Lesen ohne Schlagwörter und Eigenschaften) nimmt er keinen Platz.
   */
  .seitenkopf {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: var(--kt-abstand-2) var(--kt-abstand-3);
    margin-bottom: var(--kt-abstand-4);
  }
  .seitenkopf:not(:has(> *)) { margin-bottom: 0; }
  @media (max-width: 48rem) {
    .spalte { padding-left: max(var(--kt-rand-telefon), var(--kt-klapp-rinne)); padding-right: var(--kt-rand-telefon); }
  }
  /* Schreibmaschine: Platz für die erste und die letzte Zeile in der Mitte. */
  .spalte.schreibmaschine {
    padding-top: max(var(--kt-inhalt-oben), calc(50vh - 2em));
    padding-bottom: 50vh;
  }
  /* Mitschrift: Platz unter der letzten Zeile, damit auch sie an die Kante oben rollen kann. */
  .spalte.mitschrift { padding-bottom: 80vh; }
  @media print {
    .seite { display: block; }
    .rollbereich { overflow: visible; height: auto; }
    .spalte, .spalte.schreibmaschine, .spalte.mitschrift { max-width: none; padding: 0; }
  }
</style>
