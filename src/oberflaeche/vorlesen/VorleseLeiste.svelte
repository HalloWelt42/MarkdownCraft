<!--
  Leiste beim Vorlesen, schwebend unten in der Mitte: Satz zurück, Anhalten oder Weiter, nächster Satz,
  "Satz n von m", Stimme, Tempo (tippen schaltet weiter) und Beenden. Am Telefon über die ganze Breite, ohne die
  Satzzählung. Meldungen stehen über ihr.
  Die Stimmenliste zeigt alle Stimmen, die die Vertonung MarkdownCraft anbietet: eigene zuerst, dann die
  eingebauten, je nach Namen; ab einigen Stimmen mit Suchfeld, die Liste rollt. Die Wahl gilt auch fürs nächste Mal.
  Aufnahme behalten regelt nur hier eine Taste mit zwei Belegungen: Tippen schaltet an oder aus, 1 Sekunde
  Halten löscht die Aufnahme dieses Textes im Gerät. Beim Halten füllt sich die Taste, darüber steht, was gelöscht
  wird; Loslassen vorher bricht ab.
  Vorab vertonen: Die Taste daneben lässt den ganzen Text im Hintergrund sprechen und aufheben, damit er
  danach am Stück spielt. Sie füllt sich mit dem Anteil, der schon vertont ist, zeigt beim Laufen die Prozent und
  ist gesperrt, wenn alles da ist. Tippen beim Laufen hält an, Fertiges bleibt.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import { leisteUnten } from '../bausteine/schicht.svelte';
  import type { Stimme } from '../../kern/anbindungen.svelte';
  import { zahl } from '../../sprachen/format';
  import { TEMPI } from '../../sprache/einstellung';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { T } from '../../texte/huelle';
  import { groesseText } from '../../texte/editor-medien';
  import { ORT } from '../../texte/orte';
  import { tastatur } from '../../kern/tastaturart';
  import { melden } from '../zustand/meldungen.svelte';
  import { sprachdienst } from '../dienste/sprachdienst.svelte';
  import { vorleser } from '../dienste/vorleser.svelte';
  import { dialogOeffnen } from '../zustand/dialoge.svelte';

  /** Ab so vielen Stimmen steht ein Suchfeld über der Liste. */
  const SUCHE_AB = 8;
  /** So lange halten, bis die Aufnahme gelöscht wird. */
  const HALTEN_MS = 1000;

  const behalten = $derived(einstellungen.sprachdienste.tonAufheben);
  const umfang = $derived(
    vorleser.aufnahme.abschnitte ? T.vorlesen.aufnahmeUmfang(vorleser.aufnahme.abschnitte, groesseText(vorleser.aufnahme.bytes)) : '',
  );
  const prozent = $derived(Math.floor(vorleser.vorab.anteil * 100));
  const vorabFertig = $derived(!vorleser.vorab.laeuft && vorleser.vorab.anteil >= 1);
  const vorabHinweis = $derived(
    vorleser.vorab.laeuft ? T.vorlesen.vorabLaeuft(prozent) : vorabFertig ? T.vorlesen.vorabFertig : T.vorlesen.vorabTitel(prozent),
  );
  let haelt = $state(false);
  let haltUhr: ReturnType<typeof setTimeout> | undefined;
  /** Beginn des Drucks; ein langer Druck schaltet nie um, auch ohne Aufnahme zum Löschen. */
  let druckBeginn = 0;

  function haltenBeginnen(): void {
    druckBeginn = performance.now();
    if (!vorleser.aufnahme.abschnitte) return;
    haelt = true;
    haltUhr = setTimeout(async () => {
      haelt = false;
      try {
        await vorleser.aufnahmeLoeschen();
        melden(T.vorlesen.aufnahmeGeloescht, 'info');
      } catch (fehler) {
        melden(fehler instanceof Error ? fehler.message : String(fehler), 'fehler');
      }
    }, HALTEN_MS);
  }

  function haltenEnde(): void {
    clearTimeout(haltUhr);
    haelt = false;
  }

  function aufnahmeTippen(): void {
    if (performance.now() - druckBeginn >= HALTEN_MS) return;
    vorleser.aufhebenUmschalten();
    melden(einstellungen.sprachdienste.tonAufheben ? T.vorlesen.aufnahmeAn(ORT.hier) : T.vorlesen.aufnahmeAus, 'info');
  }

  /** Tastatur: Leertaste oder Enter halten wie die Maus; kurz gedrückt schaltet. */
  function aufnahmeTaste(e: KeyboardEvent): void {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    if (e.type === 'keydown' && !e.repeat) haltenBeginnen();
    if (e.type === 'keyup') {
      haltenEnde();
      aufnahmeTippen();
    }
  }

  let listeOffen = $state(false);
  let suche = $state('');
  let suchfeld = $state<HTMLInputElement | null>(null);
  let liste = $state<HTMLDivElement | null>(null);

  const gruppen = $derived(sprachdienst.stimmGruppen());
  const anzahl = $derived(gruppen.eigene.length + gruppen.fremd.length + gruppen.eingebaut.length);
  const passt = (s: Stimme) => !suche.trim() || sprachdienst.stimmeName(s.id).toLocaleLowerCase().includes(suche.trim().toLocaleLowerCase());
  const sichtbar = $derived([
    { titel: T.vorlesen.deineStimmen, stimmen: gruppen.eigene.filter(passt) },
    { titel: T.vorlesen.fremd, stimmen: gruppen.fremd.filter(passt) },
    { titel: T.vorlesen.eingebaut, stimmen: gruppen.eingebaut.filter(passt) },
  ].filter((g) => g.stimmen.length));

  async function listeUmschalten(): Promise<void> {
    listeOffen = !listeOffen;
    if (!listeOffen) return;
    suche = '';
    void sprachdienst.listenHolen();
    await tick();
    // Die gewählte Stimme steht sichtbar in der Liste; mit Suchfeld hat dieses den Fokus.
    liste?.querySelector('[aria-checked="true"]')?.scrollIntoView({ block: 'nearest' });
    suchfeld?.focus();
  }

  function tempoWeiter(): void {
    const i = TEMPI.indexOf(vorleser.tempo as (typeof TEMPI)[number]);
    vorleser.tempoWaehlen(TEMPI[(i + 1) % TEMPI.length]);
  }

  function stimmeWaehlen(id: string): void {
    listeOffen = false;
    vorleser.stimmeWaehlen(id);
  }

  /** Enter im Suchfeld wählt die erste passende Stimme. */
  function sucheTaste(e: KeyboardEvent): void {
    const erste = sichtbar[0]?.stimmen[0];
    if (e.key === 'Enter' && erste) {
      e.preventDefault();
      stimmeWaehlen(erste.id);
    }
  }

  function einstellungenOeffnen(): void {
    listeOffen = false;
    dialogOeffnen({ art: 'einstellungen', tab: 'sprache' });
  }

  function taste(e: KeyboardEvent): void {
    if (e.key === 'Escape' && listeOffen) {
      e.stopPropagation();
      listeOffen = false;
    }
  }

  // Die Stimmen kommen aus der Vertonung; geholt wird, sobald jemand vorliest.
  $effect(() => {
    if (vorleser.offen) void sprachdienst.listenHolen();
  });
