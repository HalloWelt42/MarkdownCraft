<!--
  Schmale Leiste direkt über der Bildschirmtastatur, solange die Tastatur offen ist und im Inhalt der Seite
  geschrieben wird. Im Editor stehen davor die Werkzeuge der Werkzeugleiste in einer Zeile (rollt waagrecht, "Einfügen"
  vorn), in Titel, Quelltext und Textfläche nur die Taste "Tastatur ausblenden". Sie steht immer ganz rechts.
-->
<script lang="ts">
  import Werkzeugleiste from '../../editor/menues/Werkzeugleiste.svelte';
  import { ausfuehren } from '../../kern/befehle';
  import { T } from '../../texte/huelle';
  import FesterEditor from '../bausteine/FesterEditor.svelte';
  import { sitzung } from '../zustand/sitzung.svelte';
  import { tastatur } from '../zustand/tastatur.svelte';
  import { leisteUnten } from '../bausteine/schicht.svelte';

  const editor = $derived(sitzung.editor);
  const mitWerkzeugen = $derived(!!editor && tastatur.feld === 'editor' && sitzung.ansicht === 'bearbeiten');
</script>

<!-- Meldungen stehen über der Leiste, nie auf ihr. -->
<div class="tastaturleiste kt-nicht-drucken" role="toolbar" aria-label={T.tastatur.leiste} use:leisteUnten>
  <div class="werkzeuge">
    {#if mitWerkzeugen && editor}
      {#key editor}
        <FesterEditor {editor}>
          {#snippet children(ed)}<Werkzeugleiste editor={ed} schmal />{/snippet}
        </FesterEditor>
      {/key}
    {/if}
  </div>
  <button
    type="button"
    class="kt-symbolknopf weg"
    title={T.befehle.tastaturWeg}
    aria-label={T.befehle.tastaturWeg}
    onmousedown={(e) => e.preventDefault()}
    onclick={() => ausfuehren('bearbeiten.tastaturWeg')}
  >
    <i class="fa-regular fa-keyboard" aria-hidden="true"></i><i class="fa-solid fa-angle-down klein" aria-hidden="true"></i>
  </button>
</div>

<style>
  .tastaturleiste {
    flex: none;
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-1);
    min-width: 0;
    padding: 2px var(--kt-rand-telefon, var(--kt-abstand-2));
    border-top: 1px solid var(--kt-linie);
    background: var(--kt-flaeche-leiste, var(--kt-flaeche-inhalt));
  }
  .werkzeuge {
    flex: 1;
    min-width: 0;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scrollbar-width: none;
  }
  .werkzeuge::-webkit-scrollbar {
    display: none;
  }
  .weg {
    flex: none;
    gap: 2px;
    width: auto;
    padding: 0 var(--kt-abstand-2);
  }
  .klein {
    font-size: 0.7rem;
  }
</style>
