/**
 * Kennwort zum Löschen eines Kalenders: Gespeichert wird nie das Kennwort, nur ein Fingerabdruck daraus
 * (PBKDF2 mit SHA-256 und zufälligem Salz, über WebCrypto). Prüfen leitet mit demselben Salz neu ab und vergleicht.
 */
import type { KennwortAbdruck } from './wahl';

/** Runden der Ableitung: spürbar langsam für Raten, auf dem iPad mini unter einer halben Sekunde. */
export const KENNWORT_RUNDEN = 210_000;
/** Kürzeste Länge eines neuen Kennworts. */
export const KENNWORT_MINDESTENS = 4;

function base64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function bytesAus(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

async function ableiten(kennwort: string, salz: Uint8Array, runden: number): Promise<Uint8Array> {
  const schluessel = await crypto.subtle.importKey('raw', new TextEncoder().encode(kennwort), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salz as BufferSource, iterations: runden }, schluessel, 256);
  return new Uint8Array(bits);
}

/** Fingerabdruck eines neuen Kennworts. */
export async function abdruckBilden(kennwort: string, runden = KENNWORT_RUNDEN): Promise<KennwortAbdruck> {
  const salz = crypto.getRandomValues(new Uint8Array(16));
  return { salz: base64(salz), abdruck: base64(await ableiten(kennwort, salz, runden)), runden };
}

/** Passt das Kennwort zum Fingerabdruck? Verglichen wird in fester Zeit. */
export async function kennwortPasst(kennwort: string, k: KennwortAbdruck): Promise<boolean> {
  const soll = bytesAus(k.abdruck);
  const ist = await ableiten(kennwort, bytesAus(k.salz), k.runden);
  if (ist.length !== soll.length) return false;
  let unterschied = 0;
  for (let i = 0; i < ist.length; i++) unterschied |= ist[i] ^ soll[i];
  return unterschied === 0;
}
