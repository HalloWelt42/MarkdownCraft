<!--
  Speicherzustand im Kopf: "Gespeichert 22:41" mit Häkchen, "Speichert ...", "Wartet auf Netz", ein Punkt,
  solange automatisches Speichern gleich dran ist; "Nicht gespeichert" mit Ursache und Taste "Speichern", wenn
  automatisches Speichern hier aus ist. Fehler und Konflikt deutlich mit Knopf. Schmal stehen nur Symbol und Uhrzeit,
  die Ursache zeigt ein Tipp aufs Symbol als Meldung.
-->
<script lang="ts">
  import { befehl, kuerzelText } from '../../kern/befehle';
  import { T } from '../../texte/huelle';
  import { dialogOeffnen } from '../zustand/dialoge.svelte';
  import { melden } from '../zustand/meldungen.svelte';
  import * as aktion from '../dienste/aktionen';
  import { aktuelleSpeicherAnzeige } from './kopfzustand.svelte';

  /** Die Uhrzeit "Gespeichert 22:41" bleibt gleich; für "heute" oder ein Datum reicht ein Takt je Minute. */
  let jetzt = $state(Date.now());
  $effect(() => {
    const takt = setInterval(() => (jetzt = Date.now()), 60_000);
    return () => clearInterval(takt);
  });
  const anzeige = $derived(aktuelleSpeicherAnzeige(jetzt));
  const kuerzel = $derived(kuerzelText(befehl('datei.speichern')?.kuerzel?.alle ?? 'Mod+S'));
</script>

{#if anzeige}
  <div class="zustand" aria-live="polite">
    {#if anzeige.art === 'gespeichert'}
      <span class="ruhig" title={anzeige.titel}>
        <i class="fa-solid fa-check" aria-hidden="true"></i>
        {#if anzeige.text}<span class="text">{anzeige.text}</span>{:else}<span class="kt-unsichtbar">{anzeige.titel}</span>{/if}
      </span>
    {:else if anzeige.art === 'speichert'}
      <span class="ruhig"><i class="fa-solid fa-arrows-rotate" aria-hidden="true"></i><span class="text">{anzeige.text}</span></span>
    {:else if anzeige.art === 'wartet'}
      <button class="ruhig zeiger" title={anzeige.titel} onclick={() => melden(anzeige.titel, 'info')}>
        <i class="fa-solid fa-cloud-arrow-up" aria-hidden="true"></i><span class="text">{anzeige.text}</span>
      </button>
    {:else if anzeige.art === 'gleich'}
      <span class="ruhig" title={anzeige.titel}><span class="punkt"></span><span class="kt-unsichtbar">{anzeige.titel}</span></span>
    {:else if anzeige.art === 'nicht'}
      <button class="merklich zeiger" title={anzeige.ursache} aria-label="{anzeige.text}. {anzeige.ursache}" onclick={() => melden(anzeige.ursache, 'info')}>
        <span class="punkt voll"></span><span class="lang">{anzeige.text}</span>
      </button>
      {#if anzeige.speichern}
        <button class="kt-knopf flach knopf" title={T.speichern.jetztTitel(kuerzel)} onclick={aktion.jetztSpeichern}>
          <i class="fa-regular fa-floppy-disk"></i><span class="lang">{T.speichern.jetzt}</span>
        </button>
      {/if}
    {:else if anzeige.art === 'fehler'}
      <button class="deutlich zeiger" title={anzeige.ursache} aria-label="{anzeige.text}. {anzeige.ursache}" onclick={() => melden(anzeige.ursache, 'fehler')}>
        <i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i><span class="lang">{anzeige.text}</span>
      </button>
      <button class="kt-knopf flach knopf gefahr" onclick={aktion.jetztSpeichern}>{T.kopf.erneut}</button>
    {:else if anzeige.art === 'konflikt'}
      <span class="deutlich"><i class="fa-solid fa-code-compare"></i><span class="lang">{anzeige.text}</span></span>
      <button class="kt-knopf flach knopf gefahr" onclick={() => dialogOeffnen({ art: 'konflikt' })}>{T.kopf.loesen}</button>
    {/if}
  </div>
{/if}

<style>
  .zustand {
    display: inline-flex;
    align-items: center;
    gap: var(--kt-abstand-1);
    flex: none;
    min-width: 1.5rem;
    justify-content: center;
  }
  .ruhig, .merklich, .deutlich {
    display: inline-flex;
    align-items: center;
    gap: var(--kt-abstand-1);
    padding: 0;
    border: 0;
    background: transparent;
    font: inherit;
    white-space: nowrap;
  }
  .ruhig { color: var(--kt-platzhalter); font-size: 0.8rem; }
  .merklich { color: var(--kt-text-leiste); font-size: 0.85rem; font-weight: 500; }
  .deutlich { color: var(--kt-gefahr); font-size: 0.85rem; font-weight: 600; }
  /* Tippziel für die Ursache auf Touch, ohne Rahmen oder Schein. */
  .zeiger {
    min-height: max(1.5rem, var(--kt-tippziel));
    min-width: var(--kt-tippziel);
    justify-content: center;
    cursor: pointer;
    border-radius: 4px;
  }
  .zeiger:hover, .zeiger:focus-visible { background: var(--kt-flaeche-hover); }
  .punkt {
    flex: none;
    width: 0.45rem;
    height: 0.45rem;
    border-radius: 50%;
    background: var(--kt-platzhalter);
  }
  .punkt.voll { background: var(--kt-akzent); }
  .knopf { min-height: calc(var(--kt-knopf) - 0.25rem); }
  .knopf.gefahr { color: var(--kt-gefahr); }
  @media (max-width: 48rem) {
    .lang { display: none; }
    /* Schmal reicht die Uhrzeit: "Gespeichert" steht dann nur im Titel. */
    .ruhig .text { max-width: 6.5rem; overflow: hidden; text-overflow: ellipsis; }
  }
</style>
