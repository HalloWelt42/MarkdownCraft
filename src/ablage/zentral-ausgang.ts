/**
 * Ausgang der Ablage "zentral": jeder Schreibvorgang und jeder vorgemerkte Umbau wird zuerst im Gerät
 * vermerkt und dann gesendet.
 *
 * - Jeder Eintrag hat eine Stelle (`folge`). Was einander berührt (derselbe Pfad, ein Ordner darüber oder darunter,
 *   Umbauten derselben Handlung), geht in dieser Reihenfolge hinaus; Unabhängiges hält einander nicht auf
 *   (`zentral-umbau.ts`). Je Bereich sendet ein Lauf einen Eintrag nach dem anderen.
 * - Ein Schreibvorgang nimmt neueren Text derselben Datei auf, solange kein späterer Umbau sie berührt; seine Basis
 *   (Fassung und Text des letzten Stands beim Dienst) bleibt, damit das Zusammenführen alle Änderungen dieses Geräts
 *   sieht. Kam während des Sendens Neueres, bleibt der Eintrag mit der Antwort als neuer Basis. Wer einreiht, bekommt
 *   die Antwort auf genau seinen Stand, auch wenn ein zweiter Aufrufer schon Neueres angehängt hat.
 * - Jedes Senden eines Textes ist eine Sendung mit eigener Kennung, die vor dem Senden am Eintrag liegt.
 *   Bleibt die Antwort aus (neu geladen, Zeitlimit, Verbindung abgerissen), wiederholt der nächste Versuch, auch in
 *   einem neuen Tab, genau diese Sendung, bevor Neueres hinausgeht; der Dienst schreibt keine Kennung zweimal. Erst mit
 *   der Antwort steht fest, worauf Neueres beruht.
 * - Ohne Verbindung bleibt alles im Gerät. Ein Zeitgeber versucht es mit wachsendem Abstand erneut; Wiederverbinden,
 *   Fensterfokus und `online` senden sofort. Was der Dienst gerade nicht annimmt, hält Unabhängiges nicht auf.
 * - Nimmt der Dienst einen Umbau oder eine neu angelegte Seite nicht an, weil sich beim Speicher inzwischen etwas
 *   geändert hat (Ziel belegt, Quelle weg, von einem anderen Gerät geändert, Name ungültig), ist das ein Zusammenstoß:
 *   Der Eintrag bleibt mit dessen Art und wartet samt allem, was ihn berührt, bis Nutzer gewählt haben. Nichts wird
 *   still verworfen. Was dann geschieht, regelt `zentral-umbauten.ts` über `umbauen`.
 * - Lehnt der Speicher endgültig ab (voll, zu groß, keine Berechtigung), entfernt das nie die einzige Kopie eines
 *   Inhalts: Jeder Eintrag bleibt mit seinem Inhalt als Zusammenstoß "abgelehnt" im Gerät, bei bestehenden
 *   wie bei neuen Seiten (`istAbgelehnt`, `abgelehntHalten`). Neuer Inhalt derselben Datei ist ein neuer Versuch; eine
 *   Handlung lässt sich wiederholen. Gehaltenes hält keinen Umbau auf; geht der hinaus, zieht es mit ihm mit
 *   (`gehaltenNachziehen`), und verworfen wird es nur, wenn Neueres derselben Kette folgt (`zentral-umbau.ts`).
 *   "Voll" ist vorübergehend: Solche Texte gehen beim Wiederverbinden, beim Start und in wachsenden Abständen wieder
 *   hinaus, je Anlass ein Versuch (`vollVersuchen`). "Zu groß" und alles andere bleibt, bis neuer Inhalt kommt.
 * - Nach dem Senden steht die Antwort (zusammengeführter Text, Fassung) im Zwischenspeicher `stand`.
 * - Dateien, die sich über ihren Inhalt ohne Verlust zusammenführen lassen (Stufe 7: Handschrift über die
 *   Kennungen der Striche und Formen, `heft.json` je Angabe), führt das Gerät selbst zusammen: Sie gehen mit
 *   `nur_auf_basis` hinaus; hat ein anderes Gerät inzwischen geschrieben, liest der Ausgang den Stand, führt zusammen
 *   und sendet auf dessen Fassung. Zeile für Zeile beim Dienst ginge dort ein Strich verloren, wenn beide Geräte
 *   dieselbe Kopfzeile ändern, oder `heft.json` wäre danach kein gültiges JSON.
 * - Tabs teilen die Datenbank, jeder Tab ist aber ein eigenes Gerät mit eigenen Einträgen. Einträge eines Tabs, der
 *   nicht mehr läuft (geschlossen, abgestürzt, Neustart), übernimmt der nächste Start. Ob ein Tab noch läuft, zeigt
 *   eine Sperre je Gerät (Web Locks); ohne Sperren übernimmt jeder Start alle fremden Einträge.
 */
import { ablehnungsAngaben, type AblageFehler, type Ergebnis, type FehlerArt, type RelPfad } from './schnittstelle';
import {
  ausgangSchluessel,
  dateiSchluessel,
  textAusDaten,
  type AusgangEintrag,
  type Erwartet,
  type OffeneSendung,
  type ZentralZwischenspeicher,
  type Zusammenstoss,
} from './zentral-zwischenspeicher';
import { Getrennt, zufallsKennung, type AenderungsAntwort, type DateiAntwort, type DienstEintrag, type SyncDienst, type TextAntwort, type TextInhalt } from './zentral-dienst';
import { ohneVerbindung } from './ausgang-anzeige';
import { beiseiteOrt } from './begleitdateien';
import { basisVorgaenger, erwartetFuerDienst, gehalten, kettenVorgaenger, nachzugVon, offenerEintrag, ueberholt, wartetAuf, zielpfade } from './zentral-umbau';
import { elternPfad, liegtIn, praefixTauschen } from '../kern/pfade';
import { alsFehler } from './fehler';

export const AUSGANG_VORGABEN = {
  /** Erster Abstand der Wiederholung ohne Verbindung. */
  wiederholenAbMs: 2_000,
  /** Größter Abstand der Wiederholung. */
  wiederholenBisMs: 30_000,
  /** So oft liest der Ausgang den Stand und führt selbst zusammen, wenn ein anderes Gerät gleichzeitig schreibt. */
  zusammenfuehrenVersuche: 4,
  /**
   * Abstände, nach denen Texte, die ein voller Speicher abgelehnt hat, wieder hinausgehen: 1, 5, 15 und 60
   * Minuten, danach stündlich (der letzte Abstand gilt weiter).
   */
  vollWiederholenMs: [60_000, 300_000, 900_000, 3_600_000],
} as const;

/**
 * Zusammenführer je Datei (`kern/zusammenfuehren.ts`): führt `eigen` mit `fremd` über `basis` zusammen; null, wenn ein
 * Stand sich nicht lesen lässt. Undefined für Dateien, die der Dienst Zeile für Zeile zusammenführt.
 */
export type ZusammenfuehrerFuer = (pfad: RelPfad) => ((basis: string, eigen: string, fremd: string) => string | null) | undefined;

export type SendeErgebnis =
  /** `ohneWirkung`: erledigt, ohne dass sich beim Dienst etwas geändert hat (ein Ordner, der nicht mehr leer ist). */
  | { art: 'gesendet'; gesendet: AusgangEintrag; text?: TextAntwort; datei?: DateiAntwort; umbau?: AenderungsAntwort; ohneWirkung?: boolean }
  | { art: 'wartet' }
  | { art: 'leer' }
  | { art: 'fehler'; fehler: AblageFehler }
  /** Der Dienst nimmt den Eintrag so nicht an; er bleibt und wartet auf eine Wahl. */
  | { art: 'zusammenstoss'; zusammenstoss: Zusammenstoss };

/**
 * Ein Sendeschritt: was hinausging (der Eintrag, bei einer Wiederholung seine Sendung ohne Antwort) und was
 * daraus folgt. Was bleibt, bemisst sich an dem, was hinausging, nicht am Eintrag.
 */
interface Schritt {
  gesendet: AusgangEintrag;
  ergebnis: SendeErgebnis;
  /** Eine Sendung ohne Antwort ging noch einmal hinaus: `gesendet` trägt einen älteren Text als der Eintrag. */
  wiederholt?: boolean;
}

/** Ein Aufrufer von `eintragSenden`: Er wartet auf die Antwort zu genau dem Stand, den er eingereiht hat. */
interface Wartender {
  stand: AusgangEintrag;
  ergebnis?: SendeErgebnis;
}

/**
 * Ein eingereihter Schreibvorgang. `nichtAbgelegt`: Das Gerät konnte ihn nicht dauerhaft ablegen (etwa Speicher des
 * Browsers voll); er liegt nur im Arbeitsspeicher. Er gilt, solange sein Aufrufer auf die Antwort wartet; bleibt die
 * aus, nimmt `zuruecknehmen` ihn wieder heraus (liefert, ob das ging), damit nichts später still hinausgeht, was die
 * Seite als nicht gespeichert meldet.
 */
export interface Eingereiht {
  eintrag: AusgangEintrag;
  nichtAbgelegt?: AblageFehler;
  zuruecknehmen?: () => Promise<boolean>;
}

/** Meldung an offene Bereiche: Eintrag gesendet, wartend, verworfen oder im Zusammenstoß. */
export interface AusgangMeldung {
  bereich: string;
  pfad: RelPfad;
  ergebnis: SendeErgebnis;
  eintrag?: AusgangEintrag;
  /**
   * Bei einem angenommenen Text: die Pfade, deren Stand beim Dienst aus ihm hervorgeht (`zielpfade`). Nur ein Dokument
   * dort beruht jetzt auf ihm, wenn es ihn übergeben oder gelesen hat.
   */
  ziele?: RelPfad[];
}

/** Sperre je Gerät: zeigt anderen Tabs, ob die Einträge eines Geräts noch einem laufenden Tab gehören. */
export interface GeraeteSperren {
  /** Hält die Sperre des Geräts, bis die zurückgegebene Funktion sie freigibt. */
  halten(geraet: string): () => void;
  /**
   * Führt `arbeit` aus, während die Sperre eines fremden Geräts gehalten wird, wenn sie frei ist (Tab läuft nicht mehr).
   * Liefert, ob die Arbeit lief.
   */
  uebernehmen(geraet: string, arbeit: () => Promise<void>): Promise<boolean>;
}

const SPERRE_VORSILBE = 'klartext-zentral-geraet:';

