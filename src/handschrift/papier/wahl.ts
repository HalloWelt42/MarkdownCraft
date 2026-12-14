/**
 * Was die Papierwahl dauerhaft merkt: Favoriten, das Papier neuer Seiten und eigene Vorlagen. Reine Daten
 * mit Prüfung beim Lesen; gespeichert wird in den Einstellungen.
 */
import { FAVORITEN_VORGABE, STUFEN, VORLAGEN } from './katalog';
import { PAPIER_VORGABE, gleichesPapier, papierAusDatei, papierNormal, type Papier } from './papier';

/** Eine Vorlage mit eigenen Werten, die der Nutzer gesichert hat. Ein Blatt trägt ihr Papier, nicht ihre Kennung. */
export interface EigeneVorlage {
  id: string;
  name: string;
  papier: Papier;
}

export interface Papierwahl {
  /** Kennungen von Vorlagen oder eigenen Vorlagen, in der Reihenfolge, in der sie Favorit wurden. */
  favoriten: string[];
  /** Papier für neue Blätter und Hefte. */
  neue: Papier;
  eigene: EigeneVorlage[];
}

export const PAPIERWAHL_VORGABE: Papierwahl = { favoriten: [...FAVORITEN_VORGABE], neue: PAPIER_VORGABE, eigene: [] };

/** Höchstens so viele eigene Vorlagen; eine Einstellung ist kein Archiv. */
export const EIGENE_HOECHSTENS = 60;

function eigeneLesen(roh: unknown): EigeneVorlage[] {
  if (!Array.isArray(roh)) return [];
  const gesehen = new Set<string>();
  const aus: EigeneVorlage[] = [];
  for (const e of roh.slice(0, EIGENE_HOECHSTENS)) {
    if (!e || typeof e !== 'object') continue;
    const { id, name, papier } = e as Record<string, unknown>;
    if (typeof id !== 'string' || !id || gesehen.has(id) || typeof name !== 'string') continue;
    gesehen.add(id);
    aus.push({ id, name: name.slice(0, 120), papier: papierAusDatei(papier) });
  }
  return aus;
}

/** Gespeicherte Wahl über den Vorgaben; Unbekanntes fällt weg, Favoriten ohne Vorlage auch. */
export function papierwahlLesen(roh: unknown): Papierwahl {
  const g = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>;
  const eigene = eigeneLesen(g.eigene);
  const bekannt = new Set([...VORLAGEN.map((v) => v.id), ...eigene.map((e) => e.id)]);
  const favoriten = Array.isArray(g.favoriten)
    ? [...new Set(g.favoriten.filter((f): f is string => typeof f === 'string' && bekannt.has(f)))]
    : [...PAPIERWAHL_VORGABE.favoriten];
  const neue = g.neue ? papierAusDatei(g.neue) : papierNormal(PAPIER_VORGABE);
  return { favoriten, neue, eigene };
}

/** Eine Stufe des Katalogs mit den Kennungen, die sie zeigt. */
export interface KatalogStufe {
  id: 'favoriten' | 'oft' | 'weitere' | 'speziell' | 'eigene';
  ids: string[];
}

/**
 * Stufen des Katalogs: Favoriten oben, dann die Stufen nach Gebrauch, dann die eigenen Vorlagen. Jede
 * Vorlage bleibt in ihrer Stufe, auch als Favorit: Ein Stern verschiebt nichts, er stellt die Vorlage zusätzlich oben
 * hin. `passt` filtert nach der Suche; die Favoriten erscheinen ohne Suche auch leer (mit Hinweis), andere leere Stufen
 * fallen weg.
 */
export function katalogStufen(wahl: Pick<Papierwahl, 'favoriten' | 'eigene'>, passt: (id: string) => boolean, sucht: boolean): KatalogStufe[] {
  const bekannt = (id: string) => VORLAGEN.some((v) => v.id === id) || wahl.eigene.some((e) => e.id === id);
  const stufen: KatalogStufe[] = [
    { id: 'favoriten', ids: wahl.favoriten.filter((id) => bekannt(id) && passt(id)) },
    ...STUFEN.map((s) => ({ id: s.id, ids: s.vorlagen.filter(passt) })),
    { id: 'eigene', ids: wahl.eigene.map((e) => e.id).filter(passt) },
  ];
  return stufen.filter((s) => s.ids.length || (s.id === 'favoriten' && !sucht));
}

/**
 * Die eigene Vorlage, die ein Blatt trägt: gleiche Grundlage und Werte. Sorte und Oberfläche gehören nicht
 * zur eigenen Vorlage, sie gelten für alle; ohne Treffer ist die Grundlage des Blatts gewählt.
 */
export function eigeneVonPapier(eigene: readonly EigeneVorlage[], papier: Papier): EigeneVorlage | undefined {
  return eigene.find((e) => gleichesPapier({ ...e.papier, sorte: papier.sorte, struktur: papier.struktur }, papier));
}
