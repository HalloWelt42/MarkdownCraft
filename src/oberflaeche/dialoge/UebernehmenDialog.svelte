<!--
  Übernehmen an einen anderen Ort: Ziel wählen (erreichbare zentrale Speicher mit Bereich, auf dem Gerät
  als Datei bzw. in einen Ordner), Art wählen (Kopie oder Verschieben, wo das geht), darunter die Folgenvorschau mit
  allen Dateien und ihrem Ort am Ziel. Erst der Knopf übernimmt. Für das offene Dokument ("Speichern unter" in einen
  zentralen Speicher) gibt es nur den Bereich; danach geht es dort weiter.
  Fällt ein Speicher weg (kein Netz), verschwindet er aus der Wahl; nur, was jetzt geht, steht da.
-->
<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import { onMount } from 'svelte';
  import { verbinden } from '../../kern/pfade';
  import { T } from '../../texte/huelle';
  import Dialog from '../bausteine/Dialog.svelte';
  import { dialogBeantworten, dialogSchliessen, type UebernahmeQuelle } from '../zustand/dialoge.svelte';
  import { melden } from '../zustand/meldungen.svelte';
  import { speicherwahl } from '../dienste/speicherwahl.svelte';
  import { ablage, speicherRegister } from '../dienste/ablage';
  import { browserDokumente } from '../../ablage/browser-ordner';
  import { fehlerText, istAbbruch } from '../logik/fehler';
  import { offenOhneOrt, speichernInBereich } from '../start/oeffnen';
  import {
    erreichbareSpeicher,
    quellDateien,
    uebernehmen,
    verschiebenMoeglich,
    zielArten,
    type UebernahmeModus,
    type UebernahmeZiel,
    type ZielArt,
  } from '../dienste/uebernehmen';

  let { quelle }: { quelle: UebernahmeQuelle } = $props();
  const quelleJetzt = $derived(quelle);

  const spalten = $derived(speicherwahl.spalten);
  const zentrale = $derived(erreichbareSpeicher(spalten));
  const arten = $derived(quelle.art === 'offen' ? (zentrale.length > 0 ? (['zentral'] as ZielArt[]) : []) : zielArten(quelle, spalten));
  const mitArt = $derived(verschiebenMoeglich(quelle));
  const ohneOrt = offenOhneOrt();

  /** Gewähltes Ziel: ein zentraler Speicher (Kennung) oder 'datei' bzw. 'ordner' auf dem Gerät. */
  let wahl = $state<string>('');
  /** Bereich im zentralen Speicher: Kennung oder '' für einen neuen. */
  let bereichWahl = $state<string>('');
  let neuName = $state('');
  let modus = $state<UebernahmeModus>('kopie');
  let dateien = $state<string[]>([]);
  let laeuft = $state<{ fertig: number; gesamt: number } | null>(null);

  const spalte = $derived(zentrale.find((s) => s.eintrag.id === wahl));
  const bereiche = $derived(spalte?.bereiche.filter((b) => b.art === 'zentral') ?? []);
  /** Ein Bereich zieht immer als neuer Bereich um, ein Dokument wählt einen vorhandenen oder neuen. */
  const nurNeu = $derived(quelle.art === 'bereich' || bereiche.length === 0);

  // Erste Wahl: der vorgewählte Speicher, sonst das erste mögliche Ziel; ein weggefallenes Ziel räumt die Wahl.
  $effect(() => {
    const moeglich = [...zentrale.map((s) => s.eintrag.id), ...arten.filter((a) => a !== 'zentral')];
    if (moeglich.includes(wahl)) return;
    const vorgabe = quelle.art === 'offen' ? quelle.speicher : undefined;
    wahl = vorgabe && moeglich.includes(vorgabe) ? vorgabe : (moeglich[0] ?? '');
  });
  $effect(() => {
    if (nurNeu) bereichWahl = '';
    else if (!bereiche.some((b) => b.id === bereichWahl)) bereichWahl = bereiche[0]?.id ?? '';
  });

  const ziel = $derived.by((): UebernahmeZiel | null => {
    if (wahl === 'datei' || wahl === 'ordner') return { art: wahl };
    if (!spalte) return null;
    if (!nurNeu && bereichWahl) {
      const b = bereiche.find((x) => x.id === bereichWahl);
      return b ? { art: 'zentral', speicher: wahl, bereich: { id: b.id, name: b.name } } : null;
    }
    const name = neuName.trim();
    return name ? { art: 'zentral', speicher: wahl, bereich: { neu: name } } : null;
  });

  /** Wo die Dateien am Ziel liegen, für die Vorschau. */
  const zielOrt = $derived.by(() => {
    if (!ziel) return '';
    if (ziel.art === 'datei') return T.speichern.alsDatei;
    if (ziel.art === 'ordner') return verbinden(T.speichern.inOrdner, quelle.name);
    return verbinden(spalte?.eintrag.name ?? '', 'id' in ziel.bereich ? ziel.bereich.name : ziel.bereich.neu);
  });

  const knopf = $derived(quelle.art === 'offen' ? T.speichern.speichernKnopf : modus === 'verschieben' ? T.speichern.verschiebenKnopf : T.speichern.kopierenKnopf);
  /** Wohin das Original bzw. die Sicherung kommt: im Browser sein Papierkorb, in der App der des Systems. */
  const korb = browserDokumente(ablage) ? T.speichern.korbBrowser : T.speichern.korbSystem;

  function freierName(wunsch: string): string {
    const vergeben = new Set((spalte?.bereiche ?? []).map((b) => b.name));
    if (!vergeben.has(wunsch)) return wunsch;
    let n = 2;
    while (vergeben.has(`${wunsch} ${n}`)) n++;
    return `${wunsch} ${n}`;
  }

  // Der Name eines neuen Bereichs: wie die Quelle bzw. die Vorgabe, frei im gewählten Speicher; einmal je Speicher.
  let namenFuer = '';
  $effect(() => {
    if (!spalte || namenFuer === spalte.eintrag.id) return;
    namenFuer = spalte.eintrag.id;
    neuName = freierName(quelle.art === 'bereich' ? quelle.name : T.speicher.bereichVorgabe);
  });

  onMount(() => {
    void quellDateien(quelle).then((d) => (dateien = d));
    if (spalten.length === 0) void speicherwahl.laden();
    // Erreichbarkeit jetzt prüfen: ein Speicher, der gerade nicht antwortet, verschwindet aus der Wahl.
    void speicherRegister.aktualisieren().catch(() => undefined);
  });

  async function ausfuehren(): Promise<void> {
    // Festhalten: Nach dem Schließen des Dialogs gibt es seine Eigenschaften nicht mehr.
    const z = ziel;
    const quelle = quelleJetzt;
    if (!z || laeuft) return;
    laeuft = { fertig: 0, gesamt: dateien.length };
    try {
      if (quelle.art === 'offen') {
        if (z.art !== 'zentral') return;
        dialogBeantworten();
        await speichernInBereich(z, quelle.name);
        return;
      }
      const r = await uebernehmen(quelle, z, mitArt ? modus : 'kopie', spalten, (fertig, gesamt) => (laeuft = { fertig, gesamt }));
      if (!r.ok) {
        if (!istAbbruch(r.fehler)) melden(fehlerText(r.fehler, 'speichern'), 'fehler');
        laeuft = null;
        return;
      }
      const e = r.wert;
      if (e.fehler.length > 0) melden(T.speichern.teilweise(e.fehler.length, e.anzahl + e.fehler.length), 'fehler');
      else if (e.wartet) melden(T.speichern.wartetNoch(quelle.name, e.zielName), 'info');
      else if (e.entfernt) melden(T.speichern.verschoben(quelle.name, e.zielName, korb), 'erfolg');
      else melden(T.speichern.kopiert(quelle.name, e.zielName), 'erfolg');
      dialogBeantworten();
    } finally {
      laeuft = null;
    }
  }
