<!--
  Titel als großes Feld (Dateiname der Seite). Enter oder Pfeil runter springt sofort in den Text, das Umbenennen läuft
  danach. Verlassen benennt um (mit Folgenvorschau, falls Links betroffen sind), nicht aber der Weg in einen Dialog, der
  den Fokus danach zurückgibt. Jeder Wechsel der Seite oder Ansicht wartet, bis die Seite umbenannt ist (`freigeben`), auch mit einem neuen Entwurf, der während des Umbenennens kam. Geht der Name nicht (vergeben, ungültig,
  Folgenvorschau abgebrochen), nennt die Meldung den Grund und bietet "Verwerfen"; der Entwurf bleibt stehen. Den Fokus
  holt erst ein Wechselversuch ins Feld, nie die Meldung oder Mod+S. Jeder Wechsel bleibt aus, bis ein gültiger Name
  kommt oder Esc bzw. "Verwerfen" den alten zurückholt; Esc löst auch ein Umbenennen, das hängt. Gibt es die Seite nicht
  mehr (anderswo gelöscht oder verschoben), ist der Entwurf mit einer Meldung verworfen. Ein leerer Titel benennt nichts
  um. Ein Entwurf übersteht das Neuladen und steht danach wieder im Feld, noch nicht übernommen, sobald es bearbeitbar
  ist (`entwuerfe.ts`).
  Seitensymbol (nur Markdown): gesetzt steht es groß vor dem Titel und öffnet mit einem Tipp die Wahl; ohne
  Symbol erscheint links vom Titel beim Überfahren (mit dem Finger immer) der Knopf "Symbol". Ändern wie die
  Schlagwörter, also nicht in der Ansicht Lesen.
