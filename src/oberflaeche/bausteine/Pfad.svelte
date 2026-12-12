<!--
  Pfad einer Datei, ganz lesbar, etwa im Fuß des Seitenmenüs: Er bricht bevorzugt an den Schrägstrichen
  um (jedes Glied steht als Einheit, der Schrägstrich bleibt am Ende seines Glieds), ein Glied, das allein breiter ist
  als die Zeile, bricht in sich um. Gekürzt wird nichts.
-->
<script lang="ts">
  let { pfad }: { pfad: string } = $props();

  const glieder = $derived(pfad.split('/').map((glied, i, alle) => (i < alle.length - 1 ? `${glied}/` : glied)));
</script>

<span class="pfad">{#each glieder as glied, i (i)}<span class="glied">{glied}</span>{/each}</span>

<style>
  .glied { display: inline-block; max-width: 100%; overflow-wrap: anywhere; }
</style>
