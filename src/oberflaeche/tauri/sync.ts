/**
 * Anzeige der Karte "Cloud" (`CloudKarte.svelte`): Lampe der Verbindung, Ergebnis einer Prüfung unter
 * "Erweitert" und der Code aus der Cloud. Reine Funktionen, damit Karte und Tests dieselbe Regel nutzen.
 */
import type { AnbindungLampe, DienstZustand } from '../../kern/anbindungen.svelte';
import type { ZugangStand } from './zugang.svelte';

/** Wer unter einer Adresse antwortet (`konfiguration::PruefArt`). */
export type PruefArt = 'sync_dienst' | 'verbinden' | 'cloud' | 'fremd' | 'nicht_erreichbar';

/** Antwort von `sync_dienst_pruefen` (`konfiguration.rs`). */
export interface SyncPruefung {
  art: PruefArt;
}

/** Welche Adresse geprüft wird: die des Sync-Dienstes oder die der Cloud. */
export type AdressFeld = 'syncDienst' | 'cloud';

/**
 * Bewertung einer Prüfung für ein Feld: passt (grün), passt mit ausstehender Verbindung (gelb), falscher Dienst (das
 * andere Feld gehört hierher), fremd oder nicht erreichbar (rot).
 */
export type PruefBefund = 'passt' | 'verbinden' | 'vertauscht' | 'fremd' | 'nicht';

export function pruefBefund(feld: AdressFeld, art: PruefArt): PruefBefund {
  if (art === 'nicht_erreichbar') return 'nicht';
  if (art === 'fremd') return 'fremd';
  if (feld === 'cloud') return art === 'cloud' ? 'passt' : 'vertauscht';
  if (art === 'cloud') return 'vertauscht';
  return art === 'sync_dienst' ? 'passt' : 'verbinden';
}

export function befundLampe(b: PruefBefund): AnbindungLampe {
  return b === 'passt' ? 'gruen' : b === 'verbinden' ? 'gelb' : 'rot';
}

/** Zustand der Karte im Kopf: verbunden, verbunden aber Dienst weg, neu verbinden, nicht verbunden. */
export type KartenZustand = 'verbunden' | 'getrennt' | 'neu' | 'aus';

export function kartenZustand(stand: ZugangStand | null, dienst: DienstZustand): KartenZustand {
  if (stand?.konto) return dienst === 'getrennt' ? 'getrennt' : 'verbunden';
  return stand?.ungueltig ? 'neu' : 'aus';
}

export function kartenLampe(z: KartenZustand): AnbindungLampe {
  return z === 'verbunden' ? 'gruen' : z === 'getrennt' ? 'rot' : z === 'neu' ? 'gelb' : 'grau';
}

/** Länge eines Codes der Cloud (`CODE_LAENGE` in ihrem `module/geraete/dienst.py`). */
export const KOPPEL_CODE_LAENGE = 8;

/** Code wie getippt oder angezeigt ("abcd efgh", "ABCD-EFGH") in der Form der Cloud. */
export function codeNormal(text: string): string {
  return text.replace(/[^0-9a-z]/gi, '').toUpperCase();
}

export function codeVollstaendig(text: string): boolean {
  return codeNormal(text).length === KOPPEL_CODE_LAENGE;
}

/** Herkunft (`schema://rechner[:port]`) einer Adresse; ohne oder bei unvollständiger Adresse undefined. */
export function herkunftVon(adresse: string | undefined): string | undefined {
  if (!adresse) return undefined;
  try {
    const url = new URL(adresse.trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.origin : undefined;
  } catch {
    return undefined;
  }
}
