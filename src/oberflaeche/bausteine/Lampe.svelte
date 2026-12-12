<!-- Zustandslampe eines zentralen Speichers: verbunden oder nicht erreichbar; der Zustand steht auch im Tooltip. -->
<script lang="ts">
  import { T } from '../../texte/huelle';

  let { an }: { an: boolean } = $props();
  const text = $derived(an ? T.speicher.verbunden : T.speicher.getrennt);
</script>

<span class="lampe" class:an title={text} role="img" aria-label={text}></span>

<style>
  .lampe {
    display: inline-block;
    flex: none;
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    background: var(--kt-warnung);
  }
  .lampe.an { background: var(--kt-erfolg); }
</style>
