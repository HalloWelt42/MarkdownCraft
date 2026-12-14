<!--
  Eine Liste je Speicher auf der Startseite: jeder Bereich und jedes Dokument genau einmal, auch ein Dokument,
  das zugleich zuletzt geöffnet und im Browser gespeichert ist. Je Zeile Symbol in der Farbe der Art, Name,
  Ort als kurzes Wort, Größe (wo bekannt) und eine Zeit (geändert, sonst geöffnet). Gezeigt werden die zuletzt
  geöffneten (Anzahl in den Einstellungen); "Alle zeigen (n)" klappt alle mit Suche und Sortierung auf.
  Was sich mit einer Zeile tun lässt (Übernehmen, Herunterladen, Papierkorb, Aus der Liste entfernen), steht im
  beschrifteten Menü "Mehr" der Zeile; entfernt wird nur nach Folgenvorschau, nichts geschieht von selbst.
  Fluchten: Die Liste ist eine Tabelle mit Spalten für Symbol, Name mit Ort, Zeit und "Mehr", gemeinsam für
  alle Zeilen (subgrid). So stehen Symbole, Namen, Orte, Zeiten und "Mehr" jeder Zeile in derselben Flucht, auch wo
  einer Zeile etwas fehlt. Die Zeit steht kurz in der Zeile (ab einem Tag nur das Datum, `wannKurz`), voll im Titel und im
  Namen der Zeile für den Bildschirmleser. Regeln eines Zustands (etwa der Maus) wiegen mehr als die Grundregel der Taste
  ganz rechts (`.bereiche .tasten .mehr`). Die Liste steht nur in einem Speicher der Startseite: Die Maße `--start-*` und die Klasse
  `start-randtaste` setzt `.speicher` in Startseite.svelte, ohne sie hat die Tabelle keine Spalten.
