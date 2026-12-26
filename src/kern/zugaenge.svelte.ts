/**
 * Zugang für andere Programme: Schlüssel mit Rechten und Bereichsgrenzen, verwaltet im Sync-Dienst unter
 * `/api/v1/zugaenge`. Der Wert eines neuen Schlüssels steht nur in der Antwort auf das Anlegen; `anlegen` gibt ihn
 * zurück, gemerkt wird er hier nie. Programme erreichen den Dienst unter `<Schnittstelle>/programme` (HTTP) und
 * `<Schnittstelle>/mcp` (MCP), mit dem Schlüssel im Header `Authorization: Bearer kt_...` (docs/SYNC.md).
 */
import { wegVon, type Anbindung } from '../ablage/anbindung';
import { anbindungHolen } from '../ablage/index';
import { ANBINDUNG_TEXTE } from '../texte/kern';
import { sprache } from '../sprachen/sprachen';

const T = ANBINDUNG_TEXTE.zugang;

export type Recht = 'lesen' | 'suchen' | 'schreiben' | 'kommentieren' | 'anhaenge';
export const RECHTE: readonly Recht[] = ['lesen', 'suchen', 'schreiben', 'kommentieren', 'anhaenge'];
/** So schickt ein Programm seinen Schlüssel, wie es die Karte beim neuen Schlüssel zeigt. */
export const SCHLUESSEL_KOPF = 'Authorization: Bearer kt_...';
/** So viele Zugriffe zeigt die Karte. */
export const PROTOKOLL_ANZAHL = 20;
/** Abschnitt der Hilfe zur Karte (tests/hilfe-logik.test.ts prüft, dass es ihn gibt). */
export const ZUGANG_HILFE = { datei: 'arbeitsbereiche', anker: 'zugang' } as const;

export interface Schluessel {
  id: string;
  name: string;
  /** Anfang des Werts zum Wiedererkennen, etwa `kt_Ab3x`. */
  anfang: string;
  rechte: Recht[];
  /** Erlaubte Bereiche; null heißt alle, auch später angelegte. */
  bereiche: string[] | null;
  angelegt: Date;
  zuletzt: Date | null;
  zugriffe: number;
  widerrufen: Date | null;
}

export interface Zugriff {
  zeit: Date;
  name: string | null;
  vorgang: string;
  bereich: string | null;
  pfad: string | null;
  status: number;
}

export interface BereichWahl {
  id: string;
  name: string;
  /** Name des Speichers, etwa Cloud oder NAS. */
  speicher: string;
}

/**
 * Noch nicht geladen, ohne Sync-Dienst in dieser Fassung, Dienst nicht erreichbar, Schlüssel gesperrt (der Dienst kann
 * seine Schlüsseldatei nicht lesen), oder bereit.
 */
export type ZugaengeStand = 'unbekannt' | 'fehlt' | 'getrennt' | 'gesperrt' | 'bereit';

export class ZugaengeFehler extends Error {
  constructor(
    meldung: string,
    readonly status: number | null,
  ) {
    super(meldung);
  }
}

export interface ZugaengeOptionen {
  anbindung?: () => Promise<Anbindung | null>;
  abrufen?: typeof fetch;
}

type Roh = Record<string, unknown>;

function datum(wert: unknown): Date | null {
  if (typeof wert !== 'string' || !wert) return null;
  const d = new Date(wert);
  return Number.isNaN(d.getTime()) ? null : d;
}

function text(wert: unknown): string | null {
  return typeof wert === 'string' && wert ? wert : null;
}

export function schluesselAus(roh: Roh): Schluessel {
  return {
    id: String(roh.id),
    name: String(roh.name ?? ''),
    anfang: String(roh.anfang ?? ''),
    rechte: (Array.isArray(roh.rechte) ? roh.rechte : []).filter((r): r is Recht => RECHTE.includes(r as Recht)),
    bereiche: Array.isArray(roh.bereiche) ? roh.bereiche.map(String) : null,
    angelegt: datum(roh.angelegt) ?? new Date(0),
    zuletzt: datum(roh.zuletzt),
    zugriffe: typeof roh.zugriffe === 'number' ? roh.zugriffe : 0,
    widerrufen: datum(roh.widerrufen),
  };
}

