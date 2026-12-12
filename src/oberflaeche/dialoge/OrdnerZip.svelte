<!--
  Ordner als ZIP: beginnt beim Öffnen. Der Kern stellt zusammen, was mitgeht (`kern/exportumfang.ts`), der
  Ablauf liest es über die Ablage und packt es (`export/ordnerzip.ts`); das gilt für jeden Speicherort, ohne Netz mit
  dem, was im Gerät liegt. Fortschritt mit Anzahl und Größe, Abbrechen beendet und schließt. Danach Größe, was sich nicht
  lesen ließ und welche Dateien, auf die Seiten zeigen, mit Grund draußen bleiben (je mit "Alle zeigen"), und die
  Ausgabe wie beim PDF (App: Speicherdialog; Browser: Herunterladen; iPad und iPhone: Teilen in einem eigenen Schritt,
  weil Teilen eine frische Geste braucht). Lässt sich keine Datei lesen, gibt es kein ZIP, sondern einen Satz mit dem
  Grund und darunter die Dateien.
-->
<script lang="ts">
  import { onDestroy, onMount, untrack } from 'svelte';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { dokumente } from '../../kern/dokument.svelte';
  import type { FehlendeDatei, ZipStand } from '../../export/ordnerzip';
  import type { AusgelasseneDatei } from '../../kern/exportumfang';
  import { T } from '../../texte/huelle';
  import { KERN_TEXTE } from '../../texte/kern';
  import { groesseText } from '../../texte/editor-medien';
  import Dialog from '../bausteine/Dialog.svelte';
  import { dateiAusgeben, speichernMitDialog, teilen, teilenAngeboten } from '../dienste/ausgabe';
  import { alsDateiname } from '../logik/exportname';
  import { fehlerText } from '../logik/fehler';
  import { dialogSchliessen } from '../zustand/dialoge.svelte';
  import { melden } from '../zustand/meldungen.svelte';

  let { id }: { id: string | null } = $props();

  /** Bis so viele Dateien stehen in einer Liste gleich da; "Alle zeigen" öffnet den Rest. */
  const LISTE_SICHTBAR = 4;

  /** Eine Zeile einer Dateiliste: Pfad und, falls es einen gibt, der Grund darunter. */
  interface Zeile {
    pfad: string;
    grund?: string;
  }

  interface Fertig {
    /** Das ZIP; null, wenn sich keine Datei lesen ließ. */
    datei: File | null;
    dateien: number;
    fehlend: FehlendeDatei[];
  }

  const mitDialog = speichernMitDialog();
  const steuerung = new AbortController();

  let name = $state('');
  let stand = $state<ZipStand | null>(null);
  let laeuft = $state(true);
  let fertig = $state.raw<Fertig | null>(null);
  let leer = $state(false);
  let fehler = $state<string | null>(null);
  let ungespeichert = $state(false);
  let ausgelassen = $state.raw<AusgelasseneDatei[]>([]);
  /** Listen, die ganz offen stehen ("fehlend", "draussen"). */
  let offeneListen = $state<string[]>([]);

  const teilenMoeglich = $derived(!!fertig?.datei && teilenAngeboten(fertig.datei));
  const fehlendZeilen = $derived<Zeile[]>((fertig?.fehlend ?? []).map((f) => ({ pfad: f.datei.imZip })));
  const draussenZeilen = $derived<Zeile[]>(ausgelassen.map((a) => ({ pfad: a.pfad, grund: T.ordnerZip.gruende[a.grund] })));

  function listeUmschalten(art: string): void {
    offeneListen = offeneListen.includes(art) ? offeneListen.filter((a) => a !== art) : [...offeneListen, art];
  }

  async function packen(ziel: string | null): Promise<void> {
    const signal = steuerung.signal;
    try {
      // Was automatisch gespeichert wird, kommt mit dem neuesten Stand ins ZIP; sonst gilt der gespeicherte.
      await dokumente.sichernWennAutomatisch();
      const bereich = arbeitsbereich.zustand.bereich;
      const umfang = await arbeitsbereich.exportUmfang(ziel);
      if (signal.aborted) return;
      if (!umfang.ok || !bereich) {
        fehler = umfang.ok ? T.ordnerZip.fehler : fehlerText(umfang.fehler, 'lesen');
        return;
      }
      name = umfang.wert.name;
      ausgelassen = umfang.wert.ausgelassen;
      const offen = dokumente.zustand.aktuell?.pfad;
      ungespeichert = dokumente.hatUngespeichertes() && umfang.wert.dateien.some((d) => d.pfad === offen);
      if (umfang.wert.dateien.length === 0) {
        leer = true;
        return;
      }
      const { ordnerZipErstellen } = await import('../../export/ordnerzip');
      const r = await ordnerZipErstellen(bereich, umfang.wert, { signal, fortschritt: (s) => (stand = s) });
      const datei = r.zip ? new File([r.zip], `${alsDateiname(umfang.wert.name, KERN_TEXTE.ohneTitel)}.zip`, { type: 'application/zip' }) : null;
      fertig = { datei, dateien: r.dateien, fehlend: r.fehlend };
    } catch (e) {
      if (signal.aborted || (e instanceof DOMException && e.name === 'AbortError')) return;
      fehler = e instanceof Error && e.name === 'ZipZuGross' ? T.ordnerZip.zuGross : T.ordnerZip.fehler;
    } finally {
      laeuft = false;
    }
  }

  onMount(() => {
    void packen(untrack(() => id));
  });

  /** Abbrechen und Schließen während des Packens beenden es; das halbe ZIP wird verworfen. */
  function schliessen(): void {
    if (laeuft) {
      steuerung.abort();
      melden(T.ordnerZip.abgebrochen, 'info');
    }
    dialogSchliessen();
  }

  onDestroy(() => steuerung.abort());

  function speichern(): void {
    if (fertig?.datei) void dateiAusgeben(fertig.datei, T.ordnerZip.speichernTitel);
  }

  function teilenJetzt(): void {
    if (fertig?.datei) void teilen(fertig.datei);
  }