/** Sperren über Web Locks; null, wo der Browser sie nicht kennt. */
export function browserSperren(): GeraeteSperren | null {
  const locks = (globalThis as { navigator?: { locks?: LockManager } }).navigator?.locks;
  if (!locks) return null;
  return {
    halten(geraet) {
      let freigeben: () => void = () => undefined;
      const bisFrei = new Promise<void>((ok) => (freigeben = ok));
      void locks.request(SPERRE_VORSILBE + geraet, () => bisFrei).catch(() => undefined);
      return freigeben;
    },
    async uebernehmen(geraet, arbeit) {
      return locks.request(SPERRE_VORSILBE + geraet, { ifAvailable: true }, async (sperre) => {
        if (!sperre) return false;
        await arbeit();
        return true;
      });
    },
  };
}

export interface AusgangOptionen {
  dienst: SyncDienst;
  speicher: ZentralZwischenspeicher;
  uhr?: () => number;
  wiederholenAbMs?: number;
  wiederholenBisMs?: number;
  /** Sperren je Gerät; Vorgabe sind die Web Locks des Browsers, null schaltet sie ab. */
  sperren?: GeraeteSperren | null;
  /** Dateien, die das Gerät selbst zusammenführt (Stufe 7); ohne Angabe führt der Dienst alles zusammen. */
  zusammenfuehrer?: ZusammenfuehrerFuer;
  /** Abstände für Texte, die ein voller Speicher abgelehnt hat (`AUSGANG_VORGABEN.vollWiederholenMs`). */
  vollWiederholenMs?: readonly number[];
}

export type NeuerEintrag = Omit<AusgangEintrag, 'nummer' | 'seit' | 'zeit' | 'geraet' | 'folge'>;

/**
 * Was `umbauen` an einem Bereich ändern darf. Läuft ohne Pause: Kein Senden und kein Schreibvorgang kommt
 * dazwischen; danach legt der Ausgang alles dauerhaft ab und sendet weiter.
 */
export interface AusgangKasten {
  /** Einträge des Bereichs in ihrer Reihenfolge (Stand bei Beginn, mit dem, was der Kasten schon geändert hat). */
  eintraege(): AusgangEintrag[];
  /** Hängt einen Eintrag hinten an (neue Stelle). */
  anhaengen(e: NeuerEintrag): AusgangEintrag;
  /** Ersetzt einen Eintrag an seiner Stelle. */
  ersetzen(alt: AusgangEintrag, neu: AusgangEintrag): void;
  entfernen(e: AusgangEintrag): void;
}

/**
 * Fehler, nach denen erneutes Senden desselben Inhalts nichts ändert (Pfad unzulässig, zu groß, Speicher voll). Der
 * Eintrag bleibt mit seinem Inhalt als Zusammenstoß "abgelehnt" (`abgelehnt`) und wird gemeldet; er geht erst mit neuem
 * Inhalt oder auf "Wiederholen" wieder hinaus. Alles andere (auch "unbekannt") wird später erneut gesendet. Auch
 * `bereich_weg`: Liegt der Bereich im Papierkorb, bleibt die Änderung im Gerät und geht nach dem Wiederherstellen raus.
 */
const ENDGUELTIG = new Set(['ungueltiger_name', 'keine_berechtigung', 'ablage_voll', 'zu_gross', 'nicht_gefunden', 'existiert_schon', 'abgebrochen']);

/**
 * Endgültige Ablehnungen, die vorübergehen: Ist der Speicher voll, kann er später wieder Platz haben. Solche
 * Texte gehen von selbst wieder hinaus (`vollVersuchen`); "zu groß" bleibt, bis sich die Seite ändert.
 */
const VORUEBERGEHEND: ReadonlySet<FehlerArt> = new Set(['ablage_voll']);

/** Ein gehaltener Text, den ein voller Speicher abgelehnt hat. */
const istVoll = (e: AusgangEintrag): boolean => gehalten(e) && VORUEBERGEHEND.has(e.zusammenstoss?.fehler ?? 'unbekannt');

const schluesselVon = (e: Pick<AusgangEintrag, 'bereich' | 'folge'>): string => `${e.bereich}\n${e.folge ?? 0}`;

export class Ausgang {
  private readonly eintraege = new Map<string, AusgangEintrag>();
  private readonly beobachter = new Set<(m: AusgangMeldung) => void>();
  private readonly neuordnungBeobachter = new Set<(bereich: string) => void>();
  private readonly bereit: Promise<void>;
  private readonly uhr: () => number;
  private readonly abMs: number;
  private readonly bisMs: number;
  private abstand: number;
  private zeitgeber: ReturnType<typeof setTimeout> | undefined;
  private nummer = 0;
  private letzteFolge = 0;
  private sendetAlles: Promise<void> | null = null;
  private readonly laeufe = new Map<string, Promise<boolean>>();
  private readonly nochmal = new Set<string>();
  private readonly riegel = new Map<string, Promise<unknown>>();
  /** Wer auf die Antwort zu einem Stand wartet (`eintragSenden`), je Stelle. */
  private readonly wartende = new Map<string, Set<Wartender>>();
  private readonly imFlug = new Set<string>();
  /**
   * Was der Dienst von einem Texteintrag angenommen hat, der danach aus dem Ausgang ging: gesendeter Text und die Basis,
   * auf der er beruhte (`einreihen` mit `auf`). Hängt am Eintrag selbst und vergeht mit ihm.
   */
  private readonly angenommeneTexte = new WeakMap<AusgangEintrag, { basisText: string; text: string }>();
  /** Gehaltene Texte, die beim nächsten Durchgang einmal hinausgehen dürfen (voller Speicher, `vollVersuchen`). */
  private readonly freigegeben = new Set<string>();
  private vollZeitgeber: ReturnType<typeof setTimeout> | undefined;
  private vollStufe = 0;
  private readonly vollAbstaende: readonly number[];
  private readonly geraet: string;
  private readonly sperren: GeraeteSperren | null;
  private readonly abbauen: (() => void)[] = [];
  /** Steigt mit jeder Änderung; so erkennt die Projektion, ob sie noch gilt. */
  stand = 0;
  /** Nach einem gesendeten Umbau, bevor gemeldet wird (Zwischenspeicher des Baums nachführen). */
  nachUmbau: ((e: AusgangEintrag) => Promise<void>) | null = null;
  /** Ergänzt einen Zusammenstoß, bevor er gemeldet wird (etwa einen freien Namen, `zentral-umbauten.ts`). */
  zusammenstossErgaenzen: ((e: AusgangEintrag, z: Zusammenstoss) => Promise<Zusammenstoss>) | null = null;

  constructor(private readonly o: AusgangOptionen) {
    this.uhr = o.uhr ?? (() => Date.now());
    this.abMs = o.wiederholenAbMs ?? AUSGANG_VORGABEN.wiederholenAbMs;
    this.bisMs = o.wiederholenBisMs ?? AUSGANG_VORGABEN.wiederholenBisMs;
    this.abstand = this.abMs;
    this.vollAbstaende = o.vollWiederholenMs ?? AUSGANG_VORGABEN.vollWiederholenMs;
    this.geraet = o.dienst.geraet;
    this.sperren = o.sperren === undefined ? browserSperren() : o.sperren;
    if (this.sperren) this.abbauen.push(this.sperren.halten(this.geraet));
    this.bereit = this.laden();
    this.abbauen.push(
      o.dienst.beiVerbindung((z) => {
        if (z !== 'verbunden' || this.eintraege.size === 0) return;
        this.vollVersuchen();
        this.jetztVersuchen();
      }),
    );
  }

  /** Übernimmt die Einträge von Geräten (Tabs), die nicht mehr laufen. */
  private async laden(): Promise<void> {
    const alle = await this.o.speicher.ausgang.alle().catch(() => [] as AusgangEintrag[]);
    // Geräte in der Reihenfolge ihres ersten Eintrags: Was früher entstand, geht früher hinaus.
    const erster = new Map<string, number>();
    for (const e of alle) if (e.geraet !== this.geraet) erster.set(e.geraet, Math.min(erster.get(e.geraet) ?? Infinity, e.folge ?? e.seit));
    const fremde = [...erster.keys()].sort((a, b) => erster.get(a)! - erster.get(b)!);
    for (const geraet of fremde) {
      let unterSeinemNamen = false;
      const arbeit = async () => {
        unterSeinemNamen = await this.uebernehmen(geraet);
      };
      await (this.sperren ? this.sperren.uebernehmen(geraet, arbeit) : arbeit()).catch(() => undefined);
      // Liegt etwas weiter unter seinem Namen im Gerät, gehört es jetzt diesem Tab: Kein anderer übernimmt es noch einmal.
      if (unterSeinemNamen && this.sperren) this.abbauen.push(this.sperren.halten(geraet));
    }
    // Basen eines älteren Baus auf den bestätigten Stand bringen, je Tab, der sie schrieb (auch über frühere Starts
    // hinweg); Gehaltenes, das Neueres derselben Kette überholt hat (auch aus übernommenen Einträgen), entfällt jetzt.
    for (const bereich of new Set(this.liste().map((e) => e.bereich))) await this.aendern(bereich, basenUeberfuehren, true);
    if (this.eintraege.size === 0) return;
    this.planen();
    this.vollVersuchen(true);
    this.vollPlanen();
  }

