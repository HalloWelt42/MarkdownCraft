<!-- Kleine Taste über einem Vorschlag beim Schreiben: setzt den Wiki-Link auf das erkannte Wort. -->
<script lang="ts">
  import { T } from '../../texte/editor-menues';

  let {
    ziel,
    annehmen,
    behalten,
    loslassen,
  }: {
    ziel: string;
    annehmen: () => void;
    /** Zeiger ist über der Taste: nicht ausblenden. */
    behalten: () => void;
    loslassen: () => void;
  } = $props();
</script>

<div class="kt-schwebend kt-leiste" role="toolbar" aria-label={T.link.verlinken} tabindex="-1" onmouseenter={behalten} onmouseleave={loslassen}>
  <button type="button" class="kt-knopf flach" title={T.link.vorschlag(ziel)} onmousedown={(e) => e.preventDefault()} onclick={annehmen}>
    <i class="fa-solid fa-link" aria-hidden="true"></i>{T.link.verlinken}
  </button>
</div>
