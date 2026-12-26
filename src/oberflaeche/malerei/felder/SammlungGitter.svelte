<!-- Bilder einer Sammlung in Bildarchiv als Kacheln. Beim Nachladen bleiben die alten stehen, damit nichts springt. -->
<script lang="ts">
  import { onDestroy } from 'svelte';
  import { anbindungen, BILDARCHIV } from '../../../kern/anbindungen.svelte';
  import type { SammlungsBild } from '../../../kern/bildsammlung';
  import { M } from '../../../texte/malerei';

  interface Props {
    sammlung: string;
    suche?: string;
    /** Neue Zahl heißt: noch einmal lesen. */
    stand?: number;
    onbild: (b: SammlungsBild) => void;
  }
  let { sammlung, suche = '', stand = 0, onbild }: Props = $props();
  const T = M.sammlung;
  const WARTEN_MS = 250;
  const GLEICHZEITIG = 4;

  let bilder = $state.raw<SammlungsBild[]>([]);
  let gesamt = $state(0);
  let seite = 1;
  let laedt = $state(true);
  let fehler = $state('');
  let laufend: AbortController | null = null;
  /** Anzeigeadressen der kleinen Bilder. */
  let klein = $state<Record<string, string>>({});
  const angefragt = new Set<string>();
  let unterwegs = 0;
  let zu = false;

  async function lesen(nummer: number): Promise<void> {
    laufend?.abort();
    const steuerung = (laufend = new AbortController());
    laedt = true;
    try {
      const s = await anbindungen.sammlungsBilder(sammlung, suche, nummer, T.fehler, steuerung.signal);
      if (steuerung.signal.aborted) return;
      // Kommt beim Blättern ein neues Bild dazu, rutscht das letzte auf die nächste Seite.
      bilder = nummer === 1 ? s.bilder : [...bilder, ...s.bilder.filter((b) => !bilder.some((x) => x.id === b.id))];
      [gesamt, seite, fehler] = [s.gesamt, nummer, ''];
      kleineLaden();
    } catch (f) {
      if (steuerung.signal.aborted) return;
      [bilder, gesamt] = nummer === 1 ? [[], 0] : [bilder, gesamt];
      fehler = f instanceof Error ? f.message : T.fehler.unlesbar;
    }
    laedt = false;
  }
  /** Eine SVG-Grafik zeichnet der Browser selbst klein; als Bild führt sie nichts aus. */
  const kleinHolen = (b: SammlungsBild): Promise<Blob> => (b.vektor ? anbindungen.sammlungsBildHolen(b.id, 'ansehen', T.fehler) : anbindungen.kartenBild(BILDARCHIV, b.id));
  function kleineLaden(): void {
    while (!zu && unterwegs < GLEICHZEITIG) {
      const b = bilder.find((x) => !angefragt.has(x.id));
      if (!b) return;
      angefragt.add(b.id);
      unterwegs++;
      void kleinHolen(b)
        .then((d) => { if (!zu) klein[b.id] = URL.createObjectURL(d); }, () => {})
        .finally(() => { unterwegs--; kleineLaden(); });
    }
  }

  $effect(() => {
    void [sammlung, suche, stand];
    const uhr = setTimeout(() => void lesen(1), suche ? WARTEN_MS : 0);
    return () => clearTimeout(uhr);
  });
  onDestroy(() => {
    zu = true;
    laufend?.abort();
    for (const a of Object.values(klein)) URL.revokeObjectURL(a);
  });
</script>

<div class="gitter" aria-busy={laedt}>
  {#each bilder as b (b.id)}
    <button type="button" title={b.titel} aria-label={b.titel} onclick={() => onbild(b)}>
      {#if klein[b.id]}<img src={klein[b.id]} alt="" draggable="false" />{:else}<i class="fa-regular fa-image" aria-hidden="true"></i>{/if}
      {#if !b.frei}<i class="fa-solid fa-lock ecke" aria-hidden="true"></i>{/if}
    </button>
  {:else}
    <p class="mal-hinweis" role="status">{laedt ? T.laedt : fehler || (suche ? T.nichts : T.leer)}</p>
  {/each}
</div>
{#if bilder.length && fehler}<p class="mal-hinweis" role="status">{fehler}</p>{/if}
{#if bilder.length < gesamt}<button type="button" class="kt-knopf" disabled={laedt} onclick={() => void lesen(seite + 1)}>{T.mehr}</button>{/if}

<style>
  .gitter { display: grid; grid-template-columns: repeat(auto-fill, minmax(68px, 1fr)); grid-auto-rows: max-content; align-content: start; gap: 4px; min-height: 70px; }
  .gitter > button { position: relative; display: grid; place-items: center; aspect-ratio: 1; min-width: 0; padding: 0; border: 0; border-radius: 4px; overflow: hidden; background: var(--kt-flaeche-hover); color: var(--kt-text-gedimmt); }
  .gitter > button:hover, .gitter > button:focus-visible { background: var(--kt-flaeche-aktiv); }
  .gitter > button:hover img, .gitter > button:focus-visible img { opacity: 0.82; }
  .gitter > p { grid-column: 1 / -1; }
  img { display: block; width: 100%; height: 100%; min-height: 0; object-fit: cover; }
  .ecke { position: absolute; right: 0; bottom: 0; padding: 4px; border-radius: 4px 0 0; background: var(--kt-flaeche-schwebend); color: var(--kt-text); font-size: 0.7rem; }
  .kt-knopf { justify-content: center; }
</style>
