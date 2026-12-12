<!--
  Wahl der Papierart: Blanko, Liniert, Kariert, Punktiert, je mit kleiner Vorschau in der gewählten
  Zeilenhöhe. Gemeinsam für das Papier des offenen Blatts und das Anlegen eines Hefts.
-->
<script lang="ts">
  import { papierSvg } from '../../handschrift/format/svg';
  import { neuesBlatt } from '../../handschrift/modell';
  import { PAPIERARTEN, type PapierArt } from '../../handschrift/vorgaben';
  import { T } from '../../texte/huelle';

  interface Props {
    aktiv: PapierArt | null;
    zeilenhoehe?: number;
    /** Benennt die Muster der Vorschau (je Ort eindeutig). */
    kennung: string;
    beschriftung: string;
    waehlen: (art: PapierArt) => void;
  }

  let { aktiv, zeilenhoehe, kennung, beschriftung, waehlen }: Props = $props();

  /** Ausschnitt in Blattpixeln, Zeilenhöhe wie gewählt. */
  function vorschau(art: PapierArt): string {
    const b = neuesBlatt({ art, zeilenhoehe });
    b.breite = 240;
    b.hoehe = 300;
    return papierSvg(b, { linie: 'var(--kt-linie-stark)' }, `${kennung}-${art}`);
  }
</script>

<div class="papiere" role="radiogroup" aria-label={beschriftung}>
  {#each PAPIERARTEN as art (art)}
    <button type="button" class="papier" class:aktiv={aktiv === art} role="radio" aria-checked={aktiv === art} onclick={() => waehlen(art)}>
      <svg viewBox="0 0 240 300" aria-hidden="true">{@html vorschau(art)}</svg>
      <span>{T.schreibseite.papierarten[art]}</span>
    </button>
  {/each}
</div>

<style>
  .papiere { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--kt-abstand-2); }
  .papier {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: var(--kt-abstand-1);
    min-width: 0;
    padding: var(--kt-abstand-1);
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-text-gedimmt);
    font-size: 0.8rem;
  }
  .papier:hover, .papier:focus-visible { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  .papier.aktiv { background: var(--kt-flaeche-aktiv); color: var(--kt-text); font-weight: 600; }
  .papier svg { display: block; width: 100%; height: auto; background: var(--kt-flaeche-inhalt); box-shadow: 0 0 0 1px var(--kt-linie); border-radius: 2px; }
  .papier span { overflow-wrap: anywhere; text-align: center; }
</style>
