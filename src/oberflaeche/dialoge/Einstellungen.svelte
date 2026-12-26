<!--
  Einstellungen mit Tabs: Darstellung, Editor, Speichern, Dateien, Drucken, Anbindungen, Kürzel, Info. Jede Option aus
  kern/einstellungen.svelte.ts ist hier bedienbar und wirkt sofort; Anbindungen zeigen ihren Zustand.
  Speichern: Vorgabe für automatisches Speichern und je Speicher eine Abweichung, nur für Speicher, die es hier gibt.
  Schmal (Telefon): Reiter nur als Symbole mit je 44 px in einer Reihe, der Name des offenen Reiters steht als
  Überschrift über dem Inhalt; jedes Symbol trägt seinen Namen als aria-label und title.
-->
<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import { kommentarAutorStandard } from '../kommentare/kommentare.svelte';
  import { version } from '../../../package.json';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { AUSSCHNITT_STUFEN, einstellungen, LESETEMPO_STUFEN, OHNE_NETZ_STUFEN, PDF_GRENZEN, START_ANZAHL_STUFEN, SVG_BLOCK_STUFEN, VORGABEN, zuruecksetzen } from '../../kern/einstellungen.svelte';
  import { machbar } from '../../kern/netz.svelte';
  import { paketBereit, vorrat } from '../../vorrat/anschluss.svelte';
  import { appAktualisieren } from '../dienste/ohne-netz.svelte';
  import { DRUCK_SCHRIFTGROESSEN, RANDARTEN } from '../../kern/seitenbild';
  import { LESBAR_STUFEN } from '../../kern/seitenbreite';
  import { SCHEMATA } from '../../themen/schemata';
  import type { SchemaId } from '../../themen/schemata';
  import { T } from '../../texte/huelle';
  import { ANBINDUNG_TEXTE } from '../../texte/kern';
  import Dialog from '../bausteine/Dialog.svelte';
  import Schalter from '../bausteine/Schalter.svelte';
  import { bestaetigenDarueber, dialoge, dialogSchliessen, type EinstellungsTab } from '../zustand/dialoge.svelte';
  import { LOKAL } from '../dienste/ablage';
  import { sitzung } from '../zustand/sitzung.svelte';
  import { LEISTE_BREITE } from '../zustand/anzeige.svelte';
  import { RUHE_EINSTELLUNGEN } from '../dienste/sprache';
  import DarstellungsWahl from '../leiste/DarstellungsWahl.svelte';
  import KuerzelListe from './KuerzelListe.svelte';
  import Anbindungen from './einstellungen/Anbindungen.svelte';
  import Lizenzen from './einstellungen/Lizenzen.svelte';
  import KalenderKennwort from './einstellungen/KalenderKennwort.svelte';
  import Sicherung from './einstellungen/Sicherung.svelte';
  import SpracheStimme from './einstellungen/SpracheStimme.svelte';
  import { sicherungMoeglich } from '../sicherung/sicherung.svelte';
  import { mitteilungErlaubt } from '../kalender/erinnern.svelte';
  import type { Snippet } from 'svelte';
  import { onMount } from 'svelte';
  import { abweichungSetzen, regelFuer, WARTEZEITEN_MS, type AutoSpeichernRegel } from '../../kern/autospeichern';
  import { befehl, kuerzelTeile, kuerzelText } from '../../kern/befehle';
  import { istTelefon } from '../schreibseite/geraet';
  import type { SpeicherOrt } from '../../ablage/speicherort';
  import { speicherwahl } from '../dienste/speicherwahl.svelte';
  import { regelOrte } from '../dienste/speicherorte';
  import { kopieMoeglich } from '../start/oeffnen';
  import { anbindungen, PDFSATZ } from '../../kern/anbindungen.svelte';
  import { moeglicheOrte, type Satzort } from '../../pdf/wahl';
  import { TEXTE_PDF } from '../../texte/pdf';
  import { plattform } from '../pdf/erzeugerwahl';
  import { sprache } from '../../sprachen/sprachen';
  import { AUSGABE } from '$ausgabe';
  import { einstellungsTabs } from '../../ausgabe/schnittstelle';

  /** Tabs dieses Dialogs; jeder hat seine Adresse (`/~einstellungen/<tab>`). */
  type Tab = EinstellungsTab;

  let { tab }: { tab: EinstellungsTab } = $props();
  /** Tabs, die diese Ausgabe zeigt (src/ausgabe); eine Adresse auf einen anderen öffnet den ersten. */
  const SICHTBAR = einstellungsTabs(AUSGABE.faehigkeiten).filter((t) => t !== 'sicherung' || sicherungMoeglich());
  let aktiv = $state<Tab>('darstellung');
  $effect.pre(() => {
    aktiv = SICHTBAR.includes(tab) ? tab : 'darstellung';
  });
  // Der Tab steht in der Adresse (/~einstellungen/<tab>); der Router liest ihn am offenen Dialog.
  $effect(() => {
    const offen = dialoge.offen;
    const jetzt = aktiv;
    if (offen?.art === 'einstellungen' && offen.tab !== jetzt) offen.tab = jetzt;
  });

  const ALLE_TABS: { id: Tab; symbol: string }[] = [
    { id: 'darstellung', symbol: 'fa-solid fa-palette' },
    { id: 'editor', symbol: 'fa-solid fa-pen' },
    { id: 'speichern', symbol: 'fa-regular fa-floppy-disk' },
    { id: 'dateien', symbol: 'fa-regular fa-folder' },
    { id: 'sprache', symbol: 'fa-solid fa-language' },
    { id: 'anbindungen', symbol: 'fa-solid fa-plug' },
    { id: 'sicherung', symbol: 'fa-solid fa-box-archive' },
    { id: 'kalender', symbol: 'fa-regular fa-calendar' },
    { id: 'drucken', symbol: 'fa-solid fa-print' },
    { id: 'kuerzel', symbol: 'fa-regular fa-keyboard' },
    { id: 'info', symbol: 'fa-solid fa-circle-info' },
  ];
  const TABS = ALLE_TABS.filter((t) => SICHTBAR.includes(t.id));

  function tabTitel(id: Tab): string {
    return id === 'anbindungen' ? ANBINDUNG_TEXTE.tab : T.einstellungen.tabs[id];
  }

  /** Tabs ohne eigene Einstellungen haben kein "Zurücksetzen". */
  const OHNE_ZURUECKSETZEN: Tab[] = ['sicherung', 'anbindungen', 'kuerzel', 'info'];

  const MB = 1024 * 1024;
  const QUELLTEXT_STUFEN = [MB / 2, MB, 2 * MB, 5 * MB, 10 * MB, 20 * MB];
  const pdfGrenzen = $derived([...new Set([...PDF_GRENZEN, einstellungen.pdfBrowserGrenze])].sort((a, b) => a - b));

  // ---- PDF setzen: nur Orte, die es hier gibt; der Sync-Dienst nur, wenn er PDF setzen kann ----
  const geraet = plattform();
  const satzorte = $derived<Satzort[]>([
    'automatisch',
    ...moeglicheOrte(geraet).filter((o) => o !== 'typst-dienst' || !!anbindungen.nach(PDFSATZ)?.eingerichtet),
  ]);
  /** Die Auswahl zeigt eine gespeicherte Wahl, die es hier nicht gibt, als "Automatisch" (so wirkt sie auch). */
  const satzortWert = $derived(satzorte.includes(einstellungen.pdfSatzort) ? einstellungen.pdfSatzort : 'automatisch');
  onMount(() => void anbindungen.starten());
  let lizenzenOffen = $state(false);
  const quelltextStufen = $derived([...new Set([...QUELLTEXT_STUFEN, einstellungen.quelltextAbBytes])].sort((a, b) => a - b));
  const lesetempoStufen = $derived([...new Set([...LESETEMPO_STUFEN, einstellungen.woerterJeMinute])].sort((a, b) => a - b));
  const ausschnittStufen = $derived([...new Set([...AUSSCHNITT_STUFEN, einstellungen.ausschnittAbBytes])].sort((a, b) => a - b));
  const svgBlockStufen = $derived([...new Set([...SVG_BLOCK_STUFEN, einstellungen.svgBlockBisBytes])].sort((a, b) => a - b));

  // ---- Speichern ----
  const auto = $derived(einstellungen.autoSpeichern);
  /** Wählbare Wartezeiten samt einer gespeicherten, die nicht in der Liste steht. */
  const wartezeiten = $derived(
    [...new Set([...WARTEZEITEN_MS, auto.vorgabe.nachMs, ...Object.values(auto.abweichungen).flatMap((a) => (a.nachMs ? [a.nachMs] : []))])].sort((a, b) => a - b),
  );
  const orte = $derived(regelOrte(speicherwahl.spalten.map((s) => s.eintrag)));
  const speichernKuerzel = $derived(kuerzelText(befehl('datei.speichern')?.kuerzel?.alle ?? 'Mod+S'));

  function beschreibung(regel: AutoSpeichernRegel): string {
    return T.speichern.beschreibung(regel.an, T.einstellungen.sekunden(regel.nachMs));
  }

  /** Wert der Auswahl je Ort: '' wie Vorgabe, 'aus' oder die Wartezeit in Millisekunden. */
  function ortWert(ort: SpeicherOrt): string {
    const a = auto.abweichungen[ort];
    if (!a || (a.an === undefined && a.nachMs === undefined)) return '';
    const regel = regelFuer(auto, ort);
    return regel.an ? String(regel.nachMs) : 'aus';
  }

  function ortSetzen(ort: SpeicherOrt, wert: string): void {
    if (wert === '') abweichungSetzen(einstellungen.autoSpeichern, ort, null);
    else if (wert === 'aus') abweichungSetzen(einstellungen.autoSpeichern, ort, { an: false });
    else abweichungSetzen(einstellungen.autoSpeichern, ort, { an: true, nachMs: Number(wert) });
  }

  onMount(() => {
    if (speicherwahl.spalten.length === 0) void speicherwahl.laden();
  });

  // ---- Ohne Netz ----
  /** Stufen samt einem gespeicherten Wert, der nicht in der Liste steht. */
  const stufen = (liste: readonly number[], wert: number) => [...new Set([...liste, wert])].sort((a, b) => a - b);
  const bereichStufen = $derived(stufen(OHNE_NETZ_STUFEN.bereiche, einstellungen.ohneNetz.bereiche));
  const texteStufen = $derived(stufen(OHNE_NETZ_STUFEN.texteBytes, einstellungen.ohneNetz.texteBytes));
  const bilderStufen = $derived(stufen(OHNE_NETZ_STUFEN.bilderBytes, einstellungen.ohneNetz.bilderBytes));
  const lesbarStufen = $derived(stufen(LESBAR_STUFEN, einstellungen.lesbareZeichen));
  const mitZentral = $derived(speicherwahl.spalten.some((s) => s.eintrag.ablage.art === 'zentral'));
  const mitVorrat = $derived(vorrat.art !== 'aus');

  // ---- Info: der Ort beim Namen ----
  const zentrale = $derived(speicherwahl.spalten.filter((s) => s.eintrag.id !== LOKAL).map((s) => s.eintrag.name));
  /**
   * Wo der offene Bereich liegt; bei Cloud und NAS mit dem Namen des Speichers. Ohne offenen Bereich keine Angabe:
   * Die Art der Ablage sagt dann nur, was ginge (im Browser etwa "Ordner auf dem Rechner"), nicht, wo etwas liegt.
   */
  const ablageOrt = $derived.by(() => {
    const art = arbeitsbereich.zustand.bereich?.art;
    if (!art) return undefined;
    const zentral = art === 'zentral' ? speicherwahl.spalten.find((s) => s.eintrag.id === sitzung.speicher)?.eintrag.name : undefined;
    return zentral ? T.einstellungen.ablageZentral(zentral) : T.einstellungen.ablageArten[art];
  });

  function tabTasten(e: KeyboardEvent): void {
    const i = TABS.findIndex((t) => t.id === aktiv);
    const schritt = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    if (!schritt) return;
    e.preventDefault();
    aktiv = TABS[(i + schritt + TABS.length) % TABS.length].id;
    queueMicrotask(() => document.getElementById(`einstellung-tab-${aktiv}`)?.focus());
  }

  /** Mitteilungen nur mit Erlaubnis des Browsers; ohne sie bleibt es bei der Erinnerung in MarkdownCraft. */
  async function mitteilungSetzen(an: boolean): Promise<void> {
    einstellungen.kalender.mitteilung = an && (await mitteilungErlaubt());
  }

  async function allesZuruecksetzen(): Promise<void> {
    const ja = await bestaetigenDarueber({ titel: T.einstellungen.zuruecksetzenFrage, text: T.einstellungen.zuruecksetzenText, knopf: T.einstellungen.zuruecksetzenKnopf });
    if (ja) zuruecksetzen();
  }
