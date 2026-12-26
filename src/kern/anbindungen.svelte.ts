/**
 * Anbindungen an andere Dienste, alle über den Sync-Dienst (`/api/v1/anbindungen`): Zustand je Anbindung,
 * Prüfen auf Wunsch, regelmäßig und bei Fensterfokus. Ohne Sync-Dienst gibt es keine Anbindungen; Schlüssel kennt
 * nur der Dienst. Code ausführen läuft über die Anbindung CodeSandbox.
 *
 * Linkvorschau und Kartenbilder holen über die Anbindungen `linkvorschau` und `karte`; der Dienst legt das
 * Ergebnis im Bereich ab, die Antwort ist der Inhalt der abgelegten Datei. Führt ein Link zu einem Eintrag eines
 * eigenen Dienstes (Anbindung mit `karten`, etwa Videoarchiv), holt dessen Anbindung die Vorschau als Dienstkarte; sie
 * sucht auch im Dienst (Einfügen über "/"). Eine abgelegte Dienstkarte frischt nur ihre eigene Anbindung auf.
 *
 * PDF setzt der Dienst über die Anbindung `pdfsatz`: Satzpaket hin, PDF oder Fehler des Satzes zurück.
 *
 * Bilder aus dem Netz holt im Browser der Dienst über die Anbindung `netzbild`: Adresse hin, das Bild mit
 * seinem Medientyp zurück; abgelegt wird es im Gerät wie jede abgelegte Datei (`netzbild.ts`).
 *
 * Handschrift setzt der Dienst über die Anbindung `handschrift` in Text um: Striche hin, Zeilen und Wörter
 * mit Lesarten zurück (über die KiZentrale; den Schlüssel kennt nur der Dienst). Derselbe Weg liest Eingabefelder der
 * Formel-Werkstatt: Bereiche der Art `zeichen` im Auftrag, `zeichen` in der Antwort.
 *
 * Der Dienst startet beim ersten Zugriff (`starten` ist wiederholbar und ändert den Zustand erst nach dem Laden).
 */
import { bilderSeiteLesen, sammlungenLesen, sammlungsBildLesen, type BilderSammlung, type BilderSeite, type BildZweck, type SammlungsBild } from './bildsammlung';
import { APP_KENNUNG, IST_KENNUNG, wegVon, type Anbindung } from '../ablage/anbindung';
import { anbindungHolen } from '../ablage/index';
import type { CodeLauf, EditorKontext } from '../editor/vertrag';
import type { DienstSatz } from '../pdf/erzeuger/typst-dienst';
import type { Erkannt } from '../handschrift/schreiben/woerter';
import type { Erkennerwahl } from '../handschrift/schreiben/vorgaben';
import type { ZeichenBereich } from '../handschrift/schreiben/zeichen';
import { satzFehlerAus } from '../pdf/paketformat';
import type { Satzlauf } from '../pdf/satz';
import { ANBINDUNG_TEXTE as T } from '../texte/kern';
import type { VorschauArt } from './vorschau';
import { angebotAus, angebotErkennt, trefferAus, type DienstTreffer, type KartenAngebot } from './dienstkarten';
import { textstelleAus, type Textstelle } from './textstellen';
import { istNetzMedientyp, type DienstBild, type NetzBild } from './netzbild';
import { gelesenLesen, type Gelesen } from '../scan/text';

export const CODESANDBOX = 'codesandbox';
/** PDF-Satz im Dienst. */
export const PDFSATZ = 'pdfsatz';
/** Handschrift in Text umsetzen. */
export const HANDSCHRIFT = 'handschrift';
/** Bilder aus dem Netz für den Browser holen. */
export const NETZBILD = 'netzbild';
/** Bilder aus der eigenen Bildersammlung: Karten und Sammlungen fürs Malen. */
export const BILDARCHIV = 'bildarchiv';
/** Text gescannter Seiten lesen (Stufe E). */
export const TEXTERKENNUNG = 'texterkennung';
/** Schulferien für den Notizkalender (Sync-Dienst: markdowncraft_sync/anbindungen/schulferien.py). */
export const SCHULFERIEN = 'schulferien';
/** Buchseiten zum Ausfüllen (Sync-Dienst: markdowncraft_sync/anbindungen/buecherfreunde.py). */
export const BUECHERFREUNDE = 'buecherfreunde';
/** Übersetzen über die KiZentrale. */
export const UEBERSETZEN = 'uebersetzen';
/** Namen für gemalte Bilder vorschlagen (Sync-Dienst: markdowncraft_sync/anbindungen/bildnamen.py). */
export const BILDNAMEN = 'bildnamen';
/** Vorlesen mit den Stimmen der Vertonung. */
export const VORLESEN = 'vorlesen';
/** Tonaufnahmen und ihr Text aus der Vertonung (Sync-Dienst: markdowncraft_sync/anbindungen/tonnotizen.py). */
export const TONNOTIZEN = 'tonnotizen';

/** Ein Modell der KiZentrale, das übersetzen kann. */
export interface Uebersetzer {
  id: string;
  name: string;
  geladen: boolean;
  erlaubt: boolean;
  /** Wofür es besonders taugt: schnell, gruendlich, lange_texte, denken. */
  eignung: string[];
}

export interface UebersetzenAuftrag {
  stuecke: string[];
  nach: string;
  von?: string;
  modell: string;
  ersatz?: string;
}

export interface Uebersetzt {
  stuecke: string[];
  /** Stücke, deren Übersetzung die Platzhalter nicht behielt; sie stehen wie geschickt da. */
  unveraendert: number[];
  /** Das Modell, das übersetzt hat. */
  modell: string;
  /** Ausgangssprache, wie das Modell sie erkannt hat. */
  von?: string;
  ms: number;
}

/** Eigene, fremde (selbst angelegte anderer) und eingebaute Stimmen der Vertonung. */
export type StimmBereich = 'katalog' | 'privat' | 'fremd';

/** Eine Stimme der Vertonung. */
export interface Stimme {
  id: string;
  name: string;
  bereich: StimmBereich;
}

export interface SprechAuftrag {
  text: string;
  stimme: string;
  tempo: number;
  sprache?: string;
}

/** Eine Zeile des Stroms beim Vorlesen: ein gesprochener Satz, das Ende oder ein Fehler. */
export type SprechZeile =
  | { art: 'satz'; nr: number; text: string; von: number; bis: number; dauerMs: number; ton: string }
  | { art: 'ende'; saetze: number }
  | { art: 'fehler'; meldung: string };

/** Eine Ferienzeit, wie der Sync-Dienst sie liefert. */
export interface Ferienzeit {
  name: string;
  von: string;
  bis: string;
}

/** Ein Strich für die Erkennung: je Punkt [x, y, t in s ab Beginn, Druck, Azimut, Höhenwinkel] wie die InkML-Kanäle. */
export interface ErkennenStrich {
  id: string;
  punkte: number[][];
}

/** Auftrag an die Handschrift-Erkennung: Striche, Erkenner, Sprachen und wahlweise Eingabefelder. */
export interface HandschriftAuftrag {
  striche: ErkennenStrich[];
  erkenner: Erkennerwahl;
  sprachen: readonly string[];
  bereiche?: ZeichenBereich[];
}

