/**
 * Ablageordner einer Scanmappe (Stufe C; docs/FORMAT.md, Abschnitt Scanmappe): ein Ordner im Bereich, in den
 * ein Scanner oder ein anderes Gerät Dateien legt. Bilder und PDF darin werden zu Seiten, in der Reihenfolge ihrer
 * Namen. Hier stehen nur Daten und Regeln ohne Ablage; übernommen wird in `oberflaeche/scan/mappe.svelte.ts`.
 *
 * Übernommene Dateien wandern in den Unterordner `erledigt` (Name in `mappe.json`), so sieht man im Ordner, was noch
 * wartet, und zwei Geräte übernehmen eine Datei nie doppelt: Wer sie zuerst verschiebt, hat sie. Ohne Unterordner
 * bleiben die Dateien liegen, und `mappe.json` merkt sich ihre Namen.
 */
import type { Eintrag, RelPfad } from '../ablage/schnittstelle';
import { natuerlich, verbinden } from '../kern/pfade';

export const ABLAGE = {
  /**
   * Wie oft die offene Mappe in ihren Ablageordner sieht. Nicht jeder Speicher meldet neue Dateien in beliebigen
   * Ordnern (der Speicher im Browser erst, wenn das Fenster wieder vorn ist); ein Blick in einen Ordner kostet wenig.
   */
  abfrageMs: 5000,
  /** Eine Datei gilt als fertig geschrieben, wenn sie sich so lange nicht mehr geändert hat (von selbst übernehmen). */
  ruheMs: 2000,
  /** Auflösung, in der eine PDF-Seite zum Bild wird. */
  pdfDpi: 300,
  /** Längste Kante einer Seite aus einem PDF in Pixeln (große Pläne werden nicht riesig). */
  pdfLang: 4200,
  /** JPEG-Güte einer Seite aus einem PDF, 0 bis 1. */
  pdfGuete: 0.9,
} as const;

export interface AblageWahl {
  /** Ordner im Bereich, aus dem übernommen wird. */
  ordner: RelPfad;
  /** Neue Dateien übernehmen, sobald sie da sind (solange die Mappe offen ist). */
  automatisch: boolean;
  /** Unterordner für übernommene Dateien; null: Dateien bleiben liegen, `uebernommen` merkt sie sich. */
  erledigt: string | null;
  /** Schon übernommene Dateien, wenn sie liegen bleiben. */
  uebernommen: string[];
}

const BILD = /\.(jpe?g|png|webp|gif|bmp|tiff?|heic|heif|avif)$/i;
const PDF = /\.pdf$/i;

export type AblageArt = 'bild' | 'pdf';

/** Was eine Datei für die Mappe ist; null: nichts für sie (versteckte Dateien, Texte, halbe Übertragungen). */
export function ablageArt(name: string): AblageArt | null {
  if (name.startsWith('.') || name.startsWith('~')) return null;
  if (PDF.test(name)) return 'pdf';
  if (BILD.test(name)) return 'bild';
  return null;
}

/** Medientyp einer Bilddatei nach ihrer Endung (Dateien aus der Ablage kommen ohne Typ). */
export function bildTyp(name: string): string {
  const e = name.toLowerCase().replace(/^.*\./, '');
  if (e === 'jpg' || e === 'jpeg') return 'image/jpeg';
  if (e === 'tif') return 'image/tiff';
  return `image/${e}`;
}

const text = (w: unknown): w is string => typeof w === 'string' && w.trim() !== '';

/** Liest die Angabe `ablage` aus `mappe.json`; null, wenn sie fehlt oder keinen Ordner nennt. */
export function ablageLesen(roh: unknown): AblageWahl | null {
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return null;
  const o = roh as Record<string, unknown>;
  if (!text(o.ordner)) return null;
  const ordner = o.ordner.replace(/^\/+|\/+$/g, '');
  if (!ordner || ordner.split('/').some((t) => t === '..' || t === '.')) return null;
  const erledigt = text(o.erledigt) && !/[/\\]/.test(o.erledigt) ? o.erledigt.trim() : null;
  const uebernommen = Array.isArray(o.uebernommen) ? [...new Set(o.uebernommen.filter(text))] : [];
  return { ordner, automatisch: o.automatisch === true, erledigt, uebernommen };
}

