<!--
  Knopf des Seitenmenüs (drei Punkte) in Seiten- und Dateikopf. Im engen Kopf stehen Speicherzustand und Netz
  im Menü; dann zeigt ein kleiner Punkt am Knopf, dass dort etwas zu sehen ist, in den Farben des Speicherzustands
  (grau ruhig, Akzent merklich, Rot deutlich), und Titel und Beschriftung nennen es. Den Wechsel des Speicherzustands
  sagt dann eine unsichtbare Ansage durch, wie sonst der Speicherzustand im Kopf (der dort verborgen ist).
-->
<script lang="ts">
  import { T } from '../../texte/huelle';
  import { kopfZustand } from './speicheranzeige';
  import { aktuelleNetzLage, aktuelleSpeicherAnzeige } from './kopfzustand.svelte';

  interface Props {
    offen: boolean;
    /** Speicherzustand und Netz stehen im Menü. */
    mitZustand: boolean;
    knopf?: HTMLButtonElement | null;
    onclick: () => void;
  }

  let { offen, mitZustand, knopf = $bindable(null), onclick }: Props = $props();

  const zustand = $derived(mitZustand ? kopfZustand(aktuelleSpeicherAnzeige(), aktuelleNetzLage()) : null);
  const name = $derived(zustand?.stufe ? T.kopf.seitenmenueMit(zustand.texte) : T.kopf.seitenmenue);
  const ansage = $derived.by(() => {
    const anzeige = mitZustand ? aktuelleSpeicherAnzeige() : null;
    if (!anzeige) return '';
    return 'text' in anzeige && anzeige.text ? anzeige.text : 'titel' in anzeige ? anzeige.titel : '';
  });
</script>

<button bind:this={knopf} class="kt-symbolknopf menueknopf" class:aktiv={offen} title={name} aria-label={name}
  aria-haspopup="menu" aria-expanded={offen} {onclick}>
  <i class="fa-solid fa-ellipsis"></i>
  {#if zustand?.stufe}<span class="punkt {zustand.stufe}" aria-hidden="true"></span>{/if}
</button>
{#if mitZustand}<span class="kt-unsichtbar" aria-live="polite">{ansage}</span>{/if}

<style>
  .menueknopf { position: relative; }
  /* Oben rechts am Symbol, ohne Ring oder Schein; die Größe wie der Punkt im Speicherzustand. */
  .punkt {
    position: absolute;
    top: calc(50% - 0.6rem);
    left: calc(50% + 0.4rem);
    width: 0.45rem;
    height: 0.45rem;
    border-radius: 50%;
    pointer-events: none;
  }
  .ruhig { background: var(--kt-platzhalter); }
  .merklich { background: var(--kt-akzent); }
  .deutlich { background: var(--kt-gefahr); }
</style>
