<!--
  Scanmappe (Adresse `~scan/<Ordner>`,, Entwurf Scanner 01): die Seiten als nummeriertes Raster, oben die
  Summe aus Seitenzahl und Größe. Hinzufügen nimmt Fotos der Kamera (Telefon, Tablet) oder Bilddateien; jede neue Seite
  bekommt die nächste Nummer. Ein Ablageordner (Stufe C) liefert Bilder und PDF eines Scanners oder anderen Geräts,
  auf Knopfdruck oder von selbst, solange die Mappe offen ist. Ein Tipp öffnet eine Seite groß, mit Pfeilen geht es zur nächsten. "Auswählen" schaltet
  auf Wählen um: Drehen, Papierkorb und Qualität gelten dann für die gewählten Seiten, sonst für alle.

  Tasten: Entf legt die gewählten Seiten (nach Nachfrage) in den Papierkorb, Strg+A wählt alle, Esc beendet das Wählen.
  In der Großansicht blättern die Pfeiltasten, Esc schließt sie.
-->
<script lang="ts">
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { dateiName } from '../../kern/pfade';
  import { groesseText } from '../../texte/editor-medien';
  import { T } from '../../texte/huelle';
  import Sonderkopf from '../kopf/Sonderkopf.svelte';
  import { ART_SYMBOL } from '../logik/arten';
  import { meldungenAusweichen } from '../bausteine/schicht.svelte';
  import { ganzesBild } from './bilder';
  import * as handlung from './mappe.svelte';
  import { mappen, type ScanSeite } from './mappen.svelte';
  import ScanKachel from './ScanKachel.svelte';
  import ScanKamera from './ScanKamera.svelte';
  import { kameraMoeglich } from './kamera';
  import ScanQualitaet from './ScanQualitaet.svelte';
  import ScanAblage from './ScanAblage.svelte';
  import ScanLesen from './ScanLesen.svelte';
  import ScanBlatt from './ScanBlatt.svelte';
  import ScanTextSpalte from './ScanTextSpalte.svelte';
  import { lesen } from './lesen.svelte';
  import { bereichLesen, lesenMoeglich } from './text.svelte';
  import { ablageAnsehen, ablageUebernehmen } from './ablage.svelte';
  import { ABLAGE, type AblageWahl } from '../../scan/ablage';

  let { pfad }: { pfad: string } = $props();

  const S = T.scan;
  const bereich = $derived(arbeitsbereich.zustand.bereich);
  const knoten = $derived(arbeitsbereich.knoten(pfad));
  const titel = $derived(knoten?.titel ?? dateiName(pfad));
  const darfAendern = $derived(!!bereich?.faehigkeiten.schreiben);
  const stand = $derived(mappen.stand(pfad));
  const seiten = $derived(mappen.seiten(pfad));
  const summe = $derived(seiten.reduce((n, s) => n + (s.fassung?.groesse ?? 0), 0));
  const laeuft = $derived(handlung.arbeit.ordner === pfad);
  /** Kamera nur, wo es eine gibt, die das Formular anbietet (Geräte mit Berührung). */
  const kamera = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;

  // Neu laden, sobald sich der Baum des Bereichs ändert (eigene Umbauten, andere Geräte, von außen).
  $effect(() => {
    void arbeitsbereich.zustand.baum;
    void mappen.laden(pfad);
  });

  // ---------- Wählen ----------

  let waehlen = $state(false);
  let gewaehlt = $state<Set<string>>(new Set());
  const auswahl = $derived(seiten.filter((s) => gewaehlt.has(s.name)));
  /** Worauf Drehen, Papierkorb und Qualität wirken: die Auswahl, ohne Auswahl alle. */
  const ziel = $derived(waehlen && auswahl.length ? auswahl : seiten);

  function umschalten(s: ScanSeite): void {
    const neu = new Set(gewaehlt);
    if (neu.has(s.name)) neu.delete(s.name);
    else neu.add(s.name);
    gewaehlt = neu;
  }

  function waehlenEnde(): void {
    waehlen = false;
    gewaehlt = new Set();
  }

  function alleWaehlen(): void {
    gewaehlt = auswahl.length === seiten.length ? new Set() : new Set(seiten.map((s) => s.name));
  }

  // ---------- Hinzufügen ----------

  let kameraFeld = $state<HTMLInputElement | null>(null);
  let dateiFeld = $state<HTMLInputElement | null>(null);

  /** Eigene Kamera mit Seitenerkennung, wo der Browser sie erlaubt; sonst die Kamera des Systems. */
  let kameraOffen = $state(false);

  function kameraAuf(): void {
    if (kameraMoeglich()) kameraOffen = true;
    else kameraFeld?.click();
  }

  async function gewaehltHinzufuegen(feld: HTMLInputElement, herkunft: 'kamera' | 'datei'): Promise<void> {
    const dateien = [...(feld.files ?? [])];
    feld.value = '';
    if (dateien.length) await handlung.seitenHinzufuegen(pfad, dateien, herkunft);
  }

  // ---------- Papierkorb, Drehen ----------

  async function wegwerfen(liste: readonly ScanSeite[]): Promise<void> {
    if (await handlung.seitenWegwerfen(pfad, titel, liste)) {
      gewaehlt = new Set();
      if (gross && liste.some((s) => s.name === gross?.name)) grossZu();
    }
  }

  // ---------- Großansicht ----------

  /** Name der groß gezeigten Seite; die Seite selbst im neuesten Stand (Nummer, Fassung nach dem Drehen). */
  let grossName = $state<string | null>(null);
  const gross = $derived(grossName ? (seiten.find((s) => s.name === grossName) ?? null) : null);
  let grossAdresse = $state<string | null>(null);

  $effect(() => {
    const s = gross;
    const b = bereich;
    void s?.fassung?.geaendert;
    if (!s || !b) return;
    const zu = { aus: false, adresse: null as string | null };
    void ganzesBild(b, s.datei).then((a) => {
      zu.adresse = a;
      if (!zu.aus) grossAdresse = a;
      else if (a) URL.revokeObjectURL(a);
    });
    return () => {
      zu.aus = true;
      if (zu.adresse) URL.revokeObjectURL(zu.adresse);
      grossAdresse = null;
    };
  });

  function grossZu(): void {
    grossName = null;
  }

  // ---------- Text (Stufe E) ----------

  $effect(() => lesen.fuer(pfad));
  const texte = $derived(stand?.angaben?.texte ?? {});
  /** Die Textspalte gibt es, wo gelesen werden kann oder schon gelesener Text da ist; nie als toter Knopf. */
  const textMoeglich = $derived((darfAendern && lesenMoeglich().ja) || Object.keys(texte).length > 0);
  let masse = $state<{ b: number; h: number } | null>(null);
  $effect(() => {
    void grossName;
    masse = null;
  });

  const zeichnen = $derived(lesen.offen && lesen.modus === 'bereiche' && darfAendern && lesenMoeglich().ja);
  const rahmen = $derived(
    gross && lesen.offen && lesen.modus === 'bereiche'
      ? lesen.bereiche.flatMap((b, i) => (b.seite === gross?.name ? [{ nummer: i + 1, rahmen: b.rahmen }] : []))
      : [],
  );

  function blaettern(schritt: number): void {
    if (!gross) return;
    const i = seiten.findIndex((s) => s.name === gross?.name);
    const neu = seiten[i + schritt];
    if (neu) grossName = neu.name;
  }

  function tipp(s: ScanSeite): void {
    if (waehlen) umschalten(s);
    else grossName = s.name;
  }

  // ---------- Tasten ----------

  function tasten(e: KeyboardEvent): void {
    if (e.defaultPrevented || (e.target as HTMLElement)?.closest?.('input, textarea, [contenteditable="true"]')) return;
    if (gross) {
      if (e.key === 'Escape') grossZu();
      else if (e.key === 'ArrowRight' || e.key === 'PageDown') blaettern(1);
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') blaettern(-1);
      else return;
      e.preventDefault();
      return;
    }
    if (!waehlen) return;
    if (e.key === 'Escape') waehlenEnde();
    else if ((e.key === 'Delete' || e.key === 'Backspace') && auswahl.length && darfAendern) void wegwerfen(auswahl);
    else if (e.key.toLowerCase() === 'a' && (e.metaKey || e.ctrlKey)) alleWaehlen();
    else return;
    e.preventDefault();
  }

  // ---------- Qualität ----------

  let qualitaetOffen = $state(false);
  let lesenOffen = $state(false);

  // ---------- Ablageordner ----------

  let ablageOffen = $state(false);
  /** Die Ablage als Text: Die Mappe wird bei jeder Änderung neu gelesen, nachgesehen wird nur, wenn sich wirklich etwas ändert. */
  const ablageText = $derived(stand?.angaben?.ablage ? JSON.stringify(stand.angaben.ablage) : null);
  const ablage = $derived<AblageWahl | null>(ablageText ? JSON.parse(ablageText) : null);
  /** Wartende Dateien (ohne "von selbst") und ob der Ordner fehlt. */
  let wartend = $state(0);
  let ablageFehlt = $state(false);

  // Beim Öffnen, bei jeder Änderung im Bereich und alle paar Sekunden (solange die Seite sichtbar ist): von selbst
  // übernehmen oder zählen, was wartet.
  $effect(() => {
    void arbeitsbereich.zustand.baum;
    const a = ablage;
    if (!a || !darfAendern) {
      wartend = 0;
      ablageFehlt = false;
      return;
    }
    let aus = false;
    const nachsehen = () => {
      if (aus || document.visibilityState === 'hidden') return;
      void ablageAnsehen(a).then((b) => {
        if (aus) return;
        ablageFehlt = !b.ok && b.fehlt;
        wartend = b.ok && !a.automatisch ? b.dateien.length : 0;
        if (b.ok && b.dateien.length && a.automatisch) void ablageUebernehmen(pfad, a, { ruhig: true });
      });
    };
    nachsehen();
    const takt = setInterval(nachsehen, ABLAGE.abfrageMs);
    return () => {
      aus = true;
      clearInterval(takt);
    };
  });
