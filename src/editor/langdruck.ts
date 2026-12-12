/**
 * Langes Drücken mit dem Finger. Bleibt der Finger `dauerMs` lang innerhalb von `toleranzPx`,
 * gilt er als gehalten (Menü öffnen); bewegt er sich vorher weiter, war es Rollen und es passiert nichts.
 * Nach dem Halten meldet eine Bewegung über die Toleranz "gezogen" (etwa Seite im Baum ziehen, Block verschieben).
 * Die Zustandsmaschine ist reine Logik mit einem Zeitgeber; `langdruckAnbinden` hängt sie an ein Element.
 */

export const LANGDRUCK = { dauerMs: 500, toleranzPx: 8 } as const;

export type Bewegung = 'ruhig' | 'abgebrochen' | 'gezogen';

export class Langdruck {
  private zeitgeber: ReturnType<typeof setTimeout> | undefined;
  private start: { x: number; y: number } | null = null;
  /** Der Finger liegt lange genug: ab hier gehört die Geste uns, nicht dem Rollen. */
  gehalten = false;

  constructor(
    private readonly beiGehalten: (x: number, y: number) => void,
    private readonly mass: { dauerMs: number; toleranzPx: number } = LANGDRUCK,
  ) {}

  get laeuft(): boolean {
    return this.start !== null;
  }

  runter(x: number, y: number): void {
    this.abbrechen();
    this.start = { x, y };
    this.zeitgeber = setTimeout(() => {
      this.gehalten = true;
      this.beiGehalten(x, y);
    }, this.mass.dauerMs);
  }

  bewegt(x: number, y: number): Bewegung {
    if (!this.start) return 'abgebrochen';
    const weit = Math.hypot(x - this.start.x, y - this.start.y) > this.mass.toleranzPx;
    if (!weit) return 'ruhig';
    if (!this.gehalten) {
      this.abbrechen();
      return 'abgebrochen';
    }
    return 'gezogen';
  }

  /** Finger hoch; liefert, ob gehalten wurde (dann keinen Klick mehr auslösen). */
  hoch(): boolean {
    const gehalten = this.gehalten;
    this.abbrechen();
    return gehalten;
  }

  abbrechen(): void {
    clearTimeout(this.zeitgeber);
    this.zeitgeber = undefined;
    this.start = null;
    this.gehalten = false;
  }
}

/** Ziehen nach dem Halten: Der Finger bewegt sich weiter, ohne loszulassen. */
export interface LangdruckZiehen {
  /** Erste Bewegung über die Toleranz; liefert, ob das Ziehen angenommen ist (sonst bleibt es beim Halten). */
  beginnen(ziel: HTMLElement): boolean;
  bewegen(x: number, y: number): void;
  /** Finger hoch (`ablegen`) oder abgebrochen. */
  ende(ablegen: boolean): void;
}

/** Feinheiten von `langdruckAnbinden`; ohne Angabe gilt die Geste für das Element selbst. */
export interface LangdruckOptionen {
  /** Dauer und Toleranz der Geste. */
  mass?: { dauerMs: number; toleranzPx: number };
  /**
   * Ziel unter dem Finger, etwa die Zelle in einem gemeinsamen Element. Liefert es nichts, beginnt kein Langdruck,
   * und das Gerät behandelt die Berührung wie immer.
   */
  ziel?: (e: PointerEvent) => HTMLElement | null;
  /** Meldet Beginn und Ende des Drückens, etwa um so lange die Textauswahl des Geräts zu sperren. */
  druecken?: (an: boolean) => void;
  /** Kurzes Tippen auf das Ziel: Finger hoch vor Ablauf der Dauer, ohne Rollen dazwischen. */
  getippt?: (ziel: HTMLElement, e: PointerEvent) => void;
  /**
   * Nach dem Halten rollt die Seite nicht mehr mit (Vorgabe). Auf großen Flächen aus: Der dafür nötige blockierende
   * Touch-Handler ließe sonst jedes Rollen dort auf das Skript warten.
   */
  rollenSperren?: boolean;
  /** Ziehen nach dem Halten; solange es läuft, rollt die Seite nicht mit (auch ohne `rollenSperren`). */
  ziehen?: LangdruckZiehen;
}

