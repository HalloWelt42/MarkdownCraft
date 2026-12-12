/**
 * Automatisch speichern: eine Vorgabe für alle Speicher und je Speicherort eine Abweichung (Cloud, NAS,
 * im Browser, Ordner auf dem Gerät, in der App). Aus heißt: gespeichert wird nur auf Wunsch (Mod+S, Taste), beim
 * Verlassen fragt die Hülle nach. Ein neues Dokument ohne Ort sichert immer sofort, damit nichts verloren geht.
 *
 * Reine Regeln ohne Zustand; die geltende Einstellung steht in `einstellungen.autoSpeichern`.
 */
import type { SpeicherOrt } from '../ablage/speicherort';

export interface AutoSpeichernRegel {
  an: boolean;
  /** Wartezeit nach der letzten Eingabe in Millisekunden. */
  nachMs: number;
}

export interface AutoSpeichern {
  vorgabe: AutoSpeichernRegel;
  /** Abweichungen je Speicherort; fehlende Felder gelten wie die Vorgabe. */
  abweichungen: Record<string, Partial<AutoSpeichernRegel>>;
}

/** Wählbare Wartezeiten in Millisekunden. */
export const WARTEZEITEN_MS = [300, 800, 1500, 3000, 5000, 10_000] as const;

export const NACH_MS_GRENZEN = { min: 100, max: 60_000 } as const;

export function autoSpeichernVorgabe(): AutoSpeichern {
  return { vorgabe: { an: true, nachMs: 800 }, abweichungen: {} };
}

/** Die Regel, die an diesem Ort gilt; ohne Ort die Vorgabe. */
export function regelFuer(einstellung: AutoSpeichern, ort: SpeicherOrt | undefined): AutoSpeichernRegel {
  const abweichung = ort ? einstellung.abweichungen[ort] : undefined;
  return { ...einstellung.vorgabe, ...abweichung };
}

/** Ein neues Dokument ohne Ort sichert immer, mit der Wartezeit der Vorgabe. */
export function regelOhneOrt(einstellung: AutoSpeichern): AutoSpeichernRegel {
  return { an: true, nachMs: einstellung.vorgabe.nachMs };
}

/** Setzt die Abweichung eines Orts; null heißt: wie die Vorgabe. */
export function abweichungSetzen(einstellung: AutoSpeichern, ort: SpeicherOrt, regel: Partial<AutoSpeichernRegel> | null): void {
  if (regel === null || Object.keys(regel).length === 0) {
    delete einstellung.abweichungen[ort];
    return;
  }
  einstellung.abweichungen[ort] = { ...regel };
}

function nachMsPruefen(wert: unknown): number | undefined {
  if (typeof wert !== 'number' || !Number.isFinite(wert)) return undefined;
  return Math.min(NACH_MS_GRENZEN.max, Math.max(NACH_MS_GRENZEN.min, Math.round(wert)));
}

function regelLesen(roh: unknown): Partial<AutoSpeichernRegel> {
  if (!roh || typeof roh !== 'object') return {};
  const r = roh as Record<string, unknown>;
  const regel: Partial<AutoSpeichernRegel> = {};
  if (typeof r.an === 'boolean') regel.an = r.an;
  const nachMs = nachMsPruefen(r.nachMs);
  if (nachMs !== undefined) regel.nachMs = nachMs;
  return regel;
}

/**
 * Liest eine gespeicherte Einstellung; Unbekanntes und Ungültiges fällt auf die Vorgabe zurück. `altNachMs` übernimmt
 * die frühere Einstellung "Automatisch speichern nach" (vor) als Wartezeit der Vorgabe.
 */
export function autoSpeichernLesen(roh: unknown, altNachMs?: unknown): AutoSpeichern {
  const ergebnis = autoSpeichernVorgabe();
  const alt = nachMsPruefen(altNachMs);
  if (alt !== undefined) ergebnis.vorgabe.nachMs = alt;
  if (!roh || typeof roh !== 'object') return ergebnis;
  const r = roh as Record<string, unknown>;
  ergebnis.vorgabe = { ...ergebnis.vorgabe, ...regelLesen(r.vorgabe) };
  if (r.abweichungen && typeof r.abweichungen === 'object') {
    for (const [ort, wert] of Object.entries(r.abweichungen as Record<string, unknown>)) {
      const regel = regelLesen(wert);
      if (Object.keys(regel).length > 0) ergebnis.abweichungen[ort] = regel;
    }
  }
  return ergebnis;
}
