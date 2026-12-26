<!--
  Startseite ohne offenen Bereich: Name und die Speicher nebeneinander. Je Speicher eine Liste seiner
  Bereiche und Dokumente (`StartListe.svelte`), darunter der Papierkorb und die Wege als Tasten mit dem
  Symbol in der Farbe ihrer Art, ohne farbige Fläche (`logik/arten.ts`): "Neuer Bereich", beim lokalen
  Speicher "Neues Dokument" mit Markdown, Text und Handschrift (nicht am Telefon, Ort beim ersten Speichern)
  sowie "Ordner öffnen" und "Datei öffnen".
  Erklärungen stehen nicht an den Tasten, sondern unter "Hinweise", das nur bei Bedarf aufgeht. Ablegen eines Ordners
  oder einer Datei auf die Seite öffnet sie; ohne Zugriff auf echte Dateien öffnet die Datei als Kopie im Browser.
  Eigene Bereiche eines Speichers tragen den Papierkorb (Folgenvorschau); gelöschte Bereiche und Dokumente
  stehen je Speicher unter "Papierkorb" zum Wiederherstellen. "Neue Version" steht oben, sobald eine wartet.
  Unten mittig steht die Version, die gerade läuft; bei kurzer Seite am unteren Rand des Fensters.
  Über den Speichern steht die Übersicht des zuletzt offenen Bereichs mit seinen Umschlägen und den vier zuletzt
  bearbeiteten Dokumenten (aus dem Bild in `uebersicht/startbild.svelte.ts`); "Neu" bietet dort auch Scanmappe
  und Mappe an, der Fuß Hell und Dunkel.
  Fluchten: Je Speicher stehen alle Symbole mittig in einer Symbolspalte, so breit wie das Kästchen im Kopf,
  und alle Texte beginnen auf einer Linie dahinter, Name des Speichers und Gruppentitel eingeschlossen. Die Tasten aller
  Gruppen stehen in einem gemeinsamen Raster gleicher Spalten. Die Maße stehen einmal als `--start-*` am Speicher;
  Liste und Papierkorb nutzen sie mit.
