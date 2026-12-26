/**
 * Schlanker Zugang zur Schnittstelle des Sync-Dienstes (`/api/v1`, docs/SYNC.md).
 *
 * Fehlerantworten `{art, meldung, pfad}` werden zu Ergebnissen mit derselben Fehlerart. Ist der Dienst nicht zu
 * erreichen (Netz weg, Zeitlimit, Proxy ohne Dienst), wirft jeder Aufruf `Getrennt`; dann bleibt eine Änderung im
 * Gerät. Der Verbindungszustand (für die Lampe) folgt jeder Antwort.
 *
 * Ohne Heimnetz: Weist der Proxy ab (401 ohne Fehlerart des Dienstes, oder eine Umleitung auf seine
 * Anmeldeseite), gilt das als getrennt mit dem Zustand `anmeldung`. Kommt eine Datei aus dem Spiegel des Service
 * Workers (Kopf `X-Klartext-Spiegel`), ist das eine gültige Antwort, aber kein Zeichen von Verbindung.
 *
 * In der App weist die Rust-Seite eine Anfrage mit 421 ab, wenn inzwischen eine andere Adresse gilt: Für den
 * Dienst dieses Zugangs heißt das getrennt, sein Ausgang wartet, bis die Adresse wieder gilt.
 */
import { gut, istFehlerArt, schlecht, type Ergebnis, type FehlerAngaben, type FehlerArt, type RelPfad, type Verbleib } from './schnittstelle';
import type { AusgangsVerbindung } from './ausgang-anzeige';
import { KOPF, type SpiegelGrund } from '../vorrat/kopf';

export type VerbindungsZustand = AusgangsVerbindung;

export interface DienstSpeicher {
  id: string;
  name: string;
  erreichbar: boolean;
  meldung: string;
  /** Gehört einer anderen App; fehlt bei einem älteren Dienst. */
  fremd?: boolean;
}

export interface DienstBereich {
  id: string;
  speicher: string;
  name: string;
  /** Fortlaufende Fassung des Bereichs (für `seit`). */
  fassung: number;
}

export interface DienstEintrag {
  pfad: RelPfad;
  name: string;
  art: 'datei' | 'ordner';
  groesse: number;
  /** Millisekunden seit 1970. */
  geaendert: number;
  /** Fassung der Datei (etag); fehlt bei Ordnern. */
  fassung?: string;
}

/** Ein Text, so wie er zum Dienst hinausgeht (`PUT /text`, ohne Gerät und Sendung). */
export interface TextInhalt {
  text: string;
  /** Fassung, auf der der Text beruht. */
  basis?: string;
  /** Text dieser Basis (zum Zusammenführen, wenn sich die Fassung inzwischen geändert hat). */
  basis_text?: string;
  /** Neu angelegt: Gibt es die Datei schon, schreibt der Dienst nichts und meldet `existiert_schon`. */
  nur_anlegen?: boolean;
  /** Nur auf der Basis schreiben, sonst `konflikt` (Stufe 7: das Gerät führt selbst zusammen). */
  nur_auf_basis?: boolean;
}

export interface TextAntwort {
  /** Wo der Text steht, wenn nicht am gesendeten Pfad: Spiegel einer inzwischen umgezogenen Seite. */
  pfad?: RelPfad | null;
  fassung: string;
  /** Der Text, der jetzt gilt. */
  text: string;
  zusammengefuehrt: boolean;
  ueberlappungen?: number;
  /** Ort des verdrängten Stands im Papierkorb des Speichers, wenn Zeilen eines anderen Geräts überschrieben wurden. */
  verdraengt?: string | null;
  bereich_fassung: number;
}

export interface DateiAntwort {
  fassung: string;
  bereich_fassung: number;
}

export interface AenderungsAntwort {
  pfad: RelPfad;
  bereich_fassung: number;
}

/** Folgenvorschau des Dienstes zum Löschen eines Bereichs (`GET /bereiche/{id}/loeschfolgen`). */
export interface DienstLoeschfolgen {
  id: string;
  speicher: string;
  name: string;
  /** Fassung des Bereichs, für die die Bestätigung gilt. */
  fassung: number;
  ort: string;
  papierkorb_art: 'cloud' | 'ordner';
  papierkorb_ort?: string | null;
  mitgenommen: { pfad: string; art: 'verweis' | 'begleiter' }[];
  verborgen: number;
}

