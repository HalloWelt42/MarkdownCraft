<!--
  Karte "Eigenschaften der Seite" unter Titel und Schlagwörtern: die Felder des Vorspanns mit Name und Wert,
  ohne Titel, Symbol und Schlagwörter (die haben ihre eigene Bedienung). Ohne weitere Felder steht nur das unauffällige
  "Eigenschaft hinzufügen" neben "Schlagwort hinzufügen". In der Ansicht Lesen nur zum Ansehen.
  Jede Änderung schreibt nur die Zeilen ihres Felds (`markdown/eigenschaften.ts`) und ist ein Schritt im Verlauf des
  Editors. Ist der Vorspann kein gültiges YAML, nennt die Karte Grund und Zeile und ändert nichts.
  Das Formular "Eigenschaft hinzufügen" hält seinen Stand hier: Ein angefangenes übersteht das Neuladen und steht danach
  wieder offen da, noch nicht hinzugefügt.
-->
<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { arbeitsbereich } from '../../../kern/arbeitsbereich.svelte';
  import { dokumente } from '../../../kern/dokument.svelte';
  import { T } from '../../../texte/huelle';
  import { eigenschaftEntfernen, eigenschaftSetzen, type Wert } from '../../../markdown/eigenschaften';
  import { kartenEigenschaften, neuAngefangen, neuerStand, neuStandLesen, yamlFehlerText } from '../../logik/eigenschaften';
  import { sitzung } from '../../zustand/sitzung.svelte';
  import { aktuellerText, textErsetzen } from '../../dienste/text';
  import { ansichtSetzen } from '../../dienste/aktionen';
  import { ansichtMoeglich } from '../../kopf/ansichten';
  import { entwurfAnmelden, textentwurf, type Textentwurf } from '../../dienste/entwuerfe';
  import EigenschaftNeu from './EigenschaftNeu.svelte';
  import EigenschaftZeile from './EigenschaftZeile.svelte';
  import { verlaufTaste } from './verlauf';

  const lesung = $derived.by(() => {
    void sitzung.textStand;
    void sitzung.ansicht;
    return kartenEigenschaften(aktuellerText());
  });
  const bearbeitbar = $derived(sitzung.ansicht !== 'lesen' && !!arbeitsbereich.zustand.bereich?.faehigkeiten.schreiben);
  const quelltextMoeglich = $derived(bearbeitbar && ansichtMoeglich(dokumente.zustand.aktuell, 'quelltext'));

  let neuOffen = $state(false);
  let neuStand = $state(neuerStand());
  /** Fokus in den Namen beim Öffnen; nach dem Neuladen nur, wenn das Formular ihn hatte. */
  let neuFokus = $state(true);
  let neuRahmen = $state<HTMLDivElement>();
  let hinzuKnopf = $state<HTMLButtonElement>();

  // Das Formular gehört zur Seite, auf der es aufging: Eine andere Seite beginnt ohne. Umbenannt bleibt es dieselbe
  // Seite (ein Entwurf im Titel benennt sie vor dem Wechsel um), dann bleibt es offen.
  $effect(() => {
    void dokumente.zustand.aktuell;
    neuOffen = false;
  });

  /** Wendet eine Änderung auf den Text der Seite an; was nichts ändert, bleibt ohne Schritt im Verlauf. */
  function aendern(aenderung: (text: string) => string): void {
    const alt = aktuellerText();
    const neu = aenderung(alt);
    if (neu !== alt) textErsetzen(neu);
  }

  function quelltextZeigen(): void {
    void ansichtSetzen('quelltext');
  }

  function neuOeffnen(): void {
    neuStand = neuerStand();
    neuFokus = true;
    neuOffen = true;
  }

  /** Schließt das Formular; stand der Fokus darin, geht er zu "Eigenschaft hinzufügen", sonst bleibt er, wo er ist. */
  async function neuSchliessen(): Promise<void> {
    const fokusDrin = !!neuRahmen?.contains(document.activeElement);
    neuOffen = false;
    await tick();
    if (fokusDrin) hinzuKnopf?.focus();
  }

  /** Über das Neuladen: ein angefangenes Formular. */
  function neuLesen(): Textentwurf | null {
    if (!neuOffen || !neuAngefangen(neuStand)) return null;
    return { text: JSON.stringify(neuStand), fokus: !!neuRahmen?.contains(document.activeElement) };
  }

  function neuSetzen(entwurf: Textentwurf): void {
    const stand = neuStandLesen(entwurf.text);
    if (!stand) return;
    neuStand = stand;
    neuFokus = entwurf.fokus;
    neuOffen = true;
  }

  // Ein gemerktes Formular geht erst auf, wenn die Karte bearbeitbar ist (nach dem Neuladen in Lesen erst in Bearbeiten).
  $effect(() => {
    if (!bearbeitbar) return;
    return untrack(() => entwurfAnmelden({ kennung: 'neu', lesen: neuLesen, setzen: neuSetzen, pruefen: textentwurf, ausgang: () => null }));
  });

  /** Entfernt eine Eigenschaft. Stand der Fokus auf ihr, bleibt er in der Karte, damit Tab und Rückgängig weitergehen. */
  async function entfernen(schluessel: string): Promise<void> {
    const fokus = document.activeElement;
    aendern((text) => eigenschaftEntfernen(text, schluessel));
    await tick();
    if (fokus && !fokus.isConnected) hinzuKnopf?.focus();
  }

  function hinzufuegen(name: string, wert: Wert): void {
    aendern((text) => eigenschaftSetzen(text, name, wert));
    void neuSchliessen();
  }