-->
<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import { onMount } from 'svelte';
  import { AUSGABE } from '$ausgabe';
  import { T } from '../../texte/huelle';
  import { M } from '../../texte/malerei';
  import { wannText } from '../logik/text';
  import Lampe from '../bausteine/Lampe.svelte';
  import { ablage, bereicheImBrowser, LOKAL, mitLampe } from '../dienste/ablage';
  import * as aktion from '../dienste/aktionen';
  import { hilfeOeffnen } from '../hilfe/zustand.svelte';
  import { speicherwahl, type BereichZeile, type SpeicherSpalte } from '../dienste/speicherwahl.svelte';
  import { SEITEN_ENDUNGEN, type DokumentArt } from '../../kern/pfade';
  import { ablageAnnehmen, dateiWaehlen, kopieMoeglich, neuesDokument, speicherOrte, uebergabeOeffnen } from './oeffnen';
  import { groesseText } from '../../texte/editor-medien';
  import { dokumenteImBrowser as imBrowser } from './im-browser.svelte';
  import PapierkorbBlock from './PapierkorbBlock.svelte';
  import type { PapierkorbGruppe } from './papierkorb';
  import { bereichWiederherstellen, papierkorbLeeren } from '../dienste/bereich-entfernen';
  import { dialogOeffnen } from '../zustand/dialoge.svelte';
  import { sicherung } from '../sicherung/sicherung.svelte';
  import { ART_SYMBOL, artKlasse, type Art } from '../logik/arten';
  import { istTelefon } from '../schreibseite/geraet';
  import Netzhinweis from '../kopf/Netzhinweis.svelte';
  import StartListe from './StartListe.svelte';
  import { vorrat } from '../../vorrat/anschluss.svelte';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { anzeige } from '../zustand/anzeige.svelte';
  import { UMSCHLAG_VORGABE } from '../../uebersicht/umschlag';
  import Umschlag from '../uebersicht/Umschlag.svelte';
  import { startbilder, uebersichtWunsch, type StartDokument } from '../uebersicht/startbild.svelte';
  import { neuesBild } from '../malerei/bilder.svelte';
  import { neueScanmappe } from '../scan/mappe.svelte';
  import { version } from '../../../package.json';

  let neuIn = $state<string | null>(null);
  let name = $state<string>(T.speicher.bereichVorgabe);
  let ueberAblage = $state(false);
  let beschaeftigt = $state(false);
  let namensFeld = $state<HTMLInputElement>();
  let dateiFeld = $state<HTMLInputElement>();
  /** Nur anbieten, was hier geht: Kopie im Browser und ein neues Dokument, das sich irgendwo speichern lässt. */
  const kopie = $derived(kopieMoeglich());
  const neuMoeglich = $derived(speicherOrte().length > 0);

  /** Am Telefon zeichnet nichts: dort keine neue Handschrift-Notiz. */
  const telefon = istTelefon();
  /** Erklärung zu "Neuer Bereich" im lokalen Speicher (unter "Hinweise"): im Browser oder als Ordner der App. */
  const lokalNeuText = bereicheImBrowser(ablage) ? T.start.browserText : T.start.appBereichText;
  /** Wahl unter "Neues Dokument": Art, Titel, nur wo es geht. */
  const NEU: { art: DokumentArt & Art; titel: string }[] = [
    { art: 'markdown', titel: T.einzel.markdown },
    { art: 'text', titel: T.einzel.text },
    ...(telefon ? [] : [{ art: 'handschrift' as const, titel: T.einzel.handschrift }]),
  ];
  let hinweiseOffen = $state(false);

  const spalten = $derived(speicherwahl.spalten);
  /** Zuletzt offener Bereich (kein einzelnes Dokument): die Karte "Übersicht" öffnet ihn dort. */
  const letzter = $derived.by(() => {
    let best: { zeile: BereichZeile; speicher: string } | null = null;
    for (const sp of spalten) {
      for (const z of sp.bereiche) {
        if (z.einzeldatei || !z.zuletzt) continue;
        if (!best || z.zuletzt > (best.zeile.zuletzt ?? 0)) best = { zeile: z, speicher: sp.eintrag.id };
      }
    }
    return best;
  });

  /** Bild der Übersicht des zuletzt offenen Bereichs (`startbild.svelte.ts`), sobald sie dort einmal offen war. */
  const bild = $derived(letzter ? startbilder.von(letzter.speicher, letzter.zeile.id) : undefined);
  const stapel = $derived(bild?.umschlaege.length ? bild.umschlaege : [UMSCHLAG_VORGABE]);

  /** Öffnet den zuletzt offenen Bereich und darin `danach` (Übersicht, ein Dokument, Neues). */
  function imLetzten(danach: () => Promise<unknown>): void {
    const l = letzter;
    if (!l) return;
    void mitSperre(async () => {
      if (await aktion.zuletztFortsetzen({ id: l.zeile.id }, l.speicher)) await danach();
    });
  }
  const uebersichtOeffnen = (): void => imLetzten(() => aktion.uebersichtOeffnen());
  const dokumentOeffnen = (d: StartDokument): void => imLetzten(() => aktion.seiteOeffnen(d.id));
  const scanmappeNeu = (): void => imLetzten(() => neueScanmappe());
  const bildNeu = (): void => imLetzten(() => neuesBild());
  function mappeNeu(): void {
    uebersichtWunsch.neueMappe = true;
    imLetzten(() => aktion.uebersichtOeffnen());
  }
  /** Hell und Dunkel stellen das bevorzugte helle bzw. dunkle Schema ein (wie in der Übersicht). */
  function modus(dunkel: boolean): void {
    einstellungen.farbschema = dunkel ? einstellungen.systemDunkel : einstellungen.systemHell;
  }
  /** Namen der zentralen Speicher (auf allen Geräten); leer, wenn nur lokal gespeichert wird. */
  const zentrale = $derived(spalten.filter((s) => s.eintrag.id !== LOKAL).map((s) => s.eintrag.name));

  function einstellungenOeffnen(): void {
    dialogOeffnen({ art: 'einstellungen', tab: 'dateien' });
  }

  onMount(() => {
    void speicherwahl.laden();
    void imBrowser.laden();
  });

  /** Tage seit der letzten Gesamtsicherung, -1 für noch nie, null ohne Erinnerung. */
  let sicherungFaellig = $state<number | null>(null);
  $effect(() => {
    void einstellungen.sicherungErinnernTage;
    void sicherung.zuletzt;
    void sicherung.faellig().then((tage) => (sicherungFaellig = tage));
  });

  async function jetztSichern(): Promise<void> {
    await sicherung.herunterladen();
  }

  /** Führt eine Handlung aus; der erste Aufruf der Ablage geschieht noch in der Nutzergeste. */
  async function mitSperre(handlung: () => Promise<unknown>): Promise<void> {
    if (beschaeftigt) return;
    beschaeftigt = true;
    try {
      await handlung();
    } finally {
      beschaeftigt = false;
      void speicherwahl.laden();
      void imBrowser.laden();
    }
  }

  function freierName(wunsch: string, bereiche: BereichZeile[]): string {
    const vergeben = new Set(bereiche.map((b) => b.name));
    if (!vergeben.has(wunsch)) return wunsch;
    let n = 2;
    while (vergeben.has(`${wunsch} ${n}`)) n++;
    return `${wunsch} ${n}`;
  }

  function nameZeigen(speicher: string, bereiche: BereichZeile[]): void {
    name = freierName(T.speicher.bereichVorgabe, bereiche);
    neuIn = speicher;
    queueMicrotask(() => namensFeld?.select());
  }

  function anlegen(e: SubmitEvent, speicher: string): void {
    e.preventDefault();
    const wert = name.trim();
    if (!wert) return;
    neuIn = null;
    void mitSperre(() => aktion.speicherbereichBeginnen(wert, speicher));
  }

  function ziehenUeber(e: DragEvent): void {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    ueberAblage = true;
  }

  function ablegen(e: DragEvent): void {
    if (!e.dataTransfer) return;
    e.preventDefault();
    ueberAblage = false;
    // Sofort weiterreichen: Die Übergabe ist nur während des Ereignisses lesbar.
    const offen = ablageAnnehmen(e.dataTransfer);
    void mitSperre(() => offen);
  }

  /** Ohne Zugriff auf echte Dateien: Dateiwahl des Browsers, die Datei öffnet als Kopie im Browser. */
  function kopieGewaehlt(): void {
    const dateien = [...(dateiFeld?.files ?? [])];
    if (dateiFeld) dateiFeld.value = '';
    if (dateien.length > 0) void mitSperre(() => uebergabeOeffnen(dateien));
  }

  function neu(art: DokumentArt): void {
    void mitSperre(() => neuesDokument(art));
  }

  /**
   * Gruppen des Papierkorbs eines Speichers: überall gelöschte Bereiche; unter Lokal, wo es Dokumente im
   * Browser gibt, dazu gelöschte Dokumente, beide mit Unterüberschrift.
   */
  function korbGruppen(spalte: SpeicherSpalte, gesperrt: boolean): PapierkorbGruppe[] {
    const sp = spalte.eintrag;
    const korb = spalte.papierkorb ?? [];
    const mitDokumenten = sp.id === LOKAL && imBrowser.verfuegbar;
    const bereiche: PapierkorbGruppe = {
      id: 'bereiche',
      titel: mitDokumenten ? T.bereichPapierkorb.gruppen.bereiche : undefined,
      zeilen: korb.map((k) => ({ id: k.id, name: k.name, angabe: T.bereichPapierkorb.geloescht(wannText(k.geloescht)) })),
      gesperrt: beschaeftigt || gesperrt,
      wiederherstellenText: T.bereichPapierkorb.wiederherstellen,
      onwiederherstellen: (id) => mitSperre(async () => {
        const eintrag = korb.find((k) => k.id === id);
        if (eintrag) await bereichWiederherstellen(sp, eintrag);
      }),
      leerenText: sp.ablage.bereichEndgueltigLoeschen ? T.bereichPapierkorb.leeren : undefined,
      onleeren: sp.ablage.bereichEndgueltigLoeschen ? () => mitSperre(() => papierkorbLeeren(sp, korb)) : undefined,
    };
    if (!mitDokumenten) return [bereiche];
    const dokumente: PapierkorbGruppe = {
      id: 'dokumente',
      titel: T.bereichPapierkorb.gruppen.dokumente,
      zeilen: imBrowser.papierkorb.map((d) => ({ id: d.id, name: d.name, angabe: groesseText(d.groesse) })),
      gesperrt: beschaeftigt,
      wiederherstellenText: T.imBrowser.wiederherstellen,
      onwiederherstellen: (id) => mitSperre(async () => {
        const dok = imBrowser.papierkorb.find((d) => d.id === id);
        if (dok) await imBrowser.wiederherstellen(dok);
      }),
      leerenText: T.imBrowser.leeren,
      onleeren: () => mitSperre(() => imBrowser.leeren()),
    };
    return [bereiche, dokumente];
  }
