<!--
  Kachel des Bereichs Handschrift (Stufe 3 und 4) nach dem Entwurf: Bild 3:4 mit der Vorschau (Stapel mit zwei
  Blättern darunter, ein langes Blatt läuft unten aus, ein Heft zeigt sein Deckblatt mit Rücken, eine feste Seite sich
  ganz), eine Titelzeile mit "Mehr" und eine Metazeile (Art, Papier bzw. Anzahl, Zeit). Alle Kacheln einer Reihe sind
  gleich hoch und fluchten: Bild, Titel und Metazeile haben feste Höhen, am Telefon reserviert der Titel zwei Zeilen.
  Wahl und Ziel nur über die Fläche. Mit `seite` ist die Kachel eine Seite in der Seitenübersicht eines Hefts.
-->
<script lang="ts">
  import type { BereichEintrag } from '../../kern/handschrift';
  import { geaendertVon } from '../../kern/handschrift';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { tastatur } from '../../kern/tastaturart';
  import { T } from '../../texte/huelle';
  import { hefte } from './hefte.svelte';
  import { vorschauen } from './vorschauen.svelte';
  import { wannText } from './wann';

  export type KachelZiel = 'ziel' | 'gesperrt' | 'davor' | 'danach' | null;

  interface Props {
    eintrag: BereichEintrag;
    href?: string;
    /** Ohne "Mehr" (Lesefassung). */
    mitMenue: boolean;
    /** Seite eines Hefts in seiner Seitenübersicht (Titel "Seite 3"). */
    seite?: boolean;
    neu?: boolean;
    umbenennen?: boolean;
    ziel?: KachelZiel;
    oeffnen: () => void;
    mehr: (anker: HTMLElement) => void;
    umbenannt: (titel: string | null) => void;
  }

  let { eintrag, href, mitMenue, seite = false, neu = false, umbenennen = false, ziel = null, oeffnen, mehr, umbenannt }: Props = $props();

  const oben = $derived(eintrag.art === 'stapel' ? eintrag.blaetter[0] : eintrag.art === 'heft' ? hefte.seiten(eintrag)[0] : eintrag);
  const vorschau = $derived(oben ? vorschauen.von(oben.datei, eintrag.art === 'heft' ? 'deckblatt' : 'blatt') : undefined);
  const artName = $derived(
    eintrag.art === 'stapel' ? T.handschrift.stapel : eintrag.art === 'heft' ? T.handschrift.heft : seite ? T.handschrift.seiteAngabe : T.handschrift.blatt,
  );
  const symbol = $derived(eintrag.art === 'stapel' ? 'fa-solid fa-layer-group' : eintrag.art === 'heft' ? 'fa-solid fa-book' : 'fa-regular fa-file');
  const meta = $derived(
    eintrag.art === 'stapel'
      ? T.handschrift.anzahl(eintrag.blaetter.length)
      : eintrag.art === 'heft'
        ? T.handschrift.seiten(eintrag.seiten.length)
        : vorschau?.papier ? (T.handschrift.papierarten[vorschau.papier] ?? '') : '',
  );
  const wann = $derived(wannText(geaendertVon(eintrag, (p) => arbeitsbereich.geaendert(p))));

  let feld = $state<HTMLInputElement | null>(null);
  let fertig = false;
  /** Erst ein Feld, das den Fokus hatte, übernimmt beim Verlassen (das Menü gibt ihn beim Schließen an "Mehr" zurück). */
  let hatteFokus = false;

  $effect(() => {
    const f = feld;
    if (!umbenennen || !f) return;
    fertig = false;
    hatteFokus = false;
    const bild = requestAnimationFrame(() => {
      f.focus();
      f.select();
    });
    return () => cancelAnimationFrame(bild);
  });

  function abschliessen(uebernehmen: boolean): void {
    if (fertig) return;
    fertig = true;
    umbenannt(uebernehmen ? (feld?.value.trim() ?? null) || null : null);
  }

  function klick(e: MouseEvent): void {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    oeffnen();
  }
</script>

