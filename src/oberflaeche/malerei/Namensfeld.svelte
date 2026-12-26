<!-- Einen Namen an Ort und Stelle ändern: Eingabe übernimmt, Escape verwirft. -->
<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import { M } from '../../texte/malerei';

  let { wert, onfertig }: { wert: string; onfertig: (name: string | null) => void } = $props();
  // svelte-ignore state_referenced_locally
  let entwurf = $state(wert);
  let fertig = false;
  function ende(name: string | null): void {
    if (fertig) return;
    fertig = true;
    onfertig(name?.trim() ? name.trim() : null);
  }
  function fokus(el: HTMLInputElement): void {
    el.focus();
    el.select();
  }
</script>

<input use:tastatur={'name'} class="mal-eingabe" type="text" maxlength="60" aria-label={M.name} bind:value={entwurf} use:fokus onblur={() => ende(entwurf)}
  onkeydown={(e) => { if (e.key === 'Enter') ende(entwurf); else if (e.key === 'Escape') { e.stopPropagation(); ende(null); } }} />
