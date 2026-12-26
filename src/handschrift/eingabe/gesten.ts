/**
 * Eingabe der Schreibseite als reine Logik (Recherche 10, Abschnitt 2): Zeigerereignisse rein, Absichten raus.
 * Kennt kein DOM; die Fläche (`oberflaeche/schreibseite/flaeche.ts`) übersetzt Pointer Events in `Zeiger` und
 * führt die Absichten aus.
 *
 * - Nur der Stift zeichnet. Finger und Hand zeichnen nie. Die Maus zeichnet nur mit "Mit Maus zeichnen", sonst rollt sie.
 * - Große Kontaktfläche (über `handAbPixel`) gilt als Hand und wird verworfen, ebenso jede Berührung, die beginnt,
 *   während der Stift schreibt. Jeder Stift bricht eine Fingergeste ab und hält das Ausrollen an.
 * - Ein Finger rollt (erst nach `rollenAbPixel`), zwei Finger zoomen und rollen. Zwei Finger tippen = Rückgängig, drei =
 *   Wiederholen, nur ohne Stift in den letzten `tippenNachStiftMs`. Doppeltippen mit einem Finger passt die Breite ein.
 * - `pointercancel` verwirft den laufenden Strich, nichts wird halb übernommen.
 * - Mit `blaettern` (Blatt in einem Stapel, Stufe 3) wischt ein Finger waagrecht zum nächsten oder vorigen Blatt, wo das
 *   Blatt in dieser Richtung nicht weiter rollt (`amRand`); sonst rollt er wie immer.
 * - Formen: Ein Finger (oder die rollende Maus) tippt eine Form an (`tippen`). Setzt er auf einer gewählten
 *   Form auf (`greifen`), zieht er sie statt zu rollen, bis er abhebt; der Stift bricht den Zug ab. Kommt ein zweiter
 *   Finger dazu, bevor sich der erste bewegt hat, endet der Zug ohne Wirkung, und beide sind eine Geste mit zwei Fingern
 *   (zoomen, rollen, Rückgängig auch auf der gewählten Form). Später bleiben weitere Finger ohne Wirkung.
 */
import { VORGABEN } from '../vorgaben';
import { Doppeltipp } from './doppeltipp';

export type ZeigerArt = 'stift' | 'finger' | 'maus';

export interface Zeiger {
  id: number;
  art: ZeigerArt;
  /** CSS-Pixel relativ zur Fläche. */
  x: number;
  y: number;
  /** ms (`timeStamp`). */
  zeit: number;
  /** Kontaktfläche in CSS-Pixeln (Finger). */
  breite: number;
  hoehe: number;
  /** Gedrückter Knopf beim Aufsetzen (Maus: 0 = links). */
  knopf: number;
}

export interface Absichten {
  strichBeginn(z: Zeiger): void;
  /** Echte Punkte (zusammengefasst) und nur zur Anzeige die vorhergesagten. */
  strichWeiter(punkte: readonly Zeiger[], vorhersage: readonly Zeiger[]): void;
  /** Ende des Strichs; ohne Zeiger, wenn er vor dem Abheben abgeschlossen wird (Seite verlassen). */
  strichEnde(z?: Zeiger): void;
  strichVerwerfen(): void;
  /**
   * Der Stift hat doppelt getippt: true, wenn das etwas bewirkt hat. Den laufenden Strich hat die Fläche dann
   * selbst verworfen, `strichEnde` entfällt.
   */
  stiftDoppelt?(): boolean;
  /** Stift oder zeichnende Maus schwebt (für die Vorschau des Radierers); null = verlassen. */
  schweben(z: Zeiger | null): void;
  rollen(dx: number, dy: number): void;
  zoomen(faktor: number, mx: number, my: number): void;
  /** Finger abgehoben nach dem Rollen: Geschwindigkeit in Pixeln je ms. */
  ausrollen(vx: number, vy: number): void;
  ausrollenAnhalten(): void;
  rueckgaengig(): void;
  wiederholen(): void;
  einpassen(): void;
  /** Eine Fingergeste mit mehr als einem Finger ist zu Ende (Zoom abgeschlossen). */
  gesteFertig(): void;
  /** Blättern: der Finger wischt waagrecht um `dx` (zur Anzeige); 0 heißt zurück an die Stelle. */
  wischen?(dx: number): void;
  /** Weit genug gewischt: nächstes (1) oder voriges (-1) Blatt. */
  blaettern?(richtung: 1 | -1): void;
  /** Rollt das Blatt in Richtung des nächsten (1, Finger nach links) bzw. vorigen (-1) Blatts nicht weiter? */
  amRand?(richtung: 1 | -1): boolean;
  /** Ein Finger oder die rollende Maus tippt kurz an (ohne Bewegung). */
  tippen?(z: Zeiger): void;
  /**
   * Ein einzelner Finger bleibt `langDrueckenMs` still liegen (Farbe vom Blatt nehmen): true, wenn das etwas
   * bewirkt hat; die Berührung zählt danach weder als Tippen noch als Rollen.
   */
  langGedrueckt?(z: Zeiger): boolean;
  /** Ein Finger oder die rollende Maus setzt auf: true, wenn er etwas greift (eine gewählte Form) und es zieht. */
  greifen?(z: Zeiger): boolean;
  gegriffenWeiter?(z: Zeiger): void;
  gegriffenEnde?(z: Zeiger): void;
  gegriffenAbbrechen?(): void;
  /**
   * Lineal oder Geodreieck: Ein Finger oder die Maus setzt auf, true, wenn die Hilfe ihn nimmt (auf ihr
   * gelandet, oder ein zweiter, während einer auf ihr liegt). Der Stift kommt nie hierher, er zeichnet weiter.
   */
  hilfeGreifen?(z: Zeiger): boolean;
  hilfeWeiter?(z: Zeiger): void;
  hilfeLos?(z: Zeiger): void;
}

