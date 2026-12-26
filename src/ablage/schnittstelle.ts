/**
 * Schnittstelle der Ablage: der einzige Weg zu Dateien.
 *
 * Ein Arbeitsbereich ist ein Wurzelordner (oder eine einzelne Datei). Pfade darin sind immer relative
 * POSIX-Pfade ohne führenden Schrägstrich und ohne "..". Nur die Tauri-Umsetzung kennt Systempfade.
 * Die Oberfläche fragt nie nach der Plattform, sondern nach den Fähigkeiten des Arbeitsbereichs.
 */

import type { SpeicherOrt } from './speicherort';

export type RelPfad = string;

/** Stand einer Datei beim Lesen; Schreiben mit `erwartet` erkennt Änderungen von außen. */
export interface Fassung {
  geaendert: number;
  groesse: number;
}

export interface Eintrag {
  pfad: RelPfad;
  name: string;
  art: 'datei' | 'ordner';
  fassung?: Fassung;
  /**
   * Steht so erst im Gerät: angelegt, hierher verschoben oder kopiert, aber noch nicht beim Speicher. Nur
   * Ablagen, die Umbauten vormerken (Ablage "zentral" ohne Netz), setzen es.
   */
  vorgemerkt?: boolean;
}

export type AenderungsArt = 'neu' | 'geaendert' | 'entfernt' | 'unklar';

export interface Aenderung {
  art: AenderungsArt;
  pfad: RelPfad;
  /**
   * Nur bei `entfernt`: Der Pfad ist nach `nach` umgezogen (ein anderes Gerät hat umbenannt oder verschoben). Nur
   * Ablagen, die das wissen (die Ablage "zentral" aus dem Ereignis des Dienstes), setzen es; `neu` für `nach` kommt dazu.
   */
  nach?: RelPfad;
}

export interface Faehigkeiten {
  /** Daten liegen als echte Dateien auf der Platte (sonst im Speicher des Browsers). */
  dauerhaft: boolean;
  /** Ganzer Ordner zugänglich (sonst nur eine einzelne Datei). */
  ordner: boolean;
  schreiben: boolean;
  ueberwachen: 'echt' | 'abfrage';
  papierkorb: 'system' | 'eigener';
  imDateimanagerZeigen: boolean;
  /**
   * Fehlende Ordner entstehen beim Schreiben einer Datei mit: Eine neue Unterseite braucht dann kein eigenes
   * "Ordner anlegen" und geht wie jeder Text auch ohne Netz.
   */
  ordnerMitSchreiben?: boolean;
}

/** Alle Fehlerarten, eine Liste für jeden Speicher: Was Rechner-App oder Sync-Dienst sonst liefern, gilt als unbekannt. */
export const FEHLER_ARTEN = [
  'nicht_gefunden',
  'keine_berechtigung',
  'konflikt',
  'existiert_schon',
  'ablage_voll',
  /** Die Datei ist größer, als der Speicher annimmt; voll ist er nicht. Grenze und Größe in `angaben`. */
  'zu_gross',
  'ungueltiger_name',
  'abgebrochen',
  /**
   * Eine Auswahl des Systems (Ordner, Datei, Speicherdialog) ging nicht auf, weil die Nutzergeste des Klicks verfallen
   * war, etwa nach einem langen Umbenennen davor. Kein fehlender Zugriff: Ein neuer Klick öffnet sie.
   */
  'ohne_geste',
  /** Den Bereich gibt es beim Speicher nicht mehr (Papierkorb, anderswo gelöscht); Änderungen bleiben im Gerät. */
  'bereich_weg',
  'unbekannt',
] as const;

export type FehlerArt = (typeof FEHLER_ARTEN)[number];

export function istFehlerArt(wert: unknown): wert is FehlerArt {
  return typeof wert === 'string' && (FEHLER_ARTEN as readonly string[]).includes(wert);
}

export interface AblageFehler {
  art: FehlerArt;
  pfad?: RelPfad;
  /** Technische Ursache für Protokolle; die Oberfläche formuliert die Meldung selbst aus `art`. */
  ursache?: string;
  /** Was der Speicher zu einem Zusammenstoß weiß, etwa wohin eine fehlende Quelle kam. */
  angaben?: FehlerAngaben;
}