</script>

{#if vorleser.offen}
  <div class="kt-schwebend vorlesen" role="toolbar" aria-label={T.vorlesen.leiste} onkeydown={taste} tabindex="-1" use:leisteUnten>
    <button type="button" class="rund zurueck" title={T.vorlesen.davor} aria-label={T.vorlesen.davor} disabled={!vorleser.kannDavor} onclick={() => vorleser.davor()}>
      <i class="fa-solid fa-backward-step" aria-hidden="true"></i>
    </button>
    <button
      type="button"
      class="spiel"
      title={vorleser.laeuft ? T.vorlesen.anhalten : T.vorlesen.abspielen}
      aria-label={vorleser.laeuft ? T.vorlesen.anhalten : T.vorlesen.abspielen}
      onclick={() => vorleser.umschalten()}
    >
      {#if vorleser.laeuft && vorleser.wartet}
        <i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>
      {:else}
        <i class={vorleser.laeuft ? 'fa-solid fa-pause' : 'fa-solid fa-play'} aria-hidden="true"></i>
      {/if}
    </button>
    <button type="button" class="rund vor" title={T.vorlesen.weiter} aria-label={T.vorlesen.weiter} onclick={() => vorleser.weiter()}>
      <i class="fa-solid fa-forward-step" aria-hidden="true"></i>
    </button>
    <span class="stand" aria-live="polite">{T.vorlesen.satz(vorleser.satzNr, vorleser.satzGesamt)}</span>
    <span class="trenn"></span>
    <div class="stimmwahl">
      <button
        type="button"
        class="wahlknopf"
        class:an={listeOffen}
        title={`${T.vorlesen.stimme}: ${sprachdienst.stimmeName(vorleser.stimme)}`}
        aria-haspopup="menu"
        aria-expanded={listeOffen}
        onclick={() => void listeUmschalten()}
      >
        <i class="fa-solid fa-user-large leise" aria-hidden="true"></i><span class="name">{sprachdienst.stimmeName(vorleser.stimme)}</span><i class="fa-solid fa-chevron-up winzig leise" aria-hidden="true"></i>
      </button>
      {#if listeOffen}
        <div class="kt-schwebend stimmliste">
          {#if anzahl >= SUCHE_AB}
            <input
              use:tastatur={'suche'}
              bind:this={suchfeld}
              bind:value={suche}
              class="kt-eingabe suche"
              type="search"
              placeholder={T.vorlesen.suchen}
              aria-label={T.vorlesen.suchen}
              onkeydown={sucheTaste}
            />
          {/if}
          <div class="eintraege" role="menu" aria-label={T.vorlesen.stimme} bind:this={liste}>
            {#if !sprachdienst.stimmen}
              <div class="leer"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> {T.vorlesen.laedt}</div>
            {:else if !sichtbar.length}
              <div class="leer">{T.vorlesen.keineTreffer}</div>
            {/if}
            {#each sichtbar as gruppe (gruppe.titel)}
              <div class="gruppe" role="presentation">{gruppe.titel}</div>
              {#each gruppe.stimmen as stimme (stimme.id)}
                {@const gewaehlt = stimme.id === vorleser.stimme}
                <MenueEintrag
                  titel={sprachdienst.stimmeName(stimme.id)}
                  klasse={{ an: gewaehlt }}
                  role="menuitemradio"
                  aria-checked={gewaehlt}
                  onclick={() => stimmeWaehlen(stimme.id)}
                >
                  {#snippet vorn()}<i class={['haken', gewaehlt && 'fa-solid fa-check']} aria-hidden="true"></i>{/snippet}
                </MenueEintrag>
              {/each}
            {/each}
          </div>
          <MenueEintrag titel={T.vorlesen.einstellen} symbol="fa-solid fa-sliders" klasse="weitere" role="menuitem" onclick={einstellungenOeffnen} />
        </div>
      {/if}
    </div>
    <button type="button" class="wahlknopf tempo" title={T.vorlesen.tempo} aria-label={`${T.vorlesen.tempo} ${T.vorlesen.tempoWert(zahl(vorleser.tempo, { minimumFractionDigits: 1 }))}`} onclick={tempoWeiter}>
      {T.vorlesen.tempoWert(zahl(vorleser.tempo, { minimumFractionDigits: 1 }))}
    </button>
    <button
      type="button"
      class="rund vorabknopf"
      class:laeuft={vorleser.vorab.laeuft}
      class:fertig={vorabFertig}
      title={vorabHinweis}
      aria-label={`${T.vorlesen.vorab}. ${vorabHinweis}`}
      aria-pressed={vorleser.vorab.laeuft}
      disabled={vorabFertig || !vorleser.stimme}
      style:--anteil={vorleser.vorab.anteil}
      onclick={() => vorleser.vorabUmschalten()}
    >
      <span class="anteil" aria-hidden="true"></span>
      {#if vorleser.vorab.laeuft}
        <span class="prozent" aria-hidden="true">{T.vorlesen.vorabStand(prozent)}</span>
      {:else}
        <i class={vorabFertig ? 'fa-solid fa-check' : 'fa-solid fa-download'} aria-hidden="true"></i>
      {/if}
    </button>
    <div class="aufnahme">
      <button
        type="button"
        class="rund halteknopf"
        class:an={behalten}
        class:haelt
        title={T.vorlesen.aufnahmeTitel(behalten)}
        aria-label={T.vorlesen.aufnahme}
        aria-pressed={behalten}
        aria-describedby="kt-vorlesen-aufnahme"
        style:--halten-ms={`${HALTEN_MS}ms`}
        onpointerdown={(e) => e.button === 0 && haltenBeginnen()}
        onpointerup={haltenEnde}
        onpointerleave={haltenEnde}
        onpointercancel={haltenEnde}
        oncontextmenu={(e) => e.preventDefault()}
        onkeydown={aufnahmeTaste}
        onkeyup={aufnahmeTaste}
        onclick={(e) => e.detail > 0 && aufnahmeTippen()}
      >
        <span class="fuellung" aria-hidden="true"></span>
        <i class="fa-solid fa-floppy-disk" aria-hidden="true"></i>
      </button>
      <span id="kt-vorlesen-aufnahme" class="kt-unsichtbar">{T.vorlesen.aufnahmeTitel(behalten)} {umfang || T.vorlesen.aufnahmeKeine}</span>
      {#if haelt}
        <div class="kt-schwebend haltehinweis" role="status">{T.vorlesen.aufnahmeHalten(umfang, ORT.hier)}</div>
      {/if}
    </div>
    <span class="trenn"></span>
    <button type="button" class="rund schluss" title={T.vorlesen.beenden} aria-label={T.vorlesen.beenden} onclick={() => vorleser.beenden()}>
      <i class="fa-solid fa-xmark" aria-hidden="true"></i>
    </button>
  </div>
{/if}

<style>
  .vorlesen {
    position: fixed;
    left: 50%;
    bottom: calc(1.375rem + env(safe-area-inset-bottom, 0px));
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 6px 8px;
    border-radius: 8px;
    z-index: 45;
    max-width: calc(100vw - 1.25rem);
  }
  .trenn {
    width: 1px;
    height: 22px;
    background: var(--kt-linie);
    margin: 0 4px;
    flex: none;
  }
  button {
    border: 0;
    background: transparent;
    color: var(--kt-text);
    font: inherit;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  /* Größen aus der Knopfgröße der Darstellung: Sie wächst mit der Schrift, kein Symbol ragt heraus. */
  .spiel {
    width: calc(var(--kt-knopf) + 0.375rem);
    height: calc(var(--kt-knopf) + 0.375rem);
    border-radius: 50%;
    background: var(--kt-akzent);
    color: var(--kt-akzent-text);
    font-size: 1.05em;
    flex: none;
  }
  .rund {
    width: max(var(--kt-knopf), var(--kt-tippziel));
    height: max(var(--kt-knopf), var(--kt-tippziel));
    border-radius: 4px;
    flex: none;
  }
  .wahlknopf {
    min-height: max(var(--kt-knopf), var(--kt-tippziel));
    padding: 0 10px;
    border-radius: 4px;
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  .wahlknopf:hover,
  .rund:hover:not(:disabled),
  .wahlknopf.an {
    background: var(--kt-flaeche-hover);
  }
  .aufnahme {
    position: relative;
  }
  .halteknopf {
    position: relative;
    overflow: hidden;
    color: var(--kt-text-gedimmt);
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }
  .halteknopf.an {
    background: var(--kt-flaeche-aktiv);
    color: var(--kt-akzent);
  }
  .halteknopf i {
    position: relative;
  }
  /* Beim Halten füllt sich die Taste von unten; ist sie voll, ist die Aufnahme gelöscht. */
  .fuellung {
    position: absolute;
    inset: auto 0 0 0;
    height: 0;
    background: var(--kt-gefahr);
    opacity: 0.35;
  }
  .halteknopf.haelt .fuellung {
    height: 100%;
    transition: height var(--halten-ms) linear;
  }
  /* Vorab: die Taste füllt sich von unten mit dem Anteil, der schon vertont ist. */
  .vorabknopf {
    position: relative;
    overflow: hidden;
    color: var(--kt-text-gedimmt);
  }
  .vorabknopf i,
  .vorabknopf .prozent {
    position: relative;
  }
  .anteil {
    position: absolute;
    inset: auto 0 0 0;
    height: calc(var(--anteil, 0) * 100%);
    background: var(--kt-akzent);
    opacity: 0.22;
    transition: height 0.3s ease-out;
  }
  .vorabknopf.laeuft {
    color: var(--kt-text);
  }
  .prozent {
    font-size: 0.72em;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .vorabknopf.fertig:disabled {
    opacity: 1;
    color: var(--kt-akzent);
  }
  .haltehinweis {
    position: absolute;
    bottom: calc(100% + 14px);
    right: -40px;
    width: 260px;
    max-width: calc(100vw - 1.25rem);
    padding: 8px 10px;
    font-size: 0.85em;
    white-space: normal;
  }
  /* Lange Namen brechen um, gekürzt wird nichts. */
  .name {
    max-width: 12em;
    white-space: normal;
    overflow-wrap: break-word;
    text-align: left;
    line-height: 1.15;
  }
  .leise {
    color: var(--kt-text-gedimmt);
  }
  .winzig {
    font-size: 0.7em;
  }
  .stand {
    font-size: 0.85em;
    color: var(--kt-text-gedimmt);
    padding: 0 8px;
    font-variant-numeric: tabular-nums;
  }
  .stimmwahl {
    position: relative;
  }
  .stimmliste {
    position: absolute;
    bottom: calc(100% + 14px);
    left: 50%;
    transform: translateX(-30%);
    width: 300px;
    max-width: calc(100vw - 1.25rem);
    padding: 6px;
    white-space: normal;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .eintraege {
    /* Platz bis zum Kopf der Seite, nie höher: die Liste rollt, Suchfeld und Einstellungen bleiben stehen. */
    max-height: min(26rem, calc(100dvh - 11rem));
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .suche {
    width: 100%;
  }
  .leer {
    padding: 10px;
    font-size: 0.85em;
    color: var(--kt-text-gedimmt);
  }
  .stimmliste :global(.kt-menue-eintrag.an) {
    background: var(--kt-flaeche-aktiv);
    font-weight: 600;
  }
  .haken {
    width: 14px;
    flex: none;
  }
  .gruppe {
    display: block;
    width: 100%;
    text-align: left;
    font-size: 0.8em;
    font-weight: 600;
    color: var(--kt-text-gedimmt);
    padding: 8px 10px 4px;
  }
  .stimmliste :global(.kt-menue-eintrag.weitere) {
    border-top: 1px solid var(--kt-linie);
    border-radius: 0;
    font-size: 0.8em;
    font-weight: 600;
    color: var(--kt-text-gedimmt);
  }
  .stimmliste :global(.kt-menue-eintrag.weitere:hover) {
    color: var(--kt-text);
  }
  @media (max-width: 37.5rem) {
    /* Am Telefon zwei feste Zeilen: oben Zurück, Abspielen, Weiter, Beenden; unten Stimme, Tempo, Vorab, Aufnahme. */
    .vorlesen {
      left: 10px;
      right: 10px;
      transform: none;
      bottom: calc(0.75rem + env(safe-area-inset-bottom, 0px));
      max-width: none;
      display: grid;
      /* Zwölf Spalten: oben vier gleiche Felder, unten bekommt die Stimme den meisten Platz. */
      grid-template-columns: repeat(12, minmax(0, 1fr));
      grid-template-areas:
        'zurueck zurueck zurueck spiel spiel spiel vor vor vor schluss schluss schluss'
        'stimme stimme stimme stimme stimme tempo tempo tempo vorab vorab aufnahme aufnahme';
      align-items: center;
      justify-items: center;
      gap: 6px;
    }
    .zurueck {
      grid-area: zurueck;
    }
    .spiel {
      grid-area: spiel;
    }
    .vor {
      grid-area: vor;
    }
    .schluss {
      grid-area: schluss;
    }
    .stimmwahl {
      grid-area: stimme;
      justify-self: stretch;
      /* Die Liste steht über der ganzen Leiste, wie hoch diese auch ist. */
      position: static;
    }
    .stimmwahl .wahlknopf {
      width: 100%;
    }
    .tempo {
      grid-area: tempo;
    }
    .vorabknopf {
      grid-area: vorab;
    }
    .aufnahme {
      grid-area: aufnahme;
      position: static;
    }
    .name {
      max-width: none;
      flex: 1;
    }
    .trenn {
      display: none;
    }
    .haltehinweis {
      left: 0;
      right: 0;
      width: auto;
      max-width: none;
      bottom: calc(100% + 8px);
    }
    .stand {
      display: none;
    }
    .stimmliste {
      transform: none;
      left: 0;
      right: 0;
      width: auto;
      max-width: none;
      bottom: calc(100% + 8px);
    }
  }
</style>
