<!--
  Qualität einer Scanmappe (Entwurf Scanner 01): Stufe oder eigene Werte (Farbe, Auflösung, Güte, Format),
  dazu eine echte Probe an einer Seite, vorher und nachher nebeneinander mit Größe und Pixeln. Darunter die Summe der
  Seiten, auf die es wirkt, und die daraus hochgerechnete Größe danach. "Anwenden" rechnet alle diese Seiten um; was
  mit den Originalen geschieht, fragt danach die Bestätigung mit genauen Zahlen.
-->
<script lang="ts">
  import type { Arbeitsbereich } from '../../ablage/schnittstelle';
  import {
    BILD_FORMATE, DPI_GRENZEN, dpiVon, FARBEN, QUALITAET_GRENZEN, STUFE_WAHL, STUFEN, stufeVon,
    type BildFormat, type QualitaetsWahl, type Stufe,
  } from '../../scan/qualitaet';
  import { bildMass, formatMoeglich, umrechnen } from '../../scan/umrechnen';
  import { groesseText } from '../../texte/editor-medien';
  import { T } from '../../texte/huelle';
  import Dialog from '../bausteine/Dialog.svelte';
  import { bildBlob } from './bilder';
  import type { ScanSeite } from './mappen.svelte';

  interface Props {
    bereich: Arbeitsbereich;
    /** Seiten, auf die es wirkt (Auswahl oder alle). */
    seiten: readonly ScanSeite[];
    /** Seiten der Mappe insgesamt, für die Angabe "3 von 12". */
    gesamt: number;
    onanwenden: (wahl: QualitaetsWahl) => void;
    onschliessen: () => void;
  }

  let { bereich, seiten, gesamt, onanwenden, onschliessen }: Props = $props();

  const S = T.scan;
  let wahl = $state<QualitaetsWahl>({ ...STUFE_WAHL.ausgewogen });
  const stufe = $derived<Stufe | null>(stufeVon(wahl));
  let formate = $state<BildFormat[]>(['jpeg', 'png']);
  void Promise.all(BILD_FORMATE.map(async (f) => ((await formatMoeglich(f)) ? f : null))).then((l) => {
    formate = l.filter((f): f is BildFormat => !!f);
  });

  function stufeSetzen(s: Stufe): void {
    wahl = { ...STUFE_WAHL[s] };
  }

  // ---------- Probe ----------

  let probeIndex = $state(0);
  const probe = $derived(seiten[Math.min(probeIndex, seiten.length - 1)]);
  let original = $state<{ blob: Blob; adresse: string; breite: number; hoehe: number } | null>(null);
  let ergebnis = $state<{ adresse: string; groesse: number; breite: number; hoehe: number } | null>(null);
  let rechnet = $state(false);

  $effect(() => {
    const s = probe;
    if (!s) return;
    let aus = false;
    let adresse: string | null = null;
    void (async () => {
      const blob = await bildBlob(bereich, s.datei);
      if (!blob || aus) return;
      const mass = await bildMass(blob);
      adresse = URL.createObjectURL(blob);
      if (!aus) original = { blob, adresse, ...mass };
    })();
    return () => {
      aus = true;
      if (adresse) URL.revokeObjectURL(adresse);
      original = null;
    };
  });

  $effect(() => {
    const o = original;
    const w = { ...wahl };
    if (!o) return;
    let aus = false;
    rechnet = true;
    const zeit = setTimeout(async () => {
      try {
        const b = await umrechnen(o.blob, w);
        if (aus) return;
        const alt = ergebnis?.adresse;
        ergebnis = { adresse: URL.createObjectURL(b.blob), groesse: b.blob.size, breite: b.breite, hoehe: b.hoehe };
        if (alt) URL.revokeObjectURL(alt);
      } finally {
        if (!aus) rechnet = false;
      }
    }, 200);
    return () => {
      aus = true;
      clearTimeout(zeit);
    };
  });

  // Beim Schließen die letzte Probe freigeben.
  $effect(() => () => {
    if (ergebnis) URL.revokeObjectURL(ergebnis.adresse);
  });

  // ---------- Summen ----------

  const vorher = $derived(seiten.reduce((n, s) => n + (s.fassung?.groesse ?? 0), 0));
  /** Hochgerechnet nach dem Verhältnis der Probe; wird eine Seite nicht kleiner, bleibt sie, wie sie ist. */
  const nachher = $derived.by(() => {
    if (!ergebnis || !original || !original.blob.size) return null;
    const faktor = Math.min(1, ergebnis.groesse / original.blob.size);
    return Math.round(vorher * faktor);
  });
</script>

