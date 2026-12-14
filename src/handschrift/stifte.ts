/**
 * Stifte der Handschrift (Entwurf Stifte 01): je Art eines Strichs Gruppe, Palette, Breiten, Federwinkel und
 * wie sie zeichnet. Reine Daten und kleine reine Funktionen ohne DOM und ohne Wortlaut (die Namen stehen im Katalog der
 * Hülle, `T.schreibseite.stifte`). Ein Ort für alles, was eine Art ausmacht: Leiste, Stiftmenü, Lasso, Zeichnen und
 * Datei fragen hier.
 *
 * Breiten in Blattpixeln, wie `kt:s` in der Datei; A5 ist 148 mm und 800 Blattpixel breit (`MM`). Füller, Bleistift
 * und Textmarker behalten ihre Stärken von vor, die neuen Stifte haben die Maße des Entwurfs in Millimetern.
 */
import type { Gefuehl, StrichArt } from './modell';
import { BLEISTIFT, FUELLER, MARKER, type StrichEinstellung } from './strichform';
import { MARKER_FARBEN, TINTEN, VORGABEN } from './vorgaben';

/** Blattpixel je Millimeter (wie `papier/katalog.ts`). */
export const MM = VORGABEN.heft.pixelJeMm;
/** Millimeter in Blattpixel, auf Hundertstel (so steht die Stärke in der Datei). */
export const mmPx = (mm: number): number => Math.round(mm * MM * 100) / 100;
/** Blattpixel in Millimeter, auf Hundertstel. */
export const pxMm = (px: number): number => Math.round((px / MM) * 100) / 100;

export const STIFT_GRUPPEN = ['schreiben', 'kalligrafie', 'zeichnen'] as const;
export type StiftGruppe = (typeof STIFT_GRUPPEN)[number];

/** Wie eine Art zeichnet: Umriss über den Druck (perfect-freehand), breite Feder mit Winkel oder körniger Bleistift. */
export type StiftForm = 'freihand' | 'feder' | 'bleistift';

export interface Stift {
  art: StrichArt;
  gruppe: StiftGruppe;
  /** Symbol (Font Awesome) in Listen ohne Strichprobe. */
  symbol: string;
  palette: 'tinte' | 'marker';
  form: StiftForm;
  /** Stufen der Breite in Blattpixeln, fein bis breit. */
  breiten: readonly number[];
  /** Breite eines neuen Stifts. */
  breite: number;
  /** Grenzen des Feinreglers im Stiftmenü (Blattpixel). */
  spanne: { min: number; max: number };
  /** Schritt des Feinreglers in Blattpixeln. */
  schritt: number;
  /** Federwinkel in Grad, nur bei breiter Spitze (`form` "feder"). */
  winkel?: number;
  /**
   * Freihand: Einfluss des Drucks auf die Breite (Verdünnung, 0 gleichmäßig) samt Glättung; das Druckgefühl ändert die
   * Verdünnung. Feder: Anteil, um den der Druck die Breite der Spitze ändert (0 gleichbleibend).
   */
  einstellung: Omit<StrichEinstellung, 'staerke' | 'druckSchaetzen'>;
  /** Folgt die Breite dem Druck (dann wirkt das Druckgefühl)? */
  druck: boolean;
  /** Feder: Anteil des Drucks an der Breite der Spitze. */
  federDruck?: number;
  /** Freihand: Anfang und Ende laufen über so viele Stärken spitz aus (Pinsel, Spitzfeder). */
  spitz?: number;
}

const stufenMm = (...mm: number[]): number[] => mm.map(mmPx);