/** Die Angabe `ablage` für `mappe.json`; `uebernommen` nur, solange Dateien liegen bleiben. */
export function ablageSchreiben(a: AblageWahl): Record<string, unknown> {
  return {
    ordner: a.ordner,
    automatisch: a.automatisch,
    erledigt: a.erledigt,
    ...(a.erledigt === null && a.uebernommen.length ? { uebernommen: a.uebernommen } : {}),
  };
}

/** Dateien im Ablageordner, die noch zu übernehmen sind, nach Namen sortiert (2 vor 10). */
export function wartendeDateien(eintraege: readonly Eintrag[], wahl: AblageWahl): Eintrag[] {
  const schon = new Set(wahl.erledigt === null ? wahl.uebernommen.map((n) => n.toLowerCase()) : []);
  return eintraege
    .filter((e) => e.art === 'datei' && ablageArt(e.name) && !schon.has(e.name.toLowerCase()) && (e.fassung?.groesse ?? 1) > 0)
    .sort((a, b) => natuerlich.compare(a.name, b.name));
}

/**
 * Was zwischen zwei Blicken in den Ordner gleich geblieben ist (Größe und Zeit): Diese Dateien schreibt kein Scanner
 * mehr. Ohne Fassung zählt eine Datei als fertig, die Ablage kennt dann keine Zeit.
 */
export function ruhende(vorher: readonly Eintrag[], nachher: readonly Eintrag[]): Eintrag[] {
  const alt = new Map(vorher.map((e) => [e.name, e]));
  return nachher.filter((e) => {
    const v = alt.get(e.name);
    if (!v) return false;
    if (!e.fassung || !v.fassung) return true;
    return v.fassung.groesse === e.fassung.groesse && v.fassung.geaendert === e.fassung.geaendert;
  });
}

/** Freier Name im Unterordner "Erledigt": der alte, sonst mit " (2)", " (3)" vor der Endung. */
export function erledigtPfad(ablage: RelPfad, erledigt: string, name: string, belegt: ReadonlySet<string>): RelPfad {
  const klein = new Set([...belegt].map((n) => n.toLowerCase()));
  const punkt = name.lastIndexOf('.');
  const stamm = punkt > 0 ? name.slice(0, punkt) : name;
  const endung = punkt > 0 ? name.slice(punkt) : '';
  let kandidat = name;
  for (let i = 2; klein.has(kandidat.toLowerCase()); i++) kandidat = `${stamm} (${i})${endung}`;
  return verbinden(verbinden(ablage, erledigt), kandidat);
}

/** Pixelmaße einer PDF-Seite (Maße in Punkt, 1/72 Zoll) in der Auflösung `ABLAGE.pdfDpi`, höchstens `ABLAGE.pdfLang`. */
export function pdfPixel(breitePt: number, hoehePt: number): { breite: number; hoehe: number } {
  const faktor = Math.min(ABLAGE.pdfDpi / 72, ABLAGE.pdfLang / Math.max(breitePt, hoehePt, 1));
  return { breite: Math.max(1, Math.round(breitePt * faktor)), hoehe: Math.max(1, Math.round(hoehePt * faktor)) };
}

/** Darf `ablage` der Ablageordner der Mappe `mappe` sein? Nicht die Mappe selbst und nichts in ihr. */
export function ablageErlaubt(mappe: RelPfad, ablage: RelPfad): boolean {
  const a = ablage.toLowerCase();
  const m = mappe.toLowerCase();
  return a !== m && !a.startsWith(`${m}/`);
}
