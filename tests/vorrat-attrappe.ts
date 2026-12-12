/**
 * Kleine Attrappe der Cache API im Arbeitsspeicher: nur, was Worker und Spiegel brauchen. Jede Antwort wird
 * beim Ablegen gelesen und beim Holen frisch gebaut, wie im Browser.
 */
interface Abgelegt {
  daten: ArrayBuffer;
  status: number;
  kopf: [string, string][];
}

export class CacheAttrappe {
  readonly eintraege = new Map<string, Abgelegt>();

  private schluessel(anfrage: RequestInfo | URL): string {
    return typeof anfrage === 'string' ? anfrage : anfrage instanceof URL ? anfrage.href : anfrage.url;
  }

  async match(anfrage: RequestInfo | URL): Promise<Response | undefined> {
    const e = this.eintraege.get(this.schluessel(anfrage));
    return e ? new Response(e.daten.slice(0), { status: e.status, headers: e.kopf }) : undefined;
  }

  async put(anfrage: RequestInfo | URL, antwort: Response): Promise<void> {
    this.eintraege.set(this.schluessel(anfrage), { daten: await antwort.arrayBuffer(), status: antwort.status, kopf: [...antwort.headers] });
  }

  async delete(anfrage: RequestInfo | URL): Promise<boolean> {
    return this.eintraege.delete(this.schluessel(anfrage));
  }

  async keys(): Promise<Request[]> {
    return [...this.eintraege.keys()].map((k) => new Request(k));
  }

  /** Als `Cache` für die geprüften Module. */
  get alsCache(): Cache {
    return this as unknown as Cache;
  }
}

/** Antwort, die so tut, als sei sie umgeleitet worden. */
export function umgeleitet(antwort: Response): Response {
  Object.defineProperty(antwort, 'redirected', { value: true });
  return antwort;
}
