/**
 * Zwischenspeicher der Ablage "zentral" im Gerät (IndexedDB, eigene Datenbank):
 * - `stand`: letzter bekannter Stand je Datei (Fassung des Dienstes und Text), Grundlage zum Zusammenführen und ohne Netz;
 * - `ausgang`: Schreibvorgänge und vorgemerkte Umbauten, die noch nicht beim Dienst sind (bleiben ohne
 *   Verbindung im Gerät), je Tab getrennt, in der Reihenfolge `folge`;
 * - `baeume`: letzter Baum je Bereich (zum Arbeiten ohne Netz);
 * - `verzeichnis`: zuletzt gesehene Speicher und Bereiche;
 * - `zuletzt`: zuletzt geöffnete zentrale Bereiche mit ihrer letzten Seite;
 * - `bereit`: je Bereich, wie weit seine Texte für die Zeit ohne Netz vorgehalten sind, in einer eigenen
 *   Datenbank `klartext-zentral-bereit`.
 *
 * Neue Speicher bekommen eine eigene Datenbank statt einer höheren Fassung dieser: Eine höhere Fassung wartet, bis jeder
 * Tab mit der alten Verbindung zu ist (ältere Bauten geben sie nie ab), und so lange hinge der Ausgang im neuen Tab.
 *
 * Alles hier gehört zu genau einem Sync-Dienst: Fassungen, Bereichskennungen und Ungesendetes gelten nur bei
 * ihm. Jede Adresse hat darum ihre eigenen Datenbanken (`ablageSchluessel`, `zwischenspeicherOrt`); wechselt die
 * Adresse, bleibt alles der alten liegen und wird gesendet, sobald sie wieder gilt. Was bei einer anderen Adresse noch
 * wartet, zählt `wartendBeiAnderen` (Meldung beim Start).
 */
import type { AblehnungsAngaben, FehlerArt, RelPfad, Verbleib, Vorgang, ZuletztEintrag } from './schnittstelle';
import type { Anbindung } from './anbindung';
import { Datenbank } from './idb';
import { idbSpeicher, speicherImArbeitsspeicher, ZuletztListe, type SchluesselSpeicher } from './zuletzt';
import type { DienstBereich, DienstEintrag, DienstSpeicher, TextInhalt } from './zentral-dienst';

export const ZENTRAL_DB_NAME = 'klartext-zentral';
export const ZENTRAL_DB_FASSUNG = 1;
export const ZENTRAL_SPEICHER = {
  stand: 'stand',
  ausgang: 'ausgang',
  baeume: 'baeume',
  verzeichnis: 'verzeichnis',
  zuletzt: 'zuletzt',
} as const;

/** Vorgehaltene Texte je Bereich, eigene Datenbank. */
export const BEREIT_DB_NAME = 'klartext-zentral-bereit';
export const BEREIT_DB_FASSUNG = 1;
export const BEREIT_SPEICHER = 'bereit';

export interface StandEintrag {
  bereich: string;
  pfad: RelPfad;
  /** Fassung der Datei beim Dienst. */
  etag: string;
  text: string;
  groesse: number;
}

