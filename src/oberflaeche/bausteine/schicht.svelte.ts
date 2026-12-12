/**
 * Aktionen für überlagernde Schichten, damit keine sie einzeln nachbauen muss:
 * - `meldungenAusweichen`: meldet die Schicht beim Meldungsplatz an und setzt an ihr `--kt-meldungen-frei`, den Teil
 *   ihrer Fläche, den sie unten für die Meldungen frei lässt (ihr CSS richtet Polster oder Höhe danach). Ändert sich
 *   der Platz, bleibt das fokussierte Element in ihr sichtbar. Schwebende Flächen, die `editor/menues/lage.ts`
 *   platziert, bekommen den Platz zusätzlich über den sichtbaren Bereich.
 * - `leisteUnten`: meldet eine Leiste am unteren Rand an (Tastaturleiste, Schreibfeld, Blättern, Kommentare am
 *   Telefon); sie bleibt, wie sie ist, die Meldungen stehen über ihr (`editor/menues/randleisten.ts`).
 * - `spalteNeben`: meldet eine feste Leiste neben dem Inhalt an (Seitenleiste, Gliederung, Kommentare als Spalte); die
 *   Meldungen stehen über dem Inhaltsbereich zentriert (`zustand/meldungsplatz.svelte.ts`).
 * - `hintergrundSchliesst`: Tipp auf den Hintergrund schließt nur, wenn er dort beginnt und endet und die Fläche
 *   dazwischen still lag (`logik/hintergrund.ts`).
 */
import { untrack } from 'svelte';
import { leisteUntenOeffnen } from '../../editor/menues/randleisten';
import { schichtFrei } from '../logik/meldungsplatz';
import { hintergrundTippSchliesst, type TippStand } from '../logik/hintergrund';
import { meldungsplatz, schichtAnmelden, spalteNebenAnmelden } from '../zustand/meldungsplatz.svelte';

export interface AusweichOptionen {
  /** Nur solange die Schicht wirklich überlagert (etwa die Seitenleiste am Telefon); Vorgabe ja. */
  aktiv?: boolean;
  /**
   * Unterer Rand, an dem gemessen wird; Vorgabe ist die Schicht selbst. Eine Schicht, die ihre eigene Höhe nach dem
   * Platz richtet (statt eines Polsters), misst am Rahmen, in dem sie steht, sonst maße sie sich nach jeder Änderung neu.
   */
  unten?: (schicht: HTMLElement) => number;
  /**
   * Für Flächen, deren Lage ein Skript rechnet statt CSS (Menüs der Schreibseite, Vorschläge der Schlagwörter): bekommt
   * den freizulassenden Teil in px bei jeder Änderung, 0 beim Abmelden.
   */
  beiFrei?: (frei: number) => void;
}

const SELBST = (schicht: HTMLElement) => schicht.getBoundingClientRect().bottom;

/**
 * Unterer Rand des Rahmens, in dem eine Schicht über der Seite liegt (Seitenleiste, Gliederung, Kommentare): Sie wird
 * selbst für die Meldungen kürzer und misst darum nicht an sich.
 */
export const RAHMEN_UNTEN = (schicht: HTMLElement) => (schicht.offsetParent ?? schicht).getBoundingClientRect().bottom;

const VARIABLE = '--kt-meldungen-frei';

/** Hält das fokussierte Element in der Schicht sichtbar, nachdem sie kürzer oder länger geworden ist. */
function fokusSichtbarHalten(schicht: HTMLElement): void {
  requestAnimationFrame(() => {
    const aktiv = document.activeElement;
    if (aktiv instanceof HTMLElement && aktiv !== schicht && schicht.contains(aktiv)) aktiv.scrollIntoView({ block: 'nearest' });
  });
}