</script>

<svelte:window onkeydown={tasten} />

{#snippet rechts(knapp: boolean)}
  {#if waehlen}
    <button class="kt-knopf" title={S.fertig} aria-label={S.fertig} onclick={waehlenEnde}>
      <i class="fa-solid fa-check"></i>{#if !knapp}<span>{S.fertig}</span>{/if}
    </button>
  {:else if seiten.length}
    <button class="kt-knopf" title={S.auswaehlen} aria-label={S.auswaehlen} onclick={() => (waehlen = true)}>
      <i class="fa-regular fa-square-check"></i>{#if !knapp}<span>{S.auswaehlen}</span>{/if}
    </button>
  {/if}
  {#if darfAendern && !waehlen}
    {#if kamera}
      <button class="kt-knopf" title={S.kamera} aria-label={S.kamera} disabled={laeuft} onclick={kameraAuf}>
        <i class="fa-solid fa-camera"></i>{#if !knapp}<span>{S.kamera}</span>{/if}
      </button>
    {/if}
    <button class="kt-knopf" title={S.bilderHinzu} aria-label={S.bilderHinzu} disabled={laeuft} onclick={() => dateiFeld?.click()}>
      <i class="fa-solid fa-plus"></i>{#if !knapp}<span>{S.bilder}</span>{/if}
    </button>
    <button class="kt-knopf" title={ablage ? S.ablage.aktiv(ablage.ordner) : S.ablage.titel} aria-label={S.ablage.titel} disabled={laeuft}
      onclick={() => (ablageOffen = true)}>
      <i class="fa-regular fa-folder-open"></i>{#if !knapp}<span>{S.ablage.titel}</span>{/if}
    </button>
  {/if}
{/snippet}

<Sonderkopf {titel} symbol={ART_SYMBOL.scan} haus {rechts} />

<input class="unsichtbar" type="file" accept="image/*" capture="environment" multiple bind:this={kameraFeld}
  onchange={(e) => void gewaehltHinzufuegen(e.currentTarget, 'kamera')} />
<input class="unsichtbar" type="file" accept="image/*" multiple bind:this={dateiFeld}
  onchange={(e) => void gewaehltHinzufuegen(e.currentTarget, 'datei')} />

<div class="rollbereich" id="inhalt" tabindex="-1">
  <div class="spalte">
    {#if stand?.unlesbar}
      <p class="hinweis warnung">{S.unlesbar(titel)}</p>
    {/if}
    {#if ablage && ablageFehlt}
      <p class="hinweis warnung">{S.ablage.fehlt(ablage.ordner)}</p>
    {/if}

    <div class="leiste" class:waehlen>
      {#if waehlen}
        <span class="zahl">{S.gewaehlt(auswahl.length, seiten.length)}</span>
        <button class="kt-knopf" onclick={alleWaehlen}>
          <i class="fa-regular fa-square-check"></i><span>{auswahl.length === seiten.length ? S.keine : S.alle}</span>
        </button>
        {#if darfAendern}
          <button class="kt-knopf" disabled={!auswahl.length || laeuft} title={S.drehen} onclick={() => void handlung.seitenDrehen(pfad, auswahl)}>
            <i class="fa-solid fa-rotate-right"></i><span>{S.drehen}</span>
          </button>
          <button class="kt-knopf" disabled={!auswahl.length || laeuft} title={S.qualitaet} onclick={() => (qualitaetOffen = true)}>
            <i class="fa-solid fa-sliders"></i><span>{S.qualitaet}</span>
          </button>
          {#if lesenMoeglich().ja}
            <button class="kt-knopf" disabled={!auswahl.length || laeuft} title={S.lesen.dialogTitel} onclick={() => (lesenOffen = true)}>
              <i class="fa-solid fa-font"></i><span>{S.lesen.lesen}</span>
            </button>
          {/if}
          <button class="kt-knopf weg" disabled={!auswahl.length || laeuft} title={S.wegwerfen} onclick={() => void wegwerfen(auswahl)}>
            <i class="fa-regular fa-trash-can"></i><span>{S.wegwerfen}</span>
          </button>
        {/if}
      {:else}
        <span class="zahl">{summe ? `${S.umfang(seiten.length)} · ${groesseText(summe)}` : S.umfang(seiten.length)}</span>
        {#if darfAendern && ablage && wartend > 0}
          <button class="kt-knopf" disabled={laeuft} title={S.ablage.aktiv(ablage.ordner)} onclick={() => ablage && void ablageUebernehmen(pfad, ablage)}>
            <i class="fa-regular fa-folder-open"></i><span>{S.ablage.jetzt(wartend)}</span>
          </button>
        {/if}
        {#if darfAendern && seiten.length && lesenMoeglich().ja}
          <button class="kt-knopf" disabled={laeuft} title={S.lesen.dialogTitel} onclick={() => (lesenOffen = true)}>
            <i class="fa-solid fa-font"></i><span>{S.lesen.lesen}</span>
          </button>
        {/if}
        {#if darfAendern && seiten.length}
          <button class="kt-knopf" disabled={laeuft} onclick={() => (qualitaetOffen = true)}>
            <i class="fa-solid fa-sliders"></i><span>{S.qualitaet}</span>
          </button>
        {/if}
      {/if}
    </div>

    {#if laeuft}
      <div class="fortschritt" role="status">
        <span>{handlung.arbeit.text} {handlung.arbeit.fertig} / {handlung.arbeit.gesamt}</span>
        <progress max={handlung.arbeit.gesamt} value={handlung.arbeit.fertig}></progress>
      </div>
    {/if}

    {#if stand && !seiten.length}
      <div class="leer">
        <i class="{ART_SYMBOL.scan} leer-symbol"></i>
        <p>{darfAendern ? S.leer : S.leerLesen}</p>
        {#if darfAendern}
          <div class="leer-knoepfe">
            {#if kamera}<button class="kt-knopf" onclick={kameraAuf}><i class="fa-solid fa-camera"></i>{S.kamera}</button>{/if}
            <button class="kt-knopf" onclick={() => dateiFeld?.click()}><i class="fa-regular fa-image"></i>{S.bilderHinzu}</button>
            <button class="kt-knopf" onclick={() => (ablageOffen = true)}><i class="fa-regular fa-folder-open"></i>{S.ablage.titel}</button>
          </div>
        {/if}
      </div>
    {:else if bereich}
      <div class="raster" role="list" aria-label={titel}>
        {#each seiten as seite (seite.name)}
          <ScanKachel bereich={bereich} {seite} {waehlen} gewaehlt={gewaehlt.has(seite.name)} {darfAendern} hatText={!!texte[seite.name]}
            ontipp={() => tipp(seite)} onweg={() => void wegwerfen([seite])} />
        {/each}
      </div>
    {/if}
  </div>
</div>

{#if gross}
  <div class="grossansicht" use:meldungenAusweichen role="dialog" aria-modal="true" aria-label={S.seiteVon(gross.nummer, seiten.length)}>
    <div class="ansicht-kopf">
      <span class="zahl">{S.seiteVon(gross.nummer, seiten.length)}</span>
      {#if darfAendern}
        <button class="kt-symbolknopf" title={S.drehen} aria-label={S.drehen} disabled={laeuft}
          onclick={() => gross && void handlung.seitenDrehen(pfad, [gross])}><i class="fa-solid fa-rotate-right"></i></button>
        <button class="kt-symbolknopf" title={S.seiteWeg(gross.nummer)} aria-label={S.seiteWeg(gross.nummer)}
          onclick={() => gross && void wegwerfen([gross])}><i class="fa-regular fa-trash-can"></i></button>
      {/if}
      {#if textMoeglich}
        <button class="kt-knopf text-taste" class:aktiv={lesen.offen} aria-pressed={lesen.offen} title={S.lesen.textTitel}
          onclick={() => (lesen.offen = !lesen.offen)}><i class="fa-solid fa-font"></i><span>{S.lesen.text}</span>
          {#if texte[gross.name]}<i class="fa-solid fa-check gelesen" aria-label={S.lesen.kachel}></i>{/if}</button>
      {/if}
      <button class="kt-symbolknopf" title={S.schliessen} aria-label={S.schliessen} onclick={grossZu}><i class="fa-solid fa-xmark"></i></button>
    </div>
    <div class="ansicht-inhalt" class:mit-text={lesen.offen && textMoeglich}>
      <div class="ansicht-bild">
        <button class="kt-symbolknopf blatt" title={S.vorige} aria-label={S.vorige} disabled={gross.nummer <= 1} onclick={() => blaettern(-1)}>
          <i class="fa-solid fa-chevron-left"></i>
        </button>
        <ScanBlatt adresse={grossAdresse} alt={S.seiteVon(gross.nummer, seiten.length)} {rahmen} {zeichnen}
          onmasse={(b, h) => (masse = { b, h })}
          onbereich={(r) => gross && void bereichLesen(pfad, gross, r, { absaetze: einstellungen.scan.absaetze }, masse)} />
        <button class="kt-symbolknopf blatt" title={S.naechste} aria-label={S.naechste} disabled={gross.nummer >= seiten.length} onclick={() => blaettern(1)}>
          <i class="fa-solid fa-chevron-right"></i>
        </button>
      </div>
      {#if lesen.offen && textMoeglich}
        <ScanTextSpalte {pfad} {titel} seite={gross} {seiten} {darfAendern} {masse} onzurseite={(name) => (grossName = name)} />
      {/if}
    </div>
  </div>
{/if}

{#if kameraOffen}
  <ScanKamera {pfad} onschliessen={() => (kameraOffen = false)} onstattdessen={() => { kameraOffen = false; kameraFeld?.click(); }} />
{/if}

{#if ablageOffen}
  <ScanAblage {pfad} wahl={ablage} onschliessen={() => (ablageOffen = false)} />
{/if}

{#if lesenOffen}
  <ScanLesen {pfad} {titel} {seiten} auswahl={waehlen ? auswahl : []} onschliessen={() => (lesenOffen = false)} />
{/if}

{#if qualitaetOffen && bereich}
  <ScanQualitaet {bereich} seiten={ziel} gesamt={seiten.length} onanwenden={async (wahl) => {
    qualitaetOffen = false;
    if (await handlung.qualitaetAnwenden(pfad, titel, ziel, wahl)) gewaehlt = new Set();
  }} onschliessen={() => (qualitaetOffen = false)} />
{/if}

<style>
  .unsichtbar { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
  .rollbereich { flex: 1; min-height: 0; overflow-x: hidden; overflow-y: auto; container: mappe / inline-size; }
  .spalte {
    max-width: calc(64rem + 2 * var(--kt-inhalt-rand));
    margin: 0 auto;
    padding: var(--kt-abstand-4) var(--kt-inhalt-rand) var(--kt-abstand-6);
  }
  @media (max-width: 48rem) {
    .spalte { padding-left: var(--kt-rand-telefon); padding-right: var(--kt-rand-telefon); }
  }
  .leiste {
    position: sticky; top: calc(-1 * var(--kt-abstand-4)); z-index: 2; display: flex; flex-wrap: wrap; align-items: center;
    gap: var(--kt-abstand-2); margin-bottom: var(--kt-abstand-3); padding: var(--kt-abstand-2) 0; background: var(--kt-flaeche-inhalt);
  }
  .leiste .kt-knopf { gap: var(--kt-abstand-2); }
  .zahl { margin-right: auto; color: var(--kt-text-gedimmt); font-variant-numeric: tabular-nums; }
  .weg { color: var(--kt-gefahr); }
  .fortschritt { display: flex; align-items: center; gap: var(--kt-abstand-3); margin-bottom: var(--kt-abstand-3); color: var(--kt-text-gedimmt); }
  .fortschritt progress { flex: 1; }
  .raster { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 10rem), 1fr)); gap: var(--kt-abstand-4) var(--kt-abstand-3); }
  @container mappe (max-width: 30rem) {
    .raster { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--kt-abstand-3) var(--kt-abstand-2); }
  }
  .hinweis { color: var(--kt-text-gedimmt); }
  .warnung { color: var(--kt-warnung); }
  .leer { display: flex; flex-direction: column; align-items: center; gap: var(--kt-abstand-3); padding: var(--kt-abstand-6) 0; color: var(--kt-text-gedimmt); text-align: center; }
  .leer-symbol { font-size: 2.5rem; color: var(--kt-art-scan); }
  .leer-knoepfe { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--kt-abstand-3); }
  .leer-knoepfe .kt-knopf { gap: var(--kt-abstand-2); }

  .grossansicht { position: fixed; inset: 0; z-index: 40; display: flex; flex-direction: column; background: var(--kt-flaeche-inhalt); }
  .ansicht-kopf { display: flex; align-items: center; gap: var(--kt-abstand-2); padding: var(--kt-abstand-2) var(--kt-abstand-3); border-bottom: 1px solid var(--kt-linie); }
  .ansicht-inhalt { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr); container: ansicht / inline-size; }
  .ansicht-inhalt.mit-text { grid-template-columns: minmax(0, 1fr) minmax(20rem, 26rem); }
  .ansicht-inhalt.mit-text :global(.textspalte) { border-left: 1px solid var(--kt-linie); }
  /* Schmal und hochkant (iPad mini): Text unter der Seite. */
  @media (max-width: 56rem), (orientation: portrait) {
    .ansicht-inhalt.mit-text { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr) minmax(0, 46%); }
    .ansicht-inhalt.mit-text :global(.textspalte) { border-left: 0; border-top: 1px solid var(--kt-linie); }
  }
  .ansicht-bild { min-height: 0; display: flex; align-items: center; gap: var(--kt-abstand-2); padding: var(--kt-abstand-3); }
  .text-taste { gap: var(--kt-abstand-2); }
  .text-taste.aktiv { background: var(--kt-flaeche-aktiv); }
  .gelesen { color: var(--kt-art-scan); font-size: 0.75rem; }
  .blatt { flex: none; }
</style>
