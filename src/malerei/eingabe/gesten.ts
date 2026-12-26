/**
 * Stift, Finger und Maus auseinanderhalten, ohne DOM. Grundsätze:
 *
 * - Der Stift malt immer mit dem gewählten Werkzeug, die Maus verhält sich wie der Stift.
 * - Ein Finger tut, was seine Rolle sagt, unabhängig vom Werkzeug des Stifts. Zwei Finger bewegen immer das Blatt.
 * - Kommt gleich nach dem ersten ein zweiter Finger dazu, war der angefangene Fingerstrich eine Geste und verschwindet.
 * - Solange der Stift malt und kurz danach zählt eine einzelne Berührung als Hand.
 */
import { Doppeltipp } from '../../handschrift/eingabe/doppeltipp';
import { MALEREI } from '../vorgaben';

export const FINGER_ROLLEN = ['bewegen', 'wischen', 'malen', 'radieren', 'pipette', 'aus'] as const;
export type FingerRolle = (typeof FINGER_ROLLEN)[number];
/** Rollen, mit denen der Finger auf dem Blatt arbeitet. */
export const fingerArbeitet = (r: FingerRolle): boolean => r === 'wischen' || r === 'malen' || r === 'radieren';

export interface Beruehrung {
  id: number;
  art: 'stift' | 'finger' | 'maus';
  x: number;
  y: number;
  zeit: number;
  /** Kontaktfläche in CSS-Pixeln. */
  breite: number;
  hoehe: number;
}

export interface Bewegung {
  /** Mitte der Finger vorher und jetzt. */
  von: { x: number; y: number };
  nach: { x: number; y: number };
  zoom: number;
  /** Bogenmaß. */
  drehung: number;
}

export interface Empfaenger {
  rolle(): FingerRolle;
  strichAnfang(z: Beruehrung, mit: 'stift' | 'finger'): void;
  strichWeiter(z: Beruehrung): void;
  strichEnde(z: Beruehrung): void;
  strichAbbruch(): void;
  /** Der Stift hat doppelt getippt: true, wenn das etwas bewirkt hat; den laufenden Strich hat der Empfänger dann verworfen. */
  stiftDoppelt(): boolean;
  pipette(z: Beruehrung, fertig: boolean): void;
  bewegen(b: Bewegung): void;
  bewegenEnde(): void;
  tippen(finger: number, z: Beruehrung): void;
  lang(z: Beruehrung): void;
}

type Zustand = 'frei' | 'stift' | 'fingerstrich' | 'pipette' | 'schieben' | 'zwei' | 'warten';
const E = MALEREI.eingabe;

export class MalGesten {
  private zustand: Zustand = 'frei';
  private stift: number | null = null;
  private stiftEnde = -Infinity;
  private stiftGesehen = false;
  private finger = new Map<number, Beruehrung>();
  private anfang = new Map<number, Beruehrung>();
  private hoechstens = 0;
  private beginn = 0;
  private bewegt = false;
  private wecker: ReturnType<typeof setTimeout> | undefined;
  private readonly doppelt = new Doppeltipp();

  constructor(private readonly an: Empfaenger) {}

  /** Malt gerade der Stift? Dann löst eine Hand auf den Tasten nichts aus. */
  get stiftMalt(): boolean {
    return this.stift !== null;
  }

  runter(z: Beruehrung): boolean {
    if (z.art !== 'finger') {
      if (this.stift !== null) return false;
      if (z.art === 'stift') this.stiftGesehen = true;
      this.abbrechen();
      this.stift = z.id;
      this.zustand = 'stift';
      if (z.art === 'stift') this.doppelt.runter(z);
      this.an.strichAnfang(z, 'stift');
      return true;
    }
    if (this.istHand(z)) return false;
    this.finger.set(z.id, z);
    this.anfang.set(z.id, z);
    if (this.finger.size === 1) {
      this.hoechstens = 1;
      this.beginn = z.zeit;
      this.bewegt = false;
      this.einFinger(z);
    } else {
      this.hoechstens = Math.max(this.hoechstens, this.finger.size);
      this.weitererFinger(z);
    }
    return true;
  }

  private istHand(z: Beruehrung): boolean {
    if (this.stift !== null) return true;
    if (this.stiftGesehen && Math.max(z.breite, z.hoehe) > E.handPx) return true;
    // Kurz nach dem Stift liegt oft noch der Handballen auf; eine Geste mit weiteren Fingern bleibt möglich.
    return this.finger.size === 0 && z.zeit - this.stiftEnde < E.nachStiftMs;
  }

  private einFinger(z: Beruehrung): void {
    const rolle = this.an.rolle();
    if (fingerArbeitet(rolle)) {
      this.zustand = 'fingerstrich';
      this.an.strichAnfang(z, 'finger');
    } else if (rolle === 'pipette') {
      this.zustand = 'pipette';
      this.an.pipette(z, false);
    } else {
      this.zustand = rolle === 'bewegen' ? 'schieben' : 'warten';
      this.wecker = setTimeout(() => {
        if (this.finger.size !== 1 || this.bewegt) return;
        this.zustand = 'warten';
        this.bewegt = true;
        this.an.lang(z);
      }, E.langMs);
    }
  }