export interface AusgangEintrag {
  bereich: string;
  /** Datei eines Schreibvorgangs, bei einem Umbau sein Pfad (Ordner, Quelle, was in den Papierkorb geht). */
  pfad: RelPfad;
  /** Gerät (Tab), dem der Eintrag gehört; Tabs teilen die Datenbank, aber nie ihre Einträge. */
  geraet: string;
  /** Steigt bei jeder Änderung des Eintrags; so erkennt das Senden, ob inzwischen Neueres kam. */
  nummer: number;
  /**
   * Stelle im Ausgang: Was einander berührt, geht in dieser Reihenfolge hinaus. Fehlt bei Einträgen älterer
   * Bauten (nur Texte und Binärdateien); die bekommen beim Übernehmen eine.
   */
  folge?: number;
  /** Zeit der ersten ungesendeten Änderung. */
  seit: number;
  /** Zeit der letzten Änderung (Reihenfolge beim Übernehmen verwaister Einträge). */
  zeit: number;
  art: 'text' | 'binaer' | 'umbau';
  text?: string;
  daten?: Uint8Array;
  /** Fassung, auf der der Text beruht (nur wenn bekannt und passend zu `basisText`). */
  basis?: string;
  basisText?: string;
  /** Neu angelegt (Seite, Notiz): Gibt es die Datei beim Dienst schon, ist das ein Zusammenstoß, kein Zusammenführen. */
  nurAnlegen?: boolean;
  umbau?: Umbau;
  /** Handlung, zu der der Eintrag gehört (Anzeige, Reihenfolge und Klärung je Handlung). */
  vorgang?: Vorgang;
  /** Der Dienst hat den Eintrag nicht angenommen; er wartet, bis Nutzer gewählt haben. */
  zusammenstoss?: Zusammenstoss;
  /** Sendung dieses Textes ohne Antwort; der nächste Versuch wiederholt sie, bevor Neueres hinausgeht. */
  offen?: OffeneSendung;
  /**
   * Kette eines Inhalts: Schreibt ein Tab hinter einem Umbau weiter, entsteht ein neuer Eintrag, der Neueres
   * desselben Inhalts trägt; er bekommt die Kette des Eintrags, den der Tab dabei kannte. Nur so ist ein gehaltener Text
   * überholt, nie über Pfad oder Text. Fehlt sie (ältere Bauten), ist nichts überholt.
   */
  kette?: string;
  /**
   * Kette, aus deren Inhalt eine Kopie entsteht, die dieser Tab weiterschreibt, bevor sie beim Dienst angelegt ist
   *: Die Kopie ist ein eigener Inhalt mit eigener Kette, beim Dienst entsteht sie aber aus dem, was der
   * Schreibvorgang dieser Kette hinterlässt (`nachfolgerAnheben`).
   */
  kopieVon?: string;
  /**
   * Format der Basis: Einträge ab diesem Bau nennen als Basis nur Text, den der Dienst angenommen oder
   * geliefert hat. Fehlt es, stammt der Eintrag aus einem älteren Bau, dessen Basis auch der offene Text eines eigenen
   * Eintrags davor sein kann; das Übernehmen überführt ihn (`basenUeberfuehren`) und setzt es.
   */
  basisBestaetigt?: true;
  /**
   * Tab, der den Eintrag geschrieben hat, wenn ein anderer ihn übernommen hat; sonst ist es `geraet`. Bleibt
   * über jedes weitere Übernehmen. Daran erkennt das Überführen eines älteren Baus Schreibvorgänge desselben Tabs, auch
   * wenn ein voller Speicher sie beim Übernehmen auf zwei Namen verteilt hat.
   */
  ursprung?: string;
}

/**
 * Sendung eines Textes, deren Antwort aussteht: ihre Kennung und genau der Inhalt, der hinausging. Liegt
 * dauerhaft am Eintrag, bevor sie hinausgeht. Bleibt die Antwort aus (neu geladen, Zeitlimit, Verbindung abgerissen),
 * weiß das Gerät nicht, ob der Dienst geschrieben hat; es schickt sie dann noch einmal, mit derselben Kennung, und der
 * Dienst schreibt keine Kennung zweimal. Neueres auf der alten Basis zu senden hieße dagegen, die eigene, womöglich
 * schon geschriebene Änderung als fremde zusammenzuführen: Eingefügtes stünde danach doppelt da.
 */
export interface OffeneSendung {
  kennung: string;
  inhalt: TextInhalt;
  /** Text des Eintrags, den sie zum Dienst bringt (führt das Gerät selbst zusammen, steckt er in `inhalt.text`). */
  eintragText: string;
}

/**
 * Vorgemerkter Umbau mit dem Pfad des Eintrags als Ordner, Quelle oder dem, was in den Papierkorb geht.
 * `seit` ist die Fassung des Bereichs, die das Gerät beim Vormerken kannte (der Dienst nennt damit den Verbleib einer
 * fehlenden Quelle). `erwartet` hält je Datei, die mit in den Papierkorb geht, die Fassung beim Dienst, die das Gerät
 * kannte, oder den Eintrag des Ausgangs, dessen Senden sie liefert; `*` gilt für jede Fassung.
 */
