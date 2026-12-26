<!--
  Kommentarspalte: rechts neben dem Text, wo Platz ist, sonst über dem Text; am Telefon als Leiste unten.
  Oben die Zahl der offenen Fäden, die Wahl "erledigt" und Schließen. Darunter die Eingabe eines neuen Kommentars, dann
  die Fäden in der Reihenfolge ihrer Stellen im Text; Fäden, deren Stelle der Editor nicht mehr findet, stehen danach.
  Erledigte stehen nur auf Wunsch da, ein gewählter immer.
-->
<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import { istBlockAnker, istSeitenAnker, istTextAnker, type Faden } from '../../kern/kommentare/modell';
  import { T } from '../../texte/huelle';
  import { anzeige } from '../zustand/anzeige.svelte';
  import { kommentareZeigen } from '../zustand/flaechen';
  import { leisteUnten, meldungenAusweichen, RAHMEN_UNTEN, spalteNeben } from '../bausteine/schicht.svelte';
  import { meldungsplatz } from '../zustand/meldungsplatz.svelte';
  import { sitzung } from '../zustand/sitzung.svelte';
  import KommentarEingabe from './KommentarEingabe.svelte';
  import KommentarFaden from './KommentarFaden.svelte';
  import KommentarStelle from './KommentarStelle.svelte';
  import { fadenWaehlen, kommentarAnsicht, kommentare, kommentarReihenfolge, kommentarSeiteGeht, neuSpeichern, neuVerwerfen, seiteKommentieren } from './kommentare.svelte';

  /** CSS-Variable auf der Wurzel: Höhe der Leiste unten, die über dem Text liegt (Seite.svelte rollt den Text darüber). */
  const UEBERLAGERT_UNTEN = '--kt-ueberlagert-unten';

  let spalte = $state<HTMLElement | null>(null);
  let rollfeld = $state<HTMLElement | null>(null);

  const faeden = $derived(kommentare.faeden);
  const reihenfolge = $derived(kommentarReihenfolge());
  const gefunden = $derived(reihenfolge ? new Set(reihenfolge) : null);
  const erledigte = $derived(faeden.filter((f) => !!f.wurzel?.erledigt).length);
  const aenderbar = $derived(kommentare.aenderbar);
  const neu = $derived(kommentarAnsicht.neu);

  /** Erst die gefundenen in der Reihenfolge des Texts, dann die übrigen nach ihrer alten Lage, zuletzt die ohne Anfang. */
  function sortiert(liste: readonly Faden[], ids: string[] | null): Faden[] {
    const lage = new Map((ids ?? []).map((id, i) => [id, i]));
    const rang = (f: Faden): [number, number] => {
      const anker = f.wurzel?.anker;
      // Fäden zur ganzen Seite stehen oben.
      if (istSeitenAnker(anker)) return [-1, 0];
      const i = lage.get(f.id);
      if (i !== undefined) return [0, i];
      if (istTextAnker(anker)) return [1, anker.stelle];
      return istBlockAnker(anker) ? [1, Number.MAX_SAFE_INTEGER] : [2, 0];
    };
    return [...liste].sort((a, b) => {
      const [ra, sa] = rang(a);
      const [rb, sb] = rang(b);
      return ra - rb || sa - sb;
    });
  }

  const sichtbar = $derived(
    sortiert(faeden, reihenfolge).filter((f) => !f.wurzel?.erledigt || kommentarAnsicht.erledigteZeigen || f.id === kommentarAnsicht.aktiv),
  );

  // Der gewählte Faden rollt in Sicht (Klick auf eine Stelle im Text).
  $effect(() => {
    const id = kommentarAnsicht.aktiv;
    if (!id) return;
    void tick().then(() => {
      const karte = rollfeld?.querySelector(`[data-faden="${CSS.escape(id)}"]`);
      if (karte && typeof karte.scrollIntoView === 'function') karte.scrollIntoView({ block: 'nearest' });
    });
  });

  // Als Leiste unten liegt die Spalte über dem Text. Ihre Höhe gibt dem Text darunter Platz zum Rollen, und eine
  // angesprungene Stelle steht über der Leiste. Geht die Leiste zu einem gewählten Faden auf (Tippen auf eine Stelle),
  // rollt seine Stelle gleich über die Leiste.
  $effect(() => {
    const leiste = spalte;
    if (!anzeige.kommentareUnten || !leiste || typeof ResizeObserver === 'undefined') return;
    const wurzel = document.documentElement;
    let erstes = true;
    const beobachter = new ResizeObserver(() => {
      wurzel.style.setProperty(UEBERLAGERT_UNTEN, `${leiste.offsetHeight}px`);
      if (erstes && kommentarAnsicht.aktiv) fadenWaehlen(kommentarAnsicht.aktiv);
      erstes = false;
    });
    beobachter.observe(leiste);
    return () => {
      beobachter.disconnect();
      wurzel.style.removeProperty(UEBERLAGERT_UNTEN);
    };
  });

  // Schließt die Spalte mit offener Eingabe, ist der neue Kommentar verworfen.
  onDestroy(() => {
    if (kommentarAnsicht.neu) neuVerwerfen();
  });