  /**
   * Liest die Einträge eines verwaisten Geräts frisch und macht sie zu eigenen, in ihrer Reihenfolge, samt Sendungen
   * ohne Antwort. Offene Texte derselben Datei und derselben Kette fasst es zusammen (der neuere Text gilt,
   * die ältere Basis bleibt und mit ihr deren Sendung;: das Gerät allein sagt nach einem früheren Übernehmen
   * nicht mehr, von welchem Tab ein Eintrag kam); Umbauten und alles, was vor einem Umbau steht, bleiben, wie sie
   * sind. Einträge eines anderen Geräts (zweiter Tab ohne Netz) fasst es nie zusammen: Jeder beruht auf seiner eigenen
   * Basis, der Dienst führt sie zusammen, und eine zweite neue Seite am selben Ort wird ein Zusammenstoß statt eines
   * stillen Überschreibens. Jeder übernommene Eintrag behält den Tab, der ihn schrieb (`ursprung`), auch unter neuem
   * Namen. Liefert, ob etwas weiter unter dem Namen des verwaisten Tabs im Gerät liegt (voll).
   */
  private async uebernehmen(geraet: string): Promise<boolean> {
    const alle = await this.o.speicher.ausgang.alle();
    const verwaist = alle
      .filter((e) => e.geraet === geraet)
      .sort((a, b) => (a.folge ?? a.seit) - (b.folge ?? b.seit) || a.zeit - b.zeit || a.nummer - b.nummer);
    const kette = new Set<AusgangEintrag>();
    let unterSeinemNamen = false;
    for (const alt of verwaist) {
      const offen = alt.art === 'umbau' ? undefined : offenerEintrag(this.liste(alt.bereich), alt.pfad);
      const vorher = offen && kette.has(offen) && dieselbeKette(offen, alt) ? offen : undefined;
      const eintrag: AusgangEintrag = vorher
        ? { ...alt, geraet: vorher.geraet, ursprung: herkunft(vorher), nummer: ++this.nummer, folge: vorher.folge, seit: vorher.seit, basis: vorher.basis, basisText: vorher.basisText, basisBestaetigt: vorher.basisBestaetigt, offen: vorher.offen }
        : { ...alt, geraet: this.geraet, ursprung: herkunft(alt), nummer: ++this.nummer, folge: this.freieFolge(alt.bereich, alt.folge ?? alt.seit) };
      // Erst im Gerät ablegen, dann übernehmen; dann erst das Alte entfernen. Kann das Gerät nichts mehr ablegen (voll),
      // übernimmt der Tab den Eintrag unter dem Namen des verwaisten Tabs, so wie er im Gerät liegt: Alles, was ihn
      // später ändert, sendet oder entfernt, trifft genau diesen Eintrag, und nichts liegt nur im Arbeitsspeicher.
      const abgelegt = await this.o.speicher.ausgang.schreiben(ausgangSchluessel(eintrag), eintrag).then(
        () => true,
        () => false,
      );
      const uebernommen = abgelegt ? eintrag : { ...alt, nummer: ++this.nummer };
      if (!abgelegt && (alt.folge === undefined || this.eintraege.has(schluesselVon(uebernommen)))) break;
      this.eintraege.set(schluesselVon(uebernommen), uebernommen);
      if (abgelegt && vorher) kette.delete(vorher);
      kette.add(uebernommen);
      this.letzteFolge = Math.max(this.letzteFolge, uebernommen.folge ?? 0);
      if (!abgelegt) unterSeinemNamen = true;
      else if (ausgangSchluessel(alt) !== ausgangSchluessel(eintrag)) await this.o.speicher.ausgang.entfernen(ausgangSchluessel(alt)).catch(() => undefined);
    }
    this.stand++;
    return unterSeinemNamen;
  }

  /**
   * Basis eines neuen Eintrags, wenn der Dienst `auf` angenommen hat, nachdem der Schreibende seine Basis nannte: der
   * angenommene Text, sofern die genannte Basis die war, auf der `auf` beruhte. `angenommeneTexte` kennt nur Einträge,
   * die nach der Annahme aus dem Ausgang gingen; liegt `auf` noch dort, gilt die genannte Basis.
   */
  private basisNachAnnahme(neu: NeuerEintrag, auf?: AusgangEintrag): Partial<AusgangEintrag> {
    const angenommen = auf && this.angenommeneTexte.get(auf);
    if (!angenommen || (neu.basisText ?? '') !== angenommen.basisText) return {};
    return { basis: undefined, basisText: angenommen.text, nurAnlegen: undefined };
  }

  private freieFolge(bereich: string, wunsch: number): number {
    let f = Math.max(1, Math.floor(wunsch));
    while (this.eintraege.has(`${bereich}\n${f}`)) f++;
    return f;
  }

  private neueFolge(): number {
    this.letzteFolge = Math.max(this.uhr(), this.letzteFolge + 1);
    return this.letzteFolge;
  }

  /** Wartet, bis die gemerkten Einträge geladen sind. */
  geladen(): Promise<void> {
    return this.bereit;
  }

  // ---- Abfragen (synchron, für Anzeige und Lesen) ----

  /** Der Schreibvorgang einer Datei, der neuere Änderungen aufnimmt (`offenerEintrag`). */
  eintrag(bereich: string, pfad: RelPfad): AusgangEintrag | undefined {
    return offenerEintrag(this.liste(bereich), pfad);
  }

  /** Alle Einträge (eines Bereichs) in ihrer Reihenfolge. */
  liste(bereich?: string): AusgangEintrag[] {
    const alle = [...this.eintraege.values()].filter((e) => bereich === undefined || e.bereich === bereich);
    return alle.sort((a, b) => (a.folge ?? 0) - (b.folge ?? 0) || a.nummer - b.nummer);
  }

  /** Liegt dieser Eintrag noch im Ausgang (nicht gesendet, nicht verworfen)? */
  enthaelt(e: AusgangEintrag): boolean {
    return this.eintraege.get(schluesselVon(e)) === e;
  }

  /** Wird dieser Eintrag gerade gesendet? */
  inFlug(e: AusgangEintrag): boolean {
    return this.imFlug.has(schluesselVon(e));
  }

  /** Wartet der Eintrag auf einen Zusammenstoß davor (er selbst oder etwas, auf das er wartet, braucht eine Wahl)? */
  wartetAufWahl(e: AusgangEintrag): boolean {
    const liste = this.liste(e.bereich);
    const stelle = liste.indexOf(e);
    if (stelle < 0) return false;
    const haengt = new Set<AusgangEintrag>();
    for (let i = 0; i <= stelle; i++) {
      const x = liste[i];
      if (x.zusammenstoss || liste.slice(0, i).some((y) => haengt.has(y) && wartetAuf(x, y))) haengt.add(x);
    }
    return haengt.has(e);
  }

  beiAenderung(rueckruf: (m: AusgangMeldung) => void): () => void {
    this.beobachter.add(rueckruf);
    return () => this.beobachter.delete(rueckruf);
  }

  /** Rückruf, wenn sich der Ausgang eines Bereichs ohne Senden ändert (Umbau vorgemerkt, gewählt, Zusammenstoß). */
  beiNeuordnung(rueckruf: (bereich: string) => void): () => void {
    this.neuordnungBeobachter.add(rueckruf);
    return () => this.neuordnungBeobachter.delete(rueckruf);
  }

  // ---- Einreihen und Senden ----

  /**
   * Vermerkt einen Schreibvorgang; ein offener Eintrag derselben Datei nimmt ihn auf und behält seine Basis und eine
   * Sendung ohne Antwort, auch während diese gerade unterwegs ist. Hatte der Speicher den bisherigen
   * Inhalt abgelehnt, ist der neue ein neuer Versuch. Kehrt zurück, wenn er dauerhaft im Gerät liegt (festgeschrieben)
   * oder das gescheitert ist.
   *
   * `auf`: der offene Eintrag, den der Schreibende beim Nennen seiner Basis vor sich hatte und auf dem sein Text aufbaut.
   * Hat der Dienst ihn inzwischen angenommen und ist er fort, beruht der neue Eintrag auf dem angenommenen Text, nicht
   * auf der genannten, inzwischen überholten Basis (wie Neueres, das während des Sendens kam, `nachher`). Sonst brächte
   * der Dienst den angenommenen Text ein zweites Mal ein.
   */
  async einreihen(neu: NeuerEintrag, auf?: AusgangEintrag): Promise<Eingereiht> {
    await this.bereit;
    const vorher = this.eintrag(neu.bereich, neu.pfad);
    const jetzt = this.uhr();
    const eintrag: AusgangEintrag = vorher
      ? {
          ...vorher,
          art: neu.art,
          text: neu.text,
          daten: neu.daten,
          nummer: ++this.nummer,
          zeit: jetzt,
          zusammenstoss: vorher.zusammenstoss?.art === 'abgelehnt' ? undefined : vorher.zusammenstoss,
        }
      : { ...neu, ...this.basisNachAnnahme(neu, auf), geraet: this.geraet, nummer: ++this.nummer, folge: this.neueFolge(), seit: jetzt, zeit: jetzt, ...this.ketteFuer(neu), basisBestaetigt: true };
    this.eintraege.set(schluesselVon(eintrag), eintrag);
    this.stand++;
    const nichtAbgelegt = await this.o.speicher.ausgang.schreiben(ausgangSchluessel(eintrag), eintrag).then(
      () => undefined,
      (f: unknown) => nichtAbgelegtWeil(f, neu.pfad),
    );
    if (!nichtAbgelegt) return { eintrag };
    return { eintrag, nichtAbgelegt, zuruecknehmen: () => this.zuruecknehmen(eintrag, vorher) };
  }

  /**
   * Nimmt einen Schreibvorgang zurück, den das Gerät nicht ablegen konnte und auf den keine Antwort kam (`Eingereiht`):
   * Der Eintrag steht wieder so da wie vor ihm, im Gerät liegt er ohnehin noch so. Das geht nur, solange mit ihm nichts
   * hinausging und nichts beantwortet wurde; sonst hat der Dienst ihn vielleicht schon, und er bleibt (false).
   */
  private zuruecknehmen(eintrag: AusgangEintrag, vorher: AusgangEintrag | undefined): Promise<boolean> {
    return this.exklusiv(eintrag.bereich, async () => {
      const schluessel = schluesselVon(eintrag);
      if (this.eintraege.get(schluessel) !== eintrag || eintrag.offen !== vorher?.offen) return false;
      if (vorher) this.eintraege.set(schluessel, vorher);
      else this.eintraege.delete(schluessel);
      this.stand++;
      return true;
    });
  }

  /**
   * Kette eines neuen Eintrags: die des Eintrags, dessen Inhalt dieser Tab hier weiterschreibt
   * (`kettenVorgaenger`), sonst eine neue. Schreibt er eine Kopie weiter, die noch aussteht, nennt `kopieVon` die Kette
   * ihrer Quelle (`basisVorgaenger`).
   */
  private ketteFuer(neu: NeuerEintrag): Pick<AusgangEintrag, 'kette' | 'kopieVon'> {
    if (neu.kette) return { kette: neu.kette };
    const liste = this.liste(neu.bereich);
    const vorgaenger = kettenVorgaenger(liste, neu.pfad);
    if (vorgaenger?.kette) return { kette: vorgaenger.kette };
    const quelle = vorgaenger ? undefined : basisVorgaenger(liste, neu.pfad)?.kette;
    return { kette: neueKette(), ...(quelle ? { kopieVon: quelle } : {}) };
  }