/**
 * Wohin eine Quelle inzwischen kam, die ein Umbau verschieben, kopieren oder in den Papierkorb legen wollte:
 * an einen anderen Ort verschoben oder umbenannt, über den Speicher in den Papierkorb gelegt oder am Speicher vorbei
 * entfernt.
 */
export type Verbleib = { art: 'verschoben'; pfad: RelPfad } | { art: 'papierkorb' } | { art: 'weg' };

export interface FehlerAngaben {
  verbleib?: Verbleib;
  /** Dateien, die ein anderes Gerät inzwischen geändert oder dazugelegt hat. */
  geaendert?: RelPfad[];
  /** Bei `zu_gross`: Größengrenze des Speichers in Bytes, wenn er sie nennt. */
  grenze?: number;
  /** Bei `zu_gross`: Größe der Datei in Bytes, wenn der Speicher sie kennt. */
  groesse?: number;
  /**
   * Bei `zu_gross`: Grenze der ganzen Anfrage in Bytes (Text samt Grundlage), wenn der Dienst nur sie gemessen hat und
   * über die Datei selbst nichts weiß.
   */
  anfrageGrenze?: number;
  /** Bei `zu_gross`: Name des Speichers, der ablehnt, wenn es nicht der Sync-Dienst selbst ist (etwa die Cloud). */
  speicher?: string;
}

/** Angaben, die eine endgültige Ablehnung erklären; ein Zusammenstoß "abgelehnt" behält sie. */
export type AblehnungsAngaben = Pick<FehlerAngaben, 'grenze' | 'groesse' | 'anfrageGrenze' | 'speicher'>;

/** Die Angaben, die eine Ablehnung erklären; undefined, wenn es keine gibt. */
export function ablehnungsAngaben(angaben: FehlerAngaben | undefined): AblehnungsAngaben | undefined {
  const { grenze, groesse, anfrageGrenze, speicher } = angaben ?? {};
  const auswahl: AblehnungsAngaben = {};
  if (grenze !== undefined) auswahl.grenze = grenze;
  if (groesse !== undefined) auswahl.groesse = groesse;
  if (anfrageGrenze !== undefined) auswahl.anfrageGrenze = anfrageGrenze;
  if (speicher !== undefined) auswahl.speicher = speicher;
  return Object.keys(auswahl).length > 0 ? auswahl : undefined;
}

/**
 * Eine Handlung im Baum, wie Nutzer sie sehen: Seite anlegen, umbenennen, verschieben und so weiter. Sie kann
 * aus mehreren Schritten der Ablage bestehen (Datei, Unterseiten, Anhänge); alle Schritte tragen dieselbe Kennung.
 * Ablagen, die Umbauten vormerken, zeigen und klären sie je Handlung.
 */
export type VorgangsArt = 'seite' | 'notiz' | 'ordner' | 'stapel' | 'heft' | 'umbenennen' | 'verschieben' | 'kopieren' | 'papierkorb';

export interface Vorgang {
  id: string;
  art: VorgangsArt;
  /** Titel dessen, was sich ändert. */
  titel: string;
  /** Beim Umbenennen der neue Titel, beim Verschieben der Titel des neuen Orts (leer heißt oberste Ebene). */
  ziel?: string;
}

export interface UmbauOptionen {
  vorgang?: Vorgang;
  /**
   * Nur, solange der Ordner leer ist (Papierkorb): das Wegräumen eines leer gewordenen Unterseiten-Ordners. Liegt
   * inzwischen etwas darin (etwa von einem anderen Gerät), bleibt er ohne Frage stehen.
   */
  nurLeer?: boolean;
}

export type Ergebnis<T> = { ok: true; wert: T } | { ok: false; fehler: AblageFehler };

/**
 * Antwort eines Schreibvorgangs mit Zusammenführen (Ablage "zentral"): Weicht `text` vom gesendeten ab, hat der Dienst
 * Änderungen anderer Geräte eingearbeitet; das Dokument übernimmt ihn. `wartet`: Der Speicher hat den Text noch nicht
 * angenommen, er liegt nur im Gerät (Ausgang) und geht später hinaus; bis dahin ist er keine Basis.
 */
