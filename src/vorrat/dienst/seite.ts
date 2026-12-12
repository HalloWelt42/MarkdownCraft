/**
 * Seitenaufrufe im Service Worker: erst das Netz, damit Anmeldung und neue Fassung wirken. Eine Umleitung
 * (Anmeldeseite des Proxys) und 401 gehen unverändert durch, ein 200 wird gezeigt, aber nie abgelegt. Bei Fehler,
 * abgelaufener Frist oder 5xx kommt die App (`index.html`) aus dem Vorrat.
 */

export interface SeitenWege {
  netz: () => Promise<Response>;
  /** `index.html` der aktiven (sonst der vorigen) Fassung. */
  ausVorrat: () => Promise<Response | undefined>;
  fristMs: number;
}

/** Soll statt dieser Antwort des Netzes die App aus dem Vorrat kommen? */
export function seiteErsetzen(antwort: Response): boolean {
  if (antwort.type === 'opaqueredirect') return false;
  return antwort.status >= 500;
}

export async function seiteAntworten(w: SeitenWege): Promise<Response> {
  const netz = w.netz().then(
    (antwort) => ({ antwort }),
    (fehler: unknown) => ({ fehler }),
  );
  let uhr: ReturnType<typeof setTimeout> | undefined;
  const frist = new Promise<'frist'>((ok) => (uhr = setTimeout(() => ok('frist'), w.fristMs)));
  const erstes = await Promise.race([netz, frist]);
  clearTimeout(uhr);
  if (erstes !== 'frist' && 'antwort' in erstes && !seiteErsetzen(erstes.antwort)) return erstes.antwort;
  const vorrat = await w.ausVorrat().catch(() => undefined);
  if (vorrat) return vorrat;
  // Ohne Vorrat bleibt nur das Netz, auch wenn es spät oder mit Fehler antwortet.
  const spaeter = erstes === 'frist' ? await netz : erstes;
  return 'antwort' in spaeter ? spaeter.antwort : Response.error();
}
