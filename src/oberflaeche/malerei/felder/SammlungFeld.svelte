<!--
  Bilder aus Bildarchiv. Oben die eigene Sammlung zum Hineinlegen, darunter zugleich jede andere. Ein Tipp setzt
  ein Bild ein oder zeigt es als Referenz; was fremd und ohne Freigabe ist, geht nur als Referenz.
-->
<script lang="ts">
  import { tastatur } from '../../../kern/tastaturart';
  import { untrack } from 'svelte';
  import { anbindungen, BILDARCHIV } from '../../../kern/anbindungen.svelte';
  import { arbeitsbereich } from '../../../kern/arbeitsbereich.svelte';
  import type { BilderSammlung, BildZweck, SammlungsBild } from '../../../kern/bildsammlung';
  import { MALEREI } from '../../../malerei/vorgaben';
  import { M } from '../../../texte/malerei';
  import * as aktion from '../../dienste/aktionen';
  import { bildnameErfragen } from '../../zustand/dialoge.svelte';
  import { melden } from '../../zustand/meldungen.svelte';
  import { dateiEinfuegen, feldOffen, feldUmschalten } from '../befehle';
  import { unbenannt } from '../bilder.svelte';
  import Liste from '../Liste.svelte';
  import type { Studio } from '../studio.svelte';
  import Umschalter from '../Umschalter.svelte';
  import SammlungGitter from './SammlungGitter.svelte';

  let { studio }: { studio: Studio } = $props();
  const T = M.sammlung;
  /** Steht in der Auswahlliste für alle Bilder; eine Sammlung ohne Namen gibt es nicht. */
  const ALLE = '';

  let sammlungen = $state.raw<BilderSammlung[]>([]);
  let suche = $state('');
  let stand = $state(0);
  let laeuft = $state(false);
  let ueber = $state(false);
  let wahl = $state<HTMLInputElement>();

  const bereit = $derived(anbindungen.kannKarten(BILDARCHIV));
  const eigene = $derived(sammlungen.find((s) => s.eigen));
  const andere = $derived([ALLE, ...sammlungen.filter((s) => !s.eigen).map((s) => s.name)]);
  const w = $derived(studio.wahl.sammlung);
  /** Die gemerkte Sammlung kann inzwischen aufgelöst sein. */
  const offen = $derived(andere.includes(w.offen) ? w.offen : ALLE);
  const anzahl = (name: string): string => sammlungen.find((s) => s.name === name)?.anzahl.toString() ?? '';

  $effect(() => {
    if (bereit) void untrack(lesen);
  });
  const fehlschlag = (f: unknown): void => void melden(f instanceof Error ? f.message : T.fehler.unlesbar, 'fehler');
  async function lesen(): Promise<void> {
    await anbindungen.sammlungenHolen(T.fehler).then((s) => (sammlungen = s), fehlschlag);
  }

  async function hinein(dateien: File[]): Promise<void> {
    if (!eigene || laeuft) return;
    laeuft = true;
    try {
      for (const d of dateien) {
        const bild = await anbindungen.inSammlungLegen(d, w.eigenes, T.fehler);
        melden(T.abgelegt(bild.titel, eigene.name), 'erfolg');
      }
    } catch (f) {
      fehlschlag(f);
    }
    laeuft = false;
    stand++;
    await lesen();
  }
  async function bildHinein(): Promise<void> {
    const titel = arbeitsbereich.knoten(studio.ordner)?.titel ?? M.neuerName;
    const inhalt = studio.hatAuswahl ? (await studio.alsVorlage(titel))?.bild : await studio.gesamtDatei('png');
    if (!inhalt) return void melden(M.meldung.auswahlLeer, 'info');
    // Ohne eigenen Namen fände man es in der Sammlung nicht wieder.
    const klein = !studio.hatAuswahl && unbenannt(studio.ordner) ? await studio.gesamtDatei('jpeg', false, MALEREI.sichern.namenSeite) : null;
    const name = klein && (await bildnameErfragen(klein, titel));
    await hinein([new File([inhalt as BlobPart], `${name || titel}.png`, { type: 'image/png' })]);
    if (name) await aktion.umbenennen(studio.ordner, name);
  }

  async function nehmen(b: SammlungsBild, zweck: BildZweck = w.zweck): Promise<void> {
    if (zweck === 'einsetzen' && !b.frei) {
      melden(T.gesperrt(b.titel), 'info', { titel: T.weisen.ansehen, ausfuehren: () => void nehmen(b, 'ansehen') });
      return;
    }
    try {
      const daten = await anbindungen.sammlungsBildHolen(b.id, zweck, T.fehler);
      const gut = zweck === 'ansehen' ? await studio.referenzSetzen(daten) : await dateiEinfuegen(studio, new File([daten], b.titel, { type: daten.type }));
      if (!gut) melden(M.referenz.nichtLesbar, 'fehler');
      else if (zweck === 'ansehen' && !feldOffen(studio, 'referenz')) feldUmschalten(studio, 'referenz');
    } catch (f) {
      fehlschlag(f);
    }
  }
  const mitBild = (e: DragEvent): boolean => !!e.dataTransfer?.types.includes('Files');
  const bilderAus = (l: FileList | null | undefined): File[] => [...(l ?? [])].filter((f) => f.type.startsWith('image/'));
  function abgelegt(e: DragEvent): void {
    ueber = false;
    if (!mitBild(e)) return;
    e.preventDefault();
    e.stopPropagation();
    void hinein(bilderAus(e.dataTransfer?.files));
  }
