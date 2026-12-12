<!--
  Bereich "Hilfe" (Adresse `/~hilfe/<datei>#<anker>`): links die Seiten der Hilfe nach Reihenfolge,
  eingerückt darunter die Seiten eines Kapitels, unter der offenen Seite ihre Abschnitte, darüber die Suche
  über alle Abschnitte; rechts die Seite im Lesemodus des Editors. Auf schmalen Bildschirmen schiebt sich die
  Navigation über den Text. Breit ist sie eine feste Leiste neben dem Inhalt, schmal eine überlagernde Fläche; beides
  meldet sich beim Meldungsplatz an, damit keine Meldung auf ihren Einträgen liegt. Im Kopf öffnet
  "Darstellung" dieselbe Wahl wie in der Seitenleiste, damit sich die Schrift auch beim Lesen der Hilfe ohne Tastatur
  größer stellen lässt.
-->
<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import { untrack } from 'svelte';
  import { HILFE_KUERZEL } from '../../inhalte/hilfe/index';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { dokumente } from '../../kern/dokument.svelte';
  import { T } from '../../texte/huelle';
  import KuerzelListe from '../dialoge/KuerzelListe.svelte';
  import Schwebend from '../bausteine/Schwebend.svelte';
  import DarstellungsWahl from '../leiste/DarstellungsWahl.svelte';
  import { sitzung } from '../zustand/sitzung.svelte';
  import { anzeige } from '../zustand/anzeige.svelte';
  import { meldungsplatz } from '../zustand/meldungsplatz.svelte';
  import { hintergrundSchliesst, meldungenAusweichen, RAHMEN_UNTEN, spalteNeben } from '../bausteine/schicht.svelte';
  import { hilfeGliederung, hilfeOeffnen, hilfeSchliessen, hilfeSeite, hilfeSeiten } from './zustand.svelte';
  import HilfeInhalt from './HilfeInhalt.svelte';
  import { hilfeSuchen, type HilfeSeite, type HilfeTreffer, type HilfeZiel } from './logik';

  let { ziel, sprung }: { ziel: HilfeZiel; sprung: number } = $props();

  const seiten = hilfeSeiten();
  const gliederung = hilfeGliederung();
  const seite = $derived(hilfeSeite(ziel.datei) ?? seiten[0]);
  let suche = $state('');
  const treffer = $derived(hilfeSuchen(seiten, suche));
  let navigationOffen = $state(false);
  let navigation = $state<HTMLElement | undefined>();
  /** Bis zu dieser Fensterbreite in px liegt die Navigation über dem Text (48 rem der Grundschrift des Browsers). */
  const SCHMAL_BIS_PX = 48 * 16;
  const schmal = $derived(anzeige.breite <= SCHMAL_BIS_PX);
  let rollbereich = $state<HTMLDivElement | null>(null);
  let darstellungKnopf = $state<HTMLButtonElement | null>(null);
  let darstellungOffen = $state(false);

  // Öffnet sich dahinter eine andere Seite oder ein anderer Bereich (Schnellsuche, Befehle), tritt die Hilfe zurück.
  const dahinter = untrack(() => ({ dok: dokumente.zustand.aktuell, bereich: arbeitsbereich.zustand.bereich, sonder: sitzung.sonderansicht }));
  $effect(() => {
    const anders = dokumente.zustand.aktuell !== dahinter.dok || arbeitsbereich.zustand.bereich !== dahinter.bereich
      || sitzung.sonderansicht !== dahinter.sonder;
    if (anders) hilfeSchliessen();
  });

  // Neue Seite ohne Sprungziel beginnt oben.
  $effect(() => {
    void seite.datei;
    if (!untrack(() => ziel.anker)) rollbereich?.scrollTo({ top: 0 });
  });

  function zeigen(datei: string, anker?: string): void {
    navigationOffen = false;
    hilfeOeffnen(datei, anker);
  }

  function trefferOeffnen(t: HilfeTreffer): void {
    zeigen(t.seite.datei, t.abschnitt?.anker);
  }

  function sucheTasten(e: KeyboardEvent): void {
    if (e.key === 'Enter' && treffer[0]) {
      e.preventDefault();
      trefferOeffnen(treffer[0]);
    } else if (e.key === 'Escape' && suche) {
      e.preventDefault();
      e.stopPropagation();
      suche = '';
    }
  }

  const abschnitte = $derived(seite.abschnitte.filter((a) => a.ebene === 2));
</script>

