<!--
  Aufklappbarer Papierkorb eines Speichers auf der Startseite: "Papierkorb (n)" mit einer oder mehreren Gruppen
  (unter Lokal "Bereiche" und "Dokumente", jede nur, wenn sie etwas enthält). Je Eintrag Name, eine kurze
  Angabe und "Wiederherstellen"; je Gruppe "Endgültig leeren" nur, wo MarkdownCraft den Papierkorb selbst führt (Browser),
  jeweils mit eigener Folgenvorschau. Eine einzelne Gruppe ohne Titel steht ohne Unterüberschrift.
  Symbole, Texte und rechter Rand folgen den Fluchten des Speichers: Der Block steht nur in einem Speicher der
  Startseite, die Maße `--start-*` und die Klasse `start-randtaste` setzt `.speicher` in Startseite.svelte.
-->
<script lang="ts">
  import { papierkorbAnzahl, papierkorbGruppen, type PapierkorbGruppe } from './papierkorb';

  interface Props {
    /** Überschrift aus der Gesamtzahl, etwa `Papierkorb (3)`. */
    titel: (anzahl: number) => string;
    gruppen: PapierkorbGruppe[];
  }

  let { titel, gruppen }: Props = $props();
  let offen = $state(false);
  const sichtbar = $derived(papierkorbGruppen(gruppen));
</script>

{#if sichtbar.length > 0}
  <button class="weg korb-schalter" aria-expanded={offen} onclick={() => (offen = !offen)}>
    <i class="fa-solid {offen ? 'fa-chevron-down' : 'fa-chevron-right'}"></i>
    <span><strong>{titel(papierkorbAnzahl(sichtbar))}</strong></span>
  </button>
  {#if offen}
    {#each sichtbar as g (g.id)}
      <div class="gruppe" role="group" aria-label={g.titel}>
        {#if g.titel}<h3 class="gruppen-titel">{g.titel}</h3>{/if}
        <ul class="korb">
          {#each g.zeilen as z (z.id)}
            <li class="zeile">
              <span class="eintrag">
                <i class="fa-regular fa-trash-can"></i>
                <span class="texte">
                  <span class="name">{z.name}</span>
                  {#if z.angabe}<span class="angabe">{z.angabe}</span>{/if}
                </span>
              </span>
              <!-- Mit Beschriftung: Auf der Startseite steht keine Taste nur als Symbol. -->
              <button class="kt-knopf flach start-randtaste zurueck" disabled={g.gesperrt} title={g.wiederherstellenText}
                aria-label="{g.wiederherstellenText}: {z.name}" onclick={() => g.onwiederherstellen(z.id)}>
                <i class="fa-solid fa-rotate-left" aria-hidden="true"></i><span>{g.wiederherstellenText}</span>
              </button>
            </li>
          {/each}
        </ul>
        {#if g.leerenText && g.onleeren}
          <button class="weg" disabled={g.gesperrt} aria-label={g.titel ? `${g.leerenText}: ${g.titel}` : undefined} onclick={g.onleeren}>
            <i class="fa-solid fa-trash"></i><span><strong>{g.leerenText}</strong></span>
          </button>
        {/if}
      </div>
    {/each}
  {/if}
{/if}

<style>
  ul { list-style: none; margin: 0; padding: 0; }
  .gruppe + .gruppe { margin-top: var(--kt-abstand-2); }
  .gruppen-titel {
    margin: var(--kt-abstand-1) 0 0;
    padding: var(--kt-abstand-1) var(--start-rand) var(--kt-abstand-1) var(--start-textachse);
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--kt-text-gedimmt);
  }
  /* Ist die Zeile zu schmal für Eintrag und Taste (Telefon, große Schrift), steht die Taste rechts darunter. */
  .zeile { display: flex; flex-wrap: wrap; align-items: center; gap: var(--kt-abstand-1); border-radius: 4px; }
  .zeile:hover { background: var(--kt-flaeche-hover); }
  .eintrag {
    display: flex;
    align-items: center;
    gap: var(--start-luecke);
    flex: 1 1 var(--start-umbruch);
    min-width: 0;
    min-height: max(var(--kt-zeile), var(--kt-tippziel));
    padding: var(--kt-abstand-1) var(--start-rand) var(--kt-abstand-1) var(--start-einzug);
    font-size: 0.95rem;
  }
  .eintrag i { width: var(--start-symbolspalte); text-align: center; color: var(--kt-symbol); flex: none; }
  /* Name und Angabe brechen um, statt sich bei großer Schrift gegenseitig wegzuschneiden. */
  .texte { display: flex; flex: 1; flex-wrap: wrap; align-items: baseline; column-gap: var(--kt-abstand-3); min-width: 0; }
  .name { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; color: var(--kt-text-gedimmt); }
  .angabe { flex: 0 1 auto; min-width: 0; color: var(--kt-text-gedimmt); font-size: 0.8rem; }
  .korb-schalter { margin-top: var(--kt-abstand-1); }
  .zurueck { flex: none; margin-left: auto; }
  .zurueck i { color: var(--kt-symbol); }
  .weg {
    display: flex;
    align-items: center;
    gap: var(--start-luecke);
    width: 100%;
    min-height: var(--kt-tippziel);
    padding: var(--kt-abstand-2) var(--start-rand) var(--kt-abstand-2) var(--start-einzug);
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-text);
    text-align: left;
  }
  .weg:hover, .weg:focus-visible { background: var(--kt-flaeche-hover); }
  .weg:disabled { opacity: 0.6; cursor: default; }
  .weg > i { width: var(--start-symbolspalte); flex: none; text-align: center; color: var(--kt-symbol); }
  .weg strong { font-weight: 500; }
</style>
