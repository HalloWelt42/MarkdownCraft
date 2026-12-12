<!-- Alle Befehle mit Kürzel aus dem Register, nach Gruppen, mit Filter. -->
<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import { onMount } from 'svelte';
  import { alleBefehle, beiRegisterAenderung, gueltigesKuerzel, type Befehl, type BefehlsGruppe } from '../../kern/befehle';
  import { T } from '../../texte/huelle';
  import Tasten from '../bausteine/Tasten.svelte';
  import { bewertung } from '../logik/palette';
  import { zweitKuerzelVon } from '../logik/zweitKuerzel';

  let { anfangsFokus = false }: { anfangsFokus?: boolean } = $props();

  const REIHENFOLGE: BefehlsGruppe[] = ['navigation', 'datei', 'bearbeiten', 'format', 'einfuegen', 'ansicht', 'hilfe'];

  let befehle = $state.raw<Befehl[]>(alleBefehle());
  let filter = $state('');

  onMount(() => beiRegisterAenderung(() => (befehle = alleBefehle())));

  interface Zeile {
    befehl: Befehl;
    kuerzel: string[];
  }

  const gruppen = $derived.by(() => {
    const zeilen: Zeile[] = befehle
      .map((b) => {
        const haupt = gueltigesKuerzel(b.kuerzel);
        const weitere = zweitKuerzelVon(b.id).filter((k) => k !== haupt);
        return { befehl: b, kuerzel: haupt ? [haupt, ...weitere] : weitere };
      })
      .filter((z) => z.kuerzel.length > 0)
      .filter((z) => !filter.trim() || bewertung(z.befehl.titel, [...(z.befehl.suchwoerter ?? []), z.befehl.hinweis ?? ''], filter) > 0);
    return REIHENFOLGE.map((g) => ({ gruppe: g, zeilen: zeilen.filter((z) => z.befehl.gruppe === g) })).filter((g) => g.zeilen.length > 0);
  });
</script>

<div class="kuerzel">
  <input use:tastatur={'suche'} class="kt-eingabe filter" bind:value={filter} placeholder={T.kuerzel.filter} aria-label={T.kuerzel.filter} data-anfang={anfangsFokus ? 'filter' : undefined} />
  {#each gruppen as g (g.gruppe)}
    <section>
      <h3>{T.kuerzel.gruppen[g.gruppe]}</h3>
      <ul>
        {#each g.zeilen as z (z.befehl.id)}
          <li>
            <span class="titel">{z.befehl.titel}{#if z.befehl.hinweis}<span class="hinweis">{z.befehl.hinweis}</span>{/if}</span>
            <span class="tasten">
              {#each z.kuerzel as k, i (k)}
                {#if i > 0}<span class="oder">{T.kuerzel.oder}</span>{/if}
                <Tasten kuerzel={k} />
              {/each}
            </span>
          </li>
        {/each}
      </ul>
    </section>
  {/each}
  {#if gruppen.length === 0}
    <p class="leer">{T.kuerzel.keine}</p>
  {/if}
</div>

<style>
  .filter { margin-bottom: var(--kt-abstand-3); }
  section + section { margin-top: var(--kt-abstand-4); }
  h3 {
    margin: 0 0 var(--kt-abstand-1);
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--kt-text-gedimmt);
  }
  ul { list-style: none; margin: 0; padding: 0; }
  li {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--kt-abstand-2);
    min-height: var(--kt-zeile);
    padding: var(--kt-abstand-1) 0;
    border-bottom: 1px solid var(--kt-linie);
    font-size: 0.9rem;
  }
  .titel { flex: 1 1 10rem; min-width: 0; }
  .tasten { display: inline-flex; align-items: center; flex-wrap: wrap; gap: var(--kt-abstand-1); }
  .oder { color: var(--kt-text-gedimmt); font-size: 0.75rem; }
  .leer { color: var(--kt-text-gedimmt); }
  .hinweis { margin-left: var(--kt-abstand-2); color: var(--kt-text-gedimmt); font-size: 0.8rem; }
</style>
