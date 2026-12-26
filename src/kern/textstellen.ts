/** Textstellen aus BücherFreunde: was der Sync-Dienst je Markierung liefert. */

export interface Textstelle {
  id: number;
  text: string;
  buch: string;
  autor: string;
  /** "Seite 47", "62 %"; leer, wo die Stelle keine Zahl nennt. */
  ort: string;
  /** Adresse im Buch an dieser Stelle. */
  adresse: string;
  /** Farbe der Markierung als #rrggbb; null ohne brauchbare Angabe. */
  farbe: string | null;
  name: string;
  notiz: string;
}

export function textstelleAus(roh: unknown): Textstelle | null {
  const r = roh as Record<string, unknown> | null;
  if (!r || typeof r !== 'object' || typeof r.id !== 'number' || typeof r.adresse !== 'string' || !/^https?:\/\//i.test(r.adresse)) return null;
  const text = (wert: unknown) => (typeof wert === 'string' ? wert.trim() : '');
  if (!text(r.text)) return null;
  return {
    id: r.id, text: text(r.text), buch: text(r.buch), autor: text(r.autor), ort: text(r.ort), adresse: r.adresse,
    farbe: typeof r.farbe === 'string' && /^#[0-9a-f]{6}$/i.test(r.farbe) ? r.farbe : null, name: text(r.name), notiz: text(r.notiz),
  };
}

/** Womit der Link unter dem Zitat beschriftet ist: "Buch, Seite 47". */
export function quelleVon(t: Textstelle): string {
  return [t.buch, t.ort].filter(Boolean).join(', ') || t.adresse;
}