function zugriffAus(roh: Roh): Zugriff {
  return {
    zeit: datum(roh.zeit) ?? new Date(0),
    name: text(roh.name),
    vorgang: String(roh.vorgang ?? ''),
    bereich: text(roh.bereich),
    pfad: text(roh.pfad),
    status: typeof roh.status === 'number' ? roh.status : 0,
  };
}

export class ZugaengeDienst {
  stand: ZugaengeStand = $state('unbekannt');
  liste: Schluessel[] = $state([]);
  bereiche: BereichWahl[] = $state([]);
  protokoll: Zugriff[] = $state([]);
  /** Schnittstelle, wie Programme sie erreichen (ohne den Weg der App), etwa `https://markdowncraft.example.org/api/v1`. */
  adresse: string | null = $state(null);
  /** Bei `gesperrt`: was los ist und wo die Datei liegt, vom Dienst. */
  meldung: string | null = $state(null);

  private readonly o: Required<Pick<ZugaengeOptionen, 'anbindung'>> & Pick<ZugaengeOptionen, 'abrufen'>;
  private schnittstelle: string | null = null;
  private abrufen: typeof fetch = (...a) => fetch(...a);
  private eingerichtet: Promise<void> | null = null;
  /** Zählt Anlegen, Umbenennen und Widerrufen; so erkennt `laden`, dass seine Liste älter sein kann als eine Änderung. */
  private aenderungen = 0;

  constructor(o: ZugaengeOptionen = {}) {
    this.o = { anbindung: o.anbindung ?? (() => anbindungHolen()), abrufen: o.abrufen };
  }

  /** Zustand, Schlüssel, Bereiche zur Auswahl und die letzten Zugriffe neu laden. */
  async laden(): Promise<void> {
    // Ohne Sync-Dienst beim letzten Mal: In der App kann inzwischen eine Adresse eingetragen sein.
    if (!this.eingerichtet || this.stand === 'fehlt') this.eingerichtet = this.einrichten();
    await this.eingerichtet;
    if (!this.schnittstelle) return;
    const vorher = this.aenderungen;
    try {
      // Erst der Zustand: Lassen sich die Schlüssel nicht lesen, gibt es nichts zu zeigen außer der Meldung.
      const zustand = await this.json<Roh>('/zugaenge/zustand');
      if (zustand.bereit !== true) {
        this.meldung = text(zustand.meldung) ?? T.gesperrt;
        this.liste = [];
        this.protokoll = [];
        this.stand = 'gesperrt';
        return;
      }
      const [schluessel, bereiche, speicher, protokoll] = await Promise.all([
        this.json<Roh[]>('/zugaenge'),
        this.json<Roh[]>('/bereiche'),
        this.json<Roh[]>('/speicher'),
        this.json<Roh[]>(`/zugaenge/protokoll?anzahl=${PROTOKOLL_ANZAHL}`),
      ]);
      // Während des Ladens geändert (etwa Widerrufen, während die Karte neu öffnet): neu laden statt Älteres zu zeigen.
      if (vorher !== this.aenderungen) return await this.laden();
      const speicherName = new Map(speicher.map((s) => [String(s.id), String(s.name ?? s.id)]));
      this.liste = schluessel.map(schluesselAus);
      this.bereiche = bereiche
        .map((b) => ({ id: String(b.id), name: String(b.name ?? ''), speicher: speicherName.get(String(b.speicher)) ?? String(b.speicher ?? '') }))
        .sort((a, b) => a.name.localeCompare(b.name, sprache()) || a.speicher.localeCompare(b.speicher, sprache()));
      this.protokoll = protokoll.map(zugriffAus);
      this.meldung = null;
      this.stand = 'bereit';
    } catch {
      this.stand = 'getrennt';
    }
  }