export function meldungenAusweichen(schicht: HTMLElement, optionen: AusweichOptionen = {}) {
  let aktiv = optionen.aktiv ?? true;
  let unten = optionen.unten ?? SELBST;
  let beiFrei = optionen.beiFrei;
  let abmelden: (() => void) | null = null;
  let gesetzt = 0;

  function anwenden(): void {
    const frei = aktiv ? schichtFrei({ schichtUnten: unten(schicht), fenster: innerHeight, frei: meldungsplatz.frei }) : 0;
    if (frei === gesetzt) return;
    gesetzt = frei;
    if (frei > 0) schicht.style.setProperty(VARIABLE, `${frei}px`);
    else schicht.style.removeProperty(VARIABLE);
    beiFrei?.(frei);
    fokusSichtbarHalten(schicht);
  }

  function schalten(): void {
    if (aktiv && !abmelden) abmelden = schichtAnmelden();
    if (!aktiv && abmelden) {
      abmelden();
      abmelden = null;
    }
  }

  schalten();
  const beobachtungEnde = $effect.root(() => {
    $effect(() => {
      void meldungsplatz.frei;
      untrack(anwenden);
    });
  });
  window.addEventListener('resize', anwenden);
  // Auch wenn die Schicht selbst ihre Größe ändert (aufgedeckt nach der Hilfe, Leiste ein- und ausgeblendet).
  const groesse = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(anwenden);
  groesse?.observe(schicht);

  return {
    update(neu: AusweichOptionen = {}) {
      aktiv = neu.aktiv ?? true;
      unten = neu.unten ?? SELBST;
      beiFrei = neu.beiFrei;
      schalten();
      anwenden();
    },
    destroy() {
      beobachtungEnde();
      groesse?.disconnect();
      window.removeEventListener('resize', anwenden);
      abmelden?.();
      abmelden = null;
      schicht.style.removeProperty(VARIABLE);
      if (gesetzt > 0) beiFrei?.(0);
    },
  };
}

/** Hält eine Anmeldung, solange `aktiv`; gemeinsam für `leisteUnten` und `spalteNeben`. */
function anmeldenSolange(element: HTMLElement, aktiv: boolean, anmelden: (element: HTMLElement) => () => void) {
  let abmelden: (() => void) | null = null;
  const schalten = (an: boolean) => {
    if (an && !abmelden) abmelden = anmelden(element);
    if (!an && abmelden) {
      abmelden();
      abmelden = null;
    }
  };
  schalten(aktiv);
  return {
    update(an: boolean = true) {
      schalten(an);
    },
    destroy() {
      schalten(false);
    },
  };
}

/** Leiste am unteren Rand, solange `aktiv` (Vorgabe ja); die Meldungen stehen über ihr. */
export function leisteUnten(leiste: HTMLElement, aktiv: boolean = true) {
  return anmeldenSolange(leiste, aktiv, leisteUntenOeffnen);
}

/** Feste Leiste neben dem Inhalt, solange `aktiv` (Vorgabe ja); die Meldungen stehen über dem Inhaltsbereich. */
export function spalteNeben(spalte: HTMLElement, aktiv: boolean = true) {
  return anmeldenSolange(spalte, aktiv, spalteNebenAnmelden);
}

export interface HintergrundOptionen {
  schliessen: () => void;
  /** Die Fläche der Schicht auf dem Hintergrund (Fenster des Dialogs, Liste der Schnellsuche, überlagernde Leiste). */
  flaeche: () => HTMLElement | undefined | null;
}

export function hintergrundSchliesst(hintergrund: HTMLElement, optionen: HintergrundOptionen) {
  let o = optionen;
  let druck: TippStand | null = null;

  const stand = (e: PointerEvent): TippStand => {
    const flaeche = o.flaeche();
    const r = flaeche?.getBoundingClientRect();
    // Weicht die Fläche den Meldungen (`--kt-meldungen-frei` an ihr oder ihrer Schicht), ist der Streifen unter ihr
    // eben noch ihr unterer Teil gewesen.
    const weicht = !!flaeche && parseFloat(getComputedStyle(flaeche).getPropertyValue(VARIABLE)) > 0;
    const imStreifen = !!r && weicht && e.clientX >= r.left && e.clientX <= r.right && e.clientY > r.bottom;
    return { aufHintergrund: e.target === hintergrund, lage: r ? [r.left, r.top, r.right, r.bottom] : [], imStreifen };
  };
  const runter = (e: PointerEvent) => (druck = stand(e));
  const hoch = (e: PointerEvent) => {
    const d = druck;
    druck = null;
    if (hintergrundTippSchliesst(d, stand(e))) o.schliessen();
  };
  const abbrechen = () => (druck = null);

  hintergrund.addEventListener('pointerdown', runter);
  hintergrund.addEventListener('pointerup', hoch);
  hintergrund.addEventListener('pointercancel', abbrechen);
  return {
    update(neu: HintergrundOptionen) {
      o = neu;
    },
    destroy() {
      hintergrund.removeEventListener('pointerdown', runter);
      hintergrund.removeEventListener('pointerup', hoch);
      hintergrund.removeEventListener('pointercancel', abbrechen);
    },
  };
}