/** Sätze für Fehler eines Dienstes über die KiZentrale; je Aufrufer, denn was mit Strichen oder Seiten geschieht, ist verschieden. */
export interface DienstFehlerTexte {
  keineVerbindung: string;
  dienstFehler(status: number): string;
  unlesbar: string;
}

/** Sätze für Fehler der Handschrift-Erkennung. */
export type HandschriftTexte = DienstFehlerTexte;

/** Anbindung, die zu einer Vorschau-Art holt. */
export const VORSCHAU_ANBINDUNG: Record<VorschauArt, string> = { seite: 'linkvorschau', karte: 'karte' };

/** Zustand einer Anbindung, wie der Sync-Dienst ihn meldet. */
export interface AnbindungZustand {
  id: string;
  name: string;
  /** Adresse und Zugang sind im Dienst gesetzt. */
  eingerichtet: boolean;
  /** Der Dienst dahinter antwortet. */
  erreichbar: boolean;
  /** Erreichbar und für MarkdownCraft freigegeben. */
  bereit: boolean;
  adresse: string;
  letztePruefung: Date | null;
  /** Zustand in Klartext, aus dem Dienst. */
  meldung: string;
  /** Spricht Dienste außerhalb des Heimnetzes an (nur über den Sync-Dienst, nie eingebettet). */
  extern: boolean;
  /** Liefert Einträge eines eigenen Dienstes als Karte: woran ihre Adressen zu erkennen sind; sonst null. */
  karten: KartenAngebot | null;
}

/** Ob der Sync-Dienst da ist: noch unbekannt, in dieser Fassung nicht vorhanden, getrennt oder verbunden. */
export type DienstZustand = 'unbekannt' | 'fehlt' | 'getrennt' | 'verbunden';

export type AnbindungLampe = 'gruen' | 'gelb' | 'rot' | 'grau';

/**
 * Ob eine Anbindung gerade etwas kann: bereit, gesperrt mit Ursache und Grund, oder gar nicht eingerichtet.
 * Menüs zeigen eine gesperrte Anbindung mit ihrem Grund, statt sie verschwinden zu lassen; nur was fehlt, steht nicht da.
 */
export type AnbindungLage =
  | { art: 'bereit' }
  | { art: 'fehlt' }
  | { art: 'gesperrt'; ursache: AnbindungSperre; grund: string };

/** Getrennt: kein Sync-Dienst; stumm: der Dienst dahinter antwortet nicht; abgewiesen: er antwortet, lässt MarkdownCraft aber nicht. */
export type AnbindungSperre = 'getrennt' | 'stumm' | 'abgewiesen';

export const ANBINDUNG_VORGABEN = {
  /** Abstand der regelmäßigen Abfrage, solange das Fenster sichtbar ist. */
  taktMs: 60_000,
  /** Fensterfokus fragt höchstens so oft neu. */
  ruheMs: 5_000,
};

export interface AnbindungenOptionen {
  anbindung?: () => Promise<Anbindung | null>;
  abrufen?: typeof fetch;
  /** Fenster für Fokus und Sichtbarkeit; ohne Angabe das globale, falls vorhanden. */
  fenster?: Window;
  taktMs?: number;
  ruheMs?: number;
  jetzt?: () => number;
}

type CodeAusfuehren = NonNullable<EditorKontext['codeAusfuehren']>;

interface RohZustand {
  id: string;
  name: string;
  eingerichtet: boolean;
  erreichbar: boolean;
  bereit: boolean;
  adresse: string;
  letzte_pruefung: string | null;
  meldung: string;
  extern?: boolean;
  karten?: unknown;
}

interface RohLauf {
  ausgabe?: string;
  hinweise?: string;
  fehler?: string | null;
  fehlerzeile?: number | null;
  gekuerzt?: boolean;
  zeitueberschreitung?: boolean;
  laufzeit_ms?: number;
}

/** Lampe einer Einrichtungskarte: grün bereit, gelb erreichbar ohne Freigabe, rot nicht erreichbar, grau nicht eingerichtet. */
export function lampeVon(z: Pick<AnbindungZustand, 'eingerichtet' | 'erreichbar' | 'bereit'>): AnbindungLampe {
  if (!z.eingerichtet) return 'grau';
  if (!z.erreichbar) return 'rot';
  return z.bereit ? 'gruen' : 'gelb';
}

function zustandAus(roh: RohZustand): AnbindungZustand {
  const zeit = roh.letzte_pruefung ? new Date(roh.letzte_pruefung) : null;
  return {
    id: String(roh.id),
    name: String(roh.name),
    eingerichtet: !!roh.eingerichtet,
    erreichbar: !!roh.erreichbar,
    bereit: !!roh.bereit,
    adresse: String(roh.adresse ?? ''),
    letztePruefung: zeit && !Number.isNaN(zeit.getTime()) ? zeit : null,
    meldung: String(roh.meldung ?? ''),
    extern: roh.extern === true,
    karten: angebotAus(roh.karten),
  };
}

export function laufAus(roh: RohLauf): CodeLauf {
  return {
    ausgabe: roh.ausgabe ?? '',
    hinweise: roh.hinweise ?? '',
    fehler: roh.fehler ?? null,
    fehlerzeile: typeof roh.fehlerzeile === 'number' ? roh.fehlerzeile : null,
    gekuerzt: !!roh.gekuerzt,
    zeitueberschreitung: !!roh.zeitueberschreitung,
    laufzeitMs: typeof roh.laufzeit_ms === 'number' ? roh.laufzeit_ms : 0,
  };
}

/** Fehler eines Aufrufs mit verständlicher Meldung (aus dem Dienst oder aus den Texten). */
export class AnbindungsFehler extends Error {
  constructor(
    meldung: string,
    readonly status: number | null,
  ) {
    super(meldung);
  }
}

function istAbbruch(fehler: unknown): boolean {
  return fehler instanceof DOMException ? fehler.name === 'AbortError' : (fehler as { name?: string } | null)?.name === 'AbortError';
}

export class AnbindungenDienst {
  dienst: DienstZustand = $state('unbekannt');
  liste: AnbindungZustand[] = $state([]);
  /** Kennungen, die gerade geprüft werden (Knopf "Prüfen"). */
  prueft: string[] = $state([]);
  /** Sprachen der CodeSandbox in der Schreibweise der Code-Zäune. */
  sprachen: string[] = $state([]);

  private readonly o: Required<Omit<AnbindungenOptionen, 'fenster' | 'abrufen'>> & Pick<AnbindungenOptionen, 'fenster' | 'abrufen'>;
  private schnittstelle: string | null = null;
  /** Anfragen an den Dienst: eigene Angabe, sonst der Weg der Anbindung (in der App ihr Schema), sonst fetch. */
  private abrufen: typeof fetch = (...a) => fetch(...a);
  private gestartet: Promise<void> | null = null;
  /**
   * Steigt mit jedem Einrichten (neue Adresse). Eine Antwort, die über einen früheren Weg kommt, ändert
   * Zustand und Liste nicht mehr: Sie gehört zur vorigen Adresse.
   */
  private anbindungNummer = 0;
  private letzteAbfrage = 0;
  private abmelden: (() => void) | null = null;
  private readonly code: CodeAusfuehren = {
    sprachen: () => [...this.sprachen],
    ausfuehren: (sprache, code, signal) => this.ausfuehren(sprache, code, signal),
  };