</script>

<Dialog titel={quelle.art === 'offen' ? T.speichern.titelSpeichern(quelle.name) : T.speichern.titel(quelle.name)} onschliessen={dialogSchliessen} breite="mittel">
  <section>
    <h3>{T.speichern.ziel}</h3>
    {#if arten.length === 0}
      <p class="leer">{T.speichern.keinZiel}</p>
    {/if}
    <ul class="ziele" role="radiogroup" aria-label={T.speichern.ziel}>
      {#each zentrale as s (s.eintrag.id)}
        <li>
          <button class="ziel" class:gewaehlt={wahl === s.eintrag.id} role="radio" aria-checked={wahl === s.eintrag.id} data-anfang={wahl === s.eintrag.id ? 'ja' : undefined}
            onclick={() => (wahl = s.eintrag.id)}>
            <i class={s.eintrag.symbol}></i><span><strong>{s.eintrag.name}</strong><span>{T.speichern.zentralText}</span></span>
          </button>
        </li>
      {/each}
      {#if arten.includes('datei')}
        <li>
          <button class="ziel" class:gewaehlt={wahl === 'datei'} role="radio" aria-checked={wahl === 'datei'} onclick={() => (wahl = 'datei')}>
            <i class="fa-regular fa-floppy-disk"></i><span><strong>{T.speichern.alsDatei}</strong><span>{T.speichern.alsDateiText}</span></span>
          </button>
        </li>
      {/if}
      {#if arten.includes('ordner')}
        <li>
          <button class="ziel" class:gewaehlt={wahl === 'ordner'} role="radio" aria-checked={wahl === 'ordner'} onclick={() => (wahl = 'ordner')}>
            <i class="fa-regular fa-folder-open"></i><span><strong>{T.speichern.inOrdner}</strong><span>{T.speichern.inOrdnerText(quelle.name)}</span></span>
          </button>
        </li>
      {/if}
    </ul>
  </section>

  {#if spalte}
    <section>
      <h3>{T.speichern.bereich}</h3>
      {#if !nurNeu}
        <select class="kt-eingabe auswahl" bind:value={bereichWahl} aria-label={T.speichern.bereich}>
          {#each bereiche as b (b.id)}<option value={b.id}>{b.name}</option>{/each}
          <option value="">{T.speichern.neuerBereich}</option>
        </select>
      {/if}
      {#if nurNeu || !bereichWahl}
        <input use:tastatur={'name'} class="kt-eingabe name" bind:value={neuName} aria-label={T.speichern.bereichName} placeholder={T.speichern.bereichName} />
      {/if}
    </section>
  {/if}

  {#if quelle.art !== 'offen' && mitArt && arten.length > 0}
    <section>
      <h3>{T.speichern.art}</h3>
      <div class="kt-segment" role="radiogroup" aria-label={T.speichern.art}>
        <button class:aktiv={modus === 'kopie'} role="radio" aria-checked={modus === 'kopie'} onclick={() => (modus = 'kopie')}>{T.speichern.kopie}</button>
        <button class:aktiv={modus === 'verschieben'} role="radio" aria-checked={modus === 'verschieben'} onclick={() => (modus = 'verschieben')}>{T.speichern.verschieben}</button>
      </div>
    </section>
  {/if}

  {#if ziel}
    <section class="folgen" aria-live="polite">
      <p>
        {#if quelle.art === 'offen'}{ohneOrt ? T.speichern.ohneOrtText(korb) : T.speichern.wieGespeichertText}
        {:else if mitArt && modus === 'verschieben'}{T.speichern.verschiebenText(korb)}
        {:else}{T.speichern.kopieText}{/if}
      </p>
      <h3>{T.speichern.nachZiel(zielOrt)} ({dateien.length})</h3>
      <ul class="liste">
        {#each dateien.slice(0, 12) as pfad (pfad)}
          <li><i class={pfad.includes('.') ? 'fa-regular fa-file-lines' : 'fa-regular fa-folder'}></i><span>{pfad}</span></li>
        {/each}
      </ul>
      {#if dateien.length > 12}<p class="kt-gedimmt">{T.dialog.weitere(dateien.length - 12)}</p>{/if}
    </section>
  {/if}

  {#snippet fuss()}
    {#if laeuft && laeuft.gesamt > 1}<span class="stand kt-gedimmt">{T.speichern.laeuft(laeuft.fertig, laeuft.gesamt)}</span>{/if}
    <button class="kt-knopf" onclick={dialogSchliessen}>{T.dialog.abbrechen}</button>
    <button class="kt-knopf primaer" disabled={!ziel || !!laeuft} onclick={ausfuehren}>{knopf}</button>
  {/snippet}
</Dialog>

<style>
  section + section { margin-top: var(--kt-abstand-3); }
  h3 { margin: 0 0 var(--kt-abstand-1); font-size: 0.75rem; font-weight: 600; color: var(--kt-text-gedimmt); }
  .ziele { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 1px; }
  .ziel {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-3);
    width: 100%;
    min-height: max(var(--kt-zeile), var(--kt-tippziel));
    padding: var(--kt-abstand-1) var(--kt-abstand-3);
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-text);
    text-align: left;
  }
  .ziel:hover, .ziel:focus-visible { background: var(--kt-flaeche-hover); }
  .ziel.gewaehlt { background: var(--kt-flaeche-aktiv); }
  .ziel > i { width: 1rem; flex: none; text-align: center; color: var(--kt-symbol); }
  .ziel > span { display: flex; flex-direction: column; gap: 0.1rem; min-width: 0; }
  .ziel strong { font-weight: 500; }
  .ziel > span > span { color: var(--kt-text-gedimmt); font-size: 0.8rem; }
  .auswahl { width: 100%; }
  .name { width: 100%; margin-top: var(--kt-abstand-2); }
  .auswahl + .name { margin-top: var(--kt-abstand-2); }
  .leer { margin: 0; color: var(--kt-text-gedimmt); font-size: 0.9rem; }
  .folgen { padding: var(--kt-abstand-2) var(--kt-abstand-3); border-radius: 4px; background: var(--kt-flaeche-leiste); font-size: 0.875rem; }
  .folgen p { margin: 0 0 var(--kt-abstand-2); }
  .liste { list-style: none; margin: 0; padding: 0; max-height: 12rem; overflow-y: auto; }
  li { display: flex; align-items: baseline; gap: var(--kt-abstand-2); }
  .liste li { padding: 0.1rem 0; font-size: 0.85rem; }
  .liste i { flex: none; width: 1rem; text-align: center; color: var(--kt-symbol); }
  .liste span { min-width: 0; overflow-wrap: anywhere; }
  .stand { margin-right: auto; font-size: 0.85rem; }
</style>
