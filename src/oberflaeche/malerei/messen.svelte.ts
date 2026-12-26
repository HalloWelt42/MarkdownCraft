/** Messwerkzeug: Punkt für Punkt oder an vorhandenen Formen. Es ändert nie etwas am Bild. */
import type { Fang } from '../../malerei/konstruktion/einrasten';
import { weit } from '../../malerei/konstruktion/geometrie';
import { formMessen, zugMessen, type Formmessung, type Messwerte } from '../../malerei/konstruktion/messen';
import { M } from '../../texte/malerei';
import { melden } from '../zustand/meldungen.svelte';
import type { MalZeiger, Ort, Studio } from './studio.svelte';

export const MESSARTEN = ['punkte', 'form'] as const;
export type Messart = (typeof MESSARTEN)[number];
/** Ab so vielen Pixeln des Schirms gilt ein Zeiger als gezogen. */
const ZIEHEN_AB = 4;
const NAH = 10;

export class Messen {
  art = $state<Messart>('punkte');
  punkte = $state.raw<Ort[]>([]);
  jetzt = $state.raw<Ort | null>(null);
  zu = $state(false);
  /** Abgeschlossen: Der nächste Punkt beginnt neu. */
  fertig = $state(true);
  form = $state.raw<Formmessung | null>(null);
  fang = $state.raw<Fang | null>(null);
  laeuft = false;
  private unten: Ort = { x: 0, y: 0 };
  private bewegt = false;
  private beginnt = false;

  constructor(private readonly s: Studio) {}

  get zug(): Ort[] {
    const letzter = this.punkte.at(-1);
    return this.jetzt && (!letzter || weit(letzter, this.jetzt) > 1e-6) ? [...this.punkte, this.jetzt] : this.punkte;
  }
  get werte(): Messwerte | null {
    return this.zug.length > 1 ? zugMessen(this.zug, this.zu) : null;
  }
  get leer(): boolean {
    return !this.punkte.length && !this.form;
  }

  artWaehlen(art: Messart): void {
    this.leeren();
    this.art = art;
  }
  /** Es fehlt noch der nächste Punkt. */
  get offen(): boolean {
    return !this.fertig && this.punkte.length > 0;
  }
  /** Räumt die Messung weg; false, wenn es keine gab. */
  leeren(): boolean {
    const da = !this.leer;
    this.punkte = [];
    this.jetzt = this.fang = this.form = null;
    this.zu = false;
    this.fertig = true;
    return da;
  }
  /** Escape: Eine laufende Messung bleibt mit ihren gesetzten Punkten stehen, eine abgeschlossene geht weg. */
  zurueckziehen(): boolean {
    if (this.fertig || this.punkte.length < 2) return this.leeren();
    this.abschliessen();
    return true;
  }
  punktZurueck(): boolean {
    if (this.fertig || !this.punkte.length) return this.leeren();
    this.punkte = this.punkte.slice(0, -1);
    this.jetzt = this.fang = null;
    if (!this.punkte.length) this.leeren();
    return true;
  }
  abschliessen(): void {
    this.jetzt = this.fang = null;
    this.fertig = true;
  }

  private ort(z: MalZeiger): Ort {
    this.fang = this.s.konstruktion.fangAn(this.s.zumBlatt(z), z, z.umschalt ? this.punkte.at(-1) : undefined);
    return this.fang.p;
  }
  private nah(a: Ort | undefined, b: Ort): boolean {
    return !!a && weit(a, b) * this.s.ansicht.zoom < NAH;
  }

  anfang(z: MalZeiger): void {
    this.laeuft = true;
    this.bewegt = false;
    this.unten = { x: z.x, y: z.y };
    if (this.art === 'form') return;
    this.beginnt = this.fertig;
    if (this.fertig) {
      this.leeren();
      this.fertig = false;
      this.punkte = [this.ort(z)];
    } else this.jetzt = this.ort(z);
  }
  weiter(z: MalZeiger): void {
    this.bewegt ||= weit(this.unten, z) > ZIEHEN_AB;
    if (this.bewegt && this.art === 'punkte') this.jetzt = this.ort(z);
  }
  ende(z: MalZeiger): void {
    this.laeuft = false;
    if (this.art === 'form') {
      this.form = formMessen(this.s.konstruktion.sichtbare, this.s.zumBlatt(z), this.s.konstruktion.trefferweite(z));
      if (!this.form) melden(M.messen.nichts, 'info');
      return;
    }
    const p = this.jetzt;
    this.jetzt = null;
    // Der erste Tipp setzt nur den Anfang.
    if (!p) return;
    if (this.punkte.length > 2 && this.nah(this.punkte[0], p)) {
      this.zu = true;
      this.abschliessen();
    } else if (this.nah(this.punkte.at(-1), p)) this.abschliessen();
    else {
      this.punkte = [...this.punkte, p];
      // Eine gezogene Strecke ist für sich fertig, die nächste misst neu.
      if (this.beginnt) this.abschliessen();
    }
  }
  abbruch(): void {
    this.laeuft = false;
    this.jetzt = this.fang = null;
    if (this.punkte.length < 2 && !this.fertig) this.leeren();
  }
  schweben(z: MalZeiger | null): void {
    if (this.laeuft || this.art === 'form') return;
    if (!z) this.jetzt = this.fang = null;
    else if (this.fertig) this.ort(z);
    else this.jetzt = this.ort(z);
  }
  tippen(z: MalZeiger): void {
    this.anfang(z);
    this.ende(z);
  }
}
