/**
 * Konfiguration der Auslieferung ohne Netz: `/markdowncraft-konfiguration.json` schreibt das Ausrollen erst nach
 * dem Bau, sie hat also keine Prüfsumme. Abgelegt wird sie nur, wenn der Inhalt stimmt: 200 ohne Umleitung, JSON, mit
 * gültiger Adresse des Sync-Dienstes. Ohne sie blieben Cloud und NAS ohne Netz unsichtbar, obwohl ihr Stand im
 * Gerät liegt.
 */
import { schnittstelleAus } from '../../ablage/anbindung-adresse';

/** Prüft eine Antwort; liefert den Text und die Adresse der Schnittstelle oder null. */
export async function konfigurationPruefen(antwort: Response, basis: string): Promise<{ text: string; schnittstelle: string } | null> {
  if (antwort.status !== 200 || antwort.redirected || antwort.type === 'opaqueredirect') return null;
  if (!(antwort.headers.get('Content-Type') ?? '').toLowerCase().includes('json')) return null;
  const text = await antwort.text();
  let roh: unknown;
  try {
    roh = JSON.parse(text);
  } catch {
    return null;
  }
  const schnittstelle = schnittstelleAus(roh, basis);
  return schnittstelle ? { text, schnittstelle } : null;
}

/** Adresse der Schnittstelle aus einer abgelegten Konfiguration. */
export async function schnittstelleAusAblage(antwort: Response | undefined, basis: string): Promise<string | undefined> {
  if (!antwort) return undefined;
  try {
    return schnittstelleAus(await antwort.json(), basis) ?? undefined;
  } catch {
    return undefined;
  }
}

export interface KonfigurationWege {
  netz: () => Promise<Response>;
  gemerkt: () => Promise<Response | undefined>;
  merken: (text: string) => Promise<void>;
  basis: string;
}

/** Erst das Netz; eine geprüfte Antwort wird gemerkt. Ohne Netz oder bei untauglicher Antwort der gemerkte Stand. */
export async function konfigurationAntworten(w: KonfigurationWege): Promise<Response> {
  let antwort: Response | null = null;
  try {
    antwort = await w.netz();
  } catch {
    /* ohne Netz */
  }
  if (antwort) {
    const geprueft = await konfigurationPruefen(antwort.clone(), w.basis);
    if (geprueft) {
      await w.merken(geprueft.text).catch(() => undefined);
      return antwort;
    }
    // Fehlt die Datei wirklich (404), gilt das: nur lokal. Andere Antworten (Anmeldung, Rückfallseite) zählen nicht.
    if (antwort.status === 404) return antwort;
  }
  const gemerkt = await w.gemerkt().catch(() => undefined);
  return gemerkt ?? antwort ?? Response.error();
}