-->
<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import { onMount, untrack } from 'svelte';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { dokumente } from '../../kern/dokument.svelte';
  import { T } from '../../texte/huelle';
  import { sitzung } from '../zustand/sitzung.svelte';
  import * as aktion from '../dienste/aktionen';
  import { aktuellerText } from '../dienste/text';
  import { seitenMeta } from '../../kern/seitenbaum';
  import { fokusGehtInDialog, vorVerlassenAnmelden } from '../dienste/verlassen';
  import { entwurfAnmelden, textentwurf, type Textentwurf } from '../dienste/entwuerfe';
  import SymbolWahl from '../bausteine/SymbolWahl.svelte';

  const dok = $derived(dokumente.zustand.aktuell);
  // Der Titel ist der Dateiname: Umbenennen ist ein Umbau, ohne Netz merkt ein zentraler Bereich ihn vor.
  const nurLesen = $derived(sitzung.ansicht === 'lesen' || !arbeitsbereich.zustand.bereich?.faehigkeiten.schreiben || !dok?.pfad);

  const markdown = $derived(dok?.art === 'markdown');
  const symbol = $derived.by(() => {
    void sitzung.textStand;
    void sitzung.ansicht;
    return markdown ? seitenMeta(aktuellerText()).symbol : undefined;
  });
  const symbolAenderbar = $derived(markdown && !!dok?.pfad && sitzung.ansicht !== 'lesen' && !!arbeitsbereich.zustand.bereich?.faehigkeiten.schreiben);
  let symbolKnopf = $state<HTMLButtonElement | null>(null);
  let wahlOffen = $state(false);

  // Das Feld gehört zur Seite, mit der es entsteht (Arbeitsflaeche baut die Seite je Dokument neu auf).
  const eigenesDok = dokumente.zustand.aktuell;
  let feld: HTMLTextAreaElement;
  let wert = $state(dokumente.zustand.aktuell?.titel ?? '');
  /** Im Feld steht ein Entwurf, der noch nicht übernommen ist. */
  let bearbeitet = false;

  $effect(() => {
    const titel = dok?.titel ?? '';
    if (!bearbeitet) wert = titel;
  });

  $effect(() => {
    void wert;
    hoeheAnpassen();
  });

  // Neue Seite oder F2: Titel markieren, damit Tippen ihn ersetzt.
  $effect(() => {
    if (!sitzung.titelFokus) return;
    sitzung.titelFokus = false;
    queueMicrotask(() => {
      feld.focus();
      feld.select();
    });
  });

  function hoeheAnpassen(): void {
    if (!feld) return;
    feld.style.height = 'auto';
    feld.style.height = `${feld.scrollHeight}px`;
  }

  function inDenText(): void {
    if (sitzung.ansicht === 'quelltext') sitzung.quelltext?.focus();
    else sitzung.editor?.fokus();
  }

  /** Der laufende Versuch umzubenennen: Wer die Seite verlässt, wartet ihn ab, statt einen zweiten zu beginnen. */
  let laufend: Promise<boolean> | null = null;
  /** Lässt alle, die auf den laufenden Versuch warten, weitergehen (Esc, Verwerfen). */
  let abloesen: (() => void) | null = null;
  /** Zählt die Versuche; Verwerfen zählt mit, danach ändert der Ausgang eines älteren Versuchs nichts mehr am Feld. */
  let versuch = 0;
  /** Der Entwurf, der zuletzt nicht ging: Verlassen versucht ihn nicht noch einmal (seine Meldung steht schon da). */
  let abgelehnt: string | null = null;

  /**
   * Übernimmt den Entwurf (Verlassen des Felds, Enter, vor jedem Wechsel). Läuft schon ein Versuch, kommt nach ihm dran,
   * was inzwischen neu getippt ist. False heißt: Er ließ sich nicht übernehmen (Name vergeben oder ungültig,
   * Folgenvorschau abgebrochen); die Meldung nennt den Grund, und er bleibt zum Verbessern im Feld.
   */
  function fertig(): Promise<boolean> {
    if (laufend) return laufend.then((ok) => (ok ? fertig() : false));
    if (!bearbeitet) return Promise.resolve(true);
    let loesen!: () => void;
    const geloest = new Promise<boolean>((r) => (loesen = () => r(true)));
    const dieser: Promise<boolean> = Promise.race([entwurfUebernehmen(++versuch), geloest]).finally(() => {
      if (laufend === dieser) {
        laufend = null;
        abloesen = null;
      }
    });
    laufend = dieser;
    abloesen = loesen;
    return dieser.then((ok) => (ok ? fertig() : false));
  }

  async function entwurfUebernehmen(nr: number): Promise<boolean> {
    bearbeitet = false;
    const versucht = wert;
    const neu = versucht.replace(/\s+/g, ' ').trim();
    // Umbenannt wird nur die eigene Seite. Verlässt der Fokus das Feld erst beim Abbau, ist schon eine andere offen.
    if (dokumente.zustand.aktuell !== eigenesDok || !neu || neu === dok?.titel) {
      wert = dok?.titel ?? '';
      return true;
    }
    const ok = await aktion.titelUebernehmen(neu, { verwerfen: entwurfVerwerfen });
    if (!ok && nr === versuch) {
      bearbeitet = true;
      abgelehnt = versucht;
    }
    return ok;
  }

  /**
   * Holt den gespeicherten Titel zurück (Esc, "Verwerfen" in der Meldung) und lässt den Wechsel wieder zu, auch wenn ein
   * Umbenennen hängt. Läuft es doch noch durch, heißt die Seite danach so (es lässt sich nicht zurückholen).
   */
  function entwurfVerwerfen(): void {
    versuch++;
    abgelehnt = null;
    abloesen?.();
    laufend = null;
    abloesen = null;
    bearbeitet = false;
    wert = dok?.titel ?? '';
  }

  /** Vor dem Löschen der Seite: verwerfen statt umbenennen; ein Umbenennen, das schon läuft, erst abwarten. */
  async function vorDemLoeschen(): Promise<void> {
    if (laufend) await laufend;
    entwurfVerwerfen();
  }

  /**
   * Verlassen übernimmt, nur nicht auf dem Weg in einen Dialog und nicht einen Entwurf, der eben schon nicht ging: Sonst
   * ersetzte die neue Meldung die alte, während man auf ihren Knopf "Verwerfen" klickt, und der Klick ginge ins Leere.
   */
  function verlassen(e: FocusEvent): void {
    if (fokusGehtInDialog(e) || (bearbeitet && wert === abgelehnt)) return;
    void fertig();
  }

  /** Über das Neuladen: ein neuer Name, der noch nicht übernommen ist (auch, solange er es gerade wird). */
  function entwurfLesen(): Textentwurf | null {
    const neu = (bearbeitet || laufend !== null) && wert.trim() !== '' && wert !== (dok?.titel ?? '');
    return neu ? { text: wert, fokus: document.activeElement === feld } : null;
  }

  function entwurfSetzen(entwurf: Textentwurf): void {
    bearbeitet = true;
    wert = entwurf.text;
    if (entwurf.fokus) feld.focus();
  }

  function tasten(e: KeyboardEvent): void {
    if (e.key === 'Enter' || (e.key === 'ArrowDown' && !e.shiftKey)) {
      e.preventDefault();
      // Sofort in den Text, was danach getippt wird, gehört dorthin; das Umbenennen läuft weiter.
      void fertig();
      inDenText();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      entwurfVerwerfen();
      feld.blur();
    }
  }

  // Ein gemerkter Entwurf kommt erst ins Feld, wenn es bearbeitbar ist (nach dem Neuladen in Lesen erst in Bearbeiten).
  $effect(() => {
    if (nurLesen) return;
    return untrack(() => entwurfAnmelden({ kennung: 'titel', lesen: entwurfLesen, setzen: entwurfSetzen, pruefen: textentwurf, ausgang: () => dok?.titel ?? '' }));
  });

  onMount(() => {
    hoeheAnpassen();
    const beobachter = new ResizeObserver(hoeheAnpassen);
    beobachter.observe(feld.parentElement ?? feld);
    // Vor dem Wechsel übernehmen, solange die eigene Seite noch offen ist (wie die Karte Eigenschaften).
    const abVerlassen = vorVerlassenAnmelden({ abschliessen: fertig, verwerfen: vorDemLoeschen, fokussieren: () => feld.focus() });
    return () => {
      beobachter.disconnect();
      abVerlassen();
    };
  });
