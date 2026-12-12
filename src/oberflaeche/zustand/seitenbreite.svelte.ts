/**
 * Breite der offenen Seite: Wahl der Seite (Normal, Voll, Angepasst oder keine), letzte Messung und was daraus
 * folgt (geltende Breite, Grenzen, ob "Angepasst" etwas bewirkt, Breite der Spalte). Seitenmenü, Befehle, Regler und
 * Seite lesen hier; die Seite misst und meldet. Die Wahl liegt am Ort der Seite (kern/seitenbreite.ts), Entwürfe ohne
 * Ort behalten sie nur für die Sitzung. Den Ort und das Mitnehmen beim Umbenennen, Verschieben, Speichern unter und
 * ersten Speichern eines Entwurfs regelt der Zustand je Seite (dienste/seitenzustand.ts).
 */
import { einstellungen } from '../../kern/einstellungen.svelte';
import {
  begrenzen, breitenSpeicher, geltendeArt, grenzenBerechnen, grundBreite, wirksam, zeichenInPx,
  type BreitenArt, type BreitenGrenzen, type BreitenSpeicher, type BreitenWahl,
} from '../../kern/seitenbreite';
import { gleicherOrt, type SeitenOrt } from '../../kern/seitenzustand';
import type { Textbreite } from '../../themen/darstellung';
import type { SpaltenMessung } from '../seite/breitenmessung';

/** So lange zeigt sich der Regler nach dem Einschalten bzw. nach dem Öffnen am Finger. */
export const ZEIGEN_NACH_WAHL_MS = 3000;
export const ZEIGEN_NACH_OEFFNEN_MS = 2500;

class Seitenbreite {
  /** Wahl der offenen Seite; null folgt der Textbreite aus der Darstellung. */
  wahl = $state.raw<BreitenWahl | null>(null);
  messung = $state.raw<SpaltenMessung | null>(null);
  /** Bitte an den Regler, sich bis zu diesem Zeitpunkt zu zeigen (neues Objekt je Bitte). */
  zeigenBis = $state.raw<{ bis: number } | null>(null);

  readonly grenzen: BreitenGrenzen | null = $derived(this.messung ? grenzenBerechnen(this.messung) : null);
  /** Bewirkt eine angepasste Breite hier etwas? Auf dem Telefon nicht: Die Seite ist dort ohnehin voll breit. */
  readonly wirkt: boolean = $derived(!!this.grenzen && wirksam(this.grenzen));
  /** Breite, die für die Seite gilt (Seitenmenü, Befehle). */
  readonly art: BreitenArt = $derived(geltendeArt(this.wahl, this.wirkt, einstellungen.textbreite));
  /** Gilt die angepasste Breite gerade? */
  readonly angepasst: boolean = $derived(this.art === 'angepasst');
  /** Textbreite, für die "Normal" steht. */
  readonly grundBreite: Exclude<Textbreite, 'voll'> = $derived(grundBreite(einstellungen.textbreite));
  /** Textbreite der Seite (ohne angepasste Breite): Voll oder die Textbreite der Darstellung. */
  readonly textbreite: Textbreite = $derived(this.art === 'voll' ? 'voll' : this.grundBreite);
  /** Gezeigte Breite in Zeichen, nie außerhalb der Grenzen; null ohne angepasste Breite. */
  readonly zeichen: number | null = $derived(
    this.angepasst && this.wahl?.art === 'angepasst' && this.grenzen ? begrenzen(this.wahl.zeichen, this.grenzen) : null,
  );
  /** Größte Breite der Spalte samt Polster in Pixeln; null lässt die Textbreite der Darstellung gelten. */
  readonly spalteMaxPx: number | null = $derived(
    this.zeichen !== null && this.messung ? zeichenInPx(this.zeichen, this.messung.zeichenPx) + this.messung.polsterPx : null,
  );

  /** Speicher am Ort der offenen Seite; ohne offene Seite keiner. */
  private speicher: BreitenSpeicher | null = null;
  private dokument: object | null = null;
  private ort: SeitenOrt | null = null;
  /** Misst sofort (die Seite trägt sich ein); fürs Einschalten, damit die erste Breite schon in den Grenzen liegt. */
  private messer: (() => SpaltenMessung | null) | null = null;

  /**
   * Bindet die offene Seite an ihren Ort (`offeneSeite.binden` in dienste/seitenzustand.ts, der beim neuen Ort
   * desselben Dokuments die Wahl schon übernommen hat) und liest dort ihre Wahl.
   */
  binden(dokument: object, ort: SeitenOrt): void {
    if (dokument === this.dokument && this.ort && gleicherOrt(ort, this.ort)) return;
    this.dokument = dokument;
    this.ort = ort;
    this.speicher = breitenSpeicher(ort.bereichId, ort.pfad, ort.speicher);
    this.wahl = this.speicher.lesen();
  }

  /** Die Seite schließt: nichts mehr messen, keine Wahl. */
  loesen(dokument: object): void {
    if (dokument !== this.dokument) return;
    this.dokument = null;
    this.ort = null;
    this.speicher = null;
    this.wahl = null;
    this.messung = null;
    this.messer = null;
  }

  messerSetzen(messer: (() => SpaltenMessung | null) | null): void {
    this.messer = messer;
  }

  /**
   * Wählt die Breite der offenen Seite und merkt sie sich. Angepasst: Die Seite behält ihre jetzige Breite, soweit sie
   * in den Grenzen liegt; ohne Wirkung (Telefon) bleibt alles, wie es ist.
   */
  waehlen(art: BreitenArt): void {
    if (art === 'angepasst') this.angepasstEinschalten();
    else this.wahlSpeichern({ art });
  }

  private angepasstEinschalten(): void {
    const m = this.messer?.() ?? this.messung;
    if (!m || !(m.zeichenPx > 0)) return;
    this.messung = m;
    const g = grenzenBerechnen(m);
    if (!wirksam(g)) return;
    this.wahlSpeichern({ art: 'angepasst', zeichen: begrenzen(m.spaltePx / m.zeichenPx, g) });
    this.kurzZeigen(ZEIGEN_NACH_WAHL_MS);
  }

  /** Neue Breite in Zeichen (Regler); `speichern` false nur während des Ziehens. */
  zeichenSetzen(zeichen: number, speichern = true): void {
    if (this.wahl?.art !== 'angepasst' || !this.grenzen) return;
    const wahl: BreitenWahl = { art: 'angepasst', zeichen: begrenzen(zeichen, this.grenzen) };
    if (speichern) this.wahlSpeichern(wahl);
    else this.wahl = wahl;
  }

  /** Zurück auf die lesbare Zeilenlänge (Doppelklick auf einen Griff). */
  zuruecksetzen(): void {
    this.zeichenSetzen(einstellungen.lesbareZeichen);
  }

  kurzZeigen(ms: number): void {
    this.zeigenBis = { bis: Date.now() + ms };
  }

  private wahlSpeichern(wahl: BreitenWahl | null): void {
    this.wahl = wahl;
    this.speicher?.schreiben(wahl);
  }
}

export const seitenbreite = new Seitenbreite();
