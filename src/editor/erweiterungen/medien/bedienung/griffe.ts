/**
 * Ziehgriffe für die Größe: Breite in Prozent mit festem Seitenverhältnis an den vier Ecken (Bild, Video) und Höhe in
 * Pixeln (PDF, Einbettung). Maus, Finger und Stift laufen gleich über Zeigerereignisse. Während des Ziehens wird nur die
 * Ansicht angepasst, der Wert erst beim Loslassen gespeichert: ein Schritt zum Rückgängigmachen.
 * Ist das Medium zu klein für vier Griffe (sie deckten es zu), bleibt ein Griff außen an der Ecke (Klasse
 * `kt-griffe-aussen`); kleiner als `BREITE_MIN_PIXEL` zieht man es nicht.
 */
import { beimAbbau } from '../../../abbau';
import { BEDIENUNG, element } from './dom';
import type { Ausrichtung } from '../medientitel';

export const BREITE_MIN = 5;
export const BREITE_MAX = 100;
export const HOEHE_MIN = 120;
/** Kleiner als so viele Pixel zieht man ein Medium nicht; war es schon kleiner, bleibt es höchstens so klein. */
export const BREITE_MIN_PIXEL = 32;
/** Klasse am Rahmen, wenn vier Griffe nicht hineinpassen. */
export const GRIFFE_AUSSEN = 'kt-griffe-aussen';

export type Seite = 'links' | 'rechts';
type Ecke = { senkrecht: 'oben' | 'unten'; seite: Seite };

const ECKEN: readonly Ecke[] = [
  { senkrecht: 'oben', seite: 'links' },
  { senkrecht: 'oben', seite: 'rechts' },
  { senkrecht: 'unten', seite: 'links' },
  { senkrecht: 'unten', seite: 'rechts' },
];

export interface BreitenZiehen {
  /** Element, dessen Breite gezogen wird. */
  rahmen: HTMLElement;
  /** Bezugsbreite (100 %) in Pixeln: die Spalte, Zelle oder Textbreite, in der das Medium steht. */
  bezug(): number;
  ausrichtung(): Ausrichtung;
  /** Neue Breite in Prozent während des Ziehens. */
  live(prozent: number): void;
  fertig(prozent: number): void;
  titel: string;
  /** Signal der Ansicht: Mit ihrem Abbau endet die Beobachtung der Größe. */
  signal: AbortSignal;
}

/**
 * Neue Breite in Prozent aus der Zugstrecke; mittig gesetzte Medien wachsen nach beiden Seiten. Nie über die Spalte
 * hinaus (`BREITE_MAX`), nie kleiner als `BREITE_MIN` und nie schmaler als `BREITE_MIN_PIXEL`, außer das Medium war
 * zu Beginn schon schmaler (dann nicht schmaler als zu Beginn).
 */
export function breiteNachZug(startPixel: number, zug: number, seite: Seite, ausrichtung: Ausrichtung, bezug: number): number {
  const richtung = seite === 'rechts' ? 1 : -1;
  const faktor = ausrichtung === 'center' ? 2 : 1;
  const pixel = startPixel + richtung * faktor * zug;
  if (!(bezug > 0)) return BREITE_MAX;
  const mindestens = Math.max(BREITE_MIN, Math.ceil((Math.min(startPixel, BREITE_MIN_PIXEL) / bezug) * 100));
  return Math.round(Math.min(BREITE_MAX, Math.max(mindestens, (pixel / bezug) * 100)));
}

/** Passen vier Griffe in einen Rahmen dieser Größe, ohne sich zu überlappen? Je Seite zwei Griffe mit ihrem Abstand zum Rand. */
export function griffePassen(breite: number, hoehe: number, griff: number, abstand: number): boolean {
  const noetig = 2 * (abstand + griff);
  return breite >= noetig && hoehe >= noetig;
}

