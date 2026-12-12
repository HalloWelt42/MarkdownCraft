/**
 * Bildschirmtastatur am Telefon und Tablet. Ist sie offen und steht der Fokus im Inhalt der Seite (Text,
 * Titel, Quelltext), wird der Aufbau schlank: Kopf und obere Werkzeugleiste weichen, eine schmale Leiste steht direkt
 * über der Tastatur, und die Schreibmarke bleibt im Bild. Eine angeschlossene Tastatur am Tablet verkleinert den
 * sichtbaren Bereich nur um die Kürzelleiste des Geräts; das bleibt unter der Schwelle, dann bleibt alles wie immer.
 */
import { anzeige } from './anzeige.svelte';

/** Ab dieser Höhe (CSS-Pixel) gilt der verdeckte Teil als Bildschirmtastatur, nicht als Kürzelleiste. */
export const TASTATUR_VORGABEN = { mindestHoehePx: 150 } as const;

/** Kennung des Rollbereichs der Seite (Seite.svelte). */
const INHALT_ID = 'inhalt';

class Tastatur {
  /** Fokus im Inhalt der Seite: null, im Editor oder in einem anderen Feld (Titel, Quelltext, Schlagwort). */
  feld = $state<'editor' | 'anderes' | null>(null);

  /** Bildschirmtastatur offen (Finger, verdeckter Teil über der Schwelle). */
  get offen(): boolean {
    return anzeige.beruehrung && anzeige.tastatur >= TASTATUR_VORGABEN.mindestHoehePx;
  }

  /** Schlanker Aufbau: Tastatur offen und Fokus im Inhalt der Seite. */
  get schlank(): boolean {
    return this.offen && this.feld !== null;
  }
}

export const tastatur = new Tastatur();

/** Schließt die Bildschirmtastatur: Der Fokus verlässt das Feld, die Schreibmarke bleibt im Text stehen. */
export function tastaturWeg(): void {
  const aktiv = document.activeElement;
  if (aktiv instanceof HTMLElement) aktiv.blur();
}

/** Wo steht der Fokus? `editorDom` ist die Fläche des Editors der offenen Seite (falls es einen gibt). */
export function fokusFeld(aktiv: Element | null, editorDom: Element | null): 'editor' | 'anderes' | null {
  const inhalt = document.getElementById(INHALT_ID);
  if (!aktiv || !inhalt || !inhalt.contains(aktiv) || aktiv === inhalt) return null;
  if (editorDom?.contains(aktiv)) return 'editor';
  const feld = aktiv instanceof HTMLElement && (aktiv.isContentEditable || ['INPUT', 'TEXTAREA'].includes(aktiv.tagName));
  return feld ? 'anderes' : null;
}

/**
 * Hält die Schreibmarke über der Tastatur sichtbar: Liegt sie unter der Unterkante des Rollbereichs (oder über
 * seiner Oberkante), rollt der Bereich um genau so viel. Für Editor, Quelltext und Textfläche gleich.
 */
export function schreibmarkeZeigen(abstand = 16): void {
  const inhalt = document.getElementById(INHALT_ID);
  const auswahl = document.getSelection();
  if (!inhalt || !auswahl || auswahl.rangeCount === 0) return;
  const bereich = auswahl.getRangeAt(0);
  if (!inhalt.contains(bereich.startContainer)) return;
  const marke = bereich.getClientRects()[0] ?? bereich.getBoundingClientRect();
  if (!marke || (marke.top === 0 && marke.bottom === 0)) return;
  const sicht = inhalt.getBoundingClientRect();
  if (marke.bottom > sicht.bottom - abstand) inhalt.scrollTop += marke.bottom - sicht.bottom + abstand;
  else if (marke.top < sicht.top + abstand) inhalt.scrollTop -= sicht.top + abstand - marke.top;
}

/** Verfolgt den Fokus und hält die Schreibmarke beim Auf- und Zugehen der Tastatur im Bild; liefert die Abmeldung. */
export function tastaturVerfolgen(editorDom: () => Element | null): () => void {
  let rahmen = 0;
  // Nach dem laufenden Schritt: `focusout` kommt auch, wenn Svelte ein Element mit Fokus beim Abbau entfernt, und
  // Zustand darf sich mitten im Abbau nicht ändern (state_unsafe_mutation).
  const pruefen = () => queueMicrotask(() => (tastatur.feld = fokusFeld(document.activeElement, editorDom())));
  const nachLage = () => {
    cancelAnimationFrame(rahmen);
    // Zwei Bilder: erst setzt die App ihre Höhe, dann steht der neue Aufbau.
    rahmen = requestAnimationFrame(() => (rahmen = requestAnimationFrame(() => {
      if (tastatur.schlank) schreibmarkeZeigen();
    })));
  };
  const ansicht = window.visualViewport;
  document.addEventListener('focusin', pruefen);
  document.addEventListener('focusout', pruefen);
  ansicht?.addEventListener('resize', nachLage);
  window.addEventListener('resize', nachLage);
  document.addEventListener('selectionchange', nachLage);
  pruefen();
  return () => {
    cancelAnimationFrame(rahmen);
    document.removeEventListener('focusin', pruefen);
    document.removeEventListener('focusout', pruefen);
    ansicht?.removeEventListener('resize', nachLage);
    window.removeEventListener('resize', nachLage);
    document.removeEventListener('selectionchange', nachLage);
  };
}
