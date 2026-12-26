<!--
  Textstellen aus BücherFreunde einfügen: Suche in allen Markierungen, ohne Suchwort die neuesten. Mehrere lassen
  sich ankreuzen, auch über mehrere Suchen; eingefügt wird in der Reihenfolge des Ankreuzens. Pfeiltasten wandern durch die
  Treffer, die Leertaste kreuzt an, Enter fügt ein.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { imeTaste } from '../../kern/befehle';
  import { tastatur } from '../../kern/tastaturart';
  import { anbindungen } from '../../kern/anbindungen.svelte';
  import type { Textstelle } from '../../kern/textstellen';
  import { T } from '../../texte/huelle';
  import Dialog from '../bausteine/Dialog.svelte';

  let { antwort }: { antwort: (wahl: Textstelle[] | null) => void } = $props();

  /** So lange nach dem letzten Tastendruck wartet die Suche, damit nicht jeder Buchstabe den Dienst fragt. */
  const WARTEN_MS = 250;

  let suche = $state('');
  let treffer = $state.raw<Textstelle[]>([]);
  let gewaehlt = $state.raw<Textstelle[]>([]);
  let zustand = $state<'sucht' | 'fertig' | 'fehler'>('sucht');
  let fehler = $state('');
  let liste = $state<HTMLUListElement>();
  let laufend: AbortController | null = null;
  let zeitgeber: ReturnType<typeof setTimeout> | undefined;

  const angekreuzt = $derived(new Set(gewaehlt.map((t) => t.id)));

  async function suchen(): Promise<void> {
    laufend?.abort();
    const { signal } = (laufend = new AbortController());
    zustand = 'sucht';
    try {
      const gefunden = await anbindungen.textstellenSuchen(suche.trim(), signal);
      if (signal.aborted) return;
      treffer = gefunden;
      zustand = 'fertig';
    } catch (f) {
      if (signal.aborted) return;
      fehler = f instanceof Error && f.message ? f.message : T.textstellen.keine;
      zustand = 'fehler';
    }
  }

  function eingabe(): void {
    clearTimeout(zeitgeber);
    zeitgeber = setTimeout(() => void suchen(), WARTEN_MS);
  }

  function ankreuzen(t: Textstelle): void {
    gewaehlt = angekreuzt.has(t.id) ? gewaehlt.filter((g) => g.id !== t.id) : [...gewaehlt, t];
  }

  function einfuegen(): void {
    if (gewaehlt.length) antwort(gewaehlt);
  }

  function tasten(e: KeyboardEvent): void {
    if (imeTaste(e)) return;
    const richtung = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (richtung) {
      const felder = [...(liste?.querySelectorAll<HTMLInputElement>('input') ?? [])];
      const ziel = felder[felder.indexOf(e.target as HTMLInputElement) + richtung];
      e.preventDefault();
      ziel?.focus();
      ziel?.closest('li')?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && !e.altKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      einfuegen();
    }
  }

  onMount(() => {
    void suchen();
    return () => {
      clearTimeout(zeitgeber);
      laufend?.abort();
    };
  });
</script>

<Dialog titel={T.textstellen.titel} onschliessen={() => antwort(null)} breite="mittel">
  <div class="suche">
    <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
    <input use:tastatur={'suche'} class="kt-eingabe" type="search" bind:value={suche} oninput={eingabe} onkeydown={tasten}
      placeholder={T.textstellen.suche} aria-label={T.textstellen.suche} data-anfang="suche" />
  </div>

  <!-- Feste Höhe: Beim Suchen springt nichts, die alten Treffer stehen, bis die neuen da sind -->
  <div class="flaeche" aria-busy={zustand === 'sucht'}>
    {#if zustand === 'fehler'}
      <p class="leer fehler" role="alert">{fehler}</p>
    {:else if treffer.length === 0}
      <p class="leer">{zustand === 'sucht' ? T.textstellen.sucht : suche.trim() ? T.textstellen.keine : T.textstellen.leer}</p>
    {:else}
      <ul class="treffer" bind:this={liste} aria-label={T.textstellen.treffer}>
        {#each treffer as t (t.id)}
          <li>
            <label class="eintrag" class:gewaehlt={angekreuzt.has(t.id)}>
              <input type="checkbox" checked={angekreuzt.has(t.id)} onchange={() => ankreuzen(t)} onkeydown={tasten} />
              <span class="text">
                <span class="zitat"><mark style:--f={t.farbe ?? '#ffee58'}>{t.text}</mark></span>
                <span class="angaben">
                  <span class="angabe"><i class="fa-solid fa-book" aria-hidden="true"></i>{t.buch}</span>
                  {#if t.ort}<span class="angabe">{t.ort}</span>{/if}
                  {#if t.name || t.notiz}<span class="angabe"><i class="fa-solid fa-pen" aria-hidden="true"></i>{[t.name, t.notiz].filter(Boolean).join(': ')}</span>{/if}
                </span>
              </span>
            </label>
          </li>
        {/each}
      </ul>
    {/if}
  </div>

  {#snippet fuss()}
    <button class="kt-knopf" onclick={() => antwort(null)}>{T.dialog.abbrechen}</button>
    <button class="kt-knopf primaer" disabled={!gewaehlt.length} onclick={einfuegen}>{gewaehlt.length > 1 ? T.textstellen.mehrereEinfuegen(gewaehlt.length) : T.textstellen.einfuegen}</button>
  {/snippet}
</Dialog>

<style>
  .suche {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    margin-bottom: var(--kt-abstand-2);
    color: var(--kt-symbol);
  }
  .suche input { flex: 1; min-width: 0; }
  .flaeche { height: min(50vh, 26rem); overflow-y: auto; overscroll-behavior: contain; }
  .treffer { list-style: none; margin: 0; padding: 0; }
  .eintrag {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: var(--kt-abstand-3);
    align-items: start;
    min-height: max(var(--kt-zeile), var(--kt-tippziel));
    padding: var(--kt-abstand-2);
    border-radius: 4px;
    color: var(--kt-text);
    cursor: pointer;
  }
  .eintrag:hover, .eintrag:has(:focus-visible) { background: var(--kt-flaeche-hover); }
  .eintrag.gewaehlt { background: var(--kt-flaeche-aktiv); }
  .eintrag input { width: 1.1rem; height: 1.1rem; margin: 0.2rem 0 0; accent-color: var(--kt-akzent); }
  .eintrag input:focus-visible { outline: none; }
  .text { display: flex; flex-direction: column; gap: var(--kt-abstand-1); min-width: 0; }
  .zitat {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 4;
    line-clamp: 4;
    overflow: hidden;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .zitat mark { padding: 0.1em 0.15em; background: color-mix(in srgb, var(--f) 40%, transparent); color: inherit; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
  .angaben {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--kt-abstand-3);
    color: var(--kt-text-gedimmt);
    font-size: 0.85rem;
  }
  .angabe { display: inline-flex; align-items: baseline; gap: var(--kt-abstand-1); min-width: 0; overflow-wrap: anywhere; }
  .angabe i { color: var(--kt-symbol); font-size: 0.75rem; }
  .leer { margin: 0; padding: var(--kt-abstand-3) var(--kt-abstand-2); color: var(--kt-text-gedimmt); font-size: 0.9rem; }
  .fehler { color: var(--kt-text); }
</style>
