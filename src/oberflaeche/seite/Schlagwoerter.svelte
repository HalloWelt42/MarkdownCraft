<!--
  Schlagwörter aus dem Vorspann (`tags`) als Chips; Hinzufügen mit Vorschlägen, Entfernen am Chip. Was beim Verlassen
  (nicht aber auf dem Weg in einen Dialog) oder vor dem Wechsel der Seite oder Ansicht in der Eingabe steht, kommt hinzu; nach dem Neuladen steht es wieder in der Eingabe, noch nicht hinzugefügt, sobald sie bearbeitbar ist. Den
  Abstand zum Text gibt der Seitenkopf (Seite.svelte), in dem auch die Eigenschaften stehen.
-->
<script lang="ts">
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import { amAnker } from '../../editor/menues/amAnker';
  import { portal } from '../bausteine/portal';
  import { onMount, tick, untrack } from 'svelte';
  import { tastatur } from '../../kern/tastaturart';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { T } from '../../texte/huelle';
  import { schlagwoerterLesen, schlagwoerterSetzen } from '../logik/vorspann';
  import { sitzung } from '../zustand/sitzung.svelte';
  import { aktuellerText, textErsetzen } from '../dienste/text';
  import { fokusGehtInDialog, vorVerlassenAnmelden } from '../dienste/verlassen';
  import { entwurfAnmelden, textentwurf, type Textentwurf } from '../dienste/entwuerfe';
  import { sprache } from '../../sprachen/sprachen';

  const lesung = $derived.by(() => {
    void sitzung.textStand;
    void sitzung.ansicht;
    return schlagwoerterLesen(aktuellerText());
  });
  const liste = $derived(lesung.liste);
  // Ist der Vorspann kein gültiges YAML, nennt die Karte "Eigenschaften" den Grund; hier gibt es dann nichts zu ändern.
  const bearbeitbar = $derived(lesung.aenderbar && sitzung.ansicht !== 'lesen' && !!arbeitsbereich.zustand.bereich?.faehigkeiten.schreiben);

  let eingabeOffen = $state(false);
  let eingabe = $state('');
  let feld = $state<HTMLInputElement>();
  let gewaehlt = $state(-1);

  const vorschlaege = $derived.by(() => {
    if (!eingabeOffen) return [];
    const suche = eingabe.trim().toLocaleLowerCase(sprache());
    return arbeitsbereich
      .schlagwoerter()
      .filter((s) => !liste.includes(s.name) && s.name.toLocaleLowerCase(sprache()).includes(suche))
      .slice(0, 6);
  });

  function setzen(neu: string[]): void {
    textErsetzen(schlagwoerterSetzen(aktuellerText(), neu));
  }

  function hinzufuegen(name: string): void {
    const wert = name.trim().replace(/^#/, '');
    if (wert && !liste.includes(wert)) setzen([...liste, wert]);
    eingabe = '';
    gewaehlt = -1;
  }

  function oeffnen(): void {
    eingabeOffen = true;
    queueMicrotask(() => feld?.focus());
  }

  function tasten(e: KeyboardEvent): void {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      hinzufuegen(gewaehlt >= 0 ? vorschlaege[gewaehlt].name : eingabe);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      eingabeOffen = false;
      eingabe = '';
    } else if (e.key === 'ArrowDown' && vorschlaege.length) {
      e.preventDefault();
      gewaehlt = (gewaehlt + 1) % vorschlaege.length;
    } else if (e.key === 'ArrowUp' && vorschlaege.length) {
      e.preventDefault();
      gewaehlt = (gewaehlt - 1 + vorschlaege.length) % vorschlaege.length;
    } else if (e.key === 'Backspace' && eingabe === '' && liste.length) {
      setzen(liste.slice(0, -1));
    }
  }

  function verlassen(e: FocusEvent): void {
    if (fokusGehtInDialog(e)) return;
    if (eingabe.trim()) hinzufuegen(eingabe);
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
    // Vor dem Wechsel der Seite, solange sie noch offen ist (Mod+[ lässt den Fokus im Feld); die Eingabe bleibt
    // offen, falls der Wechsel ausbleibt. Vor dem Löschen der Seite fällt sie weg.
    vorVerlassenAnmelden({
      abschliessen: () => {
        if (eingabe.trim()) hinzufuegen(eingabe);
      },
      verwerfen: () => void (eingabe = ''),
    }),
  );

  // Ein gemerkter Entwurf kommt erst in die Eingabe, wenn sie bearbeitbar ist (nach dem Neuladen in Lesen erst in Bearbeiten).
  $effect(() => {
    if (!bearbeitbar) return;
    return untrack(() => entwurfAnmelden({ kennung: 'schlagwort', lesen: entwurfLesen, setzen: entwurfSetzen, pruefen: textentwurf, ausgang: () => liste }));
  });