export type Umbau =
  | { aktion: 'ordner'; seit?: number }
  | { aktion: 'verschieben'; ziel: RelPfad; seit?: number }
  | { aktion: 'kopieren'; ziel: RelPfad; seit?: number }
  | { aktion: 'papierkorb'; seit?: number; erwartet?: Record<RelPfad, Erwartet>; nurLeer?: boolean };

export type Erwartet = { fassung: string } | { eintrag: number; fassung?: string } | { jede: true };

export type ZusammenstossArt =
  /** Am Ziel liegt schon etwas (auch eine neue Seite, deren Name inzwischen vergeben ist). */
  | 'ziel_belegt'
  /** Die Quelle gibt es nicht mehr, wo sie war (verschoben, umbenannt, im Papierkorb). */
  | 'quelle_weg'
  /** Was in den Papierkorb soll, hat ein anderes Gerät inzwischen geändert. */
  | 'geaendert'
  /** Den Namen nimmt der Speicher nicht an. */
  | 'name_ungueltig'
  /** Der Speicher lehnt ab (keine Berechtigung, voll, zu groß). */
  | 'abgelehnt';

export interface Zusammenstoss {
  art: ZusammenstossArt;
  /** Pfad, an dem es hakt: belegtes Ziel, fehlende Quelle. */
  pfad: RelPfad;
  verbleib?: Verbleib;
  geaendert?: RelPfad[];
  /** Fehlerart des Dienstes bei `abgelehnt`. */
  fehler?: FehlerArt;
  /** Bei `abgelehnt`: was der Dienst zur Ablehnung angibt; die Meldung nennt dieselben Zahlen wie im Editor. */
  angaben?: AblehnungsAngaben;
  /** Freier Name für "Unter neuem Namen", beim Zusammenstoß ermittelt (wird beim Wählen noch einmal geprüft). */
  vorschlag?: RelPfad;
}

/** Vorgehaltene Texte eines Bereichs (`zentral-bereithalten.ts`). */
export interface BereitEintrag {
  bereich: string;
  /** Zeit des letzten vollständigen Durchgangs. */
  zeit: number;
  /** Texte im Gerät und ihre Größe. */
  dateien: number;
  bytes: number;
  /** Texte, die wegen der Grenze fehlen. */
  ausgelassen: number;
}

export interface BaumEintrag {
  bereich: string;
  eintraege: DienstEintrag[];
}

export interface Verzeichnis {
  speicher: DienstSpeicher[];
  bereiche: DienstBereich[];
  /** Bekannte Fassung je Bereich für `seit` beim nächsten Verbinden. */
  seit: Record<string, number>;
}

export interface ZentralZwischenspeicher {
  stand: SchluesselSpeicher<StandEintrag>;
  ausgang: SchluesselSpeicher<AusgangEintrag>;
  baeume: SchluesselSpeicher<BaumEintrag>;
  verzeichnis: SchluesselSpeicher<Verzeichnis>;
  zuletzt: ZuletztListe;
  bereit: SchluesselSpeicher<BereitEintrag>;
}

export const VERZEICHNIS_SCHLUESSEL = 'verzeichnis';

/** Text einer Datei aus ihren Bytes (UTF-8, ein Byte-Order-Mark bleibt erhalten). */
export const textAusDaten = (daten: Uint8Array): string => new TextDecoder('utf-8', { ignoreBOM: true }).decode(daten);

/** Schlüssel einer Datei über alle Bereiche (Pfade enthalten keine Steuerzeichen). */
export const dateiSchluessel = (bereich: string, pfad: RelPfad): string => `${bereich}\n${pfad}`;

/**
 * Schlüssel eines Ausgangseintrags in der Datenbank: je Gerät (Tab) und Stelle; Einträge älterer Bauten
 * ohne Stelle je Gerät und Datei.
 */
export const ausgangSchluessel = (e: Pick<AusgangEintrag, 'geraet' | 'bereich' | 'pfad' | 'folge'>): string =>
  e.folge === undefined ? `${e.geraet}\n${dateiSchluessel(e.bereich, e.pfad)}` : `folge:${e.geraet}\n${e.bereich}\n${e.folge}`;

// ---- Ablage je Adresse ----

