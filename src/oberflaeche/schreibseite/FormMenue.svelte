<!--
  Menü an der gewählten Form: fünf Farben der Tinte, drei Stärken, Füllung an oder aus (nur geschlossene
  Formen), Duplizieren und Löschen. Es steht über der Form (mit Platz für ihren Drehgriff), sonst darunter, nie über den
  Rand der Fläche und nie unter dem schwebenden Schalter der eingeklappten Leiste (`menuelage.ts`). Jede Wahl ist ein
  Schritt für Rückgängig.
-->
<script lang="ts">
  import { formStaerkeStufe } from '../../handschrift/auswahl';
  import { istOffen, type Form } from '../../handschrift/formen/modell';
  import type { Rahmen } from '../../handschrift/modell';
  import { TINTEN, VORGABEN } from '../../handschrift/vorgaben';
  import { T } from '../../texte/huelle';
  import type { Schreibflaeche } from './flaeche';
  import { menueLage } from './menuelage';
  import { meldungenAusweichen, RAHMEN_UNTEN } from '../bausteine/schicht.svelte';

  interface Props {
    flaeche: Schreibflaeche;
    form: Form;
    /** Hängt ein Ende der Linie an einer anderen (oder eine andere an ihr)? Dann gibt es "Lösen". */
    verbunden?: boolean;
    /** Rahmen der Form in Pixeln der Fläche (oben mit Platz für den Drehgriff). */
    rahmen: Rahmen;
    ort: { breite: number; hoehe: number };
    /** Eingeklappt: der schwebende Schalter der Leiste (Pixel der Fläche); das Menü verdeckt ihn nicht. */
    frei?: Rahmen | null;
    /** Meldungen unten in der Fläche (px), sobald das Menü offen ist; `ort` lässt sie dann schon aus. */
    beiMeldungen: (px: number) => void;
  }

  let { flaeche, form, rahmen, verbunden = false, ort, frei = null, beiMeldungen }: Props = $props();

  /** Durchmesser der Punkte für die Stärken (Pixel), Fein, Mittel, Breit. */
  const PUNKTE = [5, 8, 12];
  let groesse = $state({ breite: 0, hoehe: 0 });
  const stufe = $derived(formStaerkeStufe(form));
  const geschlossen = $derived(!istOffen(form));
  const gefuellt = $derived(!istOffen(form) && form.fuellung);
  const lage = $derived(menueLage(rahmen, groesse, ort, frei));
</script>

<div class="formmenue kt-schwebend kt-leiste kt-nicht-drucken" role="toolbar" aria-label={T.schreibseite.form}
  use:meldungenAusweichen={{ unten: RAHMEN_UNTEN, beiFrei: beiMeldungen }}
  bind:clientWidth={groesse.breite} bind:clientHeight={groesse.hoehe} style:left={`${lage.x}px`} style:top={`${lage.y}px`}>
  {#each TINTEN as t (t.id)}
    {@const name = T.schreibseite.farben[t.id] ?? t.name}
    <button class="kt-symbolknopf" class:aktiv={form.farbe === t.id} aria-pressed={form.farbe === t.id} title={name} aria-label={name}
      onclick={() => flaeche.formen.setzen({ farbe: t.id })}><span class="farbe" style:background={`var(--kt-${t.id})`}></span></button>
  {/each}
  <span class="kt-trenner-senkrecht" aria-hidden="true"></span>
  {#each VORGABEN.stift.staerken as s, i (s.wert)}
    {@const name = T.schreibseite.staerken[s.name] ?? s.name}
    <button class="kt-symbolknopf" class:aktiv={stufe === i} aria-pressed={stufe === i} title={name} aria-label={name}
      onclick={() => flaeche.formen.setzen({ staerke: s.wert })}><span class="staerke" style:--d={`${PUNKTE[i]}px`}></span></button>
  {/each}
  <span class="kt-trenner-senkrecht" aria-hidden="true"></span>
  {#if geschlossen}
    {@const name = gefuellt ? T.schreibseite.fuellungAus : T.schreibseite.fuellungAn}
    <button class="kt-symbolknopf" class:aktiv={gefuellt} aria-pressed={gefuellt} title={name} aria-label={name}
      onclick={() => flaeche.formen.setzen({ fuellung: !gefuellt })}><i class="fa-solid fa-fill-drip"></i></button>
  {/if}
  {#if verbunden}
    <button class="kt-symbolknopf" title={T.schreibseite.verbindungLoesen} aria-label={T.schreibseite.verbindungLoesen}
      onclick={() => flaeche.formen.verbindungLoesen()}><i class="fa-solid fa-link-slash"></i></button>
  {/if}
  <button class="kt-symbolknopf" title={T.schreibseite.duplizieren} aria-label={T.schreibseite.duplizieren}
    onclick={() => flaeche.formen.duplizieren()}><i class="fa-solid fa-clone"></i></button>
  <button class="kt-symbolknopf" title={T.schreibseite.loeschen} aria-label={T.schreibseite.loeschen}
    onclick={() => flaeche.formen.loeschen()}><i class="fa-solid fa-trash-can"></i></button>
</div>

<style>
  .formmenue {
    position: absolute;
    z-index: 6;
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 3px;
    max-width: calc(100% - 16px);
    overflow-x: auto;
    scrollbar-width: none;
  }
  .formmenue::-webkit-scrollbar { display: none; }
  .kt-symbolknopf { flex: none; width: max(var(--kt-knopf), var(--kt-tippziel)); height: max(var(--kt-knopf), var(--kt-tippziel)); touch-action: manipulation; }
  .kt-symbolknopf.aktiv { background: var(--kt-flaeche-aktiv); color: var(--kt-text); }
  .farbe {
    display: block;
    width: 1.05rem;
    height: 1.05rem;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--kt-text) 14%, transparent);
  }
  .staerke { display: block; width: var(--d); height: var(--d); border-radius: 50%; background: currentColor; }
</style>