export interface GestenEinstellung {
  /** Lesefassung (Telefon): nichts zeichnet, Tippen ändert nichts. */
  lesen: boolean;
  mausZeichnet: boolean;
  /** Waagrecht wischen blättert (Blatt in einem Stapel); auch in der Lesefassung. */
  blaettern?: boolean;
}

interface Geste {
  start: { x: number; y: number };
  t0: number;
  /** Höchste Fingerzahl der Geste. */
  max: number;
  bewegt: boolean;
  rollt: boolean;
  /** Ein Finger wischt zum Blättern (statt zu rollen). */
  wischt?: boolean;
  /** Letzter Abstand und Mittelpunkt zweier Finger. */
  abstand?: number;
  mitte?: { x: number; y: number };
  /** Uhr für langes Drücken und ob es gewirkt hat (dann ist die Berührung verbraucht). */
  langUhr?: ReturnType<typeof setTimeout>;
  lang?: boolean;
  /** Abstand und Mitte beim Aufsetzen des zweiten Fingers (Tippen oder Zoomen?). */
  abstand0?: number;
  mitte0?: { x: number; y: number };
  spur: { x: number; y: number; zeit: number }[];
}

const E = VORGABEN.eingabe;

/**
 * Gehört eine Berührung zur Hand? Eine Kontaktfläche in Handgröße oder jede Berührung, während der Stift schreibt
 * (der Handballen liegt mit auf). Auf der Fläche wird sie verworfen, auf Tasten (Leiste, Kopf) löst sie nichts aus.
 */
export function istHandBeruehrung(z: Pick<Zeiger, 'art' | 'breite' | 'hoehe'>, stiftSchreibt: boolean): boolean {
  if (z.art !== 'finger') return false;
  return stiftSchreibt || Math.max(z.breite, z.hoehe) > E.handAbPixel;
}

export class Gesten {
  private stift: number | null = null;
  /** Finger oder Maus, der gerade etwas zieht (eine Form): wie er aufsetzte, wo er jetzt ist, ob er sich bewegt hat. */
  private zug: { z: Zeiger; x: number; y: number; bewegt: boolean } | null = null;
  private readonly finger = new Map<number, { x: number; y: number }>();
  private readonly hand = new Set<number>();
  /** Finger und Maus, die gerade Lineal oder Geodreieck bewegen. */
  private readonly hilfe = new Set<number>();
  private geste: Geste | null = null;
  private letzterStift = Number.NEGATIVE_INFINITY;
  private letzterTipp = Number.NEGATIVE_INFINITY;
  private readonly doppelt = new Doppeltipp();

  constructor(private readonly absicht: Absichten, readonly einstellung: GestenEinstellung) {}

  /** Läuft ein Strich (oder eine Radiergeste)? */
  get schreibt(): boolean {
    return this.stift !== null;
  }

