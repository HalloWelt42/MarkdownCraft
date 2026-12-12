<!--
  Netz im Kopf, neben dem Speicherzustand: ohne Netz ein ruhiges Symbol (ein Tipp zeigt, was gerade geht),
  bei abgelaufener Anmeldung die Taste "Anmelden", bei einer neuen Version, die nicht von selbst laden konnte, die
  Taste "Neue Version" (sie liegt schon im Gerät und lädt auch ohne Netz). Dahinter die vorgemerkten Umbauten
  (`Umbauzustand`), überall, wo der Kopf das Netz zeigt. Schmal stehen nur die Symbole; der Name steht dann im
  Titel.
-->
<script lang="ts">
  import { netz } from '../../kern/netz.svelte';
  import { vorrat } from '../../vorrat/anschluss.svelte';
  import { T } from '../../texte/huelle';
  import { melden } from '../zustand/meldungen.svelte';
  import { anmelden, neueVersionLaden } from '../dienste/ohne-netz.svelte';
  import Umbauzustand from './Umbauzustand.svelte';
</script>

{#if netz.zustand === 'ohne_netz'}
  <button class="ruhig zeiger" title={T.netz.ohneNetzTitel} aria-label="{T.netz.ohneNetz}. {T.netz.ohneNetzTitel}"
    onclick={() => melden(T.netz.ohneNetzTitel, 'info')}>
    <i class="fa-solid fa-plug-circle-xmark" aria-hidden="true"></i><span class="lang">{T.netz.ohneNetz}</span>
  </button>
{:else if netz.zustand === 'anmeldung'}
  <button class="kt-knopf flach knopf" title={T.netz.anmeldenTitel} aria-label={T.netz.anmelden} onclick={anmelden}>
    <i class="fa-solid fa-right-to-bracket" aria-hidden="true"></i><span class="lang">{T.netz.anmelden}</span>
  </button>
{/if}
<Umbauzustand />
{#if vorrat.neueVersion}
  <button class="kt-knopf flach knopf" title={T.netz.neueVersionTitel} aria-label={T.netz.neueVersion} onclick={() => void neueVersionLaden()}>
    <i class="fa-solid fa-rotate" aria-hidden="true"></i><span class="lang">{T.netz.neueVersion}</span>
  </button>
{/if}

<style>
  .ruhig {
    display: inline-flex;
    align-items: center;
    gap: var(--kt-abstand-1);
    padding: 0;
    border: 0;
    background: transparent;
    font: inherit;
    font-size: 0.8rem;
    color: var(--kt-platzhalter);
    white-space: nowrap;
  }
  .zeiger {
    min-height: max(1.5rem, var(--kt-tippziel));
    min-width: var(--kt-tippziel);
    justify-content: center;
    cursor: pointer;
    border-radius: 4px;
  }
  .zeiger:hover, .zeiger:focus-visible { background: var(--kt-flaeche-hover); }
  .knopf { min-height: calc(var(--kt-knopf) - 0.25rem); white-space: nowrap; }
  @media (max-width: 48rem) {
    .lang { display: none; }
  }
</style>