export interface Zusammengefuehrt {
  text: string;
  zusammengefuehrt: boolean;
  wartet?: boolean;
}

/**
 * Ein gelesener Text. `bestaetigt` nur, wenn der Text bisher nur im Gerät liegt (Ausgang der Ablage "zentral"): der
 * zuletzt angenommene Text, auf dem er beruht, leer ohne einen. Sonst hat der Speicher den Text geliefert.
 */
export interface GelesenerText {
  text: string;
  fassung: Fassung;
  bestaetigt?: string;
}

/** Ein Stück einer Datei; `fassung.groesse` nennt die Größe der ganzen. */
export interface Stueck {
  daten: Uint8Array;
  fassung: Fassung;
}

/** Anfang einer Datei als Text: Ein am Ende angeschnittenes Zeichen fällt weg, statt als Ersatzzeichen zu erscheinen. */
export function anfangAlsText(daten: Uint8Array, bytes: number): string {
  return new TextDecoder('utf-8', { ignoreBOM: true }).decode(daten.subarray(0, bytes), { stream: true });
}

export const gut = <T>(wert: T): Ergebnis<T> => ({ ok: true, wert });
export const schlecht = <T = never>(art: FehlerArt, pfad?: RelPfad, ursache?: unknown): Ergebnis<T> => ({
  ok: false,
  fehler: { art, pfad, ursache: ursache === undefined ? undefined : String(ursache) },
});

export interface SchreibOptionen {
  /** Fassung beim Lesen; weicht die Datei ab, liefert Schreiben `konflikt`. */
  erwartet?: Fassung;
  /** Datei darf noch nicht existieren (sonst `existiert_schon`). */
  neu?: boolean;
  /** Text, auf dem die Änderung beruht (für das Zusammenführen ohne Konflikt in der Ablage "zentral"). */
  basisText?: string;
  /**
   * Handlung, zu der eine neue Datei gehört (mit `neu`): Trifft sie später auf eine vorhandene, wird gefragt.
   * Mit `neu` entsteht eine neue Seite; sie beginnt ohne Spiegel (Kommentare einer früheren, `begleitdateien.ts`).
   */
  vorgang?: Vorgang;
  /**
   * Rückruf, sobald der Text dauerhaft im Gerät liegt und hinausgehen wird, auch wenn die Antwort des Speichers noch
   * aussteht (Ablage mit Ausgang). Ab da darf der nächste Schreibvorgang derselben Datei auf diesem Text
   * aufbauen. Ablagen ohne Ausgang rufen ihn nicht; bei ihnen ist der Text erst mit dem Ende des Schreibens abgelegt.
   */
  abgelegt?: () => void;
}

export interface Arbeitsbereich {
  /** Kennung, unter der der Bereich in "Zuletzt geöffnet" wiedergefunden wird (UUID). */
  readonly id: string;
  /** Anzeigename, meist der Ordnername. */
  readonly name: string;
  readonly art: AblageArt;
  readonly faehigkeiten: Faehigkeiten;
  /** Im Einzeldatei-Modus der Pfad der Datei, sonst undefined. */
  readonly einzeldatei?: RelPfad;

  auflisten(ordner: RelPfad, optionen?: { rekursiv?: boolean }): Promise<Ergebnis<Eintrag[]>>;
  info(pfad: RelPfad): Promise<Ergebnis<Eintrag>>;