/** Alle Stifte in der Reihenfolge des Stiftmenüs, nach Gruppen. */
export const STIFTE: readonly Stift[] = [
  {
    art: 'fueller', gruppe: 'schreiben', symbol: 'fa-solid fa-pen-nib', palette: 'tinte', form: 'freihand',
    breiten: VORGABEN.stift.staerken.map((s) => s.wert), breite: VORGABEN.stift.staerke,
    spanne: { min: mmPx(0.3), max: mmPx(1.6) }, schritt: mmPx(0.05),
    einstellung: { verduennung: FUELLER.verduennung, glaettung: FUELLER.glaettung, nachziehen: FUELLER.nachziehen }, druck: true,
  },
  {
    art: 'fineliner', gruppe: 'schreiben', symbol: 'fa-solid fa-pen', palette: 'tinte', form: 'freihand',
    breiten: stufenMm(0.3, 0.5, 0.8), breite: mmPx(0.5), spanne: { min: mmPx(0.1), max: mmPx(1.2) }, schritt: mmPx(0.05),
    einstellung: { verduennung: 0, glaettung: 0.5, nachziehen: 0.35 }, druck: false,
  },
  {
    art: 'kugelschreiber', gruppe: 'schreiben', symbol: 'fa-solid fa-pen-clip', palette: 'tinte', form: 'freihand',
    breiten: stufenMm(0.4, 0.6, 0.8), breite: mmPx(0.6), spanne: { min: mmPx(0.2), max: mmPx(1.2) }, schritt: mmPx(0.05),
    einstellung: { verduennung: 0.25, glaettung: 0.5, nachziehen: 0.35 }, druck: true,
  },
  {
    art: 'breitfeder', gruppe: 'kalligrafie', symbol: 'fa-solid fa-pen-fancy', palette: 'tinte', form: 'feder',
    breiten: stufenMm(1.5, 2, 2.5, 3, 3.5, 4, 5, 6), breite: mmPx(3), spanne: { min: mmPx(1), max: mmPx(8) }, schritt: mmPx(0.05),
    winkel: 40, einstellung: { verduennung: 0, glaettung: 0.5, nachziehen: 0.3 }, druck: true, federDruck: 0.2,
  },
  {
    art: 'spitzfeder', gruppe: 'kalligrafie', symbol: 'fa-solid fa-feather-pointed', palette: 'tinte', form: 'freihand',
    breiten: stufenMm(0.6, 1, 1.5, 2, 2.5), breite: mmPx(1.5), spanne: { min: mmPx(0.4), max: mmPx(3.5) }, schritt: mmPx(0.05),
    einstellung: { verduennung: 0.9, glaettung: 0.55, nachziehen: 0.35 }, druck: true, spitz: 1.5,
  },
  {
    art: 'pinsel', gruppe: 'kalligrafie', symbol: 'fa-solid fa-paintbrush', palette: 'tinte', form: 'freihand',
    breiten: stufenMm(1.5, 2.5, 3.5, 5), breite: mmPx(2.5), spanne: { min: mmPx(0.8), max: mmPx(8) }, schritt: mmPx(0.05),
    einstellung: { verduennung: 0.8, glaettung: 0.65, nachziehen: 0.4 }, druck: true, spitz: 4,
  },
  {
    art: 'kalligrafiemarker', gruppe: 'kalligrafie', symbol: 'fa-solid fa-marker', palette: 'tinte', form: 'feder',
    breiten: stufenMm(2, 3.8, 5, 6.2), breite: mmPx(3.8), spanne: { min: mmPx(1.5), max: mmPx(8) }, schritt: mmPx(0.05),
    winkel: 45, einstellung: { verduennung: 0, glaettung: 0.5, nachziehen: 0.3 }, druck: false, federDruck: 0,
  },
  {
    art: 'bleistift', gruppe: 'zeichnen', symbol: 'fa-solid fa-pencil', palette: 'tinte', form: 'bleistift',
    breiten: VORGABEN.bleistift.staerken.map((s) => s.wert), breite: VORGABEN.bleistift.staerke,
    spanne: { min: 1, max: mmPx(2.5) }, schritt: mmPx(0.05),
    einstellung: { verduennung: BLEISTIFT.verduennung, glaettung: BLEISTIFT.glaettung, nachziehen: BLEISTIFT.nachziehen }, druck: false,
  },
  {
    art: 'marker', gruppe: 'zeichnen', symbol: 'fa-solid fa-highlighter', palette: 'marker', form: 'freihand',
    breiten: VORGABEN.marker.staerken.map((s) => s.wert), breite: VORGABEN.marker.staerke,
    spanne: { min: mmPx(1.5), max: mmPx(10) }, schritt: mmPx(0.1),
    einstellung: { verduennung: MARKER.verduennung, glaettung: MARKER.glaettung, nachziehen: MARKER.nachziehen }, druck: false,
  },
];

const NACH_ART = new Map(STIFTE.map((s) => [s.art, s]));

/** Der Stift einer Art (jede Art hat einen; unbekannte Arten zeichnen wie der Füller). */
export function stiftVon(art: StrichArt): Stift {
  return NACH_ART.get(art) ?? STIFTE[0];
}

/** Hat die Art eine breite Spitze mit Federwinkel? */
export function hatWinkel(art: StrichArt): boolean {
  return stiftVon(art).form === 'feder';
}

/** Wirkt das Druckgefühl bei dieser Art? */
export function hatGefuehl(art: StrichArt): boolean {
  return stiftVon(art).druck;
}

/** Palette einer Art: Tinte, beim Textmarker eigene Farben. */
export function paletteVon(art: StrichArt): readonly { id: string; name: string }[] {
  return stiftVon(art).palette === 'marker' ? MARKER_FARBEN : TINTEN;
}

/** Die Stufen, die die Leiste als Strichproben zeigt: höchstens vier, bei mehr jede zweite. */
export function leistenBreiten(art: StrichArt): readonly number[] {
  const b = stiftVon(art).breiten;
  return b.length > 4 ? b.filter((_, i) => i % 2 === 1).slice(0, 4) : b;
}

