<!--
  Textspalte der großen Seite (Stufe E, Entwurf Scanner 02): "Ganze Seite" zeigt den gelesenen Text der Seite
  zum Verbessern, "Bereiche" sammelt Rahmen von beliebig vielen Seiten in ihrer Reihenfolge. Unten die zwei Schalter
  (Zeilen zu Absätzen, Seitenzahl dazuschreiben) und das Übernehmen: Kopieren oder in ein Dokument, neu neben der Mappe
  oder angehängt an ein zuletzt geöffnetes. Lesen und Verbessern nur mit Schreibrecht; ohne Dienst bleibt gelesener Text
  zu sehen und zu kopieren, nur "Text lesen" fehlt dann und sagt, warum.
-->
<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { rahmenPassen, textNeuGefuegt, textVerbessert, wortBestaetigt, type SeitenText } from '../../scan/text';
  import { T } from '../../texte/huelle';
  import Schalter from '../bausteine/Schalter.svelte';
  import Schwebend from '../bausteine/Schwebend.svelte';
  import { hatMaus } from '../schreibseite/geraet';
  import { lesen } from './lesen.svelte';
  import type { ScanSeite } from './mappen.svelte';
  import ScanTextFeld from './ScanTextFeld.svelte';
  import {
    anDokumentAnhaengen, anhaengZiele, ausgabe, inNeuesDokument, kopieren, lesenMoeglich, seiteLesen, seitenText, textSpeichern,
  } from './text.svelte';

  interface Props {
    pfad: string;
    titel: string;
    seite: ScanSeite;
    seiten: readonly ScanSeite[];
    darfAendern: boolean;
    /** Breite und Höhe des gezeigten Bildes (für "nach dem Drehen neu lesen"). */
    masse: { b: number; h: number } | null;
    onzurseite: (name: string) => void;
  }

  let { pfad, titel, seite, seiten, darfAendern, masse, onzurseite }: Props = $props();

  const L = T.scan.lesen;
  const mitTasten = hatMaus();
  const moeglich = $derived(lesenMoeglich());
  const wahl = $derived({ absaetze: einstellungen.scan.absaetze });

  // ---------- Ganze Seite ----------

  const gespeichert = $derived(seitenText(pfad, seite.name));
  /** Eigener Stand beim Tippen; gespeichert wird verzögert, damit nicht jeder Buchstabe die Mappe schreibt. */
  let entwurf = $state<{ seite: string; text: SeitenText } | null>(null);
  const aktuell = $derived(entwurf?.seite === seite.name ? entwurf.text : gespeichert);
  const gedreht = $derived(!!aktuell && !!masse && !rahmenPassen(aktuell, masse.b, masse.h));
  let liest = $state(false);
  let uhr: ReturnType<typeof setTimeout> | undefined;

  function speichernBald(name: string, t: SeitenText): void {
    entwurf = { seite: name, text: t };
    clearTimeout(uhr);
    uhr = setTimeout(() => void jetztSpeichern(), 700);
  }

  async function jetztSpeichern(): Promise<void> {
    clearTimeout(uhr);
    const e = entwurf;
    if (!e) return;
    await textSpeichern(pfad, e.seite, e.text);
    if (entwurf === e) entwurf = null;
  }

  // Beim Blättern und Schließen geht nichts verloren.
  $effect(() => {
    void seite.name;
    return () => void jetztSpeichern();
  });

  async function seiteJetztLesen(): Promise<void> {
    await jetztSpeichern();
    liest = true;
    try {
      await seiteLesen(pfad, seite, wahl);
    } finally {
      liest = false;
    }
  }

  /** Absätze an oder aus: Text ohne deine Verbesserungen wird gleich neu gefügt, verbesserter bleibt. */
  function absaetzeWechseln(an: boolean): void {
    einstellungen.scan.absaetze = an;
    if (!darfAendern || !aktuell || aktuell.verbessert) return;
    const neu = textNeuGefuegt(aktuell, { absaetze: an });
    if (neu.text !== aktuell.text) speichernBald(seite.name, neu);
  }

  // ---------- Übernehmen ----------

  const nummerVon = (name: string) => seiten.find((s) => s.name === name)?.nummer ?? 0;
  /** Höhe des Textfelds eines Bereichs: Absätze und ihre Länge (gut 40 Zeichen je Zeile), höchstens 12 Zeilen. */
  const zeilenZahl = (t: string) => Math.min(12, Math.max(2, t.split('\n').reduce((n, z) => n + Math.max(1, Math.ceil(z.length / 42)), 0)));
  const ergebnis = $derived(
    lesen.modus === 'ganz'
      ? ausgabe(aktuell ? [{ nummer: seite.nummer, text: aktuell.text }] : [], { seitenzahl: einstellungen.scan.seitenzahl })
      : ausgabe(lesen.bereiche.filter((b) => b.text).map((b) => ({ nummer: nummerVon(b.seite), text: b.text ?? '' })), { seitenzahl: einstellungen.scan.seitenzahl }),
  );

  let zielAnker = $state<HTMLElement | null>(null);
  let zielOffen = $state(false);
  const ziele = $derived(zielOffen ? anhaengZiele() : []);

  async function uebernehmen(ziel: 'neu' | string): Promise<void> {
    zielOffen = false;
    await jetztSpeichern();
    if (ziel === 'neu') await inNeuesDokument(pfad, titel, ergebnis);
    else await anDokumentAnhaengen(ziel, ergebnis);
  }