</script>

<div class="titelzeile">
{#if symbol && symbolAenderbar}
  <button class="symbol" bind:this={symbolKnopf} title={T.seite.symbolAendern} aria-label={T.seite.symbolAendern} aria-haspopup="dialog"
    onclick={() => (wahlOffen = !wahlOffen)}>{symbol}</button>
{:else if symbol}
  <span class="symbol" aria-hidden="true">{symbol}</span>
{:else if symbolAenderbar}
  <button class="kt-symbolknopf symbol-neu kt-nicht-drucken" class:offen={wahlOffen} bind:this={symbolKnopf} title={T.seite.symbol} aria-label={T.seite.symbol}
    aria-haspopup="dialog" onclick={() => (wahlOffen = !wahlOffen)}><i class="fa-regular fa-face-smile"></i></button>
{/if}
<textarea use:tastatur={'titel'}
  bind:this={feld}
  bind:value={wert}
  class="titel kt-seitentitel"
  rows="1"
  placeholder={T.seite.ohneTitel}
  aria-label={T.seite.titelBeschriftung}
  readonly={nurLesen}
  oninput={() => (bearbeitet = true)}
  onkeydown={tasten}
  onblur={verlassen}
></textarea>
</div>

{#if wahlOffen}
  <SymbolWahl anker={symbolKnopf} {symbol} onwahl={aktion.offenesSymbolSetzen} onschliessen={() => (wahlOffen = false)} />
{/if}

<style>
  .titelzeile {
    --titel-groesse: 2.5rem;
    /* Linker Rand der Spalte (Seite.svelte), in dem der Knopf "Symbol" steht. */
    --symbol-rinne: max(var(--kt-inhalt-rand), calc(var(--kt-griff-rinne) + var(--kt-klapp-rinne)));
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: var(--kt-abstand-2);
    margin: 0 0 var(--kt-abstand-2);
  }
  /* Gesetztes Symbol: so groß wie der Titel, auf seiner ersten Zeile. */
  .symbol {
    flex: none;
    padding: 0 var(--kt-abstand-1);
    border: 0;
    border-radius: 6px;
    background: transparent;
    font-size: var(--titel-groesse);
    line-height: 1.2;
  }
  button.symbol:hover, button.symbol:focus-visible { background: var(--kt-flaeche-hover); }
  /*
   * Ohne Symbol: der Knopf steht links neben dem Titel im Rand der Spalte, mittig auf der ersten Zeile, und nimmt dem
   * Titel keinen Platz. Nie breiter als der Rand; bleibt Platz, steht er mit kleinem Abstand zum Titel.
   */
  .symbol-neu {
    --symbol-knopf: min(max(var(--kt-knopf), var(--kt-tippziel)), var(--symbol-rinne));
    position: absolute;
    right: 100%;
    top: calc((1.2 * var(--titel-groesse) - var(--symbol-knopf)) / 2);
    width: var(--symbol-knopf);
    min-width: 0;
    height: var(--symbol-knopf);
    min-height: 0;
    margin-right: max(0px, min(var(--kt-abstand-1), calc(var(--symbol-rinne) - var(--symbol-knopf))));
    opacity: 0;
    transition: opacity 0.12s;
  }
  .titelzeile:hover .symbol-neu, .symbol-neu:focus-visible, .symbol-neu.offen { opacity: 1; }
  @media (hover: none) {
    .symbol-neu { opacity: 1; }
  }
  .titel {
    display: block;
    flex: 1;
    min-width: 0;
    width: 100%;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--kt-text);
    font-family: var(--kt-schrift-text);
    font-size: var(--titel-groesse);
    font-weight: 700;
    line-height: 1.2;
    letter-spacing: -0.01em;
    resize: none;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  .titel::placeholder { color: var(--kt-platzhalter); }
  .titel[readonly] { cursor: default; }
  @media (max-width: 48rem) {
    .titelzeile { --titel-groesse: 2rem; --symbol-rinne: max(var(--kt-rand-telefon), var(--kt-klapp-rinne)); }
  }
</style>