/** Gelöschter Bereich (`GET /papierkorb`); `id` ohne Vorsilbe des Speichers. */
export interface DienstImPapierkorb {
  id: string;
  speicher: string;
  name: string;
  geloescht: number;
  ort: string;
}

/** Name des Ereignisses, mit dem der Strom eines gelöschten Bereichs endet. */
export const BEREICH_ENTFERNT = 'bereich_entfernt';

export interface DienstBereichEntfernt {
  name: string;
  geraet?: string | null;
  von_aussen?: boolean;
}

export type DienstEreignisArt = 'neu' | 'geaendert' | 'entfernt' | 'verschoben' | 'neu_laden';

export interface DienstEreignis {
  fassung: number;
  art: DienstEreignisArt;
  pfad: RelPfad;
  nach?: RelPfad;
  geraet?: string;
  von_aussen?: boolean;
  zeit?: number;
}

export type DateiGelesen = { unveraendert: true } | { unveraendert: false; daten: Uint8Array; fassung: string };

/** `ursache` eines Ablagefehlers, wenn ein Vorgang ohne Verbindung zum Dienst nicht möglich war (Art `abgebrochen`). */
export const KEINE_VERBINDUNG = 'keine_verbindung';

/**
 * Dienst nicht erreichbar; die Änderung bleibt im Gerät. `nichtAngekommen`: Die Anfrage hat den Dienst sicher nicht
 * erreicht (der Proxy verlangt eine Anmeldung, die App leitet an eine andere Adresse). Sonst ist offen, ob er sie noch
 * ausgeführt hat (Zeitlimit, Verbindung abgerissen, Proxy ohne Antwort des Dienstes).
 */
export class Getrennt extends Error {
  constructor(
    readonly ursache: string,
    readonly nichtAngekommen = false,
  ) {
    super(`Sync-Dienst nicht erreichbar: ${ursache}`);
    this.name = 'Getrennt';
  }
}

export const DIENST_VORGABEN = {
  /** So lange wartet eine Anfrage, bevor sie als getrennt gilt. */
  zeitlimitMs: 15_000,
} as const;

/** Antworten, hinter denen der Dienst gerade nicht steht (Proxy ohne Dienst, Speicher kurz weg). */
const NICHT_DA = new Set([502, 503, 504]);
/** Der Weg führt gerade zu einem anderen Dienst (App mit neuer Adresse). */
const ANDERES_ZIEL = 421;

export interface SyncDienstOptionen {
  /** Adresse der Schnittstelle (aus der Anbindung), etwa `https://markdowncraft.example.org/api/v1`. */
  schnittstelle: string;
  /** Kennung dieses Geräts für die Ereignisse (eigene Änderungen werden nicht gemeldet). */
  geraet: string;
  abrufen?: typeof fetch;
  zeitlimitMs?: number;
}

interface Anfrage {
  methode?: 'GET' | 'PUT' | 'POST';
  json?: unknown;
  rumpf?: Uint8Array;
  kopf?: Record<string, string>;
  pfad?: RelPfad;
}

export class SyncDienst {
  readonly schnittstelle: string;
  readonly geraet: string;
  private readonly abrufen: typeof fetch;
  private readonly zeitlimitMs: number;
  private zustandWert: VerbindungsZustand = 'verbindet';
  private readonly beobachter = new Set<(z: VerbindungsZustand) => void>();

  constructor(o: SyncDienstOptionen) {
    this.schnittstelle = o.schnittstelle.replace(/\/+$/, '');
    this.geraet = o.geraet;
    this.abrufen = o.abrufen ?? fetch.bind(globalThis);
    this.zeitlimitMs = o.zeitlimitMs ?? DIENST_VORGABEN.zeitlimitMs;
  }

  get verbindung(): VerbindungsZustand {
    return this.zustandWert;
  }

  beiVerbindung(rueckruf: (z: VerbindungsZustand) => void): () => void {
    this.beobachter.add(rueckruf);
    return () => this.beobachter.delete(rueckruf);
  }

