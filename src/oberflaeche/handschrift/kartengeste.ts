/**
 * Geste auf einer Kachel des Bereichs Handschrift (Stufe 3) als reine Logik ohne DOM, nach dem Entwurf:
 *
 * - Finger: lange drücken (`ziehenNachMs`), dann ziehen; vorher waagrecht bewegt (doppelt so weit wie senkrecht) wischt
 *   die Kachel, senkrecht rollt die Übersicht (die Geste gibt auf). Weit genug gewischt (`wegwischenAbPixel`) geht sie in
 *   den Papierkorb.
 * - Maus und Stift ziehen, sobald sie sich `ziehenAbPixel` bewegen; nur die linke Maustaste.
 * - Nach Ziehen oder Wischen gilt der folgende Klick nicht als Öffnen.
 *
 * Die Übersicht übersetzt Pointer Events in diese Aufrufe und führt die Absichten aus (Ziel unter dem Finger, Ablegen).
 */
import { VORGABEN } from '../../handschrift/vorgaben';

const B = VORGABEN.bereich;

export type KartenZeiger = 'finger' | 'maus' | 'stift';

export interface KartenAbsichten {
  /** Die Kachel hebt sich am Griffpunkt ab. */
  ziehenBeginn(x: number, y: number): void;
  ziehen(x: number, y: number): void;
  /** Losgelassen (`ablegen`) oder abgebrochen. */
  ziehenEnde(ablegen: boolean): void;
  /** Die Kachel folgt dem Finger waagrecht. */
  wischen(dx: number): void;
  /** `weg`: weit genug gewischt, sonst zurück an die Stelle. */
  wischenEnde(weg: boolean): void;
  klickSperren(): void;
}

export interface KartenEinstellung {
  /** Ziehen erlaubt (nicht in der Lesefassung). */
  ziehen: boolean;
  /** Wegwischen erlaubt (nicht in der Lesefassung). */
  wischen: boolean;
}

type Lage = 'gedrueckt' | 'ziehen' | 'wischen' | 'aus';

export class KartenGeste {
  private lage: Lage = 'aus';
  private art: KartenZeiger = 'maus';
  private start = { x: 0, y: 0 };
  private dx = 0;

  constructor(private readonly absicht: KartenAbsichten, readonly einstellung: KartenEinstellung) {}

  get aktiv(): boolean {
    return this.lage === 'ziehen' || this.lage === 'wischen';
  }

  get zieht(): boolean {
    return this.lage === 'ziehen';
  }

  /** Aufsetzen; liefert, ob die Übersicht für den Finger die Uhr fürs lange Drücken stellen soll. */
  runter(art: KartenZeiger, x: number, y: number, knopf = 0): boolean {
    if (art === 'maus' && knopf !== 0) return false;
    if (!this.einstellung.ziehen && !this.einstellung.wischen) return false;
    this.lage = 'gedrueckt';
    this.art = art;
    this.start = { x, y };
    this.dx = 0;
    return art === 'finger' && this.einstellung.ziehen;
  }

  /** Die Uhr fürs lange Drücken ist abgelaufen. */
  langGedrueckt(): void {
    if (this.lage !== 'gedrueckt' || this.art !== 'finger' || !this.einstellung.ziehen) return;
    this.lage = 'ziehen';
    this.absicht.ziehenBeginn(this.start.x, this.start.y);
  }

  bewegt(x: number, y: number): void {
    const dx = x - this.start.x;
    const dy = y - this.start.y;
    if (this.lage === 'ziehen') {
      this.absicht.ziehen(x, y);
      return;
    }
    if (this.lage === 'wischen') {
      this.dx = dx;
      this.absicht.wischen(dx);
      return;
    }
    if (this.lage !== 'gedrueckt') return;
    const weg = Math.hypot(dx, dy);
    if (this.art !== 'finger') {
      if (weg > B.ziehenAbPixel && this.einstellung.ziehen) {
        this.lage = 'ziehen';
        this.absicht.ziehenBeginn(this.start.x, this.start.y);
        this.absicht.ziehen(x, y);
      }
      return;
    }
    if (weg <= B.wischenEntscheidenPixel) return;
    if (this.einstellung.wischen && Math.abs(dx) > VORGABEN.eingabe.waagrechtVerhaeltnis * Math.abs(dy)) {
      this.lage = 'wischen';
      this.dx = dx;
      this.absicht.wischen(dx);
    } else this.lage = 'aus';
  }

  hoch(): void {
    const lage = this.lage;
    this.lage = 'aus';
    if (lage === 'ziehen') {
      this.absicht.ziehenEnde(true);
      this.absicht.klickSperren();
    } else if (lage === 'wischen') {
      this.absicht.wischenEnde(Math.abs(this.dx) >= B.wegwischenAbPixel);
      this.absicht.klickSperren();
    }
  }

  /** Abgebrochen (pointercancel, Rollen des Browsers): nichts wird abgelegt oder weggewischt. */
  abbruch(): void {
    const lage = this.lage;
    this.lage = 'aus';
    if (lage === 'ziehen') this.absicht.ziehenEnde(false);
    else if (lage === 'wischen') this.absicht.wischenEnde(false);
  }
}