/** Hält die Klasse `GRIFFE_AUSSEN` am Rahmen aktuell, solange er seine Größe ändert und `signal` nicht abbricht. */
function lageBeobachten(rahmen: HTMLElement, eckgriff: HTMLElement, signal: AbortSignal): void {
  if (typeof ResizeObserver === 'undefined' || signal.aborted) return;
  const beobachter = new ResizeObserver(() => {
    // Die Griffe sind ohne Auswahl ausgeblendet; ihre berechneten Maße gelten trotzdem.
    const stil = getComputedStyle(eckgriff);
    const flaeche = rahmen.getBoundingClientRect();
    const passt = griffePassen(flaeche.width, flaeche.height, parseFloat(stil.width) || 0, parseFloat(stil.top) || 0);
    rahmen.classList.toggle(GRIFFE_AUSSEN, !passt);
  });
  beobachter.observe(rahmen);
  beimAbbau(signal, () => beobachter.disconnect());
}

/** Verfolgt einen Zug am Griff; Klicks auf den Griff erreichen weder den Editor noch die Ansicht darunter. */
function zugVerfolgen(griff: HTMLElement, beiStart: () => void, beiZug: (dx: number, dy: number) => void, beiEnde: () => void): void {
  griff.addEventListener('click', (ereignis) => {
    ereignis.preventDefault();
    ereignis.stopPropagation();
  });
  griff.addEventListener('pointerdown', (start) => {
    if (start.button !== 0) return;
    start.preventDefault();
    start.stopPropagation();
    griff.setPointerCapture?.(start.pointerId);
    griff.classList.add('aktiv');
    beiStart();
    const bewegen = (ereignis: PointerEvent) => beiZug(ereignis.clientX - start.clientX, ereignis.clientY - start.clientY);
    const enden = () => {
      griff.removeEventListener('pointermove', bewegen);
      griff.removeEventListener('pointerup', enden);
      griff.removeEventListener('pointercancel', enden);
      griff.classList.remove('aktiv');
      beiEnde();
    };
    griff.addEventListener('pointermove', bewegen);
    griff.addEventListener('pointerup', enden);
    griff.addEventListener('pointercancel', enden);
  });
}

function griffElement(klasse: string, titel: string): HTMLElement {
  return element('span', { klasse: `kt-medien-griff ${klasse} kt-nicht-drucken ${BEDIENUNG}`, titel, attribute: { contenteditable: 'false' } });
}

/** Griffe an den vier Ecken; die Bezugsbreite gilt ab Beginn des Zugs (eine Zelle, die mitwächst, verschiebt sie nicht). */
export function breitenGriffe(angaben: BreitenZiehen): HTMLElement[] {
  const griffe = ECKEN.map(({ senkrecht, seite }) => {
    const griff = griffElement(`kt-griff-ecke kt-griff-${senkrecht}-${seite}`, angaben.titel);
    let startPixel = 0;
    let bezug = 0;
    let letzter: number | null = null;
    zugVerfolgen(
      griff,
      () => {
        startPixel = angaben.rahmen.getBoundingClientRect().width;
        bezug = angaben.bezug();
        letzter = null;
      },
      (dx) => {
        letzter = breiteNachZug(startPixel, dx, seite, angaben.ausrichtung(), bezug);
        angaben.live(letzter);
      },
      () => {
        if (letzter !== null) angaben.fertig(letzter);
      },
    );
    return griff;
  });
  lageBeobachten(angaben.rahmen, griffe[0], angaben.signal);
  return griffe;
}

export interface HoehenZiehen {
  rahmen: HTMLElement;
  live(pixel: number): void;
  fertig(pixel: number): void;
  titel: string;
}

export function hoehenGriff(angaben: HoehenZiehen): HTMLElement {
  const griff = griffElement('kt-griff-unten', angaben.titel);
  let startPixel = 0;
  let letzter: number | null = null;
  zugVerfolgen(
    griff,
    () => {
      startPixel = angaben.rahmen.getBoundingClientRect().height;
      letzter = null;
    },
    (_dx, dy) => {
      letzter = Math.max(HOEHE_MIN, Math.round(startPixel + dy));
      angaben.live(letzter);
    },
    () => {
      if (letzter !== null) angaben.fertig(letzter);
    },
  );
  return griff;
}
