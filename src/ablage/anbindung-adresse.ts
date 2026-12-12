/**
 * Adresse der Schnittstelle aus der Konfiguration der Auslieferung (`/markdowncraft-konfiguration.json`), ohne jede
 * Abhängigkeit: Die App liest sie beim Start (`anbindung.ts`), der Service Worker erkennt an ihr die
 * Anfragen, deren Dateien er für die Zeit ohne Netz spiegelt.
 */

export const KONFIGURATION_ADRESSE = '/markdowncraft-konfiguration.json';
export const SCHNITTSTELLE_PFAD = '/api/v1';

/**
 * `syncDienst` der Konfiguration als vollständige Adresse der Schnittstelle (absolut oder relativ zu `basis`, "/" für
 * denselben Ursprung); null, wenn das Feld fehlt oder keine http(s)-Adresse ist.
 */
export function schnittstelleAus(roh: unknown, basis: string): string | null {
  const wert = (roh as { syncDienst?: unknown } | null)?.syncDienst;
  if (typeof wert !== 'string' || wert.trim() === '') return null;
  let adresse: URL;
  try {
    adresse = new URL(wert.trim(), basis);
  } catch {
    return null;
  }
  if (adresse.protocol !== 'https:' && adresse.protocol !== 'http:') return null;
  adresse.search = '';
  adresse.hash = '';
  const ohneSchraegstrich = adresse.href.replace(/\/+$/, '');
  return ohneSchraegstrich.endsWith(SCHNITTSTELLE_PFAD) ? ohneSchraegstrich : `${ohneSchraegstrich}${SCHNITTSTELLE_PFAD}`;
}
