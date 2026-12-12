<!--
  Wahl des Seitensymbols: Suchfeld, das Emoji-Raster des Editors (zuletzt gewählt vorn) und "Entfernen",
  wenn schon ein Symbol gesetzt ist. Pfeiltasten wandern im Raster, Enter wählt, Escape schließt. Mit dem Finger öffnet
  sich die Bildschirmtastatur erst beim Tipp ins Suchfeld.
-->
<script lang="ts">
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import { onMount } from 'svelte';
  import { EmojiRaster, emojiAbschnitte } from '../../editor/erweiterungen/medien/bedienung/emoji-auswahl';
  import { emojiBenutzt, emojiSuchen } from '../../editor/erweiterungen/medien/emoji-daten';
  import { tastatur } from '../../kern/tastaturart';
  import { T } from '../../texte/huelle';
  import { hatMaus } from '../schreibseite/geraet';
  import Schwebend from './Schwebend.svelte';

  interface Props {
    anker: HTMLElement | null;
    /** Gesetztes Symbol; dann gibt es "Entfernen". */
    symbol?: string;
    onwahl: (symbol: string | null) => void;
    onschliessen: () => void;
  }

  let { anker, symbol, onwahl, onschliessen }: Props = $props();

  const raster = new EmojiRaster(false);
  const mitMaus = hatMaus();
  let ort: HTMLDivElement;
  let anfrage = $state('');

  function waehlen(zeichen: string | null): void {
    if (zeichen) emojiBenutzt(zeichen);
    onschliessen();
    onwahl(zeichen);
  }

  $effect(() => {
    raster.zeigen(emojiAbschnitte(anfrage, emojiSuchen(anfrage)), (eintrag) => waehlen(eintrag.emoji ?? null));
  });

  function tasten(e: KeyboardEvent): void {
    if (e.key === 'Tab') return;
    if (raster.taste(e)) e.preventDefault();
  }

  onMount(() => {
    ort.append(raster.element);
  });
</script>

<Schwebend {anker} {onschliessen} art="popover" lage="unten-links" beschriftung={T.seite.symbolAendern} klasse="symbolwahl">
  <input use:tastatur={'suche'}
    bind:value={anfrage}
    class="kt-eingabe suche"
    type="search"
    placeholder={T.seite.symbolSuchen}
    aria-label={T.seite.symbolSuchen}
    data-erster-fokus={mitMaus ? '' : undefined}
    onkeydown={tasten}
  />
  <div class="raster" bind:this={ort}></div>
  {#if symbol}
    <hr class="kt-trenner" />
    <MenueEintrag symbol="fa-regular fa-trash-can" titel={T.seite.symbolEntfernen} onclick={() => waehlen(null)} />
  {/if}
</Schwebend>

<style>
  :global(.symbolwahl) {
    display: flex;
    flex-direction: column;
    gap: var(--kt-abstand-1);
    padding: var(--kt-abstand-2);
  }
  .suche { width: 100%; }
  .raster {
    max-height: 15rem;
    overflow-y: auto;
  }
</style>