/**
 * Schlüssel der Ablage im Gerät: die Adresse der Schnittstelle des Dienstes (Herkunft und Pfad, ohne Schrägstrich am
 * Ende). Einzige Stelle dafür: Unter ihm liegen Stände, Ausgang, Bäume, Verzeichnis, Zuletzt und Vorrat eines Dienstes,
 * und an ihm erkennt das Register, dass eine Anbindung zu einem anderen Dienst führt.
 */
export function ablageSchluessel(anbindung: Pick<Anbindung, 'schnittstelle'>): string {
  try {
    const url = new URL(anbindung.schnittstelle);
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  } catch {
    return anbindung.schnittstelle.trim().replace(/\/+$/, '');
  }
}

/** Namen der beiden Datenbanken einer Adresse. */
export interface ZwischenspeicherOrt {
  zentral: string;
  bereit: string;
}

/**
 * Unter diesem Schlüssel steht im Speicher `verzeichnis` der Datenbank ohne Zusatz die Adresse, der sie gehört. Ältere
 * Bauten lesen dort nur `VERZEICHNIS_SCHLUESSEL`.
 */
export const BESITZER_SCHLUESSEL = 'adresse';
/** Daneben alle Adressen, die dieses Gerät je genutzt hat, in der Reihenfolge ihres ersten Starts. */
export const ADRESSEN_SCHLUESSEL = 'adressen';

/** Namen der Datenbanken einer Adresse, wenn `besitzer` die ohne Zusatz gehören. */
function ortVon(schluessel: string, besitzer: string | undefined): ZwischenspeicherOrt {
  if (besitzer === schluessel) return { zentral: ZENTRAL_DB_NAME, bereit: BEREIT_DB_NAME };
  return { zentral: `${ZENTRAL_DB_NAME} ${schluessel}`, bereit: `${BEREIT_DB_NAME} ${schluessel}` };
}

const ersteDatenbank = (fabrik?: () => IDBFactory) =>
  new Datenbank(ZENTRAL_DB_NAME, fabrik, Object.values(ZENTRAL_SPEICHER), ZENTRAL_DB_FASSUNG);

/**
 * Datenbanken einer Adresse. Die erste Adresse eines Geräts behält die Namen ohne Zusatz: Dort liegt, was Bauten vor
 * vorgehalten und noch nicht gesendet haben, und es gehört zu der Adresse, die beim ersten Start dieses Baus
 * gilt (im Browser gibt es nur die der Auslieferung). Jede weitere Adresse bekommt eigene mit ihrem Schlüssel im Namen.
 * Wer die ersten besitzt, steht in ihnen selbst, gesetzt in einer Transaktion mit dem Lesen; dort kommt die Adresse
 * auch in die Liste aller Adressen des Geräts.
 */
export async function zwischenspeicherOrt(schluessel: string, fabrik?: () => IDBFactory): Promise<ZwischenspeicherOrt> {
  const erste = ersteDatenbank(fabrik);
  try {
    const besitzer = await erste.einmalSetzen(ZENTRAL_SPEICHER.verzeichnis, BESITZER_SCHLUESSEL, schluessel);
    await erste.aendern<string[]>(ZENTRAL_SPEICHER.verzeichnis, ADRESSEN_SCHLUESSEL, (alt = []) =>
      alt.includes(schluessel) ? alt : [...alt, schluessel],
    );
    return ortVon(schluessel, besitzer);
  } finally {
    await erste.schliessen();
  }
}

/** Was bei einer Adresse noch auf das Senden wartet. */
export interface WartendBeiAdresse {
  /** Die Adresse (`ablageSchluessel`). */
  schluessel: string;
  /** Einträge im Ausgang, aller Tabs: Schreibvorgänge und vorgemerkte Umbauten. */
  wartend: number;
}

/**
 * Was bei den anderen Adressen des Geräts als `schluessel` noch auf das Senden wartet, nur Adressen mit mindestens
 * einem Eintrag. Für die Meldung beim Start: Für die anderen Adressen gibt es dann keinen Anschluss, nur ihre
 * Datenbanken. Schreibt nichts.
 */