  /**
   * Ändert den Ausgang eines Bereichs (nach einer Wahl umschreiben, zurücknehmen). Wartet, bis kein Eintrag
   * des Bereichs mehr unterwegs ist, und hält das Senden so lange an.
   */
  umbauen<T>(bereich: string, arbeit: (k: AusgangKasten) => T): Promise<T> {
    return this.exklusiv(bereich, () => this.aendern(bereich, arbeit));
  }

  /**
   * Wie `umbauen`, aber ohne auf Laufendes zu warten (Umbau vormerken, auch wenn gerade etwas hinausgeht): Anhängen geht
   * immer, einen Eintrag, der gerade unterwegs ist, ändert es nicht (`inFlug`).
   */
  sofortUmbauen<T>(bereich: string, arbeit: (k: AusgangKasten) => T): Promise<T> {
    return this.aendern(bereich, arbeit);
  }

  /**
   * Führt `arbeit` am Ausgang eines Bereichs aus; danach entfällt Gehaltenes, das Neueres derselben Kette überholt hat
   * (`ueberholt`), und alles wird dauerhaft abgelegt. `beimLaden`: noch während des Ladens (ohne auf ihn zu warten).
   */
  private async aendern<T>(bereich: string, arbeit: (k: AusgangKasten) => T, beimLaden = false): Promise<T> {
    if (!beimLaden) await this.bereit;
    const geschrieben = new Map<string, AusgangEintrag>();
    const entfernt: AusgangEintrag[] = [];
    const unterwegs = (e: AusgangEintrag) => {
      if (this.inFlug(e)) throw new Error('Ein Eintrag, der gerade gesendet wird, lässt sich nicht ändern.');
    };
    const kasten: AusgangKasten = {
      eintraege: () => this.liste(bereich),
      anhaengen: (neu) => {
        const jetzt = this.uhr();
        const e: AusgangEintrag = { ...neu, bereich, geraet: this.geraet, nummer: ++this.nummer, folge: this.neueFolge(), seit: jetzt, zeit: jetzt };
        if (e.art !== 'umbau' && !e.kette) e.kette = neueKette();
        if (e.art !== 'umbau') e.basisBestaetigt = true;
        this.eintraege.set(schluesselVon(e), e);
        geschrieben.set(schluesselVon(e), e);
        return e;
      },
      ersetzen: (alt, neu) => {
        unterwegs(alt);
        // Ein Eintrag bleibt unter dem Namen, unter dem er im Gerät liegt (auch übernommen unter dem eines anderen Tabs).
        const e: AusgangEintrag = { ...neu, bereich, geraet: alt.geraet, folge: alt.folge, nummer: ++this.nummer };
        this.eintraege.set(schluesselVon(alt), e);
        geschrieben.set(schluesselVon(alt), e);
      },
      entfernen: (e) => {
        unterwegs(e);
        this.eintraege.delete(schluesselVon(e));
        geschrieben.delete(schluesselVon(e));
        entfernt.push(e);
      },
    };
    const wert = arbeit(kasten);
    for (const h of kasten.eintraege().filter(gehalten)) if (!this.inFlug(h) && ueberholt(kasten.eintraege(), h)) kasten.entfernen(h);
    this.stand++;
    // Im Gerät erst das Neue festschreiben, dann das Alte entfernen: Endet der Tab dazwischen, liegt ein Inhalt höchstens
    // doppelt da, nie gar nicht (etwa ein gehaltener Text auf dem Weg in den Papierkorb des Bereichs).
    for (const e of geschrieben.values()) await this.o.speicher.ausgang.schreiben(ausgangSchluessel(e), e).catch(() => undefined);
    for (const e of entfernt) {
      if (!geschrieben.has(schluesselVon(e))) await this.o.speicher.ausgang.entfernen(ausgangSchluessel(e)).catch(() => undefined);
    }
    this.neuordnungMelden(bereich);
    return wert;
  }

  /**
   * Gehaltenes zieht mit einem Umbau mit, sobald der hinausgegangen ist; vorgemerkt und wieder verworfen
   * lässt er es, wo es war. Beim Verschieben folgt es an den neuen Ort und bleibt an seiner Stelle, so nimmt es Neues
   * für diese Datei wieder auf, sobald nichts Späteres mehr dort wartet. Ist seine Seite in den Papierkorb gegangen,
   * geht es als neue Datei in den Papierkorb des Bereichs (`beiseiteOrt`). Trägt ein späterer Eintrag derselben Kette
   * Neueres, entfällt es (`nachzugVon`). Einträge, die gerade hinausgehen, bleiben, wie sie sind.
   */
  private gehaltenNachziehen(bereich: string, k: AusgangKasten, umbau: AusgangEintrag): void {
    for (const h of k.eintraege().filter(gehalten)) {
      if (this.inFlug(h)) continue;
      const nachzug = nachzugVon(k.eintraege(), h, umbau);
      if (!nachzug) continue;
      if (nachzug.art === 'ueberholt') {
        k.entfernen(h);
      } else if (nachzug.art === 'folgen') {
        const e = nachzug.eintrag;
        k.ersetzen(h, { ...e, ...(e.zusammenstoss ? { zusammenstoss: { ...e.zusammenstoss, pfad: e.pfad } } : {}) });
      } else {
        k.entfernen(h);
        const ort = this.freierBeiseiteOrt(bereich, h.pfad);
        k.anhaengen({ ...alsNeu(h, ort), nurAnlegen: true, basis: undefined, basisText: undefined, vorgang: undefined, kette: undefined });
      }
    }
  }

  /** Freier Ort im Papierkorb des Bereichs für eine gehaltene Datei, deren Seite in den Papierkorb kommt. */
  private freierBeiseiteOrt(bereich: string, pfad: RelPfad): RelPfad {
    const belegt = new Set(this.liste(bereich).map((e) => e.pfad));
    const jetzt = this.uhr();
    let nummer = 0;
    while (belegt.has(beiseiteOrt(pfad, jetzt, nummer))) nummer++;
    return beiseiteOrt(pfad, jetzt, nummer);
  }

  /** Sendet den offenen Eintrag einer Datei, sobald alles, worauf er wartet, draußen ist. */
  async senden(bereich: string, pfad: RelPfad): Promise<SendeErgebnis> {
    await this.bereit;
    const e = this.eintrag(bereich, pfad);
    if (!e) return { art: 'leer' };
    return this.eintragSenden(e);
  }

  /**
   * Sendet einen Eintrag, sobald alles, worauf er wartet, draußen ist, und liefert nach dem Lauf die Antwort auf genau
   * diesen Stand: Nimmt der Eintrag inzwischen Neueres auf, wartet dessen Aufrufer auf die Antwort zum
   * Neueren, und keiner bekommt die des anderen. Hat Neueres den Stand abgelöst, bevor er selbst hinausging, ging er mit
   * dem Neueren hinaus und bekommt dessen Antwort (`beantworten`). Ging er gar nicht hinaus (ohne Verbindung), `wartet`,
   * solange der Eintrag noch im Ausgang liegt, sonst `leer`.
   */
  async eintragSenden(e: AusgangEintrag): Promise<SendeErgebnis> {
    const schluessel = schluesselVon(e);
    const wartender: Wartender = { stand: e };
    const an = this.wartende.get(schluessel) ?? new Set<Wartender>();
    an.add(wartender);
    this.wartende.set(schluessel, an);
    try {
      await this.bereichSenden(e.bereich);
      if (wartender.ergebnis) return wartender.ergebnis;
      return this.eintraege.has(schluessel) ? { art: 'wartet' } : { art: 'leer' };
    } finally {
      an.delete(wartender);
      if (an.size === 0 && this.wartende.get(schluessel) === an) this.wartende.delete(schluessel);
    }
  }

  /**
   * Sendet alle wartenden Einträge (eines Bereichs). Ohne Verbindung hört es auf; nimmt der Dienst einen Eintrag
   * gerade nicht an (Speicher kurz weg, Fehler im Dienst), geht es mit den übrigen weiter.
   */
  async allesSenden(bereich?: string): Promise<void> {
    await this.bereit;
    if (bereich !== undefined) {
      await this.bereichSenden(bereich);
      return;
    }
    if (this.sendetAlles) return this.sendetAlles;
    const arbeit = (async () => {
      for (const b of new Set(this.liste().map((e) => e.bereich))) {
        if (!(await this.bereichSenden(b))) return;
      }
    })();
    this.sendetAlles = arbeit;
    void arbeit.finally(() => (this.sendetAlles = null));
    return arbeit;
  }

  /** Sofort erneut versuchen (Wiederverbinden, Fensterfokus, `online`). */
  jetztVersuchen(): void {
    clearTimeout(this.zeitgeber);
    this.zeitgeber = undefined;
    this.abstand = this.abMs;
    void this.allesSenden();
  }

  /** Plant den nächsten Versuch mit wachsendem Abstand. */
  planen(): void {
    if (this.zeitgeber !== undefined) return;
    const warten = this.abstand;
    this.abstand = Math.min(this.bisMs, this.abstand * 2);
    this.zeitgeber = setTimeout(() => {
      this.zeitgeber = undefined;
      void this.allesSenden();
    }, warten);
  }

  /**
   * Gibt Texte, die ein voller Speicher abgelehnt hat, für einen Versuch frei und sendet: beim Wiederverbinden,
   * beim Start und nach den Abständen von `vollPlanen`. Je Anlass geht jeder höchstens einmal hinaus; lehnt der Speicher
   * wieder ab, ist er wieder gehalten. Was gerade hinausgeht, zählt schon als Versuch.
   */
  private vollVersuchen(beimLaden = false): void {
    const bereiche = new Set<string>();
    for (const e of this.eintraege.values()) {
      if (!istVoll(e) || this.inFlug(e)) continue;
      this.freigegeben.add(schluesselVon(e));
      bereiche.add(e.bereich);
    }
    if (beimLaden) return; // `laden` sendet über `planen`, sobald der Ausgang bereit ist.
    for (const b of bereiche) void this.bereichSenden(b);
  }

  /** Plant den nächsten Versuch für Texte, die ein voller Speicher abgelehnt hat: 1, 5, 15, 60 Minuten, dann stündlich. */
  private vollPlanen(): void {
    if (this.vollZeitgeber !== undefined) return;
    if (![...this.eintraege.values()].some(istVoll)) {
      this.vollStufe = 0;
      return;
    }
    const warten = this.vollAbstaende[Math.min(this.vollStufe, this.vollAbstaende.length - 1)];
    this.vollStufe++;
    this.vollZeitgeber = setTimeout(() => {
      this.vollZeitgeber = undefined;
      this.vollVersuchen();
      this.vollPlanen();
    }, warten);
  }