<Dialog titel={S.qualitaetTitel} {onschliessen} breite="breit">
  <div class="qualitaet">
    <div class="regler">
      <div class="feld">
        <span class="name">{S.stufe}</span>
        <div class="kt-segment stufen" role="radiogroup" aria-label={S.stufe}>
          {#each STUFEN as s (s)}
            <button type="button" role="radio" class:aktiv={stufe === s} aria-checked={stufe === s} onclick={() => stufeSetzen(s)}>
              <b>{S.stufen[s].name}</b><small>{S.stufen[s].text}</small>
            </button>
          {/each}
        </div>
        {#if !stufe}<small class="eigen">{S.eigeneWerte}</small>{/if}
      </div>

      <div class="feld">
        <span class="name">{S.farbe}</span>
        <div class="kt-segment" role="radiogroup" aria-label={S.farbe}>
          {#each FARBEN as f (f)}
            <button type="button" role="radio" class:aktiv={wahl.farbe === f} aria-checked={wahl.farbe === f} onclick={() => (wahl.farbe = f)}>{S.farben[f]}</button>
          {/each}
        </div>
      </div>

      <label class="feld">
        <span class="name">{S.aufloesung} <b>{wahl.dpi} dpi</b></span>
        <input type="range" min={DPI_GRENZEN.min} max={DPI_GRENZEN.max} step={DPI_GRENZEN.schritt} bind:value={wahl.dpi} />
      </label>

      {#if wahl.format !== 'png'}
        <label class="feld">
          <span class="name">{S.guete} <b>{wahl.qualitaet} %</b></span>
          <input type="range" min={QUALITAET_GRENZEN.min} max={QUALITAET_GRENZEN.max} step={QUALITAET_GRENZEN.schritt} bind:value={wahl.qualitaet} />
        </label>
      {/if}

      <div class="feld">
        <span class="name">{S.format}</span>
        <div class="kt-segment" role="radiogroup" aria-label={S.format}>
          {#each formate as f (f)}
            <button type="button" role="radio" class:aktiv={wahl.format === f} aria-checked={wahl.format === f} onclick={() => (wahl.format = f)}>{S.formate[f]}</button>
          {/each}
        </div>
      </div>
    </div>

    <div class="probe">
      <div class="probe-kopf">
        <span>{S.probe(probe?.nummer ?? 0)}</span>
        <button class="kt-symbolknopf" title={S.vorige} aria-label={S.vorige} disabled={probeIndex <= 0} onclick={() => probeIndex--}><i class="fa-solid fa-chevron-left"></i></button>
        <button class="kt-symbolknopf" title={S.naechste} aria-label={S.naechste} disabled={probeIndex >= seiten.length - 1} onclick={() => probeIndex++}><i class="fa-solid fa-chevron-right"></i></button>
      </div>
      <div class="paar">
        <figure>
          {#if original}<img src={original.adresse} alt={S.vorher} />{/if}
          <figcaption>
            <b>{S.vorher}</b>
            {#if original}<span>{groesseText(original.blob.size)}</span><span>{original.breite} × {original.hoehe}</span><span>{dpiVon(original.breite, original.hoehe)} dpi</span>{/if}
          </figcaption>
        </figure>
        <figure class:rechnet>
          {#if ergebnis}<img src={ergebnis.adresse} alt={S.nachher} />{/if}
          <figcaption>
            <b>{S.nachher}</b>
            {#if ergebnis}<span>{groesseText(ergebnis.groesse)}</span><span>{ergebnis.breite} × {ergebnis.hoehe}</span><span>{dpiVon(ergebnis.breite, ergebnis.hoehe)} dpi</span>{/if}
          </figcaption>
        </figure>
      </div>
    </div>
  </div>

  {#snippet fuss()}
    <span class="summe">
      {S.wirktAuf(seiten.length, gesamt)} · {groesseText(vorher)}
      {#if nachher !== null}<i class="fa-solid fa-arrow-right"></i> {S.etwa(groesseText(nachher))}{/if}
    </span>
    <button class="kt-knopf" onclick={onschliessen}>{S.abbrechen}</button>
    <button class="kt-knopf primaer" disabled={!seiten.length} onclick={() => onanwenden({ ...wahl })}>{S.anwenden}</button>
  {/snippet}
</Dialog>

<style>
  .qualitaet { display: grid; grid-template-columns: minmax(14rem, 20rem) 1fr; gap: var(--kt-abstand-5); }
  @media (max-width: 40rem) { .qualitaet { grid-template-columns: 1fr; } }
  .regler { display: flex; flex-direction: column; gap: var(--kt-abstand-4); }
  .feld { display: flex; flex-direction: column; gap: var(--kt-abstand-2); }
  .name { color: var(--kt-text-gedimmt); }
  .name b { color: var(--kt-text); font-variant-numeric: tabular-nums; }
  .stufen { flex-direction: column; align-items: stretch; }
  .stufen button { display: flex; flex-direction: column; align-items: flex-start; gap: 0; text-align: left; height: auto; padding: var(--kt-abstand-2) var(--kt-abstand-3); }
  .stufen small, .eigen { color: var(--kt-text-gedimmt); }
  input[type='range'] { width: 100%; }
  .probe { display: flex; flex-direction: column; gap: var(--kt-abstand-2); min-width: 0; }
  .probe-kopf { display: flex; align-items: center; gap: var(--kt-abstand-2); }
  .probe-kopf span { margin-right: auto; color: var(--kt-text-gedimmt); }
  .paar { display: grid; grid-template-columns: 1fr 1fr; gap: var(--kt-abstand-3); }
  figure { margin: 0; display: flex; flex-direction: column; gap: var(--kt-abstand-2); min-width: 0; }
  figure img { width: 100%; aspect-ratio: 210 / 297; object-fit: contain; background: #fff; border: 1px solid var(--kt-linie); border-radius: 4px; }
  figure.rechnet img { opacity: 0.55; }
  figcaption { display: flex; flex-direction: column; font-variant-numeric: tabular-nums; color: var(--kt-text-gedimmt); }
  figcaption b { color: var(--kt-text); }
  .summe { margin-right: auto; display: inline-flex; align-items: center; gap: var(--kt-abstand-2); color: var(--kt-text-gedimmt); font-variant-numeric: tabular-nums; }
</style>