  /** Legt einen Schlüssel an; der Wert steht nur in dieser Antwort. Wirft `ZugaengeFehler` mit verständlicher Meldung. */
  async anlegen(name: string, rechte: Recht[], bereiche: string[] | null): Promise<{ schluessel: Schluessel; wert: string }> {
    const roh = await this.senden<{ schluessel: Roh; wert: string }>('/zugaenge', { name, rechte, bereiche }, T.fehler.anlegen);
    const schluessel = schluesselAus(roh.schluessel);
    this.liste = [schluessel, ...this.liste];
    this.aenderungen++;
    return { schluessel, wert: String(roh.wert) };
  }

  async umbenennen(id: string, name: string): Promise<void> {
    const roh = await this.senden<Roh>(`/zugaenge/${encodeURIComponent(id)}/umbenennen`, { name }, T.fehler.umbenennen);
    this.ersetzen(schluesselAus(roh));
    this.aenderungen++;
  }

  /** Ab sofort gilt der Schlüssel nicht mehr; er bleibt mit Datum in der Liste. */
  async widerrufen(id: string): Promise<void> {
    const roh = await this.senden<Roh>(`/zugaenge/${encodeURIComponent(id)}/widerrufen`, {}, T.fehler.widerrufen);
    const neu = schluesselAus(roh);
    this.liste = [...this.liste.filter((s) => s.id !== id), neu];
    this.aenderungen++;
  }

  /** Bereich zu einer Kennung, für die Anzeige; unbekannte (etwa gelöschte) Bereiche nur mit Kennung. */
  bereich(id: string): BereichWahl | undefined {
    return this.bereiche.find((b) => b.id === id);
  }

  private ersetzen(neu: Schluessel): void {
    this.liste = this.liste.map((s) => (s.id === neu.id ? neu : s));
  }

  private async json<A>(weg: string): Promise<A> {
    const antwort = await this.abrufen(`${this.schnittstelle}${weg}`, { cache: 'no-store' });
    if (!antwort.ok) throw new ZugaengeFehler(T.fehler.laden, antwort.status);
    return (await antwort.json()) as A;
  }

  private async senden<A>(weg: string, inhalt: unknown, folge: string): Promise<A> {
    if (!this.schnittstelle) throw new ZugaengeFehler(`${T.fehler.keineVerbindung} ${folge}`, null);
    let antwort: Response;
    try {
      antwort = await this.abrufen(`${this.schnittstelle}${weg}`, {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(inhalt),
      });
    } catch {
      this.stand = 'getrennt';
      throw new ZugaengeFehler(`${T.fehler.keineVerbindung} ${folge}`, null);
    }
    if (!antwort.ok) {
      const meldung = await meldungAus(antwort, folge);
      // 503: Der Dienst kann seine Schlüssel nicht mehr lesen oder ist weg; die Karte zeigt den Stand neu.
      if (antwort.status === 503) await this.laden();
      throw new ZugaengeFehler(meldung, antwort.status);
    }
    return (await antwort.json()) as A;
  }

  private async einrichten(): Promise<void> {
    const anbindung = await this.o.anbindung();
    if (!anbindung) {
      this.stand = 'fehlt';
      return;
    }
    const weg = wegVon(anbindung);
    this.schnittstelle = weg.schnittstelle;
    this.adresse = anbindung.schnittstelle;
    const abrufen = this.o.abrufen ?? weg.abrufen;
    if (abrufen) this.abrufen = abrufen;
  }
}

async function meldungAus(antwort: Response, folge: string): Promise<string> {
  try {
    const roh = (await antwort.json()) as { meldung?: unknown };
    if (typeof roh.meldung === 'string' && roh.meldung.trim()) return roh.meldung;
  } catch {
    /* keine lesbare Meldung */
  }
  return `${T.fehler.dienst(antwort.status)} ${folge}`;
}

/** Die Zugänge der App. */
export const zugaenge = new ZugaengeDienst();