  /** Hält Zeitgeber und Beobachtung an und gibt die Sperre frei; die Einträge bleiben im Gerät für den nächsten Start. */
  anhalten(): void {
    clearTimeout(this.zeitgeber);
    this.zeitgeber = undefined;
    clearTimeout(this.vollZeitgeber);
    this.vollZeitgeber = undefined;
    for (const a of this.abbauen.splice(0)) a();
  }

  // ---- Innenleben: Läufe je Bereich ----

  /** Nacheinander je Bereich; wer während eines Laufs fragt, bekommt einen weiteren Durchgang. Liefert "noch verbunden". */
  private bereichSenden(bereich: string): Promise<boolean> {
    const laufend = this.laeufe.get(bereich);
    if (laufend) {
      this.nochmal.add(bereich);
      return laufend;
    }
    const lauf = (async () => {
      let verbunden = true;
      do {
        this.nochmal.delete(bereich);
        verbunden = await this.durchgang(bereich);
      } while (verbunden && this.nochmal.has(bereich));
      return verbunden;
    })().finally(() => this.laeufe.delete(bereich));
    this.laeufe.set(bereich, lauf);
    return lauf;
  }

  /** Ein Durchgang: der Reihe nach alles, was gerade gehen kann. False, wenn die Verbindung fehlt. */
  private async durchgang(bereich: string): Promise<boolean> {
    const zurueck = new Set<AusgangEintrag>();
    for (;;) {
      const schritt = await this.exklusiv(bereich, async () => {
        const e = this.naechster(bereich, zurueck);
        if (!e) return 'fertig' as const;
        const r = await this.sendeJetzt(e);
        if (r.art !== 'wartet') return 'weiter' as const;
        if (ohneVerbindung(this.o.dienst.verbindung)) return 'getrennt' as const;
        zurueck.add(e);
        return 'weiter' as const;
      });
      if (schritt === 'fertig') return true;
      if (schritt === 'getrennt') return false;
    }
  }

  /**
   * Erster Eintrag, der jetzt gehen kann: ohne Zusammenstoß (außer einmal freigegeben, `vollVersuchen`) und ohne
   * früheren Eintrag, auf den er wartet.
   */
  private naechster(bereich: string, zurueck: Set<AusgangEintrag>): AusgangEintrag | undefined {
    const liste = this.liste(bereich);
    for (let i = 0; i < liste.length; i++) {
      const e = liste[i];
      if ((e.zusammenstoss && !this.freigegeben.has(schluesselVon(e))) || zurueck.has(e)) continue;
      if (liste.slice(0, i).some((frueher) => wartetAuf(e, frueher))) continue;
      return e;
    }
    return undefined;
  }

  /** Arbeit, die keinen Eintrag desselben Bereichs neben sich duldet (Senden eines Eintrags, Umbauen). */
  private exklusiv<T>(bereich: string, arbeit: () => Promise<T>): Promise<T> {
    const vorher = this.riegel.get(bereich) ?? Promise.resolve();
    const lauf = vorher.then(arbeit, arbeit);
    const ende = lauf.then(
      () => undefined,
      () => undefined,
    );
    this.riegel.set(bereich, ende);
    void ende.then(() => {
      if (this.riegel.get(bereich) === ende) this.riegel.delete(bereich);
    });
    return lauf;
  }

  // ---- Innenleben: Senden eines Eintrags ----

  private async sendeJetzt(e: AusgangEintrag): Promise<SendeErgebnis> {
    const schluessel = schluesselVon(e);
    let schritt: Schritt;
    this.freigegeben.delete(schluessel);
    this.imFlug.add(schluessel);
    try {
      schritt = e.art === 'umbau' ? { gesendet: e, ergebnis: await this.umbauUebertragen(e) } : await this.uebertragen(e);
    } catch {
      // Getrennt oder Unerwartetes: der Eintrag bleibt im Gerät und wird später erneut gesendet.
      schritt = { gesendet: e, ergebnis: { art: 'wartet' } };
    } finally {
      this.imFlug.delete(schluessel);
    }
    let ergebnis = schritt.ergebnis;
    if (ergebnis.art === 'zusammenstoss') ergebnis = { art: 'zusammenstoss', zusammenstoss: await this.ergaenzt(e, ergebnis.zusammenstoss) };
    if (ergebnis.art === 'wartet') this.planen();
    // Erst den Stand im Gerät festlegen und melden, dann dauerhaft ablegen: wer auf die Meldung hin liest, sieht schon
    // den neuen Stand und keinen wartenden Eintrag mehr.
    const umgebaut = ergebnis.art === 'gesendet' && e.art === 'umbau' && !ergebnis.ohneWirkung;
    if (umgebaut) await this.aendern(e.bereich, (k) => this.gehaltenNachziehen(e.bereich, k, e));
    const ziele = this.zieleBeiAnnahme(e, ergebnis);
    const ablegen = ergebnis.art === 'wartet' ? Promise.resolve() : this.nachher(schluessel, schritt.gesendet, ergebnis);
    if (umgebaut) await this.nachUmbau?.(e).catch(() => undefined);
    this.melden({ bereich: e.bereich, pfad: e.pfad, ergebnis, eintrag: e, ...(ziele ? { ziele } : {}) });
    await ablegen;
    this.beantworten(schluessel, { ...schritt, ergebnis });
    if (istAbgelehnt(ergebnis)) await this.abgelehntHalten(e.bereich);
    else if (ergebnis.art === 'zusammenstoss') this.neuordnungMelden(e.bereich);
    return ergebnis;
  }

  /**
   * Hier steht fest, dass der Speicher einen Eintrag endgültig abgelehnt hat (`istAbgelehnt`); `nachher` hat
   * ihn schon als gehalten abgelegt. Was auf ihn wartete, geht jetzt hinaus (`aendern` meldet die Neuordnung), und ein
   * voller Speicher bekommt seinen nächsten Versuch geplant.
   */
  private async abgelehntHalten(bereich: string): Promise<void> {
    await this.aendern(bereich, () => undefined);
    this.vollPlanen();
  }

  /** Wo ein angenommener Text die Basis hebt (`AusgangMeldung.ziele`); gerechnet, solange `e` noch im Ausgang liegt. */
  private zieleBeiAnnahme(e: AusgangEintrag, ergebnis: SendeErgebnis): RelPfad[] | undefined {
    return ergebnis.art === 'gesendet' && ergebnis.text && e.art === 'text' ? zielpfade(this.liste(e.bereich), e) : undefined;
  }

  /**
   * Der Dienst hält unter `fassung` genau den Text des gehaltenen Eintrags `e`: Er ist erledigt wie nach einer
   * Annahme (`nachher`, das auch Späteres anhebt), und die Seite erfährt es wie von einer Sendung im Hintergrund. False,
   * wenn `e` nicht mehr gehalten im Ausgang liegt oder gerade hinausgeht.
   */
  liegtBeimDienst(e: AusgangEintrag, fassung: string): boolean {
    if (!this.enthaelt(e) || !gehalten(e) || this.inFlug(e) || e.art !== 'text') return false;
    const text = e.text ?? '';
    const ergebnis: SendeErgebnis = { art: 'gesendet', gesendet: e, text: { fassung, text, zusammengefuehrt: false, bereich_fassung: 0 } };
    const ziele = this.zieleBeiAnnahme(e, ergebnis);
    void this.nachher(schluesselVon(e), e, ergebnis);
    this.melden({ bereich: e.bereich, pfad: e.pfad, ergebnis, eintrag: e, ...(ziele ? { ziele } : {}) });
    this.neuordnungMelden(e.bereich);
    return true;
  }

  /**
   * Hält die Antwort für alle fest, die auf den Stand warten, der hinausging (`eintragSenden`): auf genau ihn, oder auf
   * einen älteren Stand desselben Eintrags, den er abgelöst hat, bevor dieser selbst hinausging. Der ältere ging mit ihm
   * hinaus; wird der neuere abgewiesen, kam auch vom älteren nichts an. Eine Wiederholung löst nichts ab, sie trägt Älteres.
   */
  private beantworten(schluessel: string, schritt: Schritt): void {
    const { gesendet, ergebnis } = schritt;
    for (const w of this.wartende.get(schluessel) ?? []) {
      const abgeloest = !schritt.wiederholt && !w.ergebnis && w.stand.nummer < gesendet.nummer;
      if (abgeloest || gleicherStand(w.stand, gesendet)) w.ergebnis = ergebnis;
    }
  }

  private async ergaenzt(e: AusgangEintrag, z: Zusammenstoss): Promise<Zusammenstoss> {
    try {
      return (await this.zusammenstossErgaenzen?.(e, z)) ?? z;
    } catch {
      return z;
    }
  }

  private async uebertragen(e: AusgangEintrag): Promise<Schritt> {
    if (e.art !== 'text') {
      // Eine Binärdatei ersetzt den Stand ganz: Kommt sie zweimal an, steht dasselbe da.
      const r = await this.o.dienst.dateiSchreiben(e.bereich, e.pfad, e.daten ?? new Uint8Array());
      return { gesendet: e, ergebnis: r.ok ? { art: 'gesendet', gesendet: e, datei: r.wert } : this.fehlerFolge(e, r.fehler) };
    }
    const wiederholt = e.offen ? await this.wiederholen(e, e.offen) : null;
    return wiederholt ?? { gesendet: e, ergebnis: await this.textUebertragen(e) };
  }

  /** Sendet den Text des Eintrags; Dateien mit eigenem Zusammenführer führt das Gerät selbst zusammen. */
  private async textUebertragen(e: AusgangEintrag): Promise<SendeErgebnis> {
    const fuehrer = e.nurAnlegen || e.basisText === undefined ? undefined : this.o.zusammenfuehrer?.(e.pfad);
    const selbst = fuehrer ? await this.selbstZusammengefuehrt(e, fuehrer) : null;
    if (selbst) return selbst;
    const inhalt: TextInhalt = { text: e.text ?? '', basis: e.basis, basis_text: e.basisText, ...(e.nurAnlegen ? { nur_anlegen: true } : {}) };
    const r = await this.textSenden(e, inhalt);
    if (r.ok) return { art: 'gesendet', gesendet: e, text: r.wert };
    return this.fehlerFolge(e, r.fehler);
  }

