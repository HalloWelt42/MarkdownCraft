<!--
  Liste als Wert einer Eigenschaft: Einträge als Chips wie die Schlagwörter, Entfernen am Chip, "+" öffnet
  eine Eingabe. Enter oder Komma fügt hinzu, Rücktaste im leeren Feld nimmt den letzten Eintrag, Esc schließt. Was beim
  Verlassen (nicht aber auf dem Weg in einen Dialog) oder vor dem Wechsel der Seite oder Ansicht in der Eingabe steht,
  kommt hinzu; nach dem Neuladen steht es wieder in der Eingabe, noch nicht hinzugefügt, sobald sie bearbeitbar ist.
-->
<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { tastatur } from '../../../kern/tastaturart';
  import { T } from '../../../texte/huelle';
  import { listeAusEingabe } from '../../logik/eigenschaften';
  import { fokusGehtInDialog, vorVerlassenAnmelden } from '../../dienste/verlassen';
  import { entwurfAnmelden, textentwurf, type Textentwurf } from '../../dienste/entwuerfe';
  import { verlaufTaste } from './verlauf';

  let {
    eintraege,
    name,
    bearbeitbar,
    onsetzen,
  }: { eintraege: string[]; name: string; bearbeitbar: boolean; onsetzen: (eintraege: string[]) => void } = $props();

  let eingabeOffen = $state(false);
  let eingabe = $state('');
  let feld = $state<HTMLInputElement>();
  let plus = $state<HTMLButtonElement>();

  function hinzufuegen(): void {
    const neu = listeAusEingabe(eingabe);
    if (neu.length) onsetzen([...eintraege, ...neu]);
    eingabe = '';
  }

  /** Nimmt einen Eintrag. Verschwindet dabei der Knopf mit dem Fokus (der letzte), geht der Fokus zum "+" der Liste. */
  async function eintragEntfernen(stelle: number): Promise<void> {
    const fokus = document.activeElement;
    onsetzen(eintraege.filter((_, j) => j !== stelle));
    await tick();
    if (fokus && !fokus.isConnected) plus?.focus();
  }

  function oeffnen(): void {
    eingabeOffen = true;
    queueMicrotask(() => feld?.focus());
  }

  function schliessen(): void {
    eingabeOffen = false;
    eingabe = '';
    queueMicrotask(() => plus?.focus());
  }

  function tasten(e: KeyboardEvent): void {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      hinzufuegen();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      schliessen();
    } else if (e.key === 'Backspace' && eingabe === '' && eintraege.length) {
      onsetzen(eintraege.slice(0, -1));
    } else if (eingabe === '') {
      verlaufTaste(e);
    }
  }

  function verlassen(e: FocusEvent): void {
    if (fokusGehtInDialog(e)) return;
    if (eingabe.trim()) hinzufuegen();
    eingabeOffen = false;
  }

  /** Über das Neuladen: was in der Eingabe steht. */
  function entwurfLesen(): Textentwurf | null {
    return eingabeOffen && eingabe.trim() ? { text: eingabe, fokus: document.activeElement === feld } : null;
  }

  function entwurfSetzen(entwurf: Textentwurf): void {
    eingabe = entwurf.text;
    eingabeOffen = true;
    if (entwurf.fokus) void tick().then(() => feld?.focus());
  }

  onMount(() =>
    // Vor dem Wechsel der Seite, solange sie noch offen ist; die Eingabe bleibt offen, falls der Wechsel ausbleibt.
    // Vor dem Löschen der Seite fällt sie weg.
    vorVerlassenAnmelden({
      abschliessen: () => {
        if (eingabe.trim()) hinzufuegen();
      },
      verwerfen: () => void (eingabe = ''),
    }),
  );

  // Ein gemerkter Entwurf kommt erst in die Eingabe, wenn sie bearbeitbar ist (nach dem Neuladen in Lesen erst in Bearbeiten).
  $effect(() => {
    if (!bearbeitbar) return;
    return untrack(() =>
      entwurfAnmelden({
        get kennung() {
          return `liste:${name}`;
        },
        lesen: entwurfLesen,
        setzen: entwurfSetzen,
        pruefen: textentwurf,
        ausgang: () => eintraege,
      }),
    );
  });
</script>

<span class="liste">
  {#each eintraege as eintrag, i (i)}
    <span class="chip">
      <span class="text">{eintrag}</span>
      {#if bearbeitbar}
        <button class="weg" title={T.eigenschaften.eintragEntfernen(eintrag)} aria-label={T.eigenschaften.eintragEntfernen(eintrag)}
          onkeydown={verlaufTaste} onclick={() => void eintragEntfernen(i)}><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
      {/if}
    </span>
  {:else}
    {#if !bearbeitbar}<span class="leer">{T.eigenschaften.leer}</span>{/if}
  {/each}
  {#if bearbeitbar}
    {#if eingabeOffen}
      <input use:tastatur={'zeile'} bind:this={feld} bind:value={eingabe} class="kt-eingabe eingabe" placeholder={T.eigenschaften.eintrag}
        aria-label={T.eigenschaften.eintragHinzu(name)} onkeydown={tasten} onblur={verlassen} />
    {:else}
      <button class="plus" bind:this={plus} title={T.eigenschaften.eintragHinzu(name)} aria-label={T.eigenschaften.eintragHinzu(name)}
        onkeydown={verlaufTaste} onclick={oeffnen}><i class="fa-solid fa-plus" aria-hidden="true"></i></button>
    {/if}
  {/if}
</span>

<style>
  .liste {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--kt-abstand-1);
    flex: 1 1 auto;
    min-width: 0;
    min-height: var(--eig-zeile);
    padding: 0 var(--kt-abstand-2);
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    max-width: 100%;
    min-height: 1.5rem;
    padding: 0 var(--kt-abstand-2);
    border-radius: 4px;
    background: var(--kt-flaeche-hover);
    color: var(--kt-text-leiste);
    font-size: 0.8rem;
    font-weight: 500;
  }
  .text { min-width: 0; overflow-wrap: anywhere; }
  .weg, .plus {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-symbol);
  }
  .weg {
    width: max(1rem, var(--kt-tippziel));
    height: max(1rem, var(--kt-tippziel));
    margin-right: -0.25rem;
    font-size: 0.65rem;
  }
  .plus {
    width: max(1.5rem, var(--kt-tippziel));
    height: max(1.5rem, var(--kt-tippziel));
    font-size: 0.7rem;
  }
  .weg:hover, .weg:focus-visible { background: var(--kt-flaeche-aktiv); color: var(--kt-text); }
  .plus:hover, .plus:focus-visible { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  .eingabe {
    width: 9rem;
    max-width: 100%;
    min-height: max(1.5rem, var(--kt-tippziel));
    font-size: max(0.8rem, var(--kt-eingabe-mindestschrift));
  }
  .leer { color: var(--kt-platzhalter); }
</style>