</script>

{#snippet zeile(titel: string, text: string | undefined, bedienung: Snippet, symbol?: string)}
  <div class="zeile">
    <div class="beschreibung">
      <span class="titel">{#if symbol}<i class="{symbol} symbol" aria-hidden="true"></i>{/if}{titel}</span>
      {#if text}<span class="text">{text}</span>{/if}
    </div>
    <div class="bedienung">{@render bedienung()}</div>
  </div>
{/snippet}

{#snippet schemaWahl(wert: SchemaId, setzen: (id: SchemaId) => void, beschriftung: string)}
  <select class="kt-eingabe auswahl" value={wert} aria-label={beschriftung} onchange={(e) => setzen(e.currentTarget.value as SchemaId)}>
    {#each SCHEMATA as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
  </select>
{/snippet}

<Dialog titel={T.einstellungen.titel} onschliessen={dialogSchliessen} breite="breit" voll ruheGrund={RUHE_EINSTELLUNGEN}>
  <div class="aufbau">
    <div class="tabs" role="tablist" aria-orientation="vertical" tabindex="-1" onkeydown={tabTasten}>
      {#each TABS as t (t.id)}
        <button
          id="einstellung-tab-{t.id}"
          class="tab"
          class:aktiv={aktiv === t.id}
          role="tab"
          aria-selected={aktiv === t.id}
          aria-controls="einstellung-inhalt"
          tabindex={aktiv === t.id ? 0 : -1}
          data-anfang={aktiv === t.id ? 'ja' : undefined}
          aria-label={tabTitel(t.id)}
          title={tabTitel(t.id)}
          onclick={() => (aktiv = t.id)}
        >
          <i class={t.symbol} aria-hidden="true"></i><span class="tab-name">{tabTitel(t.id)}</span>
        </button>
      {/each}
    </div>

    <div class="inhalt" id="einstellung-inhalt" role="tabpanel" aria-labelledby="einstellung-tab-{aktiv}">
      <h3 class="reiter-titel">{tabTitel(aktiv)}</h3>
      {#if aktiv === 'darstellung'}
        <DarstellungsWahl />
        <div class="abschnitt">
          {#snippet hell()}{@render schemaWahl(einstellungen.systemHell, (id) => (einstellungen.systemHell = id), T.einstellungen.systemHell)}{/snippet}
          {@render zeile(T.einstellungen.systemHell, T.einstellungen.systemHellText, hell)}
          {#snippet dunkel()}{@render schemaWahl(einstellungen.systemDunkel, (id) => (einstellungen.systemDunkel = id), T.einstellungen.systemDunkel)}{/snippet}
          {@render zeile(T.einstellungen.systemDunkel, T.einstellungen.systemDunkelText, dunkel)}
          {#snippet leiste()}<Schalter an={einstellungen.leisteOffen} beschriftung={T.einstellungen.leisteOffen} onwechsel={(an) => (einstellungen.leisteOffen = an)} />{/snippet}
          {@render zeile(T.einstellungen.leisteOffen, T.einstellungen.leisteOffenText, leiste)}
          {#snippet breite()}
            <span class="zahl">
              <input class="kt-eingabe" type="range" min={LEISTE_BREITE.min} max={LEISTE_BREITE.max} step={LEISTE_BREITE.schritt} bind:value={einstellungen.leisteBreite} aria-label={T.einstellungen.leisteBreite} />
              <span class="wert">{einstellungen.leisteBreite.toLocaleString(sprache())} rem</span>
            </span>
          {/snippet}
          {@render zeile(T.einstellungen.leisteBreite, T.einstellungen.leisteBreiteText, breite)}
          {#snippet gliederung()}<Schalter an={einstellungen.gliederungOffen} beschriftung={T.einstellungen.gliederungOffen} onwechsel={(an) => (einstellungen.gliederungOffen = an)} />{/snippet}
          {@render zeile(T.einstellungen.gliederungOffen, T.einstellungen.gliederungOffenText, gliederung)}
          {#snippet kommentarSpalte()}<Schalter an={einstellungen.kommentareOffen} beschriftung={T.einstellungen.kommentareOffen} onwechsel={(an) => (einstellungen.kommentareOffen = an)} />{/snippet}
          {@render zeile(T.einstellungen.kommentareOffen, T.einstellungen.kommentareOffenText, kommentarSpalte)}
          {#snippet lesbar()}
            <select class="kt-eingabe auswahl" value={einstellungen.lesbareZeichen} aria-label={T.einstellungen.lesbareZeichen}
              onchange={(e) => (einstellungen.lesbareZeichen = Number(e.currentTarget.value))}>
              {#each lesbarStufen as n (n)}<option value={n}>{T.einstellungen.zeichenWert(n)}</option>{/each}
            </select>
          {/snippet}
          {@render zeile(T.einstellungen.lesbareZeichen, T.einstellungen.lesbareZeichenText, lesbar)}
        </div>
      {:else if aktiv === 'editor'}
        <div class="abschnitt">
          {#snippet start()}
            <div class="kt-segment" role="radiogroup" aria-label={T.einstellungen.startModus}>
              {#each ['bearbeiten', 'lesen'] as const as m (m)}
                <button class:aktiv={einstellungen.startModus === m} role="radio" aria-checked={einstellungen.startModus === m}
                  onclick={() => (einstellungen.startModus = m)}>{m === 'bearbeiten' ? T.kopf.bearbeiten : T.kopf.lesen}</button>
              {/each}
            </div>
          {/snippet}
          {@render zeile(T.einstellungen.startModus, T.einstellungen.startModusText, start)}
          {#snippet werkzeug()}<Schalter an={einstellungen.werkzeugleiste} beschriftung={T.einstellungen.werkzeugleiste} onwechsel={(an) => (einstellungen.werkzeugleiste = an)} />{/snippet}
          {@render zeile(T.einstellungen.werkzeugleiste, T.einstellungen.werkzeugleisteText, werkzeug)}
          {#snippet status()}<Schalter an={einstellungen.statusleiste} beschriftung={T.einstellungen.statusleiste} onwechsel={(an) => (einstellungen.statusleiste = an)} />{/snippet}
          {@render zeile(T.einstellungen.statusleiste, T.einstellungen.statusleisteText, status)}
          {#snippet lesetempo()}
            <!-- Die Lesezeit steht nur in der Statusleiste; ohne sie wirkt das Tempo nicht. -->
            <select class="kt-eingabe auswahl" value={einstellungen.woerterJeMinute} aria-label={T.einstellungen.lesetempo}
              disabled={!einstellungen.statusleiste} onchange={(e) => (einstellungen.woerterJeMinute = Number(e.currentTarget.value))}>
              {#each lesetempoStufen as n (n)}<option value={n}>{T.einstellungen.woerterJeMinute(n)}</option>{/each}
            </select>
          {/snippet}
          {@render zeile(T.einstellungen.lesetempo, T.einstellungen.lesetempoText, lesetempo)}
          {#snippet dimmen()}<Schalter an={einstellungen.fokusDimmen} beschriftung={T.einstellungen.fokusDimmen} onwechsel={(an) => (einstellungen.fokusDimmen = an)} />{/snippet}
          {@render zeile(T.einstellungen.fokusDimmen, T.einstellungen.fokusDimmenText, dimmen)}
          <!-- Am Telefon gibt es keine Tabs. -->
          {#if !istTelefon()}
            {#snippet tabsSchalter()}<Schalter an={einstellungen.tabs} beschriftung={T.einstellungen.seitenTabs} onwechsel={(an) => (einstellungen.tabs = an)} />{/snippet}
            {@render zeile(T.einstellungen.seitenTabs, T.einstellungen.seitenTabsText(kuerzelTeile('Mod')[0]), tabsSchalter)}
          {/if}
          {#snippet links()}<Schalter an={einstellungen.linkVorschlaege} beschriftung={T.einstellungen.linkVorschlaege} onwechsel={(an) => (einstellungen.linkVorschlaege = an)} />{/snippet}
          {@render zeile(T.einstellungen.linkVorschlaege, T.einstellungen.linkVorschlaegeText, links)}
          {#snippet zeichnung()}
            <input use:tastatur={'adresse'} class="kt-eingabe breit" type="url" bind:value={einstellungen.zeichnungQuelle} placeholder={T.einstellungen.zeichnungPlatzhalter}
              aria-label={T.einstellungen.zeichnung} />
          {/snippet}
          {@render zeile(T.einstellungen.zeichnung, T.einstellungen.zeichnungText, zeichnung)}
          {#snippet kommentarName()}
            <input use:tastatur={'name'} class="kt-eingabe breit" bind:value={einstellungen.kommentarName} placeholder={kommentarAutorStandard()}
              aria-label={T.einstellungen.kommentarName} />
          {/snippet}
          {@render zeile(T.einstellungen.kommentarName, T.einstellungen.kommentarNameText, kommentarName)}
        </div>
      {:else if aktiv === 'speichern'}
        <div class="abschnitt">
          {#snippet autoSchalter()}
            <Schalter an={auto.vorgabe.an} beschriftung={T.speichern.automatisch} onwechsel={(an) => (einstellungen.autoSpeichern.vorgabe.an = an)} />
          {/snippet}
          {@render zeile(T.speichern.automatisch, T.speichern.automatischText(speichernKuerzel), autoSchalter)}
          {#if auto.vorgabe.an}
            {#snippet wartezeit()}
              <select class="kt-eingabe auswahl" bind:value={einstellungen.autoSpeichern.vorgabe.nachMs} aria-label={T.speichern.wartezeit}>
                {#each wartezeiten as ms (ms)}<option value={ms}>{T.einstellungen.sekunden(ms)}</option>{/each}
              </select>
            {/snippet}
            {@render zeile(T.speichern.wartezeit, T.speichern.wartezeitText, wartezeit)}
          {/if}
        </div>
        {#if orte.length > 0}
          <div class="abschnitt">
            <h3 class="unterkopf">{T.speichern.jeSpeicher}</h3>
            <p class="hinweis">{[T.speichern.jeSpeicherText, kopieMoeglich() ? T.speichern.ohneOrt : ''].join(' ').trim()}</p>
            {#each orte as o (o.ort)}
              {#snippet ortWahl()}
                <select class="kt-eingabe auswahl" value={ortWert(o.ort)} aria-label={T.speichern.ortWahl(o.name)}
                  onchange={(e) => ortSetzen(o.ort, e.currentTarget.value)}>
                  <option value="">{T.speichern.wieVorgabe(beschreibung(auto.vorgabe))}</option>
                  <option value="aus">{T.speichern.aus}</option>
                  {#each wartezeiten as ms (ms)}<option value={String(ms)}>{T.speichern.nach(T.einstellungen.sekunden(ms))}</option>{/each}
                </select>
              {/snippet}
              {@render zeile(o.name, o.text, ortWahl, o.symbol)}
            {/each}
          </div>
        {/if}
        {#if mitZentral}
          <div class="abschnitt">
            <h3 class="unterkopf">{T.einstellungen.ohneNetz}</h3>
            <p class="hinweis">{T.einstellungen.ohneNetzText}</p>
            {#snippet nBereiche()}
              <select class="kt-eingabe auswahl" bind:value={einstellungen.ohneNetz.bereiche} aria-label={T.einstellungen.ohneNetzBereiche}>
                {#each bereichStufen as n (n)}<option value={n}>{T.einstellungen.ohneNetzBereicheWert(n)}</option>{/each}
              </select>
            {/snippet}
            {@render zeile(T.einstellungen.ohneNetzBereiche, T.einstellungen.ohneNetzBereicheText, nBereiche)}
            {#if einstellungen.ohneNetz.bereiche > 0}
              {#snippet texte()}
                <select class="kt-eingabe auswahl" bind:value={einstellungen.ohneNetz.texteBytes} aria-label={T.einstellungen.ohneNetzTexte}>
                  {#each texteStufen as b (b)}<option value={b}>{T.einstellungen.groesse(b)}</option>{/each}
                </select>
              {/snippet}
              {@render zeile(T.einstellungen.ohneNetzTexte, T.einstellungen.ohneNetzTexteText, texte)}
            {/if}
            {#if mitVorrat}
              {#snippet bilder()}
                <select class="kt-eingabe auswahl" bind:value={einstellungen.ohneNetz.bilderBytes} aria-label={T.einstellungen.ohneNetzBilder}>
                  {#each bilderStufen as b (b)}<option value={b}>{b === 0 ? T.speichern.aus : T.einstellungen.groesse(b)}</option>{/each}
                </select>
              {/snippet}
              {@render zeile(T.einstellungen.ohneNetzBilder, T.einstellungen.ohneNetzBilderText, bilder)}
            {/if}
          </div>
        {/if}
      {:else if aktiv === 'dateien'}
        <div class="abschnitt">
          {#snippet anhang()}
            <input use:tastatur={'kennung'} class="kt-eingabe breit" bind:value={einstellungen.anhangOrdner} placeholder={VORGABEN.anhangOrdner}
              aria-label={T.einstellungen.anhangOrdner}
              onblur={() => { if (!einstellungen.anhangOrdner.trim()) einstellungen.anhangOrdner = VORGABEN.anhangOrdner; }} />
          {/snippet}
          {@render zeile(T.einstellungen.anhangOrdner, T.einstellungen.anhangOrdnerText, anhang)}
          {#snippet alle()}<Schalter an={einstellungen.alleDateien} beschriftung={T.einstellungen.alleDateien} onwechsel={(an) => (einstellungen.alleDateien = an)} />{/snippet}
          {@render zeile(T.einstellungen.alleDateien, T.einstellungen.alleDateienText, alle)}
          {#snippet quelltext()}
            <select class="kt-eingabe auswahl" bind:value={einstellungen.quelltextAbBytes} aria-label={T.einstellungen.quelltextAb}>
              {#each quelltextStufen as b (b)}<option value={b}>{T.einstellungen.groesse(b)}</option>{/each}
            </select>
          {/snippet}
          {@render zeile(T.einstellungen.quelltextAb, T.einstellungen.quelltextAbText, quelltext)}
          {#snippet ausschnitt()}
            <select class="kt-eingabe auswahl" bind:value={einstellungen.ausschnittAbBytes} aria-label={T.einstellungen.ausschnittAb}>
              {#each ausschnittStufen as b (b)}<option value={b}>{b === 0 ? T.einstellungen.ausschnittNie : T.einstellungen.groesse(b)}</option>{/each}
            </select>
          {/snippet}
          {@render zeile(T.einstellungen.ausschnittAb, T.einstellungen.ausschnittAbText, ausschnitt)}
          {#snippet svgBlock()}
            <select class="kt-eingabe auswahl" bind:value={einstellungen.svgBlockBisBytes} aria-label={T.einstellungen.svgBlockBis}>
              {#each svgBlockStufen as b (b)}<option value={b}>{b === 0 ? T.einstellungen.svgBlockNie : T.einstellungen.groesse(b)}</option>{/each}
            </select>
          {/snippet}
          {@render zeile(T.einstellungen.svgBlockBis, T.einstellungen.svgBlockBisText, svgBlock)}
          {#snippet startAnzahl()}
            <select class="kt-eingabe auswahl" value={einstellungen.startAnzahl} aria-label={T.einstellungen.startAnzahl}
              onchange={(e) => (einstellungen.startAnzahl = Number(e.currentTarget.value))}>
              {#each START_ANZAHL_STUFEN as n (n)}<option value={n}>{n}</option>{/each}
            </select>
          {/snippet}
          {@render zeile(T.einstellungen.startAnzahl, T.einstellungen.startAnzahlText, startAnzahl)}
        </div>
      {:else if aktiv === 'sprache'}
        <SpracheStimme />
      {:else if aktiv === 'sicherung'}
        <Sicherung />
      {:else if aktiv === 'kalender'}
        <div class="abschnitt">
          {#snippet mitteilung()}<Schalter an={einstellungen.kalender.mitteilung} beschriftung={T.kalender.erinnerung.erlauben} onwechsel={(an) => void mitteilungSetzen(an)} />{/snippet}
          {@render zeile(T.kalender.erinnerung.erlauben, T.kalender.erinnerung.nurOffen, mitteilung)}
          <KalenderKennwort />
        </div>
      {:else if aktiv === 'drucken'}
        <div class="abschnitt">
          {#snippet raender()}
            <div class="kt-segment" role="radiogroup" aria-label={T.einstellungen.druckRaender}>
              {#each RANDARTEN as r (r)}
                <button class:aktiv={einstellungen.druckRaender === r} role="radio" aria-checked={einstellungen.druckRaender === r}
                  onclick={() => (einstellungen.druckRaender = r)}>{T.einstellungen.druckRaenderArten[r]}</button>
              {/each}
            </div>
          {/snippet}
          {@render zeile(T.einstellungen.druckRaender, T.einstellungen.druckRaenderText, raender)}
          {#snippet druckSchrift()}
            <select class="kt-eingabe auswahl" bind:value={einstellungen.druckSchriftgroesse} aria-label={T.einstellungen.druckSchrift}>
              {#each DRUCK_SCHRIFTGROESSEN as pt (pt)}<option value={pt}>{T.einstellungen.punkt(pt)}</option>{/each}
            </select>
          {/snippet}
          {@render zeile(T.einstellungen.druckSchrift, T.einstellungen.druckSchriftText, druckSchrift)}
          {#snippet seitenzahlen()}<Schalter an={einstellungen.druckSeitenzahlen} beschriftung={T.einstellungen.druckSeitenzahlen} onwechsel={(an) => (einstellungen.druckSeitenzahlen = an)} />{/snippet}
          {@render zeile(T.einstellungen.druckSeitenzahlen, T.einstellungen.druckSeitenzahlenText, seitenzahlen)}
          {#snippet pdfGrenze()}
            <select class="kt-eingabe auswahl" bind:value={einstellungen.pdfBrowserGrenze} aria-label={T.einstellungen.pdfGrenze}>
              {#each pdfGrenzen as b (b)}<option value={b}>{T.einstellungen.groesse(b)}</option>{/each}
            </select>
          {/snippet}
          {@render zeile(T.einstellungen.pdfGrenze, T.einstellungen.pdfGrenzeText, pdfGrenze)}
          {#if satzorte.length > 2}
            {#snippet satzort()}
              <select class="kt-eingabe auswahl" value={satzortWert} aria-label={TEXTE_PDF.satzort.titel}
                onchange={(e) => (einstellungen.pdfSatzort = e.currentTarget.value as Satzort)}>
                {#each satzorte as o (o)}<option value={o}>{TEXTE_PDF.satzort.werte[o]}</option>{/each}
              </select>
            {/snippet}
            {@render zeile(TEXTE_PDF.satzort.titel, `${TEXTE_PDF.satzort.text}. ${TEXTE_PDF.satzort.werte.automatisch}: ${TEXTE_PDF.satzort.automatischText[geraet]}`, satzort)}
          {/if}
          <p class="hinweis kt-gedimmt">{T.einstellungen.druckPapierText}</p>
        </div>
      {:else if aktiv === 'anbindungen'}
        <Anbindungen />
      {:else if aktiv === 'kuerzel'}
        <KuerzelListe />
      {:else}
        <div class="info">
          <img src="{import.meta.env.BASE_URL}favicon.svg" alt="" width="40" height="40" />
          <h3>{T.app.name}</h3>
          <p class="kt-gedimmt" title={vorrat.fassung || undefined}>{T.einstellungen.version} {version}</p>
          <p>{T.einstellungen.infoText}</p>
          {#if AUSGABE.art === 'basic'}
            <p class="kt-gedimmt"><a class="ruhig" href={AUSGABE.beschreibung} target="_blank" rel="noopener noreferrer">{T.einstellungen.proHinweis}</a></p>
          {/if}
          {#if zentrale.length === 0}
            <p class="kt-gedimmt"><i class="fa-solid fa-lock"></i> {T.app.lokal}</p>
          {:else}
            <p class="kt-gedimmt"><i class="fa-solid fa-cloud"></i> {T.app.mitZentral(zentrale)}</p>
          {/if}
          {#if ablageOrt}<p class="kt-gedimmt">{T.einstellungen.ablage}: {ablageOrt}</p>{/if}
          {#if mitVorrat}
            <p class="kt-gedimmt">
              {#if vorrat.art === 'bereit'}<i class="fa-solid fa-plug-circle-check"></i> {T.einstellungen.ohneNetzBereit}
              {:else if vorrat.art === 'laedt'}<i class="fa-solid fa-arrows-rotate"></i> {T.einstellungen.ohneNetzLaedt}
              {:else}<i class="fa-solid fa-plug-circle-xmark"></i> {T.einstellungen.ohneNetzFehlt}{/if}
              {#if vorrat.belegt !== null} · {T.einstellungen.ohneNetzBelegt(T.einstellungen.groesse(vorrat.belegt))}{/if}
            </p>
            {#if vorrat.art === 'bereit'}
              <p class="kt-gedimmt">{paketBereit('satzkern') ? T.einstellungen.pdfOhneNetz : T.einstellungen.pdfOhneNetzLaedt}</p>
            {/if}
            {#if vorrat.dauerhaft !== null}
              <p class="kt-gedimmt">{vorrat.dauerhaft ? T.einstellungen.dauerhaft : T.einstellungen.nichtDauerhaft}</p>
            {/if}
            {#if machbar('version_suchen')}
              <p><button class="kt-knopf" onclick={() => void appAktualisieren()}><i class="fa-solid fa-rotate"></i>{T.einstellungen.aktualisieren}</button></p>
            {/if}
          {/if}
          <p>
            <button class="kt-knopf" aria-expanded={lizenzenOffen} onclick={() => (lizenzenOffen = !lizenzenOffen)}>
              <i class="fa-solid fa-scale-balanced" aria-hidden="true"></i>{T.einstellungen.lizenzen}
            </button>
          </p>
          {#if lizenzenOffen}<Lizenzen />{/if}
        </div>
      {/if}

      {#if !OHNE_ZURUECKSETZEN.includes(aktiv)}
        <div class="zuruecksetzen">
          <button class="kt-knopf flach" onclick={allesZuruecksetzen}><i class="fa-solid fa-rotate-left"></i>{T.einstellungen.zuruecksetzen}</button>
        </div>
      {/if}
    </div>
  </div>
</Dialog>

<style>
  .aufbau {
    display: flex;
    gap: var(--kt-abstand-4);
    flex: 1;
    min-height: 0;
  }
  .tabs {
    display: flex;
    flex-direction: column;
    gap: 1px;
    flex: none;
    width: 11rem;
    padding-bottom: var(--kt-abstand-4);
  }
  .tab {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-3);
    min-height: max(var(--kt-zeile), var(--kt-tippziel));
    padding: 0 var(--kt-abstand-3);
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-text-leiste);
    font-size: 0.9rem;
    font-weight: 500;
    text-align: left;
    white-space: nowrap;
  }
  .tab i { width: 1rem; text-align: center; color: var(--kt-symbol); }
  .tab:hover, .tab:focus-visible { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  .tab.aktiv { background: var(--kt-flaeche-aktiv); color: var(--kt-text); font-weight: 600; }
  .inhalt {
    flex: 1;
    min-width: 0;
    overflow-y: auto;
    padding: 0 var(--kt-abstand-1) var(--kt-abstand-5);
  }
  .abschnitt { margin-top: var(--kt-abstand-4); }
  .abschnitt:first-child { margin-top: 0; }
  .zeile {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--kt-abstand-2) var(--kt-abstand-4);
    padding: var(--kt-abstand-3) 0;
    border-bottom: 1px solid var(--kt-linie);
  }
  .beschreibung {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    flex: 1 1 14rem;
    min-width: 0;
  }
  .titel { font-weight: 500; }
  .titel .symbol { width: 1rem; margin-right: var(--kt-abstand-2); text-align: center; color: var(--kt-symbol); }
  .unterkopf { margin: 0; font-size: 0.8rem; font-weight: 600; color: var(--kt-text-gedimmt); }
  .hinweis { margin: var(--kt-abstand-1) 0 0; color: var(--kt-text-gedimmt); font-size: 0.85rem; }
  .text { color: var(--kt-text-gedimmt); font-size: 0.85rem; }
  .bedienung { display: flex; align-items: center; flex: 0 1 auto; max-width: 100%; }
  .auswahl { width: auto; min-width: 9rem; }
  .breit { width: 16rem; max-width: 100%; }
  /* Der Regler gibt bei großer Schrift auf dem Telefon nach, der Wert bleibt ganz lesbar. */
  .zahl { display: inline-flex; align-items: center; gap: var(--kt-abstand-2); max-width: 100%; }
  .zahl input[type='range'] { flex: 0 1 9rem; width: 9rem; min-width: 0; padding: 0; border: 0; background: transparent; accent-color: var(--kt-akzent); }
  .wert { min-width: 4rem; font-variant-numeric: tabular-nums; font-size: 0.85rem; }
  .hinweis { margin: var(--kt-abstand-3) 0 0; font-size: 0.85rem; }
  .zuruecksetzen { margin-top: var(--kt-abstand-4); }
  /* Große Schrift auf dem Telefon: die Beschriftung bricht um statt über den Rand zu laufen. */
  .zuruecksetzen .kt-knopf { max-width: 100%; white-space: normal; text-align: left; }
  .info { text-align: center; padding-top: var(--kt-abstand-4); }
  .info h3 { margin: var(--kt-abstand-2) 0 0; font-size: 1.25rem; }
  .info p { margin: var(--kt-abstand-2) auto; max-width: 28rem; }
  /* Verweis auf die andere Ausgabe: eine ruhige Zeile wie die übrigen Angaben, unterstrichen erst unter dem Zeiger. */
  .info a.ruhig { color: inherit; text-decoration: none; }
  .info a.ruhig:hover { text-decoration: underline; }
  .reiter-titel { display: none; }
  /*
   * Schmal: alle acht Reiter als Symbole in einer Reihe, gleich breit über die ganze Breite des Dialogs ohne Lücken
   * (bei 375 px je 44 px, auf sehr schmalen Telefonen etwas weniger, nie abgeschnitten). Der Name steht als Überschrift
   * über dem Inhalt.
   */
  @media (max-width: 48rem) {
    .aufbau { flex-direction: column; gap: var(--kt-abstand-2); }
    .tabs {
      flex-direction: row;
      gap: 0;
      width: auto;
      margin: 0 calc(-1 * var(--kt-abstand-5));
      padding: 0 0 var(--kt-abstand-1);
      border-bottom: 1px solid var(--kt-linie);
      overflow-x: auto;
    }
    .tab { flex: 1 1 0; justify-content: center; min-width: 0; min-height: 44px; padding: 0; gap: 0; }
    .tab i { width: auto; font-size: 1.05rem; }
    .tab-name { display: none; }
    .reiter-titel { display: block; margin: 0 0 var(--kt-abstand-2); font-size: 1rem; font-weight: 600; }
  }
</style>