</script>

<aside class="textspalte" aria-label={L.textTitel}>
  <div class="kopf">
    <div class="kt-segment" role="radiogroup" aria-label={L.textTitel}>
      <button type="button" role="radio" class:aktiv={lesen.modus === 'ganz'} aria-checked={lesen.modus === 'ganz'} onclick={() => (lesen.modus = 'ganz')}>{L.ganz}</button>
      <button type="button" role="radio" class:aktiv={lesen.modus === 'bereiche'} aria-checked={lesen.modus === 'bereiche'} onclick={() => (lesen.modus = 'bereiche')}>
        {L.bereiche}{#if lesen.bereiche.length}<span class="zahl">{lesen.bereiche.length}</span>{/if}
      </button>
    </div>
    {#if lesen.modus === 'ganz' && aktuell}
      <span class="stand">{aktuell.unsicher.length ? L.unsicher(aktuell.unsicher.length) : L.allesGeprueft}</span>
      {#if darfAendern && moeglich.ja}
        <button type="button" class="kt-symbolknopf" title={L.neuLesen} aria-label={L.neuLesen} disabled={liest} onclick={() => void seiteJetztLesen()}>
          <i class="fa-solid fa-rotate"></i>
        </button>
      {/if}
    {:else if lesen.modus === 'bereiche' && lesen.bereiche.length}
      <button type="button" class="kt-knopf flach" onclick={() => lesen.alleEntfernen()}>{L.alleEntfernen}</button>
    {/if}
  </div>

  <div class="inhalt">
    {#if lesen.modus === 'ganz'}
      {#if liest}
        <p class="hinweis" aria-live="polite"><i class="fa-solid fa-spinner fa-spin"></i> {L.liestSeite}</p>
      {:else if !aktuell}
        <div class="leer">
          <p>{L.ohneText}</p>
          {#if darfAendern && moeglich.ja}
            <button type="button" class="kt-knopf primaer" onclick={() => void seiteJetztLesen()}><i class="fa-solid fa-font"></i>{L.lesen}</button>
          {:else if !moeglich.ja && moeglich.warum}
            <p class="hinweis">{moeglich.warum}</p>
          {/if}
        </div>
      {:else}
        {#if gedreht}<p class="hinweis warnung">{L.gedreht}</p>{/if}
        {#if aktuell.text.trim()}
          <ScanTextFeld text={aktuell.text} unsicher={aktuell.unsicher} {darfAendern} {mitTasten} beschriftung={L.textTitel}
            onaendern={(t) => speichernBald(seite.name, textVerbessert(aktuell, t))}
            onbestaetigen={(w) => speichernBald(seite.name, wortBestaetigt(aktuell, w))} />
        {:else}
          <p class="hinweis">{L.leer}</p>
        {/if}
      {/if}
    {:else}
      <p class="hinweis">{L.bereicheHinweis}</p>
      {#if !moeglich.ja && moeglich.warum}<p class="hinweis">{moeglich.warum}</p>{/if}
      <ol class="bereiche">
        {#each lesen.bereiche as b, i (b.id)}
          <li class="karte">
            <div class="karten-kopf">
              <span class="marke">{i + 1}</span>
              <button type="button" class="kt-knopf flach seite" title={L.zurSeite} onclick={() => onzurseite(b.seite)}>{L.bereichSeite(nummerVon(b.seite))}</button>
              <button type="button" class="kt-symbolknopf" title={L.hoch} aria-label={L.hoch} disabled={i === 0} onclick={() => lesen.verschieben(b.id, -1)}><i class="fa-solid fa-arrow-up"></i></button>
              <button type="button" class="kt-symbolknopf" title={L.runter} aria-label={L.runter} disabled={i === lesen.bereiche.length - 1} onclick={() => lesen.verschieben(b.id, 1)}><i class="fa-solid fa-arrow-down"></i></button>
              <button type="button" class="kt-symbolknopf" title={L.entfernen} aria-label={L.entfernen} onclick={() => lesen.entfernen(b.id)}><i class="fa-solid fa-xmark"></i></button>
            </div>
            {#if b.text === null}
              <p class="hinweis"><i class="fa-solid fa-spinner fa-spin"></i> {L.bereichLiest}</p>
            {:else}
              <textarea use:tastatur={'fliesstext'} class="bereich-text" value={b.text} rows={zeilenZahl(b.text)} aria-label={L.bereichSeite(nummerVon(b.seite))}
                oninput={(e) => lesen.textSetzen(b.id, (e.currentTarget as HTMLTextAreaElement).value)}></textarea>
            {/if}
          </li>
        {:else}
          <li class="hinweis">{L.bereicheLeer}</li>
        {/each}
      </ol>
    {/if}
  </div>

  <div class="fuss">
    <div class="zeile">
      <span>{L.absaetze}</span>
      <Schalter an={einstellungen.scan.absaetze} beschriftung={L.absaetze} onwechsel={absaetzeWechseln} />
    </div>
    <div class="zeile">
      <span>{L.seitenzahl}</span>
      <Schalter an={einstellungen.scan.seitenzahl} beschriftung={L.seitenzahl} onwechsel={(an) => (einstellungen.scan.seitenzahl = an)} />
    </div>
    <div class="knoepfe">
      <button type="button" class="kt-knopf" disabled={!ergebnis} onclick={() => void kopieren(ergebnis)}><i class="fa-regular fa-copy"></i>{L.kopieren}</button>
      {#if darfAendern}
        <button type="button" class="kt-knopf primaer" bind:this={zielAnker} disabled={!ergebnis} aria-haspopup="menu" aria-expanded={zielOffen}
          onclick={() => (zielOffen = !zielOffen)}><i class="fa-solid fa-file-import"></i>{L.inDokument}</button>
      {/if}
    </div>
  </div>
</aside>

{#if zielOffen}
  <Schwebend anker={zielAnker} onschliessen={() => (zielOffen = false)} lage="oben-rechts" beschriftung={L.inDokument}>
    <MenueEintrag symbol="fa-regular fa-file" titel={L.neuesDokument(L.dokumentTitel(titel))} role="menuitem" onclick={() => void uebernehmen('neu')} />
    {#if ziele.length}
      <div class="gruppe" role="presentation">{L.anhaengenAn}</div>
      {#each ziele as z (z.pfad)}
        <MenueEintrag symbol="fa-regular fa-file-lines" titel={z.titel} role="menuitem" onclick={() => void uebernehmen(z.pfad)} />
      {/each}
    {/if}
  </Schwebend>
{/if}

<style>
  .textspalte { display: flex; flex-direction: column; min-width: 0; min-height: 0; background: var(--kt-flaeche-inhalt); }
  .kopf {
    display: flex; flex-wrap: wrap; align-items: center; gap: var(--kt-abstand-2);
    padding: var(--kt-abstand-2) var(--kt-abstand-3); border-bottom: 1px solid var(--kt-linie);
  }
  .kopf .stand { margin-left: auto; color: var(--kt-text-gedimmt); font-size: 0.85rem; font-variant-numeric: tabular-nums; }
  .kopf .flach { margin-left: auto; }
  .zahl {
    margin-left: var(--kt-abstand-1); padding: 0 0.35em; border-radius: 2px; background: var(--kt-flaeche-aktiv);
    font-size: 0.8rem; font-variant-numeric: tabular-nums;
  }
  .inhalt { flex: 1; min-height: 0; overflow-y: auto; padding: var(--kt-abstand-3); }
  .hinweis { margin: 0 0 var(--kt-abstand-2); color: var(--kt-text-gedimmt); font-size: 0.9rem; line-height: 1.45; }
  .warnung { color: var(--kt-warnung); }
  .leer { display: flex; flex-direction: column; align-items: flex-start; gap: var(--kt-abstand-3); color: var(--kt-text-gedimmt); }
  .leer p { margin: 0; }
  .leer .kt-knopf { gap: var(--kt-abstand-2); }
  .bereiche { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--kt-abstand-3); }
  .karte { display: flex; flex-direction: column; gap: var(--kt-abstand-1); padding: var(--kt-abstand-2); border-radius: 4px; background: var(--kt-flaeche-leiste); }
  .karten-kopf { display: flex; align-items: center; gap: var(--kt-abstand-1); }
  .karten-kopf .seite { margin-right: auto; padding-inline: var(--kt-abstand-2); }
  .marke {
    min-width: 1.5em; padding: 0 0.3em; border-radius: 2px; background: var(--kt-akzent); color: var(--kt-akzent-text);
    font-size: 0.8rem; font-weight: 600; text-align: center;
  }
  .bereich-text {
    width: 100%; resize: vertical; padding: var(--kt-abstand-2); border: 0; border-radius: 4px; background: var(--kt-flaeche-inhalt);
    color: var(--kt-text); font: inherit; line-height: 1.5;
  }
  .fuss { display: flex; flex-direction: column; gap: var(--kt-abstand-1); padding: var(--kt-abstand-2) var(--kt-abstand-3) var(--kt-abstand-3); border-top: 1px solid var(--kt-linie); }
  .zeile { display: flex; align-items: center; justify-content: space-between; gap: var(--kt-abstand-3); font-size: 0.9rem; }
  .knoepfe { display: flex; justify-content: flex-end; gap: var(--kt-abstand-2); margin-top: var(--kt-abstand-2); }
  .knoepfe .kt-knopf { gap: var(--kt-abstand-2); }
  .gruppe { padding: var(--kt-abstand-2) var(--kt-abstand-3) var(--kt-abstand-1); color: var(--kt-text-gedimmt); font-size: 0.8rem; }
</style>
