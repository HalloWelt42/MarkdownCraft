<!--
  PDF exportieren: Seitenbild wählen (dauerhaft in den Einstellungen), "PDF erstellen", danach Vorschau
  des fertigen PDF, wo es gesetzt wurde und welche Normen es erfüllt, der vollständige Exportbericht und die Ausgabe
  (App: Speicherdialog des Systems; Browser: Herunterladen; iPad und iPhone: Teilen). Zwei Schritte, weil Teilen auf
  iPad und iPhone eine frische Geste braucht. Abbrechen und Schließen beenden den Satz bzw. verwerfen sein Ergebnis.

  Mit Dateityp PNG zeichnet derselbe Dialog die Seiten des fertigen PDF als Bilder in der gewählten Auflösung
  (dauerhaft in den Einstellungen): eine Seite ein PNG, mehrere ein ZIP. Ändert sich nur Dateityp oder Auflösung, bleibt
  das PDF, wie es ist, und nur die Ausgabe entsteht neu; "Neu erstellen" setzt auch das PDF neu. Ergebnis und Speichern
  folgen immer dem gewählten Dateityp: Das PDF gibt es, solange es zum Seitenbild passt, die Bilder, solange auch die
  Auflösung passt.
-->
<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { einstellungen, seitenbildAus } from '../../kern/einstellungen.svelte';
  import { AUSRICHTUNGEN, blattMasse, DRUCK_SCHRIFTGROESSEN, PAPIERFORMATE, RANDARTEN } from '../../kern/seitenbild';
  import { aufloesungPruefen, blattPixel, PNG_AUFLOESUNGEN, SEITEN_DATEITYPEN, type SeitenDateityp } from '../../export/png';
  import { berichtGruppen, type Exportbericht } from '../../pdf/bericht';
  import { istAbbruch, LadeFehler, type ErzeugerKennung, type Norm, type Schritt } from '../../pdf/erzeuger';
  import type { PdfVorschau } from '../../pdf/vorschau';
  import { T } from '../../texte/huelle';
  import { groesseText } from '../../texte/editor-medien';
  import { TEXTE_PDF as P } from '../../texte/pdf';
  import Dialog from '../bausteine/Dialog.svelte';
  import Schalter from '../bausteine/Schalter.svelte';
  import { dateiAusgeben, pdfDatei, speichernMitDialog, teilen, teilenAngeboten } from '../dienste/ausgabe';
  import { dialogSchliessen } from '../zustand/dialoge.svelte';
  import { melden } from '../zustand/meldungen.svelte';
  import { dokumente } from '../../kern/dokument.svelte';
  import { seitenHoehe } from '../../handschrift/seiten';
  import { seitenMasse } from '../../pdf/handschrift';
  import { reiheDesOffenenBlatts, type HandschriftUmfang } from '../pdf/reihe';
  import { schreibzustand } from '../schreibseite/zustand.svelte';

  let { dateityp: gewuenscht }: { dateityp: SeitenDateityp } = $props();

  const UMFAENGE: readonly HandschriftUmfang[] = ['blatt', 'reihe'];

  /** Bis so viele Stellen je Art zeigt der Bericht gleich; "Alle zeigen" öffnet den Rest. */
  const STELLEN_SICHTBAR = 4;

  /** Das gesetzte PDF; Grundlage jeder Ausgabe. */
  interface Satz {
    pdf: Uint8Array;
    /** Das PDF als Datei zum Speichern. */
    datei: File;
    stamm: string;
    dateiname: string;
    bericht: Exportbericht;
    seiten: number;
    ort: ErzeugerKennung;
    normen: Norm[];
    /** Seitenbild, mit dem gesetzt wurde. */
    stand: string;
  }

  /** Die Seiten des PDF als Bilder (PNG). */
  interface Bildausgabe {
    datei: File;
    /** Seitenbild und Auflösung beim Zeichnen; passt er nicht mehr, entstehen die Bilder neu. */
    schluessel: string;
    seiten: number;
    /** Pixel der ersten Seite. */
    breite: number;
    hoehe: number;
    dpi: number;
  }

  /** Arten im Bericht, deren Stellen alle offen stehen. */
  let offeneArten = $state<string[]>([]);
  const mitDialog = speichernMitDialog();

  let dateityp = $state<SeitenDateityp>(untrack(() => gewuenscht));
  let schritt = $state<Schritt | null>(null);
  /** Fortschritt beim Zeichnen der Bilder. */
  let bilder = $state<{ fertig: number; gesamt: number } | null>(null);
  let satz = $state.raw<Satz | null>(null);
  let seitenbilder = $state.raw<Bildausgabe | null>(null);
  let fehler = $state<string | null>(null);
  let vorschau: PdfVorschau | null = null;
  let steuerung: AbortController | null = null;
  let seitenListe = $state<HTMLElement>();
  let verhaeltnis = $state(Math.SQRT2);

  /**
   * Handschrift: je Blattseite eine PDF-Seite im Verhältnis des Blatts. Dann zählen nur Format und Umfang,
   * Ausrichtung, Ränder, Schrift und Seitenzahlen wirken nicht und fehlen. Im Stapel oder Heft wählt "Umfang" zwischen
   * dem offenen Blatt und allen.
   */
  const handschrift = untrack(() => dokumente.zustand.aktuell?.art === 'handschrift');
  const reihe = handschrift ? untrack(reiheDesOffenenBlatts) : null;
  let umfang = $state<HandschriftUmfang>(reihe ? 'reihe' : 'blatt');
  const umfaenge: Record<HandschriftUmfang, string> = reihe?.art === 'heft'
    ? { blatt: P.dialog.umfaenge.seite, reihe: P.dialog.umfaenge.heft }
    : { blatt: P.dialog.umfaenge.blatt, reihe: P.dialog.umfaenge.stapel };

  /** Alles, was das Seitenbild bestimmt; ändert es sich nach dem Erstellen, zeigt das PDF den alten Stand. */
  const stand = $derived(handschrift ? JSON.stringify([einstellungen.pdfFormat, umfang]) :
    JSON.stringify([
      einstellungen.pdfFormat,
      einstellungen.pdfAusrichtung,
      einstellungen.druckRaender,
      einstellungen.druckSchriftgroesse,
      einstellungen.druckSeitenzahlen,
      einstellungen.schriftart,
    ]),
  );
  const dpi = $derived(aufloesungPruefen(einstellungen.pngAufloesung));
  /** Angebotene Auflösungen; eine anders gespeicherte steht mit in der Liste. */
  const aufloesungen = $derived([...new Set<number>([...PNG_AUFLOESUNGEN, dpi])].sort((a, b) => a - b));
  /** Pixel einer Seite: bei Handschrift die der offenen Blattseite im gewählten Format, sonst das Blatt des Seitenbilds. */
  const pixel = $derived.by(() => {
    const blatt = handschrift ? schreibzustand.flaeche?.blatt : undefined;
    const masse = blatt ? seitenMasse(blatt.breite, seitenHoehe(blatt), einstellungen.pdfFormat) : blattMasse(seitenbildAus(einstellungen));
    return blattPixel(masse, dpi);
  });
  const schluessel = $derived(JSON.stringify([stand, dpi]));
  const veraltet = $derived(!!satz && satz.stand !== stand);
  /** Die Bilder, solange Seitenbild und Auflösung passen. */
  const bilderJetzt = $derived(seitenbilder?.schluessel === schluessel ? seitenbilder : null);
  /** Was "Speichern" ausgibt, passend zum gewählten Dateityp; null, solange es dafür nichts Aktuelles gibt. */
  const ausgabe = $derived<File | null>(dateityp === 'png' ? (bilderJetzt?.datei ?? null) : satz && !veraltet ? satz.datei : null);
  const laeuft = $derived(schritt !== null || bilder !== null);
  const gruppen = $derived(satz ? berichtGruppen(satz.bericht) : []);
  const teilenMoeglich = $derived(!!ausgabe && teilenAngeboten(ausgabe));
  const titel = $derived(dateityp === 'png' ? P.dialog.titelPng : P.dialog.titel);

  function vorschauFreigeben(): void {
    vorschau?.freigeben();
    vorschau = null;
  }

  /** Öffnet die Vorschau eines PDF; liefert die Zahl seiner Seiten, 0, wenn sie scheitert (dann bleibt `vorschau` leer). */
  async function vorschauLaden(pdf: Uint8Array): Promise<number> {
    schritt = 'vorschau';
    const { vorschauOeffnen } = await import('../../pdf/vorschau');
    vorschauFreigeben();
    try {
      vorschau = await vorschauOeffnen(pdf);
      verhaeltnis = await vorschau.verhaeltnis(1);
    } catch {
      melden(P.meldung.vorschauFehler, 'info');
    }
    return vorschau?.seiten ?? 0;
  }

  /** Setzt das PDF neu und öffnet seine Vorschau. */
  async function setzen(signal: AbortSignal, standJetzt: string): Promise<void> {
    schritt = 'aufbereiten';
    const { pdfErstellen } = await import('../pdf/ablauf');
    const quelle = handschrift ? ({ art: 'handschrift', umfang } as const) : ({ art: 'seite' } as const);
    const ergebnis = await pdfErstellen({ signal, fortschritt: (s) => (schritt = s) }, quelle);
    const seiten = await vorschauLaden(ergebnis.pdf);
    if (signal.aborted) return;
    offeneArten = [];
    seitenbilder = null;
    satz = { ...ergebnis, datei: pdfDatei(ergebnis.pdf, ergebnis.dateiname), seiten, stand: standJetzt };
  }

  /** Zeichnet die Seiten des gesetzten PDF als PNG, über die Vorschau. */
  async function bilderZeichnen(gesetzt: Satz, signal: AbortSignal, dpiJetzt: number, schluesselJetzt: string): Promise<Bildausgabe> {
    if (!vorschau) throw new Error('keine Vorschau');
    schritt = null;
    bilder = { fertig: 0, gesamt: vorschau.seiten };
    const { seitenbilderErstellen } = await import('../../export/seitenbilder');
    const r = await seitenbilderErstellen(vorschau, gesetzt.stamm, dpiJetzt, { signal, fortschritt: (fertig, gesamt) => (bilder = { fertig, gesamt }) });
    return { datei: r.datei, schluessel: schluesselJetzt, seiten: r.seiten, breite: r.breite, hoehe: r.hoehe, dpi: dpiJetzt };
  }

  /**
   * Erstellt die Ausgabe; das PDF wird nur neu gesetzt, wenn es fehlt, veraltet ist oder `neu` es verlangt. Für das PDF
   * ist es damit fertig, für PNG entstehen danach die Bilder.
   */
  async function erstellen(neu: boolean): Promise<void> {
    if (laeuft) return;
    steuerung = new AbortController();
    const signal = steuerung.signal;
    const jetzt = { stand, dateityp, dpi, schluessel };
    fehler = null;
    try {
      if (neu || !satz || satz.stand !== jetzt.stand) await setzen(signal, jetzt.stand);
      else if (jetzt.dateityp === 'png' && !vorschau) {
        // Die Bilder entstehen über die Vorschau. Ist sie vorhin gescheitert, setzt dieser Klick dort neu an.
        const vorher = satz;
        const seiten = await vorschauLaden(vorher.pdf);
        if (!signal.aborted) satz = { ...vorher, seiten };
      }
      const gesetzt = satz;
      if (signal.aborted || !gesetzt) return;
      if (jetzt.dateityp === 'png') {
        try {
          seitenbilder = await bilderZeichnen(gesetzt, signal, jetzt.dpi, jetzt.schluessel);
        } catch (e) {
          if (istAbbruch(e) || signal.aborted) throw e;
          fehler = P.meldung.bilderFehler;
        }
      }
    } catch (e) {
      if (istAbbruch(e) || signal.aborted) melden(jetzt.dateityp === 'png' ? P.meldung.abgebrochenPng : P.meldung.abgebrochen, 'info');
      else if (e instanceof Error && e.name === 'ZuGross') {
        const z = e as Error & { umfang: number; grenze: number; dienstMoeglich: boolean };
        fehler = (z.dienstMoeglich ? P.dialog.zuGrossDienst : P.dialog.zuGross)(groesseText(z.umfang), groesseText(z.grenze));
      } else if (e instanceof LadeFehler) fehler = P.meldung.satzFehlt;
      else fehler = `${P.meldung.fehler}${e instanceof Error && e.message ? `\n${e.message}` : ''}`;
    } finally {
      schritt = null;
      bilder = null;
      steuerung = null;
    }
  }

  function abbrechen(): void {
    steuerung?.abort();
  }

  function schliessen(): void {
    abbrechen();
    dialogSchliessen();
  }

  function speichern(): void {
    if (ausgabe) void dateiAusgeben(ausgabe, dateityp === 'png' ? P.dialog.speichernTitelPng : P.dialog.speichernTitel);
  }

  function artUmschalten(art: string): void {
    offeneArten = offeneArten.includes(art) ? offeneArten.filter((a) => a !== art) : [...offeneArten, art];
  }

  function teilenJetzt(): void {
    if (ausgabe) void teilen(ausgabe);
  }

  /** Zeichnet eine Seite, sobald sie in Sicht kommt (lange Dokumente bleiben flüssig). */
  function seiteZeichnen(leinwand: HTMLCanvasElement, nummer: number) {
    let gezeichnet = false;
    const beobachter = new IntersectionObserver(
      (eintraege) => {
        const breite = leinwand.clientWidth;
        if (gezeichnet || !breite || !vorschau || !eintraege.some((e) => e.isIntersecting)) return;
        gezeichnet = true;
        void vorschau.zeichnen(nummer, leinwand, breite).catch(() => undefined);
      },
      { root: seitenListe, rootMargin: '400px 0px' },
    );
    beobachter.observe(leinwand);
    return { destroy: () => beobachter.disconnect() };
  }

  onDestroy(() => {
    abbrechen();
    vorschauFreigeben();
  });
