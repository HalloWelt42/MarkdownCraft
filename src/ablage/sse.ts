/**
 * Server-Sent Events für die Ablage "zentral": ein Zerleger nach der HTML-Vorgabe und zwei Wege, einen Strom zu
 * öffnen (EventSource im Browser, sonst ein fetch-Strom, etwa in Tests). Wiederverbinden regelt der Aufrufer,
 * damit er jedes Mal den aktuellen Stand (`seit`) mitgeben kann; beide Wege melden deshalb nur `fehler` und schließen.
 */

export interface SseNachricht {
  /** Name des Ereignisses; ohne Namen `message`. */
  ereignis: string;
  daten: string;
  id?: string;
}

export interface SseRueckrufe {
  offen(): void;
  nachricht(n: SseNachricht): void;
  /** Verbindung verloren oder nicht zustande gekommen; der Strom ist danach geschlossen. */
  fehler(): void;
}

export interface SseVerbindung {
  schliessen(): void;
}

export type SseOeffner = (adresse: string, rueckrufe: SseRueckrufe) => SseVerbindung;

/** Zerlegt einen Textstrom in Nachrichten (Zeilenenden LF, CRLF oder CR; Kommentare mit ":"). */
export class SseZerleger {
  private puffer = '';
  private daten: string[] = [];
  private ereignis = '';
  private id: string | undefined;

  constructor(private readonly ausgabe: (n: SseNachricht) => void) {}

  einspeisen(stueck: string): void {
    this.puffer += stueck;
    for (;;) {
      const ende = this.puffer.search(/[\r\n]/);
      if (ende < 0) return;
      // Ein CR am Ende des Puffers kann zu einem CRLF gehören: auf das nächste Stück warten.
      if (this.puffer[ende] === '\r' && ende === this.puffer.length - 1) return;
      const zeile = this.puffer.slice(0, ende);
      const laenge = this.puffer.startsWith('\r\n', ende) ? 2 : 1;
      this.puffer = this.puffer.slice(ende + laenge);
      this.zeile(zeile);
    }
  }

  private zeile(zeile: string): void {
    if (zeile === '') return this.ausliefern();
    if (zeile.startsWith(':')) return;
    const trenner = zeile.indexOf(':');
    const feld = trenner < 0 ? zeile : zeile.slice(0, trenner);
    let wert = trenner < 0 ? '' : zeile.slice(trenner + 1);
    if (wert.startsWith(' ')) wert = wert.slice(1);
    if (feld === 'data') this.daten.push(wert);
    else if (feld === 'event') this.ereignis = wert;
    else if (feld === 'id' && !wert.includes('\0')) this.id = wert;
  }

  private ausliefern(): void {
    if (this.daten.length > 0) this.ausgabe({ ereignis: this.ereignis || 'message', daten: this.daten.join('\n'), id: this.id });
    this.daten = [];
    this.ereignis = '';
  }
}

/** Strom über fetch (ohne EventSource, etwa in Tests und Umgebungen ohne Browser). */
export function sseUeberFetch(abrufen: typeof fetch): SseOeffner {
  return (adresse, r) => {
    const abbruch = new AbortController();
    let geschlossen = false;
    const beenden = () => {
      if (geschlossen) return;
      geschlossen = true;
      abbruch.abort();
      r.fehler();
    };
    void (async () => {
      try {
        const antwort = await abrufen(adresse, { headers: { Accept: 'text/event-stream' }, cache: 'no-store', signal: abbruch.signal });
        if (!antwort.ok || !antwort.body) return beenden();
        r.offen();
        const zerleger = new SseZerleger((n) => {
          if (!geschlossen) r.nachricht(n);
        });
        const leser = antwort.body.getReader();
        const dekodierer = new TextDecoder();
        while (!geschlossen) {
          const { done, value } = await leser.read();
          if (done) break;
          zerleger.einspeisen(dekodierer.decode(value, { stream: true }));
        }
      } catch {
        /* Abbruch oder Netzfehler: unten als Fehler gemeldet, sofern nicht selbst geschlossen */
      }
      beenden();
    })();
    return {
      schliessen() {
        geschlossen = true;
        abbruch.abort();
      },
    };
  };
}

type EventSourceBauer = new (adresse: string) => EventSource;

/** Strom über EventSource; das eigene Wiederverbinden des Browsers wird abgeschaltet (der Aufrufer verbindet mit `seit`). */
export function sseUeberEventSource(Bauer: EventSourceBauer, benannte: readonly string[]): SseOeffner {
  return (adresse, r) => {
    const quelle = new Bauer(adresse);
    let geschlossen = false;
    const weiter = (ereignis: string) => (e: Event) => {
      if (geschlossen) return;
      const m = e as MessageEvent<string>;
      r.nachricht({ ereignis, daten: m.data, id: m.lastEventId || undefined });
    };
    quelle.onopen = () => {
      if (!geschlossen) r.offen();
    };
    quelle.onmessage = weiter('message');
    for (const name of benannte) quelle.addEventListener(name, weiter(name));
    quelle.onerror = () => {
      if (geschlossen) return;
      geschlossen = true;
      quelle.close();
      r.fehler();
    };
    return {
      schliessen() {
        geschlossen = true;
        quelle.close();
      },
    };
  };
}

/** EventSource, wo vorhanden, sonst fetch-Strom. */
export function sseOeffnerWaehlen(abrufen: typeof fetch, benannte: readonly string[]): SseOeffner {
  const Bauer = (globalThis as { EventSource?: EventSourceBauer }).EventSource;
  return Bauer ? sseUeberEventSource(Bauer, benannte) : sseUeberFetch(abrufen);
}
