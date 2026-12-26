/**
 * Rückgängig für die Angaben eines Kalenders: Ein Schritt kennt die Angaben vor und nach der Änderung. Beim
 * Zurücknehmen gilt nur, was dieser Schritt geändert hat, und nur dort, wo seitdem niemand weiter geändert hat: Hat ein
 * anderes Gerät denselben Eintrag inzwischen bearbeitet, bleibt dessen Stand stehen. Einträge zählen einzeln, damit ein
 * neuer Termin von woanders das Zurücknehmen nicht blockiert. Reine Logik.
 */
import type { KalenderAngaben } from './angaben';

/** Tiefer Vergleich für JSON-Werte; die Reihenfolge der Schlüssel zählt nicht. */
export function gleicheWerte(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => gleicheWerte(x, b[i]));
  const ka = Object.keys(a).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
  const kb = Object.keys(b).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => gleicheWerte((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** Felder, die je Schlüssel einzeln zählen. */
const SAMMLUNGEN = ['eintraege', 'fremd'] as const;

/**
 * Führt `aktuell` von `von` nach `nach` zurück, aber nur an den Stellen, die noch so stehen wie in `von`. Zurücknehmen:
 * `von` ist der Stand nach dem Schritt, `nach` der davor; Wiederholen umgekehrt.
 */
export function angabenZurueck(aktuell: KalenderAngaben, von: KalenderAngaben, nach: KalenderAngaben): KalenderAngaben {
  const ergebnis: Record<string, unknown> = { ...aktuell };
  for (const feld of new Set([...Object.keys(von), ...Object.keys(nach)])) {
    if (feld === 'fassung') continue;
    if ((SAMMLUNGEN as readonly string[]).includes(feld)) {
      const a = { ...(aktuell[feld as (typeof SAMMLUNGEN)[number]] as Record<string, unknown>) };
      const v = (von as unknown as Record<string, Record<string, unknown>>)[feld] ?? {};
      const n = (nach as unknown as Record<string, Record<string, unknown>>)[feld] ?? {};
      for (const id of new Set([...Object.keys(v), ...Object.keys(n)])) {
        if (gleicheWerte(v[id], n[id]) || !gleicheWerte(a[id], v[id])) continue;
        if (n[id] === undefined) delete a[id];
        else a[id] = n[id];
      }
      ergebnis[feld] = a;
      continue;
    }
    const v = (von as unknown as Record<string, unknown>)[feld];
    const n = (nach as unknown as Record<string, unknown>)[feld];
    if (!gleicheWerte(v, n) && gleicheWerte(ergebnis[feld], v)) ergebnis[feld] = n;
  }
  return ergebnis as unknown as KalenderAngaben;
}
