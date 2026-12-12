/**
 * Satzpaket als ein Stück Bytes: so geht ein Satzauftrag an die App (`src-tauri/src/pdf_satz.rs`) und an
 * den Sync-Dienst (`dienst/markdowncraft_sync/anbindungen/pdfsatz.py`). Alle drei Orte lesen dasselbe Format:
 *
 *   "KTSP" | Länge des Kopfes (u32, little-endian) | Kopf als JSON | Bytes der Dateien | Bytes der Schriften
 *
 * Der Kopf nennt die Normen, die Dateien mit Pfad und Länge und die Längen der Schriften, in der Reihenfolge der
 * Bytes. Die Antwort der App ist ein Byte Art (1 PDF, 0 Fehler) und dann PDF bzw. Fehler als JSON.
 */
import type { Norm } from './erzeuger';
import type { Satzlauf, Satzmeldung } from './satz';
import type { Satzdateien } from './satzpaket';

export const PAKET_KENNUNG = 'KTSP';
export const PAKET_FASSUNG = 1;

interface PaketKopf {
  fassung: number;
  normen: Norm[];
  dateien: { pfad: string; laenge: number }[];
  schriften: number[];
}

const UTF8 = new TextEncoder();

/** Baut das Paket aus den Dateien des Satzes, den Schriften (Bytes, TTF/OTF) und den Normen. */
export function paketBauen(dateien: Satzdateien, schriften: readonly Uint8Array[], normen: readonly Norm[]): Uint8Array {
  const teile = [...dateien].map(([pfad, inhalt]) => ({ pfad, daten: typeof inhalt === 'string' ? UTF8.encode(inhalt) : inhalt }));
  const kopf: PaketKopf = {
    fassung: PAKET_FASSUNG,
    normen: [...normen],
    dateien: teile.map((t) => ({ pfad: t.pfad, laenge: t.daten.length })),
    schriften: schriften.map((s) => s.length),
  };
  const kopfBytes = UTF8.encode(JSON.stringify(kopf));
  const gesamt = 8 + kopfBytes.length + teile.reduce((s, t) => s + t.daten.length, 0) + schriften.reduce((s, d) => s + d.length, 0);
  const paket = new Uint8Array(gesamt);
  paket.set(UTF8.encode(PAKET_KENNUNG), 0);
  new DataView(paket.buffer).setUint32(4, kopfBytes.length, true);
  paket.set(kopfBytes, 8);
  let zeiger = 8 + kopfBytes.length;
  for (const daten of [...teile.map((t) => t.daten), ...schriften]) {
    paket.set(daten, zeiger);
    zeiger += daten.length;
  }
  return paket;
}

function meldungenAus(roh: unknown): Satzmeldung[] {
  if (!Array.isArray(roh)) return [{ pfad: '', meldung: String(roh) }];
  return roh.map((f: { pfad?: unknown; meldung?: unknown }) => ({ pfad: String(f?.pfad ?? ''), meldung: String(f?.meldung ?? '') }));
}

/** Liest die Antwort der App: erstes Byte 1 heißt PDF, 0 heißt Fehler als JSON. */
export function satzlaufLesen(antwort: ArrayBuffer | Uint8Array | number[]): Satzlauf {
  const bytes = antwort instanceof Uint8Array ? antwort : antwort instanceof ArrayBuffer ? new Uint8Array(antwort) : Uint8Array.from(antwort);
  if (bytes[0] === 1) return { pdf: bytes.slice(1), fehler: [] };
  try {
    return { pdf: null, fehler: meldungenAus(JSON.parse(new TextDecoder().decode(bytes.subarray(1)))) };
  } catch {
    return { pdf: null, fehler: [{ pfad: '', meldung: 'unlesbare Antwort' }] };
  }
}

/** Fehler als JSON (`{ fehler: [...] }`), wie der Sync-Dienst sie meldet. */
export function satzFehlerAus(roh: unknown): Satzmeldung[] {
  return meldungenAus((roh as { fehler?: unknown } | null)?.fehler ?? []);
}