</script>

<aside
  bind:this={spalte}
  class="kommentare kt-nicht-drucken"
  class:ueberlagert={anzeige.kommentareUeberlagert && !anzeige.kommentareUnten}
  class:unten={anzeige.kommentareUnten}
  use:meldungenAusweichen={{ aktiv: !anzeige.kommentareUnten && (anzeige.kommentareUeberlagert || meldungsplatz.spaltenWeichen), unten: RAHMEN_UNTEN }}
  use:leisteUnten={anzeige.kommentareUnten}
  use:spalteNeben={!anzeige.kommentareUeberlagert && !anzeige.kommentareUnten}
  aria-label={T.kommentare.titel}
>
  <header>
    <h2>{T.kommentare.titel}{#if kommentare.offen > 0}<span class="zahl">{kommentare.offen}</span>{/if}</h2>
    {#if erledigte > 0}
      <button class="kt-knopf flach klein" class:aktiv={kommentarAnsicht.erledigteZeigen} aria-pressed={kommentarAnsicht.erledigteZeigen}
        onclick={() => (kommentarAnsicht.erledigteZeigen = !kommentarAnsicht.erledigteZeigen)}>
        <i class="fa-solid fa-check"></i>{T.kommentare.erledigte(erledigte)}
      </button>
    {/if}
    {#if kommentarSeiteGeht()}
      <button class="kt-knopf flach klein zur-seite" title={T.kommentare.seiteKommentieren} onclick={seiteKommentieren}>
        <i class="fa-regular fa-file-lines"></i>{T.kommentare.zurSeite}
      </button>
    {/if}
    <button class="kt-symbolknopf" title={T.kommentare.schliessen} aria-label={T.kommentare.schliessen} onclick={() => kommentareZeigen(false)}>
      <i class={anzeige.kommentareUnten ? 'fa-solid fa-chevron-down' : 'fa-solid fa-xmark'}></i>
    </button>
  </header>

  <div class="rollfeld" bind:this={rollfeld}>
    {#if kommentare.lage === 'laedt' && faeden.length === 0}
      <p class="hinweis" role="status">{T.kommentare.laedt}</p>
    {:else if kommentare.lage === 'ohneNetz'}
      <p class="hinweis" role="status"><i class="fa-solid fa-wifi"></i>{T.kommentare.ohneNetz}</p>
    {:else if kommentare.lage === 'unlesbar'}
      <p class="hinweis warnung" role="status"><i class="fa-solid fa-triangle-exclamation"></i>{T.kommentare.unlesbar}</p>
    {:else if kommentare.lage === 'fehler'}
      <div class="hinweis warnung" role="status">
        <i class="fa-solid fa-triangle-exclamation"></i>
        <span>{T.kommentare.fehler}</span>
        <button class="kt-knopf flach klein" onclick={() => void kommentare.neuLaden()}>{T.kommentare.neuLaden}</button>
      </div>
    {:else if kommentare.nurLesen}
      <p class="hinweis" role="status"><i class="fa-solid fa-lock"></i>{T.kommentare.nurLesen}</p>
    {/if}

    {#if neu}
      <div class="neu">
        <div class="stelle" class:seite={'seite' in neu}><KommentarStelle anker={neu} /></div>
        {#key neu}
          <KommentarEingabe platzhalter={T.kommentare.platzhalter} beschriftung={T.kommentare.neu} autofokus
            onspeichern={(text) => void neuSpeichern(text)} onabbrechen={neuVerwerfen} />
        {/key}
      </div>
    {/if}

    {#each sichtbar as f (f.id)}
      <KommentarFaden faden={f} aktiv={kommentarAnsicht.aktiv === f.id} verloren={!!gefunden && !!f.wurzel?.anker && !istSeitenAnker(f.wurzel.anker) && !gefunden.has(f.id)} {aenderbar} />
    {/each}

    {#if faeden.length === 0 && !neu && (kommentare.lage === 'bereit' || kommentare.lage === 'ohneNetz')}
      <p class="leer">{aenderbar && sitzung.ansicht === 'bearbeiten' ? T.kommentare.leer : T.kommentare.leerLesen}</p>
    {/if}
  </div>
</aside>

<style>
  .kommentare {
    display: flex;
    flex-direction: column;
    flex: none;
    width: 17rem;
    min-height: 0;
    background: var(--kt-flaeche-leiste);
    border-left: 1px solid var(--kt-linie);
  }
  /* Über der Seite liegend endet sie über den Meldungen; ihre Liste rollt. Als Leiste unten stehen die
     Meldungen über ihr. */
  /* Fest neben dem Inhalt, der für die Meldungen zu schmal ist: Sie weicht unten wie eine Schicht. */
  .kommentare:not(.ueberlagert, .unten) { padding-bottom: var(--kt-meldungen-frei, 0px); }
  .kommentare.ueberlagert {
    position: absolute;
    inset: 0 0 var(--kt-meldungen-frei, 0px) auto;
    z-index: 40;
    width: min(20rem, 92vw);
    box-shadow: var(--kt-schatten);
  }
  /* Am Telefon eine Leiste unten: Der Text darüber bleibt lesbar und eine Stelle antippbar. Sie endet so weit unter dem
     Seitenkopf, dass die Meldungen in ihrer kleinsten Form dazwischen passen (`--kt-meldungen-sockel`); ihre
     Liste rollt. */
  .kommentare.unten {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 40;
    width: auto;
    max-height: min(55%, 30rem, calc(100% - var(--kt-kopf) - var(--kt-meldungen-sockel, 0px)));
    border-left: 0;
    border-top: 1px solid var(--kt-linie);
    border-radius: 6px 6px 0 0;
    box-shadow: var(--kt-schatten);
  }
  header {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-1);
    flex: none;
    min-height: var(--kt-kopf);
    padding: var(--kt-abstand-1) var(--kt-abstand-2) var(--kt-abstand-1) var(--kt-leiste-polster);
  }
  h2 {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    flex: 1;
    min-width: 0;
    margin: 0;
    font-size: 0.875rem;
    font-weight: 600;
  }
  .zahl { color: var(--kt-text-gedimmt); font-weight: 500; }
  .klein { min-height: calc(var(--kt-knopf) - 0.25rem); padding: 0 var(--kt-abstand-2); font-size: 0.8rem; color: var(--kt-text-gedimmt); }
  .klein.aktiv { background: var(--kt-flaeche-aktiv); color: var(--kt-text); }
  .rollfeld {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding-bottom: var(--kt-abstand-4);
  }
  .unten .rollfeld { padding-bottom: calc(var(--kt-abstand-4) + env(safe-area-inset-bottom, 0px)); }
  .hinweis {
    display: flex;
    align-items: flex-start;
    flex-wrap: wrap;
    gap: var(--kt-abstand-2);
    margin: 0 var(--kt-abstand-3) var(--kt-abstand-2);
    padding: var(--kt-abstand-2);
    border-radius: 4px;
    background: var(--kt-flaeche-hover);
    color: var(--kt-text-gedimmt);
    font-size: 0.8rem;
  }
  .hinweis > i { margin-top: 0.15rem; }
  .hinweis > span { flex: 1; min-width: 0; }
  .warnung { color: var(--kt-text); }
  .neu {
    display: flex;
    flex-direction: column;
    gap: var(--kt-abstand-2);
    padding: var(--kt-abstand-2) var(--kt-abstand-3) var(--kt-abstand-3);
    border-bottom: 1px solid var(--kt-linie);
    background: var(--kt-flaeche-inhalt);
  }
  .stelle {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: var(--kt-abstand-1) var(--kt-abstand-2);
    border-radius: 2px;
    background: var(--kt-kommentar-aktiv);
    font-size: 0.8rem;
  }
  .stelle.seite { background: var(--kt-flaeche-hover); }
  .leer {
    margin: 0;
    padding: var(--kt-abstand-2) var(--kt-leiste-polster);
    color: var(--kt-text-gedimmt);
    font-size: 0.8rem;
  }
</style>