  leseText(pfad: RelPfad): Promise<Ergebnis<GelesenerText>>;
  leseBinaer(pfad: RelPfad): Promise<Ergebnis<{ daten: Uint8Array; fassung: Fassung }>>;
  /**
   * Höchstens die ersten `bytes` Bytes als Text (ein dort angeschnittenes Zeichen fällt weg) und die Fassung der ganzen
   * Datei (Kopf einer Handschrift-Notiz für den Seitenbaum). Liest nie die ganze Datei durchs Netz und legt
   * nichts für die Zeit ohne Netz ab; ohne Verbindung hilft nur, was ohnehin im Gerät liegt.
   */
  leseAnfang(pfad: RelPfad, bytes: number): Promise<Ergebnis<{ text: string; fassung: Fassung }>>;
  /**
   * Höchstens `bytes` Bytes ab der Stelle `von` und die Fassung der ganzen Datei (sehr große Dateien). Hinter
   * dem Ende kommt nichts. Wie `leseAnfang` geht nur das Stück durchs Netz, und nichts davon bleibt im Gerät liegen.
   */
  leseStueck(pfad: RelPfad, von: number, bytes: number): Promise<Ergebnis<Stueck>>;
  /** Adresse zum Anzeigen (Bild, Video, PDF). Gilt bis `freigeben` oder Schließen des Bereichs. */
  anzeigeUrl(pfad: RelPfad): Promise<Ergebnis<string>>;

  schreibeText(pfad: RelPfad, text: string, optionen?: SchreibOptionen): Promise<Ergebnis<Fassung & Partial<Zusammengefuehrt>>>;
  schreibeBinaer(pfad: RelPfad, daten: Uint8Array, optionen?: SchreibOptionen): Promise<Ergebnis<Fassung>>;

  /** `optionen.vorgang` nennt die Handlung, zu der ein Umbau gehört; nur Ablagen, die Umbauten vormerken, nutzen sie. */
  ordnerAnlegen(pfad: RelPfad, optionen?: UmbauOptionen): Promise<Ergebnis<void>>;
  /**
   * Verschiebt oder benennt um (Ziel ist der vollständige neue Pfad). Ordner samt Inhalt. Der Spiegel unter
   * `.klartext/` (Kommentare) zieht im selben Zug mit (`begleitdateien.ts`).
   */
  verschieben(pfad: RelPfad, ziel: RelPfad, optionen?: UmbauOptionen): Promise<Ergebnis<RelPfad>>;
  /** Kopiert Datei oder Ordner; das Ziel beginnt ohne Spiegel (`begleitdateien.ts`). */
  kopieren(pfad: RelPfad, ziel: RelPfad, optionen?: UmbauOptionen): Promise<Ergebnis<RelPfad>>;
  /** Nie endgültig löschen: Systempapierkorb oder `.klartext/papierkorb/`. Der Spiegel bleibt für das Zurückholen. */
  inPapierkorb(pfad: RelPfad, optionen?: UmbauOptionen): Promise<Ergebnis<void>>;

  /** Zeigt Datei oder Ordner im Dateimanager des Systems (nur wenn `faehigkeiten.imDateimanagerZeigen`). */
  imDateimanagerZeigen?(pfad: RelPfad): Promise<Ergebnis<void>>;

  /** Meldet Änderungen von außen (eigene Schreibvorgänge werden nicht gemeldet). */
  ueberwachen(rueckruf: (aenderungen: Aenderung[]) => void): () => void;

  /** Meldet einmal, dass es den Bereich beim Speicher nicht mehr gibt (auf einem anderen Gerät oder von außen gelöscht). */
  beiVerschwinden?(rueckruf: (info: BereichVerschwunden) => void): () => void;

  schliessen(): void;
}

export type AblageArt = 'browser-ordner' | 'browser-speicher' | 'zentral' | 'tauri';

export interface BereichVerschwunden {
  name: string;
  /** Liegt im Papierkorb des Speichers (sonst am Speicher vorbei gelöscht). */
  imPapierkorb: boolean;
  /** Änderungen dieses Geräts, die noch nicht beim Speicher sind; sie bleiben im Gerät bis zum Wiederherstellen. */
  ungesendet: number;
}

/**
 * Wohin ein ganzer Bereich geht: Papierkorb der Cloud, Papierkorb-Ordner im Speicher (NAS), Papierkorb im
 * Browser oder Papierkorb des Systems. Nur die beiden ersten und der Browser kennen ein Wiederherstellen in MarkdownCraft.
 */
export type PapierkorbArt = 'cloud' | 'ordner' | 'browser' | 'system';