/**
 * Langes Drücken mit dem Finger auf einem Element (oder auf einem Ziel darin): ruft `beiGehalten` mit dem Ziel,
 * verhindert dabei das Menü des Geräts und die Maus- und Klickereignisse danach; ein kurzes Tippen meldet `getippt`.
 * Maus und Stift bleiben unberührt. Liefert die Abmeldung.
 */
export function langdruckAnbinden(
  element: HTMLElement,
  beiGehalten: (ziel: HTMLElement) => void,
  optionen: LangdruckOptionen = {},
): () => void {
  const { mass = LANGDRUCK, ziel: zielUnter, druecken, getippt, rollenSperren = true, ziehen } = optionen;
  let klickSperre = false;
  let gedrueckt: HTMLElement | null = null;
  let zieht = false;
  const rollen = (e: TouchEvent) => {
    if (druck.gehalten || zieht) e.preventDefault();
  };
  // Ohne dauernde Sperre hält erst das Halten das Rollen an, damit ein Ziehen danach die Seite nicht mitnimmt.
  const rollenAnhalten = (an: boolean) => {
    if (rollenSperren || !ziehen) return;
    if (an) element.addEventListener('touchmove', rollen, { passive: false });
    else element.removeEventListener('touchmove', rollen);
  };
  const druck = new Langdruck(() => {
    if (!gedrueckt) return;
    klickSperre = true;
    rollenAnhalten(true);
    beiGehalten(gedrueckt);
  }, mass);
  const loslassen = () => {
    rollenAnhalten(false);
    if (!gedrueckt) return;
    gedrueckt = null;
    druecken?.(false);
  };
  const ziehenEnde = (ablegen: boolean): boolean => {
    if (!zieht) return false;
    zieht = false;
    ziehen?.ende(ablegen);
    return true;
  };
  const runter = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    const ziel = zielUnter ? zielUnter(e) : element;
    if (!ziel) return;
    loslassen();
    gedrueckt = ziel;
    druecken?.(true);
    druck.runter(e.clientX, e.clientY);
  };
  const bewegt = (e: PointerEvent) => {
    if (zieht) return ziehen?.bewegen(e.clientX, e.clientY);
    if (!druck.laeuft) return;
    const bewegung = druck.bewegt(e.clientX, e.clientY);
    if (bewegung === 'abgebrochen') loslassen();
    else if (bewegung === 'gezogen' && ziehen && gedrueckt && ziehen.beginnen(gedrueckt)) {
      zieht = true;
      ziehen.bewegen(e.clientX, e.clientY);
    }
  };
  const hoch = (e: PointerEvent) => {
    ziehenEnde(true);
    const ziel = druck.laeuft ? gedrueckt : null;
    const gehalten = druck.hoch();
    loslassen();
    if (gehalten) setTimeout(() => (klickSperre = false), 400);
    else if (ziel) getippt?.(ziel, e);
  };
  // Nach dem Halten keine nachgereichten Mausereignisse des Geräts: Ihr mousedown setzte sonst die Schreibmarke und
  // höbe etwa die Zellauswahl auf, für die gerade das Menü aufgeht.
  const fingerHoch = (e: TouchEvent) => {
    if (klickSperre && e.cancelable) e.preventDefault();
  };
  const abbruch = () => {
    ziehenEnde(false);
    druck.abbrechen();
    loslassen();
  };
  const klick = (e: MouseEvent) => {
    if (!klickSperre) return;
    klickSperre = false;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const ohneMenue = (e: Event) => {
    if (druck.laeuft) e.preventDefault();
  };
  element.addEventListener('pointerdown', runter);
  element.addEventListener('pointermove', bewegt);
  element.addEventListener('pointerup', hoch);
  element.addEventListener('pointercancel', abbruch);
  element.addEventListener('click', klick, true);
  element.addEventListener('touchend', fingerHoch, { passive: false });
  if (rollenSperren) element.addEventListener('touchmove', rollen, { passive: false });
  element.addEventListener('contextmenu', ohneMenue);
  return () => {
    abbruch();
    element.removeEventListener('pointerdown', runter);
    element.removeEventListener('pointermove', bewegt);
    element.removeEventListener('pointerup', hoch);
    element.removeEventListener('pointercancel', abbruch);
    element.removeEventListener('click', klick, true);
    element.removeEventListener('touchend', fingerHoch);
    if (rollenSperren) element.removeEventListener('touchmove', rollen);
    element.removeEventListener('contextmenu', ohneMenue);
  };
}