  /** Von außen gemeldeter Zustand, etwa vom Ereignisstrom. */
  verbindungMelden(z: VerbindungsZustand): void {
    if (this.zustandWert === z) return;
    this.zustandWert = z;
    for (const r of [...this.beobachter]) r(z);
  }

  // ---- Wege ----

  zustand(): Promise<Ergebnis<{ bereit: boolean; version: string }>> {
    return this.json('/zustand');
  }

  speicher(): Promise<Ergebnis<DienstSpeicher[]>> {
    return this.json('/speicher');
  }

  bereiche(): Promise<Ergebnis<DienstBereich[]>> {
    return this.json('/bereiche');
  }

  bereichAnlegen(speicher: string, name: string): Promise<Ergebnis<DienstBereich>> {
    return this.json('/bereiche', { methode: 'POST', json: { speicher, name } });
  }

  baum(bereich: string): Promise<Ergebnis<DienstEintrag[]>> {
    return this.json(`${this.bereichWeg(bereich)}/baum`);
  }

  async datei(bereich: string, pfad: RelPfad, bekannt?: string): Promise<Ergebnis<DateiGelesen>> {
    const kopf: Record<string, string> = { ...FEHLT_ALS_LEER, ...(bekannt ? { 'If-None-Match': `"${bekannt}"` } : {}) };
    const r = await this.anfrage(this.dateiWeg(bereich, 'datei', pfad), { kopf, pfad });
    if (!r.ok) return r;
    if (fehltLeer(r.wert)) return schlecht('nicht_gefunden', pfad);
    if (r.wert.status === 304) return gut({ unveraendert: true });
    const fassung = fassungAusKopf(r.wert.headers.get('X-Klartext-Fassung') ?? r.wert.headers.get('ETag'));
    const daten = new Uint8Array(await this.lesen(r.wert, (a) => a.arrayBuffer()));
    if (!fassung) return schlecht('unbekannt', pfad, 'Antwort ohne Fassung');
    return gut({ unveraendert: false, daten, fassung });
  }

  /**
   * Höchstens `bytes` Bytes ab `von` (`Range: bytes=von-bis`) und die Größe der ganzen Datei.
   * Antwortet der Weg mit der ganzen Datei (Spiegel des Service Workers, ein älterer Dienst), gilt das Stück daraus.
   * Hinter dem Ende (416) kommt nichts.
   */
  async dateiStueck(bereich: string, pfad: RelPfad, von: number, bytes: number): Promise<Ergebnis<{ daten: Uint8Array; fassung: string; groesse: number }>> {
    const r = await this.anfrage(this.dateiWeg(bereich, 'datei', pfad), { kopf: { ...FEHLT_ALS_LEER, Range: `bytes=${von}-${von + Math.max(0, bytes - 1)}` }, pfad });
    if (!r.ok) return r;
    if (fehltLeer(r.wert)) return schlecht('nicht_gefunden', pfad);
    const fassung = fassungAusKopf(r.wert.headers.get('X-Klartext-Fassung') ?? r.wert.headers.get('ETag'));
    const daten = new Uint8Array(await this.lesen(r.wert, (a) => a.arrayBuffer()));
    if (!fassung) return schlecht('unbekannt', pfad, 'Antwort ohne Fassung');
    const gesamt = /\/(\d+)\s*$/.exec(r.wert.headers.get('Content-Range') ?? '')?.[1];
    if (!gesamt) return gut({ daten: daten.subarray(von, von + bytes), fassung, groesse: daten.length });
    return gut({ daten: daten.subarray(0, bytes), fassung, groesse: Number(gesamt) });
  }

  /**
   * `nur_anlegen`: Gibt es die Datei beim Dienst schon, schreibt er nichts und meldet `existiert_schon`.
   * `umzug_folgen`: Dieses Gerät zieht Kommentare nicht selbst um, ein spätes Schreiben auf den Spiegel einer
   * inzwischen umgezogenen Seite darf dem Umzug folgen (die Antwort nennt den Ort, `TextAntwort.pfad`). Es gilt für
   * jedes Senden gleich und gehört darum nicht zum Inhalt einer Sendung.
   * `sendung`: Kennung dieses Sendens. Kommt dieselbe noch einmal (die Antwort ging verloren), schreibt der
   * Dienst nichts mehr und antwortet mit dem Stand, der jetzt gilt, auch am neuen Ort einer umgezogenen Seite.
   */
  textSchreiben(bereich: string, pfad: RelPfad, inhalt: TextInhalt, sendung?: string): Promise<Ergebnis<TextAntwort>> {
    return this.json(this.dateiWeg(bereich, 'text', pfad), {
      methode: 'PUT',
      json: { ...inhalt, sendung, geraet: this.geraet, umzug_folgen: true },
      pfad,
    });
  }