  /** Zeiger, die gerade als Hand verworfen werden. */
  get handZeiger(): ReadonlySet<number> {
    return this.hand;
  }

  zeichnetMit(z: Zeiger): boolean {
    if (this.einstellung.lesen) return false;
    return z.art === 'stift' || (z.art === 'maus' && this.einstellung.mausZeichnet && z.knopf === 0);
  }

  /** Liefert true, wenn die Fläche den Zeiger fangen soll (setPointerCapture). */
  runter(z: Zeiger): boolean {
    if (this.hilfeNimmt(z)) return true;
    if (this.zeichnetMit(z)) {
      if (this.stift !== null) return false;
      this.zugAbbrechen();
      this.fingerAbbrechen();
      this.absicht.ausrollenAnhalten();
      this.stift = z.id;
      this.letzterStift = z.zeit;
      if (z.art === 'stift') this.doppelt.runter(z);
      this.absicht.strichBeginn(z);
      return true;
    }
    if (istHandBeruehrung(z, this.stift !== null)) {
      this.hand.add(z.id);
      return false;
    }
    if (z.art === 'stift') return false;
    if (this.zug) {
      const zug = this.zug;
      if (z.art === 'finger' && zug.z.art === 'finger' && !zug.bewegt) {
        // Zwei Finger, bevor die Form sich bewegt hat: kein Zug, sondern zoomen, rollen oder Rückgängig wie überall.
        this.zugAbbrechen();
        this.fingerRunter({ ...zug.z, x: zug.x, y: zug.y });
        this.fingerRunter(z);
        return true;
      }
      // Während ein Finger zieht, bleiben weitere ohne Wirkung.
      this.hand.add(z.id);
      return false;
    }
    if (this.finger.size === 0 && !this.einstellung.lesen && this.absicht.greifen?.(z)) {
      this.absicht.ausrollenAnhalten();
      this.zug = { z, x: z.x, y: z.y, bewegt: false };
      return true;
    }
    this.fingerRunter(z);
    return true;
  }

  /**
   * Lineal oder Geodreieck greifen (vor dem Zeichnen, damit die Maus sie auch dann zieht, wenn sie zeichnet): nur
   * Finger und Maus, nicht während der Stift schreibt, keine Hand, und nur, solange keine andere Fingergeste läuft.
   */
  private hilfeNimmt(z: Zeiger): boolean {
    if (z.art === 'stift' || this.einstellung.lesen || this.stift !== null || istHandBeruehrung(z, false)) return false;
    if (this.zug || (this.finger.size && !this.hilfe.size)) return false;
    if (!this.absicht.hilfeGreifen?.(z)) return false;
    if (!this.hilfe.size) this.absicht.ausrollenAnhalten();
    this.hilfe.add(z.id);
    return true;
  }

  /** Ein laufender Zug eines Fingers endet ohne Wirkung. */
  private zugAbbrechen(): void {
    if (!this.zug) return;
    this.zug = null;
    this.absicht.gegriffenAbbrechen?.();
  }

  bewegt(z: Zeiger, zusammengefasst: readonly Zeiger[] = [], vorhersage: readonly Zeiger[] = []): void {
    if (this.hilfe.has(z.id)) {
      this.absicht.hilfeWeiter?.(z);
      return;
    }
    if (z.id === this.stift) {
      this.doppelt.weiter(z);
      this.absicht.strichWeiter(zusammengefasst.length ? zusammengefasst : [z], vorhersage);
      return;
    }
    if (this.zug && z.id === this.zug.z.id) {
      const zug = this.zug;
      zug.x = z.x;
      zug.y = z.y;
      if (Math.hypot(z.x - zug.z.x, z.y - zug.z.y) > E.tippenHoechstensPixel) zug.bewegt = true;
      this.absicht.gegriffenWeiter?.(z);
      return;
    }
    if (this.hand.has(z.id)) return;
    if (this.finger.has(z.id)) {
      this.fingerBewegt(z);
      return;
    }
    if (!this.einstellung.lesen && (z.art === 'stift' || (z.art === 'maus' && this.einstellung.mausZeichnet))) this.absicht.schweben(z);
  }