  constructor(o: AnbindungenOptionen = {}) {
    this.o = {
      // Eine Quelle für Web und App: Konfiguration der Auslieferung bzw. Einstellung und Vorbelegung der App.
      anbindung: o.anbindung ?? (() => anbindungHolen()),
      abrufen: o.abrufen,
      fenster: o.fenster ?? (typeof window === 'undefined' ? undefined : window),
      taktMs: o.taktMs ?? ANBINDUNG_VORGABEN.taktMs,
      ruheMs: o.ruheMs ?? ANBINDUNG_VORGABEN.ruheMs,
      jetzt: o.jetzt ?? (() => Date.now()),
    };
  }

  /** Lädt die Anbindung an den Sync-Dienst und den Zustand; danach regelmäßig und bei Fensterfokus. */
  starten(): Promise<void> {
    this.gestartet ??= this.einrichten();
    return this.gestartet;
  }

  /** Beim Öffnen einer Ansicht: startet, oder fragt neu, wenn schon gestartet. */
  async auffrischen(): Promise<void> {
    if (!this.gestartet) return this.starten();
    await this.gestartet;
    // Ohne Sync-Dienst beim Start: In der App kann inzwischen eine Adresse eingetragen sein.
    if (this.dienst === 'fehlt') {
      this.gestartet = this.einrichten();
      return this.gestartet;
    }
    await this.aktualisieren();
  }

  /**
   * Liest die Anbindung neu, etwa nach einer neuen Adresse des Sync-Dienstes in der App: Ein Weg nennt sein Ziel
   *, der zur vorigen Adresse käme nicht mehr durch.
   */
  async neuAnbinden(): Promise<void> {
    if (!this.gestartet) return this.starten();
    await this.gestartet;
    this.gestartet = this.einrichten();
    return this.gestartet;
  }

  stoppen(): void {
    this.abmelden?.();
    this.abmelden = null;
  }

  /** Adresse der Schnittstelle des Sync-Dienstes; leer ohne Anbindung. */
  get dienstAdresse(): string {
    return this.schnittstelle ?? '';
  }

  nach(id: string): AnbindungZustand | undefined {
    return this.liste.find((a) => a.id === id);
  }

  /** Lage einer Anbindung für Menüs; startet die Abfrage, falls nötig. */
  lage(id: string): AnbindungLage {
    void this.starten();
    const a = this.nach(id);
    if (this.dienst === 'fehlt' || this.dienst === 'unbekannt' || !a?.eingerichtet) return { art: 'fehlt' };
    if (this.dienst === 'getrennt') return { art: 'gesperrt', ursache: 'getrennt', grund: T.dienstGetrennt };
    if (a.bereit) return { art: 'bereit' };
    return { art: 'gesperrt', ursache: a.erreichbar ? 'abgewiesen' : 'stumm', grund: a.meldung };
  }

  /** Code ausführen für den Editor: nur vorhanden, wenn die CodeSandbox bereit ist und Sprachen nennt. */
  codeAusfuehren(): CodeAusfuehren | undefined {
    void this.starten();
    return this.dienst === 'verbunden' && this.nach(CODESANDBOX)?.bereit && this.sprachen.length > 0 ? this.code : undefined;
  }

  /** Zustand aller Anbindungen abfragen (der Dienst prüft neu, was älter ist als seine Merkzeit). */
  async aktualisieren(): Promise<void> {
    if (!this.schnittstelle) return;
    const nummer = this.anbindungNummer;
    this.letzteAbfrage = this.o.jetzt();
    try {
      const antwort = await this.abrufen(`${this.schnittstelle}/anbindungen`, { cache: 'no-store' });
      if (!antwort.ok) throw new AnbindungsFehler(T.dienstFehler(antwort.status), antwort.status);
      const roh = (await antwort.json()) as RohZustand[];
      if (!this.gilt(nummer)) return;
      this.liste = Array.isArray(roh) ? roh.map(zustandAus) : [];
      this.dienst = 'verbunden';
    } catch {
      this.getrenntWennGilt(nummer);
      return;
    }
    await this.sprachenLaden();
  }

  /** Eine Anbindung sofort neu prüfen (Knopf der Einrichtungskarte). */
  async pruefen(id: string): Promise<void> {
    if (!this.schnittstelle || this.prueft.includes(id)) return;
    this.prueft = [...this.prueft, id];
    const nummer = this.anbindungNummer;
    try {
      const antwort = await this.abrufen(`${this.schnittstelle}/anbindungen/${encodeURIComponent(id)}/pruefen`, { method: 'POST' });
      if (!antwort.ok) throw new AnbindungsFehler(T.dienstFehler(antwort.status), antwort.status);
      const neu = zustandAus((await antwort.json()) as RohZustand);
      if (!this.gilt(nummer)) return;
      this.liste = this.liste.some((a) => a.id === id) ? this.liste.map((a) => (a.id === id ? neu : a)) : [...this.liste, neu];
      this.dienst = 'verbunden';
      if (id === CODESANDBOX) await this.sprachenLaden();
    } catch {
      this.getrenntWennGilt(nummer);
    } finally {
      this.prueft = this.prueft.filter((x) => x !== id);
    }
  }

