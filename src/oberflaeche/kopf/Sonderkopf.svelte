<!--
  Kopf der Ansichten ohne Seite (Begriffe, Handschrift): Leiste einblenden, Symbol, Titel, rechts eigene Knöpfe. Passen
  die Knöpfe nicht neben den Mindestplatz des Titels (gemessen), stehen sie knapp da (`rechts(true)`, etwa nur
  das Symbol); ein Seitenmenü gibt es hier nicht. Mit `haus` steht die Taste zur Startseite wie im Seitenkopf davor,
  mit `vorher` ein Pfad vor dem Titel (Handschrift > Stapel); das Symbol steht dann am ersten Glied.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { T } from '../../texte/huelle';
  import { anzeige } from '../zustand/anzeige.svelte';
  import { leisteMoeglich, leisteSichtbar, leisteUmschalten } from '../zustand/flaechen';
  import * as aktion from '../dienste/aktionen';
  import { KopfPlatz } from './kopfplatz.svelte';
  import Netzhinweis from './Netzhinweis.svelte';

  interface Props {
    titel: string;
    symbol: string;
    /** Eigene Knöpfe; `knapp` heißt: es ist eng, nur Symbole. */
    rechts?: Snippet<[knapp: boolean]>;
    /** Taste zur Startseite vor dem Titel. */
    haus?: boolean;
    /** Glieder des Pfads vor dem Titel, je mit Adresse (neuer Tab) und Handlung. */
    vorher?: { titel: string; href?: string; oeffnen: () => void }[];
  }

  let { titel, symbol, rechts, haus = false, vorher = [] }: Props = $props();

  function klick(e: MouseEvent, oeffnen: () => void): void {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    oeffnen();
  }
  const leisteOffen = $derived(leisteSichtbar());
  const klappbar = $derived(leisteMoeglich());
  const platz = new KopfPlatz();
  const eng = $derived(platz.eng);
</script>

<header class="kopf kt-nicht-drucken" data-stufe={platz.stufe} {@attach platz.beobachten}>
  {#if klappbar && !leisteOffen}
    <button class="kt-symbolknopf" title={T.leiste.ausklappen} aria-label={T.leiste.ausklappen} onclick={leisteUmschalten}>
      <i class={anzeige.leisteUeberlagert ? 'fa-solid fa-bars' : 'fa-solid fa-angles-right'}></i>
    </button>
  {/if}
  {#if haus}
    <!-- Wird es eng, weicht das Haus wie im Seitenkopf (gemessen); die Seitenleiste führt dann zur Startseite. -->
    <div class="kt-kopf-ort" class:weg={platz.ohneHaus} data-kopf="ort" inert={platz.ohneHaus} aria-hidden={platz.ohneHaus ? 'true' : undefined}>
      <button class="kt-symbolknopf" data-kopf="haus" title={T.leiste.zurStart} aria-label={T.leiste.zurStart} onclick={() => void aktion.bereichSchliessen()}>
        <i class="fa-solid fa-house"></i>
      </button>
    </div>
  {/if}
  {#if vorher.length > 0}
    <nav class="pfad" data-kopf="pfad" aria-label={T.kopf.pfad}>
      {#each vorher as g, i (i)}
        <a class="glied" href={g.href} title={g.titel} onclick={(e) => klick(e, g.oeffnen)}>{#if i === 0}<i class={symbol} aria-hidden="true"></i>{/if}{g.titel}</a>
        <i class="fa-solid fa-chevron-right trenner" aria-hidden="true"></i>
      {/each}
      <h1 class="glied aktuell" aria-current="page">{titel}</h1>
    </nav>
  {:else}
    <h1 class="titel" data-kopf="pfad"><i class={symbol} aria-hidden="true"></i><span class="text">{titel}</span></h1>
  {/if}
  <!--
    Netz und "Neue Version" auch hier, wo keine Seite offen ist; die einzige Stelle in Begriffen und
    Handschrift. Ohne Netz nennt der Hinweis, warum Stapel, Ziehen, Umbenennen und Papierkorb fehlen.
  -->
  <span class="netz"><Netzhinweis /></span>
  {#if rechts}
    <div class="kt-kopf-ort" class:weg={eng} data-kopf="ort" inert={eng} aria-hidden={eng ? 'true' : undefined}>
      <div class="rechts" data-kopf="zusatz">{@render rechts(false)}</div>
    </div>
    {#if eng}<div class="rechts" data-kopf="ersatz">{@render rechts(true)}</div>{/if}
  {/if}
</header>

<style>
  .netz { display: inline-flex; align-items: center; gap: var(--kt-abstand-2); flex: none; }
  .netz:empty { display: none; }
  .kopf {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    flex: none;
    min-width: 0;
    min-height: var(--kt-kopf);
    padding: var(--kt-abstand-1) var(--kt-abstand-3);
    background: var(--kt-flaeche-inhalt);
  }
  .titel {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    flex: 1;
    min-width: 0;
    margin: 0;
    padding: 0 var(--kt-abstand-2);
    font-size: 0.875rem;
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .titel i { color: var(--kt-symbol); }
  .titel .text { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .pfad { display: flex; align-items: center; gap: var(--kt-abstand-1); flex: 1; min-width: 0; overflow: hidden; }
  .glied {
    display: inline-flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    flex: 0 1 auto;
    min-width: 0;
    max-width: 12rem;
    margin: 0;
    padding: 0.15rem var(--kt-abstand-2);
    border-radius: 4px;
    color: var(--kt-text-gedimmt);
    font-size: 0.875rem;
    font-weight: 400;
    text-decoration: none;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .glied i { color: var(--kt-symbol); }
  a.glied:hover, a.glied:focus-visible { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  .glied.aktuell { display: block; max-width: none; color: var(--kt-text); font-weight: 500; }
  .trenner { flex: none; font-size: 0.55rem; color: var(--kt-platzhalter); }
  .rechts { display: flex; align-items: center; gap: var(--kt-abstand-2); flex: none; }
  @media (max-width: 48rem) {
    .kopf { padding-left: var(--kt-rand-telefon); padding-right: var(--kt-rand-telefon); }
  }
</style>
