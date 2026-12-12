<!-- Farbwahl: Textfarbe und Markierung als Palette mit Namen (Klassen kt-farbe-*, kt-mark-*). -->
<script lang="ts">
  import type { Editor } from '@tiptap/core';
  import { T } from '../../texte/editor-menues';
  import { aktuelleFarbe, FARBEN, farbeSetzen, farbeVerfuegbar, farbTitel, type FarbArt, type FarbId } from './aktionen';

  let { editor, fertig, stand = 0 }: { editor: Editor; fertig: () => void; stand?: number } = $props();

  let hinweis = $state('');

  const FELDER: (FarbId | null)[] = [null, ...FARBEN];
  const arten = $derived.by(() => {
    void stand;
    return (['text', 'markierung'] as FarbArt[]).filter((a) => farbeVerfuegbar(editor, a));
  });

  function waehlen(art: FarbArt, farbe: FarbId | null) {
    fertig();
    farbeSetzen(editor, art, farbe);
  }

  function name(art: FarbArt, farbe: FarbId | null): string {
    if (farbe) return farbTitel(farbe);
    return art === 'text' ? T.farbe.standard : T.farbe.keine;
  }

  function farbeVon(art: FarbArt): FarbId | null {
    void stand;
    return aktuelleFarbe(editor, art);
  }

  function artTitel(art: FarbArt): string {
    return art === 'text' ? T.farbe.text : T.farbe.markierung;
  }
</script>

<div class="palette">
  {#each arten as art (art)}
    {@const aktuell = farbeVon(art)}
    <div class="kt-menue-kopf">{artTitel(art)}</div>
    <div class="raster">
      {#each FELDER as farbe (farbe ?? 'keine')}
        <button
          type="button"
          class="feld {art}"
          class:aktiv={aktuell === farbe}
          style:--feld-text={art === 'text' && farbe ? `var(--kt-farbe-${farbe})` : null}
          style:--feld-flaeche={art === 'markierung' && farbe ? `var(--kt-mark-${farbe})` : null}
          title={name(art, farbe)}
          aria-label={`${artTitel(art)}: ${name(art, farbe)}`}
          role="menuitemradio"
          aria-checked={aktuell === farbe}
          onmousedown={(e) => e.preventDefault()}
          onmouseenter={() => (hinweis = name(art, farbe))}
          onfocus={() => (hinweis = name(art, farbe))}
          onclick={() => waehlen(art, farbe)}
        >
          {#if art === 'markierung' && aktuell === farbe}
            <i class="fa-solid fa-check" aria-hidden="true"></i>
          {:else if art === 'markierung' && !farbe}
            <i class="fa-solid fa-ban" aria-hidden="true"></i>
          {:else}
            A
          {/if}
        </button>
      {/each}
    </div>
  {/each}
  <div class="name kt-gedimmt" aria-hidden="true">{hinweis || ' '}</div>
</div>

<style>
  .palette {
    padding: 0 var(--kt-abstand-1) var(--kt-abstand-1);
  }
  .raster {
    display: grid;
    grid-template-columns: repeat(5, var(--kt-knopf));
    gap: 2px;
    padding: 0 var(--kt-abstand-2);
  }
  .feld {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--kt-knopf);
    height: var(--kt-knopf);
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    font-weight: 600;
    font-size: 0.95rem;
  }
  .feld.text {
    color: var(--feld-text, var(--kt-text));
  }
  .feld.text:hover,
  .feld.text:focus-visible {
    background: var(--kt-flaeche-hover);
  }
  .feld.text.aktiv {
    background: var(--kt-flaeche-aktiv);
  }
  .feld.markierung {
    background: var(--feld-flaeche, var(--kt-flaeche-leiste));
    color: var(--kt-text);
  }
  .feld.markierung:hover,
  .feld.markierung:focus-visible {
    filter: brightness(0.94);
  }
  .feld.markierung i {
    font-size: 0.8rem;
    color: var(--kt-text-gedimmt);
  }
  .name {
    padding: var(--kt-abstand-1) var(--kt-abstand-3) 0;
    font-size: 0.75rem;
    min-height: 1.25rem;
  }
</style>
