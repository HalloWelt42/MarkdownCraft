<!-- Tonnotizen (Adresse `~tonnotizen`,, Entwurf Tonnotizen 01 und 02): die Liste oder eine einzelne Notiz. -->
<script lang="ts">
  import NotizAnsicht from './NotizAnsicht.svelte';
  import NotizenListe from './NotizenListe.svelte';

  let { id, ordner }: { id?: string; ordner?: string } = $props();
</script>

{#if id}
  {#key id}<NotizAnsicht {id} />{/key}
{:else}
  <NotizenListe {ordner} />
{/if}