  hoch(z: Zeiger): void {
    if (this.hand.delete(z.id)) return;
    if (this.hilfe.delete(z.id)) {
      this.absicht.hilfeLos?.(z);
      return;
    }
    if (z.id === this.stift) {
      this.stift = null;
      this.letzterStift = z.zeit;
      if (this.doppelt.hoch(z) && this.absicht.stiftDoppelt?.()) return;
      this.absicht.strichEnde(z);
      return;
    }
    if (this.zug && z.id === this.zug.z.id) {
      this.zug = null;
      this.absicht.gegriffenEnde?.(z);
      return;
    }
    if (this.finger.has(z.id)) this.fingerHoch(z);
  }

  /**
   * Schließt einen laufenden Strich ab, bevor der Stift abhebt (die Seite wird verlassen): Was gezeichnet ist, bleibt.
   * Das spätere Abheben dieses Stifts bewirkt nichts mehr.
   */
  abschliessen(zeit: number): void {
    if (this.stift === null) return;
    this.stift = null;
    this.letzterStift = zeit;
    this.absicht.strichEnde();
  }

  abbruch(z: Zeiger): void {
    if (this.hand.delete(z.id)) return;
    if (this.hilfe.delete(z.id)) {
      this.absicht.hilfeLos?.(z);
      return;
    }
    if (z.id === this.stift) {
      this.stift = null;
      this.doppelt.vergessen();
      this.absicht.strichVerwerfen();
      return;
    }
    if (this.zug && z.id === this.zug.z.id) {
      this.zugAbbrechen();
      return;
    }
    if (this.finger.delete(z.id) && this.finger.size === 0) {
      this.wischenZurueck();
      this.langAus();
      this.geste = null;
    }
  }

  verlassen(z: Zeiger): void {
    if (z.art !== 'finger' && z.id !== this.stift) this.absicht.schweben(null);
  }

  // ---------- Finger (und rollende Maus) ----------

  private fingerAbbrechen(): void {
    this.wischenZurueck();
    this.langAus();
    this.finger.clear();
    this.geste = null;
  }

  private langAus(): void {
    if (this.geste?.langUhr === undefined) return;
    clearTimeout(this.geste.langUhr);
    this.geste.langUhr = undefined;
  }

  /** Eine Wischgeste endet ohne Blättern: das Blatt geht an seine Stelle zurück. */
  private wischenZurueck(): void {
    if (!this.geste?.wischt) return;
    this.geste.wischt = false;
    this.absicht.wischen?.(0);
  }

  /** Blättert der erste Zug eines Fingers (waagrecht, am Rand des Blatts, im Stapel)? */
  private wischtZumBlaettern(dx: number, dy: number): boolean {
    if (!this.einstellung.blaettern || Math.abs(dx) < E.waagrechtVerhaeltnis * Math.abs(dy)) return false;
    return this.absicht.amRand?.(dx < 0 ? 1 : -1) ?? false;
  }

  private fingerRunter(z: Zeiger): void {
    this.absicht.ausrollenAnhalten();
    this.finger.set(z.id, { x: z.x, y: z.y });
    if (this.finger.size === 1 || !this.geste) {
      this.langAus();
      const g: Geste = { start: { x: z.x, y: z.y }, t0: z.zeit, max: this.finger.size, bewegt: false, rollt: false, spur: [{ x: z.x, y: z.y, zeit: z.zeit }] };
      this.geste = g;
      if (this.absicht.langGedrueckt && !this.einstellung.lesen) {
        g.langUhr = setTimeout(() => {
          g.langUhr = undefined;
          if (this.geste !== g || g.bewegt || g.max !== 1 || this.finger.size !== 1) return;
          const [ort] = [...this.finger.values()];
          g.lang = this.absicht.langGedrueckt?.({ ...z, ...ort }) ?? false;
        }, E.langDrueckenMs);
      }
      return;
    }
    this.langAus();
    this.geste.max = Math.max(this.geste.max, this.finger.size);
    this.wischenZurueck();
    if (this.finger.size === 2) this.paarMerken();
  }

  private paarMerken(): void {
    if (!this.geste) return;
    const [p, q] = [...this.finger.values()];
    this.geste.abstand = Math.hypot(p.x - q.x, p.y - q.y) || 1;
    this.geste.mitte = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    this.geste.abstand0 ??= this.geste.abstand;
    this.geste.mitte0 ??= this.geste.mitte;
  }

