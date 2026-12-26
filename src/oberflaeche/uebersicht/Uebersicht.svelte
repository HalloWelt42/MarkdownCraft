<!--
  Übersicht aller Dokumente und Mappen eines Bereichs, nach Entwurf Übersicht 01.
  Links das Regal (Schnell, Arten, Regalbretter mit Mappen, Archiv), rechts Mappen als Umschläge und die zuletzt
  bearbeiteten Dokumente als Karten oder Liste. Mit `mappe` zeigt sie den Inhalt einer Mappe mit Registern.
  Sie steht ganzseitig ohne Seitenleiste mit eigenem Kopf: Start, Pfad, Suche, Kacheln oder Liste, Neu, Hell oder Dunkel.
  Ist die Ansicht schmal (iPad mini hochkant), wird das Regal zu einer Zeile über dem Inhalt.
-->
<script module lang="ts">
  /** Kacheln oder Liste gilt für die ganze Sitzung, auch nach einem Wechsel der Mappe. */
  const darstellung = $state<{ form: 'kacheln' | 'liste' }>({ form: 'kacheln' });
</script>

<script lang="ts">
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { tastatur } from '../../kern/tastaturart';
  import { T } from '../../texte/huelle';
  import { bestandBilden, nachZeit, passt, zeitGruppe, type Dok, type MappeEintrag } from '../../uebersicht/bestand';
  import { farbWert, ZWECK_SYMBOL, type Umschlag as UmschlagDaten } from '../../uebersicht/umschlag';
  import Tasten from '../bausteine/Tasten.svelte';
  import Netzhinweis from '../kopf/Netzhinweis.svelte';
  import { ART_SYMBOL, artKlasse } from '../logik/arten';
  import NeuMenue, { type NeuWahl } from './NeuMenue.svelte';
  import { wannKurz } from '../logik/text';
  import { istTelefon } from '../schreibseite/geraet';
  import { anzeige } from '../zustand/anzeige.svelte';
  import * as aktion from '../dienste/aktionen';
  import { uebersichtAdresse, seitenAdresse } from '../dienste/adresse.svelte';
  import { bildAusDatei, neuesBild } from '../malerei/bilder.svelte';
  import { neueScanmappe } from '../scan/mappe.svelte';
  import { onMount } from 'svelte';
  import { LOKAL } from '../dienste/ablage';
  import { vorschauen } from '../handschrift/vorschauen.svelte';
  import { sitzung } from '../zustand/sitzung.svelte';
  import { leisteSichtbar, leisteUmschalten } from '../zustand/flaechen';
  import { startbilder, START_UMSCHLAEGE, START_ZULETZT, uebersichtWunsch } from './startbild.svelte';
  import { umschlaege } from './umschlaege.svelte';
  import Umschlag from './Umschlag.svelte';
  import Karte from './Karte.svelte';
  import MappeGestalten from './MappeGestalten.svelte';
  import KalenderBuch from '../kalender/KalenderBuch.svelte';
  import { kalenderBereich } from '../kalender/kalenderbereich.svelte';
  import { jahrName } from '../../kalender/angaben';

  interface Props {
    /** Ordner einer Mappe; ohne: die ganze Übersicht. */
    mappe?: string;
  }

  let { mappe }: Props = $props();

  type Filter = 'zuletzt' | 'favoriten' | 'ohne' | 'markdown' | 'handschrift' | 'scan' | 'kalender' | 'malerei';
  let filter = $state<Filter>('zuletzt');
  let suche = $state('');
  let register = $state<string | null>(null);
  /** Offener Dialog: Gestalten einer Mappe oder neue Mappe. */
  let gestalten = $state<{ mappe: MappeEintrag | null } | null>(null);
  let suchFeld = $state<HTMLInputElement>();
  /** Schmal (Telefon, iPad hochkant) steht die Suche in einer eigenen Zeile unter dem Kopf; sie öffnet über ihr Symbol. */
  let sucheOffen = $state(false);
  let zeilenFeld = $state<HTMLInputElement>();
  const schmal = () => !!suchFeld && suchFeld.offsetParent === null;

  function sucheZeigen(): void {
    sucheOffen = true;
    requestAnimationFrame(() => zeilenFeld?.focus());
  }

  function sucheSchliessen(): void {
    sucheOffen = false;
    suche = '';
  }
  let neuAnker = $state<HTMLButtonElement | null>(null);
  let neuOffen = $state(false);
  /** Am Telefon zeichnet nichts: dort keine neue Mitschrift. */
  const telefon = istTelefon();

  const bestand = $derived(bestandBilden(arbeitsbereich.zustand.baum, (p) => arbeitsbereich.geaendert(p)));
  $effect(() => {
    void umschlaege.laden(bestand.mappen.map((m) => m.pfad));
  });

  const ZUSCHNITT_KACHELN = 60;
  const ZUSCHNITT_ZULETZT = 12;

  interface MappeAnsicht extends MappeEintrag {
    u: UmschlagDaten;
    anzahl: number;
    zuletzt?: number;
  }
  const mappen = $derived<MappeAnsicht[]>(
    bestand.mappen.map((m) => {
      const docs = bestand.dokumente.filter((d) => d.mappe === m.pfad);
      const zeiten = docs.map((d) => d.geaendert).filter((z): z is number => z !== undefined);
      return { ...m, u: umschlaege.von(m.pfad), anzahl: docs.length, ...(zeiten.length ? { zuletzt: Math.max(...zeiten) } : {}) };
    }),
  );
  /** Regalbretter in der Reihenfolge ihres ersten Auftretens; Mappen ohne Brett stehen unter "Mappen". */
  const bretter = $derived.by(() => {
    const aus = new Map<string, MappeAnsicht[]>();
    for (const m of mappen) {
      if (m.u.archiv) continue;
      const name = m.u.regal || T.uebersicht.gruppen.mappen;
      aus.set(name, [...(aus.get(name) ?? []), m]);
    }
    return [...aus].map(([name, ms]) => ({ name, mappen: ms, eigen: name !== T.uebersicht.gruppen.mappen, schule: ms.every((m) => m.u.zweck === 'schule') }));
  });
  const archiv = $derived(mappen.filter((m) => m.u.archiv));

  /**
   * Notizkalender als eigene Reihe im Regal (Entwurf Kalender 01): je Jahr ein Buch, ältere zuerst. Es ist in
   * jeder Übersicht derselbe gemeinsame Kalender; das laufende Jahr steht immer da und entsteht beim ersten
   * Öffnen.
   */
  const kalenderReihe = $derived(kalenderBereich.buecher);
  /** Kalender, die noch in diesem Bereich liegen (vor angelegt): ein Hinweis bietet den Umzug an. */
  const kalenderHier = $derived(arbeitsbereich.zustand.baumGelesen ? kalenderBereich.liegenHier() : []);
  $effect(() => {
    if (arbeitsbereich.zustand.bereich) void kalenderBereich.lesen();
  });
  function kalenderOeffnen(e: MouseEvent, jahr: number): void {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    void kalenderBereich.oeffnen(jahr);
  }

  /** Bild für die Startseite (`startbild.svelte.ts`): folgt dem Bestand, solange die Übersicht offen ist. */
  $effect(() => {
    const bereich = arbeitsbereich.zustand.bereich;
    if (!bereich || arbeitsbereich.zustand.laedt) return;
    const imRegal = mappen.filter((m) => !m.u.archiv);
    const zuletzt = [...bestand.dokumente].sort(nachZeit).slice(0, START_ZULETZT).map((d) => {
      const svg = d.vorschau ? vorschauen.von(d.vorschau.datei, d.vorschau.art)?.svg : undefined;
      return { id: d.id, titel: d.titel, art: d.art, ...(svg ? { svg } : {}) };
    });
    startbilder.merken({
      speicher: sitzung.speicher ?? LOKAL, bereich: bereich.id, dokumente: bestand.dokumente.length, mappen: imRegal.length,
      umschlaege: imRegal.slice(0, START_UMSCHLAEGE).map((m) => ({ farbe: m.u.farbe, umschlag: m.u.umschlag, symbol: m.u.symbol })),
      zuletzt, stand: Date.now(),
    });
  });

  // "Mappe" unter "Neu" auf der Startseite öffnet die Übersicht mit dem Dialog.
  onMount(() => {
    if (!uebersichtWunsch.neueMappe) return;
    uebersichtWunsch.neueMappe = false;
    gestalten = { mappe: null };
  });
  const mappeVon = (pfad: string | undefined): MappeAnsicht | undefined => mappen.find((m) => m.pfad === pfad);
  const offen = $derived(mappe ? mappeVon(mappe) : undefined);

  const istFavorit = (d: Dok): boolean => aktion.istFavorit(d.id) || aktion.istFavorit(d.oeffnen.pfad);
  const zahlArt = (art: Dok['art']): number => bestand.dokumente.filter((d) => (art === 'markdown' ? d.art === 'markdown' || d.art === 'text' : d.art === art)).length;

  /** Dokumente der aktuellen Wahl, neueste zuerst. */
  const liste = $derived.by(() => {
    let l = [...bestand.dokumente];
    const s = suche.trim();
    if (offen) {
      l = l.filter((d) => d.mappe === offen.pfad && (register === null || d.register === register));
    } else if (s) {
      // Die Suche geht über alle Dokumente, gleich welche Wahl im Regal steht.
    } else if (filter === 'favoriten') l = l.filter(istFavorit);
    else if (filter === 'ohne') l = l.filter((d) => !d.mappe);
    else if (filter === 'markdown') l = l.filter((d) => d.art === 'markdown' || d.art === 'text');
    else if (filter === 'handschrift' || filter === 'scan' || filter === 'kalender' || filter === 'malerei') l = l.filter((d) => d.art === filter);
    if (s) l = l.filter((d) => passt(d, s));
    return l.sort(nachZeit);
  });
  const gezeigt = $derived(
    darstellung.form === 'liste' ? liste : liste.slice(0, !offen && !suche.trim() && filter === 'zuletzt' ? ZUSCHNITT_ZULETZT : ZUSCHNITT_KACHELN),
  );

  const filterName = (f: Filter): string => T.uebersicht.filter[f === 'markdown' ? 'dokumente' : f];
  const ortVon = (d: Dok): string => (offen ? (d.register ?? T.uebersicht.arten[d.art]) : (mappeVon(d.mappe)?.titel ?? T.uebersicht.filter.ohne));

  const SCHNELL: { id: Filter; symbol: string }[] = [
    { id: 'zuletzt', symbol: 'fa-regular fa-clock' },
    { id: 'favoriten', symbol: 'fa-regular fa-star' },
    { id: 'ohne', symbol: 'fa-regular fa-file' },
  ];
  const ARTEN: { id: Filter; art: Dok['art'] }[] = [
    { id: 'markdown', art: 'markdown' },
    { id: 'handschrift', art: 'handschrift' },
    { id: 'malerei', art: 'malerei' },
    { id: 'scan', art: 'scan' },
  ];

  function filterWaehlen(f: Filter): void {
    filter = f;
    suche = '';
    if (mappe) void aktion.uebersichtOeffnen();
  }
  function mappeOeffnen(e: MouseEvent, pfad: string): void {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    register = null;
    void aktion.uebersichtOeffnen(pfad);
  }
  function zurUebersicht(e: MouseEvent): void {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    filter = 'zuletzt';
    suche = '';
    void aktion.uebersichtOeffnen();
  }
  /** Ort für Neues in der offenen Mappe: das gewählte Register, sonst die Mappe selbst; ohne Mappe oben im Bereich. */
  function ortFuerNeues(): string | null {
    if (!offen) return null;
    return offen.register.find((r) => r.titel === register)?.id ?? offen.id;
  }
  /** Papier neuer Mitschriften hier: das der Mappe, sonst das der Einstellungen. */
  const papier = $derived(offen?.u.papier ?? einstellungen.papierwahl.neue);
  const papierName = $derived(T.papier.vorlagen[papier.vorlage] ?? papier.vorlage);

  function neueMitschrift(): void {
    void aktion.neueHandschrift(ortFuerNeues(), papier);
  }
  function neuesDokument(): void {
    void aktion.neueSeite(ortFuerNeues());
  }
  /** Ordner für Scans und Bilder hier; ohne offene Mappe ihr Sammelordner. */
  function ordnerFuerNeues(): string | undefined {
    const ort = ortFuerNeues();
    return ort ? (arbeitsbereich.knoten(ort)?.ordner ?? offen?.pfad) : undefined;
  }
  function scannen(): void {
    void neueScanmappe(ordnerFuerNeues());
  }
  function neuWaehlen(wahl: NeuWahl): void {
    if (wahl === 'mitschrift') neueMitschrift();
    else if (wahl === 'dokument') neuesDokument();
    else if (wahl === 'scanmappe') scannen();
    else if (wahl === 'bild') void neuesBild(ordnerFuerNeues());
    else if (wahl === 'bildAusDatei') bildAusDatei(ordnerFuerNeues());
    else gestalten = { mappe: null };
  }

  async function brettArchivieren(name: string): Promise<void> {
    for (const m of mappen.filter((x) => !x.u.archiv && (x.u.regal || T.uebersicht.gruppen.mappen) === name)) {
      await umschlaege.setzen(m.pfad, { ...m.u, archiv: true });
    }
  }

  /** Hell und Dunkel stellen das bevorzugte helle bzw. dunkle Schema ein (wie bei "System"). */
  function modus(dunkel: boolean): void {
    einstellungen.farbschema = dunkel ? einstellungen.systemDunkel : einstellungen.systemHell;
  }

  /** Befehl F sucht hier in den Titeln (der Befehl "Suchen" gilt nur auf einer Seite). */
  function taste(e: KeyboardEvent): void {
    if (gestalten || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'f') return;
    e.preventDefault();
    if (schmal()) return sucheZeigen();
    suchFeld?.focus();
    suchFeld?.select();
  }

  /** Stufen des Pfads im Kopf: Übersicht, dann Brett und Mappe oder die Wahl im Regal. */
  const stufen = $derived.by(() => {
    const aus: { titel: string; symbol?: string; farbe?: string }[] = [];
    if (offen) {
      aus.push({ titel: offen.u.archiv ? T.uebersicht.gruppen.archiv : offen.u.regal || T.uebersicht.gruppen.mappen });
      aus.push({ titel: offen.titel, symbol: 'fa-solid fa-folder', farbe: farbWert(offen.u.farbe) });
    } else if (suche.trim()) aus.push({ titel: T.uebersicht.suche });
    else if (filter !== 'zuletzt') aus.push({ titel: filterName(filter) });
    return aus;
  });
