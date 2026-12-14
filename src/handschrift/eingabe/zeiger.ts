/**
 * Brücke vom DOM zum Stift-Kern (`gesten.ts`), gemeinsam für die Schreibseite und das Schreibfeld der
 * Textseite: Pointer Events werden zu `Zeiger`, laufende Striche sammeln Punkte mit allen Kanälen (Ort,
 * Zeit, Druck, Azimut, Höhenwinkel) und werden beim Abheben zu einem `Strich` des Modells. Dazu die Abwehr der
 * Browser-Gesten (Lupe, Auswahl, Scribble, Zoom) direkt am Element und die Abwehr der Hand auf Tasten rund um die
 * Fläche (`handAufTastenAbweisen`).
 */
import { neueKennung, strichGestuft, type Gefuehl, type Punkt, type Strich, type StrichArt } from '../modell';
import { stiftwinkel } from '../rohpunkt';
import { VORGABEN } from '../vorgaben';
import { istHandBeruehrung, type Gesten, type Zeiger, type ZeigerArt } from './gesten';

export function zeigerArt(pointerType: string): ZeigerArt {
  if (pointerType === 'pen') return 'stift';
  if (pointerType === 'touch') return 'finger';
  return 'maus';
}

/** Ein entstehender Strich: Punkte in Koordinaten des Ziels (Blatt oder Feld). */
export interface LaufenderStrich {
  /** Art des Strichs (`stifte.ts`). */
  werkzeug: StrichArt;
  /** Federwinkel und Druckgefühl, wie sie der fertige Strich trägt. */
  winkel?: number;
  gefuehl?: Gefuehl;
  beginnZeit: number;
  beginn: number;
  ohneDruck: boolean;
  farbe: string;
  staerke: number;
  punkte: Punkt[];
  vorhersage: Punkt[];
  /** Schon so gezeichnet, wie er bleibt (eine Linie am Lineal): Enden wie beim fertigen Strich. */
  geschlossen?: boolean;
}

export function strichBeginnen(
  z: Zeiger,
  farbe: string,
  staerke: number,
  werkzeug: StrichArt = 'fueller',
  stil: { winkel?: number; gefuehl?: Gefuehl } = {},
): LaufenderStrich {
  const zeitBasis = typeof performance !== 'undefined' ? performance.timeOrigin : 0;
  return {
    werkzeug,
    ...(stil.winkel !== undefined ? { winkel: stil.winkel } : {}),
    ...(stil.gefuehl && stil.gefuehl !== 'mittel' ? { gefuehl: stil.gefuehl } : {}),
    beginnZeit: z.zeit,
    beginn: Math.round(zeitBasis + z.zeit) || Date.now(),
    ohneDruck: z.art !== 'stift',
    farbe,
    staerke,
    punkte: [],
    vorhersage: [],
  };
}

/** Punkt mit allen Kanälen; `ort` ist die Lage im Ziel (etwa umgerechnet auf das Blatt). */
export function punktAus(z: Zeiger, e: PointerEvent | undefined, l: LaufenderStrich, ort: { x: number; y: number } = z): Punkt {
  const winkel = e ? stiftwinkel(e) : { azimut: 0, hoehe: Math.PI / 2 };
  const druck = l.ohneDruck || !e ? VORGABEN.stift.druckOhneMessung : e.pressure;
  return { x: ort.x, y: ort.y, t: z.zeit - l.beginnZeit, druck, azimut: winkel.azimut, hoehe: winkel.hoehe };
}

/** Strich abschließen: Der Endpunkt des Stifts trägt Druck 0 und wird nicht übernommen; Werte auf die Stufen des Formats. */
export function strichAbschliessen(l: LaufenderStrich): Strich {
  const letzter = l.punkte.at(-1);
  if (l.punkte.length > 2 && letzter && letzter.druck === 0 && !l.ohneDruck) l.punkte.pop();
  return strichGestuft({
    id: neueKennung(),
    werkzeug: l.werkzeug,
    farbe: l.farbe,
    staerke: l.staerke,
    ...(l.winkel !== undefined ? { winkel: l.winkel } : {}),
    ...(l.gefuehl ? { gefuehl: l.gefuehl } : {}),
    beginn: l.beginn,
    ohneDruck: l.ohneDruck,
    punkte: l.punkte,
  });
}

export interface ZeigerBruecke {
  /** Das Ereignis, aus dem ein Zeiger stammt (für Druck, Neigung und Zeit). */
  ereignis(z: Zeiger): PointerEvent | undefined;
  abmelden(): void;
}

