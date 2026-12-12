<script lang="ts">
  import type { Listenwahl } from './listenwahl.svelte';
  import type { LinkVorschlag } from './links';
  import VorschlagsListe from './VorschlagsListe.svelte';

  let { liste, kennung }: { liste: Listenwahl<LinkVorschlag>; kennung: string } = $props();
</script>

<div class="kt-schwebend kt-menue seiten">
  <VorschlagsListe {liste} {kennung} />
</div>

<style>
  .seiten {
    width: 20rem;
    max-width: calc(100vw - 1rem);
    max-height: 22rem;
    overflow-y: auto;
  }
</style>
