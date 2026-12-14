<!--
  Text der Seiten lesen (Stufe E): welche Seiten (alle, die ohne Text, die ausgewählten), was danach (nur an
  den Seiten speichern oder zusätzlich ein neues Dokument), dazu die zwei Schalter. Seiten mit deinen Verbesserungen
  bleiben, wie sie sind; das sagt der Dialog vorher.
-->
<script lang="ts">
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { T } from '../../texte/huelle';
  import Dialog from '../bausteine/Dialog.svelte';
  import Schalter from '../bausteine/Schalter.svelte';
  import type { ScanSeite } from './mappen.svelte';
  import { ausgabe, inNeuesDokument, seitenLesen, seitenText } from './text.svelte';

  interface Props {
    pfad: string;
    titel: string;
    seiten: readonly ScanSeite[];
    /** Ausgewählte Seiten; leer ohne Auswahl. */
    auswahl: readonly ScanSeite[];
    onschliessen: () => void;
  }

  let { pfad, titel, seiten, auswahl, onschliessen }: Props = $props();

  const L = T.scan.lesen;
  type Welche = 'alle' | 'ohne' | 'auswahl';

  const ohneText = $derived(seiten.filter((s) => !seitenText(pfad, s.name)));
  // Vorschlag beim Öffnen: die Auswahl, sonst die Seiten ohne Text, sonst alle.
  const start: Welche = (() => (auswahl.length ? 'auswahl' : ohneText.length ? 'ohne' : 'alle'))();
  let welche = $state<Welche>(start);
  let dokument = $state(false);

  const ziel = $derived(welche === 'auswahl' ? auswahl : welche === 'ohne' ? ohneText : seiten);

  async function starten(): Promise<void> {
    const liste = [...ziel];
    const mitDokument = dokument;
    onschliessen();
    const teile = await seitenLesen(pfad, liste, { absaetze: einstellungen.scan.absaetze, nurOhneText: welche === 'ohne' });
    if (mitDokument && teile.length) await inNeuesDokument(pfad, titel, ausgabe(teile, { seitenzahl: einstellungen.scan.seitenzahl }));
  }
</script>

<Dialog titel={L.dialogTitel} {onschliessen} breite="schmal">
  <p class="text">{L.dialogText}</p>

  <div class="gruppe">
    <span class="etikett">{L.seitenWahl}</span>
    <div class="kt-segment" role="radiogroup" aria-label={L.seitenWahl}>
      <button type="button" role="radio" class:aktiv={welche === 'alle'} aria-checked={welche === 'alle'} onclick={() => (welche = 'alle')}>{L.alle(seiten.length)}</button>
      <button type="button" role="radio" class:aktiv={welche === 'ohne'} aria-checked={welche === 'ohne'} disabled={!ohneText.length}
        onclick={() => (welche = 'ohne')}>{L.ohneTextWahl(ohneText.length)}</button>
      {#if auswahl.length}
        <button type="button" role="radio" class:aktiv={welche === 'auswahl'} aria-checked={welche === 'auswahl'} onclick={() => (welche = 'auswahl')}>{L.ausgewaehlt(auswahl.length)}</button>
      {/if}
    </div>
  </div>

  <div class="gruppe">
    <span class="etikett">{L.ergebnis}</span>
    <div class="kt-segment" role="radiogroup" aria-label={L.ergebnis}>
      <button type="button" role="radio" class:aktiv={!dokument} aria-checked={!dokument} onclick={() => (dokument = false)}>{L.nurSeiten}</button>
      <button type="button" role="radio" class:aktiv={dokument} aria-checked={dokument} onclick={() => (dokument = true)}>{L.auchDokument}</button>
    </div>
  </div>

  <div class="zeile">
    <span>{L.absaetze}</span>
    <Schalter an={einstellungen.scan.absaetze} beschriftung={L.absaetze} onwechsel={(an) => (einstellungen.scan.absaetze = an)} />
  </div>
  {#if dokument}
    <div class="zeile">
      <span>{L.seitenzahl}</span>
      <Schalter an={einstellungen.scan.seitenzahl} beschriftung={L.seitenzahl} onwechsel={(an) => (einstellungen.scan.seitenzahl = an)} />
    </div>
  {/if}

  {#snippet fuss()}
    <button class="kt-knopf" onclick={onschliessen}>{T.dialog.abbrechen}</button>
    <button class="kt-knopf primaer" disabled={!ziel.length} onclick={() => void starten()}>{L.starten}</button>
  {/snippet}
</Dialog>

<style>
  .text { margin: 0 0 var(--kt-abstand-3); color: var(--kt-text-gedimmt); line-height: 1.45; }
  .gruppe { display: flex; flex-direction: column; align-items: flex-start; gap: var(--kt-abstand-1); margin-bottom: var(--kt-abstand-3); }
  .etikett { color: var(--kt-text-gedimmt); font-size: 0.85rem; }
  .kt-segment { flex-wrap: wrap; }
  .zeile { display: flex; align-items: center; justify-content: space-between; gap: var(--kt-abstand-3); padding: var(--kt-abstand-2) 0; }
</style>
