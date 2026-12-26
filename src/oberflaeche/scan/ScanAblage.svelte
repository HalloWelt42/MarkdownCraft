<!--
  Ablageordner einer Scanmappe einrichten (Stufe C, Entwurf Scanner 01): Ordner im Bereich wählen (oder den
  vorgeschlagenen "Scans/Eingang" neu anlegen), dazu zwei Schalter: neue Dateien von selbst übernehmen und übernommene
  in den Unterordner "Erledigt" verschieben. Darunter steht, wie viele Dateien gerade warten; "Übernehmen" speichert und
  nimmt sie gleich. "Ordner lösen" nimmt nur die Angabe aus der Mappe, die Dateien im Ordner bleiben, wie sie sind.
-->
<script lang="ts">
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { SCAN_ORDNER, verbinden } from '../../kern/pfade';
  import { istHandschriftKnoten } from '../../kern/seitenbaum';
  import { tastatur } from '../../kern/tastaturart';
  import { ablageErlaubt, type AblageWahl } from '../../scan/ablage';
  import { T } from '../../texte/huelle';
  import Dialog from '../bausteine/Dialog.svelte';
  import Pfad from '../bausteine/Pfad.svelte';
  import Schalter from '../bausteine/Schalter.svelte';
  import { fehlerText } from '../logik/fehler';
  import { flach, knotenAnzeige } from '../logik/baum';
  import { bewertung } from '../logik/palette';
  import { melden } from '../zustand/meldungen.svelte';
  import { ablageAnsehen, ablageSetzen, ablageUebernehmen } from './ablage.svelte';

  interface Props {
    /** Ordner der Mappe. */
    pfad: string;
    wahl: AblageWahl | null;
    onschliessen: () => void;
  }

  let { pfad, wahl, onschliessen }: Props = $props();

  const A = T.scan.ablage;
  const vorschlag = verbinden(SCAN_ORDNER, A.eingang);

  // Startwerte aus der Mappe; danach gehört der Stand dem Dialog, bis er speichert.
  const start = (() => wahl)();
  let ordner = $state<string | null>(start?.ordner ?? null);
  let automatisch = $state(start?.automatisch ?? true);
  let nachErledigt = $state(start ? start.erledigt !== null : true);
  let waehlen = $state(!start);
  let filter = $state('');
  let laeuft = $state(false);

  const gleich = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

  const ziele = $derived(
    flach(arbeitsbereich.zustand.baum).filter(
      ({ knoten: k }) =>
        !!k.ordner && !k.heft && !k.mappe && !k.kalender && !k.malerei && !istHandschriftKnoten(k) && ablageErlaubt(pfad, k.ordner)
        && (!filter.trim() || bewertung(k.titel, [], filter) > 0),
    ),
  );
  /** Den Vorschlag "Scans/Eingang" gibt es noch nicht: Er steht oben und wird beim Speichern angelegt. */
  const vorschlagNeu = $derived(!flach(arbeitsbereich.zustand.baum).some(({ knoten: k }) => k.ordner && gleich(k.ordner, vorschlag)));

  /** Was im gewählten Ordner wartet; null: noch nicht nachgesehen oder neuer Ordner. */
  let blick = $state<{ anzahl: number; fehlt: boolean } | null>(null);
  $effect(() => {
    const o = ordner;
    void arbeitsbereich.zustand.baum;
    blick = null;
    if (!o || (vorschlagNeu && gleich(o, vorschlag))) return;
    let aus = false;
    void ablageAnsehen(neueWahl(o)).then((b) => {
      if (!aus) blick = b.ok ? { anzahl: b.dateien.length, fehlt: false } : { anzahl: 0, fehlt: b.fehlt };
    });
    return () => {
      aus = true;
    };
  });

  function neueWahl(o: string): AblageWahl {
    const bisher = start && gleich(start.ordner, o) ? start : null;
    return {
      ordner: o,
      automatisch,
      erledigt: nachErledigt ? (bisher?.erledigt ?? A.erledigtName) : null,
      // Gemerkte Namen gelten nur für denselben Ordner.
      uebernommen: bisher?.uebernommen ?? [],
    };
  }

  function ordnerWahl(o: string): void {
    ordner = o;
    waehlen = false;
    filter = '';
  }

  /** Legt den vorgeschlagenen Ordner an, wenn er gewählt ist und fehlt. false: ging nicht (ist gemeldet). */
  async function vorschlagAnlegen(): Promise<boolean> {
    if (!ordner || !vorschlagNeu || !gleich(ordner, vorschlag)) return true;
    let scans = arbeitsbereich.knoten(SCAN_ORDNER)?.id ?? null;
    if (!scans) {
      const s = await arbeitsbereich.ordnerAnlegen(null, SCAN_ORDNER);
      if (!s.ok) {
        melden(fehlerText(s.fehler, 'anlegen'), 'fehler');
        return false;
      }
      scans = arbeitsbereich.knoten(SCAN_ORDNER)?.id ?? null;
    }
    const e = await arbeitsbereich.ordnerAnlegen(scans, A.eingang);
    if (!e.ok) {
      melden(fehlerText(e.fehler, 'anlegen'), 'fehler');
      return false;
    }
    ordner = e.wert;
    return true;
  }

  async function speichern(uebernehmen: boolean): Promise<void> {
    if (!ordner || laeuft) return;
    laeuft = true;
    try {
      if (!(await vorschlagAnlegen())) return;
      const neu = neueWahl(ordner);
      if (!(await ablageSetzen(pfad, neu))) return;
      onschliessen();
      if (uebernehmen) await ablageUebernehmen(pfad, neu);
    } finally {
      laeuft = false;
    }
  }

  async function loesen(): Promise<void> {
    if (laeuft) return;
    laeuft = true;
    try {
      if (await ablageSetzen(pfad, null)) onschliessen();
    } finally {
      laeuft = false;
    }
  }