  /**
   * Sendet einen Text als neue Sendung: Kennung und Inhalt liegen dauerhaft am Eintrag, bevor sie hinausgeht.
   * Bleibt die Antwort aus, wiederholt der nächste Versuch genau sie (`wiederholen`), auch nach einem Neuladen.
   */
  private async textSenden(e: AusgangEintrag, inhalt: TextInhalt): Promise<Ergebnis<TextAntwort>> {
    const sendung: OffeneSendung = { kennung: zufallsKennung(), inhalt, eintragText: e.text ?? '' };
    await this.sendungVormerken(e, sendung);
    try {
      return await this.o.dienst.textSchreiben(e.bereich, e.pfad, inhalt, sendung.kennung);
    } catch (fehler) {
      // Sicher nie beim Dienst angekommen (Anmeldung, andere Adresse): Es gibt nichts zu wiederholen, und Neueres geht
      // später allein hinaus.
      if (fehler instanceof Getrennt && fehler.nichtAngekommen) await this.sendungZuruecknehmen(e, sendung);
      throw fehler;
    }
  }

  /**
   * Legt die Sendung an den Eintrag und dauerhaft ab. Hat Neueres den Eintrag inzwischen ersetzt, bekommt sie dieses: Es
   * beruht auf derselben Basis und muss nach einem Neuladen ebenso erst die Sendung wiederholen.
   */
  private async sendungVormerken(e: AusgangEintrag, sendung: OffeneSendung): Promise<void> {
    const jetzt = this.eintraege.get(schluesselVon(e));
    if (!jetzt) return;
    jetzt.offen = sendung;
    await this.o.speicher.ausgang.schreiben(ausgangSchluessel(jetzt), jetzt).catch(() => undefined);
  }

  private async sendungZuruecknehmen(e: AusgangEintrag, sendung: OffeneSendung): Promise<void> {
    const jetzt = this.eintraege.get(schluesselVon(e));
    if (jetzt?.offen !== sendung) return;
    jetzt.offen = undefined;
    await this.o.speicher.ausgang.schreiben(ausgangSchluessel(jetzt), jetzt).catch(() => undefined);
  }

  /**
   * Wiederholt eine Sendung, deren Antwort ausblieb, genau so, wie sie hinausging, und mit ihrer Kennung: Hat
   * der Dienst sie schon geschrieben, schreibt er nichts mehr und meldet den Stand, der jetzt gilt; sonst schreibt er sie
   * jetzt. Neueres geht erst danach hinaus (`nachher` stellt es auf den gesendeten Text als Basis um). Null, wenn sie so
   * nie mehr geschrieben wird: eigenes Zusammenführen, und die Basis ist beim Dienst nicht mehr da; oder der Dienst weist
   * sie endgültig ab, und der Eintrag trägt schon Neueres. Dann geht der Eintrag gleich wie jeder andere hinaus, und nur
   * sein Ergebnis zählt: Die abgewiesene Sendung war ein überholter Zwischenstand (etwa zu groß, und der Text ist
   * inzwischen kleiner), ihr Fehler hieße für die Seite "nicht gespeichert", obwohl der neuere Text gleich hinausgeht.
   * Scheitert er ebenso, meldet das sein eigenes Ergebnis.
   */
  private async wiederholen(e: AusgangEintrag, sendung: OffeneSendung): Promise<Schritt | null> {
    const gesendet = wieGesendet(e, sendung);
    const r = await this.o.dienst.textSchreiben(e.bereich, e.pfad, sendung.inhalt, sendung.kennung);
    if (r.ok) return { gesendet, ergebnis: { art: 'gesendet', gesendet, text: r.wert }, wiederholt: true };
    if (sendung.inhalt.nur_auf_basis && r.fehler.art === 'konflikt') return null;
    const ergebnis = this.fehlerFolge(gesendet, r.fehler);
    if (istAbgelehnt(ergebnis) && this.ueberholt(gesendet)) return null;
    return { gesendet, ergebnis, wiederholt: true };
  }

  /** Trägt der Eintrag jetzt Neueres als das, was hinausging? */
  private ueberholt(gesendet: AusgangEintrag): boolean {
    const jetzt = this.eintraege.get(schluesselVon(gesendet));
    return !!jetzt && bleibtZuSenden(jetzt, gesendet);
  }

  /**
   * Senden mit eigenem Zusammenführen (Stufe 7): nur auf der Basis schreiben. Steht beim Dienst inzwischen ein
   * anderer Stand (`konflikt`), den Stand lesen, die eigene Änderung (Basis und Text des Eintrags) mit ihm zusammenführen
   * und auf seiner Fassung senden; ändert er sich dabei wieder, noch einmal. Die Antwort trägt den zusammengeführten
   * Text, so übernimmt ihn das offene Dokument wie jede Zusammenführung des Dienstes. Null, wenn ein Stand sich nicht
   * zusammenführen lässt: Dann führt der Dienst wie bei jedem Text Zeile für Zeile zusammen.
   */
  private async selbstZusammengefuehrt(
    e: AusgangEintrag,
    fuehrer: (basis: string, eigen: string, fremd: string) => string | null,
  ): Promise<SendeErgebnis | null> {
    const d = this.o.dienst;
    const eigen = e.text ?? '';
    const basisText = e.basisText ?? '';
    let inhalt: TextInhalt = { text: eigen, basis: e.basis, basis_text: basisText };
    for (let versuch = 0; versuch < AUSGANG_VORGABEN.zusammenfuehrenVersuche; versuch++) {
      const r = await this.textSenden(e, { ...inhalt, nur_auf_basis: true });
      if (r.ok) return { art: 'gesendet', gesendet: e, text: r.wert };
      if (r.fehler.art !== 'konflikt') return this.fehlerFolge(e, r.fehler);
      const stand = await d.datei(e.bereich, e.pfad);
      if (!stand.ok) {
        // Inzwischen weg (Papierkorb eines anderen Geräts): der nächste Versuch legt sie mit dem eigenen Stand neu an.
        if (stand.fehler.art === 'nicht_gefunden') continue;
        return this.fehlerFolge(e, stand.fehler);
      }
      if (stand.wert.unveraendert) return { art: 'wartet' };
      const fremd = textAusDaten(stand.wert.daten);
      const zusammen = fuehrer(basisText, eigen, fremd);
      if (zusammen === null) return null;
      inhalt = { text: zusammen, basis: stand.wert.fassung, basis_text: fremd };
    }
    return { art: 'wartet' };
  }

  /**
   * "konflikt" heißt beim Dienst: die Datei änderte sich beim Schreiben zu oft; später erneut senden. Was der Speicher
   * endgültig ablehnt, verwirft der Ausgang nie, bei neuen wie bei bestehenden Seiten: Der Inhalt liegt vielleicht nur
   * hier. Der Eintrag bleibt als Zusammenstoß "abgelehnt".
   */
  private fehlerFolge(e: AusgangEintrag, fehler: AblageFehler): SendeErgebnis {
    if (e.nurAnlegen && fehler.art === 'existiert_schon') return { art: 'zusammenstoss', zusammenstoss: { art: 'ziel_belegt', pfad: e.pfad } };
    if (e.nurAnlegen && fehler.art === 'ungueltiger_name') return { art: 'zusammenstoss', zusammenstoss: { art: 'name_ungueltig', pfad: e.pfad } };
    if (!ENDGUELTIG.has(fehler.art)) return { art: 'wartet' };
    return { art: 'zusammenstoss', zusammenstoss: abgelehnt(e.pfad, fehler) };
  }

  /** Sendet einen vorgemerkten Umbau mit den Bedingungen des Dienstes. */
  private async umbauUebertragen(e: AusgangEintrag): Promise<SendeErgebnis> {
    const u = e.umbau;
    if (!u) return { art: 'fehler', fehler: { art: 'unbekannt', pfad: e.pfad, ursache: 'Umbau ohne Angabe' } };
    const vorab = await this.vorpruefen(e);
    if (vorab) return { art: 'zusammenstoss', zusammenstoss: vorab };
    const d = this.o.dienst;
    let r: Ergebnis<AenderungsAntwort>;
    switch (u.aktion) {
      case 'ordner':
        r = await d.ordnerAnlegen(e.bereich, e.pfad);
        break;
      case 'verschieben':
        r = await d.verschieben(e.bereich, e.pfad, u.ziel, u.seit);
        break;
      case 'kopieren':
        r = await d.kopieren(e.bereich, e.pfad, u.ziel, u.seit);
        break;
      case 'papierkorb':
        r = await d.papierkorb(e.bereich, e.pfad, { seit: u.seit, erwartet: u.erwartet ? this.erwartetJetzt(e.bereich, u.erwartet) : undefined });
        break;
    }
    if (r.ok) return { art: 'gesendet', gesendet: e, umbau: r.wert };
    return this.umbauFehler(e, r.fehler);
  }

  /** Was eine Absage des Dienstes für einen Umbau heißt: Zusammenstoß, schon erledigt oder später noch einmal. */
  private async umbauFehler(e: AusgangEintrag, f: AblageFehler): Promise<SendeErgebnis> {
    const u = e.umbau;
    if (!u) return { art: 'wartet' };
    const ziel = 'ziel' in u ? u.ziel : e.pfad;
    const zus = (z: Zusammenstoss): SendeErgebnis => ({ art: 'zusammenstoss', zusammenstoss: z });
    switch (f.art) {
      case 'existiert_schon':
        // Ein Ordner, den es schon gibt, ist das, was gewollt war; nicht bei einem neuen Heft: Zwei Hefte in einem
        // Ordner gäben ein heft.json aus zwei Fassungen, es bekommt einen eigenen Namen.
        if (u.aktion === 'ordner' && e.vorgang?.art !== 'heft' && (await this.istOrdnerBeimDienst(e.bereich, e.pfad))) return { art: 'gesendet', gesendet: e };
        return zus({ art: 'ziel_belegt', pfad: ziel });
      case 'nicht_gefunden': {
        const verbleib = f.angaben?.verbleib;
        // Was in den Papierkorb sollte und dort schon liegt oder fort ist, ist erledigt.
        if (u.aktion === 'papierkorb' && verbleib?.art !== 'verschoben') return { art: 'gesendet', gesendet: e };
        // Die Quelle liegt schon am Ziel: Das war dieser Umzug, nur seine Antwort ging unterwegs verloren.
        if (u.aktion === 'verschieben' && verbleib?.art === 'verschoben' && verbleib.pfad === u.ziel) return { art: 'gesendet', gesendet: e };
        return zus({ art: 'quelle_weg', pfad: e.pfad, ...(verbleib ? { verbleib } : {}) });
      }
      case 'konflikt':
        // Ein leer gewordener Ordner, in dem inzwischen etwas liegt, bleibt stehen: erledigt, ohne Frage.
        if (f.angaben?.geaendert && u.aktion === 'papierkorb' && u.nurLeer) return { art: 'gesendet', gesendet: e, ohneWirkung: true };
        return f.angaben?.geaendert ? zus({ art: 'geaendert', pfad: e.pfad, geaendert: f.angaben.geaendert }) : { art: 'wartet' };
      case 'ungueltiger_name':
        return zus({ art: 'name_ungueltig', pfad: ziel });
      case 'keine_berechtigung':
      case 'ablage_voll':
      case 'zu_gross':
      case 'abgebrochen':
        return zus(abgelehnt(e.pfad, f));
      default:
        return { art: 'wartet' };
    }
  }

