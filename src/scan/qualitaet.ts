/**
 * Qualität und Größe der Scanseiten: Stufen und einzelne Einstellungen, reine Daten. Das Umrechnen selbst
 * steht in `umrechnen.ts`.
 *
 * Die Auflösung gilt in Punkten je Zoll, gemessen an einer DIN-A4-Seite: Die lange Kante eines Bilds wird höchstens
 * so lang wie die lange Kante einer A4-Seite in dieser Auflösung. Vergrößert wird nie, ein kleineres Bild bleibt, wie
 * es ist.
 */

export const FARBEN = ['farbe', 'grau', 'sw'] as const;
export type Farbe = (typeof FARBEN)[number];

export const BILD_FORMATE = ['jpeg', 'webp', 'png'] as const;
export type BildFormat = (typeof BILD_FORMATE)[number];

export const MEDIENTYP: Record<BildFormat, string> = { jpeg: 'image/jpeg', webp: 'image/webp', png: 'image/png' };

/** Format eines Dateinamens nach seiner Endung; unbekannt gilt als JPEG. */
export function formatVonName(name: string): BildFormat {
  const klein = name.toLowerCase();
  if (klein.endsWith('.png')) return 'png';
  if (klein.endsWith('.webp')) return 'webp';
  return 'jpeg';
}

export interface QualitaetsWahl {
  farbe: Farbe;
  /** Punkte je Zoll bezogen auf DIN A4. */
  dpi: number;
  /** Qualität für JPEG und WebP, 30 bis 95; PNG ist verlustfrei. */
  qualitaet: number;
  format: BildFormat;
}

export const DPI_GRENZEN = { min: 100, max: 600, schritt: 50 } as const;
export const QUALITAET_GRENZEN = { min: 30, max: 95, schritt: 5 } as const;

export const STUFEN = ['ausgewogen', 'lesekopie', 'nurText'] as const;
export type Stufe = (typeof STUFEN)[number];

/** Vorgaben der Stufen. "Nur Text" ist schwarz auf weiß und verlustfrei, das hält Schrift scharf und klein. */
export const STUFE_WAHL: Record<Stufe, QualitaetsWahl> = {
  ausgewogen: { farbe: 'farbe', dpi: 200, qualitaet: 75, format: 'jpeg' },
  lesekopie: { farbe: 'grau', dpi: 150, qualitaet: 65, format: 'jpeg' },
  nurText: { farbe: 'sw', dpi: 200, qualitaet: 75, format: 'png' },
};

/** Stufe, deren Vorgabe genau dieser Wahl entspricht; sonst null ("eigene Einstellung"). */
export function stufeVon(w: QualitaetsWahl): Stufe | null {
  return STUFEN.find((s) => {
    const v = STUFE_WAHL[s];
    return v.farbe === w.farbe && v.dpi === w.dpi && v.format === w.format && (w.format === 'png' || v.qualitaet === w.qualitaet);
  }) ?? null;
}

const A4_LANG_ZOLL = 297 / 25.4;

/** Lange Kante in Pixeln für `dpi`, nie länger als das Bild. */
export function langeKante(dpi: number, bildLang: number): number {
  return Math.min(bildLang, Math.round(dpi * A4_LANG_ZOLL));
}

/** Zielmaß eines Bilds `breite` mal `hoehe` für `dpi`, Seitenverhältnis bleibt. */
export function zielMass(breite: number, hoehe: number, dpi: number): { breite: number; hoehe: number } {
  const lang = Math.max(breite, hoehe);
  const faktor = lang > 0 ? langeKante(dpi, lang) / lang : 1;
  return { breite: Math.max(1, Math.round(breite * faktor)), hoehe: Math.max(1, Math.round(hoehe * faktor)) };
}

/** Auflösung eines Bilds in dpi bezogen auf A4 (für die Anzeige "jetzt"). */
export function dpiVon(breite: number, hoehe: number): number {
  return Math.round(Math.max(breite, hoehe) / A4_LANG_ZOLL);
}

/**
 * Schwelle für Schwarzweiß nach Otsu: die Grauwertgrenze, die Schrift und Papier am klarsten trennt. `verteilung` hat
 * 256 Fächer (Anzahl Pixel je Grauwert).
 */
export function otsuSchwelle(verteilung: ArrayLike<number>): number {
  let gesamt = 0;
  let summe = 0;
  for (let i = 0; i < 256; i++) {
    gesamt += verteilung[i];
    summe += i * verteilung[i];
  }
  let hintergrund = 0;
  let summeHinten = 0;
  let beste = 0;
  let schwelle = 127;
  for (let i = 0; i < 256; i++) {
    hintergrund += verteilung[i];
    if (!hintergrund) continue;
    const vorne = gesamt - hintergrund;
    if (!vorne) break;
    summeHinten += i * verteilung[i];
    const mHinten = summeHinten / hintergrund;
    const mVorne = (summe - summeHinten) / vorne;
    const zwischen = hintergrund * vorne * (mHinten - mVorne) ** 2;
    if (zwischen > beste) {
      beste = zwischen;
      schwelle = i;
    }
  }
  return schwelle;
}

/** Grauwert eines Pixels (Rec. 601), ganzzahlig 0 bis 255. */
export function grauwert(r: number, g: number, b: number): number {
  return Math.round(0.299 * r + 0.587 * g + 0.114 * b);
}