</script>

<svelte:window onkeydown={taste} />

{#snippet punkt(m: MappeAnsicht)}
  <span class="punkt" style:background={farbWert(m.u.farbe)} aria-hidden="true"></span>
{/snippet}

{#snippet dokumente(l: Dok[])}
  {#if l.length === 0}
    <p class="hinweis">{suche.trim() ? T.uebersicht.keinTreffer : T.uebersicht.leer}</p>
  {:else if darstellung.form === 'liste'}
    <div class="liste" role="table">
      <div class="zeile kopfzeile" role="row">
        <span></span><span role="columnheader">{T.uebersicht.spalten.name}</span><span class="breit" role="columnheader">{offen ? T.uebersicht.dialog.regal : T.uebersicht.spalten.mappe}</span>
        <span class="breit" role="columnheader">{T.uebersicht.spalten.art}</span><span role="columnheader">{T.uebersicht.spalten.geaendert}</span>
        <span class="breit zahlen" role="columnheader">{T.uebersicht.spalteSeiten}</span><span></span>
      </div>
      {#each l as d, i (d.id)}
        {@const g = zeitGruppe(d.geaendert, Date.now())}
        {#if i === 0 || g !== zeitGruppe(l[i - 1].geaendert, Date.now())}
          <div class="zeitgruppe" role="row"><span role="cell">{T.uebersicht.zeit[g]}</span></div>
        {/if}
        {@const m = mappeVon(d.mappe)}
        <a class="zeile" role="row" href={seitenAdresse(d.id)} onclick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); void aktion.seiteOeffnen(d.id); }}>
          <i class="{ART_SYMBOL[d.art]} {artKlasse(d.art)}" aria-hidden="true"></i>
          <span class="name" role="cell">{d.titel}</span>
          <span class="klein breit" role="cell">{#if !offen && m}{@render punkt(m)}{/if}{ortVon(d)}</span>
          <span class="klein breit" role="cell">{T.uebersicht.arten[d.art]}</span>
          <span class="klein" role="cell">{d.geaendert ? wannKurz(d.geaendert) : ''}</span>
          <span class="zahlen breit" role="cell">{d.seiten ?? ''}</span>
          <i class="{istFavorit(d) ? 'fa-solid' : 'fa-regular'} fa-star stern" class:an={istFavorit(d)} aria-label={istFavorit(d) ? T.uebersicht.favorit : undefined}></i>
        </a>
      {/each}
    </div>
  {:else}
    <div class="karten">
      {#each l as d (d.id)}
        {@const m = mappeVon(d.mappe)}
        <Karte dok={d} ort={ortVon(d)} band={!offen && m ? farbWert(m.u.farbe) : undefined} favorit={istFavorit(d)} />
      {/each}
    </div>
  {/if}
{/snippet}

{#snippet neueMappeKachel()}
  <button class="mappe neu" onclick={() => (gestalten = { mappe: null })}>
    <span class="leer-umschlag"><i class="fa-solid fa-plus"></i>{T.uebersicht.neueMappe}</span><span class="unter platzhalter" aria-hidden="true"></span>
  </button>
{/snippet}

<div class="fenster">
  <!-- Kopf: Start steht links, davor wie im Seitenkopf nur die Taste der zugeklappten Seitenleiste (Entwurf Übersicht 01, "Wege zum Start"). -->
  <header class="kopf kt-nicht-drucken">
    {#if !leisteSichtbar()}
      <button class="kt-symbolknopf leiste" title={T.leiste.ausklappen} aria-label={T.leiste.ausklappen} onclick={leisteUmschalten}>
        <i class={anzeige.leisteUeberlagert ? 'fa-solid fa-bars' : 'fa-solid fa-angles-right'} aria-hidden="true"></i>
      </button>
    {/if}
    <button class="taste start" data-kopf="haus" title="{T.leiste.zurStart} ({T.uebersicht.hoeher})" aria-label={T.leiste.zurStart}
      onclick={() => void aktion.bereichSchliessen()}>
      <i class="fa-solid fa-house" aria-hidden="true"></i><span class="text">{T.uebersicht.startTaste}</span>
    </button>
    <span class="trenn" aria-hidden="true"></span>
    <nav class="pfad" aria-label={T.kopf.pfad}>
      {#if stufen.length}
        <a class="stufe" href={uebersichtAdresse()} onclick={zurUebersicht} title={T.uebersicht.titel} aria-label={T.uebersicht.titel}>
          <i class="fa-solid fa-layer-group" aria-hidden="true"></i><span class="kurz">{T.uebersicht.titel}</span>
        </a>
      {:else}
        <h1 class="stufe jetzt" aria-current="page"><i class="fa-solid fa-layer-group" aria-hidden="true"></i><span>{T.uebersicht.titel}</span></h1>
      {/if}
      {#each stufen as s, i (i)}
        <!-- Wird es schmal, fallen die Stufen zwischen Übersicht und der letzten weg (samt ihrem Pfeil). -->
        <i class="fa-solid fa-chevron-right trenner" class:mitte={i < stufen.length - 1} aria-hidden="true"></i>
        {#if i === stufen.length - 1}
          <h1 class="stufe jetzt" aria-current="page">{#if s.symbol}<i class={s.symbol} style:color={s.farbe} aria-hidden="true"></i>{/if}<span>{s.titel}</span></h1>
        {:else}
          <span class="stufe mitte"><span>{s.titel}</span></span>
        {/if}
      {/each}
    </nav>
    <span class="luecke"></span>
    <span class="netz"><Netzhinweis /></span>
    <label class="suche" title={T.uebersicht.sucheIn(bestand.dokumente.length)}>
      <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
      <input bind:this={suchFeld} use:tastatur={'suche'} type="search" placeholder={T.uebersicht.sucheIn(bestand.dokumente.length)}
        aria-label={T.uebersicht.sucheIn(bestand.dokumente.length)} bind:value={suche} onkeydown={(e) => e.key === 'Escape' && (suche = '')} />
      <span class="text kuerzel"><Tasten kuerzel="Mod+F" /></span>
    </label>
    <button class="taste suche-knopf" class:an={sucheOffen} aria-expanded={sucheOffen} title={T.uebersicht.sucheIn(bestand.dokumente.length)}
      aria-label={T.uebersicht.sucheIn(bestand.dokumente.length)} onclick={() => (sucheOffen ? sucheSchliessen() : sucheZeigen())}>
      <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
    </button>
    <span class="wahl" role="group" aria-label={`${T.uebersicht.kacheln} / ${T.uebersicht.liste}`}>
      <button class="taste" class:an={darstellung.form === 'kacheln'} title={T.uebersicht.kacheln} aria-label={T.uebersicht.kacheln}
        aria-pressed={darstellung.form === 'kacheln'} onclick={() => (darstellung.form = 'kacheln')}><i class="fa-solid fa-table-cells-large"></i></button>
      <button class="taste" class:an={darstellung.form === 'liste'} title={T.uebersicht.liste} aria-label={T.uebersicht.liste}
        aria-pressed={darstellung.form === 'liste'} onclick={() => (darstellung.form = 'liste')}><i class="fa-solid fa-list"></i></button>
    </span>
    <button class="taste haupt" bind:this={neuAnker} aria-haspopup="menu" aria-expanded={neuOffen} title={T.uebersicht.neu} aria-label={T.uebersicht.neu} onclick={() => (neuOffen = !neuOffen)}>
      <i class="fa-solid fa-plus" aria-hidden="true"></i><span class="text">{T.uebersicht.neu}</span>
    </button>
    <span class="wahl modus" role="group" aria-label={T.darstellung.farbschema}>
      <button class="taste" class:an={!anzeige.dunkel} title={T.darstellung.schemata.hell} aria-label={T.darstellung.schemata.hell}
        aria-pressed={!anzeige.dunkel} onclick={() => modus(false)}><i class="fa-solid fa-sun"></i></button>
      <button class="taste" class:an={anzeige.dunkel} title={T.darstellung.schemata.dunkel} aria-label={T.darstellung.schemata.dunkel}
        aria-pressed={anzeige.dunkel} onclick={() => modus(true)}><i class="fa-solid fa-moon"></i></button>
    </span>
  </header>
  {#if sucheOffen}
    <div class="suchzeile kt-nicht-drucken" role="search">
      <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
      <input bind:this={zeilenFeld} use:tastatur={'suche'} type="search" placeholder={T.uebersicht.sucheIn(bestand.dokumente.length)}
        aria-label={T.uebersicht.sucheIn(bestand.dokumente.length)} bind:value={suche} onkeydown={(e) => e.key === 'Escape' && sucheSchliessen()} />
      <button class="kt-symbolknopf" title={T.uebersicht.sucheZu} aria-label={T.uebersicht.sucheZu} onclick={sucheSchliessen}>
        <i class="fa-solid fa-xmark" aria-hidden="true"></i>
      </button>
    </div>
  {/if}

  {#if neuOffen}
    <NeuMenue anker={neuAnker} {papierName} mitschrift={!telefon} onwahl={neuWaehlen} onschliessen={() => (neuOffen = false)} />
  {/if}

  <div class="huelle">
  <div class="arbeit">
    <aside class="regal" aria-label={T.uebersicht.titel}>
      <div class="gruppe">{T.uebersicht.gruppen.schnell}</div>
      {#each SCHNELL as s (s.id)}
        <button class="eintrag" class:an={!offen && filter === s.id && !suche.trim()} onclick={() => filterWaehlen(s.id)}>
          <i class={s.symbol} aria-hidden="true"></i><span>{filterName(s.id)}</span>
          {#if s.id === 'favoriten'}<span class="zahl">{bestand.dokumente.filter(istFavorit).length}</span>{/if}
          {#if s.id === 'ohne'}<span class="zahl">{bestand.dokumente.filter((d) => !d.mappe).length}</span>{/if}
        </button>
      {/each}
      <div class="gruppe">{T.uebersicht.gruppen.arten}</div>
      {#each ARTEN as a (a.id)}
        <button class="eintrag" class:an={!offen && filter === a.id && !suche.trim()} onclick={() => filterWaehlen(a.id)}>
          <i class="{ART_SYMBOL[a.art]} {artKlasse(a.art)}" aria-hidden="true"></i><span>{filterName(a.id)}</span><span class="zahl">{zahlArt(a.art)}</span>
        </button>
      {/each}
      {#each bretter as b (b.name)}
        <div class="gruppe">{b.name}</div>
        {#each b.mappen as m (m.pfad)}
          <a class="eintrag" class:an={offen?.pfad === m.pfad} href={uebersichtAdresse(m.pfad)} onclick={(e) => mappeOeffnen(e, m.pfad)}>
            {@render punkt(m)}<span>{m.titel}</span><span class="zahl">{m.anzahl}</span>
          </a>
        {/each}
      {/each}
      {#if archiv.length}
        <div class="gruppe">{T.uebersicht.gruppen.archiv}</div>
        {#each archiv as m (m.pfad)}
          <a class="eintrag" class:an={offen?.pfad === m.pfad} href={uebersichtAdresse(m.pfad)} onclick={(e) => mappeOeffnen(e, m.pfad)}>
            <i class="fa-solid fa-box-archive" aria-hidden="true"></i><span>{m.titel}</span><span class="zahl">{m.anzahl}</span>
          </a>
        {/each}
      {/if}
    </aside>

    <nav class="reihe" aria-label={T.uebersicht.titel}>
      {#each [...SCHNELL.slice(0, 2), ...ARTEN] as s (s.id)}
        <button class="eintrag" class:an={!offen && filter === s.id && !suche.trim()} onclick={() => filterWaehlen(s.id)}>
          <i class={'symbol' in s ? s.symbol : `${ART_SYMBOL[s.art]} ${artKlasse(s.art)}`} aria-hidden="true"></i><span>{filterName(s.id)}</span>
        </button>
      {/each}
      {#each mappen.filter((m) => !m.u.archiv) as m (m.pfad)}
        <a class="eintrag" class:an={offen?.pfad === m.pfad} href={uebersichtAdresse(m.pfad)} onclick={(e) => mappeOeffnen(e, m.pfad)}>{@render punkt(m)}<span>{m.titel}</span></a>
      {/each}
    </nav>

    <div class="inhalt" id="inhalt" tabindex="-1">
      {#if mappe && !offen}
        <p class="hinweis">{T.uebersicht.leer}</p>
      {:else if offen}
        <div class="mappenkopf" style:--c={farbWert(offen.u.farbe)}>
          <div class="klein-umschlag"><Umschlag umschlag={offen.u} name={offen.titel} ohneEtikett /></div>
          <div class="kopftext">
            <h2>{offen.titel}</h2>
            <div class="angaben">
              <span><i class={ZWECK_SYMBOL[offen.u.zweck]} aria-hidden="true"></i> {T.uebersicht.zwecke[offen.u.zweck]}</span>
              {#each offen.u.etikett as e, i (i)}<span>{e}</span>{/each}
              <span>{T.uebersicht.anzahl(offen.anzahl)}</span>
              {#if offen.u.archiv}<span><i class="fa-solid fa-box-archive" aria-hidden="true"></i> {T.uebersicht.imArchiv}</span>{/if}
            </div>
          </div>
          <div class="knoepfe">
            <button class="taste" onclick={() => (gestalten = { mappe: offen })}><i class="fa-solid fa-palette" aria-hidden="true"></i>{T.uebersicht.gestalten}</button>
            {#if !telefon}
              <button class="taste haupt" onclick={neueMitschrift}>
                <i class="fa-solid fa-signature" aria-hidden="true"></i>{T.uebersicht.neueMitschrift}<span class="text leiser">{papierName}</span>
              </button>
            {/if}
            <button class="taste" title={T.uebersicht.scannen} aria-label={T.uebersicht.scannen} onclick={scannen}><i class="fa-solid fa-camera" aria-hidden="true"></i><span class="text">{T.uebersicht.scannen}</span></button>
            <button class="taste" title={T.uebersicht.dokument} aria-label={T.uebersicht.dokument} onclick={neuesDokument}><i class="fa-regular fa-file-lines" aria-hidden="true"></i><span class="text">{T.uebersicht.dokument}</span></button>
          </div>
        </div>
        {#if offen.register.length}
          <div class="register" role="tablist" style:--c={farbWert(offen.u.farbe)}>
            <button role="tab" class:an={register === null} aria-selected={register === null} onclick={() => (register = null)}>
              {T.uebersicht.alle}<small>{offen.anzahl}</small>
            </button>
            {#each offen.register as r (r.id)}
              <button role="tab" class:an={register === r.titel} aria-selected={register === r.titel} onclick={() => (register = r.titel)}>
                {r.titel}<small>{bestand.dokumente.filter((d) => d.mappe === offen.pfad && d.register === r.titel).length}</small>
              </button>
            {/each}
          </div>
        {/if}
        {@render dokumente(gezeigt)}
      {:else}
        {#if filter === 'zuletzt' && !suche.trim()}
          {#each bretter as b, i (b.name)}
            <div class="abschnitt">
              <h2>{b.name}</h2>
              <span class="angabe">{T.uebersicht.regalAngabe(b.mappen.length, b.mappen.reduce((s, m) => s + m.anzahl, 0))}</span>
              {#if b.eigen}
                <button class="taste leise" title={T.uebersicht.regalInsArchivTitel(b.name)} aria-label={b.schule ? T.uebersicht.schuljahrAbschliessen : T.uebersicht.regalInsArchiv} onclick={() => void brettArchivieren(b.name)}>
                  <i class="fa-solid fa-box-archive" aria-hidden="true"></i><span class="text">{b.schule ? T.uebersicht.schuljahrAbschliessen : T.uebersicht.regalInsArchiv}</span>
                </button>
              {/if}
            </div>
            <div class="mappen">
              {#each b.mappen as m (m.pfad)}
                <a class="mappe" href={uebersichtAdresse(m.pfad)} onclick={(e) => mappeOeffnen(e, m.pfad)} title={m.titel}>
                  <Umschlag umschlag={m.u} name={m.titel} />
                  <span class="unter"><span><i class="fa-regular fa-file" aria-hidden="true"></i> {m.anzahl}</span><span>{m.zuletzt ? wannKurz(m.zuletzt) : ''}</span></span>
                </a>
              {/each}
              {#if i === 0}{@render neueMappeKachel()}{/if}
            </div>
          {:else}
            <div class="mappen">{@render neueMappeKachel()}</div>
          {/each}
          {#if kalenderReihe.length}
            <div class="abschnitt"><h2>{T.uebersicht.filter.kalender}</h2><span class="angabe">{T.uebersicht.kalenderAnzahl(kalenderReihe.length)}</span></div>
            {#if kalenderHier.length}
              <div class="umzug" role="note">
                <i class="fa-solid fa-calendar-days" aria-hidden="true"></i>
                <span><b>{T.kalender.umzug.hinweis(kalenderHier.length)}</b> {T.kalender.umzug.erklaerung}</span>
                <button class="kt-knopf" onclick={() => void kalenderBereich.umziehen(kalenderHier)}>{T.kalender.umzug.oeffnen}</button>
              </div>
            {/if}
            <div class="mappen">
              {#each kalenderReihe as k (k.jahr)}
                {@const name = T.kalender.ordnerName(jahrName(k.angaben))}
                <a class="mappe" href={k.ordner ? seitenAdresse(k.ordner) : uebersichtAdresse()} title={name} onclick={(e) => kalenderOeffnen(e, k.jahr)}>
                  <KalenderBuch angaben={k.angaben} />
                  <span class="unter"><span>{name}</span><span></span></span>
                </a>
              {/each}
            </div>
          {/if}
          {#if archiv.length}
            <!-- Archivierte Mappen bleiben erreichbar, auch wo das Regal fehlt (schmal). -->
            <div class="abschnitt"><h2>{T.uebersicht.gruppen.archiv}</h2><span class="angabe">{T.uebersicht.regalAngabe(archiv.length, archiv.reduce((s, m) => s + m.anzahl, 0))}</span></div>
            <div class="archiv">
              {#each archiv as m (m.pfad)}
                <a class="eintrag" href={uebersichtAdresse(m.pfad)} onclick={(e) => mappeOeffnen(e, m.pfad)}>
                  <i class="fa-solid fa-box-archive" aria-hidden="true"></i>{@render punkt(m)}<span>{m.titel}</span><span class="zahl">{m.anzahl}</span>
                </a>
              {/each}
            </div>
          {/if}
        {/if}
        <div class="abschnitt">
          <h2>{suche.trim() ? T.uebersicht.suche : filter === 'zuletzt' ? T.uebersicht.zuletztBearbeitet : filterName(filter)}</h2>
          <span class="angabe">{filter === 'zuletzt' && !suche.trim() ? T.uebersicht.ueberAlle : T.uebersicht.anzahl(liste.length)}</span>
        </div>
        {@render dokumente(gezeigt)}
        {#if darstellung.form === 'kacheln' && liste.length > gezeigt.length}
          <div class="abschnitt">
            <button class="taste leise" onclick={() => (darstellung.form = 'liste')}><i class="fa-solid fa-list" aria-hidden="true"></i>{T.uebersicht.alleAlsListe(liste.length)}</button>
          </div>
        {/if}
      {/if}
    </div>
  </div>
  </div>
</div>

{#if gestalten}
  <MappeGestalten mappe={gestalten.mappe} umschlag={gestalten.mappe ? umschlaege.von(gestalten.mappe.pfad) : undefined}
    bretter={bretter.filter((x) => x.eigen).map((x) => x.name)} onschliessen={() => (gestalten = null)} />
{/if}

<style>
  /* Maße und Flächen nach Entwurf Übersicht 01; der Tisch liegt zwischen Leiste und Hover. */
  .fenster {
    --tisch: color-mix(in srgb, var(--kt-flaeche-leiste) 55%, var(--kt-flaeche-hover));
    flex: 1; min-height: 0; min-width: 0; display: flex; flex-direction: column; background: var(--kt-flaeche-inhalt);
    container: uebersicht / inline-size;
  }
  .luecke { flex: 1; }
  .taste {
    height: max(34px, var(--kt-tippziel)); min-width: max(34px, var(--kt-tippziel)); padding: 0 10px; border: 0; border-radius: 4px;
    display: inline-flex; align-items: center; justify-content: center; gap: 7px; white-space: nowrap; background: none; color: var(--kt-text); font: inherit; flex: none;
  }
  .taste:hover, .taste:focus-visible { background: var(--kt-flaeche-hover); outline: none; }
  .taste.leise { color: var(--kt-text-gedimmt); }
  .taste.haupt { background: var(--kt-akzent); color: var(--kt-akzent-text); font-weight: 500; }
  .taste.haupt:hover, .taste.haupt:focus-visible { background: color-mix(in srgb, var(--kt-akzent) 88%, #000); }
  .leiser { opacity: 0.8; font-weight: 400; }
  .wahl { display: inline-flex; background: var(--kt-flaeche-hover); border-radius: 5px; padding: 3px; gap: 2px; flex: none; }
  .wahl .taste { height: max(30px, var(--kt-tippziel)); min-width: max(30px, var(--kt-tippziel)); color: var(--kt-text-gedimmt); padding: 0 9px; }
  .wahl .taste.an { background: var(--kt-flaeche-inhalt); color: var(--kt-text); font-weight: 500; }
  .trenn { width: 1px; height: 22px; background: var(--kt-linie); margin: 0 4px; flex: none; }

  .kopf { min-height: 54px; flex: none; display: flex; align-items: center; gap: 6px; padding: 0 12px; border-bottom: 1px solid var(--kt-linie); min-width: 0; }
  .leiste { flex: none; }
  .start { font-weight: 500; }
  .start i { color: var(--kt-akzent); }
  .pfad { display: flex; align-items: center; gap: 4px; min-width: 0; overflow: hidden; white-space: nowrap; }
  .stufe {
    margin: 0; padding: 0 6px; height: 30px; border-radius: 4px; display: inline-flex; align-items: center; gap: 7px; min-width: 0;
    color: var(--kt-text-gedimmt); font-size: 1em; font-weight: 400; text-decoration: none; flex: 0 1 auto;
  }
  .stufe { overflow: hidden; }
  .stufe > i { flex: none; }
  .stufe span { overflow: hidden; text-overflow: ellipsis; }
  a.stufe:hover, a.stufe:focus-visible { background: var(--kt-flaeche-hover); outline: none; }
  .stufe.jetzt { color: var(--kt-text); font-weight: 600; font-size: 1.05em; }
  .trenner { color: var(--kt-text-gedimmt); font-size: 0.7em; flex: none; }
  .netz { display: inline-flex; align-items: center; gap: 6px; flex: none; }
  .netz:empty { display: none; }
  .suche {
    display: flex; align-items: center; gap: 8px; background: var(--kt-flaeche-hover); border-radius: 5px; padding: 0 10px;
    height: max(34px, var(--kt-tippziel)); width: 330px; min-width: 0; flex: 0 1 330px; color: var(--kt-text-gedimmt);
  }
  .suche input { border: 0; background: none; outline: none; flex: 1; min-width: 0; color: var(--kt-text); font: inherit; }
  .kuerzel { flex: none; }
  .suche-knopf { display: none; flex: none; }
  .suche-knopf.an { background: var(--kt-flaeche-aktiv); color: var(--kt-text); }
  .suchzeile {
    display: none; align-items: center; gap: 8px; flex: none; padding: 6px 8px 6px 14px; border-bottom: 1px solid var(--kt-linie);
    color: var(--kt-text-gedimmt); background: var(--kt-flaeche-inhalt);
  }
  .suchzeile input {
    flex: 1; min-width: 0; height: max(36px, var(--kt-tippziel)); border: 0; border-radius: 5px; padding: 0 10px;
    background: var(--kt-flaeche-hover); color: var(--kt-text); font: inherit; outline: none;
  }

  .huelle { flex: 1; min-height: 0; display: flex; flex-direction: column; }
  .arbeit { flex: 1; min-height: 0; display: grid; grid-template-columns: 236px minmax(0, 1fr); }

  .regal { background: var(--kt-flaeche-leiste); border-right: 1px solid var(--kt-linie); padding: 10px 10px 20px; overflow-y: auto; display: flex; flex-direction: column; gap: 1px; min-height: 0; }
  .gruppe { font-size: 0.8em; font-weight: 600; color: var(--kt-text-gedimmt); padding: 14px 8px 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: none; }
  .gruppe:first-child { padding-top: 4px; }
  .eintrag {
    display: flex; align-items: center; gap: 10px; padding: 6px 8px; border: 0; border-radius: 4px; width: 100%; flex: none;
    text-align: left; min-height: max(32px, var(--kt-tippziel)); background: transparent; color: var(--kt-text); text-decoration: none; font: inherit;
  }
  .eintrag:hover, .eintrag:focus-visible { background: var(--kt-flaeche-hover); outline: none; }
  .eintrag.an { background: var(--kt-flaeche-aktiv); font-weight: 500; }
  .eintrag > i { width: 18px; text-align: center; color: var(--kt-text-gedimmt); flex: none; }
  .eintrag > span:not(.zahl):not(.punkt) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
  .zahl { margin-left: auto; font-size: 0.82em; color: var(--kt-text-gedimmt); font-variant-numeric: tabular-nums; padding-left: 6px; }
  .punkt { width: 12px; height: 12px; border-radius: 3px; margin: 0 3px; flex: none; display: inline-block; }

  .reihe { display: none; }

  .inhalt { overflow-y: auto; background: var(--tisch); padding: 18px 22px 40px; min-width: 0; min-height: 0; }
  .abschnitt { display: flex; align-items: baseline; gap: 10px; margin: 22px 0 10px; flex-wrap: wrap; }
  .abschnitt:first-child { margin-top: 0; }
  .abschnitt h2 { font-size: 1.05em; font-weight: 600; margin: 0; }
  .umzug { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin: 0 0 12px; padding: 8px 10px; border-radius: 4px; background: var(--kt-flaeche-hover); }
  .umzug span { flex: 1 1 16em; min-width: 0; }
  .umzug .kt-knopf { flex: none; }
  .abschnitt .angabe { color: var(--kt-text-gedimmt); font-size: 0.9em; }
  .abschnitt .taste { margin-left: auto; align-self: center; }
  .hinweis { color: var(--kt-text-gedimmt); }

  .mappen { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 16px; }
  .mappe { position: relative; display: flex; flex-direction: column; gap: 7px; text-align: left; padding: 0; border: 0; background: none; color: inherit; text-decoration: none; font: inherit; min-width: 0; }
  .mappe:hover :global(:is(.umschlag, .buch)), .mappe:focus-visible :global(:is(.umschlag, .buch)) { transform: translateY(-2px); }
  .leer-umschlag.buch { aspect-ratio: 148 / 210; }
  .mappe:focus-visible { outline: none; }
  .unter { display: flex; justify-content: space-between; gap: 6px; font-size: 0.86em; color: var(--kt-text-gedimmt); padding: 0 2px; white-space: nowrap; }
  .unter span { overflow: hidden; text-overflow: ellipsis; }
  .unter.platzhalter { min-height: 1.3em; }
  .leer-umschlag {
    aspect-ratio: 210 / 260; border-radius: 3px 6px 6px 3px; background: var(--kt-flaeche-hover); display: flex; align-items: center;
    justify-content: center; flex-direction: column; gap: 8px; color: var(--kt-text-gedimmt);
  }
  .leer-umschlag i { font-size: 1.4em; }
  .mappe.neu:hover .leer-umschlag, .mappe.neu:focus-visible .leer-umschlag { background: var(--kt-flaeche-aktiv); color: var(--kt-text); }

  .archiv { display: flex; gap: 10px; flex-wrap: wrap; }
  .archiv .eintrag { width: auto; background: var(--kt-flaeche-inhalt); }
  .karten { display: grid; grid-template-columns: repeat(auto-fill, minmax(156px, 1fr)); gap: 14px; }

  .liste { background: var(--kt-flaeche-inhalt); border-radius: 5px; }
  .zeile {
    display: grid; grid-template-columns: 28px minmax(180px, 2fr) minmax(130px, 1fr) 110px 120px 70px 30px; align-items: center; gap: 10px;
    padding: 0 12px; min-height: 40px; border-bottom: 1px solid var(--kt-linie); color: inherit; text-decoration: none;
  }
  .zeile:last-child { border-bottom: 0; }
  .kopfzeile { min-height: 34px; font-size: 0.82em; font-weight: 600; color: var(--kt-text-gedimmt); background: var(--kt-flaeche-leiste); position: sticky; top: -18px; z-index: 1; border-radius: 5px 5px 0 0; }
  a.zeile:hover, a.zeile:focus-visible { background: var(--kt-flaeche-hover); outline: none; }
  .zeile > i:first-child { text-align: center; }
  .name { font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .klein { color: var(--kt-text-gedimmt); font-size: 0.9em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: flex; align-items: center; gap: 7px; }
  .klein .punkt { width: 10px; height: 10px; margin: 0; }
  .zahlen { text-align: right; font-variant-numeric: tabular-nums; color: var(--kt-text-gedimmt); font-size: 0.9em; }
  .stern { color: var(--kt-text-gedimmt); text-align: center; }
  .stern.an { color: #e2a21e; }
  .zeitgruppe { font-size: 0.8em; font-weight: 600; color: var(--kt-text-gedimmt); padding: 10px 12px 6px; background: var(--kt-flaeche-leiste); border-bottom: 1px solid var(--kt-linie); }

  .mappenkopf { display: flex; gap: 18px; align-items: flex-end; margin-bottom: 14px; }
  .klein-umschlag { width: 96px; flex: none; }
  .klein-umschlag :global(.symbol) { font-size: 1.8em; }
  .kopftext { min-width: 0; }
  .kopftext h2 { margin: 0 0 4px; font-size: 1.5em; font-weight: 600; overflow-wrap: anywhere; }
  .angaben { color: var(--kt-text-gedimmt); display: flex; gap: 14px; flex-wrap: wrap; }
  .knoepfe { margin-left: auto; display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
  .register { display: flex; gap: 4px; border-bottom: 2px solid var(--c); margin-bottom: 16px; flex-wrap: wrap; }
  .register button {
    min-height: max(34px, var(--kt-tippziel)); padding: 0 14px; border: 0; border-radius: 5px 5px 0 0; background: var(--kt-flaeche-hover);
    color: var(--kt-text-gedimmt); display: inline-flex; gap: 8px; align-items: center; font: inherit;
  }
  .register button.an { background: var(--c); color: #fff; font-weight: 500; }
  .register small { opacity: 0.8; font-variant-numeric: tabular-nums; }

  /* Mit Maus und Trackpad so dicht wie im Entwurf; mit dem Finger behalten Tasten und Einträge ihr Tippmaß. */
  @media (pointer: fine) {
    .taste { height: 34px; min-width: 34px; }
    .wahl .taste { height: 30px; min-width: 30px; }
    .suche { height: 34px; }
    .eintrag { min-height: 32px; }
    .register button { min-height: 34px; }
  }
  /* Mit dem Finger reicht das Tippziel über den Rand der Gruppe; gezeichnet bleibt die kleinere Fläche. */
  @media (pointer: coarse) {
    .wahl { padding-block: 0; }
    .wahl .taste { border-block: 3px solid transparent; background-clip: padding-box; }
  }
  /* Wird der Kopf eng, weichen erst das Kürzel, dann die Wörter neben den Symbolen; die Suche schrumpft auf ihr Symbol. */
  @container uebersicht (max-width: 64rem) {
    .kuerzel { display: none; }
    .suche { flex-basis: 220px; }
  }
  /* iPad mini hochkant und schmaler: Regal wird zur Zeile über dem Inhalt, die Liste verliert die Nebenspalten. */
  @container uebersicht (max-width: 50rem) {
    .text, .kurz, .mitte { display: none; }
    .suche { display: none; }
    .suche-knopf { display: inline-flex; }
    .suchzeile { display: flex; }
    .arbeit { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); }
    .regal { display: none; }
    .reihe { display: flex; gap: 6px; overflow-x: auto; padding: 8px 12px; border-bottom: 1px solid var(--kt-linie); background: var(--kt-flaeche-leiste); }
    .reihe .eintrag { width: auto; flex: none; background: var(--kt-flaeche-inhalt); }
    .reihe .eintrag.an { background: var(--kt-flaeche-aktiv); }
    .inhalt { padding: 14px 14px 30px; }
    .mappen { grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 12px; }
    .karten { grid-template-columns: repeat(auto-fill, minmax(124px, 1fr)); gap: 8px; }
    .zeile { grid-template-columns: 26px minmax(0, 1fr) 96px 30px; }
    .zeile .breit { display: none; }
    .mappenkopf { flex-wrap: wrap; }
    .knoepfe { margin-left: 0; justify-content: flex-start; width: 100%; }
  }
  /* Telefon: Hell und Dunkel stehen in der Seitenleiste unter Darstellung; der Kopf behält Platz für den Titel. */
  @container uebersicht (max-width: 32rem) {
    .modus, .trenn { display: none; }
    .kopf { gap: 4px; padding: 0 8px; }
  }
</style>
