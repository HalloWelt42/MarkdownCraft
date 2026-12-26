<!-- Zeichen einer Mengenrechnung: zwei Kreise, gefüllt ist das Ergebnis. -->
<script lang="ts">
  import type { AuswahlWeise } from '../../malerei/auswahl';

  let { weise }: { weise: AuswahlWeise } = $props();
  const [A, B] = ['M7.5 3.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11z', 'M12.5 3.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11z'];
  // Die Kreise schneiden sich bei x = 10; die Linse dazwischen.
  const LINSE = 'M10 4.1a5.5 5.5 0 0 1 0 9.8a5.5 5.5 0 0 1 0-9.8z';
  const VOLL: Record<AuswahlWeise, string> = { neu: B, dazu: A + B, weg: A + LINSE, schnitt: LINSE, entweder: A + B };
</script>

<svg viewBox="0 0 20 18" aria-hidden="true">
  <path class="voll" d={VOLL[weise]} fill-rule={weise === 'weg' || weise === 'entweder' ? 'evenodd' : 'nonzero'} />
  <path class="rand" d={weise === 'neu' ? B : A + B} />
</svg>

<style>
  svg { width: 1.3em; height: 1.17em; }
  .voll { fill: currentColor; }
  .rand { fill: none; stroke: currentColor; stroke-width: 1.2; }
</style>
