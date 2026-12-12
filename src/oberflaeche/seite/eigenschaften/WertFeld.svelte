<!--
  Wert einer Eigenschaft als Eingabe (Text, Zahl, Datum, Link): flach in der Zeile, mit Fläche beim Überfahren
  und im Fokus. Text und Link brechen um und wachsen mit, damit nichts abgeschnitten wird. Enter übernimmt, Esc verwirft
  den Entwurf (ohne Entwurf verlässt Esc das Feld), Verlassen übernimmt, auch mit Tab, nicht aber der Weg in einen
  Dialog, der den Fokus danach zurückgibt. Ebenso übernimmt der Wechsel der Seite oder Ansicht, bei dem der Fokus im
  Feld bleiben kann (Mod+[). Eine Eingabe, die so nicht geht, nennt eine Meldung mit dem Knopf "Verwerfen" (holt den
  gespeicherten Wert zurück), und der Entwurf bleibt zum Verbessern stehen, auch beim Verlassen; solange bleibt jeder
  Wechsel aus, und ein Wechselversuch holt den Fokus ins Feld. Ein Entwurf übersteht das Neuladen und steht
  danach wieder im Feld, noch nicht übernommen. Ein Link hat daneben den Knopf zum Öffnen.
-->
<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { einstellungen } from '../../../kern/einstellungen.svelte';
  import { tastatur, type Tastaturart } from '../../../kern/tastaturart';
  import { T } from '../../../texte/huelle';
  import { melden } from '../../zustand/meldungen.svelte';
  import { editorKontext } from '../../editorKontext';
  import { fokusGehtInDialog, verwerfenKnopf, vorVerlassenAnmelden } from '../../dienste/verlassen';
  import { entwurfAnmelden, textentwurf, type Textentwurf } from '../../dienste/entwuerfe';
  import { verlaufTaste } from './verlauf';

  type FeldArt = 'text' | 'zahl' | 'datum' | 'link';

  let {
    art,
    wert,
    name,
    onuebernehmen,
  }: {
    art: FeldArt;
    /** Gespeicherter Wert (Datum als `JJJJ-MM-TT`). */
    wert: string;
    /** Name der Eigenschaft für Beschriftung und Meldungen. */
    name: string;
    /** Übernimmt eine Eingabe; liefert eine Meldung, wenn sie so nicht geht. */
    onuebernehmen: (eingabe: string) => string | null;
  } = $props();

  const TASTATUR: Record<FeldArt, Tastaturart> = { text: 'zeile', zahl: 'zahl', datum: 'kennung', link: 'adresse' };

  let rahmen: HTMLSpanElement;
  let feld = $state<HTMLInputElement | HTMLTextAreaElement>();
  let entwurf = $state('');
  let bearbeitet = false;
  /** Der Entwurf, dessen Meldung zuletzt kam: Verlassen meldet ihn nicht noch einmal. */
  let gemeldet: string | null = null;

  $effect(() => {
    const gespeichert = wert;
    if (!bearbeitet) entwurf = gespeichert;
  });

  // Text und Link: so hoch wie ihr Inhalt, auch nach Änderungen von außen, bei anderer Breite und anderer Schrift.
  function hoeheAnpassen(): void {
    if (!(feld instanceof HTMLTextAreaElement)) return;
    feld.style.height = 'auto';
    feld.style.height = `${feld.scrollHeight}px`;
  }

  $effect(() => {
    void entwurf;
    void einstellungen.schriftgroesse;
    void einstellungen.schriftart;
    void einstellungen.dichte;
    hoeheAnpassen();
  });

  onMount(() => {
    let breite = -1;
    const beobachter = new ResizeObserver(([eintrag]) => {
      if (Math.abs(eintrag.contentRect.width - breite) < 0.5) return;
      breite = eintrag.contentRect.width;
      hoeheAnpassen();
    });
    beobachter.observe(rahmen);
    document.fonts?.addEventListener('loadingdone', hoeheAnpassen);
    // Ein Entwurf gehört zu dieser Seite: Vor dem Wechsel übernehmen, solange sie noch offen ist.
    const abVerlassen = vorVerlassenAnmelden({ abschliessen: verlassen, verwerfen, fokussieren: () => feld?.focus() });
    const abEntwurf = entwurfAnmelden({
      get kennung() {
        return `wert:${name}`;
      },
      lesen: entwurfLesen,
      setzen: entwurfSetzen,
      pruefen: textentwurf,
      ausgang: () => wert,
    });
    return () => {
      beobachter.disconnect();
      document.fonts?.removeEventListener('loadingdone', hoeheAnpassen);
      abVerlassen();
      abEntwurf();
    };
  });

  /** Nach dem Übernehmen zeigt das Feld den Wert, wie er gespeichert ist (etwa "3.5" nach "3,5"). */
  function gespeichertZeigen(): void {
    bearbeitet = false;
    void tick().then(() => {
      if (!bearbeitet) entwurf = wert;
    });
  }

  function uebernehmen(): string | null {
    const fehler = onuebernehmen(entwurf);
    if (!fehler) gespeichertZeigen();
    return fehler;
  }

  function verwerfen(): void {
    bearbeitet = false;
    gemeldet = null;
    entwurf = wert;
  }

  /** Nennt, warum der Entwurf so nicht geht; "Verwerfen" holt den gespeicherten Wert zurück. */
  function fehlerMelden(fehler: string): void {
    gemeldet = entwurf;
    melden(fehler, 'fehler', verwerfenKnopf({ verwerfen }));
  }

  function tasten(e: KeyboardEvent): void {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!bearbeitet) return;
      const fehler = uebernehmen();
      if (fehler) fehlerMelden(fehler);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (bearbeitet) verwerfen();
      else feld?.blur();
    } else if (!bearbeitet) {
      verlaufTaste(e);
    }
  }

  /** Übernimmt beim Verlassen und vor jedem Wechsel; false, wenn der Entwurf so nicht geht (er bleibt stehen). */
  function verlassen(): boolean {
    if (!bearbeitet) return true;
    const fehler = uebernehmen();
    if (fehler) fehlerMelden(fehler);
    return !fehler;
  }

  /**
   * Verlassen übernimmt, nur nicht auf dem Weg in einen Dialog und nicht einen Entwurf, dessen Meldung schon steht: Sonst
   * ersetzte die neue Meldung die alte, während man auf ihren Knopf "Verwerfen" klickt, und der Klick ginge ins Leere.
   */
  function feldVerlassen(e: FocusEvent): void {
    if (fokusGehtInDialog(e) || (bearbeitet && entwurf === gemeldet)) return;
    verlassen();
  }

  /** Über das Neuladen: ein Entwurf, der noch nicht übernommen ist. */
  function entwurfLesen(): Textentwurf | null {
    return bearbeitet && entwurf !== wert ? { text: entwurf, fokus: document.activeElement === feld } : null;
  }

  function entwurfSetzen(gemerkt: Textentwurf): void {
    bearbeitet = true;
    entwurf = gemerkt.text;
    if (gemerkt.fokus) void tick().then(() => feld?.focus());
  }