</script>

{#if !lesung.gueltig}
  <section class="karte kaputt kt-nicht-drucken" aria-label={T.eigenschaften.titel}>
    <p class="meldung" role="status">
      <i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
      <span>{T.eigenschaften.kaputt} {yamlFehlerText(lesung)}</span>
    </p>
    {#if quelltextMoeglich}
      <button class="kt-knopf flach quelltext" onkeydown={verlaufTaste} onclick={quelltextZeigen}><i class="fa-solid fa-code" aria-hidden="true"></i>{T.eigenschaften.imQuelltext}</button>
    {/if}
  </section>
{:else if lesung.liste.length > 0 || (neuOffen && bearbeitbar)}
  <section class="karte kt-nicht-drucken" aria-label={T.eigenschaften.titel}>
    {#if lesung.liste.length > 0}
      <dl class="liste">
        {#each lesung.liste as eigenschaft (eigenschaft.schluessel)}
          <EigenschaftZeile {eigenschaft} {bearbeitbar}
            onsetzen={(wert) => aendern((text) => eigenschaftSetzen(text, eigenschaft.schluessel, wert))}
            onentfernen={() => void entfernen(eigenschaft.schluessel)}
            onquelltext={quelltextMoeglich ? quelltextZeigen : undefined} />
        {/each}
      </dl>
    {/if}
    {#if bearbeitbar}
      {#if neuOffen}
        <EigenschaftNeu vorhanden={lesung.alle} bind:stand={neuStand} bind:rahmen={neuRahmen} fokus={neuFokus} onhinzu={hinzufuegen}
          onschliessen={neuSchliessen} />
      {:else}
        <button class="hinzu kt-nebenwerkzeug" bind:this={hinzuKnopf} onkeydown={verlaufTaste} onclick={neuOeffnen}>
          <i class="fa-solid fa-plus" aria-hidden="true"></i><span>{T.eigenschaften.hinzu}</span>
        </button>
      {/if}
    {/if}
  </section>
{:else if bearbeitbar}
  <button class="hinzu allein kt-nebenwerkzeug kt-nicht-drucken" bind:this={hinzuKnopf} onkeydown={verlaufTaste} onclick={neuOeffnen}>
    <i class="fa-solid fa-plus" aria-hidden="true"></i><span>{T.eigenschaften.hinzu}</span>
  </button>
{/if}

<style>
  /* Höhe einer Zeile: Name, Feld, Schalter und Knöpfe fluchten; mit dem Finger so hoch wie ein Tippziel. */
  .karte {
    --eig-zeile: max(1.75rem, var(--kt-tippziel));
    container-type: inline-size;
    display: flex;
    flex-direction: column;
    gap: var(--kt-abstand-1);
    flex: 1 0 100%;
    min-width: 0;
    padding: var(--kt-abstand-1);
    border: 1px solid var(--kt-linie);
    border-radius: 4px;
    font-size: 0.875rem;
  }
  .liste {
    display: grid;
    grid-template-columns: fit-content(40%) minmax(0, 1fr);
    gap: 0 var(--kt-abstand-3);
    margin: 0;
  }
  /* Schmal (Telefon, große Schrift): der Name über dem Wert. */
  @container (max-width: 24rem) {
    .liste { grid-template-columns: minmax(0, 1fr); }
    .liste :global(dt) { min-height: 0; padding-top: var(--kt-abstand-1); font-size: 0.8rem; }
  }
  .hinzu {
    display: inline-flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    align-self: flex-start;
    min-height: max(1.5rem, var(--kt-tippziel));
    padding: 0 var(--kt-abstand-2);
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-platzhalter);
    font-size: 0.8rem;
  }
  .hinzu:hover, .hinzu:focus-visible { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  /* Allein steht der Knopf in der Zeile der Schlagwörter, so hoch wie sie. */
  .hinzu.allein { min-height: max(1.75rem, var(--kt-tippziel)); }
  .kaputt { flex-direction: row; flex-wrap: wrap; align-items: center; gap: var(--kt-abstand-1) var(--kt-abstand-2); }
  .meldung {
    display: flex;
    align-items: baseline;
    gap: var(--kt-abstand-2);
    flex: 1 1 16rem;
    min-width: 0;
    margin: 0;
    padding: var(--kt-abstand-1) var(--kt-abstand-2);
    color: var(--kt-text);
    overflow-wrap: anywhere;
  }
  .meldung > i { color: var(--kt-warnung); }
  .quelltext { min-height: max(1.75rem, var(--kt-tippziel)); padding: 0 var(--kt-abstand-2); font-size: 0.8rem; }
</style>