</script>

<div
  class="start"
  class:ueber-ablage={ueberAblage}
  role="region"
  aria-label={T.app.name}
  ondragover={ziehenUeber}
  ondragleave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) ueberAblage = false; }}
  ondrop={ablegen}
>
  <main class="spalte" class:breit={spalten.length > 1} id="inhalt">
    <header class="kopf">
      <img class="logo" src="{import.meta.env.BASE_URL}favicon.svg" alt="" width="48" height="48" />
      <h1>{T.app.name}</h1>
      <!-- Wartet eine neue Version, steht ihre Taste hier; ohne Netz ein ruhiges Symbol. -->
      <div class="netz"><Netzhinweis /></div>
    </header>

    {#if letzter}
      <!-- Übersicht aller Dokumente und Mappen des zuletzt offenen Bereichs, mit seinen echten Umschlägen. -->
      <div class="uebersicht-block">
        <button class="uebersichtskarte" disabled={beschaeftigt} title={letzter.zeile.name} onclick={uebersichtOeffnen}>
          <span class="stapel" style:width="{50 + (stapel.length - 1) * 17}px" aria-hidden="true">
            {#each stapel as u, i (i)}
              <span class="lage" style:left="{i * 17}px" style:bottom="{(i % 2) * 4}px"><Umschlag umschlag={{ ...UMSCHLAG_VORGABE, ...u }} name="" ohneEtikett /></span>
            {/each}
          </span>
          <span class="text"><strong>{T.uebersicht.titel}</strong><span>{bild ? T.uebersicht.start.angabe(bild.dokumente, bild.mappen) : letzter.zeile.name}</span></span>
          <i class="fa-solid fa-chevron-right" aria-hidden="true"></i>
        </button>
        {#if bild?.zuletzt.length}
          <div class="zuletzt">
            {#each bild.zuletzt as d (d.id)}
              <button disabled={beschaeftigt} title={d.titel} onclick={() => dokumentOeffnen(d)}>
                <span class="mini" class:papier={!d.svg} aria-hidden="true">
                  <!-- Selbst erzeugt aus den Zahlen des Blatts (handschrift/vorschau.ts), nie Text aus der Datei. -->
                  {#if d.svg}{@html d.svg}{:else}<i class={ART_SYMBOL[d.art]}></i>{/if}
                </span>
                <span class="titel">{d.titel}</span>
              </button>
            {/each}
          </div>
        {/if}
      </div>
    {/if}

    {#if sicherungFaellig !== null}
      <!-- Erinnerung an die Gesamtsicherung: eine ruhige Zeile, die Taste sichert gleich. -->
      <p class="sicherung-erinnerung" role="status">
        <i class="fa-solid fa-box-archive" aria-hidden="true"></i>
        <span>{sicherungFaellig < 0 ? T.sicherung.erinnerungNie : T.sicherung.erinnerung(sicherungFaellig)}</span>
        <button class="kt-knopf" disabled={!!sicherung.packen} onclick={() => void jetztSichern()}>
          {sicherung.packen ? T.sicherung.packen(sicherung.packen.fertig, sicherung.packen.gesamt) : T.sicherung.jetztSichern}
        </button>
      </p>
    {/if}

    {#if ueberAblage}<p class="ablegen" role="status"><i class="fa-solid fa-arrow-down" aria-hidden="true"></i>{T.start.ablegenAktiv}</p>{/if}

    <div class="raster">
      {#each spalten as spalte (spalte.eintrag.id)}
        {@const sp = spalte.eintrag}
        {@const gesperrt = mitLampe(sp) && !sp.erreichbar}
        <section class="speicher" aria-label={sp.name}>
          <header class="speicher-kopf">
            <span class="symbol"><i class={sp.symbol}></i></span>
            <span class="text"><strong>{sp.name}</strong><span>{sp.ort}</span></span>
            {#if mitLampe(sp)}<Lampe an={sp.erreichbar} />{/if}
          </header>

          <StartListe {spalte} {spalten} {beschaeftigt} {mitSperre} />

          <PapierkorbBlock titel={T.bereichPapierkorb.papierkorb} gruppen={korbGruppen(spalte, gesperrt)} />

          <div class="wege">
            {#if neuIn === sp.id}
              <form class="neu-bereich {artKlasse('bereich')}" onsubmit={(e) => anlegen(e, sp.id)}>
                <span class="gruppe-titel"><i class="{ART_SYMBOL.bereich} kt-art-symbol" aria-hidden="true"></i>{T.speicher.neuerBereich}</span>
                <span class="namenszeile">
                  <input use:tastatur={'name'} bind:this={namensFeld} bind:value={name} class="kt-eingabe" aria-label={T.speicher.bereichName}
                    onkeydown={(e) => e.key === 'Escape' && (neuIn = null)} />
                  <button class="kt-knopf primaer" type="submit" disabled={beschaeftigt || !name.trim()}>{T.start.anlegen}</button>
                  <button class="kt-knopf flach" type="button" onclick={() => (neuIn = null)}>{T.start.abbrechen}</button>
                </span>
              </form>
            {:else if !gesperrt}
              <!-- Ein neuer Bereich in Cloud oder NAS braucht den Dienst; ohne Netz steht die Taste nicht da. -->
              <div class="tasten-reihe">
                <button class="kt-wahltaste {artKlasse('bereich')}" disabled={beschaeftigt} onclick={() => nameZeigen(sp.id, spalte.bereiche)}>
                  <i class={ART_SYMBOL.bereich} aria-hidden="true"></i>{T.speicher.neuerBereich}
                </button>
              </div>
            {/if}
            {#if sp.id === LOKAL && (neuMoeglich || letzter)}
              <!-- Neu: einzelne Dokumente (Ort beim ersten Speichern) und, im zuletzt offenen Bereich, Scanmappe und Mappe. -->
              <div class="gruppe" role="group" aria-labelledby="neu-{sp.id}">
                <span class="gruppe-titel" id="neu-{sp.id}">{T.start.gruppeNeu}</span>
                <span class="tasten-reihe">
                  {#if neuMoeglich}
                    {#each NEU as n (n.art)}
                      <button class="kt-wahltaste {artKlasse(n.art)}" disabled={beschaeftigt} onclick={() => neu(n.art)}>
                        <i class={ART_SYMBOL[n.art]} aria-hidden="true"></i>{n.titel}
                      </button>
                    {/each}
                  {/if}
                  {#if letzter}
                    {#if !telefon}
                      <button class="kt-wahltaste {artKlasse('malerei')}" disabled={beschaeftigt} title={letzter.zeile.name} onclick={bildNeu}>
                        <i class={ART_SYMBOL.malerei} aria-hidden="true"></i>{M.bild}
                      </button>
                    {/if}
                    <button class="kt-wahltaste {artKlasse('scan')}" disabled={beschaeftigt} title={letzter.zeile.name} onclick={scanmappeNeu}>
                      <i class={ART_SYMBOL.scan} aria-hidden="true"></i>{T.uebersicht.scanmappe}
                    </button>
                    <button class="kt-wahltaste {artKlasse('bereich')}" disabled={beschaeftigt} title={letzter.zeile.name} onclick={mappeNeu}>
                      <i class="fa-regular fa-folder" aria-hidden="true"></i>{T.uebersicht.mappe}
                    </button>
                  {/if}
                </span>
              </div>
            {/if}
            {#if sp.id === LOKAL && (ablage.echteDateien || kopie)}
              <div class="gruppe" role="group" aria-labelledby="oeffnen-{sp.id}">
                <span class="gruppe-titel" id="oeffnen-{sp.id}">{T.start.gruppeOeffnen}</span>
                <span class="tasten-reihe">
                  {#if ablage.echteDateien}
                    <button class="kt-wahltaste {artKlasse('bereich')}" disabled={beschaeftigt} onclick={() => mitSperre(aktion.ordnerOeffnen)}>
                      <i class="fa-regular fa-folder-open" aria-hidden="true"></i>{T.start.ordnerOeffnen}
                    </button>
                    <button class="kt-wahltaste {artKlasse('datei')}" disabled={beschaeftigt} onclick={() => mitSperre(dateiWaehlen)}>
                      <i class={ART_SYMBOL.datei} aria-hidden="true"></i>{T.start.dateiOeffnen}
                    </button>
                  {:else}
                    <button class="kt-wahltaste {artKlasse('datei')}" disabled={beschaeftigt} onclick={() => dateiFeld?.click()}>
                      <i class={ART_SYMBOL.datei} aria-hidden="true"></i>{T.start.dateiOeffnen}
                    </button>
                  {/if}
                </span>
                {#if !ablage.echteDateien}
                  <input bind:this={dateiFeld} class="kt-unsichtbar" type="file" accept={SEITEN_ENDUNGEN.join(',')} tabindex="-1" aria-hidden="true" onchange={kopieGewaehlt} />
                {/if}
              </div>
            {/if}
          </div>
        </section>
      {/each}
    </div>

    <div class="fuss">
      <button class="kt-knopf flach" onclick={() => hilfeOeffnen()}>
        <i class="fa-solid fa-circle-question" aria-hidden="true"></i><span>{T.hilfe.titel}</span>
      </button>
      <button class="kt-knopf flach" onclick={einstellungenOeffnen}>
        <i class="fa-solid fa-gear" aria-hidden="true"></i><span>{T.leiste.einstellungen}</span>
      </button>
      <button class="kt-knopf flach" aria-expanded={hinweiseOffen} aria-controls="start-hinweise" onclick={() => (hinweiseOffen = !hinweiseOffen)}>
        <i class="fa-solid fa-circle-info" aria-hidden="true"></i><span>{T.start.hinweise}</span>
        <i class="fa-solid {hinweiseOffen ? 'fa-chevron-up' : 'fa-chevron-down'} klein" aria-hidden="true"></i>
      </button>
      <span class="wahl" role="group" aria-label={T.darstellung.farbschema}>
        <button class="kt-knopf flach" class:an={!anzeige.dunkel} title={T.darstellung.schemata.hell} aria-label={T.darstellung.schemata.hell}
          aria-pressed={!anzeige.dunkel} onclick={() => modus(false)}><i class="fa-solid fa-sun" aria-hidden="true"></i></button>
        <button class="kt-knopf flach" class:an={anzeige.dunkel} title={T.darstellung.schemata.dunkel} aria-label={T.darstellung.schemata.dunkel}
          aria-pressed={anzeige.dunkel} onclick={() => modus(true)}><i class="fa-solid fa-moon" aria-hidden="true"></i></button>
      </span>
      {#if AUSGABE.art === 'basic'}<seiten-teilen></seiten-teilen>{/if}
    </div>
    {#if hinweiseOffen}
      <!-- Was nur erklärt und nichts tut: hier statt an den Tasten. -->
      <dl class="hinweise" id="start-hinweise">
        <dt>{T.speicher.neuerBereich}</dt><dd>{lokalNeuText}{#if zentrale.length > 0} {T.start.zentralBereichText(zentrale)}{/if}</dd>
        {#if neuMoeglich}<dt>{T.start.gruppeNeu}</dt><dd>{kopie ? T.start.neuesDokumentGesichert : T.start.neuesDokumentText}</dd>{/if}
        {#if ablage.echteDateien}
          <dt>{T.start.ordnerOeffnen}</dt><dd>{T.start.ordnerOeffnenText}</dd>
          <dt>{T.start.dateiOeffnen}</dt><dd>{T.start.dateiOeffnenText}</dd>
        {:else if kopie}
          <dt>{T.start.dateiOeffnen}</dt><dd>{T.start.dateiKopieText}</dd>
        {/if}
        {#if ablage.echteDateien || kopie}<dt>{T.start.ablegenTitel}</dt><dd>{ablage.echteDateien ? T.start.ablegenText : T.start.ablegenDateiText}</dd>{/if}
        <dt>{T.hilfe.titel}</dt><dd>{T.start.hilfeText}</dd>
      </dl>
    {/if}
  </main>
  <p class="version kt-gedimmt" title={vorrat.fassung || undefined}>{T.einstellungen.version} {version}</p>
  {#if AUSGABE.art === 'basic'}<seiten-fuss></seiten-fuss>{/if}
</div>

<style>
  /* Bezug für alles absolut Gesetzte darin (Texte nur für den Bildschirmleser, Dateiwahl): So rollt nur die Startseite,
     das Dokument wird nie höher als das Fenster. */
  .start {
    position: relative;
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow-y: auto;
    background: var(--kt-flaeche-inhalt);
  }
  .start.ueber-ablage { background: var(--kt-akzent-flaeche); }
  .spalte {
    flex: 1 0 auto;
    width: 100%;
    max-width: 34rem;
    margin: 0 auto;
    padding: max(var(--kt-abstand-6), 6vh) var(--kt-abstand-4) var(--kt-abstand-6);
  }
  .spalte.breit { max-width: 64rem; }
  .kopf { display: flex; flex-direction: column; align-items: center; gap: var(--kt-abstand-2); margin-bottom: var(--kt-abstand-5); text-align: center; }
  .logo { width: 3rem; height: 3rem; }
  h1 { margin: 0; font-size: 2rem; font-weight: 700; letter-spacing: -0.01em; }
  .netz { display: flex; align-items: center; gap: var(--kt-abstand-2); }
  .netz:empty { display: none; }
  .sicherung-erinnerung {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--kt-abstand-2) var(--kt-abstand-3);
    margin: 0 auto var(--kt-abstand-4); color: var(--kt-text-gedimmt); text-align: center;
  }
  .sicherung-erinnerung i { color: var(--kt-symbol); }
  .ablegen { display: flex; justify-content: center; gap: var(--kt-abstand-2); margin: 0 0 var(--kt-abstand-4); color: var(--kt-akzent); font-weight: 600; }

  /* Übersicht und zuletzt bearbeitete Dokumente (Entwurf Übersicht 01, Startseite). */
  .uebersicht-block { width: min(100%, 35rem); margin: 0 auto var(--kt-abstand-5); display: flex; flex-direction: column; gap: 6px; }
  .uebersichtskarte {
    display: flex; gap: 16px; align-items: center; padding: 14px; border: 0; border-radius: 6px; background: var(--kt-flaeche-leiste);
    text-align: left; width: 100%; color: var(--kt-text); font: inherit;
  }
  .uebersichtskarte:hover, .uebersichtskarte:focus-visible { background: var(--kt-flaeche-hover); outline: none; }
  .uebersichtskarte .stapel { position: relative; height: 82px; flex: none; }
  .uebersichtskarte .stapel .lage { position: absolute; width: 50px; }
  .uebersichtskarte .stapel :global(.umschlag) { font-size: 0.7rem; }
  .uebersichtskarte .text { display: flex; flex-direction: column; min-width: 0; }
  .uebersichtskarte .text strong { font-size: 1.1em; font-weight: 600; }
  .uebersichtskarte .text span { color: var(--kt-text-gedimmt); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .uebersichtskarte > i { margin-left: auto; color: var(--kt-text-gedimmt); }
  .zuletzt { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin-top: 4px; }
  .zuletzt button {
    display: flex; gap: 8px; align-items: center; padding: 8px; border: 0; border-radius: 4px; text-align: left; min-width: 0;
    background: none; color: var(--kt-text); font: inherit; min-height: max(32px, var(--kt-tippziel));
  }
  .zuletzt button:hover, .zuletzt button:focus-visible { background: var(--kt-flaeche-hover); outline: none; }
  /* Das Blatt ist immer hell, wie auf den Karten der Übersicht. */
  .mini {
    width: 30px; aspect-ratio: 210 / 297; flex: none; background: #fdfcf8; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25); overflow: hidden;
    display: flex; align-items: center; justify-content: center; color: #6b7280; font-size: 0.75rem;
  }
  .mini :global(svg) { width: 100%; height: 100%; display: block; }
  .mini.papier { background: repeating-linear-gradient(#fdfcf8 0 4px, #e3e8f0 4px 5px); }
  .zuletzt .titel { font-size: 0.9em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  @media (max-width: 34rem) {
    .zuletzt { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  .raster {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
    gap: var(--kt-abstand-5);
    align-items: start;
  }
  /*
   * Fluchten eines Speichers, auch für StartListe und PapierkorbBlock:
   *   --start-einzug        vom linken Rand einer Zeile oder Taste bis zur Symbolspalte
   *   --start-symbolspalte  Breite der Symbolspalte; so breit wie das Kästchen im Kopf, jedes Symbol steht darin mittig
   *   --start-luecke        von der Symbolspalte bis zum Text
   *   --start-textachse     Beginn jedes Texts, auch ohne Symbol davor (Name des Speichers, Gruppentitel, Hinweise)
   *   --start-rand          vom letzten Inhalt rechts (Angaben, "Mehr", Lampe) bis zum rechten Rand
   *   --start-weg-breite    Mindestbreite einer Spalte im Raster der Tasten
   *   --start-name-min      Mindestplatz des Namens in einer Zeile der Liste, bevor Ort und Zeit kürzen ...
   *   --start-name-anteil   ... höchstens dieser Anteil der Zeile
   *   --start-umbruch       Grundbreite eines Eintrags oder Felds neben seiner Taste; ist weniger Platz, rückt die Taste
   *                         in die nächste Zeile (Papierkorb, Name bei "Neuer Bereich", Suche bei "Alle zeigen")
   * StartListe und PapierkorbBlock stehen nur hier und setzen diese Maße voraus. Ein Symbol steht immer mittig in der
   * Symbolspalte, ein Text immer an der Textachse; ein Symbol vor einem Titel hängt links vor der Textachse.
   */
  .speicher {
    --start-einzug: var(--kt-abstand-1);
    --start-symbolspalte: 2rem;
    --start-luecke: var(--kt-abstand-2);
    --start-textachse: calc(var(--start-einzug) + var(--start-symbolspalte) + var(--start-luecke));
    --start-rand: var(--kt-abstand-3);
    --start-weg-breite: 9.5rem;
    --start-name-min: 6em;
    --start-name-anteil: 40%;
    --start-umbruch: 8rem;
    min-width: 0;
  }
  /*
   * Flache Taste ganz rechts ("Mehr", "Wiederherstellen"): Ohne den unsichtbaren seitlichen Rahmen endet sie am Rand.
   * Gewicht genau zwei Klassen: mehr als der Knopf (.kt-knopf), weniger als Regeln eines Zustands in Liste und Papierkorb.
   */
  :where(.speicher) :global(.kt-knopf.start-randtaste) { font-size: 0.8rem; padding: 0 var(--start-rand) 0 var(--kt-abstand-2); border-inline-width: 0; }
  .speicher-kopf {
    display: flex;
    align-items: center;
    gap: var(--start-luecke);
    padding: 0 var(--start-rand) var(--kt-abstand-2) var(--start-einzug);
    border-bottom: 1px solid var(--kt-linie);
    margin-bottom: var(--kt-abstand-2);
  }
  .symbol {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: var(--start-symbolspalte);
    height: var(--start-symbolspalte);
    border-radius: 4px;
    background: var(--kt-flaeche-leiste);
    color: var(--kt-symbol);
  }
  /* Lange Namen und Orte ohne Leerzeichen brechen um, statt unter die Lampe und über den Speicher zu laufen. */
  .text { display: flex; flex-direction: column; flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .text strong { font-weight: 600; }
  .text > span { color: var(--kt-text-gedimmt); font-size: 0.85rem; }

  /*
   * Wege: Tasten mit dem Symbol ihrer Art, in Gruppen mit kurzer Überschrift. Jede Reihe nimmt dieselbe Vorlage in
   * derselben Breite, so stehen die Tasten aller Gruppen in denselben Spalten (auto-fill hält leere Spalten frei).
   */
  .wege { display: flex; flex-direction: column; gap: var(--kt-abstand-3); margin-top: var(--kt-abstand-3); }
  .gruppe { display: flex; flex-direction: column; gap: var(--kt-abstand-1); }
  .gruppe-titel {
    display: flex;
    align-items: center;
    gap: var(--start-luecke);
    padding-left: var(--start-textachse);
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--kt-text-gedimmt);
  }
  .gruppe-titel > i {
    flex: none;
    width: var(--start-symbolspalte);
    margin-left: calc(-1 * (var(--start-symbolspalte) + var(--start-luecke)));
    text-align: center;
  }
  .tasten-reihe {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--start-weg-breite)), 1fr));
    gap: var(--kt-abstand-2);
  }
  .tasten-reihe .kt-wahltaste { min-width: 0; overflow-wrap: anywhere; gap: var(--start-luecke); padding-left: var(--start-einzug); }
  .tasten-reihe .kt-wahltaste > i { width: var(--start-symbolspalte); }
  .neu-bereich {
    display: flex;
    flex-direction: column;
    gap: var(--kt-abstand-2);
    padding: var(--kt-abstand-2) var(--start-rand) var(--kt-abstand-2) 0;
  }
  .neu-bereich .gruppe-titel { color: var(--kt-text); font-size: 0.9rem; font-weight: 500; }
  .namenszeile { display: flex; flex-wrap: wrap; gap: var(--kt-abstand-2); padding-left: var(--start-textachse); }
  /* Das Feld darf schmaler werden als seine eigene Mindestbreite; die Tasten rücken dann darunter. */
  .namenszeile .kt-eingabe { flex: 1 1 var(--start-umbruch); width: auto; min-width: 0; }

  .fuss { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--kt-abstand-2); margin-top: var(--kt-abstand-6); }
  .fuss .kt-knopf { color: var(--kt-text-gedimmt); }
  .fuss .kt-knopf:hover, .fuss .kt-knopf:focus-visible { color: var(--kt-text); }
  .fuss i { color: var(--kt-symbol); }
  .fuss .klein { font-size: 0.7rem; }
  .wahl { display: inline-flex; background: var(--kt-flaeche-hover); border-radius: 5px; padding: 3px; gap: 2px; align-self: center; }
  .wahl .kt-knopf { min-width: max(30px, var(--kt-tippziel)); justify-content: center; padding: 0 9px; }
  .wahl .kt-knopf.an { background: var(--kt-flaeche-inhalt); color: var(--kt-text); }
  /* Bausteine der öffentlichen Seite (ausgabe/vite-web.ts), wie die Tasten daneben */
  seiten-teilen { --seite-taste: max(32px, var(--kt-tippziel)); color: var(--kt-text-gedimmt); align-self: center; }
  seiten-teilen:hover { color: var(--kt-text); }
  seiten-fuss { flex: none; color: var(--kt-text-gedimmt); padding-bottom: env(safe-area-inset-bottom, 0px); }
  .hinweise {
    max-width: 34rem;
    margin: var(--kt-abstand-3) auto 0;
    padding: var(--kt-abstand-3) var(--kt-abstand-4);
    border-radius: 4px;
    background: var(--kt-flaeche-leiste);
    font-size: 0.85rem;
  }
  .hinweise dt { font-weight: 600; margin-top: var(--kt-abstand-2); }
  .hinweise dt:first-child { margin-top: 0; }
  .hinweise dd { margin: 0; color: var(--kt-text-gedimmt); }
  /* Version unten mittig: wächst die Seite, rückt sie mit nach unten. */
  .version {
    flex: none;
    margin: 0;
    padding: 0 var(--kt-abstand-4) calc(var(--kt-abstand-4) + env(safe-area-inset-bottom, 0px));
    text-align: center;
    font-size: 0.8rem;
  }
</style>