</script>

{#if liste.length > 0 || bearbeitbar}
  <div class="schlagwoerter kt-nicht-drucken" class:leer={liste.length === 0} aria-label={T.seite.schlagwoerter} role="group">
    {#each liste as name (name)}
      <span class="chip">
        <i class="fa-solid fa-hashtag"></i>{name}
        {#if bearbeitbar}
          <button class="weg" title={T.seite.schlagwortEntfernen(name)} aria-label={T.seite.schlagwortEntfernen(name)}
            onclick={() => setzen(liste.filter((x) => x !== name))}><i class="fa-solid fa-xmark"></i></button>
        {/if}
      </span>
    {/each}
    {#if bearbeitbar}
      {#if eingabeOffen}
        <span class="eingabe">
          <input use:tastatur={'schlagwort'}
            bind:this={feld}
            bind:value={eingabe}
            class="kt-eingabe"
            placeholder={T.seite.schlagwortNeu}
            aria-label={T.seite.schlagwortHinzu}
            onkeydown={tasten}
            onblur={verlassen}
            oninput={() => (gewaehlt = -1)}
          />
          {#if vorschlaege.length > 0}
            <!-- Als Menü über allem, am Feld und ganz im Fenster; die gemeinsame Platzierung hält den Platz der
              Meldungen frei. Das Feld behält Fokus und Pfeiltasten. -->
            <div class="kt-schwebend kt-menue vorschlaege" role="listbox" use:portal use:amAnker={feld}>
              {#each vorschlaege as v, i (v.name)}
                <MenueEintrag klasse={{ gewaehlt: i === gewaehlt }} symbol="fa-solid fa-hashtag" titel={v.name} role="option" aria-selected={i === gewaehlt}
                  zusatz={v.anzahl} onpointerdown={(e) => { e.preventDefault(); hinzufuegen(v.name); }} />
              {/each}
            </div>
          {/if}
        </span>
      {:else}
        <button class="hinzu" class:kt-nebenwerkzeug={liste.length === 0} onclick={oeffnen} title={T.seite.schlagwortHinzu}>
          <i class="fa-solid fa-plus"></i>{#if liste.length === 0}<span>{T.seite.schlagwortHinzu}</span>{/if}
        </button>
      {/if}
    {/if}
  </div>
{/if}

<style>
  .schlagwoerter {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--kt-abstand-1);
    min-height: 1.75rem;
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    min-height: 1.5rem;
    padding: 0 var(--kt-abstand-2);
    border-radius: 4px;
    background: var(--kt-flaeche-hover);
    color: var(--kt-text-leiste);
    font-size: 0.8rem;
    font-weight: 500;
  }
  .chip > i { font-size: 0.65rem; color: var(--kt-symbol); }
  .weg {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: max(1rem, var(--kt-tippziel));
    height: max(1rem, var(--kt-tippziel));
    margin-right: -0.25rem;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-symbol);
    font-size: 0.65rem;
  }
  .weg:hover, .weg:focus-visible { background: var(--kt-flaeche-aktiv); color: var(--kt-text); }
  .hinzu {
    display: inline-flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    min-height: max(1.5rem, var(--kt-tippziel));
    padding: 0 var(--kt-abstand-2);
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-platzhalter);
    font-size: 0.8rem;
  }
  .hinzu:hover, .hinzu:focus-visible { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  .eingabe .kt-eingabe { width: 11rem; max-width: 100%; min-height: max(1.5rem, var(--kt-tippziel)); font-size: max(0.8rem, var(--kt-eingabe-mindestschrift)); }
  .vorschlaege { z-index: 60; min-width: min(12rem, calc(100vw - 1rem)); }
</style>
