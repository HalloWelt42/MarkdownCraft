/**
 * Übersetzt Ausnahmen der Browser-Dateischnittstellen in feste Fehlerarten.
 * Der rohe Text bleibt nur als `ursache` für Protokolle erhalten.
 */
import { schlecht, type Ergebnis, type FehlerArt, type RelPfad } from './schnittstelle';

/** Fehler, der innerhalb der Ablage geworfen und in `sicher` zum Ergebnis wird. */
export class AblageAusnahme extends Error {
  constructor(
    readonly art: FehlerArt,
    readonly pfad?: RelPfad,
  ) {
    super(art);
    this.name = 'AblageAusnahme';
  }
}

const NAMEN_ZU_ART: Record<string, FehlerArt> = {
  NotFoundError: 'nicht_gefunden',
  TypeMismatchError: 'existiert_schon',
  NotAllowedError: 'keine_berechtigung',
  SecurityError: 'keine_berechtigung',
  NoModificationAllowedError: 'keine_berechtigung',
  QuotaExceededError: 'ablage_voll',
  AbortError: 'abgebrochen',
  InvalidModificationError: 'existiert_schon',
};

export function fehlerArtVon(ausnahme: unknown): FehlerArt {
  if (ausnahme instanceof AblageAusnahme) return ausnahme.art;
  const name = (ausnahme as { name?: unknown } | null)?.name;
  return typeof name === 'string' ? (NAMEN_ZU_ART[name] ?? 'unbekannt') : 'unbekannt';
}

export function alsFehler<T = never>(ausnahme: unknown, pfad?: RelPfad): Ergebnis<T> {
  if (ausnahme instanceof AblageAusnahme) return schlecht<T>(ausnahme.art, ausnahme.pfad ?? pfad);
  return schlecht<T>(fehlerArtVon(ausnahme), pfad, ausnahmeText(ausnahme));
}

function ausnahmeText(ausnahme: unknown): string {
  if (ausnahme instanceof Error) return `${ausnahme.name}: ${ausnahme.message}`;
  return String(ausnahme);
}

/** Führt eine Dateioperation aus und fängt jede Ausnahme als Ergebnis ab. */
export async function sicher<T>(pfad: RelPfad | undefined, arbeit: () => Promise<T>): Promise<Ergebnis<T>> {
  try {
    return { ok: true, wert: await arbeit() };
  } catch (ausnahme) {
    return alsFehler<T>(ausnahme, pfad);
  }
}

/** Ist die Ausnahme ein "gibt es nicht"? (Datei fehlt oder ist von anderer Art.) */
export function istNichtGefunden(ausnahme: unknown): boolean {
  const name = (ausnahme as { name?: unknown } | null)?.name;
  return name === 'NotFoundError' || name === 'TypeMismatchError';
}
