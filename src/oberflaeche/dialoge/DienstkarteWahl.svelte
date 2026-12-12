<!--
  Karte aus einem eigenen Dienst einfügen: Suche im Dienst über den Sync-Dienst, Treffer mit kleinem Bild,
  Titel und Angaben. Tippen wählt, Doppelklick oder Enter fügt ein (im Suchfeld der gewählte Treffer, auf einem Treffer mit
  Fokus dieser), Pfeiltasten wechseln den Treffer (auf einem Treffer wandert der Fokus mit). Enter mit Umschalt zählt wie
  Enter, mit Strg, Befehl oder Wahl und beim Umwandeln einer Eingabe (IME) fügt es nichts ein. Die kleinen Bilder kommen
  vom Sync-Dienst und gelten nur, solange der Dialog offen ist.
-->
<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import { imeTaste } from '../../kern/befehle';
  import { tastatur } from '../../kern/tastaturart';
  import { anbindungen } from '../../kern/anbindungen.svelte';
  import { angabenTexte, dienstSymbol, type DienstTreffer, type DienstkartenArt } from '../../kern/dienstkarten';
  import type { DienstkartenWahl } from '../../editor/vertrag';
  import { T } from '../../texte/huelle';
  import Dialog from '../bausteine/Dialog.svelte';

  let { dienst, antwort }: { dienst: DienstkartenArt; antwort: (wahl: DienstkartenWahl | null) => void } = $props();

  /** So lange nach dem letzten Tastendruck wartet die Suche, damit nicht jeder Buchstabe den Dienst fragt. */
  const WARTEN_MS = 250;

  let suche = $state('');
  let treffer = $state<DienstTreffer[]>([]);
  let zustand = $state<'still' | 'sucht' | 'fertig' | 'fehler'>('still');
  let fehler = $state('');
  let gewaehlt = $state(0);
  /** Anzeigeadressen der kleinen Bilder je Kennung. */
  let bilder = $state<Record<string, string>>({});
  let liste = $state<HTMLUListElement>();

  let laufend: AbortController | null = null;
  let zeitgeber: ReturnType<typeof setTimeout> | undefined;
  /** Eine Suche ist geplant, aber noch nicht abgeschickt. */
  let wartet = false;
  let zu = false;
  const angefragt = new Set<string>();
  const symbol = $derived(dienstSymbol(dienst) ?? 'fa-solid fa-link');

  async function bildLaden(kennung: string): Promise<void> {
    if (angefragt.has(kennung)) return;
    angefragt.add(kennung);
    try {
      const daten = await anbindungen.kartenBild(dienst, kennung, laufend?.signal);
      if (!zu) bilder[kennung] = URL.createObjectURL(daten);
    } catch {
      // Ohne Bild steht das Symbol des Dienstes da.
      angefragt.delete(kennung);
    }
  }

  async function suchen(text: string): Promise<void> {
    clearTimeout(zeitgeber);
    wartet = false;
    laufend?.abort();
    const steuerung = new AbortController();
    laufend = steuerung;
    zustand = 'sucht';
    try {
      const gefunden = await anbindungen.kartenSuchen(dienst, text, steuerung.signal);
      if (steuerung.signal.aborted || zu) return;
      treffer = gefunden;
      gewaehlt = 0;
      zustand = 'fertig';
      for (const t of gefunden) if (t.bild) void bildLaden(t.bild);
    } catch (f) {
      if (steuerung.signal.aborted || zu) return;
      treffer = [];
      fehler = f instanceof Error && f.message ? f.message : T.dienstkarte.keine;
      zustand = 'fehler';
    }
  }

  function eingabe(): void {
    clearTimeout(zeitgeber);
    const text = suche.trim();
    if (!text) {
      wartet = false;
      laufend?.abort();
      treffer = [];
      zustand = 'still';
      return;
    }
    wartet = true;
    zeitgeber = setTimeout(() => void suchen(text), WARTEN_MS);
  }

  function einfuegen(index: number = gewaehlt): void {
    const t = treffer[index];
    if (t) antwort({ adresse: t.adresse, titel: t.titel });
  }

  /** Wählt einen Treffer; `fokus`: auch den Fokus dorthin (wenn er schon auf einem Treffer stand). */
  async function waehlen(index: number, fokus = false): Promise<void> {
    gewaehlt = Math.max(0, Math.min(treffer.length - 1, index));
    await tick();
    const ziel = liste?.querySelector<HTMLElement>('.gewaehlt');
    ziel?.scrollIntoView({ block: 'nearest' });
    if (fokus) ziel?.focus();
  }

  /** Schritt einer Pfeiltaste durch die Treffer; 0 für jede andere Taste. */
  function schritt(e: KeyboardEvent): number {
    return e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
  }

  /**
   * Fügt diese Taste ein? Enter, auch mit Umschalt (oft noch vom Tippen gedrückt); nicht mit Strg, Befehl oder Wahl.
   * Im Suchfeld und auf einem Treffer gleich.
   */
  function einfuegeTaste(e: KeyboardEvent): boolean {
    return e.key === 'Enter' && !e.altKey && !e.ctrlKey && !e.metaKey;
  }

  function tasten(e: KeyboardEvent): void {
    // Beim Umwandeln einer Eingabe (IME) gehören Enter und Pfeile der Umwandlung.
    if (imeTaste(e)) return;
    if (schritt(e)) {
      e.preventDefault();
      void waehlen(gewaehlt + schritt(e));
    } else if (einfuegeTaste(e)) {
      e.preventDefault();
      // Noch nicht gesucht (Enter vor Ablauf der Wartezeit): gleich suchen statt einen alten Treffer einzufügen.
      if (wartet) void suchen(suche.trim());
      else if (zustand === 'fertig') einfuegen();
    }
  }

  /** Auf einem Treffer mit Fokus: Enter fügt genau ihn ein (statt ihn nur zu wählen, wie es der Klick täte), Pfeile gehen weiter. */
  function trefferTaste(e: KeyboardEvent, index: number): void {
    if (imeTaste(e)) return;
    if (schritt(e)) {
      e.preventDefault();
      void waehlen(index + schritt(e), true);
    } else if (einfuegeTaste(e)) {
      e.preventDefault();
      einfuegen(index);
    }
  }

  onDestroy(() => {
    zu = true;
    clearTimeout(zeitgeber);
    laufend?.abort();
    for (const adresse of Object.values(bilder)) URL.revokeObjectURL(adresse);
  });