  dateiSchreiben(bereich: string, pfad: RelPfad, daten: Uint8Array): Promise<Ergebnis<DateiAntwort>> {
    return this.json(this.dateiWeg(bereich, 'datei', pfad), {
      methode: 'PUT',
      rumpf: daten,
      kopf: { 'Content-Type': 'application/octet-stream' },
      pfad,
    });
  }

  /** `seit`: Fassung des Bereichs, die das Gerät kannte; fehlt `von`, nennt der Fehler den Verbleib. */
  verschieben(bereich: string, von: RelPfad, nach: RelPfad, seit?: number): Promise<Ergebnis<AenderungsAntwort>> {
    return this.json(`${this.bereichWeg(bereich)}/verschieben`, { methode: 'POST', json: { von, nach, seit }, pfad: von });
  }

  kopieren(bereich: string, von: RelPfad, nach: RelPfad, seit?: number): Promise<Ergebnis<AenderungsAntwort>> {
    return this.json(`${this.bereichWeg(bereich)}/kopieren`, { methode: 'POST', json: { von, nach, seit }, pfad: von });
  }

  ordnerAnlegen(bereich: string, pfad: RelPfad): Promise<Ergebnis<AenderungsAntwort>> {
    return this.json(`${this.bereichWeg(bereich)}/ordner`, { methode: 'POST', json: { pfad }, pfad });
  }

  /**
   * `erwartet`: Fassung je Datei darunter, wie das Gerät sie kannte (`*` jede); liegt dort Anderes, legt der
   * Dienst nichts weg und meldet `konflikt` mit `geaendert`.
   */
  papierkorb(bereich: string, pfad: RelPfad, bedingung: { seit?: number; erwartet?: Record<RelPfad, string> } = {}): Promise<Ergebnis<AenderungsAntwort>> {
    return this.json(`${this.bereichWeg(bereich)}/papierkorb`, { methode: 'POST', json: { pfad, ...bedingung }, pfad });
  }

  // ---- Ganze Bereiche: Papierkorb ----

  loeschfolgen(bereich: string): Promise<Ergebnis<DienstLoeschfolgen>> {
    return this.json(`${this.bereichWeg(bereich)}/loeschfolgen`);
  }

  bereichInPapierkorb(bereich: string, fassung: number): Promise<Ergebnis<DienstImPapierkorb>> {
    return this.json(`${this.bereichWeg(bereich)}/in-papierkorb`, { methode: 'POST', json: { fassung } });
  }

  bereichePapierkorb(): Promise<Ergebnis<DienstImPapierkorb[]>> {
    return this.json('/papierkorb');
  }

  bereichWiederherstellen(bereich: string): Promise<Ergebnis<DienstBereich>> {
    return this.json(`/papierkorb/${encodeURIComponent(bereich)}/wiederherstellen`, { methode: 'POST' });
  }

  /** Adresse des Ereignisstroms; `seit` liefert Verpasstes nach. */
  ereignisAdresse(bereich: string, seit?: number): string {
    const anhang = seit === undefined ? '' : `?seit=${seit}`;
    return `${this.schnittstelle}${this.bereichWeg(bereich)}/ereignisse${anhang}`;
  }

  /** Adresse zum Anzeigen einer Datei (Bild, Video, PDF) direkt vom Dienst. */
  dateiAdresse(bereich: string, pfad: RelPfad): string {
    return `${this.schnittstelle}${this.dateiWeg(bereich, 'datei', pfad)}`;
  }

  // ---- Innenleben ----

  private bereichWeg(bereich: string): string {
    return `/bereiche/${encodeURIComponent(bereich)}`;
  }

  private dateiWeg(bereich: string, art: 'datei' | 'text', pfad: RelPfad): string {
    return `${this.bereichWeg(bereich)}/${art}?pfad=${encodeURIComponent(pfad)}`;
  }