/** Ein Eintrag aus `speicherbereiche()`: eigener Bereich eines Speichers oder ein Dokument im Speicher der App. */
export interface EigenerBereich {
  id: string;
  name: string;
  /**
   * Wie der Bereich aufgeht, wo das nicht die Art der Ablage ist: Die Ablage im Browser heißt 'browser-ordner', sobald
   * der Browser echte Ordner öffnet, ihre eigenen Bereiche liegen aber im Speicher des Browsers.
   */
  art?: AblageArt;
  /** Ein Dokument im Speicher der App, kein Bereich. */
  einzeldatei?: boolean;
}

/** Folgenvorschau zum Löschen eines eigenen Bereichs; gezählt wird in `bereich-folgen.ts`. */
export interface BereichFolgen {
  id: string;
  name: string;
  /** Wo er liegt, wenn das ein Ort ist ("Apps/MarkdownCraft/Notizen", Ordner auf dem NAS, Ordner der App). */
  ort?: string;
  papierkorb: { art: PapierkorbArt; ort?: string };
  /** Alle Einträge des Bereichs ohne `.klartext`. */
  eintraege: Eintrag[];
  /** Was außerhalb des Bereichs mitgeht (Links anderer Apps, Begleitdateien). */
  mitgenommen: { pfad: string; art: 'verweis' | 'begleiter' }[];
  /** So viele Mitnahmen mehr, die MarkdownCraft nicht sehen darf. */
  verborgen: number;
  /** Stand der Vorschau; Löschen gilt nur für genau diesen (sonst `konflikt`). */
  stand: string;
}

export interface BereichImPapierkorb {
  id: string;
  name: string;
  /** Millisekunden seit 1970. */
  geloescht: number;
  ort?: string;
}

export interface ZuletztEintrag {
  id: string;
  name: string;
  art: AblageArt;
  /** Pfad der zuletzt offenen Seite in diesem Bereich. */
  seite?: RelPfad;
  /**
   * Zuletzt geöffnete Seiten dieses Bereichs, die neueste zuerst (Stufe 7): Für die Zeit ohne Netz holt das
   * Gerät sie vor allen anderen (`zentral-bereithalten.ts`).
   */
  benutzt?: RelPfad[];
  einzeldatei?: boolean;
  zuletzt: number;
}

/**
 * Speicher, zwischen denen Nutzer frei wechseln: Lokal (Ordner auf dem Gerät, Speicher im Browser),
 * Cloud und NAS (beide über den Sync-Dienst, auf allen Geräten). Ein Speicher erscheint nur, wenn er eingerichtet ist.
 */
export interface SpeicherEintrag {
  /** Kennung im Pfad der Adresse: 'lokal', 'cloud', 'nas' (aus dem Dienst). */
  id: string;
  name: string;
  /** Font-Awesome-Klassen. */
  symbol: string;
  /** Kurz, wo die Daten liegen ("Nur dieses Gerät", "Alle Geräte"). */
  ort: string;
  ablage: Ablage;
  /** Erreichbar (für die Zustandslampe); lokale Speicher sind immer erreichbar. */
  erreichbar: boolean;
  /** Gehört einer anderen App: keine Auswahl bietet ihn an, geöffnet wird er nur über eine Adresse von dort. */
  fremd?: boolean;
}

export interface SpeicherRegister {
  liste(): SpeicherEintrag[];
  nach(id: string): SpeicherEintrag | undefined;
  /** Neu einlesen (etwa nach Änderung der Anbindung oder bei Wiederverbindung). */
  aktualisieren(): Promise<void>;
  beiAenderung(rueckruf: () => void): () => void;
}