</script>

{#snippet segment<W extends string>(beschriftung: string, werte: readonly W[], wert: W, texte: Record<W, string>, setzen: (w: W) => void)}
  <div class="feld">
    <span class="beschriftung">{beschriftung}</span>
    <div class="kt-segment" role="radiogroup" aria-label={beschriftung}>
      {#each werte as w (w)}
        <button class:aktiv={wert === w} role="radio" aria-checked={wert === w} disabled={laeuft} onclick={() => setzen(w)}>{texte[w]}</button>
      {/each}
    </div>
  </div>
{/snippet}

<Dialog {titel} onschliessen={schliessen} breite="breit">
  <div class="aufbau">
    <section class="einstellungen" aria-label={titel}>
      {@render segment(P.dialog.dateityp, SEITEN_DATEITYPEN, dateityp, P.dialog.dateitypen, (w) => (dateityp = w))}
      {@render segment(P.dialog.format, PAPIERFORMATE, einstellungen.pdfFormat, P.dialog.formate, (w) => (einstellungen.pdfFormat = w))}
      {#if handschrift}
        {#if reihe}
          {@render segment(P.dialog.umfang, UMFAENGE, umfang, umfaenge, (w) => (umfang = w))}
        {/if}
      {:else}
        {@render segment(P.dialog.ausrichtung, AUSRICHTUNGEN, einstellungen.pdfAusrichtung, P.dialog.ausrichtungen, (w) => (einstellungen.pdfAusrichtung = w))}
        {@render segment(P.dialog.raender, RANDARTEN, einstellungen.druckRaender, P.dialog.raenderArten, (w) => (einstellungen.druckRaender = w))}
        <div class="feld">
          <label class="beschriftung" for="pdf-schrift">{P.dialog.schrift}</label>
          <select id="pdf-schrift" class="kt-eingabe auswahl" bind:value={einstellungen.druckSchriftgroesse} disabled={laeuft}>
            {#each DRUCK_SCHRIFTGROESSEN as pt (pt)}<option value={pt}>{P.dialog.punkt(pt)}</option>{/each}
          </select>
        </div>
        <div class="feld zeile">
          <span class="beschriftung">{P.dialog.seitenzahlen}</span>
          <Schalter an={einstellungen.druckSeitenzahlen} beschriftung={P.dialog.seitenzahlen} onwechsel={(an) => (einstellungen.druckSeitenzahlen = an)} />
        </div>
      {/if}
      {#if dateityp === 'png'}
        <div class="feld">
          <label class="beschriftung" for="png-aufloesung">{P.dialog.aufloesung}</label>
          <select id="png-aufloesung" class="kt-eingabe auswahl" value={dpi} disabled={laeuft}
            onchange={(e) => (einstellungen.pngAufloesung = Number(e.currentTarget.value))}>
            {#each aufloesungen as d (d)}<option value={d}>{P.dialog.dpi(d)}</option>{/each}
          </select>
          <span class="pixel kt-gedimmt">{P.dialog.pixel(pixel.breite, pixel.hoehe)}</span>
        </div>
      {/if}
    </section>

    <section class="ergebnis" aria-live="polite">
      {#if laeuft}
        <p class="stand">
          <i class="fa-solid fa-circle-notch fa-spin" aria-hidden="true"></i>{bilder ? P.bilder(bilder.fertig, bilder.gesamt) : schritt ? P.schritte[schritt] : ''}
        </p>
      {:else if fehler}
        <p class="fehler">{fehler}</p>
      {:else if dateityp === 'png' && bilderJetzt}
        <p class="stand">
          <i class="fa-regular fa-file-image" aria-hidden="true"></i>{P.dialog.fertigBilder(bilderJetzt.seiten, groesseText(bilderJetzt.datei.size))}
        </p>
        <p class="normen kt-gedimmt">{P.dialog.pixel(bilderJetzt.breite, bilderJetzt.hoehe)} · {P.dialog.dpi(bilderJetzt.dpi)}</p>
      {:else if dateityp === 'pdf' && satz}
        <p class="stand">
          <i class="fa-regular fa-file-pdf" aria-hidden="true"></i>{P.dialog.fertig(satz.seiten, groesseText(satz.pdf.length))}
        </p>
        <p class="normen kt-gedimmt">
          {P.dialog.orte[satz.ort]} · {satz.normen.length ? satz.normen.map((n) => P.dialog.normen[n]).join(', ') : P.dialog.ohneNorm}
        </p>
        {#if veraltet}<p class="hinweis">{P.dialog.veraltet}</p>{/if}
      {:else}
        <p class="kt-gedimmt leer">{dateityp === 'png' ? P.dialog.leerPng : P.dialog.leer}</p>
        {#if veraltet}<p class="hinweis">{P.dialog.veraltet}</p>{/if}
      {/if}

      {#if satz && satz.seiten > 0}
        <div class="seiten" bind:this={seitenListe} aria-label={P.dialog.vorschau} role="region" class:alt={veraltet || laeuft}>
          {#each { length: satz.seiten } as _, i (`${satz.stand}-${i}`)}
            <canvas class="seite" style:aspect-ratio="1 / {verhaeltnis}" aria-label={P.dialog.seite(i + 1)} use:seiteZeichnen={i + 1}></canvas>
          {/each}
        </div>
      {/if}

      {#if satz}
        <details class="bericht" open={gruppen.length > 0}>
          <summary>{P.bericht.titel}{#if gruppen.length}<span class="zahl">{gruppen.length}</span>{/if}</summary>
          {#if gruppen.length}
            <ul>
              {#each gruppen as g (g.art)}
                {@const offen = offeneArten.includes(g.art)}
                <li>
                  <span class="art">{P.bericht.arten[g.art]} <span class="zahl">{g.stellen.length}</span></span>
                  <span class="stellen kt-gedimmt">{(offen ? g.stellen : g.stellen.slice(0, STELLEN_SICHTBAR)).join(' · ')}</span>
                  {#if g.stellen.length > STELLEN_SICHTBAR}
                    <button class="kt-knopf flach mehr" aria-expanded={offen} onclick={() => artUmschalten(g.art)}>
                      {offen ? P.bericht.wenigerZeigen : P.bericht.alleZeigen(g.stellen.length)}
                    </button>
                  {/if}
                </li>
              {/each}
            </ul>
          {:else}
            <p class="kt-gedimmt">{P.bericht.alles}</p>
          {/if}
        </details>
      {/if}
    </section>
  </div>

  {#snippet fuss()}
    {#if laeuft}
      <button class="kt-knopf aktion" onclick={abbrechen}>{P.dialog.abbrechen}</button>
    {:else}
      <button class="kt-knopf aktion" onclick={schliessen}>{T.dialog.schliessen}</button>
      {#if ausgabe}
        {#if teilenMoeglich}
          <button class="kt-knopf aktion" onclick={speichern}><i class="fa-solid fa-download" aria-hidden="true"></i>{T.ausgabe.herunterladen}</button>
          <button class="kt-knopf primaer aktion" onclick={teilenJetzt}><i class="fa-solid fa-arrow-up-from-bracket" aria-hidden="true"></i>{T.ausgabe.teilen}</button>
        {:else}
          <button class="kt-knopf aktion" onclick={() => erstellen(true)}>{P.dialog.neuErstellen}</button>
          <button class="kt-knopf primaer aktion" onclick={speichern}><i class="fa-solid fa-download" aria-hidden="true"></i>{mitDialog ? T.ausgabe.speichern : T.ausgabe.herunterladen}</button>
        {/if}
      {:else}
        <button class="kt-knopf primaer aktion" data-anfang="ja" onclick={() => erstellen(false)}>
          {dateityp === 'png' ? P.dialog.erstellenPng : satz ? P.dialog.neuErstellen : P.dialog.erstellen}
        </button>
      {/if}
    {/if}
  {/snippet}
</Dialog>

<style>
  .aufbau {
    display: grid;
    grid-template-columns: minmax(0, 15rem) minmax(0, 1fr);
    gap: var(--kt-abstand-5);
    align-items: start;
  }
  .einstellungen {
    display: flex;
    flex-direction: column;
    gap: var(--kt-abstand-3);
  }
  .feld {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--kt-abstand-1);
    min-width: 0;
  }
  .feld.zeile {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    width: 100%;
  }
  .feld .kt-segment {
    max-width: 100%;
    flex-wrap: wrap;
  }
  .beschriftung {
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--kt-text-gedimmt);
  }
  .auswahl {
    min-width: 7rem;
  }
  .pixel {
    font-size: 0.8rem;
  }
  .ergebnis {
    display: flex;
    flex-direction: column;
    gap: var(--kt-abstand-3);
    min-width: 0;
  }
  .stand {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    margin: 0;
    font-weight: 600;
  }
  .leer, .hinweis, .fehler {
    margin: 0;
    font-size: 0.9rem;
    white-space: pre-line;
  }
  .hinweis {
    color: var(--kt-warnung);
  }
  .fehler {
    color: var(--kt-gefahr);
    overflow-wrap: anywhere;
  }
  .seiten {
    display: flex;
    flex-direction: column;
    gap: var(--kt-abstand-3);
    max-height: 60vh;
    overflow-y: auto;
    padding: var(--kt-abstand-3);
    border-radius: 4px;
    background: var(--kt-flaeche-leiste);
  }
  .seiten.alt {
    opacity: 0.55;
  }
  .seite {
    display: block;
    width: 100%;
    height: auto;
    background: #fff;
    box-shadow: 0 1px 3px rgba(20, 22, 26, 0.18);
  }
  .bericht {
    font-size: 0.875rem;
  }
  .bericht summary {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    min-height: max(var(--kt-zeile, 2rem), var(--kt-tippziel));
    font-weight: 600;
    cursor: pointer;
  }
  .zahl {
    padding: 0 0.4em;
    border-radius: 4px;
    background: var(--kt-flaeche-aktiv);
    font-size: 0.8rem;
  }
  .bericht ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--kt-abstand-2);
  }
  .bericht li {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
  }
  .stellen {
    overflow-wrap: anywhere;
  }
  .normen {
    margin: 0;
    font-size: 0.85rem;
  }
  .bericht .mehr {
    align-self: flex-start;
    min-height: var(--kt-tippziel);
    padding: 0 var(--kt-abstand-2);
    font-size: 0.85rem;
  }
  /* Auf schmalen Geräten mit großer Schrift bricht die Beschriftung um, statt über den Dialog hinauszuragen. */
  .aktion {
    max-width: 100%;
    white-space: normal;
    text-align: center;
  }
  @media (max-width: 48rem) {
    .aufbau {
      grid-template-columns: minmax(0, 1fr);
    }
    .seiten {
      max-height: 50vh;
    }
  }
</style>