</script>

<Dialog titel={T.dienstkarte.titel[dienst]} onschliessen={() => antwort(null)} breite="mittel">
  <div class="suche">
    <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
    <input use:tastatur={'suche'} class="kt-eingabe" type="search" bind:value={suche} oninput={eingabe} onkeydown={tasten}
      placeholder={T.dienstkarte.suche[dienst]} aria-label={T.dienstkarte.suche[dienst]} data-anfang="suche" />
    {#if zustand === 'sucht'}<i class="fa-solid fa-circle-notch fa-spin laeuft" role="img" aria-label={T.dienstkarte.sucht}></i>{/if}
  </div>

  {#if zustand === 'still'}
    <p class="leer">{T.dienstkarte.hinweis}</p>
  {:else if zustand === 'fehler'}
    <p class="leer fehler" role="alert">{fehler}</p>
  {:else if zustand === 'fertig' && treffer.length === 0}
    <p class="leer">{T.dienstkarte.keine}</p>
  {:else}
    <ul class="treffer" bind:this={liste} aria-label={T.dienstkarte.treffer} aria-busy={zustand === 'sucht'}>
      {#each treffer as t, i (t.adresse)}
        <li>
          <button class="eintrag" class:gewaehlt={i === gewaehlt} aria-pressed={i === gewaehlt} title={t.adresse}
            onclick={() => (gewaehlt = i)} ondblclick={() => einfuegen(i)} onkeydown={(e) => trefferTaste(e, i)}>
            <span class="bild" aria-hidden="true">
              {#if t.bild && bilder[t.bild]}<img src={bilder[t.bild]} alt="" />{:else}<i class={symbol}></i>{/if}
            </span>
            <span class="text">
              <span class="titel">{t.titel}</span>
              <span class="angaben">
                {#each angabenTexte(t.angaben, true) as angabe (angabe.titel)}
                  <span class="angabe" title={angabe.titel}><i class={angabe.symbol} aria-hidden="true"></i>{angabe.text}</span>
                {/each}
              </span>
            </span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}

  {#snippet fuss()}
    <button class="kt-knopf" onclick={() => antwort(null)}>{T.dialog.abbrechen}</button>
    <button class="kt-knopf primaer" disabled={zustand !== 'fertig' || !treffer[gewaehlt]} onclick={() => einfuegen()}>{T.dienstkarte.einfuegen}</button>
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
  .laeuft { flex: none; }
  .treffer { list-style: none; margin: 0; padding: 0; max-height: 55vh; overflow-y: auto; }
  .eintrag {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-3);
    width: 100%;
    min-height: max(var(--kt-zeile), var(--kt-tippziel));
    padding: var(--kt-abstand-1) var(--kt-abstand-2);
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-text);
    text-align: left;
  }
  .eintrag:hover, .eintrag:focus-visible { background: var(--kt-flaeche-hover); outline: none; }
  .eintrag.gewaehlt { background: var(--kt-flaeche-aktiv); }
  .bild {
    flex: none;
    display: grid;
    place-items: center;
    width: 4.5rem;
    aspect-ratio: 16 / 10;
    overflow: hidden;
    border-radius: 3px;
    background: var(--kt-flaeche-leiste);
    color: var(--kt-symbol);
  }
  .bild img { display: block; width: 100%; height: 100%; object-fit: cover; }
  .text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .titel { font-size: 0.95rem; overflow-wrap: anywhere; }
  .angaben {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--kt-abstand-3);
    color: var(--kt-text-gedimmt);
    font-size: 0.8rem;
  }
  .angabe { display: inline-flex; align-items: baseline; gap: var(--kt-abstand-1); min-width: 0; overflow-wrap: anywhere; }
  .angabe i { color: var(--kt-symbol); font-size: 0.7rem; }
  .leer { margin: 0; padding: var(--kt-abstand-3) var(--kt-abstand-2); color: var(--kt-text-gedimmt); font-size: 0.9rem; }
  .fehler { color: var(--kt-text); }
</style>