-->
<script lang="ts">
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import type { SpeicherEintrag } from '../../ablage/schnittstelle';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { tastatur } from '../../kern/tastaturart';
  import { ohneOrt } from '../../kern/ohne-ort.svelte';
  import { groesseText } from '../../texte/editor-medien';
  import { T } from '../../texte/huelle';
  import Schwebend from '../bausteine/Schwebend.svelte';
  import { LOKAL } from '../dienste/ablage';
  import * as aktion from '../dienste/aktionen';
  import { bereichInPapierkorb, kannInPapierkorb } from '../dienste/bereich-entfernen';
  import type { SpeicherSpalte } from '../dienste/speicherwahl.svelte';
  import { zielArten } from '../dienste/uebernehmen';
  import { ART_SYMBOL, artKlasse, bereichSymbol } from '../logik/arten';
  import { wannKurz, wannText } from '../logik/text';
  import { startbilder } from '../uebersicht/startbild.svelte';
  import { dialogOeffnen, type UebernahmeQuelle } from '../zustand/dialoge.svelte';
  import { melden } from '../zustand/meldungen.svelte';
  import { alleOffen as ganzOffen, eintraegeBilden, filtern, SORTIERUNGEN, sortieren, zeitVon, zuletztGeoeffnete, type Sortierung, type StartEintrag } from './eintraege';
  import { dokumenteImBrowser as imBrowser } from './im-browser.svelte';

  interface Props {
    spalte: SpeicherSpalte;
    /** Alle Spalten, für die Ziele von "Übernehmen". */
    spalten: SpeicherSpalte[];
    beschaeftigt: boolean;
    /** Führt eine Handlung aus und lädt danach die Listen neu. */
    mitSperre: (handlung: () => Promise<unknown>) => Promise<void>;
  }

  let { spalte, spalten, beschaeftigt, mitSperre }: Props = $props();

  const sp = $derived<SpeicherEintrag>(spalte.eintrag);
  const lokal = $derived(sp.id === LOKAL);
  const alle = $derived(eintraegeBilden(spalte.bereiche, lokal ? imBrowser.liste : [], (id) => ohneOrt.ist(id)));
  const anzahl = $derived(einstellungen.startAnzahl);

  let alleGewaehlt = $state(false);
  const alleOffen = $derived(ganzOffen(alleGewaehlt, alle.length, anzahl));
  let suche = $state('');
  let sortierung = $state<Sortierung>('geoeffnet');
  const gezeigt = $derived(alleOffen ? sortieren(filtern(alle, suche), sortierung) : zuletztGeoeffnete(alle, anzahl));

  let menue = $state<{ id: string; anker: HTMLElement } | null>(null);
  const menueEintrag = $derived(menue ? alle.find((e) => e.id === menue?.id) : undefined);

  function symbolVon(e: StartEintrag): string {
    return e.dokument ? ART_SYMBOL[e.art] : bereichSymbol({ art: e.zeile?.art });
  }

  function oeffnen(e: StartEintrag): void {
    const d = e.imBrowser;
    if (d) void mitSperre(() => imBrowser.oeffnen(d));
    else if (e.zeile) {
      const z = e.zeile;
      void mitSperre(() => aktion.zuletztFortsetzen({ id: z.id, seite: z.seite }, sp.id));
    }
  }

  function quelleVon(e: StartEintrag): UebernahmeQuelle | null {
    if (!lokal) return null;
    if (e.imBrowser) return { art: 'dokument', id: e.id, name: e.name };
    if (e.zeile?.art === 'browser-speicher' && !e.dokument) return { art: 'bereich', id: e.id, name: e.name };
    return null;
  }

  /** Handlungen einer Zeile, jede beschriftet; leer: kein Menü. */
  interface Handlung {
    titel: string;
    symbol: string;
    gefahr?: boolean;
    tun: () => Promise<unknown>;
  }

  function handlungen(e: StartEintrag): Handlung[] {
    const liste: Handlung[] = [];
    const quelle = quelleVon(e);
    if (quelle && zielArten(quelle, spalten).length > 0) {
      liste.push({ titel: T.speichern.uebernehmen, symbol: 'fa-solid fa-share-from-square', tun: async () => uebernehmenOeffnen(quelle) });
    }
    const d = e.imBrowser;
    if (d) {
      liste.push({ titel: T.imBrowser.herunterladen, symbol: 'fa-solid fa-download', tun: () => imBrowser.herunterladen(d) });
      liste.push({ titel: T.imBrowser.entfernenKnopf, symbol: 'fa-regular fa-trash-can', gefahr: true, tun: () => imBrowser.entfernen(d) });
      return liste;
    }
    const z = e.zeile;
    if (!z) return liste;
    if (z.eigen) {
      // Eigene Bereiche nie "aus der Liste"; der Papierkorb steht nur, wenn er jetzt geht (Speicher erreichbar).
      if (kannInPapierkorb(sp, z.eigen)) {
        liste.push({ titel: T.bereichPapierkorb.eintrag, symbol: 'fa-regular fa-trash-can', gefahr: true, tun: () => bereichInPapierkorb(sp, z) });
      }
    } else if (z.zuletzt) {
      liste.push({ titel: T.start.vergessenKurz, symbol: 'fa-solid fa-xmark', tun: () => vergessen(z.id) });
    }
    return liste;
  }

  async function vergessen(id: string): Promise<void> {
    await sp.ablage.vergessen(id);
    melden(T.start.vergessenGemeldet, 'info');
  }

  function uebernehmenOeffnen(quelle: UebernahmeQuelle): void {
    dialogOeffnen({ art: 'uebernehmen', quelle, antwort: () => void mitSperre(async () => {}) });
  }

  function ausfuehren(h: Handlung): void {
    menue = null;
    void mitSperre(h.tun);
  }

  function angabe(e: StartEintrag): string {
    // Wie viele Dokumente ein Bereich hat, weiß die Startseite aus dem Bild seiner Übersicht, sobald sie dort offen war.
    const bild = e.dokument ? undefined : startbilder.von(spalte.eintrag.id, e.id);
    return [T.start.orte[e.ort], e.groesse !== undefined ? groesseText(e.groesse) : '', bild ? T.uebersicht.anzahl(bild.dokumente) : ''].filter(Boolean).join(' · ');
  }

  /** Volle Zeit mit ihrer Art ("Geöffnet am 2. Dezember 2026, 05:45"), für Titel und Bildschirmleser. */
  function zeitTitel(e: StartEintrag): string {
    const z = zeitVon(e);
    const voll = z ? wannText(z.wann) : '';
    return z && voll ? T.start.zeitArt[z.art](voll) : '';
  }

  /** Kurze Zeit für die Spalte (ab einem Tag nur das Datum). */
  function zeitKurz(e: StartEintrag): string {
    const z = zeitVon(e);
    return z ? wannKurz(z.wann) : '';
  }

  /**
   * Name der Zeile für den Bildschirmleser: Name, Ort und volle Zeit je genau einmal, auch wo Ort und Zeit ausgeblendet
   * sind (Telefon). Der Titel steht deshalb nicht an der Taste, sonst käme er als Beschreibung ein zweites Mal.
   */
  function zeilenName(e: StartEintrag): string {
    return [e.name, angabe(e), zeitTitel(e)].filter(Boolean).join(', ');
  }
