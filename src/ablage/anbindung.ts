/**
 * Anbindung an den Sync-Dienst: Die Auslieferung legt `/markdowncraft-konfiguration.json` neben die App,
 * etwa `{ "syncDienst": "https://markdowncraft.example.org" }`. Fehlt die Datei oder das Feld, gibt es keinen zentralen
 * Speicher und die App arbeitet nur lokal. Im Code steht keine Adresse.
 *
 * `syncDienst` ist die Adresse des Dienstes (absolut oder relativ zur App, "/" für denselben Ursprung);
 * die Schnittstelle liegt darunter unter `/api/v1`. Endet die Adresse schon auf `/api/v1`, bleibt sie, wie sie ist.
 *
 * Transportweg in der Desktop-App (docs/recherche/12-app-anmeldung.md): Die Webansicht spricht den Dienst nie unter
 * seiner Adresse an. Anfragen, Bilder, Ton und Einbettungen gehen über das eigene Schema `klartext-sync`, die
 * Rust-Seite reicht `/api/v1` an die Herkunft der eingestellten Adresse weiter und setzt den Geräteschlüssel aus dem
 * Schlüsselbund (`src-tauri/src/sync_weg.rs`, `zugang.rs`). Ereignisströme laufen über einen Kanal der App, weil das
 * Schema nur ganze Antworten liefert. Schreibende Anfragen tragen die Wegmarke dieses Starts. Jede Anfrage und jeder
 * Strom nennt die Herkunft des Dienstes, für den der Weg gebaut ist: Gilt in der App inzwischen eine andere
 * Adresse, weist die Rust-Seite sie ab, statt sie dorthin zu schicken.
 */
import { SseZerleger, type SseOeffner } from './sse';
import { KONFIGURATION_ADRESSE, SCHNITTSTELLE_PFAD, schnittstelleAus } from './anbindung-adresse';

export { KONFIGURATION_ADRESSE, SCHNITTSTELLE_PFAD, schnittstelleAus } from './anbindung-adresse';

export interface Anbindung {
  /** Vollständige Adresse der Schnittstelle ohne abschließenden Schrägstrich, etwa `https://markdowncraft.example.org/api/v1`. */
  schnittstelle: string;
  /** Weg der Anfragen aus dieser Oberfläche; ohne Angabe gehen sie direkt an `schnittstelle`. */
  weg?: AnbindungsWeg;
}

export interface AnbindungsWeg {
  /** Adresse, unter der fetch, Bilder, Ton und Einbettungen die Schnittstelle erreichen. */
  schnittstelle: string;
  /** Anfragen über diesen Weg; ohne Angabe fetch. */
  abrufen?: typeof fetch;
  /** Ereignisströme, wenn sie nicht über fetch oder EventSource gehen. */
  sse?: SseOeffner;
}

/** Der Weg, über den diese Oberfläche die Schnittstelle erreicht. */
export function wegVon(anbindung: Anbindung): AnbindungsWeg {
  return anbindung.weg ?? { schnittstelle: anbindung.schnittstelle };
}

export interface AnbindungOptionen {
  adresse?: string;
  abrufen?: typeof fetch;
  /** Grundlage für relative Adressen; Vorgabe ist die Adresse der App. */
  basis?: string;
}

/** Liest die Konfiguration; jeder Fehler (Datei fehlt, kein JSON, Feld fehlt) heißt: kein zentraler Speicher. */
export async function anbindungLaden(o: AnbindungOptionen = {}): Promise<Anbindung | null> {
  const abrufen = o.abrufen ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined);
  const basis = o.basis ?? (typeof location === 'undefined' ? undefined : location.href);
  if (!abrufen || !basis) return null;
  try {
    const antwort = await abrufen(new URL(o.adresse ?? KONFIGURATION_ADRESSE, basis).href, { cache: 'no-store' });
    if (!antwort.ok) return null;
    return anbindungAus(await antwort.json(), basis);
  } catch {
    return null;
  }
}

/** Prüft den Inhalt der Konfiguration und bildet die Adresse der Schnittstelle; in der App mit ihrem Weg. */
export function anbindungAus(roh: unknown, basis: string, app: AppKern | null = appKern()): Anbindung | null {
  const schnittstelle = schnittstelleAus(roh, basis);
  if (!schnittstelle) return null;
  return app ? { schnittstelle, weg: appWeg(app, new URL(schnittstelle).origin) } : { schnittstelle };
}

// ---------- Weg über die Desktop-App ----------

/** Schema der Rust-Seite (`sync_weg::SCHEMA`). */
export const APP_SCHEMA = 'klartext-sync';
/** Kopf mit der Wegmarke für schreibende Anfragen (`sync_weg::KOPF_MARKE`). */
export const APP_KOPF_MARKE = 'X-Klartext-Weg';
/** Kopf einer Antwort, die statt des Dienstes eine nötige Anmeldung meldet (`zugang::KOPF_ANMELDUNG`). */
export const APP_KOPF_ANMELDUNG = 'X-Klartext-Anmeldung';
/** Kopf jeder Anfrage mit der Herkunft des Dienstes, für den sie gedacht ist (`zugang::KOPF_ZIEL`). */
export const APP_KOPF_ZIEL = 'X-Klartext-Ziel';
/**
 * Kennungen im Feld `meldung`, mit denen die App selbst statt des Dienstes antwortet (`zugang.rs`, Art "abgebrochen").
 * Sie sind für Programme, nie für die Oberfläche: Dort steht ein Satz dafür.
 */