  private fingerBewegt(z: Zeiger): void {
    const g = this.geste;
    const alt = this.finger.get(z.id);
    if (!g || !alt) return;
    this.finger.set(z.id, { x: z.x, y: z.y });
    if (this.finger.size === 1) {
      if (g.lang) return;
      if (Math.hypot(z.x - g.start.x, z.y - g.start.y) > E.tippenHoechstensPixel) this.langAus();
      if (!g.bewegt && Math.hypot(z.x - g.start.x, z.y - g.start.y) > E.rollenAbPixel) {
        g.bewegt = true;
        const dx = z.x - g.start.x;
        const dy = z.y - g.start.y;
        if (this.wischtZumBlaettern(dx, dy)) {
          g.wischt = true;
          this.absicht.wischen?.(dx);
        } else {
          g.rollt = true;
          this.absicht.rollen(dx, dy);
        }
      } else if (g.wischt) {
        this.absicht.wischen?.(z.x - g.start.x);
      } else if (g.rollt) {
        this.absicht.rollen(z.x - alt.x, z.y - alt.y);
      }
      g.spur.push({ x: z.x, y: z.y, zeit: z.zeit });
      if (g.spur.length > 6) g.spur.shift();
      return;
    }
    if (this.finger.size === 2 && g.abstand && g.mitte) {
      const [p, q] = [...this.finger.values()];
      const abstand = Math.hypot(p.x - q.x, p.y - q.y) || 1;
      const mitte = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
      const a0 = g.abstand0 ?? abstand;
      const m0 = g.mitte0 ?? mitte;
      if (!g.bewegt && (Math.abs(abstand - a0) > E.tippenHoechstensPixel || Math.hypot(mitte.x - m0.x, mitte.y - m0.y) > E.tippenHoechstensPixel)) {
        g.bewegt = true;
      }
      if (g.bewegt) {
        this.absicht.rollen(mitte.x - g.mitte.x, mitte.y - g.mitte.y);
        this.absicht.zoomen(abstand / g.abstand, mitte.x, mitte.y);
      }
      g.abstand = abstand;
      g.mitte = mitte;
      return;
    }
    if (Math.hypot(z.x - alt.x, z.y - alt.y) > E.tippenHoechstensPixel) g.bewegt = true;
  }

  private fingerHoch(z: Zeiger): void {
    const g = this.geste;
    this.finger.delete(z.id);
    if (!g) return;
    if (this.finger.size === 2) {
      this.paarMerken();
      return;
    }
    if (this.finger.size === 1) {
      // Von zwei auf einen Finger: weiter rollen ohne Sprung.
      const [rest] = [...this.finger.values()];
      g.start = { ...rest };
      g.spur = [];
      g.rollt = g.bewegt;
      return;
    }
    if (g.wischt && g.max === 1) {
      const dx = z.x - g.start.x;
      g.wischt = false;
      if (Math.abs(dx) >= E.blaetternAbPixel) this.absicht.blaettern?.(dx < 0 ? 1 : -1);
      else this.absicht.wischen?.(0);
    }
    this.langAus();
    if (g.lang) {
      this.geste = null;
      return;
    }
    const dauer = z.zeit - g.t0;
    const stiftNah = z.zeit - this.letzterStift < E.tippenNachStiftMs;
    const getippt = !g.bewegt && dauer < E.tippenHoechstensMs;
    if (getippt && !stiftNah && !this.einstellung.lesen) {
      if (g.max === 2) this.absicht.rueckgaengig();
      else if (g.max === 3) this.absicht.wiederholen();
    }
    if (getippt && g.max === 1 && !stiftNah && !this.einstellung.lesen) this.absicht.tippen?.(z);
    if (getippt && g.max === 1) {
      if (z.zeit - this.letzterTipp < E.doppeltippenMs) {
        this.absicht.einpassen();
        this.letzterTipp = Number.NEGATIVE_INFINITY;
      } else this.letzterTipp = z.zeit;
    }
    if (g.rollt && g.max === 1 && g.spur.length > 1) {
      const a = g.spur[0];
      const b = g.spur[g.spur.length - 1];
      const dt = Math.max(1, b.zeit - a.zeit);
      this.absicht.ausrollen((b.x - a.x) / dt, (b.y - a.y) / dt);
    }
    if (g.max >= 2 && g.bewegt) this.absicht.gesteFertig();
    this.geste = null;
  }
}
