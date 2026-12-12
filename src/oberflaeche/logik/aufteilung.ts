/**
 * Aufteilung der Arbeitsfläche je Fenstergröße: ob Seitenleiste, Gliederung und Kommentare neben dem
 * Text stehen oder ihn überlagern und wie viel der Seitenkopf zeigt. Reine Rechnung in rem: größere Schrift
 * schaltet früher auf Überlagerung, damit der Text nie zu schmal wird und nichts abgeschnitten wird.
 *
 * Bei 17 px Grundschrift ergibt das: iPhone hoch (390 px) Leiste und Gliederung überlagert, Kopf schlank;
 * iPad hoch (820 px) Leiste und Gliederung überlagert; iPad quer (1180 px) Leiste fest, Gliederung
 * überlagert; ab etwa 1300 px beides fest.
 *
 * Die Kommentarspalte steht fest, wenn neben der festen Leiste noch Platz für sie und den Text bleibt. Reicht der Platz
 * dann nur noch für eine Spalte rechts, haben offene Kommentare Vorrang und die Gliederung überlagert.
 */

/** Stehen Seitenleiste oder Gliederung neben dem Text oder schweben sie darüber? */
export type Platz = 'fest' | 'ueberlagert';

/** voll: Ansicht mit Beschriftung; knapp: nur Symbole; schlank: Ansicht im Seitenmenü, Pfad nur letztes Glied. */
export type KopfArt = 'voll' | 'knapp' | 'schlank';

export interface Aufteilung {
  leiste: Platz;
  gliederung: Platz;
  kopf: KopfArt;
  kommentare: Platz;
}

export interface Messung {
  /** Sichtbare Breite des Fensters in CSS-Pixeln. */
  breitePx: number;
  /** Grundschrift in Pixeln (1 rem). */
  remPx: number;
  /** Eingestellte Breite der Seitenleiste in rem. */
  leisteRem: number;
  /** Die feste Leiste ist eingeblendet (zählt nur, wenn sie fest stehen darf). */
  leisteOffen: boolean;
  /** Die feste Kommentarspalte ist eingeblendet und die Seite hat Kommentare. */
  kommentareOffen?: boolean;
}

export const AUFTEILUNG = {
  /** Mindestbreite des Textbereichs in rem, bevor eine Leiste ihn überlagert. */
  inhaltMinRem: 40,
  /** Breite der Gliederung in rem (Gliederung.svelte). */
  gliederungRem: 17,
  /** Breite der Kommentarspalte in rem (Kommentarspalte.svelte). */
  kommentareRem: 17,
  /** Ab dieser Kopfbreite in rem stehen die Ansichten mit Beschriftung. */
  kopfVollAbRem: 50,
  /** Unter dieser Kopfbreite in rem wird der Kopf schlank. */
  kopfSchlankUnterRem: 30,
} as const;

export function aufteilungBerechnen(m: Messung): Aufteilung {
  const breite = m.breitePx / m.remPx;
  const leiste: Platz = breite - m.leisteRem >= AUFTEILUNG.inhaltMinRem ? 'fest' : 'ueberlagert';
  const haupt = leiste === 'fest' && m.leisteOffen ? breite - m.leisteRem : breite;
  const kommentare: Platz = haupt - AUFTEILUNG.kommentareRem >= AUFTEILUNG.inhaltMinRem ? 'fest' : 'ueberlagert';
  const rechts = kommentare === 'fest' && m.kommentareOffen ? haupt - AUFTEILUNG.kommentareRem : haupt;
  const gliederung: Platz = rechts - AUFTEILUNG.gliederungRem >= AUFTEILUNG.inhaltMinRem ? 'fest' : 'ueberlagert';
  const kopf: KopfArt = haupt >= AUFTEILUNG.kopfVollAbRem ? 'voll' : haupt >= AUFTEILUNG.kopfSchlankUnterRem ? 'knapp' : 'schlank';
  return { leiste, gliederung, kopf, kommentare };
}

/**
 * Größte Leistenbreite in rem, bei der die Leiste noch fest neben dem Text steht. Ziehen am Rand hält
 * sich daran, sonst würde die Leiste mitten im Ziehen zur Überlagerung.
 */
export function leisteHoechstens(breitePx: number, remPx: number): number {
  return breitePx / remPx - AUFTEILUNG.inhaltMinRem;
}

export interface SichtbarerBereich {
  /** Höhe des sichtbaren Bereichs in CSS-Pixeln (ohne Bildschirmtastatur). */
  hoehe: number;
  /** Höhe der Bildschirmtastatur (0, wenn keine offen ist). */
  tastatur: number;
}

/**
 * Sichtbarer Bereich aus Fensterhöhe und Visual Viewport. Nur ohne Zoom (Maßstab 1) zählt eine kleinere
 * sichtbare Höhe als Tastatur; beim Zoomen bleibt alles, wie es ist, damit Zoomen nicht gestört wird.
 */
export function sichtbarerBereich(fensterHoehe: number, ansicht: { height: number; scale: number } | null): SichtbarerBereich {
  if (!ansicht || Math.abs(ansicht.scale - 1) > 0.01) return { hoehe: fensterHoehe, tastatur: 0 };
  const hoehe = Math.min(fensterHoehe, Math.round(ansicht.height));
  return { hoehe, tastatur: fensterHoehe - hoehe };
}
