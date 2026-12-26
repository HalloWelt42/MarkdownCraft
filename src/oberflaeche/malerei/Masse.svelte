<!-- Maße der entstehenden oder gewählten Form. Eine Ziffer auf der Malfläche landet gleich im ersten Feld. -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { feldart, FELDNAMEN, STELLEN, type Feldname } from '../../malerei/konstruktion/masse';
  import { M } from '../../texte/malerei';
  import type { Studio } from './studio.svelte';
  import Zahlfeld from './Zahlfeld.svelte';

  /** `erste`: nimmt Ziffern von der Malfläche an; das gilt für die Leiste unten, nicht für das Feld. */
  let { studio, erste = false }: { studio: Studio; erste?: boolean } = $props();

  const k = $derived(studio.konstruktion);
  const masse = $derived(k.masse);
  const da = $derived(FELDNAMEN.filter((f) => masse[f] !== undefined));
  const massstab = $derived(studio.bild.massstab);
  const teiler = (f: Feldname): number => (feldart(f) === 'laenge' ? massstab.px : 1);
  const felder = $state<Partial<Record<Feldname, Zahlfeld>>>({});

  onMount(() => {
    if (!erste) return;
    const an = (z: string): void => felder[da[0]]?.beginnen(z);
    studio.konstruktion.zifferAn = an;
    return () => {
      if (studio.konstruktion.zifferAn === an) studio.konstruktion.zifferAn = null;
    };
  });
</script>

{#each da as f (f)}
  <Zahlfeld bind:this={felder[f]} beschriftung={M.konstruktion.masse[f]} wert={(masse[f] ?? 0) / teiler(f)} laufend={!!k.entwurf}
    einheit={feldart(f) === 'laenge' ? massstab.einheit : feldart(f) === 'winkel' ? '°' : ''} stellen={feldart(f) === 'laenge' ? STELLEN[massstab.einheit] : feldart(f) === 'winkel' ? 1 : 0}
    onwert={(w) => k.massEingeben(f, w * teiler(f))} onfertig={() => k.abschliessen()} />
{/each}