{#snippet seitenEintrag(s: HilfeSeite, unter: boolean)}
  <button class="eintrag" class:unterseite={unter} class:aktiv={s.datei === seite.datei} aria-current={s.datei === seite.datei ? 'page' : undefined}
    onclick={() => zeigen(s.datei)}>
    <span class="symbol" aria-hidden="true">{s.icon}</span><span class="titel">{s.titel}</span>
  </button>
  {#if s.datei === seite.datei && abschnitte.length > 0}
    <ul class="abschnitte" class:unter>
      {#each abschnitte as a (a.anker)}
        <li>
          <button class="eintrag abschnitt" class:aktiv={ziel.anker === a.anker} onclick={() => zeigen(s.datei, a.anker)}>
            <span class="titel">{a.titel}</span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
{/snippet}

<div class="hilfe" class:schmal>
  {#if navigationOffen}
    <div class="abdunkeln" role="presentation" use:hintergrundSchliesst={{ schliessen: () => (navigationOffen = false), flaeche: () => navigation }}></div>
  {/if}
  <nav
    class="navigation kt-nicht-drucken"
    class:offen={navigationOffen}
    aria-label={T.hilfe.seiten}
    bind:this={navigation}
    use:meldungenAusweichen={{ aktiv: schmal ? navigationOffen : meldungsplatz.spaltenWeichen, unten: RAHMEN_UNTEN }}
    use:spalteNeben={!schmal}
  >
    <input use:tastatur={'suche'} class="kt-eingabe suche" type="search" bind:value={suche} placeholder={T.hilfe.suche} aria-label={T.hilfe.suche}
      onkeydown={sucheTasten} />
    <div class="rollfeld">
      {#if suche.trim()}
        {#if treffer.length === 0}
          <p class="leer">{T.hilfe.keineTreffer}</p>
        {:else}
          <p class="anzahl" aria-live="polite">{T.hilfe.treffer(treffer.length)}</p>
          <ul class="treffer">
            {#each treffer as t (`${t.seite.datei}#${t.abschnitt?.anker ?? ''}`)}
              <li>
                <button class="eintrag treffer-eintrag" onclick={() => trefferOeffnen(t)}>
                  <span class="treffer-titel">{t.abschnitt?.titel ?? t.seite.titel}</span>
                  <span class="treffer-ort">{t.seite.icon} {t.seite.titel}</span>
                  {#if t.ausschnitt}<span class="treffer-text">{t.ausschnitt}</span>{/if}
                </button>
              </li>
            {/each}
          </ul>
        {/if}
      {:else}
        <ul class="seiten">
          {#each gliederung as k (k.seite.datei)}
            <li>
              {@render seitenEintrag(k.seite, false)}
              {#if k.unterseiten.length > 0}
                <ul class="unterseiten">
                  {#each k.unterseiten as u (u.datei)}
                    <li>{@render seitenEintrag(u, true)}</li>
                  {/each}
                </ul>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  </nav>

  <main class="haupt">
    <header class="kopf kt-nicht-drucken">
      <button class="kt-symbolknopf nur-schmal" title={T.hilfe.navigation} aria-label={T.hilfe.navigation} aria-expanded={navigationOffen}
        onclick={() => (navigationOffen = !navigationOffen)}>
        <i class="fa-solid fa-bars"></i>
      </button>
      <p class="bereich"><i class="fa-solid fa-circle-question" aria-hidden="true"></i>{T.hilfe.titel}</p>
      <button bind:this={darstellungKnopf} class="kt-symbolknopf" class:aktiv={darstellungOffen} title={T.leiste.darstellung}
        aria-label={T.leiste.darstellung} aria-haspopup="dialog" aria-expanded={darstellungOffen} onclick={() => (darstellungOffen = !darstellungOffen)}>
        <i class="fa-solid fa-palette"></i>
      </button>
      <button class="kt-symbolknopf" title={T.hilfe.schliessen} aria-label={T.hilfe.schliessen} onclick={hilfeSchliessen}>
        <i class="fa-solid fa-xmark"></i>
      </button>
    </header>
    <div class="rollbereich" id="inhalt" tabindex="-1" bind:this={rollbereich}>
      <article class="spalte">
        <h1 class="seitentitel">{#if seite.icon}<span class="seitensymbol" aria-hidden="true">{seite.icon}</span>{/if}{seite.titel}</h1>
        {#key seite.datei}
          <HilfeInhalt {seite} anker={ziel.anker} {sprung} />
        {/key}
        {#if seite.datei === HILFE_KUERZEL}
          <div class="kuerzel"><KuerzelListe /></div>
        {/if}
      </article>
    </div>
  </main>
</div>

{#if darstellungOffen}
  <Schwebend anker={darstellungKnopf} art="popover" lage="unten-rechts" klasse="darstellung" beschriftung={T.darstellung.titel}
    onschliessen={() => (darstellungOffen = false)}>
    <DarstellungsWahl />
  </Schwebend>
{/if}

<style>
  .hilfe {
    position: relative;
    display: flex;
    height: 100%;
    overflow: hidden;
    background: var(--kt-flaeche-inhalt);
  }
  .navigation {
    display: flex;
    flex-direction: column;
    flex: none;
    width: min(17rem, 40vw);
    min-width: 0;
    height: 100%;
    background: var(--kt-flaeche-leiste);
    color: var(--kt-text-leiste);
    border-right: 1px solid var(--kt-linie);
  }
  .suche {
    flex: none;
    width: auto;
    margin: var(--kt-abstand-3) var(--kt-leiste-polster) var(--kt-abstand-2);
  }
  .rollfeld {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    padding: 0 var(--kt-leiste-polster) var(--kt-abstand-4);
  }
  ul { list-style: none; margin: 0; padding: 0; }
  .eintrag {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    width: 100%;
    min-height: max(var(--kt-zeile), var(--kt-tippziel));
    padding: 0 var(--kt-abstand-2);
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-text-leiste);
    font-size: 0.875rem;
    font-weight: 500;
    text-align: left;
  }
  .eintrag:hover, .eintrag:focus-visible { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  .eintrag.aktiv { background: var(--kt-flaeche-aktiv); color: var(--kt-text); }
  .symbol { display: inline-flex; justify-content: center; width: 1.2rem; flex: none; }
  /* Lange Titel brechen um, auch bei großer Schrift auf dem Telefon wird nichts abgeschnitten. */
  .titel { flex: 1; min-width: 0; overflow-wrap: break-word; padding: var(--kt-abstand-1) 0; line-height: 1.3; }
  .abschnitte { margin: 1px 0 var(--kt-abstand-1); }
  /* Einrückung je Ebene: so weit wie Symbol und Abstand der Ebene darüber. */
  .unterseite { padding-left: calc(var(--kt-abstand-2) + 1.2rem + var(--kt-abstand-2)); }
  .abschnitt { padding-left: calc(var(--kt-abstand-2) + 1.2rem + var(--kt-abstand-2)); font-weight: 400; }
  .abschnitte.unter .abschnitt { padding-left: calc(var(--kt-abstand-2) + 2 * (1.2rem + var(--kt-abstand-2))); }
  .abschnitt.aktiv { background: transparent; color: var(--kt-text); font-weight: 600; }
  .anzahl, .leer { margin: var(--kt-abstand-1) var(--kt-abstand-2) var(--kt-abstand-2); color: var(--kt-text-gedimmt); font-size: 0.875rem; }
  .treffer-eintrag {
    flex-direction: column;
    align-items: stretch;
    gap: 0.1rem;
    padding-top: var(--kt-abstand-2);
    padding-bottom: var(--kt-abstand-2);
  }
  .treffer-titel { color: var(--kt-text); }
  .treffer-ort, .treffer-text { color: var(--kt-text-gedimmt); font-size: 0.875rem; font-weight: 400; }
  .treffer-text { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }

  .haupt {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    min-height: 0;
  }
  .kopf {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    flex: none;
    min-height: var(--kt-kopf);
    padding: var(--kt-abstand-1) var(--kt-abstand-3);
  }
  .bereich {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    flex: 1;
    min-width: 0;
    margin: 0;
    padding: 0 var(--kt-abstand-2);
    font-size: 0.875rem;
    font-weight: 500;
  }
  .bereich i { color: var(--kt-symbol); }
  .nur-schmal { display: none; }
  .rollbereich {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
  }
  .spalte {
    max-width: calc(var(--kt-textbreite) + 2 * var(--kt-inhalt-rand));
    margin: 0 auto;
    padding: var(--kt-inhalt-oben) var(--kt-inhalt-rand) 30vh;
  }
  .seitentitel {
    display: flex;
    align-items: baseline;
    gap: var(--kt-abstand-3);
    margin: 0 0 var(--kt-abstand-5);
    font-size: 2rem;
    font-weight: 600;
    line-height: 1.25;
    color: var(--kt-text);
  }
  .seitensymbol { flex: none; }
  .kuerzel { margin-top: var(--kt-abstand-5); }
  .abdunkeln { display: none; }
  /* Fest neben dem Inhalt, der für die Meldungen zu schmal ist: Sie weicht unten wie eine Schicht. */
  .hilfe:not(.schmal) .navigation { padding-bottom: var(--kt-meldungen-frei, 0px); }

  /* Schmal (`SCHMAL_BIS_PX`): Die Navigation liegt über dem Text und endet über den Meldungen. */
  .schmal .nur-schmal { display: inline-flex; }
  .schmal .navigation {
    position: absolute;
    inset: 0 auto var(--kt-meldungen-frei, 0px) 0;
    height: auto;
    z-index: 40;
    width: min(20rem, 88vw);
    display: none;
    box-shadow: var(--kt-schatten);
  }
  .schmal .navigation.offen { display: flex; }
  .schmal .abdunkeln { display: block; position: absolute; inset: 0; z-index: 39; background: var(--kt-abdunkeln); }
  .schmal .kopf { padding-left: var(--kt-rand-telefon); padding-right: var(--kt-rand-telefon); }
  .schmal .spalte { padding-left: var(--kt-rand-telefon); padding-right: var(--kt-rand-telefon); }
  .schmal .seitentitel { font-size: 1.6rem; }
  @media print {
    .hilfe, .haupt, .rollbereich { display: block; height: auto; overflow: visible; }
    .navigation { display: none; }
  }
</style>
