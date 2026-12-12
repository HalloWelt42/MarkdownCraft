<!--
  Gliederung rechts: Überschriften der Seite, aktiver Abschnitt hervorgehoben, Klick springt und setzt den Abschnitt in die Adresse.
  Wörtlicher Text hat keine Überschriften: dort bleibt die Fläche weg (eine überlagernde schließt sich, die Einstellung bleibt).
-->
<script lang="ts">
  import { dokumente } from '../../kern/dokument.svelte';
  import { T } from '../../texte/huelle';
  import { anzeige } from '../zustand/anzeige.svelte';
  import { sitzung } from '../zustand/sitzung.svelte';
  import { abschnittZeigen } from '../dienste/aktionen';
  import { gliederungZeigen, ueberlagerteGliederungSchliessen } from '../zustand/flaechen';
  import { meldungenAusweichen, RAHMEN_UNTEN, spalteNeben } from '../bausteine/schicht.svelte';
  import { meldungsplatz } from '../zustand/meldungsplatz.svelte';

  const mitUeberschriften = $derived(dokumente.zustand.aktuell?.art !== 'text');
  $effect(() => {
    if (!mitUeberschriften) ueberlagerteGliederungSchliessen();
  });
  const kleinsteEbene = $derived(Math.min(...sitzung.gliederung.map((g) => g.ebene), 6));

  function waehlen(anker: string): void {
    abschnittZeigen(anker);
    sitzung.aktiverAnker = anker;
    ueberlagerteGliederungSchliessen();
  }
</script>

{#if mitUeberschriften}
<aside
  class="gliederung kt-nicht-drucken"
  class:ueberlagert={anzeige.gliederungUeberlagert}
  use:meldungenAusweichen={{ aktiv: anzeige.gliederungUeberlagert || meldungsplatz.spaltenWeichen, unten: RAHMEN_UNTEN }}
  use:spalteNeben={!anzeige.gliederungUeberlagert}
  aria-label={T.gliederung.titel}
>
  <header>
    <h2>{T.gliederung.titel}</h2>
    <button class="kt-symbolknopf" title={T.gliederung.schliessen} aria-label={T.gliederung.schliessen}
      onclick={() => gliederungZeigen(false)}><i class="fa-solid fa-xmark"></i></button>
  </header>
  <div class="rollfeld">
    {#if sitzung.gliederung.length === 0}
      <p class="leer">{T.gliederung.leer}</p>
    {:else}
      <ul>
        {#each sitzung.gliederung as g, i (i)}
          <li>
            <button
              class:aktiv={sitzung.aktiverAnker === g.anker}
              aria-current={sitzung.aktiverAnker === g.anker ? 'location' : undefined}
              style:padding-left="calc({g.ebene - kleinsteEbene}rem + var(--kt-abstand-3))"
              title={g.text}
              onclick={() => waehlen(g.anker)}
            >{g.text}</button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</aside>
{/if}

<style>
  .gliederung {
    display: flex;
    flex-direction: column;
    flex: none;
    width: 17rem;
    min-height: 0;
    background: var(--kt-flaeche-leiste);
    border-left: 1px solid var(--kt-linie);
  }
  /* Über der Seite liegend endet sie über den Meldungen; ihre Liste rollt. */
  /* Fest neben dem Inhalt, der für die Meldungen zu schmal ist: Sie weicht unten wie eine Schicht. */
  .gliederung:not(.ueberlagert) { padding-bottom: var(--kt-meldungen-frei, 0px); }
  .gliederung.ueberlagert {
    position: absolute;
    inset: 0 0 var(--kt-meldungen-frei, 0px) auto;
    z-index: 40;
    width: min(17rem, 88vw);
    box-shadow: var(--kt-schatten);
  }
  header {
    display: flex;
    align-items: center;
    min-height: var(--kt-kopf);
    padding: var(--kt-abstand-1) var(--kt-abstand-2) var(--kt-abstand-1) var(--kt-leiste-polster);
  }
  h2 {
    flex: 1;
    margin: 0;
    font-size: 0.875rem;
    font-weight: 600;
  }
  .rollfeld {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 0 var(--kt-leiste-polster) var(--kt-abstand-4);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    border-left: 1px solid var(--kt-linie);
  }
  button {
    display: block;
    width: 100%;
    min-height: max(calc(var(--kt-zeile) - 0.25rem), var(--kt-tippziel));
    padding: 0.2rem var(--kt-abstand-2);
    border: 0;
    border-radius: 0 4px 4px 0;
    background: transparent;
    color: var(--kt-text-leiste);
    font-size: 0.85rem;
    text-align: left;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  button:hover, button:focus-visible { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  button.aktiv { background: var(--kt-flaeche-aktiv); color: var(--kt-text); font-weight: 600; }
  .leer {
    margin: 0;
    padding: var(--kt-abstand-2) var(--kt-abstand-2);
    color: var(--kt-text-gedimmt);
    font-size: 0.8rem;
  }
</style>