</script>

<div class="mal-inhalt">
  {#if !bereit}
    <p class="mal-hinweis">{anbindungen.dienst === 'verbunden' ? (anbindungen.nach(BILDARCHIV)?.meldung ?? T.ohne) : T.ohne}</p>
  {:else}
    <div class="mal-zeile">
      <span class="text">{T.tippen}</span>
      <div class="mal-wahl fuellt" role="group" aria-label={T.tippen}>
        {#each ['einsetzen', 'ansehen'] as const as z (z)}<button type="button" class:an={w.zweck === z} aria-pressed={w.zweck === z} onclick={() => (studio.wahl.sammlung.zweck = z)}>{T.weisen[z]}</button>{/each}
      </div>
    </div>

    <section class:ueber role="group" aria-label={eigene?.name ?? T.sammlung} ondragover={(e) => { if (mitBild(e)) { e.preventDefault(); ueber = true; } }} ondragleave={() => (ueber = false)} ondrop={abgelegt}>
      <h3 class="mal-abschnitt kopf"><span class="mal-name">{eigene?.name ?? T.sammlung}</span><span>{eigene?.anzahl ?? ''}</span></h3>
      <div class="mal-zeile">
        <button type="button" class="kt-knopf fuellt" disabled={laeuft || !eigene} onclick={bildHinein}><i class="fa-solid fa-plus" aria-hidden="true"></i>{studio.hatAuswahl ? T.hineinAuswahl : T.hinein}</button>
        <button type="button" class="mal-taste" title={T.datei} aria-label={T.datei} disabled={laeuft || !eigene} onclick={() => wahl?.click()}><i class="fa-solid fa-file-import" aria-hidden="true"></i></button>
        <input bind:this={wahl} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" multiple hidden onchange={(e) => { void hinein(bilderAus(e.currentTarget.files)); e.currentTarget.value = ''; }} />
      </div>
      <Umschalter an={w.eigenes} beschriftung={T.eigenes} onwechsel={(an) => (studio.wahl.sammlung.eigenes = an)} />
      <div class="rollt">{#if eigene}<SammlungGitter sammlung={eigene.name} {stand} onbild={(b) => void nehmen(b)} />{/if}</div>
    </section>

    <h3 class="mal-abschnitt">{T.andere}</h3>
    <Liste beschriftung={T.sammlung} ohneText wert={offen} werte={andere} name={(n) => (n === ALLE ? T.alle : `${n} (${anzahl(n)})`)} onwahl={(n) => (studio.wahl.sammlung.offen = n)} />
    <input use:tastatur={'suche'} class="mal-eingabe" type="search" placeholder={T.suchen} aria-label={T.suchen} bind:value={suche} />
    <SammlungGitter sammlung={offen} suche={suche.trim()} {stand} onbild={(b) => void nehmen(b)} />
  {/if}
</div>

<style>
  .text { font-size: 0.85rem; }
  section { display: flex; flex-direction: column; gap: 6px; margin: 0 -4px; padding: 0 4px 4px; border-radius: 5px; }
  section.ueber { background: var(--kt-akzent-flaeche); }
  .kopf { display: flex; justify-content: space-between; gap: 8px; }
  .kt-knopf { justify-content: center; }
  .rollt { max-height: 154px; min-height: 70px; overflow-y: auto; overscroll-behavior: contain; }
</style>