  private async json<T>(weg: string, a: Anfrage = {}): Promise<Ergebnis<T>> {
    const r = await this.anfrage(weg, a);
    if (!r.ok) return r;
    return gut((await this.lesen(r.wert, (antwort) => antwort.json())) as T);
  }

  /** Liest den Rumpf; reißt die Verbindung dabei ab, gilt das als getrennt. */
  private async lesen<T>(antwort: Response, lesen: (a: Response) => Promise<T>): Promise<T> {
    try {
      return await lesen(antwort);
    } catch (fehler) {
      this.verbindungMelden('getrennt');
      throw new Getrennt(String(fehler));
    }
  }

  private async anfrage(weg: string, a: Anfrage): Promise<Ergebnis<Response>> {
    const kopf: Record<string, string> = { 'X-Klartext-Geraet': this.geraet, ...a.kopf };
    let rumpf: BodyInit | undefined;
    if (a.json !== undefined) {
      kopf['Content-Type'] = 'application/json';
      rumpf = JSON.stringify(a.json);
    } else if (a.rumpf) {
      rumpf = new Blob([a.rumpf as Uint8Array<ArrayBuffer>]);
    }
    const abbruch = new AbortController();
    const uhr = setTimeout(() => abbruch.abort(), this.zeitlimitMs);
    let antwort: Response;
    try {
      antwort = await this.abrufen(`${this.schnittstelle}${weg}`, {
        method: a.methode ?? 'GET',
        headers: kopf,
        body: rumpf,
        cache: 'no-store',
        signal: abbruch.signal,
      });
    } catch (fehler) {
      this.verbindungMelden('getrennt');
      throw new Getrennt(abbruch.signal.aborted ? 'Zeitlimit' : String(fehler));
    } finally {
      clearTimeout(uhr);
    }
    const gespiegelt = antwort.headers.get(KOPF.spiegel) as SpiegelGrund | null;
    if (gespiegelt) {
      // Datei aus dem Spiegel des Service Workers: gültig, aber der Dienst war nicht zu erreichen.
      this.verbindungMelden(gespiegelt === 'anmeldung' ? 'anmeldung' : 'getrennt');
      return gut(antwort);
    }
    if (antwort.status === ANDERES_ZIEL) {
      this.verbindungMelden('getrennt');
      throw new Getrennt(`${antwort.status} anderes_ziel`, true);
    }
    if (NICHT_DA.has(antwort.status)) {
      // Der Proxy antwortet, der Dienst oder sein Speicher aber nicht: wie getrennt, nur die Lampe bleibt an.
      this.verbindungMelden(antwort.status === 503 ? 'verbunden' : 'getrennt');
      throw new Getrennt(`${antwort.status} ${await antwort.text().catch(() => '')}`.trim());
    }
    if (await proxyWeistAb(antwort)) {
      this.verbindungMelden('anmeldung');
      throw new Getrennt(ANMELDUNG, true);
    }
    this.verbindungMelden('verbunden');
    // 416: hinter dem Ende der Datei gibt es nichts zu lesen, die Antwort nennt ihre Größe.
    if (antwort.ok || antwort.status === 304 || antwort.status === 416) return gut(antwort);
    return fehlerAus(antwort, a.pfad);
  }
}

/**
 * Eine fehlende Datei kommt als leere Antwort (204) statt als 404: Reihenfolge, Begriffe und Kommentare
 * einer Seite fehlen oft, und jeder 404 stünde rot in der Konsole des Browsers. Ein älterer Dienst kennt die Kopfzeile
 * nicht und antwortet weiter mit 404; beides heißt `nicht_gefunden`. Als Kopfzeile, damit die Adresse (Schlüssel des
 * Spiegels im Service Worker) gleich bleibt.
 */
const FEHLT_ALS_LEER: Record<string, string> = { 'X-Klartext-Fehlt': 'leer' };

function fehltLeer(antwort: Response): boolean {
  return antwort.status === 204 && antwort.headers.get('X-Klartext-Fehlt') === 'leer';
}

/** `ursache` von `Getrennt`, wenn der Proxy eine neue Anmeldung verlangt. */
export const ANMELDUNG = 'anmeldung';