<article class="karte" class:neu class:ziel={ziel === 'ziel'} class:gesperrt={ziel === 'gesperrt'} class:davor={ziel === 'davor'}
  class:danach={ziel === 'danach'} data-karte data-id={eintrag.id} data-art={eintrag.art} aria-label={T.handschrift.karte(eintrag.titel, artName)}>
  <a class="bild" class:fest={vorschau?.fest} {href} tabindex="-1" aria-hidden="true" onclick={klick} draggable="false">
    <span class="papier" class:laenger={vorschau?.laenger} class:fest={vorschau?.fest}>
      {#if vorschau?.svg}
        <!-- Selbst erzeugt aus den Zahlen des Blatts (handschrift/vorschau.ts), nie Text aus der Datei. -->
        {@html vorschau.svg}
      {:else if eintrag.art !== 'blatt' && !oben}
        <span class="leer-stapel"><i class={symbol}></i></span>
      {:else}
        <span class="leer-blatt"></span>
      {/if}
    </span>
  </a>
  <div class="zeile">
    {#if umbenennen}
      <input use:tastatur={'name'} bind:this={feld} class="kt-eingabe umbenennen" value={eintrag.titel} aria-label={T.handschrift.name}
        onkeydown={(e) => {
          if (e.key === 'Enter') abschliessen(true);
          if (e.key === 'Escape') abschliessen(false);
        }}
        onfocus={() => (hatteFokus = true)}
        onblur={() => hatteFokus && abschliessen(true)} />
    {:else}
      <a class="titel" {href} onclick={klick} draggable="false"><span>{eintrag.titel}</span></a>
    {/if}
    {#if mitMenue}
      <button class="kt-symbolknopf mehr kt-nebenwerkzeug" data-mehr title={T.schreibseite.mehr} aria-label={T.handschrift.mehr(eintrag.titel)}
        aria-haspopup="menu" onclick={(e) => mehr(e.currentTarget)}><i class="fa-solid fa-ellipsis"></i></button>
    {/if}
  </div>
  <div class="meta">
    <i class={symbol} title={artName} aria-label={artName}></i><span>{meta}</span><span class="wann">{wann}</span>
  </div>
</article>

<style>
  .karte {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: var(--kt-abstand-2);
    border-radius: 4px;
    background: transparent;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    touch-action: pan-y;
  }
  @media (hover: hover) {
    .karte:hover { background: var(--kt-flaeche-hover); }
  }
  .karte:focus-within { background: var(--kt-flaeche-hover); }
  .karte.neu, .karte.ziel { background: var(--kt-akzent-flaeche); }
  .karte.gesperrt { background: var(--kt-gefahr-flaeche); }
  /* Ablagelinie wie im Seitenbaum: davor oder danach */
  .karte.davor::before, .karte.danach::after {
    content: '';
    position: absolute;
    top: var(--kt-abstand-2);
    bottom: var(--kt-abstand-2);
    width: 2px;
    border-radius: 1px;
    background: var(--kt-ablage-linie);
  }
  .karte.davor::before { left: calc(var(--kt-abstand-3) / -2 - 1px); }
  .karte.danach::after { right: calc(var(--kt-abstand-3) / -2 - 1px); }
  :global(.karte.gezogen) { z-index: 20; background: var(--kt-flaeche-schwebend); box-shadow: var(--kt-schatten); pointer-events: none; }

  .bild {
    position: relative;
    display: block;
    aspect-ratio: 3 / 4;
    padding: 8% 8% 0;
    overflow: hidden;
    border-radius: 2px;
    background: var(--kt-flaeche-leiste);
    color: var(--kt-text);
    text-decoration: none;
    -webkit-user-drag: none;
  }
  .papier { position: relative; display: block; width: 100%; height: 100%; }
  /* Feste Seite (Heft): Die Vorschau zeichnet die ganze Seite mit eigenem Rand auf den Tisch der Kachel. */
  .papier.fest > :global(svg) { background: transparent; box-shadow: none; }
  .bild.fest { padding: 6%; }
  .papier > :global(svg), .leer-blatt, .leer-stapel {
    position: relative;
    z-index: 1;
    display: block;
    width: 100%;
    height: 100%;
    background: var(--kt-flaeche-inhalt);
    box-shadow: 0 0 0 1px var(--kt-linie);
  }
  /* Ein Blatt zeigt den Anfang seiner ersten Seite und läuft unten aus. */
  .karte[data-art='blatt'] .papier.laenger::after {
    content: '';
    position: absolute;
    left: -1px;
    right: -1px;
    bottom: 0;
    height: 22%;
    z-index: 2;
    background: linear-gradient(to bottom, transparent, var(--kt-flaeche-leiste));
  }
  .karte[data-art='stapel'] .bild { padding: 8% 10% 10% 8%; }
  /* Stapel: zwei Blätter darunter */
  .karte[data-art='stapel'] .papier { z-index: 0; isolation: isolate; }
  .karte[data-art='stapel'] .papier::before {
    content: '';
    position: absolute;
    inset: 0;
    background: var(--kt-flaeche-inhalt);
    box-shadow: 0 0 0 1px var(--kt-linie);
    transform: translate(4%, 3%) rotate(1.5deg);
  }
  .karte[data-art='stapel'] .papier::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    background: var(--kt-flaeche-inhalt);
    box-shadow: 0 0 0 1px var(--kt-linie);
    transform: translate(8%, 6%) rotate(3deg);
  }
  .leer-stapel { display: flex; align-items: center; justify-content: center; color: var(--kt-platzhalter); font-size: 1.5rem; }

  .zeile {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-1);
    min-height: max(var(--kt-knopf), var(--kt-tippziel));
    margin-top: var(--kt-abstand-2);
  }
  .titel {
    flex: 1;
    min-width: 0;
    align-self: stretch;
    display: flex;
    align-items: center;
    padding: 0 var(--kt-abstand-1);
    color: var(--kt-text);
    font-size: 0.95rem;
    font-weight: 600;
    text-decoration: none;
    overflow: hidden;
    white-space: nowrap;
    -webkit-user-drag: none;
  }
  .titel > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .umbenennen { flex: 1; min-width: 0; width: auto; font-weight: 600; }
  .mehr { position: relative; z-index: 2; }
  .meta {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    min-width: 0;
    min-height: 1.25rem;
    padding: 0 var(--kt-abstand-1);
    color: var(--kt-text-gedimmt);
    font-size: 0.8rem;
    white-space: nowrap;
  }
  .meta > i { flex: none; width: 1rem; text-align: center; color: var(--kt-symbol); }
  .meta > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .meta .wann { margin-left: auto; flex: none; max-width: 45%; }

  @container uebersicht (max-width: 30rem) {
    /* Zwei schmale Spalten: Titel bis zu zwei Zeilen statt gekürzt, beide immer reserviert, damit die Metazeilen
       einer Reihe fluchten; Titel und Menü stehen oben. */
    .zeile { align-items: flex-start; }
    .titel {
      align-items: flex-start;
      white-space: normal;
      min-height: calc(2 * 1.25em + 0.5rem);
      padding-top: 0.25rem;
      padding-bottom: 0.25rem;
    }
    .titel > span {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
      line-height: 1.25;
      overflow-wrap: break-word;
      -webkit-hyphens: auto;
      hyphens: auto;
    }
    .meta .wann { display: none; }
  }
</style>