/** Einstieg in die Ablage einer Plattform. Genau eine Umsetzung wird in `ablage/index.ts` gewählt. */
export interface Ablage {
  readonly art: AblageArt;
  /**
   * Orte, an denen diese Ablage Bereiche und Dokumente hält (`speicherort.ts`): lokal etwa 'browser' und
   * 'ordner', bei einem zentralen Speicher seine Kennung. Danach richten sich Regeln je Speicher.
   */
  readonly orte: readonly SpeicherOrt[];
  /** Kann echte Ordner und Dateien öffnen (sonst nur Speicher im Browser). */
  readonly echteDateien: boolean;
  zuletzt(): Promise<ZuletztEintrag[]>;
  vergessen(id: string): Promise<void>;
  ordnerWaehlen(): Promise<Ergebnis<Arbeitsbereich>>;
  dateiWaehlen(): Promise<Ergebnis<Arbeitsbereich>>;
  /** Ob ein zuletzt geöffneter Bereich ohne Nutzergeste wieder aufgeht ('erteilt'), einen Klick braucht ('nachfragen'), abgelehnt wurde oder fehlt. */
  berechtigung?(id: string): Promise<'erteilt' | 'nachfragen' | 'verweigert' | 'fehlt'>;
  /** Darf eine Nutzergeste brauchen (Berechtigung im Browser), also nur aus einem Klick aufrufen. */
  wiederOeffnen(id: string): Promise<Ergebnis<Arbeitsbereich>>;
  /** Merkt die zuletzt offene Seite eines Bereichs. */
  merkeSeite(id: string, seite: RelPfad | undefined): Promise<void>;
  /**
   * Der Bereich ist jetzt offen. Erst hier kommt er in "Zuletzt geöffnet": Wählen, Hineinziehen und
   * Wiederholen holen nur den Bereich, und das Öffnen kann danach noch ausbleiben, etwa wenn die Rückfrage zum
   * Speichern abgebrochen wird. Fehlt die Methode, führt die Plattform die Liste selbst (App) oder gar nicht.
   */
  geoeffnet?(bereich: Arbeitsbereich): Promise<void>;
  /** Neuer Bereich im Speicher des Browsers (immer verfügbar). */
  speicherbereichAnlegen(name: string): Promise<Ergebnis<Arbeitsbereich>>;
  /**
   * Eigene Bereiche dieses Speichers (für die Startseite). In der App stehen hier auch Dokumente im Speicher der App
   * (`einzeldatei`); in den Papierkorb gehen nur Bereiche.
   */
  speicherbereiche(): Promise<EigenerBereich[]>;
  /** Dateien, die per Ziehen oder Dateiverknüpfung kamen, als Bereich öffnen. */
  ausUebergabe?(daten: DataTransfer): Promise<Ergebnis<Arbeitsbereich>>;

  // ---- Eigene Bereiche löschen; die Fähigkeit ist das Vorhandensein der Methode ----
  // Nur für Bereiche aus `speicherbereiche()`: Ordner und Dateien, die MarkdownCraft nur geöffnet hat, bleiben unberührt.

  /** Folgenvorschau; leert vorher den Ausgang des Bereichs (mit Ungesendetem `abgebrochen`, Ursache `UNGESENDET`). */
  bereichFolgen?(id: string): Promise<Ergebnis<BereichFolgen>>;
  /** Legt den Bereich im Stand der Vorschau in den Papierkorb; nie endgültig. */
  bereichInPapierkorb?(id: string, stand: string): Promise<Ergebnis<BereichImPapierkorb>>;
  /** Gelöschte Bereiche, die sich in MarkdownCraft zurückholen lassen, zuletzt gelöschte zuerst. */
  bereichePapierkorb?(): Promise<BereichImPapierkorb[]>;
  bereichWiederherstellen?(id: string): Promise<Ergebnis<{ id: string; name: string }>>;
  /** Inhalt eines Bereichs im Papierkorb, für die Folgenvorschau des endgültigen Löschens (wie `bereichEndgueltigLoeschen`). */
  bereichPapierkorbInhalt?(id: string): Promise<Ergebnis<Eintrag[]>>;
  /** Löscht genau diese Bereiche aus dem Papierkorb endgültig (nur wo MarkdownCraft den Papierkorb selbst führt). */
  bereichEndgueltigLoeschen?(ids: string[]): Promise<Ergebnis<number>>;
}

/** `ursache` von `abgebrochen`, wenn vor dem Löschen eines Bereichs noch Änderungen dieses Geräts ausstehen. */
export const UNGESENDET = 'ungesendet';