  /**
   * Was ein Papierkorb jetzt vom Dienst erwartet: Eine Datei, deren Eintrag gehalten ist, liegt dort noch in
   * der Fassung, auf der er beruht; ohne die (eine neue Seite) liegt dort nichts, und erwartet wird nichts.
   */
  private erwartetJetzt(bereich: string, erwartet: Record<RelPfad, Erwartet>): Record<RelPfad, string> {
    const gehaltene = new Map(this.liste(bereich).filter(gehalten).map((h) => [h.folge, h]));
    const jetzt: Record<RelPfad, Erwartet> = {};
    for (const [p, w] of Object.entries(erwartet)) {
      const h = 'eintrag' in w ? gehaltene.get(w.eintrag) : undefined;
      if (!h) jetzt[p] = w;
      else if (h.basis) jetzt[p] = { fassung: h.basis };
    }
    return erwartetFuerDienst(jetzt);
  }

  private async istOrdnerBeimDienst(bereich: string, pfad: RelPfad): Promise<boolean> {
    const baum = await this.o.dienst.baum(bereich);
    return baum.ok && baum.wert.some((x) => x.pfad === pfad && x.art === 'ordner');
  }

  /**
   * Vor dem ersten Schritt einer Handlung mit mehreren Umbauten (Datei, Unterseiten, Anhänge): Ist ein Ziel beim Dienst
   * schon belegt oder hat sich unter einem Papierkorb inzwischen etwas geändert, geht keiner hinaus. So bleibt eine Seite
   * nie halb umbenannt und nie halb im Papierkorb. Ein Ordner, der nur leer weggeräumt würde (`nurLeer`), zählt nicht.
   */
  private async vorpruefen(e: AusgangEintrag): Promise<Zusammenstoss | undefined> {
    if (!e.vorgang) return undefined;
    const handlung = this.liste(e.bereich).filter((x) => x.art === 'umbau' && x.vorgang?.id === e.vorgang?.id);
    if (handlung.length < 2 || handlung[0] !== e) return undefined;
    const baum = await this.o.dienst.baum(e.bereich);
    if (!baum.ok) return undefined;
    const da = new Map(baum.wert.map((x) => [x.pfad.toLowerCase(), x]));
    for (const x of handlung) {
      const u = x.umbau;
      if (!u) continue;
      if (u.aktion === 'ordner') {
        if (da.get(x.pfad.toLowerCase())?.art === 'datei') return { art: 'ziel_belegt', pfad: x.pfad };
        da.set(x.pfad.toLowerCase(), { pfad: x.pfad, name: '', art: 'ordner', groesse: 0, geaendert: 0 });
      } else if (u.aktion === 'verschieben' || u.aktion === 'kopieren') {
        if (!da.has(x.pfad.toLowerCase())) return undefined; // fehlende Quelle meldet der Dienst beim Senden (mit Verbleib)
        if (da.has(u.ziel.toLowerCase()) && u.ziel.toLowerCase() !== x.pfad.toLowerCase()) return { art: 'ziel_belegt', pfad: u.ziel };
        simulieren(da, x.pfad, u.ziel, u.aktion === 'kopieren');
      } else {
        if (!u.nurLeer && u.erwartet) {
          const soll = new Map(Object.entries(this.erwartetJetzt(e.bereich, u.erwartet)).map(([p, f]) => [p.toLowerCase(), f]));
          const geaendert = [...da].filter(([k, d]) => d.art === 'datei' && liegtIn(k, x.pfad.toLowerCase()) && soll.get(k) !== '*' && soll.get(k) !== d.fassung);
          if (geaendert.length) return { art: 'geaendert', pfad: x.pfad, geaendert: geaendert.map(([, d]) => d.pfad).sort() };
        }
        for (const k of [...da.keys()]) if (liegtIn(k, x.pfad.toLowerCase())) da.delete(k);
      }
    }
    return undefined;
  }

  /**
   * Nach dem Senden (mit Antwort): Abstand zurücksetzen, Eintrag entfernen oder (bleibt etwas zu senden) auf die Antwort
   * umstellen, und was ein späterer Papierkorb von dieser Datei erwartet, nachtragen. Die Sendung hat ihre Antwort und
   * ist nicht mehr offen. Alles im Arbeitsspeicher geschieht sofort, die Schreibvorgänge in die Datenbank werden in
   * dieser Reihenfolge angestoßen.
   */
  private nachher(schluessel: string, gesendet: AusgangEintrag, ergebnis: SendeErgebnis): Promise<unknown> {
    if (ergebnis.art !== 'zusammenstoss') this.abstand = this.abMs;
    const ablegen: Promise<unknown>[] = [];
    const jetzt = this.eintraege.get(schluessel);
    if (jetzt) jetzt.offen = undefined;
    if (ergebnis.art === 'zusammenstoss') {
      if (jetzt) {
        // Abgelehnt wurde, was hinausging; kam seitdem neuer Inhalt, ist der ein neuer Versuch.
        if (!(istAbgelehnt(ergebnis) && bleibtZuSenden(jetzt, gesendet))) jetzt.zusammenstoss = ergebnis.zusammenstoss;
        ablegen.push(this.o.speicher.ausgang.schreiben(ausgangSchluessel(jetzt), jetzt).catch(() => undefined));
      }
      this.stand++;
      return Promise.all(ablegen);
    }
    if (ergebnis.art === 'gesendet' && ergebnis.text) {
      const t = ergebnis.text;
      // Hat der Dienst an den neuen Ort einer inzwischen umgezogenen Seite geschrieben (Spiegel), gilt der Stand dort.
      const ort = t.pfad ?? gesendet.pfad;
      const stand = { bereich: gesendet.bereich, pfad: ort, etag: t.fassung, text: t.text, groesse: bytes(t.text) };
      ablegen.push(this.o.speicher.stand.schreiben(dateiSchluessel(gesendet.bereich, ort), stand).catch(() => undefined));
    }
    if (ergebnis.art === 'gesendet' && gesendet.art !== 'umbau') ablegen.push(...this.erwartungNachtragen(gesendet, ergebnis));
    if (jetzt && ergebnis.art === 'gesendet' && ergebnis.text && gesendet.art === 'text') ablegen.push(...this.nachfolgerAnheben(jetzt, gesendet));
    if (jetzt && bleibtZuSenden(jetzt, gesendet)) {
      // Neueres (während des Sendens gekommen, oder es lag schon hinter einer wiederholten Sendung) beruht auf dem
      // gesendeten Text, nicht auf der alten Basis.
      if (ergebnis.art === 'gesendet' && ergebnis.text) {
        jetzt.basisText = gesendet.text;
        jetzt.basis = ergebnis.text.text === gesendet.text ? ergebnis.text.fassung : undefined;
        jetzt.nurAnlegen = undefined;
        jetzt.zusammenstoss = undefined;
      }
      ablegen.push(this.o.speicher.ausgang.schreiben(ausgangSchluessel(jetzt), jetzt).catch(() => undefined));
    } else if (jetzt) {
      if (ergebnis.art === 'gesendet' && ergebnis.text && gesendet.art === 'text') this.angenommeneTexte.set(jetzt, { basisText: gesendet.basisText ?? '', text: gesendet.text ?? '' });
      this.eintraege.delete(schluessel);
      ablegen.push(this.o.speicher.ausgang.entfernen(ausgangSchluessel(gesendet)).catch(() => undefined));
    }
    this.stand++;
    return Promise.all(ablegen);
  }

  /**
   * Der Dienst hat den Text von `e` angenommen: Was derselbe Tab hinter einem Umbau weiterschreibt, der noch
   * aussteht (am neuen Ort dieselbe Kette, in einer Kopie `kopieVon`; `basisVorgaenger` führt zu `e` oder zu etwas, das
   * selbst so auf `e` beruht), entstand, bevor der Dienst entschied, und beruht wie `e` auf dem zuletzt bestätigten
   * Stand. Der Umbau geht erst nach `e` hinaus und nimmt den angenommenen Text mit; auf ihm beruht es jetzt. Eine
   * Ablehnung ändert nichts: Dann nimmt der Umbau den bestätigten Stand mit, und das Spätere bringt die eigene Änderung
   * noch einmal. Ein anderer Tab kannte `e` nicht und beruht auf dem, was er selbst kannte (andere Kette). Die Fassung
   * bleibt offen (eine Kopie hat eine eigene), zusammengeführt wird über den Text.
   */
  private nachfolgerAnheben(e: AusgangEintrag, gesendet: AusgangEintrag): Promise<unknown>[] {
    const liste = this.liste(e.bereich);
    const ablegen: Promise<unknown>[] = [];
    const angehoben = new Set([e]);
    for (const [i, x] of liste.entries()) {
      if (x === e || x.art !== 'text' || x.offen || this.inFlug(x) || (x.basisText ?? '') !== (gesendet.basisText ?? '')) continue;
      const v = basisVorgaenger(liste.slice(0, i), x.pfad);
      if (!v?.kette || !angehoben.has(v) || (x.kette !== v.kette && x.kopieVon !== v.kette)) continue;
      x.basisText = gesendet.text;
      x.basis = undefined;
      x.nurAnlegen = undefined;
      angehoben.add(x);
      ablegen.push(this.o.speicher.ausgang.schreiben(ausgangSchluessel(x), x).catch(() => undefined));
    }
    return ablegen;
  }