  private weitererFinger(z: Beruehrung): void {
    clearTimeout(this.wecker);
    if (this.zustand === 'fingerstrich') {
      // Ein Strich, der schon läuft, bleibt; der späte Finger zählt nicht.
      if (!this.nochGeste(z)) {
        this.finger.delete(z.id);
        this.anfang.delete(z.id);
        this.hoechstens = this.finger.size;
        return;
      }
      this.an.strichAbbruch();
    }
    this.zustand = 'zwei';
  }

  /** Gehört der weitere Finger noch zur selben Geste wie der erste, der schon wischt oder malt? */
  private nochGeste(z: Beruehrung): boolean {
    const seit = z.zeit - this.beginn;
    if (seit <= E.zweiterFingerMs) return true;
    const [erster] = this.finger.values();
    const start = this.anfang.get(erster.id);
    return !!start && seit <= E.zweiterFingerRuhig.ms && Math.hypot(erster.x - start.x, erster.y - start.y) < E.zweiterFingerRuhig.px;
  }

  bewegung(z: Beruehrung): void {
    if (z.id === this.stift) {
      this.doppelt.weiter(z);
      this.an.strichWeiter(z);
      return;
    }
    const vorher = this.finger.get(z.id);
    const start = this.anfang.get(z.id);
    if (!vorher || !start) return;
    if (Math.hypot(z.x - start.x, z.y - start.y) > E.tippPx) this.bewegt = true;
    if (this.zustand === 'zwei' && this.finger.size >= 2) {
      this.zweiFinger(z);
      return;
    }
    this.finger.set(z.id, z);
    if (this.zustand === 'fingerstrich') this.an.strichWeiter(z);
    else if (this.zustand === 'pipette') this.an.pipette(z, false);
    else if (this.zustand === 'schieben' && this.bewegt) {
      clearTimeout(this.wecker);
      this.an.bewegen({ von: vorher, nach: z, zoom: 1, drehung: 0 });
    }
  }

  /** Verschieben, Zoomen und Drehen mit den ersten zwei Fingern. */
  private zweiFinger(z: Beruehrung): void {
    const [a, b] = [...this.finger.values()];
    const neuA = a.id === z.id ? z : a;
    const neuB = b.id === z.id ? z : b;
    this.finger.set(z.id, z);
    if (z.id !== a.id && z.id !== b.id) return;
    if (!this.bewegt) return;
    const laenge = (p: Beruehrung, q: Beruehrung) => Math.max(1, Math.hypot(q.x - p.x, q.y - p.y));
    const winkel = (p: Beruehrung, q: Beruehrung) => Math.atan2(q.y - p.y, q.x - p.x);
    const d = winkel(neuA, neuB) - winkel(a, b);
    this.an.bewegen({
      von: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      nach: { x: (neuA.x + neuB.x) / 2, y: (neuA.y + neuB.y) / 2 },
      zoom: laenge(neuA, neuB) / laenge(a, b),
      drehung: Math.atan2(Math.sin(d), Math.cos(d)),
    });
  }

  hoch(z: Beruehrung): void {
    if (z.id === this.stift) {
      this.stift = null;
      this.stiftEnde = z.art === 'stift' ? z.zeit : -Infinity;
      this.zustand = 'frei';
      if (this.doppelt.hoch(z) && this.an.stiftDoppelt()) return;
      this.an.strichEnde(z);
      return;
    }
    if (!this.finger.has(z.id)) return;
    this.finger.delete(z.id);
    this.anfang.delete(z.id);
    clearTimeout(this.wecker);
    if (this.zustand === 'fingerstrich') this.an.strichEnde(z);
    else if (this.zustand === 'pipette') this.an.pipette(z, true);
    if (this.zustand === 'zwei' || this.zustand === 'schieben') {
      // Der letzte Finger nach einer Geste soll nichts mehr anstoßen.
      if (this.finger.size) {
        this.zustand = 'zwei';
        return;
      }
      if (this.bewegt) this.an.bewegenEnde();
      else if (z.zeit - this.beginn < E.tippMs) this.an.tippen(this.hoechstens, z);
    } else if (this.zustand === 'warten' && !this.bewegt && !this.finger.size && z.zeit - this.beginn < E.tippMs) {
      this.an.tippen(this.hoechstens, z);
    }
    if (!this.finger.size) this.zustand = 'frei';
  }

  /** Das System nimmt den Zeiger weg (Randgeste, Mitteilung): Der Strich zählt nicht. */
  abbruch(z: Beruehrung): void {
    if (z.id === this.stift) {
      this.stift = null;
      this.stiftEnde = z.zeit;
      this.zustand = 'frei';
      this.doppelt.vergessen();
      this.an.strichAbbruch();
      return;
    }
    if (!this.finger.has(z.id)) return;
    this.finger.delete(z.id);
    this.anfang.delete(z.id);
    if (!this.finger.size) this.abbrechen();
  }

  /** Alles Laufende beenden, etwa weil der Stift aufsetzt. */
  private abbrechen(): void {
    clearTimeout(this.wecker);
    if (this.zustand === 'fingerstrich') this.an.strichAbbruch();
    if ((this.zustand === 'zwei' || this.zustand === 'schieben') && this.bewegt) this.an.bewegenEnde();
    this.finger.clear();
    this.anfang.clear();
    this.zustand = 'frei';
  }

  beenden(): void {
    clearTimeout(this.wecker);
    this.finger.clear();
    this.anfang.clear();
    this.stift = null;
  }
}