</script>

{#snippet zeile(e: StartEintrag)}
  {@const tasten = handlungen(e)}
  <li class="zeile">
    <button class="fortsetzen" disabled={beschaeftigt} aria-label={zeilenName(e)} onclick={() => oeffnen(e)}>
      <i class="{symbolVon(e)} {artKlasse(e.art)} kt-art-symbol" aria-hidden="true"></i>
      <span class="name-und-ort" title={[T.start.fortsetzen, angabe(e), zeitTitel(e)].filter(Boolean).join(' · ')}><span class="name">{e.name}</span>{#if angabe(e)}<span class="art">{angabe(e)}</span>{/if}</span>
      {#if zeitKurz(e)}<span class="wann" title={zeitTitel(e)}>{zeitKurz(e)}</span>{/if}
    </button>
    {#if tasten.length > 0}
      <span class="tasten">
        <button class="kt-knopf flach start-randtaste mehr" disabled={beschaeftigt} aria-haspopup="menu" aria-expanded={menue?.id === e.id}
          aria-label={T.start.mehrZu(e.name)} onclick={(ev) => (menue = menue?.id === e.id ? null : { id: e.id, anker: ev.currentTarget })}>
          <i class="fa-solid fa-ellipsis" aria-hidden="true"></i><span>{T.start.mehr}</span>
        </button>
      </span>
    {/if}
  </li>
{/snippet}

{#if alle.length > 0}
  {#if alleOffen}
    <div class="werkzeuge">
      <input use:tastatur={'suche'} class="kt-eingabe" type="search" bind:value={suche} placeholder={T.start.suche} aria-label={T.start.suche} />
      <select class="kt-eingabe" bind:value={sortierung} aria-label={T.start.sortierung}>
        {#each SORTIERUNGEN as s (s)}<option value={s}>{T.start.sortierungen[s]}</option>{/each}
      </select>
    </div>
  {/if}
  <ul class="bereiche">
    {#each gezeigt as e (e.id)}
      {@render zeile(e)}
    {:else}
      <li class="leer">{T.start.keineTreffer}</li>
    {/each}
  </ul>
  {#if alle.length > anzahl}
    <button class="umschalten" aria-expanded={alleOffen} onclick={() => { alleGewaehlt = !alleOffen; suche = ''; }}>
      <i class="fa-solid {alleOffen ? 'fa-chevron-up' : 'fa-chevron-down'}" aria-hidden="true"></i>
      <span>{alleOffen ? T.start.wenigerZeigen : T.start.alleZeigen(alle.length)}</span>
    </button>
  {/if}
{:else}
  <p class="leer">{T.speicher.keineBereiche}</p>
{/if}

{#if menue && menueEintrag}
  {@const eintrag = menueEintrag}
  <Schwebend anker={menue.anker} onschliessen={() => (menue = null)} lage="unten-rechts" beschriftung={T.start.mehrZu(eintrag.name)}>
    {#each handlungen(eintrag) as h (h.titel)}
      <MenueEintrag klasse={{ gefahr: h.gefahr }} symbol={h.symbol} titel={h.titel} role="menuitem" disabled={beschaeftigt} onclick={() => ausfuehren(h)} />
    {/each}
  </Schwebend>
{/if}

<style>
  ul { list-style: none; margin: 0; padding: 0; }
  /*
   * Spalten aller Zeilen, Ränder und Lücke eingeschlossen: Zeile und Taste übernehmen sie (subgrid). Wird es eng, gilt
   * diese Reihenfolge: Der Name behält seinen Mindestplatz, die Zeit bekommt ihre Länge (eigene Spalte, sie wächst vor
   * der Spalte von Name und Ort), dann der Ort, der Name den Rest. Erst wenn auch das nicht reicht, kürzen Ort und Zeit
   * mit Auslassung; über den Speicher hinaus ragt nichts. Ohne Wert (etwa ohne "Mehr" mit der Maus) ist eine Spalte
   * null breit.
   */
  .bereiche {
    display: grid;
    grid-template-columns:
      [zeile-start] var(--start-einzug)
      [symbol-start] var(--start-symbolspalte)
      [symbol-end] var(--start-luecke)
      [name-start] minmax(min(var(--start-name-min), var(--start-name-anteil)), 1fr)
      [name-end zeit-start] minmax(0, max-content)
      [zeit-end] var(--start-rand)
      [mehr-start] auto
      [mehr-end zeile-end];
  }
  .bereiche > .leer { grid-column: zeile; }
  .zeile { display: grid; grid-column: zeile; grid-template-columns: subgrid; align-items: center; border-radius: 4px; }
  .zeile:hover { background: var(--kt-flaeche-hover); }
  .fortsetzen {
    display: grid;
    grid-column: zeile-start / mehr-start;
    grid-template-columns: subgrid;
    align-items: center;
    min-width: 0;
    min-height: max(var(--kt-zeile), var(--kt-tippziel));
    padding: var(--kt-abstand-1) 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-text);
    text-align: left;
    font-size: 0.95rem;
  }
  .fortsetzen:focus-visible { background: var(--kt-flaeche-aktiv); }
  .fortsetzen i { grid-column: symbol; width: var(--start-symbolspalte); text-align: center; }
  /* Name und Ort teilen sich eine Spalte: Der Ort bekommt, was er braucht, solange dem Namen sein Mindestplatz bleibt. */
  .name-und-ort {
    display: grid;
    grid-column: name;
    grid-template-columns: minmax(0, 1fr) fit-content(calc(100% - var(--start-name-min)));
    align-items: center;
    min-width: 0;
  }
  .name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
  /* Ort und Zeit stehen rechtsbündig in ihrer Spalte, mit Abstand davor, und kürzen nur, wenn die Spalte zu schmal ist. */
  .art, .wann {
    justify-self: end;
    min-width: 0;
    max-width: 100%;
    overflow: hidden;
    padding-left: var(--kt-abstand-3);
    color: var(--kt-text-gedimmt);
    font-size: 0.8rem;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .wann { grid-column: zeit; }
  .tasten { display: flex; grid-column: mehr; align-items: center; border-radius: 4px; }
  .mehr i { color: var(--kt-symbol); }
  /*
   * Mit der Maus: "Mehr" erscheint beim Überfahren oder mit Tastaturfokus in der Zeile über deren Ende; der Name behält
   * die ganze Breite, nichts verschiebt sich. Mit dem Finger und in der Dichte "Dicht" steht die Taste immer da.
   */
  @media (hover: hover) and (pointer: fine) {
    .zeile { position: relative; }
    .zeile:focus-within { background: var(--kt-flaeche-hover); }
    .tasten {
      --tasten-flaeche: var(--kt-flaeche-hover);
      position: absolute;
      top: 0;
      right: 0;
      bottom: 0;
      padding-left: var(--kt-abstand-3);
      background: linear-gradient(to right, transparent, var(--tasten-flaeche) var(--kt-abstand-3));
      opacity: 0;
    }
    .fortsetzen:focus-visible + .tasten { --tasten-flaeche: var(--kt-flaeche-aktiv); }
    .bereiche .tasten .mehr { max-height: 100%; }
    .zeile:hover .tasten, .zeile:focus-within .tasten, .tasten:has([aria-expanded='true']) { opacity: 1; }
    :global(html:not([data-dichte='dicht'])) .zeile:is(:hover, :focus-within):has(.tasten > *) .fortsetzen :is(.art, .wann) {
      visibility: hidden;
    }
    :global([data-dichte='dicht']) .tasten { position: static; padding-left: 0; background: transparent; opacity: 1; }
  }
  .werkzeuge { display: flex; flex-wrap: wrap; gap: var(--kt-abstand-2); margin: 0 0 var(--kt-abstand-2); }
  .werkzeuge input { flex: 1 1 var(--start-umbruch); width: auto; }
  .werkzeuge select { flex: 0 1 auto; width: auto; }
  .leer { margin: 0; padding: var(--kt-abstand-2) var(--start-rand) var(--kt-abstand-2) var(--start-textachse); color: var(--kt-text-gedimmt); font-size: 0.9rem; }
  .umschalten {
    display: flex;
    align-items: center;
    gap: var(--start-luecke);
    width: 100%;
    min-height: max(var(--kt-zeile), var(--kt-tippziel));
    padding: var(--kt-abstand-1) var(--start-rand) var(--kt-abstand-1) var(--start-einzug);
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-text-gedimmt);
    font-size: 0.85rem;
    text-align: left;
  }
  .umschalten:hover, .umschalten:focus-visible { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  .umschalten i { flex: none; width: var(--start-symbolspalte); text-align: center; color: var(--kt-symbol); }
  /* Schmal (Telefon, große Schrift) gehört die Zeile dem Namen; Ort und Zeit stehen dann im Titel der Zeile. */
  @media (max-width: 30rem) {
    .wann, .art { display: none; }
  }
</style>