</script>

{#snippet liste(art: string, satz: string, zeilen: Zeile[])}
  {#if zeilen.length}
    {@const offen = offeneListen.includes(art)}
    <div class="liste" data-liste={art}>
      <p class="hinweis">{satz}</p>
      <ul>
        {#each offen ? zeilen : zeilen.slice(0, LISTE_SICHTBAR) as z (z.pfad)}
          <li><span class="kt-gedimmt">{z.pfad}</span>{#if z.grund}<span class="grund kt-gedimmt">{z.grund}</span>{/if}</li>
        {/each}
      </ul>
      {#if zeilen.length > LISTE_SICHTBAR}
        <button class="kt-knopf flach mehr" aria-expanded={offen} onclick={() => listeUmschalten(art)}>
          {offen ? T.ordnerZip.wenigerZeigen : T.ordnerZip.alleZeigen(zeilen.length)}
        </button>
      {/if}
    </div>
  {/if}
{/snippet}

<Dialog titel={T.ordnerZip.titel} onschliessen={schliessen}>
  <div class="inhalt" aria-live="polite">
    {#if name}<p class="name"><i class="fa-regular fa-folder" aria-hidden="true"></i>{name}</p>{/if}
    {#if laeuft}
      <p class="stand">
        <i class="fa-solid fa-circle-notch fa-spin" aria-hidden="true"></i>{stand ? T.ordnerZip.packen(stand.fertig, stand.gesamt, groesseText(stand.bytes)) : T.ordnerZip.sammeln}
      </p>
    {:else if fehler}
      <p class="fehler">{fehler}</p>
    {:else if leer}
      <p class="kt-gedimmt">{T.ordnerZip.leer}</p>
    {:else if fertig && !fertig.datei}
      {@render liste('fehlend', fertig.fehlend.every((f) => f.ohneNetz) ? T.ordnerZip.nichtsOhneNetz : T.ordnerZip.nichtsLesbar, fehlendZeilen)}
    {:else if fertig?.datei}
      <p class="stand">
        <i class="fa-solid fa-file-zipper" aria-hidden="true"></i>{T.ordnerZip.fertig(fertig.dateien, groesseText(fertig.datei.size))}
      </p>
      <p class="datei kt-gedimmt">{fertig.datei.name}</p>
      {@render liste('fehlend', T.ordnerZip.fehlend(fehlendZeilen.length), fehlendZeilen)}
    {/if}
    {#if !laeuft && !fehler}{@render liste('draussen', T.ordnerZip.draussen(draussenZeilen.length), draussenZeilen)}{/if}
    {#if ungespeichert && !fehler}<p class="hinweis">{T.ordnerZip.ungespeichert}</p>{/if}
  </div>

  {#snippet fuss()}
    {#if laeuft}
      <button class="kt-knopf aktion" onclick={schliessen}>{T.dialog.abbrechen}</button>
    {:else}
      <button class="kt-knopf aktion" onclick={schliessen}>{T.dialog.schliessen}</button>
      {#if fertig?.datei}
        {#if teilenMoeglich}
          <button class="kt-knopf aktion" onclick={speichern}><i class="fa-solid fa-download" aria-hidden="true"></i>{T.ausgabe.herunterladen}</button>
          <button class="kt-knopf primaer aktion" onclick={teilenJetzt}><i class="fa-solid fa-arrow-up-from-bracket" aria-hidden="true"></i>{T.ausgabe.teilen}</button>
        {:else}
          <button class="kt-knopf primaer aktion" onclick={speichern}><i class="fa-solid fa-download" aria-hidden="true"></i>{mitDialog ? T.ausgabe.speichern : T.ausgabe.herunterladen}</button>
        {/if}
      {/if}
    {/if}
  {/snippet}
</Dialog>

<style>
  .inhalt {
    display: flex;
    flex-direction: column;
    gap: var(--kt-abstand-3);
    min-width: 0;
  }
  .name, .stand {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    margin: 0;
    overflow-wrap: anywhere;
  }
  .stand {
    font-weight: 600;
  }
  .datei, .hinweis, .fehler {
    margin: 0;
    font-size: 0.9rem;
    overflow-wrap: anywhere;
  }
  .datei {
    margin-top: calc(-1 * var(--kt-abstand-2));
  }
  .hinweis {
    color: var(--kt-warnung);
  }
  .fehler {
    color: var(--kt-gefahr);
    white-space: pre-line;
  }
  .liste {
    display: flex;
    flex-direction: column;
    gap: var(--kt-abstand-1);
    font-size: 0.875rem;
  }
  .liste ul {
    display: flex;
    flex-direction: column;
    gap: var(--kt-abstand-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .liste li {
    display: flex;
    flex-direction: column;
    overflow-wrap: anywhere;
  }
  .liste .grund {
    font-size: 0.8rem;
  }
  .liste .mehr {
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
</style>