/**
 * Weist der Proxy die Anfrage ab, weil die Anmeldung abgelaufen ist? 401 ohne Fehlerart des Dienstes, oder eine
 * gefolgte Umleitung, die mit einer HTML-Seite endet (die Schnittstelle antwortet nie mit HTML).
 */
export async function proxyWeistAb(antwort: Response): Promise<boolean> {
  if (antwort.redirected && (antwort.headers.get('Content-Type') ?? '').includes('text/html')) return true;
  if (antwort.status !== 401) return false;
  const roh = (await antwort.clone().json().catch(() => null)) as { art?: unknown } | null;
  return !istFehlerArt(roh?.art);
}

async function fehlerAus(antwort: Response, pfad?: RelPfad): Promise<Ergebnis<never>> {
  const roh = (await antwort.json().catch(() => null)) as ({ art?: unknown; meldung?: unknown; pfad?: unknown } & AngabenRoh) | null;
  const art = istFehlerArt(roh?.art) ? roh.art : artAusStatus(antwort.status);
  const ort = typeof roh?.pfad === 'string' ? roh.pfad : pfad;
  const r = schlecht(art, ort, typeof roh?.meldung === 'string' ? roh.meldung : `HTTP ${antwort.status}`);
  const angaben = angabenAus(roh);
  if (!r.ok && angaben) r.fehler.angaben = angaben;
  return r;
}

type AngabenRoh = { verbleib?: unknown; geaendert?: unknown; grenze?: unknown; groesse?: unknown; anfrage_grenze?: unknown; speicher?: unknown };

/**
 * Verbleib und Geändertes, Grenze, Größe, Grenze der Anfrage und ablehnender Speicher aus einer
 * Fehlerantwort; Unbekanntes fällt weg.
 */
function angabenAus(roh: AngabenRoh | null): FehlerAngaben | undefined {
  const angaben: FehlerAngaben = {};
  const v = roh?.verbleib as { art?: unknown; pfad?: unknown } | undefined;
  if (v?.art === 'verschoben' && typeof v.pfad === 'string') angaben.verbleib = { art: 'verschoben', pfad: v.pfad };
  else if (v?.art === 'papierkorb' || v?.art === 'weg') angaben.verbleib = { art: v.art } as Verbleib;
  if (Array.isArray(roh?.geaendert)) angaben.geaendert = roh.geaendert.filter((p): p is string => typeof p === 'string');
  if (istBytes(roh?.grenze)) angaben.grenze = roh.grenze;
  if (istBytes(roh?.groesse)) angaben.groesse = roh.groesse;
  if (istBytes(roh?.anfrage_grenze)) angaben.anfrageGrenze = roh.anfrage_grenze;
  if (typeof roh?.speicher === 'string' && roh.speicher.trim() !== '') angaben.speicher = roh.speicher.trim();
  return Object.keys(angaben).length > 0 ? angaben : undefined;
}

function istBytes(wert: unknown): wert is number {
  return typeof wert === 'number' && Number.isSafeInteger(wert) && wert >= 0;
}

/**
 * Fehlerart einer Antwort ohne Fehlerangabe des Dienstes (etwa vom Proxy): 413 heißt, die Anfrage ist zu groß (endgültig,
 *), sonst unbekannt.
 */
function artAusStatus(status: number): FehlerArt {
  if (status === 410) return 'bereich_weg';
  return status === 413 ? 'zu_gross' : 'unbekannt';
}

export function fassungAusKopf(kopf: string | null): string | undefined {
  if (!kopf) return undefined;
  const wert = kopf.trim().replace(/^W\//, '').replace(/^"|"$/g, '');
  return wert || undefined;
}

/** Zufällige Kennung (Gerät, Sendung); auch ohne sicheren Ursprung (http im Heimnetz), wo `randomUUID` fehlt. */
export function zufallsKennung(): string {
  const c = globalThis.crypto;
  if (typeof c?.randomUUID === 'function') return c.randomUUID();
  const teile = new Uint8Array(16);
  if (typeof c?.getRandomValues === 'function') c.getRandomValues(teile);
  else for (let i = 0; i < teile.length; i++) teile[i] = Math.floor(Math.random() * 256);
  return [...teile].map((b) => b.toString(16).padStart(2, '0')).join('');
}