/** Breite in die Spanne der Art, auf Hundertstel (wie in der Datei). */
export function breiteBegrenzt(art: StrichArt, px: number): number {
  const { min, max } = stiftVon(art).spanne;
  return Math.round(Math.min(max, Math.max(min, px)) * 100) / 100;
}

/** Federwinkel auf 0 bis unter 180 Grad, auf Zehntel. */
export function winkelBegrenzt(grad: number): number {
  return Math.round((((grad % 180) + 180) % 180) * 10) / 10;
}

/**
 * Federwinkel für Linkshänder: spiegelbildlich zur Senkrechten. Haar- und Grundstriche liegen dann so, wie
 * sie einer linken Hand mit derselben Federhaltung gelingen. Der Strich speichert den Winkel, mit dem er gezeichnet
 * wurde; ein Blatt sieht so auf jedem Gerät gleich aus.
 */
export function winkelFuerHand(grad: number, linkshand: boolean): number {
  return linkshand ? winkelBegrenzt(180 - grad) : winkelBegrenzt(grad);
}

/** Wirksamer Federwinkel eines Strichs: der gespeicherte, sonst die Vorgabe der Art. */
export function federWinkel(art: StrichArt, winkel: number | undefined): number {
  return winkel ?? stiftVon(art).winkel ?? 0;
}

/** Wie sehr das Druckgefühl die Verdünnung ändert. */
const GEFUEHL_FAKTOR: Record<Gefuehl, number> = { weich: 1.35, mittel: 1, hart: 0.5 };
/** Höchste Verdünnung: darüber würde die Linie bei leichtem Druck ganz verschwinden. */
const VERDUENNUNG_HOECHSTENS = 0.95;

/** Feder: Anteil des Drucks an der Breite der Spitze samt Druckgefühl (weich folgt dem Druck stärker, hart kaum). */
export function federDruckAnteil(art: StrichArt, gefuehl: Gefuehl = 'mittel'): number {
  const s = stiftVon(art);
  return s.druck ? Math.min(1, (s.federDruck ?? 0) * GEFUEHL_FAKTOR[gefuehl]) : (s.federDruck ?? 0);
}

/** Einstellung der Strichform für eine Freihand-Art samt Druckgefühl. */
export function freihandEinstellung(art: StrichArt, staerke: number, ohneDruck: boolean, gefuehl: Gefuehl = 'mittel'): StrichEinstellung {
  const s = stiftVon(art);
  const verduennung = s.druck ? Math.min(VERDUENNUNG_HOECHSTENS, s.einstellung.verduennung * GEFUEHL_FAKTOR[gefuehl]) : s.einstellung.verduennung;
  const spitz = s.spitz ? staerke * s.spitz : undefined;
  return {
    ...s.einstellung,
    staerke,
    verduennung,
    // Ohne Druck (Maus) schätzen druckabhängige Stifte ihn aus dem Tempo, wie der Füller.
    druckSchaetzen: ohneDruck && s.druck,
    ...(spitz ? { anfang: spitz, ende: spitz } : {}),
  };
}

/**
 * So weit reicht die Tinte eines Strichs höchstens über die halbe Stärke hinaus (Rahmen der Kacheln): perfect-freehand
 * nimmt als Radius Stärke mal (0,5 + Verdünnung / 2) bei vollem Druck, die Feder wird mit vollem Druck um die Hälfte
 * ihres Druckanteils breiter.
 */
export function ueberstand(art: StrichArt, staerke: number, gefuehl?: Gefuehl): number {
  const s = stiftVon(art);
  if (s.form === 'bleistift') return 0;
  if (s.form === 'feder') return (staerke * federDruckAnteil(art, gefuehl)) / 4;
  return (staerke * freihandEinstellung(art, staerke, false, gefuehl).verduennung) / 2;
}

/**
 * Stufe 0 (fein), 1 (mittel) oder 2 (breit) des Lassos auf die Stufen einer Art: die erste, die mittlere oder die
 * letzte (bei drei Stufen genau diese).
 */
export function breiteZurStufe(art: StrichArt, stufe: number): number {
  const b = stiftVon(art).breiten;
  const i = Math.round((Math.max(0, Math.min(2, stufe)) * (b.length - 1)) / 2);
  return b[i];
}

/** Stufe (0 bis 2) des Lassos, die einer Breite am nächsten liegt. */
export function stufeZurBreite(art: StrichArt, px: number): number {
  let beste = 0;
  for (const stufe of [1, 2]) if (Math.abs(breiteZurStufe(art, stufe) - px) < Math.abs(breiteZurStufe(art, beste) - px)) beste = stufe;
  return beste;
}