  /**
   * Ein späterer Papierkorb, der diese Datei mitnimmt, erwartet die Fassung, die ihr Senden geliefert hat; kam dabei
   * Text eines anderen Geräts hinein, bleibt sie offen, und der Dienst fragt nach.
   */
  private erwartungNachtragen(gesendet: AusgangEintrag, ergebnis: Extract<SendeErgebnis, { art: 'gesendet' }>): Promise<unknown>[] {
    const fassung = ergebnis.text ? (ergebnis.text.text === gesendet.text ? ergebnis.text.fassung : undefined) : ergebnis.datei?.fassung;
    const ablegen: Promise<unknown>[] = [];
    for (const k of this.liste(gesendet.bereich)) {
      const u = k.umbau;
      if (u?.aktion !== 'papierkorb' || !u.erwartet) continue;
      let geaendert = false;
      for (const w of Object.values(u.erwartet)) {
        if ('eintrag' in w && w.eintrag === gesendet.folge) {
          w.fassung = fassung;
          geaendert = true;
        }
      }
      if (geaendert) ablegen.push(this.o.speicher.ausgang.schreiben(ausgangSchluessel(k), k).catch(() => undefined));
    }
    return ablegen;
  }

  private melden(m: AusgangMeldung): void {
    for (const r of [...this.beobachter]) r(m);
  }

  private neuordnungMelden(bereich: string): void {
    for (const r of [...this.neuordnungBeobachter]) r(bereich);
    if (this.liste(bereich).length > 0) void this.allesSenden(bereich);
  }

}

/** Zusammenstoß, wenn der Speicher endgültig ablehnt: mit den Angaben zur Größe, soweit er sie nennt. */
function abgelehnt(pfad: RelPfad, fehler: AblageFehler): Zusammenstoss {
  const angaben = ablehnungsAngaben(fehler.angaben);
  return { art: 'abgelehnt', pfad, fehler: fehler.art, ...(angaben ? { angaben } : {}) };
}

/**
 * Hat der Speicher endgültig abgelehnt? Die eine Stelle, an der das feststeht: `fehlerFolge` und
 * `umbauFehler` machen aus der Absage den Zusammenstoß "abgelehnt", `nachher` hält den Eintrag, `abgelehntHalten`
 * zieht nach.
 */
export const istAbgelehnt = (r: SendeErgebnis): boolean => r.art === 'zusammenstoss' && r.zusammenstoss.art === 'abgelehnt';

/** Ein Eintrag zum erneuten Anhängen an `pfad`, ohne Stelle; ein Zusammenstoß nennt den neuen Pfad. */
function alsNeu(e: AusgangEintrag, pfad: RelPfad): NeuerEintrag {
  const { nummer: _n, seit: _s, zeit: _z, geraet: _g, folge: _f, offen: _o, ...rest } = e;
  return { ...rest, pfad, ...(e.zusammenstoss ? { zusammenstoss: { ...e.zusammenstoss, pfad } } : {}) };
}

/** Der Tab, der einen Eintrag geschrieben hat: `ursprung`, wenn ein anderer ihn übernommen hat. */
const herkunft = (e: AusgangEintrag): string => e.ursprung ?? e.geraet;

/**
 * Hat derselbe Tab `v` und den späteren Eintrag `x` geschrieben? Dafür muss der Name gleich sein
 * (`herkunft`). Ein Bau vor setzte beim Übernehmen aber den eigenen Namen und kannte `ursprung` nicht; dann
 * trennt die Kette: Seit schreibt ein Tab hinter seinem eigenen Eintrag (`kettenVorgaenger`) in dessen Kette
 * weiter, ein anderer Tab beginnt eine eigene. Über eine Kopie hinweg (dort beginnt auch derselbe Tab eine neue Kette)
 * und ohne Ketten (Bauten vor) sagt sie nichts.
 */
function vomSelbenTab(davor: readonly AusgangEintrag[], v: AusgangEintrag, x: AusgangEintrag): boolean {
  if (herkunft(v) !== herkunft(x)) return false;
  const andereKette = v.kette !== undefined && x.kette !== undefined && v.kette !== x.kette;
  return !(andereKette && kettenVorgaenger(davor, x.pfad) === v);
}

/**
 * Einträge eines älteren Baus (ohne `basisBestaetigt`) nennen als Basis womöglich den Text eines eigenen
 * Schreibvorgangs davor (`basisVorgaenger`), über den der Dienst noch nicht entschieden hat. Nur wenn
 * derselbe Tab beide schrieb (`vomSelbenTab`), ist das ein eigener Schreibvorgang; der Text allein sagt es nicht, ein
 * anderer Tab kann auf demselben Text beruhen. Der Eintrag davor darf das Merkmal schon tragen (überführt und
 * abgelegt, während das Gerät für den späteren keinen Platz mehr hatte). Ein solcher Eintrag beruht jetzt auf dessen
 * Basis und gehört zu seiner Kette (bei einer Kopie: `kopieVon`); fehlt ihm eine, bekommt er sie. Nimmt der Dienst ihn
 * an, steigt die Basis mit (`nachfolgerAnheben`); lehnt er ab, bringt der spätere Eintrag die Änderung noch einmal, und
 * der abgelehnte ist überholt. Eine Sendung ohne Antwort bleibt, wie sie hinausging. Danach
 * tragen alle Einträge das Format des neuen Baus und werden nie wieder überführt.
 */
function basenUeberfuehren(k: AusgangKasten): void {
  const liste = k.eintraege();
  const alt = new Set(liste.filter((e) => e.art !== 'umbau' && !e.basisBestaetigt).map(schluesselVon));
  const ersetzen = (i: number, neu: AusgangEintrag) => {
    k.ersetzen(liste[i], neu);
    liste[i] = k.eintraege()[i];
  };
  for (const [i, x] of liste.entries()) {
    if (!alt.has(schluesselVon(x)) || x.art !== 'text' || x.offen || x.basisText === undefined) continue;
    const davor = liste.slice(0, i);
    const v = basisVorgaenger(davor, x.pfad);
    if (!v || v.art !== 'text' || !vomSelbenTab(davor, v, x) || x.basisText === v.basisText) continue;
    if (x.basisText !== v.text && x.basisText !== v.offen?.eintragText) continue;
    const kette = v.kette ?? neueKette();
    if (!v.kette) ersetzen(liste.indexOf(v), { ...v, kette });
    const zugehoerig = kettenVorgaenger(davor, x.pfad) === v ? { kette } : { kopieVon: kette };
    ersetzen(i, { ...x, ...zugehoerig, basis: undefined, basisText: v.basisText ?? '' }); // Was davon abstammt, nimmt sie.
  }
  for (const [i, x] of liste.entries()) if (alt.has(schluesselVon(x))) ersetzen(i, { ...x, basisBestaetigt: true });
}

/**
 * Gehören zwei Einträge zu derselben Kette? Nur dann fasst das Übernehmen sie zusammen; Einträge ohne Kette
 * (ältere Bauten) nie, denn nach einem Übernehmen sagt das Gerät nicht mehr, von welchem Tab sie kamen.
 */
function dieselbeKette(a: AusgangEintrag, b: AusgangEintrag): boolean {
  return a.kette !== undefined && a.kette === b.kette;
}

/** Neue Kette eines Inhalts. */
function neueKette(): string {
  return zufallsKennung();
}

/**
 * Hat der Speicher den Inhalt dieses Eintrags endgültig abgelehnt? Dann liegt er hier, geht nicht von selbst
 * hinaus, und das ist der Grund, mit Pfad und Angaben zur Größe.
 */
export function ablehnungVon(e: AusgangEintrag): AblageFehler | undefined {
  const z = e.zusammenstoss;
  if (z?.art !== 'abgelehnt') return undefined;
  return { art: z.fehler ?? 'unbekannt', pfad: e.pfad, ...(z.angaben ? { angaben: z.angaben } : {}) };
}

/**
 * Ging genau dieser Stand hinaus? Dieselbe Nummer, bei einem Text auch derselbe Text: Eine Wiederholung trägt die Nummer
 * des Eintrags, wie er jetzt ist, aber den Text ihrer Sendung (`wieGesendet`).
 */
function gleicherStand(stand: AusgangEintrag, gesendet: AusgangEintrag): boolean {
  return stand.nummer === gesendet.nummer && (stand.art !== 'text' || stand.text === gesendet.text);
}

/** Der Eintrag, wie er mit einer Sendung hinausging (für Antwort, Meldung und Nachtrag einer Wiederholung). */
function wieGesendet(e: AusgangEintrag, sendung: OffeneSendung): AusgangEintrag {
  return { ...e, text: sendung.eintragText, nurAnlegen: sendung.inhalt.nur_anlegen, offen: sendung };
}

/**
 * Bleibt nach dem Senden noch etwas zu senden? Ja, wenn seitdem Neueres kam, und bei einem Text, wenn er von dem
 * gesendeten abweicht (eine wiederholte Sendung trug einen älteren Stand als den des Eintrags).
 */
function bleibtZuSenden(jetzt: AusgangEintrag, gesendet: AusgangEintrag): boolean {
  if (jetzt.nummer !== gesendet.nummer) return true;
  return jetzt.art === 'text' && jetzt.text !== gesendet.text;
}

/** Wirkung eines Verschiebens oder Kopierens auf einen Baum mit kleingeschriebenen Pfaden (Vorprüfung). */
function simulieren(da: Map<string, DienstEintrag>, von: RelPfad, nach: RelPfad, kopie: boolean): void {
  const v = von.toLowerCase();
  const n = nach.toLowerCase();
  for (const [k, x] of [...da]) {
    const neu = praefixTauschen(k, v, n);
    if (neu === null) continue;
    if (!kopie) da.delete(k);
    da.set(neu, { ...x, pfad: neu });
  }
  for (let o = elternPfad(n); o !== '' && !da.has(o); o = elternPfad(o)) da.set(o, { pfad: o, name: '', art: 'ordner', groesse: 0, geaendert: 0 });
}

/** Warum ein Eintrag nicht dauerhaft im Gerät liegt (Ausnahme der Datenbank, etwa `QuotaExceededError`). */
function nichtAbgelegtWeil(ausnahme: unknown, pfad: RelPfad): AblageFehler {
  const r = alsFehler<void>(ausnahme, pfad);
  return r.ok ? { art: 'unbekannt', pfad } : r.fehler;
}

export function bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}