export const APP_KENNUNG = { keineVerbindung: 'keine_verbindung', anmeldungNoetig: 'anmeldung_noetig', anderesZiel: 'anderes_ziel' } as const;
/** Erkennt eine Kennung (statt eines Satzes) im Feld `meldung`, auch eine, die ein späterer Bau hinzufügt. */
export const IST_KENNUNG = /^[a-z][a-z0-9_]*$/;

/** Was der Weg von der App braucht; Tests setzen eine Attrappe ein. */
export interface AppKern {
  /** Adresse eines eigenen Schemas der App (Form je System, wie `convertFileSrc('', schema)`). */
  schemaAdresse(schema: string): string;
  aufrufen<T>(befehl: string, argumente?: Record<string, unknown>): Promise<T>;
  /** Kanal für Nachrichten der Rust-Seite (`tauri::ipc::Channel`), als Argument eines Aufrufs. */
  kanal<T>(empfangen: (nachricht: T) => void): Promise<unknown>;
  abrufen: typeof fetch;
}

interface TauriInnen {
  convertFileSrc?: (pfad: string, schema: string) => string;
}

/** Der echte Anschluss, nur in der App; Module von Tauri erst bei Bedarf (die Web-App braucht sie nie). */
export function appKern(umgebung: unknown = globalThis): AppKern | null {
  const innen = (umgebung as { __TAURI_INTERNALS__?: TauriInnen } | null)?.__TAURI_INTERNALS__;
  const umwandeln = innen?.convertFileSrc;
  if (typeof umwandeln !== 'function') return null;
  const kern = () => import('@tauri-apps/api/core');
  return {
    schemaAdresse: (schema) => umwandeln('', schema),
    aufrufen: async (befehl, argumente) => (await kern()).invoke(befehl, argumente),
    kanal: async (empfangen) => {
      const k = await kern();
      const kanal = new k.Channel<never>();
      kanal.onmessage = empfangen;
      return kanal;
    },
    abrufen: (...a) => fetch(...a),
  };
}

/** Stück eines Ereignisstroms der Rust-Seite (`zugang::SseStueck`). */
export type AppStromStueck = { art: 'offen' } | { art: 'daten'; text: string } | { art: 'ende' };

/**
 * Der Weg über das Schema der App zum Dienst mit der Herkunft `ziel`. Die Rust-Seite reicht nur an die eingestellte
 * Adresse weiter; jede Anfrage nennt darum ihr Ziel und geht nur hinaus, solange es gilt.
 */
export function appWeg(kern: AppKern, ziel: string): AnbindungsWeg {
  const basis = kern.schemaAdresse(APP_SCHEMA).replace(/\/+$/, '');
  let marke: Promise<string> | null = null;
  const markeHolen = (): Promise<string> =>
    (marke ??= kern.aufrufen<string>('sync_wegmarke').catch((fehler: unknown) => {
      marke = null;
      throw fehler;
    }));
  const abrufen: typeof fetch = async (eingabe, init = {}) => {
    const methode = (init.method ?? 'GET').toUpperCase();
    const kopf = new Headers(init.headers);
    kopf.set(APP_KOPF_ZIEL, ziel);
    if (methode === 'GET' || methode === 'HEAD') return kern.abrufen(eingabe, { ...init, headers: kopf });
    kopf.set(APP_KOPF_MARKE, await markeHolen());
    // Rümpfe als ArrayBuffer: So kommen sie bei eigenen Schemata der Webansicht sicher mit.
    const rumpf = init.body instanceof Blob ? await init.body.arrayBuffer() : init.body;
    return kern.abrufen(eingabe, { ...init, headers: kopf, body: rumpf });
  };
  return { schnittstelle: `${basis}${SCHNITTSTELLE_PFAD}`, abrufen, sse: sseUeberApp(kern, basis, ziel) };
}

/**
 * Ereignisströme über einen Kanal der App (`sync_ereignisse_oeffnen`) für den Dienst mit der Herkunft `ziel`. Wie die
 * anderen Wege meldet er nur `fehler` und schließt; Wiederverbinden mit `seit` regelt der Aufrufer.
 */
export function sseUeberApp(kern: AppKern, basis: string, ziel: string): SseOeffner {
  return (adresse, r) => {
    let geschlossen = false;
    let id: number | null = null;
    const schliessenBeiRust = () => {
      if (id !== null) void kern.aufrufen('sync_ereignisse_schliessen', { id }).catch(() => undefined);
      id = null;
    };
    const beenden = () => {
      if (geschlossen) return;
      geschlossen = true;
      schliessenBeiRust();
      r.fehler();
    };
    const zerleger = new SseZerleger((n) => {
      if (!geschlossen) r.nachricht(n);
    });
    void (async () => {
      if (!adresse.startsWith(`${basis}${SCHNITTSTELLE_PFAD}`)) return beenden();
      try {
        const kanal = await kern.kanal<AppStromStueck>((stueck) => {
          if (geschlossen) return;
          if (stueck.art === 'offen') r.offen();
          else if (stueck.art === 'daten') zerleger.einspeisen(stueck.text);
          else {
            id = null;
            beenden();
          }
        });
        if (geschlossen) return;
        id = await kern.aufrufen<number>('sync_ereignisse_oeffnen', { pfad: adresse.slice(basis.length), ziel, kanal });
        if (geschlossen) schliessenBeiRust();
      } catch {
        beenden();
      }
    })();
    return {
      schliessen() {
        if (geschlossen) return;
        geschlossen = true;
        schliessenBeiRust();
      },
    };
  };
}