/**
 * Hängt Pointer- und Touch-Ereignisse von `el` an den Stift-Kern. `rahmenFrisch` wird bei jedem Aufsetzen gefragt;
 * ohne Angabe gilt der Rahmen des Elements.
 */
export function zeigerAnbinden(el: HTMLElement, gesten: Gesten): ZeigerBruecke {
  const ereignisse = new WeakMap<Zeiger, PointerEvent>();
  let rahmen: DOMRect | null = null;
  const abmelden: (() => void)[] = [];
  const zeiger = (e: PointerEvent): Zeiger => {
    const r = rahmen ?? el.getBoundingClientRect();
    const z: Zeiger = {
      id: e.pointerId,
      art: zeigerArt(e.pointerType),
      x: e.clientX - r.left,
      y: e.clientY - r.top,
      zeit: e.timeStamp,
      breite: e.width || 0,
      hoehe: e.height || 0,
      knopf: e.button,
    };
    ereignisse.set(z, e);
    return z;
  };
  const an = <K extends keyof HTMLElementEventMap>(name: K, fn: (e: HTMLElementEventMap[K]) => void, passiv: boolean) => {
    el.addEventListener(name, fn as EventListener, { passive: passiv });
    abmelden.push(() => el.removeEventListener(name, fn as EventListener));
  };
  an('pointerdown', (e) => {
    rahmen = el.getBoundingClientRect();
    const z = zeiger(e);
    if (gesten.zeichnetMit(z)) e.preventDefault();
    if (gesten.runter(z)) {
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // Zeiger schon weg: ohne Fangen weiter.
      }
    }
  }, false);
  an('pointermove', (e) => {
    // Ursprung je Ereignis: Verschiebt sich die Fläche mitten im Strich (Leiste, Kopf, Seitenleiste), stimmen die Punkte.
    rahmen = el.getBoundingClientRect();
    const z = zeiger(e);
    // Kennung immer vom äußeren Ereignis: zusammengefasste tragen in iOS 18.2 teils eine falsche.
    const zusammen = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    const vorher = typeof e.getPredictedEvents === 'function' ? e.getPredictedEvents() : [];
    const mitId = (q: PointerEvent) => {
      const x = zeiger(q);
      x.id = e.pointerId;
      return x;
    };
    gesten.bewegt(z, zusammen.map(mitId), vorher.map(mitId));
  }, true);
  an('pointerup', (e) => gesten.hoch(zeiger(e)), true);
  an('pointercancel', (e) => gesten.abbruch(zeiger(e)), true);
  an('pointerleave', (e) => gesten.verlassen(zeiger(e)), true);
  // Touch nicht passiv am Element: keine Lupe, Auswahl, Scribble oder Zoom des Browsers.
  an('touchstart', (e) => e.preventDefault(), false);
  an('touchmove', (e) => e.preventDefault(), false);
  for (const name of ['contextmenu', 'selectstart', 'gesturestart', 'dblclick'] as const) an(name as 'contextmenu', (e) => e.preventDefault(), false);
  return { ereignis: (z) => ereignisse.get(z), abmelden: () => abmelden.forEach((ab) => ab()) };
}

/**
 * Hand auf Tasten außerhalb der Fläche (Leiste, Kopf, Werkzeuge des Schreibfelds, Seitenleiste): Eine Berührung,
 * während der Stift schreibt, oder ein Handballen löst keinen Klick aus. Auf der Fläche selbst entscheidet der
 * Stift-Kern. Liefert die Abmeldung.
 */
export function handAufTastenAbweisen(flaeche: HTMLElement, stiftSchreibt: () => boolean, fenster: Window = window): () => void {
  let abgewiesen = false;
  const beruehrt = (e: PointerEvent) => {
    abgewiesen = !flaeche.contains(e.target as Node)
      && istHandBeruehrung({ art: zeigerArt(e.pointerType), breite: e.width || 0, hoehe: e.height || 0 }, stiftSchreibt());
  };
  const klick = (e: MouseEvent) => {
    if (!abgewiesen) return;
    abgewiesen = false;
    e.preventDefault();
    e.stopPropagation();
  };
  const taste = () => (abgewiesen = false);
  fenster.addEventListener('pointerdown', beruehrt, true);
  fenster.addEventListener('click', klick, true);
  fenster.addEventListener('keydown', taste, true);
  return () => {
    fenster.removeEventListener('pointerdown', beruehrt, true);
    fenster.removeEventListener('click', klick, true);
    fenster.removeEventListener('keydown', taste, true);
  };
}