</script>

<Dialog titel={A.titel} {onschliessen} breite="schmal">
  <p class="text">{A.text}</p>

  {#if waehlen || !ordner}
    <input use:tastatur={'suche'} class="kt-eingabe filter" bind:value={filter} placeholder={A.filter} aria-label={A.filter} data-anfang="filter" />
    <ul class="ziele">
      {#if vorschlagNeu && !filter.trim()}
        <li>
          <MenueEintrag klasse={['ziel', { gewaehlt: !!ordner && gleich(ordner, vorschlag) }]} symbol="fa-solid fa-folder-plus"
            titel={A.neuerOrdner(vorschlag)} aria-pressed={!!ordner && gleich(ordner, vorschlag)} onclick={() => ordnerWahl(vorschlag)} />
        </li>
      {/if}
      {#each ziele as { knoten: k, ebene } (k.id)}
        <li>
          <MenueEintrag klasse={['ziel', { gewaehlt: !!ordner && !!k.ordner && gleich(ordner, k.ordner) }]} symbol={k.symbol ? undefined : 'fa-regular fa-folder'}
            titel={knotenAnzeige(arbeitsbereich.zustand.baum, k.id) ?? k.titel} aria-pressed={!!ordner && !!k.ordner && gleich(ordner, k.ordner)}
            style="padding-left: calc({filter.trim() ? 0 : ebene - 1}rem + var(--kt-abstand-2))" onclick={() => k.ordner && ordnerWahl(k.ordner)}>
            {#snippet vorn()}{#if k.symbol}<span class="symbol">{k.symbol}</span>{/if}{/snippet}
          </MenueEintrag>
        </li>
      {:else}
        {#if filter.trim() || !vorschlagNeu}<li class="leer">{A.keine}</li>{/if}
      {/each}
    </ul>
  {:else}
    <div class="gewaehlt">
      <i class="fa-regular fa-folder-open"></i>
      <span class="ort"><Pfad pfad={ordner} /></span>
      <button class="kt-knopf" onclick={() => (waehlen = true)}>{A.ordnerWaehlen}</button>
    </div>

    <div class="zeile">
      <span class="beschriftung">{A.automatisch}<small>{A.automatischText}</small></span>
      <Schalter an={automatisch} beschriftung={A.automatisch} onwechsel={(an) => (automatisch = an)} />
    </div>
    <div class="zeile">
      <span class="beschriftung">{A.erledigt(start?.erledigt ?? A.erledigtName)}</span>
      <Schalter an={nachErledigt} beschriftung={A.erledigt(start?.erledigt ?? A.erledigtName)} onwechsel={(an) => (nachErledigt = an)} />
    </div>

    <p class="stand" class:warnung={blick?.fehlt} aria-live="polite">
      {#if blick?.fehlt}{A.fehlt(ordner)}{:else if blick}{A.wartet(blick.anzahl)}{/if}
    </p>
  {/if}

  {#snippet fuss()}
    {#if start}<button class="kt-knopf links" disabled={laeuft} onclick={() => void loesen()}>{A.loesen}</button>{/if}
    <button class="kt-knopf" onclick={onschliessen}>{T.dialog.abbrechen}</button>
    {#if ordner && !waehlen && blick && blick.anzahl > 0}
      <button class="kt-knopf primaer" disabled={laeuft} onclick={() => void speichern(true)}>{A.jetzt(blick.anzahl)}</button>
    {:else}
      <button class="kt-knopf primaer" disabled={!ordner || laeuft || !!blick?.fehlt} onclick={() => void speichern(false)}>{A.speichern}</button>
    {/if}
  {/snippet}
</Dialog>

<style>
  .text { margin: 0 0 var(--kt-abstand-3); color: var(--kt-text-gedimmt); line-height: 1.45; }
  .filter { margin-bottom: var(--kt-abstand-2); }
  .ziele { list-style: none; margin: 0; padding: 0; max-height: 50vh; overflow-y: auto; }
  .ziele :global(.ziel) {
    gap: 0 var(--kt-abstand-2);
    min-height: max(var(--kt-zeile), var(--kt-tippziel));
    padding: 0 var(--kt-abstand-2);
    font-size: 0.9rem;
  }
  .ziele :global(.ziel.gewaehlt) { background: var(--kt-flaeche-aktiv); }
  .leer { padding: var(--kt-abstand-3) var(--kt-abstand-2); color: var(--kt-text-gedimmt); font-size: 0.9rem; }
  .gewaehlt {
    display: flex; align-items: center; gap: var(--kt-abstand-2); margin-bottom: var(--kt-abstand-3);
    padding: var(--kt-abstand-2) var(--kt-abstand-3); border-radius: 4px; background: var(--kt-flaeche-leiste);
  }
  .gewaehlt i { color: var(--kt-symbol); }
  .ort { flex: 1; min-width: 0; }
  .zeile { display: flex; align-items: center; justify-content: space-between; gap: var(--kt-abstand-3); padding: var(--kt-abstand-2) 0; }
  .beschriftung { display: flex; flex-direction: column; min-width: 0; }
  .beschriftung small { color: var(--kt-text-gedimmt); }
  .stand { margin: var(--kt-abstand-2) 0 0; min-height: 1.4em; color: var(--kt-text-gedimmt); font-variant-numeric: tabular-nums; }
  .warnung { color: var(--kt-warnung); }
  .links { margin-right: auto; }
</style>
