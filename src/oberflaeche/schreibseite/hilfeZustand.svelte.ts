/**
 * Lineal und Geodreieck der offenen Schreibseite (Stufe 2): welche Hilfe liegt wo, nur für die Sitzung.
 * Die Rechnung steht in `handschrift/zeichenhilfe.ts`; hier sitzt der Zustand, den die Anzeige (`Zeichenhilfe.svelte`),
 * die Leiste und die Fläche teilen. Die Fläche spricht sie über `HilfeZugang` an (`flaeche.ts`).
 */
import { einstellungen } from '../../kern/einstellungen.svelte';
import {
  anfangsLage, anlageFuer, gedreht, gerastet, HilfeBedienung, rastSchritt, trifft,
  type Anlage, type HilfeArt, type HilfeLage, type LaengenRaster, type Rasten,
} from '../../handschrift/zeichenhilfe';
import type { HilfeAenderung, HilfeZugang } from './flaeche';

class Zeichenhilfe implements HilfeZugang {
  /** Die liegende Hilfe; null heißt, keine liegt auf dem Blatt. */
  lage = $state<HilfeLage | null>(null);
  /** Größe der Fläche in CSS-Pixeln (die Anzeige meldet sie). */
  breite = $state(0);
  hoehe = $state(0);
  /** Wo jede Hilfe zuletzt lag, damit sie beim Wiederauflegen dort liegt. */
  private zuletzt: Partial<Record<HilfeArt, HilfeLage>> = {};
  /** Wer Änderungen für Rückgängig bekommt (die Fläche). */
  private beobachter: { wer: object; melden: HilfeAenderung } | null = null;
  /** Finger, die gerade die Hilfe halten, und wo sie lag, als der erste griff. */
  private readonly griffe = new Set<number>();
  private griffStart: HilfeLage | null = null;
  private readonly bedienung = new HilfeBedienung({
    lage: () => this.lage,
    setzen: (l) => (this.lage = l),
    rasten: () => this.rasten,
    breite: () => this.breite,
  });

  get rasten(): Rasten {
    return einstellungen.schreibseite.rasten;
  }

  beobachten(wer: object, melden: HilfeAenderung | null): void {
    if (melden) this.beobachter = { wer, melden };
    else if (this.beobachter?.wer === wer) this.beobachter = null;
  }

  lageSetzen(lage: HilfeLage | null): void {
    if (this.lage) this.zuletzt[this.lage.art] = this.lage;
    this.lage = lage;
  }

  private melden(vorher: HilfeLage | null, buendel?: string): void {
    if (vorher !== this.lage) this.beobachter?.melden(vorher, this.lage, buendel);
  }

  /** Lineal oder Geodreieck auflegen, oder weglegen, wenn es schon liegt. */
  umschalten(art: HilfeArt): void {
    if (this.lage?.art === art) {
      this.weglegen();
      return;
    }
    const vorher = this.lage;
    if (this.lage) this.zuletzt[this.lage.art] = this.lage;
    this.lage = this.zuletzt[art] ?? anfangsLage(art, this.breite || 800, this.hoehe || 600);
    this.melden(vorher);
  }

  weglegen(): void {
    const vorher = this.lage;
    if (this.lage) this.zuletzt[this.lage.art] = this.lage;
    this.lage = null;
    this.melden(vorher);
  }

  /** Auf 0 Grad legen (um den Drehpunkt). */
  gerade(): void {
    const vorher = this.lage;
    if (this.lage) this.lage = gedreht(this.lage, this.breite, 0, true);
    this.melden(vorher);
  }

  rastenWaehlen(r: Rasten): void {
    einstellungen.schreibseite.rasten = r;
  }

  get laengenRaster(): LaengenRaster {
    return einstellungen.schreibseite.laengenRaster;
  }

  laengenRasterWaehlen(r: LaengenRaster): void {
    einstellungen.schreibseite.laengenRaster = r;
  }

  /** Profil Mathematik und Geometrie: Striche am Lineal werden Linien mit Längenangabe. */
  get mathematik(): boolean {
    return einstellungen.schreibseite.mathematik;
  }

  mathematikUmschalten(): void {
    einstellungen.schreibseite.mathematik = !einstellungen.schreibseite.mathematik;
  }

  // ---------- HilfeZugang der Fläche ----------

  greifen(id: number, p: { x: number; y: number }): boolean {
    const vorher = this.lage;
    if (!this.bedienung.runter(id, p)) return false;
    if (!this.griffe.size) this.griffStart = vorher;
    this.griffe.add(id);
    return true;
  }

  weiter(id: number, p: { x: number; y: number }): void {
    this.bedienung.bewegt(id, p);
  }

  los(id: number): void {
    this.bedienung.hoch(id);
    // Erst wenn kein Finger mehr hält, ist das Verschieben ein Schritt (zwei Finger drehen und schieben zugleich).
    if (!this.griffe.delete(id) || this.griffe.size) return;
    this.melden(this.griffStart);
    this.griffStart = null;
  }

  anlage(p: { x: number; y: number }, halbeBreite: number, mmPx: number): Anlage | null {
    return this.lage ? anlageFuer(this.lage, this.breite, p, halbeBreite, { raster: this.laengenRaster, mmPx }) : null;
  }

  rad(p: { x: number; y: number }, richtung: 1 | -1, fein: boolean): boolean {
    const h = this.lage;
    if (!h || !trifft(h, this.breite, p)) return false;
    const schritt = fein ? 0.1 : rastSchritt(this.rasten);
    const g = fein ? { winkel: Math.round((h.winkel + richtung * schritt) * 10) / 10, rastet: false } : gerastet(h.winkel + richtung * schritt, this.rasten);
    this.lage = gedreht(h, this.breite, g.winkel, g.rastet);
    this.melden(h, 'rad');
    return true;
  }
}

export const zeichenhilfe = new Zeichenhilfe();
