/**
 * Bilder in Bildarchiv fürs Malen: die eigene Sammlung zum Hineinlegen und alle anderen zum Herausholen.
 * Hier steht nur, was der Sync-Dienst antwortet (markdowncraft_sync/anbindungen/bildarchiv_sammlungen.py).
 */
export interface BilderSammlung {
  name: string;
  anzahl: number;
  /** Hierhin legt MarkdownCraft Bilder. */
  eigen: boolean;
}
export interface SammlungsBild {
  id: string;
  titel: string;
  breite: number | null;
  hoehe: number | null;
  /** Darf in ein anderes Bild; sonst nur zum Ansehen. */
  frei: boolean;
  /** SVG-Grafik: Sie ist in Bildarchiv ihre eigene Vorschau, eine verkleinerte Kopie gibt es nicht. */
  vektor: boolean;
}
export interface BilderSeite {
  bilder: SammlungsBild[];
  gesamt: number;
}
/** Wofür ein Bild geholt wird; fremde Bilder ohne Freigabe gibt es nur zum Ansehen. */
export type BildZweck = 'einsetzen' | 'ansehen';

const zahl = (w: unknown): number | null => (typeof w === 'number' && Number.isFinite(w) && w > 0 ? Math.round(w) : null);

export function sammlungenLesen(roh: unknown): BilderSammlung[] | null {
  if (!Array.isArray(roh)) return null;
  return roh.flatMap((s) => (s && typeof s.name === 'string' ? [{ name: s.name, anzahl: zahl(s.anzahl) ?? 0, eigen: s.eigen === true }] : []));
}
export function sammlungsBildLesen(roh: unknown): SammlungsBild | null {
  const r = roh as Record<string, unknown> | null;
  if (!r || typeof r !== 'object' || typeof r.id !== 'string') return null;
  return { id: r.id, titel: typeof r.titel === 'string' && r.titel ? r.titel : r.id, breite: zahl(r.breite), hoehe: zahl(r.hoehe), frei: r.frei === true, vektor: r.format === 'SVG' };
}
export function bilderSeiteLesen(roh: unknown): BilderSeite | null {
  const r = roh as { eintraege?: unknown; gesamt?: unknown } | null;
  if (!r || typeof r !== 'object' || !Array.isArray(r.eintraege)) return null;
  return { bilder: r.eintraege.map(sammlungsBildLesen).filter((b) => b !== null), gesamt: zahl(r.gesamt) ?? 0 };
}
