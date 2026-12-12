<!-- Wahl nach dem Einfügen einer erkannten Adresse in einen leeren Absatz: Link behalten oder einbetten. -->
<script lang="ts">
  import { T } from '../../texte/editor-menues';

  let { alsLink, alsEinbettung }: { alsLink: () => void; alsEinbettung: () => void } = $props();
</script>

<div class="kt-schwebend kt-leiste" role="toolbar" aria-label={T.link.einfuegenWahl}>
  <button type="button" class="kt-knopf flach" onmousedown={(e) => e.preventDefault()} onclick={alsLink}>
    <i class="fa-solid fa-link" aria-hidden="true"></i>{T.link.alsLink}
  </button>
  <button type="button" class="kt-knopf flach" onmousedown={(e) => e.preventDefault()} onclick={alsEinbettung}>
    <i class="fa-solid fa-photo-film" aria-hidden="true"></i>{T.link.alsEinbettung}
  </button>
</div>