</script>

<span class="wertfeld" bind:this={rahmen}>
  {#if art === 'zahl'}
    <input use:tastatur={'zahl'} bind:this={feld} bind:value={entwurf} class="feld zahl"
      placeholder={T.eigenschaften.leer} aria-label={T.eigenschaften.wertVon(name)} onkeydown={tasten} onblur={feldVerlassen} oninput={() => (bearbeitet = true)} />
  {:else if art === 'datum'}
    <input use:tastatur={'kennung'} bind:this={feld} bind:value={entwurf} type="date" class="feld"
      aria-label={T.eigenschaften.wertVon(name)} onkeydown={tasten} onblur={feldVerlassen} oninput={() => (bearbeitet = true)} />
  {:else}
    <textarea use:tastatur={TASTATUR[art]} bind:this={feld} bind:value={entwurf} class="feld" class:link={art === 'link'} rows="1"
      placeholder={T.eigenschaften.leer} aria-label={T.eigenschaften.wertVon(name)} onkeydown={tasten} onblur={feldVerlassen} oninput={() => (bearbeitet = true)}
    ></textarea>
    {#if art === 'link' && wert}
      <button class="kt-symbolknopf oeffnen" title={T.eigenschaften.linkOeffnen} aria-label={T.eigenschaften.linkOeffnen}
        onclick={() => editorKontext.linkOeffnen(wert)}><i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i></button>
    {/if}
  {/if}
</span>

<style>
  .wertfeld {
    display: flex;
    align-items: flex-start;
    gap: var(--kt-abstand-1);
    flex: 1 1 auto;
    min-width: 0;
  }
  .feld {
    display: block;
    flex: 1 1 auto;
    width: 100%;
    min-width: 0;
    min-height: var(--eig-zeile);
    margin: 0;
    padding: max(0px, calc((var(--eig-zeile) - 1.45em) / 2)) var(--kt-abstand-2);
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-text);
    font-size: max(0.875rem, var(--kt-eingabe-mindestschrift));
    line-height: 1.45;
  }
  textarea.feld {
    resize: none;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  .feld::placeholder { color: var(--kt-platzhalter); }
  .feld:hover { background: var(--kt-flaeche-hover); }
  .feld:focus { background: var(--kt-flaeche-aktiv); }
  .feld.zahl { font-variant-numeric: tabular-nums; }
  /* Datum: so breit wie es ist, die Wahl steht gleich daneben. */
  .feld[type='date'] { flex: 0 1 auto; width: auto; }
  .feld[type='date']::-webkit-calendar-picker-indicator { opacity: 0.55; cursor: pointer; }
  .oeffnen {
    width: var(--eig-zeile);
    min-width: var(--eig-zeile);
    height: var(--eig-zeile);
    min-height: var(--eig-zeile);
    font-size: 0.75rem;
  }
</style>