  /** Führt Code in der CodeSandbox aus. Wirft `AnbindungsFehler` mit verständlicher Meldung, bei Abbruch den AbortError. */
  async ausfuehren(sprache: string, code: string, signal?: AbortSignal): Promise<CodeLauf> {
    if (!this.schnittstelle) throw new AnbindungsFehler(T.keineVerbindung, null);
    const nummer = this.anbindungNummer;
    let antwort: Response;
    try {
      antwort = await this.abrufen(`${this.schnittstelle}/anbindungen/${CODESANDBOX}/ausfuehren`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, sprache, fassung: '' }),
        signal,
      });
    } catch (fehler) {
      if (istAbbruch(fehler) || signal?.aborted) throw fehler;
      this.getrenntWennGilt(nummer);
      throw new AnbindungsFehler(T.keineVerbindung, null);
    }
    if (!antwort.ok) {
      const meldung = await this.meldungAus(antwort, T.dienstFehler, T.keineVerbindung);
      // Nicht erreichbar oder nicht freigegeben: Zustand neu lesen, damit der Knopf verschwindet.
      if (antwort.status === 403 || antwort.status === 503 || antwort.status === 404) void this.aktualisieren();
      throw new AnbindungsFehler(meldung, antwort.status);
    }
    try {
      return laufAus((await antwort.json()) as RohLauf);
    } catch (fehler) {
      if (istAbbruch(fehler) || signal?.aborted) throw fehler;
      throw new AnbindungsFehler(T.unlesbar, antwort.status);
    }
  }

  /** PDF-Satz im Dienst für den Erzeuger `typst-dienst`. */
  pdfSatz(): DienstSatz {
    return {
      bereit: async () => {
        await this.starten();
        return this.dienst === 'verbunden' && !!this.nach(PDFSATZ)?.bereit;
      },
      setzen: (paket, signal) => this.pdfSetzen(paket, signal),
    };
  }

  /**
   * Schickt ein Satzpaket an den Dienst. PDF oder Fehler des Satzes kommen als Ergebnis zurück; wirft
   * `AnbindungsFehler`, wenn der Dienst nicht antwortet oder ablehnt, bei Abbruch den AbortError.
   */
  async pdfSetzen(paket: Uint8Array, signal: AbortSignal): Promise<Satzlauf> {
    if (!this.schnittstelle) throw new AnbindungsFehler(T.pdf.keineVerbindung, null);
    const nummer = this.anbindungNummer;
    let antwort: Response;
    try {
      antwort = await this.abrufen(`${this.schnittstelle}/anbindungen/${PDFSATZ}/setzen`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: new Blob([paket as BlobPart], { type: 'application/octet-stream' }),
        signal,
      });
    } catch (fehler) {
      if (istAbbruch(fehler) || signal.aborted) throw fehler;
      this.getrenntWennGilt(nummer);
      throw new AnbindungsFehler(T.pdf.keineVerbindung, null);
    }
    if (!antwort.ok) {
      if (antwort.status === 404 || antwort.status === 503) void this.aktualisieren();
      throw new AnbindungsFehler(await this.meldungAus(antwort, T.pdf.dienstFehler, T.pdf.keineVerbindung), antwort.status);
    }
    try {
      if ((antwort.headers.get('Content-Type') ?? '').includes('application/pdf')) return { pdf: new Uint8Array(await antwort.arrayBuffer()), fehler: [] };
      return { pdf: null, fehler: satzFehlerAus(await antwort.json()) };
    } catch (fehler) {
      if (istAbbruch(fehler) || signal.aborted) throw fehler;
      throw new AnbindungsFehler(T.pdf.unlesbar, antwort.status);
    }
  }

  /** Kann der Dienst jetzt Handschrift umsetzen (verbunden, Anbindung bereit)? */
  kannHandschrift(): boolean {
    void this.starten();
    return this.dienst === 'verbunden' && !!this.nach(HANDSCHRIFT)?.bereit;
  }

  /**
   * Setzt Striche in Text um (Eingabefelder in Zeichen). Wirft `AnbindungsFehler` mit der Meldung des Dienstes, sonst
   * mit dem Satz aus `texte`; `status` null heißt ohne Verbindung, 422 heißt, der Dienst nimmt diese Striche nicht an.
   */
  async handschriftErkennen(auftrag: HandschriftAuftrag, signal?: AbortSignal, texte: HandschriftTexte = T.handschrift): Promise<Erkannt> {
    await this.starten();
    if (!this.schnittstelle) throw new AnbindungsFehler(texte.keineVerbindung, null);
    const nummer = this.anbindungNummer;
    const { striche, erkenner, sprachen, bereiche } = auftrag;
    let antwort: Response;
    try {
      antwort = await this.abrufen(`${this.schnittstelle}/anbindungen/${HANDSCHRIFT}/erkennen`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bereiche?.length ? { striche, bereiche, erkenner, sprachen } : { striche, erkenner, sprachen }),
        signal,
      });
    } catch (fehler) {
      if (istAbbruch(fehler) || signal?.aborted) throw fehler;
      this.getrenntWennGilt(nummer);
      throw new AnbindungsFehler(texte.keineVerbindung, null);
    }
    if (!antwort.ok) {
      if (antwort.status === 403 || antwort.status === 404 || antwort.status === 503) void this.aktualisieren();
      throw new AnbindungsFehler(await this.meldungAus(antwort, texte.dienstFehler, texte.keineVerbindung), antwort.status);
    }
    try {
      return (await antwort.json()) as Erkannt;
    } catch (fehler) {
      if (istAbbruch(fehler) || signal?.aborted) throw fehler;
      throw new AnbindungsFehler(texte.unlesbar, antwort.status);
    }
  }

  /** Kann der Dienst jetzt den Text gescannter Seiten lesen (verbunden, Anbindung bereit)? */
  kannTexterkennung(): boolean {
    void this.starten();
    return this.dienst === 'verbunden' && !!this.nach(TEXTERKENNUNG)?.bereit;
  }

  /**
   * Liest den Text einer Seite (Bild als Rumpf). Wirft `AnbindungsFehler` mit der Meldung des Dienstes, sonst mit dem
   * Satz aus `texte`; `status` null heißt ohne Verbindung.
   */
  async textLesen(bild: Blob, sprachen: readonly string[], texte: DienstFehlerTexte, signal?: AbortSignal): Promise<Gelesen> {
    await this.starten();
    if (!this.schnittstelle) throw new AnbindungsFehler(texte.keineVerbindung, null);
    const nummer = this.anbindungNummer;
    let antwort: Response;
    try {
      const abfrage = new URLSearchParams({ sprachen: sprachen.join(',') });
      antwort = await this.abrufen(`${this.schnittstelle}/anbindungen/${TEXTERKENNUNG}/erkennen?${abfrage}`, {
        method: 'POST',
        headers: { 'Content-Type': bild.type || 'application/octet-stream' },
        body: bild,
        signal,
      });
    } catch (fehler) {
      if (istAbbruch(fehler) || signal?.aborted) throw fehler;
      this.getrenntWennGilt(nummer);
      throw new AnbindungsFehler(texte.keineVerbindung, null);
    }
    if (!antwort.ok) {
      if ([403, 404, 503].includes(antwort.status)) void this.aktualisieren();
      throw new AnbindungsFehler(await this.meldungAus(antwort, texte.dienstFehler, texte.keineVerbindung), antwort.status);
    }
    let gelesen: Gelesen | null = null;
    try {
      gelesen = gelesenLesen(await antwort.json());
    } catch (fehler) {
      if (istAbbruch(fehler) || signal?.aborted) throw fehler;
    }
    if (!gelesen) throw new AnbindungsFehler(texte.unlesbar, antwort.status);
    return gelesen;
  }

  /** Kann der Dienst jetzt Bilder aus dem Netz holen (verbunden, Anbindung bereit)? */
  kannNetzbild(): boolean {
    void this.starten();
    return this.dienst === 'verbunden' && !!this.nach(NETZBILD)?.bereit;
  }

  /**
   * Lässt den Dienst ein Bild aus dem Netz holen; der Dienst legt nichts ab. Wirft `AnbindungsFehler` mit der Meldung
   * des Dienstes (Adresse, Größe, kein Bild, Zeitgrenze), sonst mit einem Satz aus `T.netzbild`.
   */
  async netzbildHolen(adresse: string): Promise<NetzBild> {
    await this.starten();
    if (!this.schnittstelle) throw new AnbindungsFehler(T.netzbild.keineVerbindung, null);
    const nummer = this.anbindungNummer;
    let antwort: Response;
    try {
      antwort = await this.abrufen(`${this.schnittstelle}/anbindungen/${NETZBILD}/holen`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adresse }),
      });
    } catch {
      this.getrenntWennGilt(nummer);
      throw new AnbindungsFehler(T.netzbild.keineVerbindung, null);
    }
    if (!antwort.ok) {
      const meldung = await this.meldungAus(antwort, T.netzbild.dienstFehler, T.netzbild.keineVerbindung);
      // Abgeschaltet oder nicht freigegeben: Zustand neu lesen, damit Knopf und Lampe stimmen.
      if ([403, 404, 503].includes(antwort.status)) void this.aktualisieren();
      throw new AnbindungsFehler(meldung, antwort.status);
    }
    const medientyp = (antwort.headers.get('Content-Type') ?? '').split(';')[0].trim().toLowerCase();
    if (!istNetzMedientyp(medientyp)) throw new AnbindungsFehler(T.netzbild.unlesbar, antwort.status);
    try {
      return { daten: new Uint8Array(await antwort.arrayBuffer()), medientyp };
    } catch {
      throw new AnbindungsFehler(T.netzbild.keineVerbindung, antwort.status);
    }
  }

  /** Kann der Dienst jetzt übersetzen (verbunden, Anbindung bereit)? */
  kannUebersetzen(): boolean {
    void this.starten();
    return this.dienst === 'verbunden' && !!this.nach(UEBERSETZEN)?.bereit;
  }

  /** Kann der Dienst jetzt Namen für Bilder vorschlagen (verbunden, Anbindung bereit)? */
  kannBildnamen(): boolean {
    void this.starten();
    return this.dienst === 'verbunden' && !!this.nach(BILDNAMEN)?.bereit;
  }
  /** Vorschläge für den Namen eines Bilds, der treffendste zuerst. */
  async bildnamenHolen(bild: Blob, sprache: string, texte: DienstFehlerTexte, signal?: AbortSignal): Promise<string[]> {
    const antwort = await this.aufruf(`${BILDNAMEN}/vorschlagen?${new URLSearchParams({ sprache })}`, { method: 'POST', headers: { 'Content-Type': bild.type }, body: bild }, texte, signal);
    const roh = (await antwort.json().catch(() => null)) as { namen?: unknown } | null;
    const namen = Array.isArray(roh?.namen) ? roh.namen.filter((n): n is string => typeof n === 'string' && !!n) : [];
    if (!namen.length) throw new AnbindungsFehler(texte.unlesbar, antwort.status);
    return [...new Set(namen)];
  }

  /** Modelle der KiZentrale, die übersetzen können. */
  async uebersetzerHolen(texte: DienstFehlerTexte, signal?: AbortSignal): Promise<Uebersetzer[]> {
    const antwort = await this.aufruf(`${UEBERSETZEN}/modelle`, {}, texte, signal);
    try {
      const roh = (await antwort.json()) as unknown;
      return (Array.isArray(roh) ? roh : []).flatMap((m): Uebersetzer[] =>
        m && typeof m.id === 'string' && typeof m.name === 'string'
          ? [{ id: m.id, name: m.name, geladen: m.geladen === true, erlaubt: m.erlaubt === true, eignung: Array.isArray(m.eignung) ? m.eignung.filter((e: unknown) => typeof e === 'string') : [] }]
          : [],
      );
    } catch (fehler) {
      if (istAbbruch(fehler) || signal?.aborted) throw fehler;
      throw new AnbindungsFehler(texte.unlesbar, antwort.status);
    }
  }

  /** Übersetzt Stücke; Platzhalter wie ⟦1⟧ bleiben stehen (Prüfung im Dienst). */
  async uebersetzen(auftrag: UebersetzenAuftrag, texte: DienstFehlerTexte, signal?: AbortSignal): Promise<Uebersetzt> {
    const antwort = await this.aufruf(`${UEBERSETZEN}/uebersetzen`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(auftrag) }, texte, signal);
    try {
      const roh = (await antwort.json()) as Partial<Uebersetzt>;
      if (!Array.isArray(roh.stuecke) || roh.stuecke.length !== auftrag.stuecke.length || !roh.stuecke.every((x) => typeof x === 'string')) throw new Error('unlesbar');
      return {
        stuecke: roh.stuecke,
        unveraendert: Array.isArray(roh.unveraendert) ? roh.unveraendert.filter((n) => Number.isInteger(n)) : [],
        modell: typeof roh.modell === 'string' ? roh.modell : auftrag.modell,
        von: typeof roh.von === 'string' ? roh.von : undefined,
        ms: typeof roh.ms === 'number' ? roh.ms : 0,
      };
    } catch (fehler) {
      if (istAbbruch(fehler) || signal?.aborted) throw fehler;
      throw new AnbindungsFehler(texte.unlesbar, antwort.status);
    }
  }

  /** Kann der Dienst jetzt vorlesen (verbunden, Anbindung bereit)? */
  kannVorlesen(): boolean {
    void this.starten();
    return this.dienst === 'verbunden' && !!this.nach(VORLESEN)?.bereit;
  }

  /** Stimmen der Vertonung: Katalog und, wenn freigegeben, private. */
  async stimmenHolen(texte: DienstFehlerTexte, signal?: AbortSignal): Promise<Stimme[]> {
    const antwort = await this.aufruf(`${VORLESEN}/stimmen`, {}, texte, signal);
    try {
      const roh = (await antwort.json()) as unknown;
      return (Array.isArray(roh) ? roh : []).flatMap((x): Stimme[] =>
        x && typeof x.id === 'string' && typeof x.name === 'string' ? [{ id: x.id, name: x.name, bereich: x.bereich === 'privat' || x.bereich === 'fremd' ? x.bereich : 'katalog' }] : [],
      );
    } catch (fehler) {
      if (istAbbruch(fehler) || signal?.aborted) throw fehler;
      throw new AnbindungsFehler(texte.unlesbar, antwort.status);
    }
  }

  /**
   * Liest ein Stück Text vor (höchstens 8000 Zeichen): Satz für Satz, wie die Vertonung spricht. Fehler vor dem ersten
   * Satz wirft es als `AnbindungsFehler`, danach kommen sie als Zeile `fehler`.
   */
  async *vorlesen(auftrag: SprechAuftrag, texte: DienstFehlerTexte, signal?: AbortSignal): AsyncGenerator<SprechZeile> {
    const antwort = await this.aufruf(`${VORLESEN}/strom`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(auftrag) }, texte, signal);
    const leser = antwort.body?.getReader();
    if (!leser) throw new AnbindungsFehler(texte.unlesbar, antwort.status);
    const dekoder = new TextDecoder();
    let rest = '';
    try {
      for (;;) {
        const { done, value } = await leser.read();
        rest += done ? dekoder.decode() : dekoder.decode(value, { stream: true });
        const zeilen = rest.split('\n');
        rest = done ? '' : (zeilen.pop() ?? '');
        for (const z of zeilen) {
          const zeile = sprechZeile(z);
          if (zeile) yield zeile;
        }
        if (done) return;
      }
    } catch (fehler) {
      if (istAbbruch(fehler) || signal?.aborted) throw fehler;
      yield { art: 'fehler', meldung: texte.keineVerbindung };
    } finally {
      leser.releaseLock();
    }
  }

  /** Ein kurzer Satz als WAV, zum Anhören einer Stimme. */
  async stimmProbe(auftrag: SprechAuftrag, texte: DienstFehlerTexte, signal?: AbortSignal): Promise<Blob> {
    const antwort = await this.aufruf(`${VORLESEN}/probe`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(auftrag) }, texte, signal);
    try {
      return await antwort.blob();
    } catch (fehler) {
      if (istAbbruch(fehler) || signal?.aborted) throw fehler;
      throw new AnbindungsFehler(texte.keineVerbindung, antwort.status);
    }
  }

  /**
   * Ein Aufruf an eine Anbindung (`weg` unter `/anbindungen/`); eine Antwort mit Fehler wird `AnbindungsFehler` mit dem
   * Satz des Dienstes, ohne Verbindung mit `keineVerbindung`.
   */
  private async aufruf(weg: string, init: RequestInit, texte: DienstFehlerTexte, signal?: AbortSignal): Promise<Response> {
    await this.starten();
    if (!this.schnittstelle) throw new AnbindungsFehler(texte.keineVerbindung, null);
    const nummer = this.anbindungNummer;
    let antwort: Response;
    try {
      antwort = await this.abrufen(`${this.schnittstelle}/anbindungen/${weg}`, { ...init, signal });
    } catch (fehler) {
      if (istAbbruch(fehler) || signal?.aborted) throw fehler;
      this.getrenntWennGilt(nummer);
      throw new AnbindungsFehler(texte.keineVerbindung, null);
    }
    if (!antwort.ok) {
      if ([403, 404, 503].includes(antwort.status)) void this.aktualisieren();
      throw new AnbindungsFehler(await this.meldungAus(antwort, texte.dienstFehler, texte.keineVerbindung), antwort.status);
    }
    return antwort;
  }

  /** Ein Aufruf an Bildarchiv, gelesen mit `lesen`. */
  private async ausImagevault<X>(weg: string, lesen: (antwort: Response) => Promise<X | null>, texte: DienstFehlerTexte, init: RequestInit = {}, signal?: AbortSignal): Promise<X> {
    const antwort = await this.aufruf(`${BILDARCHIV}/${weg}`, init, texte, signal);
    let wert: X | null = null;
    try {
      wert = await lesen(antwort);
    } catch (fehler) {
      if (istAbbruch(fehler) || signal?.aborted) throw fehler;
    }
    if (wert === null) throw new AnbindungsFehler(texte.unlesbar, antwort.status);
    return wert;
  }
  /** Die offenen Sammlungen in Bildarchiv, die eigene zuerst. */
  sammlungenHolen(texte: DienstFehlerTexte, signal?: AbortSignal): Promise<BilderSammlung[]> {
    return this.ausImagevault('sammlungen', async (a) => sammlungenLesen(await a.json()), texte, {}, signal);
  }
  /** Bilder einer Sammlung, ohne Namen aus allen; mit Suchwort die passendsten zuerst. */
  sammlungsBilder(sammlung: string, suche: string, seite: number, texte: DienstFehlerTexte, signal?: AbortSignal): Promise<BilderSeite> {
    const abfrage = new URLSearchParams({ sammlung, q: suche, seite: String(seite) });
    return this.ausImagevault(`bilder?${abfrage}`, async (a) => bilderSeiteLesen(await a.json()), texte, {}, signal);
  }
  /** Ein Bild in voller Größe. */
  sammlungsBildHolen(id: string, zweck: BildZweck, texte: DienstFehlerTexte): Promise<Blob> {
    return this.ausImagevault(`original/${encodeURIComponent(id)}?zweck=${zweck}`, (a) => a.blob(), texte);
  }
  /** Legt ein Bild in die eigene Sammlung; `eigenes` ordnet es als eigenes, frei nutzbares Bild ein. */
  inSammlungLegen(datei: File, eigenes: boolean, texte: DienstFehlerTexte): Promise<SammlungsBild> {
    const abfrage = new URLSearchParams({ name: datei.name.slice(-120), eigenes: String(eigenes) });
    return this.ausImagevault(`ablegen?${abfrage}`, async (a) => sammlungsBildLesen(await a.json()), texte, { method: 'POST', headers: { 'Content-Type': datei.type }, body: datei });
  }

  /** Kann der Dienst jetzt Tonnotizen liefern und annehmen (verbunden, Anbindung bereit)? */
  kannTonnotizen(): boolean {
    void this.starten();
    return this.dienst === 'verbunden' && !!this.nach(TONNOTIZEN)?.bereit;
  }

  /** Ein Aufruf der Tonnotizen (`weg` unter `/anbindungen/tonnotizen/`); wirft `AnbindungsFehler` mit dem Satz des Dienstes. */
  tonnotizen(weg: string, init: RequestInit, texte: DienstFehlerTexte, signal?: AbortSignal): Promise<Response> {
    return this.aufruf(`${TONNOTIZEN}/${weg}`, init, texte, signal);
  }

  /** Adresse des Tons einer Notiz für den Spieler. */
  tonnotizTon(id: string): string {
    return `${this.dienstAdresse}/anbindungen/${TONNOTIZEN}/notiz/${encodeURIComponent(id)}/ton`;
  }

  /** Kann der Dienst jetzt Schulferien holen (verbunden, Anbindung bereit)? */
  kannSchulferien(): boolean {
    void this.starten();
    return this.dienst === 'verbunden' && !!this.nach(SCHULFERIEN)?.bereit;
  }

  /** Bild einer Buchseite in einer der Breiten, die BücherFreunde liefert. */
  async buchseiteHolen(buch: number, seite: number, breite: number, texte: DienstFehlerTexte): Promise<Blob> {
    const antwort = await this.aufruf(`${BUECHERFREUNDE}/seite/${buch}/${seite}?breite=${breite}`, {}, texte);
    try {
      return await antwort.blob();
    } catch {
      throw new AnbindungsFehler(texte.keineVerbindung, antwort.status);
    }
  }

  /** Schulferien eines Bundeslands im Zeitraum; wirft `AnbindungsFehler` mit der Meldung des Dienstes. */
  async schulferienHolen(land: string, von: string, bis: string, texte: DienstFehlerTexte): Promise<Ferienzeit[]> {
    await this.starten();
    if (!this.schnittstelle) throw new AnbindungsFehler(texte.keineVerbindung, null);
    const nummer = this.anbindungNummer;
    let antwort: Response;
    try {
      antwort = await this.abrufen(`${this.schnittstelle}/anbindungen/${SCHULFERIEN}/zeiten?${new URLSearchParams({ land, von, bis })}`);
    } catch {
      this.getrenntWennGilt(nummer);
      throw new AnbindungsFehler(texte.keineVerbindung, null);
    }
    if (!antwort.ok) {
      if ([403, 404, 503].includes(antwort.status)) void this.aktualisieren();
      throw new AnbindungsFehler(await this.meldungAus(antwort, texte.dienstFehler, texte.keineVerbindung), antwort.status);
    }
    try {
      const roh = (await antwort.json()) as { zeiten?: unknown };
      const liste = Array.isArray(roh.zeiten) ? roh.zeiten : [];
      return liste.filter((z): z is Ferienzeit => !!z && typeof z.name === 'string' && typeof z.von === 'string' && typeof z.bis === 'string');
    } catch {
      throw new AnbindungsFehler(texte.unlesbar, antwort.status);
    }
  }

  /** Die Anbindung eines eigenen Dienstes, zu dessen Einträgen diese Adresse führt (Dienstkarte); sonst undefined. */
  dienstkarteFuer(adresse: string): AnbindungZustand | undefined {
    return this.liste.find((a) => a.eingerichtet && a.karten && angebotErkennt(a.karten, adresse));
  }

  /**
   * Anbindung, die zu einer Vorschau holt. Eine Dienstkarte (`anbindung`, abgelegt oder bei "Als Karte" angeboten)
   * holt allein die Anbindung ihres Dienstes, auch wenn sie gerade aus ist: Die Linkvorschau würde die Karte durch eine
   * allgemeine Seite ersetzen. Sonst holt für Links die Anbindung des eigenen Dienstes, alles andere die
   * Linkvorschau.
   */
  private vorschauAnbindung(art: VorschauArt, adresse?: string, anbindung?: string): string {
    if (art === 'seite' && anbindung) return anbindung;
    return (art === 'seite' && adresse ? this.dienstkarteFuer(adresse)?.id : undefined) ?? VORSCHAU_ANBINDUNG[art];
  }

  /**
   * Kann der Dienst jetzt eine Vorschau dieser Art (für diese Adresse, diese Dienstkarte) holen (verbunden, Anbindung
   * bereit)? Eine Dienstkarte nur, solange ihre Anbindung die Adresse noch als Eintrag erkennt: Liegt der Dienst
   * inzwischen unter einer anderen Adresse, lehnte der Sync-Dienst jedes Auffrischen ab (422).
   */
  kannVorschau(art: VorschauArt, adresse?: string, anbindung?: string): boolean {
    void this.starten();
    if (this.dienst !== 'verbunden') return false;
    const a = this.nach(this.vorschauAnbindung(art, adresse, anbindung));
    if (!a?.bereit) return false;
    if (art !== 'seite' || !anbindung || !adresse) return true;
    return !!a.karten && angebotErkennt(a.karten, adresse);
  }

  /** Kann der Dienst jetzt Karten aus diesem eigenen Dienst liefern (Suche und Holen)? */
  kannKarten(id: string): boolean {
    void this.starten();
    const a = this.nach(id);
    return this.dienst === 'verbunden' && !!a?.bereit && !!a.karten;
  }

  /** Sind die Markierungen aus BücherFreunde jetzt erreichbar? */
  kannTextstellen(): boolean {
    void this.starten();
    return this.dienst === 'verbunden' && !!this.nach(BUECHERFREUNDE)?.bereit;
  }

  /** Kann der Dienst das Bild unter dieser Adresse jetzt in voller Größe liefern? */
  kannDienstbild(adresse: string): boolean {
    void this.starten();
    const a = this.dienst === 'verbunden' ? this.dienstkarteFuer(adresse) : undefined;
    return !!a?.bereit && a.karten?.bilder === true;
  }

  /** Holt ein Bild eines eigenen Dienstes in voller Größe; wirft `AnbindungsFehler` mit der Meldung des Dienstes. */
  async dienstbildHolen(adresse: string): Promise<DienstBild> {
    const anbindung = this.dienstkarteFuer(adresse);
    if (!anbindung) throw new AnbindungsFehler(T.karten.keineVerbindung, null);
    const antwort = await this.kartenAbruf(`${encodeURIComponent(anbindung.id)}/original`, undefined, true, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adresse }),
    });
    const medientyp = (antwort.headers.get('Content-Type') ?? '').split(';')[0].trim().toLowerCase();
    if (medientyp !== 'image/svg+xml' && !istNetzMedientyp(medientyp)) throw new AnbindungsFehler(T.netzbild.unlesbar, antwort.status);
    try {
      return { daten: new Uint8Array(await antwort.arrayBuffer()), medientyp };
    } catch {
      throw new AnbindungsFehler(T.karten.keineVerbindung, antwort.status);
    }
  }

  /** Markierungen in BücherFreunde, ohne Suchwort die neuesten; wirft wie `kartenSuchen`. */
  async textstellenSuchen(text: string, signal?: AbortSignal): Promise<Textstelle[]> {
    return this.listeLesen(await this.kartenAbruf(`${BUECHERFREUNDE}/textstellen?q=${encodeURIComponent(text)}`, signal), textstelleAus, signal);
  }

  /** Sucht in einem eigenen Dienst; wirft `AnbindungsFehler` mit der Meldung des Dienstes, bei Abbruch den AbortError. */
  async kartenSuchen(id: string, text: string, signal?: AbortSignal): Promise<DienstTreffer[]> {
    return this.listeLesen(await this.kartenAbruf(`${encodeURIComponent(id)}/suche?q=${encodeURIComponent(text)}`, signal), trefferAus, signal);
  }

  /** Liest eine Liste und lässt weg, was sich nicht lesen lässt. */
  private async listeLesen<E>(antwort: Response, lesen: (roh: unknown) => E | null, signal?: AbortSignal): Promise<E[]> {
    try {
      const roh = (await antwort.json()) as unknown;
      return Array.isArray(roh) ? roh.map(lesen).filter((e) => e !== null) : [];
    } catch (fehler) {
      if (istAbbruch(fehler) || signal?.aborted) throw fehler;
      throw new AnbindungsFehler(T.karten.unlesbar, antwort.status);
    }
  }

  /**
   * Kleines Bild eines Treffers der Suche (WebP); wirft wie `kartenSuchen`. Ein fehlendes Bild (404) ist kein neuer
   * Zustand des Dienstes; den fragt die nächste Suche ohnehin neu.
   */
  async kartenBild(id: string, kennung: string, signal?: AbortSignal): Promise<Blob> {
    const antwort = await this.kartenAbruf(`${encodeURIComponent(id)}/bild/${encodeURIComponent(kennung)}`, signal, false);
    return antwort.blob();
  }

  /** Abruf eines Kartenwegs; `zustandNachFehler`: bei Ablehnung den Zustand aller Anbindungen neu lesen. */
  private async kartenAbruf(weg: string, signal?: AbortSignal, zustandNachFehler = true, anfrage: RequestInit = {}): Promise<Response> {
    await this.starten();
    if (!this.schnittstelle) throw new AnbindungsFehler(T.karten.keineVerbindung, null);
    const nummer = this.anbindungNummer;
    let antwort: Response;
    try {
      antwort = await this.abrufen(`${this.schnittstelle}/anbindungen/${weg}`, { ...anfrage, signal });
    } catch (fehler) {
      if (istAbbruch(fehler) || signal?.aborted) throw fehler;
      this.getrenntWennGilt(nummer);
      throw new AnbindungsFehler(T.karten.keineVerbindung, null);
    }
    if (!antwort.ok) {
      // Nicht erreichbar oder nicht freigegeben: Zustand neu lesen, damit Lampe und Menü stimmen.
      if (zustandNachFehler && [403, 404, 503].includes(antwort.status)) void this.aktualisieren();
      throw new AnbindungsFehler(await this.meldungAus(antwort, T.karten.dienstFehler, T.karten.keineVerbindung), antwort.status);
    }
    return antwort;
  }

  /**
   * Lässt den Dienst eine Vorschau holen und im Bereich ablegen; liefert den Inhalt der abgelegten JSON-Datei.
   * `anbindung`: die einer abgelegten Dienstkarte (siehe `vorschauAnbindung`). Wirft `AnbindungsFehler` mit der
   * Meldung des Dienstes.
   */
  async vorschauHolen(art: VorschauArt, bereich: string, adresse: string, anbindung?: string): Promise<unknown> {
    if (!this.schnittstelle) throw new AnbindungsFehler(T.vorschau.keineVerbindung, null);
    const kennung = this.vorschauAnbindung(art, adresse, anbindung);
    const nummer = this.anbindungNummer;
    let antwort: Response;
    try {
      antwort = await this.abrufen(`${this.schnittstelle}/anbindungen/${encodeURIComponent(kennung)}/holen`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bereich, adresse }),
      });
    } catch {
      this.getrenntWennGilt(nummer);
      throw new AnbindungsFehler(T.vorschau.keineVerbindung, null);
    }
    if (!antwort.ok) {
      const meldung = await this.meldungAus(antwort, T.vorschau.dienstFehler, T.vorschau.keineVerbindung);
      // Der Zustand der Anbindung kann sich geändert haben (etwa abgeschaltet, Kachelquelle weg, Freigabe entzogen).
      if ([403, 404, 502, 503].includes(antwort.status)) void this.aktualisieren();
      throw new AnbindungsFehler(meldung, antwort.status);
    }
    try {
      return await antwort.json();
    } catch {
      throw new AnbindungsFehler(T.vorschau.unlesbar, antwort.status);
    }
  }

  /**
   * Text zu einer Fehlerantwort: der Satz des Dienstes, sonst `ersatz`. Antwortet die App selbst mit einer Kennung
   * (`APP_KENNUNG`), steht ihr Satz da (ohne Verbindung `keineVerbindung` des Aufrufs); eine Kennung erscheint nie.
   */
  private async meldungAus(antwort: Response, ersatz: (status: number) => string, keineVerbindung: string): Promise<string> {
    let meldung = '';
    try {
      const roh = (await antwort.json()) as { meldung?: unknown };
      if (typeof roh.meldung === 'string') meldung = roh.meldung.trim();
    } catch {
      /* keine lesbare Meldung */
    }
    if (!meldung) return ersatz(antwort.status);
    if (!IST_KENNUNG.test(meldung)) return meldung;
    const saetze: Record<string, string> = {
      [APP_KENNUNG.keineVerbindung]: keineVerbindung,
      [APP_KENNUNG.anmeldungNoetig]: T.anmeldungNoetig,
      [APP_KENNUNG.anderesZiel]: T.anderesZiel,
    };
    return saetze[meldung] ?? ersatz(antwort.status);
  }

  /** Gilt die Anbindung, mit der ein Aufruf begann, noch (keine neue Adresse seitdem)? */
  private gilt(nummer: number): boolean {
    return nummer === this.anbindungNummer;
  }

  /** Ohne Antwort: getrennt, aber nur für die Anbindung, die noch gilt. */
  private getrenntWennGilt(nummer: number): void {
    if (this.gilt(nummer)) this.dienst = 'getrennt';
  }

  private async sprachenLaden(): Promise<void> {
    if (!this.nach(CODESANDBOX)?.bereit) {
      if (this.sprachen.length) this.sprachen = [];
      return;
    }
    const nummer = this.anbindungNummer;
    try {
      const antwort = await this.abrufen(`${this.schnittstelle}/anbindungen/${CODESANDBOX}/sprachen`, { cache: 'no-store' });
      const roh = antwort.ok ? ((await antwort.json()) as { sprache?: unknown }[]) : [];
      if (!this.gilt(nummer)) return;
      this.sprachen = Array.isArray(roh) ? roh.map((s) => s.sprache).filter((s): s is string => typeof s === 'string') : [];
    } catch {
      if (this.gilt(nummer)) this.sprachen = [];
    }
  }

  private async einrichten(): Promise<void> {
    const nummer = ++this.anbindungNummer;
    const anbindung = await this.o.anbindung();
    if (nummer !== this.anbindungNummer) return;
    if (!anbindung) {
      this.schnittstelle = null;
      this.liste = [];
      this.sprachen = [];
      this.dienst = 'fehlt';
      return;
    }
    const weg = wegVon(anbindung);
    this.schnittstelle = weg.schnittstelle;
    const abrufen = this.o.abrufen ?? weg.abrufen;
    if (abrufen) this.abrufen = abrufen;
    await this.aktualisieren();
    this.beobachten();
  }

  private beobachten(): void {
    const fenster = this.o.fenster;
    if (!fenster || this.abmelden) return;
    const sichtbar = () => fenster.document?.visibilityState !== 'hidden';
    const takt = setInterval(() => {
      if (sichtbar()) void this.aktualisieren();
    }, this.o.taktMs);
    const fokus = () => {
      if (sichtbar() && this.o.jetzt() - this.letzteAbfrage >= this.o.ruheMs) void this.aktualisieren();
    };
    fenster.addEventListener('focus', fokus);
    fenster.document?.addEventListener('visibilitychange', fokus);
    this.abmelden = () => {
      clearInterval(takt);
      fenster.removeEventListener('focus', fokus);
      fenster.document?.removeEventListener('visibilitychange', fokus);
    };
  }
}

/** Die Anbindungen der App. */
export const anbindungen = new AnbindungenDienst();

/** Eine Zeile des Stroms der Vertonung, geprüft; null bei Unlesbarem. */
export function sprechZeile(zeile: string): SprechZeile | null {
  if (!zeile.trim()) return null;
  let roh: Record<string, unknown>;
  try {
    roh = JSON.parse(zeile) as Record<string, unknown>;
  } catch {
    return null;
  }
  const zahl = (w: unknown) => (typeof w === 'number' && Number.isFinite(w) ? w : null);
  if (roh.art === 'satz') {
    const nr = zahl(roh.nr), von = zahl(roh.von_zeichen), bis = zahl(roh.bis_zeichen);
    if (nr === null || von === null || bis === null || typeof roh.ton !== 'string' || typeof roh.text !== 'string') return null;
    return { art: 'satz', nr, text: roh.text, von, bis, dauerMs: zahl(roh.dauer_ms) ?? 0, ton: roh.ton };
  }
  if (roh.art === 'ende') return { art: 'ende', saetze: zahl(roh.saetze) ?? 0 };
  if (roh.art === 'fehler') return { art: 'fehler', meldung: typeof roh.meldung === 'string' ? roh.meldung : '' };
  return null;
}