export async function wartendBeiAnderen(schluessel: string, fabrik?: () => IDBFactory): Promise<WartendBeiAdresse[]> {
  const erste = ersteDatenbank(fabrik);
  let adressen: string[];
  let besitzer: string | undefined;
  try {
    adressen = (await erste.lesen<string[]>(ZENTRAL_SPEICHER.verzeichnis, ADRESSEN_SCHLUESSEL)) ?? [];
    besitzer = await erste.lesen<string>(ZENTRAL_SPEICHER.verzeichnis, BESITZER_SCHLUESSEL);
  } finally {
    await erste.schliessen();
  }
  const ergebnis: WartendBeiAdresse[] = [];
  for (const andere of adressen.filter((a) => a !== schluessel)) {
    const db = new Datenbank(ortVon(andere, besitzer).zentral, fabrik, Object.values(ZENTRAL_SPEICHER), ZENTRAL_DB_FASSUNG);
    try {
      const wartend = await db.anzahl(ZENTRAL_SPEICHER.ausgang);
      if (wartend > 0) ergebnis.push({ schluessel: andere, wartend });
    } finally {
      await db.schliessen();
    }
  }
  return ergebnis;
}

/**
 * Zwischenspeicher in IndexedDB für die Adresse mit diesem Schlüssel. Der Ort wird gleich beim Bau geklärt (die erste
 * Adresse übernimmt die Datenbanken ohne Zusatz) und gilt danach für immer. Scheitert die Frage, weil IndexedDB kurz
 * nicht erreichbar ist, fragt der nächste Zugriff neu: Sonst bliebe der Ausgang dieser Adresse bis zum Beenden nur im
 * Arbeitsspeicher.
 */
export function zwischenspeicherFuer(schluessel: string, fabrik?: () => IDBFactory): ZentralZwischenspeicher {
  let ort: Promise<ZwischenspeicherOrt> | null = null;
  const ortHolen = (): Promise<ZwischenspeicherOrt> =>
    (ort ??= zwischenspeicherOrt(schluessel, fabrik).catch((f: unknown) => {
      ort = null;
      throw f;
    }));
  void ortHolen().catch(() => undefined);
  return idbZwischenspeicher(
    new Datenbank(
      () => ortHolen().then((o) => o.zentral),
      fabrik,
      Object.values(ZENTRAL_SPEICHER),
      ZENTRAL_DB_FASSUNG,
    ),
    new Datenbank(
      () => ortHolen().then((o) => o.bereit),
      fabrik,
      [BEREIT_SPEICHER],
      BEREIT_DB_FASSUNG,
    ),
  );
}

export function idbZwischenspeicher(db: Datenbank, bereitDb: Datenbank): ZentralZwischenspeicher {
  return {
    stand: idbSpeicher<StandEintrag>(db, ZENTRAL_SPEICHER.stand),
    // Was im Ausgang liegt, liegt sonst nirgends: Es gilt erst als abgelegt, wenn es festgeschrieben ist.
    ausgang: idbSpeicher<AusgangEintrag>(db, ZENTRAL_SPEICHER.ausgang, { bestaetigt: true }),
    baeume: idbSpeicher<BaumEintrag>(db, ZENTRAL_SPEICHER.baeume),
    verzeichnis: idbSpeicher<Verzeichnis>(db, ZENTRAL_SPEICHER.verzeichnis),
    zuletzt: new ZuletztListe(idbSpeicher<ZuletztEintrag>(db, ZENTRAL_SPEICHER.zuletzt)),
    bereit: idbSpeicher<BereitEintrag>(bereitDb, BEREIT_SPEICHER),
  };
}

export function arbeitsspeicherZwischenspeicher(): ZentralZwischenspeicher {
  return {
    stand: speicherImArbeitsspeicher<StandEintrag>(),
    ausgang: speicherImArbeitsspeicher<AusgangEintrag>(),
    baeume: speicherImArbeitsspeicher<BaumEintrag>(),
    verzeichnis: speicherImArbeitsspeicher<Verzeichnis>(),
    zuletzt: new ZuletztListe(speicherImArbeitsspeicher<ZuletztEintrag>()),
    bereit: speicherImArbeitsspeicher<BereitEintrag>(),
  };
}
