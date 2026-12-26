/**
 * Ablage "zentral": Arbeitsbereiche liegen beim Sync-Dienst (docs/SYNC.md) und sind auf jedem
 * Gerät verfügbar. Je eingerichtetem Speicher des Dienstes (Cloud, NAS) gibt es eine `ZentralAblage`; alle
 * teilen einen `ZentralAnschluss` (Dienst, Ausgang, Zwischenspeicher).
 *
 * - Lesen holt den Stand beim Dienst (mit `If-None-Match`), ohne Verbindung den letzten Stand aus dem Gerät.
 * - Schreiben geht immer über den Ausgang: mit Verbindung sofort, sonst später. Der Dienst führt mit der Basis
 *   (Fassung und Text) zusammen; die Antwort enthält den Text, der jetzt gilt (`Zusammengefuehrt`). Nie `konflikt`.
 * - Änderungen anderer Geräte kommen als Server-Sent Events (`seit` liefert Verpasstes nach, `neu_laden` heißt:
 *   alles neu lesen). Eigene Änderungen werden nicht gemeldet. Fensterfokus und `online` holen sofort.
 *   Bleibt der Strom länger als drei Herzschläge still (Netzwechsel, hängende Verbindung), verbindet er neu.
 * - Ganze Bereiche gehen in den Papierkorb des Speichers und kommen von dort zurück. Andere Geräte erfahren
 *   es über `bereich_entfernt` im Strom; wer dabei offline war, prüft nach wiederholtem Abriss das Verzeichnis.
 *   Ungesendetes eines gelöschten Bereichs bleibt im Ausgang, bis er wieder da ist.
 * - Fassungen der Schnittstelle (Änderungszeit, Größe) bildet ein Fassungsbuch aus den Fassungen des Dienstes:
 *   gleiche Fassung beim Dienst gibt dieselbe Fassung, jede neue eine andere.
 * - Ohne Netz: Die zuletzt geöffneten Bereiche hält der `Bereithalter` mit allen Texten im Gerät. Ohne
 *   frisches Verzeichnis zeigen Startseite und Wechsler nur Bereiche, deren Baum im Gerät liegt.
 * - Umbauten ohne Netz: Ordner anlegen, Verschieben, Kopieren und Papierkorb merkt das Gerät im Ausgang vor
 *   (`zentral-umbauten.ts`); mit Verbindung und ohne Wartendes, das sie berührt, gehen sie wie bisher gleich zum Dienst.
 *   Baum und Lesen zeigen den Stand mit allem Vorgemerkten (Projektion, `zentral-umbau.ts`): Inhalte kommen aus dem
 *   Ausgang oder vom Pfad, an dem sie beim Dienst noch liegen. Was der Dienst beim Nachholen nicht annimmt, wartet als
 *   Zusammenstoß auf die Wahl der Nutzer (`UmbauAnzeige`).
 * - Ein Anschluss gehört zu genau einer Adresse des Dienstes: Sein Zwischenspeicher samt Ausgang und Vorrat
 *   liegt unter `ablageSchluessel` und nie bei einem anderen Dienst. Welcher Anschluss gilt, entscheidet das Register.
 */
import {
  anfangAlsText,
  gut,
  schlecht,
  UNGESENDET,
  type AblageFehler,
  type Ablage,
  type Aenderung,
  type Arbeitsbereich,
  type BereichFolgen,
  type BereichImPapierkorb,
  type BereichVerschwunden,
  type EigenerBereich,
  type Eintrag,
  type Ergebnis,
  type Faehigkeiten,
  type Fassung,
  type GelesenerText,
  type RelPfad,
  type SchreibOptionen,
  type Stueck,
  type UmbauOptionen,
  type Zusammengefuehrt,
  type ZuletztEintrag,
} from './schnittstelle';
import { dateiName, elternPfad, gueltigerName, istReinText, istSeitenDatei, liegtIn, normalisieren, praefixTauschen, teile } from '../kern/pfade';
import { zusammenfuehrerFuer } from '../kern/zusammenfuehren';
import { OHNE_NETZ_VORGABEN } from '../vorrat/regeln';
import { Bereithalter, type BereithaltenGrenzen } from './zentral-bereithalten';
import { wegVon, type Anbindung } from './anbindung';
import { sseOeffnerWaehlen, type SseNachricht, type SseOeffner, type SseVerbindung } from './sse';
import {
  BEREICH_ENTFERNT,
  Getrennt,
  KEINE_VERBINDUNG,
  SyncDienst,
  zufallsKennung,
  type DienstBereich,
  type DienstBereichEntfernt,
  type DienstImPapierkorb,
  type DienstEintrag,
  type DienstEreignis,
  type VerbindungsZustand,
} from './zentral-dienst';
import { KLARTEXT_ORDNER } from './klartext-ordner';
import { VerzoegertesAblegen } from '../kern/verzoegert-ablegen';
import { ablehnungVon, Ausgang, bytes, type AusgangMeldung, type AusgangOptionen, type Eingereiht, type SendeErgebnis, type ZusammenfuehrerFuer } from './zentral-ausgang';
import { ohneVerbindung, type AusgangsAnzeige, type AusgangsMeldung, type UmbauAnzeige, type UmbauMeldung } from './ausgang-anzeige';
import { baumNach, beruehrt, gehalten, gehoertZurHandlung, projizieren, seiteOhneTextZiehtMit, spiegelHerkunftIm, type Projektion, type SpiegelHerkunft, type Wahl } from './zentral-umbau';
import { seiteImSpiegel, spiegelUmzuege, spiegelVon } from './begleitdateien';
import { Umbauten, type UmbauAktion, type WartenderUmbau } from './zentral-umbauten';
import type { MitSpeicherOrt } from './speicherort';
import {
  ablageSchluessel,
  dateiSchluessel,
  textAusDaten,
  VERZEICHNIS_SCHLUESSEL,
  type AusgangEintrag,
  type StandEintrag,
  type Verzeichnis,
  type ZentralZwischenspeicher,
  zwischenspeicherFuer,
} from './zentral-zwischenspeicher';

export const FAEHIGKEITEN_ZENTRAL: Faehigkeiten = {
  dauerhaft: true,
  ordner: true,
  schreiben: true,
  ueberwachen: 'echt',
  papierkorb: 'system',
  imDateimanagerZeigen: false,
  ordnerMitSchreiben: true,
};

export const ZENTRAL_VORGABEN = {
  /** Erster Abstand, bevor der Ereignisstrom nach einem Abbruch neu verbindet. */
  wiederverbindenAbMs: 1_000,
  /** Größter Abstand dafür. */
  wiederverbindenBisMs: 30_000,
  /** Nach so langer Ruhe wird die gemerkte Fassung des Bereichs gespeichert, beim Verlassen der Seite sofort. */
  seitMerkenMs: 1_000,
  /** So lange darf der Ereignisstrom still sein (der Dienst schickt alle 15 s einen Herzschlag), sonst neu verbinden. */
  stilleBisMs: 45_000,
} as const;

/** Name des Herzschlags im Ereignisstrom des Dienstes. */
const HERZSCHLAG = 'herzschlag';

/** Bytes eines Textes, die seine ersten `bytes` Bytes sicher enthalten, ohne den ganzen Text zu kodieren. */
/** Bytes [von, von + bytes) eines Texts; für einen Anfang genügt der Anfang des Texts (ein Zeichen hat mindestens ein Byte). */
const textStueck = (text: string, von: number, bytes: number): Uint8Array =>
  new TextEncoder().encode(von === 0 ? text.slice(0, bytes) : text).subarray(von, von + bytes);

const keineVerbindung = <T>(pfad?: RelPfad): Ergebnis<T> => schlecht<T>('abgebrochen', pfad, KEINE_VERBINDUNG);
const dekodieren = textAusDaten;

export { ausgangVon, type AusgangsAnzeige, type AusgangsMeldung } from './ausgang-anzeige';

// ---- Fassungen ----

/** Ordnet jeder Fassung des Dienstes eine Fassung der Schnittstelle zu; neue Fassungen haben immer einen neuen Wert. */
export class FassungsBuch {
  private readonly bekannt = new Map<RelPfad, { kennung: string; fassung: Fassung }>();

  constructor(private readonly uhr: () => number) {}

  fuer(pfad: RelPfad, kennung: string, groesse: number, geaendert?: number): Fassung {
    const vorher = this.bekannt.get(pfad);
    if (vorher?.kennung === kennung) return { ...vorher.fassung };
    const zeit = Math.max(geaendert ?? this.uhr(), (vorher?.fassung.geaendert ?? 0) + 1);
    const fassung = { geaendert: zeit, groesse };
    this.bekannt.set(pfad, { kennung, fassung });
    return { ...fassung };
  }

  /** Fassung eines Eintrags, der nur im Gerät liegt. */
  lokal(e: AusgangEintrag): Fassung {
    return this.fuer(e.pfad, `lokal:${e.nummer}`, e.art === 'text' ? bytes(e.text ?? '') : (e.daten?.length ?? 0));
  }

  vergessen(ordner: RelPfad): void {
    for (const pfad of [...this.bekannt.keys()]) if (liegtIn(pfad, ordner)) this.bekannt.delete(pfad);
  }
}

// ---- Anschluss ----

export interface ZentralAnschlussOptionen {
  anbindung: Anbindung;
  abrufen?: typeof fetch;
  /** Vorgabe: die Datenbanken der Adresse der Anbindung (`zwischenspeicherFuer`). */
  zwischenspeicher?: ZentralZwischenspeicher;
  sse?: SseOeffner;
  /** Fenster für Fokus, Sichtbarkeit und `online`; undefined ohne Fenster. */
  fenster?: Window;
  uhr?: () => number;
  /** Kennung dieses Geräts; Vorgabe ist je Start neu (jeder Tab zählt als eigenes Gerät). */
  geraet?: string;
  zeitlimitMs?: number;
  ausgang?: Pick<AusgangOptionen, 'wiederholenAbMs' | 'wiederholenBisMs' | 'vollWiederholenMs' | 'sperren'>;
  /** Dateien, die das Gerät selbst über ihren Inhalt zusammenführt (Stufe 7); Vorgabe `zusammenfuehrerFuer`. */
  zusammenfuehrer?: ZusammenfuehrerFuer;
  wiederverbindenAbMs?: number;
  wiederverbindenBisMs?: number;
  /** Stille im Ereignisstrom, nach der neu verbunden wird. */
  stilleBisMs?: number;
  /** Grenzen für das Vorhalten ohne Netz (Einstellungen); Vorgabe aus `OHNE_NETZ_VORGABEN`. */
  bereithalten?: () => BereithaltenGrenzen;
}

/** Dateien, die die App als Text liest (Seiten und reine Textdateien); nur sie hält das Gerät ohne Netz vollständig vor. */
export const istTextDatei = (pfad: RelPfad): boolean => istSeitenDatei(pfad) || istReinText(pfad);

const LEERES_VERZEICHNIS = (): Verzeichnis => ({ speicher: [], bereiche: [], seit: {} });

/** Eine Änderung an der Liste der Bereiche, die das Gerät selbst vornimmt (angelegt, wiederhergestellt, im Papierkorb). */
type BereichsAenderung = (bereiche: DienstBereich[]) => DienstBereich[];

/** Gemeinsamer Zugang aller zentralen Speicher eines Dienstes. */
export class ZentralAnschluss {
  /** Adresse des Dienstes als Schlüssel der Ablage im Gerät. */
  readonly schluessel: string;
  readonly dienst: SyncDienst;
  readonly ausgang: Ausgang;
  readonly speicher: ZentralZwischenspeicher;
  readonly sse: SseOeffner;
  readonly fenster?: Window;
  readonly uhr: () => number;
  readonly wiederverbinden: { ab: number; bis: number; stille: number };
  readonly bereithalter: Bereithalter;
  readonly umbauten: Umbauten;
  /** Zuletzt bekannter Baum je Bereich, im Arbeitsspeicher wie in `speicher.baeume` (für die Projektion). */
  private readonly baeume = new Map<string, DienstEintrag[]>();
  /**
   * Das Verzeichnis: ein Objekt, solange der Anschluss lebt. Wer es ändert (frisch geladen, Bereich gemerkt oder
   * vergessen, Fassung gemerkt), schreibt dieses Objekt fort und legt es ab, ersetzt es aber nie. So legt jedes Schreiben,
   * auch das verzögerte der gemerkten Fassung, den ganzen jüngsten Stand ab und nie einen überholten.
   * Gemerkt wird nur ein Verzeichnis, das aus dem Gerät gelesen ist: Was nicht gelesen wurde, wird nie zurückgeschrieben,
   * und ein gescheitertes Lesen versucht der nächste Zugriff neu.
   */
  private verzeichnisWert: Promise<Verzeichnis> | null = null;
  /**
   * Eigene Änderungen an den Bereichen, die das Gerät noch nicht aufnehmen konnte, weil sein Verzeichnis gerade nicht
   * lesbar war: Sie gelten bis dahin im Arbeitsspeicher und werden auf das nächste gelesene Verzeichnis angewendet und
   * mit ihm abgelegt (ein in dieser Zeit angelegter Bereich ginge sonst verloren).
   */
  private vorgemerkt: BereichsAenderung[] = [];
  /**
   * Eigene Änderungen an den Bereichen, seit das laufende Laden begann: Sie sind mindestens so neu wie die Antwort des
   * Dienstes und gelten nach ihr weiter (sonst verdrängte eine ältere Liste einen eben angelegten Bereich).
   */
  private nachAbfrage: BereichsAenderung[] | null = null;
  private verzeichnisLauf: Promise<{ verzeichnis: Verzeichnis; frisch: boolean }> | null = null;
  private readonly ablagen = new Map<string, ZentralAblage>();
  /** Zuletzt verarbeitete Fassungen: nach einer Ruhe abgelegt, beim Verlassen der Seite sofort. */
  private readonly seitAblage: VerzoegertesAblegen<Verzeichnis>;
  private readonly abbauen: (() => void)[] = [];

  constructor(o: ZentralAnschlussOptionen) {
    // Der Weg der Anbindung (in der App über ihr Schema und ihren Kanal); eigene Angaben gehen vor (Tests).
    const weg = wegVon(o.anbindung);
    const abrufen = o.abrufen ?? weg.abrufen ?? fetch.bind(globalThis);
    this.uhr = o.uhr ?? (() => Date.now());
    this.schluessel = ablageSchluessel(o.anbindung);
    this.speicher = o.zwischenspeicher ?? zwischenspeicherFuer(this.schluessel);
    this.dienst = new SyncDienst({ schnittstelle: weg.schnittstelle, geraet: o.geraet ?? zufallsKennung(), abrufen, zeitlimitMs: o.zeitlimitMs });
    this.ausgang = new Ausgang({ dienst: this.dienst, speicher: this.speicher, uhr: this.uhr, zusammenfuehrer: o.zusammenfuehrer ?? zusammenfuehrerFuer, ...o.ausgang });
    this.umbauten = new Umbauten({ ausgang: this.ausgang, dienst: this.dienst, baumImGeraet: (b) => this.baumImGeraet(b) });
    this.ausgang.nachUmbau = (e) => this.nachGesendet(e);
    this.abbauen.push(this.ausgang.beiAenderung((m) => void this.nachSchreiben(m)));
    this.sse = o.sse ?? weg.sse ?? sseOeffnerWaehlen(abrufen, [HERZSCHLAG, BEREICH_ENTFERNT]);
    this.fenster = o.fenster;
    this.wiederverbinden = {
      ab: o.wiederverbindenAbMs ?? ZENTRAL_VORGABEN.wiederverbindenAbMs,
      bis: o.wiederverbindenBisMs ?? ZENTRAL_VORGABEN.wiederverbindenBisMs,
      stille: o.stilleBisMs ?? ZENTRAL_VORGABEN.stilleBisMs,
    };
    this.bereithalter = new Bereithalter({
      dienst: this.dienst,
      speicher: this.speicher,
      baumMerken: (b, eintraege) => this.baumMerken(b, eintraege),
      grenzen: o.bereithalten ?? (() => ({ bereiche: OHNE_NETZ_VORGABEN.bereiche, texteBytes: OHNE_NETZ_VORGABEN.texteBytes })),
      istText: istTextDatei,
      uhr: this.uhr,
    });
    // Wieder verbunden: die zuletzt geöffneten Bereiche auf den neuen Stand bringen.
    let vorher = this.dienst.verbindung;
    this.abbauen.push(
      this.dienst.beiVerbindung((z) => {
        if (z === 'verbunden' && vorher !== 'verbunden') void this.bereithalter.anstossen();
        vorher = z;
      }),
    );
    this.seitAblage = new VerzoegertesAblegen(
      (v) => this.speicher.verzeichnis.schreiben(VERZEICHNIS_SCHLUESSEL, v),
      ZENTRAL_VORGABEN.seitMerkenMs,
      o.fenster,
    );
    this.abbauen.push(() => this.seitAblage.abbauen());
    if (o.fenster) {
      const online = () => this.ausgang.jetztVersuchen();
      o.fenster.addEventListener('online', online);
      this.abbauen.push(() => o.fenster?.removeEventListener('online', online));
    }
  }

  /** Die Ablage eines Speichers des Dienstes (eine je Speicher). */
  ablage(speicherId: string): ZentralAblage {
    let ablage = this.ablagen.get(speicherId);
    if (!ablage) {
      ablage = new ZentralAblage(this, speicherId);
      this.ablagen.set(speicherId, ablage);
    }
    return ablage;
  }

  /**
   * Zuletzt bekanntes Verzeichnis zum Lesen (zuerst aus dem Gerät), immer dasselbe Objekt. Kann das Gerät es gerade nicht
   * lesen, ein leeres mit den vorgemerkten eigenen Änderungen, das nie abgelegt wird.
   */
  async verzeichnis(): Promise<Verzeichnis> {
    return (await this.gelesenesVerzeichnis()) ?? this.ungelesenesVerzeichnis();
  }

  /** Ersatz, solange das Gerät sein Verzeichnis nicht lesen kann: leer bis auf die vorgemerkten eigenen Änderungen; nie abgelegt. */
  private ungelesenesVerzeichnis(): Verzeichnis {
    const leer = LEERES_VERZEICHNIS();
    leer.bereiche = this.vorgemerkt.reduce((liste, aendern) => aendern(liste), leer.bereiche);
    return leer;
  }

  /** Das gemerkte Verzeichnis zum Fortschreiben; null, wenn das Gerät es nicht lesen konnte (der nächste Zugriff liest neu). */
  private async gelesenesVerzeichnis(): Promise<Verzeichnis | null> {
    const lesen = (this.verzeichnisWert ??= this.speicher.verzeichnis
      .lesen(VERZEICHNIS_SCHLUESSEL)
      .then((v) => this.vorgemerktAnwenden(v ?? LEERES_VERZEICHNIS())));
    try {
      return await lesen;
    } catch (fehler) {
      if (this.verzeichnisWert === lesen) this.verzeichnisWert = null;
      console.error(fehler);
      return null;
    }
  }

  /** Wendet die vorgemerkten Änderungen in ihrer Reihenfolge auf das gelesene Verzeichnis an und legt es dann ab. */
  private async vorgemerktAnwenden(v: Verzeichnis): Promise<Verzeichnis> {
    if (this.vorgemerkt.length === 0) return v;
    const aenderungen = this.vorgemerkt;
    this.vorgemerkt = [];
    v.bereiche = aenderungen.reduce((liste, aendern) => aendern(liste), v.bereiche);
    await this.speicher.verzeichnis.schreiben(VERZEICHNIS_SCHLUESSEL, v).catch(() => undefined);
    return v;
  }

  /** Speicher und Bereiche frisch vom Dienst; ohne Verbindung das zuletzt bekannte Verzeichnis. Gleichzeitige Aufrufe teilen eine Abfrage. */
  verzeichnisLaden(): Promise<{ verzeichnis: Verzeichnis; frisch: boolean }> {
    if (!this.verzeichnisLauf) {
      this.verzeichnisLauf = this.verzeichnisAbfragen();
      void this.verzeichnisLauf.catch(() => undefined).finally(() => (this.verzeichnisLauf = null));
    }
    return this.verzeichnisLauf;
  }

  private async verzeichnisAbfragen(): Promise<{ verzeichnis: Verzeichnis; frisch: boolean }> {
    const nachher: BereichsAenderung[] = [];
    this.nachAbfrage = nachher;
    const gemerkt = await this.gelesenesVerzeichnis();
    try {
      const [speicher, bereiche] = await Promise.all([this.dienst.speicher(), this.dienst.bereiche()]);
      if (!speicher.ok || !bereiche.ok) return { verzeichnis: gemerkt ?? this.ungelesenesVerzeichnis(), frisch: false };
      const eigene = [...this.vorgemerkt, ...nachher];
      const frisch = { speicher: speicher.wert, bereiche: eigene.reduce((liste, aendern) => aendern(liste), bereiche.wert) };
      // Nicht gelesen: Die Fassungen im Gerät sind unbekannt, abgelegt wird nichts.
      if (!gemerkt) return { verzeichnis: { ...frisch, seit: {} }, frisch: true };
      Object.assign(gemerkt, frisch);
      await this.speicher.verzeichnis.schreiben(VERZEICHNIS_SCHLUESSEL, gemerkt).catch(() => undefined);
      return { verzeichnis: gemerkt, frisch: true };
    } catch (fehler) {
      if (!(fehler instanceof Getrennt)) throw fehler;
      return { verzeichnis: gemerkt ?? this.ungelesenesVerzeichnis(), frisch: false };
    } finally {
      if (this.nachAbfrage === nachher) this.nachAbfrage = null;
    }
  }

  /** Nimmt einen neu angelegten oder wiederhergestellten Bereich ins Verzeichnis auf. */
  bereichMerken(info: DienstBereich): Promise<void> {
    return this.bereicheAendern((bereiche) => {
      // Kennt die Liste schon einen neueren Stand des Bereichs, gilt der.
      if (bereiche.some((b) => b.id === info.id && b.fassung > info.fassung)) return bereiche;
      return [...bereiche.filter((b) => b.id !== info.id), info];
    });
  }

  /** Nimmt einen Bereich aus dem Verzeichnis (im Papierkorb); die gemerkte Fassung bleibt für das Wiederherstellen. */
  bereichVergessen(id: string): Promise<void> {
    return this.bereicheAendern((bereiche) => bereiche.filter((b) => b.id !== id));
  }

  /**
   * Wendet eine eigene Änderung an und legt das Verzeichnis ab; läuft gerade eine Abfrage, gilt sie auch nach ihr. Ist
   * das Verzeichnis im Gerät gerade nicht lesbar, bleibt sie vorgemerkt, bis es gelesen werden kann.
   */
  private async bereicheAendern(aendern: BereichsAenderung): Promise<void> {
    this.nachAbfrage?.push(aendern);
    this.vorgemerkt.push(aendern);
    const v = await this.gelesenesVerzeichnis();
    // Hat das Lesen sie schon angewendet (oder ein anderer Aufruf), ist nichts mehr vorgemerkt.
    if (v) await this.vorgemerktAnwenden(v);
  }

  /** Ist der Speicher laut frischem Verzeichnis erreichbar? Nur dann sagt sein Fehlen in der Liste etwas aus. */
  static speicherErreichbar(v: Verzeichnis, speicher: string): boolean {
    return v.speicher.some((s) => s.id === speicher && s.erreichbar);
  }

  /** Merkt die zuletzt verarbeitete Fassung eines Bereichs (für `seit` beim nächsten Start). */
  async seitMerken(bereich: string, fassung: number): Promise<void> {
    const v = await this.gelesenesVerzeichnis();
    if (!v) return;
    v.seit[bereich] = fassung;
    this.seitAblage.vormerken(v);
  }

  // ---- Baum im Gerät ----

  /** Zuletzt bekannter Baum eines Bereichs beim Dienst; null, wenn keiner im Gerät liegt. */
  async baumImGeraet(bereich: string): Promise<DienstEintrag[] | null> {
    const da = this.baeume.get(bereich);
    if (da) return da;
    const b = await this.speicher.baeume.lesen(bereich).catch(() => undefined);
    if (b) this.baeume.set(bereich, b.eintraege);
    return b?.eintraege ?? null;
  }

  async baumMerken(bereich: string, eintraege: DienstEintrag[]): Promise<void> {
    this.baeume.set(bereich, eintraege);
    await this.speicher.baeume.schreiben(bereich, { bereich, eintraege }).catch(() => undefined);
  }

  /**
   * Nach einem gesendeten Umbau (vorgemerkt oder gleich gesendet): Baum und Stände im Gerät wie beim Dienst, damit die
   * Projektion ohne Netz nichts doppelt oder gar nicht anwendet.
   */
  async nachGesendet(e: AusgangEintrag): Promise<void> {
    const baum = await this.baumImGeraet(e.bereich);
    const nachher = baum ? baumNach(baum, e) : null;
    if (nachher) await this.baumMerken(e.bereich, nachher);
    const u = e.umbau;
    if (u?.aktion === 'verschieben' || u?.aktion === 'kopieren') await this.staendeUmziehen(e.bereich, e.pfad, u.ziel, u.aktion === 'kopieren');
    if (u?.aktion === 'verschieben') await this.spiegelStaendeUmziehen(e.bereich, e.pfad, u.ziel, nachher);
    if (u?.aktion === 'kopieren') await this.spiegelStaendeVergessen(e.bereich, spiegelVon(u.ziel, true));
    if (u?.aktion === 'papierkorb') await this.staendeVergessen(e.bereich, e.pfad);
  }

  /** Der Dienst hat den Spiegel mitgenommen (`begleitdateien.ts`): die Stände im Gerät ebenso, Verdrängtes vergessen. */
  private async spiegelStaendeUmziehen(bereich: string, von: RelPfad, nach: RelPfad, nachher: DienstEintrag[] | null): Promise<void> {
    const seiteOhneText = !!nachher && seiteOhneTextZiehtMit(projizieren(nachher, []), von, nach);
    for (const s of spiegelUmzuege(von, nach, seiteOhneText)) {
      if (s.alt.toLowerCase() !== s.neu.toLowerCase()) await this.staendeVergessen(bereich, s.neu);
      await this.staendeUmziehen(bereich, s.alt, s.neu);
    }
  }

  /** Eine neue Seite oder Kopie beginnt beim Dienst ohne Spiegel: Was das Gerät dort kannte, gilt nicht mehr. */
  private async spiegelStaendeVergessen(bereich: string, pfade: readonly RelPfad[]): Promise<void> {
    for (const p of pfade) await this.staendeVergessen(bereich, p);
  }

  /** Eine gesendete Datei steht danach auch im Baum im Gerät (sonst fehlte eine neue Seite, wenn das Netz gleich wieder geht). */
  private async nachSchreiben(m: AusgangMeldung): Promise<void> {
    const r = m.ergebnis;
    if (r.art !== 'gesendet' || r.gesendet.art === 'umbau') return;
    if (r.gesendet.nurAnlegen) await this.spiegelStaendeVergessen(m.bereich, spiegelVon(r.gesendet.pfad, false));
    const fassung = r.text?.fassung ?? r.datei?.fassung;
    // Erst im Arbeitsspeicher (gleich danach liest die Projektion), dann dauerhaft.
    const baum = this.baeume.get(m.bereich) ?? (await this.baumImGeraet(m.bereich));
    if (baum && fassung && !baum.some((x) => x.pfad === r.gesendet.pfad && x.fassung === fassung)) {
      await this.baumMerken(m.bereich, baumNach(baum, r.gesendet, fassung));
    }
  }

  async staendeUmziehen(bereich: string, von: RelPfad, nach: RelPfad, kopie = false): Promise<void> {
    const alle = await this.speicher.stand.alle().catch(() => [] as StandEintrag[]);
    for (const s of alle) {
      if (s.bereich !== bereich) continue;
      const neu = praefixTauschen(s.pfad, von, nach);
      if (neu === null) continue;
      if (!kopie) await this.speicher.stand.entfernen(dateiSchluessel(bereich, s.pfad)).catch(() => undefined);
      await this.speicher.stand.schreiben(dateiSchluessel(bereich, neu), { ...s, pfad: neu }).catch(() => undefined);
    }
  }

  async staendeVergessen(bereich: string, ordner: RelPfad): Promise<void> {
    const alle = await this.speicher.stand.alle().catch(() => [] as StandEintrag[]);
    for (const s of alle) {
      if (s.bereich === bereich && liegtIn(s.pfad, ordner)) await this.speicher.stand.entfernen(dateiSchluessel(bereich, s.pfad)).catch(() => undefined);
    }
  }

  /** Bereiche, deren Baum im Gerät liegt (ohne Netz lassen sich nur sie öffnen). */
  async imGeraet(ids: readonly string[]): Promise<Set<string>> {
    const da = await Promise.all(ids.map(async (id) => ((await this.baumImGeraet(id)) ? id : null)));
    return new Set(da.filter((id): id is string => id !== null));
  }

  anhalten(): void {
    this.bereithalter.abbrechen();
    this.ausgang.anhalten();
    for (const a of this.abbauen.splice(0)) a();
  }
}

// ---- Ablage je Speicher ----

export class ZentralAblage implements Ablage {
  readonly art = 'zentral' as const;
  readonly echteDateien = false;

  constructor(
    private readonly a: ZentralAnschluss,
    readonly speicherId: string,
  ) {}

  get orte(): readonly string[] {
    return [this.speicherId];
  }

  /**
   * Zuletzt geöffnete Bereiche dieses Speichers. Antwortet der Speicher, fehlen Bereiche, die es dort nicht mehr gibt
   * (Papierkorb); ihr Eintrag bleibt im Gerät und erscheint nach dem Wiederherstellen wieder mit seiner Seite.
   */
  async zuletzt(): Promise<ZuletztEintrag[]> {
    const [alle, { verzeichnis, frisch }] = await Promise.all([this.a.speicher.zuletzt.alle(), this.a.verzeichnisLaden()]);
    const pruefen = frisch && ZentralAnschluss.speicherErreichbar(verzeichnis, this.speicherId);
    const da = new Set(verzeichnis.bereiche.map((b) => b.id));
    const eigene = alle.filter((z) => this.gehoertDazu(z.id) && (!pruefen || da.has(z.id)));
    if (frisch) return eigene;
    // Ohne Verbindung nur, was sich öffnen lässt: Bereiche mit Baum im Gerät.
    const imGeraet = await this.a.imGeraet(eigene.map((z) => z.id));
    return eigene.filter((z) => imGeraet.has(z.id));
  }

  vergessen(id: string): Promise<void> {
    return this.a.speicher.zuletzt.vergessen(id);
  }

  /** Zentrale Speicher kennen keine Auswahl im Gerät; die Hülle bietet sie nur bei `echteDateien` an. */
  async ordnerWaehlen(): Promise<Ergebnis<Arbeitsbereich>> {
    return schlecht('abgebrochen');
  }

  async dateiWaehlen(): Promise<Ergebnis<Arbeitsbereich>> {
    return schlecht('abgebrochen');
  }

  async berechtigung(id: string): Promise<'erteilt' | 'nachfragen' | 'verweigert' | 'fehlt'> {
    const v = await this.a.verzeichnis();
    return v.bereiche.some((b) => b.id === id) ? 'erteilt' : 'fehlt';
  }

  async wiederOeffnen(id: string): Promise<Ergebnis<Arbeitsbereich>> {
    const { verzeichnis, frisch } = await this.a.verzeichnisLaden();
    const info = verzeichnis.bereiche.find((b) => b.id === id && b.speicher === this.speicherId);
    if (!info) return frisch ? schlecht('nicht_gefunden') : keineVerbindung();
    if (!frisch && !(await this.a.imGeraet([id])).has(id)) return keineVerbindung();
    return gut(await this.oeffnenMit(info, frisch ? info.fassung : verzeichnis.seit[id]));
  }

  merkeSeite(id: string, seite: RelPfad | undefined): Promise<void> {
    return this.a.speicher.zuletzt.merkeSeite(id, seite);
  }

  /** Der Bereich ist offen: Er kommt in "Zuletzt geöffnet" und wird für die Zeit ohne Netz bereitgehalten. */
  async geoeffnet(bereich: Arbeitsbereich): Promise<void> {
    if (!(bereich instanceof ZentralArbeitsbereich) || !this.gehoertDazu(bereich.id)) return;
    await this.a.speicher.zuletzt.eintragen({ id: bereich.id, name: bereich.name, art: 'zentral' });
    // Im Hintergrund: dieser und die anderen zuletzt geöffneten Bereiche für die Zeit ohne Netz.
    void this.a.bereithalter.anstossen().catch(() => undefined);
  }

  async speicherbereichAnlegen(name: string): Promise<Ergebnis<Arbeitsbereich>> {
    try {
      const r = await this.a.dienst.bereichAnlegen(this.speicherId, name);
      if (!r.ok) return r;
      await this.a.bereichMerken(r.wert);
      return gut(await this.oeffnenMit(r.wert, r.wert.fassung));
    } catch (fehler) {
      if (fehler instanceof Getrennt) return keineVerbindung();
      throw fehler;
    }
  }

  async speicherbereiche(): Promise<EigenerBereich[]> {
    const { verzeichnis, frisch } = await this.a.verzeichnisLaden();
    const eigene = verzeichnis.bereiche.filter((b) => b.speicher === this.speicherId);
    // Ohne Verbindung nur Bereiche mit Baum im Gerät (nur zeigen, was machbar ist).
    const imGeraet = frisch ? null : await this.a.imGeraet(eigene.map((b) => b.id));
    return eigene.filter((b) => !imGeraet || imGeraet.has(b.id)).map(({ id, name }) => ({ id, name }));
  }

  private gehoertDazu(id: string): boolean {
    return id.startsWith(`${this.speicherId}:`);
  }

  // ---- Ganze Bereiche: Papierkorb des Speichers ----

  /**
   * Folgenvorschau: zuerst geht Wartendes dieses Bereichs raus (sonst `abgebrochen` mit `UNGESENDET`), dann Folgen und
   * Baum, in dieser Reihenfolge: Was danach noch dazukommt, ändert die Fassung, und das Löschen lehnt ab. Gehaltenes
   * (vom Speicher abgelehnt) hält das nicht auf: Es bleibt im Gerät und gehört weiter zum Bereich, auch im
   * Papierkorb.
   */
  async bereichFolgen(id: string): Promise<Ergebnis<BereichFolgen>> {
    if (!this.gehoertDazu(id)) return schlecht('nicht_gefunden');
    try {
      await this.a.ausgang.allesSenden(id);
      if (this.a.ausgang.liste(id).some((e) => !gehalten(e))) return schlecht('abgebrochen', undefined, UNGESENDET);
      const folgen = await this.a.dienst.loeschfolgen(id);
      if (!folgen.ok) return folgen;
      const baum = await this.a.dienst.baum(id);
      if (!baum.ok) return baum;
      const f = folgen.wert;
      return gut({
        id,
        name: f.name,
        ort: f.ort,
        papierkorb: { art: f.papierkorb_art, ort: f.papierkorb_ort ?? undefined },
        eintraege: baum.wert.map((e) => ({
          pfad: e.pfad,
          name: e.name,
          art: e.art,
          fassung: e.art === 'datei' ? { geaendert: e.geaendert, groesse: e.groesse } : undefined,
        })),
        mitgenommen: f.mitgenommen,
        verborgen: f.verborgen,
        stand: String(f.fassung),
      });
    } catch (fehler) {
      if (fehler instanceof Getrennt) return keineVerbindung();
      throw fehler;
    }
  }

  async bereichInPapierkorb(id: string, stand: string): Promise<Ergebnis<BereichImPapierkorb>> {
    const fassung = Number(stand);
    if (!this.gehoertDazu(id) || !Number.isInteger(fassung)) return schlecht('nicht_gefunden');
    try {
      const r = await this.a.dienst.bereichInPapierkorb(id, fassung);
      if (!r.ok) return r;
      await this.a.bereichVergessen(id);
      return gut(this.ausKorb(r.wert));
    } catch (fehler) {
      if (fehler instanceof Getrennt) return keineVerbindung();
      throw fehler;
    }
  }

  async bereichePapierkorb(): Promise<BereichImPapierkorb[]> {
    try {
      const r = await this.a.dienst.bereichePapierkorb();
      return r.ok ? r.wert.filter((b) => b.speicher === this.speicherId).map((b) => this.ausKorb(b)) : [];
    } catch (fehler) {
      if (fehler instanceof Getrennt) return [];
      throw fehler;
    }
  }

  async bereichWiederherstellen(id: string): Promise<Ergebnis<{ id: string; name: string }>> {
    if (!this.gehoertDazu(id)) return schlecht('nicht_gefunden');
    try {
      const r = await this.a.dienst.bereichWiederherstellen(id);
      if (!r.ok) return r;
      await this.a.bereichMerken(r.wert);
      return gut({ id: r.wert.id, name: r.wert.name });
    } catch (fehler) {
      if (fehler instanceof Getrennt) return keineVerbindung();
      throw fehler;
    }
  }

  private ausKorb(b: DienstImPapierkorb): BereichImPapierkorb {
    return { id: `${b.speicher}:${b.id}`, name: b.name, geloescht: b.geloescht, ort: b.ort };
  }

  /** Holt den Bereich; in "Zuletzt geöffnet" kommt er erst, wenn er offen ist (`geoeffnet`). */
  private async oeffnenMit(info: DienstBereich, seit: number | undefined): Promise<ZentralArbeitsbereich> {
    return new ZentralArbeitsbereich(this.a, info, seit);
  }
}

// ---- Arbeitsbereich ----

type Rueckruf = (aenderungen: Aenderung[]) => void;

export class ZentralArbeitsbereich implements Arbeitsbereich, AusgangsAnzeige, UmbauAnzeige, MitSpeicherOrt {
  readonly id: string;
  readonly name: string;
  /** Kennung des Speichers beim Dienst ('cloud', 'nas'). */
  readonly speicherOrt: string;
  readonly art = 'zentral' as const;
  readonly faehigkeiten = FAEHIGKEITEN_ZENTRAL;
  private readonly fassungen: FassungsBuch;
  private readonly rueckrufe = new Set<Rueckruf>();
  private readonly verschwindenBeobachter = new Set<(info: BereichVerschwunden) => void>();
  /** Abrisse des Stroms seit der letzten offenen Verbindung; ab zwei prüft das Verzeichnis, ob es den Bereich noch gibt. */
  private abrisse = 0;
  private weg = false;
  private readonly anzeigen = new Map<RelPfad, string>();
  private strom: SseVerbindung | null = null;
  private stromZeitgeber: ReturnType<typeof setTimeout> | undefined;
  private stilleZeitgeber: ReturnType<typeof setTimeout> | undefined;
  private stromAbstand: number;
  private seitUnbekanntGemeldet = false;
  private abbauen: (() => void)[] = [];
  private readonly ausgangAbmelden: (() => void)[] = [];
  private readonly ausgangBeobachter = new Set<(meldung: AusgangsMeldung) => void>();
  private readonly umbauBeobachter = new Set<(meldung: UmbauMeldung) => void>();
  /** Projektion zum Stand des Ausgangs und Baum, aus dem sie gerechnet ist. */
  private projektionWert: { stand: number; baum: DienstEintrag[]; wert: Projektion } | null = null;
  private geschlossen = false;

  constructor(
    private readonly a: ZentralAnschluss,
    info: DienstBereich,
    private seit: number | undefined,
  ) {
    this.id = info.id;
    this.name = info.name;
    this.speicherOrt = info.speicher;
    this.fassungen = new FassungsBuch(a.uhr);
    this.stromAbstand = a.wiederverbinden.ab;
    this.ausgangAbmelden.push(
      a.ausgang.beiAenderung((m) => {
        if (m.bereich !== this.id) return;
        if (m.eintrag?.art === 'umbau') return this.nachUmbauGesendet(m);
        // Zuerst das offene Dokument (es übernimmt einen zusammengeführten Text), dann die Meldung als Änderung.
        const meldung = this.alsMeldung(m.pfad, m.ergebnis, m.ziele);
        if (meldung) for (const r of [...this.ausgangBeobachter]) r(meldung);
        this.nachSenden(m);
      }),
      a.ausgang.beiNeuordnung((bereich) => {
        if (bereich !== this.id) return;
        this.umbauMelden({ art: 'liste' });
        // Was im Baum vorgemerkt steht, hat sich geändert: der Datenkern liest neu.
        this.melden([{ art: 'unklar', pfad: '' }]);
      }),
    );
  }

  get verbindung(): VerbindungsZustand {
    return this.a.dienst.verbindung;
  }

  ausstehend(pfad: RelPfad): boolean {
    const e = this.a.ausgang.eintrag(this.id, pfad);
    return e !== undefined && !ablehnungVon(e);
  }

  abgelehnt(pfad: RelPfad): AblageFehler | undefined {
    const e = this.a.ausgang.eintrag(this.id, pfad);
    return e && ablehnungVon(e);
  }

  beiAusgang(rueckruf: (meldung: AusgangsMeldung) => void): () => void {
    this.ausgangBeobachter.add(rueckruf);
    return () => this.ausgangBeobachter.delete(rueckruf);
  }

  private alsMeldung(pfad: RelPfad, ergebnis: SendeErgebnis, ziele?: RelPfad[]): AusgangsMeldung | null {
    switch (ergebnis.art) {
      case 'leer':
        return null;
      case 'wartet':
        return { art: 'wartet', pfad };
      case 'zusammenstoss': {
        // Endgültig abgelehnt: Der Inhalt bleibt im Gerät, die Seite nennt den Grund. Kam inzwischen neuer
        // Inhalt, geht der hinaus, und die Seite wartet.
        const abgelehnt = this.abgelehnt(pfad);
        return abgelehnt ? { art: 'fehler', pfad, fehler: abgelehnt } : { art: 'wartet', pfad };
      }
      case 'fehler':
        return { art: 'fehler', pfad, fehler: ergebnis.fehler };
      case 'gesendet': {
        const t = ergebnis.text;
        if (!t) return { art: 'gesendet', pfad };
        const gilt = { text: t.text, fassung: this.fassungen.fuer(pfad, t.fassung, bytes(t.text)) };
        return { art: 'gesendet', pfad, gesendet: ergebnis.gesendet.text, gilt, ...(ziele ? { ziele } : {}) };
      }
    }
  }

  // ---- Vorgemerkte Umbauten ----

  umbauten(): WartenderUmbau[] {
    return this.a.umbauten.wartend(this.id);
  }

  beiUmbau(rueckruf: (meldung: UmbauMeldung) => void): () => void {
    this.umbauBeobachter.add(rueckruf);
    return () => this.umbauBeobachter.delete(rueckruf);
  }

  async waehlen(vorgangId: string, wahl: Wahl): Promise<Ergebnis<void>> {
    const r = await this.a.umbauten.waehlen(this.id, vorgangId, wahl);
    if (!r.ok) return r;
    this.fassungen.vergessen('');
    if (r.wert.umzuege.length > 0) this.umbauMelden({ art: 'gewaehlt', gewaehlt: r.wert });
    if (r.wert.wahl === 'zusammenfuehren') {
      // Die neue Seite trägt jetzt beide Texte: das offene Dokument liest sie neu.
      const t = this.a.ausgang.liste(this.id).find((e) => e.vorgang?.id === vorgangId && e.art === 'text');
      if (t) this.melden([{ art: 'geaendert', pfad: t.pfad }]);
    }
    return gut(undefined);
  }

  wartetAufWahl(pfad: RelPfad): boolean {
    const e = this.a.ausgang.eintrag(this.id, pfad);
    return !!e && this.a.ausgang.wartetAufWahl(e);
  }

  private umbauMelden(m: UmbauMeldung): void {
    for (const r of [...this.umbauBeobachter]) r(m);
  }

  private nachUmbauGesendet(m: AusgangMeldung): void {
    const e = m.eintrag;
    if (e) this.fassungen.vergessen(e.pfad);
    if (e?.umbau && 'ziel' in e.umbau) this.fassungen.vergessen(e.umbau.ziel);
    if (m.ergebnis.art === 'zusammenstoss' && e) {
      const umbau = this.umbauten().find((u) => u.vorgang.id === (e.vorgang?.id ?? `eintrag:${e.folge ?? 0}`));
      if (umbau) this.umbauMelden({ art: 'zusammenstoss', umbau });
    }
    this.umbauMelden({ art: 'liste' });
    // Das Vorgemerkte ist jetzt beim Dienst (oder wartet auf eine Wahl): die Zeichen im Baum ändern sich.
    this.melden([{ art: 'unklar', pfad: '' }]);
  }

  // ---- Lesen ----

  async auflisten(ordner: RelPfad, optionen?: { rekursiv?: boolean }): Promise<Ergebnis<Eintrag[]>> {
    const geprueft = pfadPruefen(ordner, true);
    if (!geprueft.ok) return geprueft;
    const alle = await this.eintraege(true);
    if (!alle.ok) return alle;
    if (ordner !== '' && !alle.wert.some((e) => e.pfad === ordner && e.art === 'ordner')) return schlecht('nicht_gefunden', ordner);
    return gut(alle.wert.filter((e) => (optionen?.rekursiv ? e.pfad !== ordner && liegtIn(e.pfad, ordner) : elternPfad(e.pfad) === ordner)));
  }

  async info(pfad: RelPfad): Promise<Ergebnis<Eintrag>> {
    const geprueft = pfadPruefen(pfad, true);
    if (!geprueft.ok) return geprueft;
    if (pfad === '') return gut({ pfad, name: this.name, art: 'ordner' });
    // MarkdownCraft-Dateien (.klartext/, etwa die Begriffe) zeigt der Baum des Dienstes nicht: ihre Angaben kommen
    // aus dem Lesen selbst, das den Stand im Gerät und die Fassung des Dienstes ohnehin führt.
    if (liegtIn(pfad, KLARTEXT_ORDNER)) {
      const r = await this.leseText(pfad);
      if (!r.ok) return r;
      return gut({ pfad, name: dateiName(pfad), art: 'datei', fassung: r.wert.fassung });
    }
    const alle = await this.eintraege(true);
    if (!alle.ok) return alle;
    const eintrag = alle.wert.find((e) => e.pfad === pfad);
    return eintrag ? gut(eintrag) : schlecht('nicht_gefunden', pfad);
  }

  /**
   * Liest einen Text. Kommt er aus dem Ausgang, liegt er nur im Gerät; dann nennt `bestaetigt` den angenommenen Text,
   * auf dem er beruht.
   */
  async leseText(pfad: RelPfad): Promise<Ergebnis<GelesenerText>> {
    const geprueft = pfadPruefen(pfad, false);
    if (!geprueft.ok) return geprueft;
    const inhalt = await this.inhaltVon(pfad);
    if (inhalt.art === 'ohne') return schlecht('nicht_gefunden', pfad);
    const ausStand = (s: StandEintrag) => gut({ text: s.text, fassung: this.fassungen.fuer(pfad, s.etag, s.groesse) });
    if (inhalt.art === 'eintrag') {
      const e = inhalt.eintrag;
      const beimDienst = await this.gehaltenBeimDienst(pfad, e);
      if (beimDienst) return ausStand(beimDienst);
      const text = e.art === 'text' ? (e.text ?? '') : dekodieren(e.daten ?? new Uint8Array());
      return gut({ text, fassung: this.lokaleFassung(pfad, e), bestaetigt: e.art === 'text' ? (e.basisText ?? '') : undefined });
    }
    const stand = await this.standLesen(inhalt.pfad);
    return stand.ok ? ausStand(stand.wert) : stand.fehler.pfad === inhalt.pfad ? { ok: false, fehler: { ...stand.fehler, pfad } } : stand;
  }

  /**
   * Der Stand einer Datei beim Dienst. Getrennt genügt der letzte Stand im Gerät; der Ereignisstrom meldet beim
   * Wiederverbinden, was sich geändert hat.
   */
  private async standLesen(ort: RelPfad): Promise<Ergebnis<StandEintrag>> {
    const schluessel = dateiSchluessel(this.id, ort);
    const stand = await this.a.speicher.stand.lesen(schluessel).catch(() => undefined);
    const ohneNetz = () => (stand ? gut(stand) : keineVerbindung<StandEintrag>(ort));
    if (ohneVerbindung(this.a.dienst.verbindung) && stand) return ohneNetz();
    try {
      const r = await this.a.dienst.datei(this.id, ort, stand?.etag);
      if (!r.ok) {
        if (r.fehler.art === 'nicht_gefunden') await this.a.speicher.stand.entfernen(schluessel).catch(() => undefined);
        return r;
      }
      if (r.wert.unveraendert) return stand ? gut(stand) : schlecht('unbekannt', ort, '304 ohne Stand');
      const neu: StandEintrag = { bereich: this.id, pfad: ort, etag: r.wert.fassung, text: dekodieren(r.wert.daten), groesse: r.wert.daten.length };
      await this.a.speicher.stand.schreiben(schluessel, neu).catch(() => undefined);
      return gut(neu);
    } catch (fehler) {
      if (fehler instanceof Getrennt) return ohneNetz();
      throw fehler;
    }
  }

  /**
   * Hält der Dienst schon genau den Text eines gehaltenen Eintrags, etwa weil ein anderes Gerät ihn
   * so schrieb, ist nichts mehr zu senden, und der Text ist vom Dienst geliefert: Er gilt wie angenommen
   * (`Ausgang.liegtBeimDienst`), und gelesen wird der Stand des Dienstes. Sonst beruhte, was danach getippt wird, auf dem
   * Stand vor dem Gehaltenen, und der Dienst fügte dessen Änderung ein zweites Mal ein. Nur wenn verbunden und der
   * Eintrag genau an diesem Pfad liegt: Ein gehaltener Eintrag ging nach allen Umbauten davor hinaus, und ein Umbau
   * danach, der seinen Ort berührt, verbirgt ihn (`inhaltVon`) oder lässt den Stand dort, wie er ist (Kopie). Ein
   * ausstehender Umbau anderer Seiten hält das nicht auf.
   */
  private async gehaltenBeimDienst(pfad: RelPfad, e: AusgangEintrag): Promise<StandEintrag | undefined> {
    if (e.art !== 'text' || e.pfad !== pfad || !gehalten(e) || this.a.ausgang.inFlug(e)) return undefined;
    if (ohneVerbindung(this.a.dienst.verbindung)) return undefined;
    const stand = await this.standLesen(pfad).catch(() => undefined);
    if (!stand?.ok || stand.wert.text !== (e.text ?? '')) return undefined;
    return this.a.ausgang.liegtBeimDienst(e, stand.wert.etag) ? stand.wert : undefined;
  }

  async leseBinaer(pfad: RelPfad): Promise<Ergebnis<{ daten: Uint8Array; fassung: Fassung }>> {
    const geprueft = pfadPruefen(pfad, false);
    if (!geprueft.ok) return geprueft;
    const inhalt = await this.inhaltVon(pfad);
    if (inhalt.art === 'ohne') return schlecht('nicht_gefunden', pfad);
    if (inhalt.art === 'eintrag') {
      const e = inhalt.eintrag;
      const daten = e.art === 'binaer' ? (e.daten ?? new Uint8Array()) : new TextEncoder().encode(e.text ?? '');
      return gut({ daten, fassung: this.lokaleFassung(pfad, e) });
    }
    // Ohne Verbindung genügt wie bei `leseText` der letzte Stand einer Textdatei im Gerät (Ordner als ZIP
    // ohne Netz). Andere Dateien fragen weiter den Dienst; im Browser antwortet dann der Vorrat, falls er sie hat.
    const ausStand = async (): Promise<Ergebnis<{ daten: Uint8Array; fassung: Fassung }> | null> => {
      const stand = await this.a.speicher.stand.lesen(dateiSchluessel(this.id, inhalt.pfad)).catch(() => undefined);
      return stand ? gut({ daten: new TextEncoder().encode(stand.text), fassung: this.fassungen.fuer(pfad, stand.etag, stand.groesse) }) : null;
    };
    if (ohneVerbindung(this.a.dienst.verbindung)) {
      const gemerkt = await ausStand();
      if (gemerkt) return gemerkt;
    }
    try {
      const r = await this.a.dienst.datei(this.id, inhalt.pfad);
      if (!r.ok) return r;
      if (r.wert.unveraendert) return schlecht('unbekannt', pfad, '304 ohne Anfrage');
      return gut({ daten: r.wert.daten, fassung: this.fassungen.fuer(pfad, r.wert.fassung, r.wert.daten.length) });
    } catch (fehler) {
      if (fehler instanceof Getrennt) return (await ausStand()) ?? keineVerbindung(pfad);
      throw fehler;
    }
  }

  /**
   * Anfang einer Datei: aus dem Ausgang oder dem Stand im Gerät, wenn die Datei dort liegt und es keine
   * Verbindung gibt, sonst nur dieser Anfang vom Dienst. Legt nichts im Gerät ab; ohne Verbindung und ohne Stand fragt
   * es nicht erst den Dienst (kein Warten je Datei), sondern meldet gleich "keine Verbindung".
   */
  async leseAnfang(pfad: RelPfad, bytes: number): Promise<Ergebnis<{ text: string; fassung: Fassung }>> {
    const r = await this.leseStueck(pfad, 0, bytes);
    return r.ok ? gut({ text: anfangAlsText(r.wert.daten, bytes), fassung: r.wert.fassung }) : r;
  }

  /** Ein Stück einer Datei, aus denselben Quellen wie `leseAnfang`. */
  async leseStueck(pfad: RelPfad, von: number, bytes: number): Promise<Ergebnis<Stueck>> {
    const geprueft = pfadPruefen(pfad, false);
    if (!geprueft.ok) return geprueft;
    const inhalt = await this.inhaltVon(pfad);
    if (inhalt.art === 'ohne') return schlecht('nicht_gefunden', pfad);
    if (inhalt.art === 'eintrag') {
      const e = inhalt.eintrag;
      const daten = e.art === 'text' ? textStueck(e.text ?? '', von, bytes) : (e.daten ?? new Uint8Array()).subarray(von, von + bytes);
      return gut({ daten, fassung: this.lokaleFassung(pfad, e) });
    }
    if (ohneVerbindung(this.a.dienst.verbindung)) {
      const stand = await this.a.speicher.stand.lesen(dateiSchluessel(this.id, inhalt.pfad)).catch(() => undefined);
      if (!stand) return keineVerbindung(pfad);
      return gut({ daten: textStueck(stand.text, von, bytes), fassung: this.fassungen.fuer(pfad, stand.etag, stand.groesse) });
    }
    try {
      const r = await this.a.dienst.dateiStueck(this.id, inhalt.pfad, von, bytes);
      if (!r.ok) return r;
      return gut({ daten: r.wert.daten, fassung: this.fassungen.fuer(pfad, r.wert.fassung, r.wert.groesse) });
    } catch (fehler) {
      if (fehler instanceof Getrennt) return keineVerbindung(pfad);
      throw fehler;
    }
  }

  /** Anzeige direkt vom Dienst (vom Pfad, an dem die Datei dort noch liegt); liegt sie im Ausgang, als Adresse im Gerät. */
  async anzeigeUrl(pfad: RelPfad): Promise<Ergebnis<string>> {
    const geprueft = pfadPruefen(pfad, false);
    if (!geprueft.ok) return geprueft;
    const inhalt = await this.inhaltVon(pfad);
    this.anzeigeFreigeben(pfad);
    if (inhalt.art === 'eintrag' && inhalt.eintrag.art === 'binaer' && typeof URL.createObjectURL === 'function') {
      const adresse = URL.createObjectURL(new Blob([(inhalt.eintrag.daten ?? new Uint8Array()) as Uint8Array<ArrayBuffer>]));
      this.anzeigen.set(pfad, adresse);
      return gut(adresse);
    }
    return gut(this.a.dienst.dateiAdresse(this.id, inhalt.art === 'speicher' ? inhalt.pfad : pfad));
  }

  // ---- Schreiben ----

  async schreibeText(pfad: RelPfad, text: string, optionen?: SchreibOptionen): Promise<Ergebnis<Fassung & Partial<Zusammengefuehrt>>> {
    // Was beim Nennen der Basis offen war, ohne Warten danach festgehalten: Nimmt der Dienst es an, bevor eingereiht
    // ist, beruht der neue Eintrag auf dem Angenommenen (`einreihen`).
    const auf = this.a.ausgang.eintrag(this.id, pfad);
    const geprueft = pfadPruefen(pfad, false);
    if (!geprueft.ok) return geprueft;
    if (optionen?.neu && (await this.existiert(pfad))) return schlecht('existiert_schon', pfad);
    const { basis, basisText } = await this.basisVon(pfad, optionen);
    const nurAnlegen = !!(optionen?.neu && optionen.vorgang);
    const eingereiht = await this.a.ausgang.einreihen({
      bereich: this.id,
      pfad,
      art: 'text',
      text,
      basis,
      basisText,
      ...(nurAnlegen ? { nurAnlegen, vorgang: optionen?.vorgang } : {}),
    }, auf);
    const { eintrag } = eingereiht;
    if (!eingereiht.nichtAbgelegt) optionen?.abgelegt?.();
    const r = await this.sendenOderWarten(eintrag);
    if (r.art === 'fehler') return { ok: false, fehler: r.fehler };
    const abgelehnt = this.ablehnungFuerSeite(eintrag, r);
    if (abgelehnt) return { ok: false, fehler: abgelehnt };
    if (r.art !== 'gesendet') return (await nichtGespeichert(eingereiht)) ?? gut({ ...this.lokaleFassung(pfad, eintrag), text, zusammengefuehrt: false, wartet: true });
    const antwort = r.text ?? (await this.standNach(pfad));
    if (!antwort) return gut({ ...this.lokaleFassung(pfad, eintrag), text, zusammengefuehrt: false });
    return gut({ ...this.fassungen.fuer(pfad, antwort.fassung, bytes(antwort.text)), text: antwort.text, zusammengefuehrt: antwort.text !== text });
  }

  async schreibeBinaer(pfad: RelPfad, daten: Uint8Array, optionen?: SchreibOptionen): Promise<Ergebnis<Fassung>> {
    const geprueft = pfadPruefen(pfad, false);
    if (!geprueft.ok) return geprueft;
    if (optionen?.neu && (await this.existiert(pfad))) return schlecht('existiert_schon', pfad);
    const eingereiht = await this.a.ausgang.einreihen({ bereich: this.id, pfad, art: 'binaer', daten });
    const { eintrag } = eingereiht;
    if (!eingereiht.nichtAbgelegt) optionen?.abgelegt?.();
    const r = await this.sendenOderWarten(eintrag);
    if (r.art === 'fehler') return { ok: false, fehler: r.fehler };
    const abgelehnt = this.ablehnungFuerSeite(eintrag, r);
    if (abgelehnt) return { ok: false, fehler: abgelehnt };
    if (r.art === 'gesendet' && r.datei) return gut(this.fassungen.fuer(pfad, r.datei.fassung, daten.length));
    return (await nichtGespeichert(eingereiht)) ?? gut(this.lokaleFassung(pfad, eintrag));
  }

  ordnerAnlegen(pfad: RelPfad, optionen?: UmbauOptionen): Promise<Ergebnis<void>> {
    return this.umbau({ aktion: 'ordner', pfad }, optionen);
  }

  async verschieben(pfad: RelPfad, ziel: RelPfad, optionen?: UmbauOptionen): Promise<Ergebnis<RelPfad>> {
    const geprueft = pfadPruefen(ziel, false);
    if (!geprueft.ok) return geprueft;
    if (pfad === ziel) return gut(ziel);
    if (liegtIn(ziel, pfad)) return schlecht('ungueltiger_name', ziel);
    const r = await this.umbau({ aktion: 'verschieben', pfad, ziel }, optionen);
    return r.ok ? gut(ziel) : r;
  }

  async kopieren(pfad: RelPfad, ziel: RelPfad, optionen?: UmbauOptionen): Promise<Ergebnis<RelPfad>> {
    const geprueft = pfadPruefen(ziel, false);
    if (!geprueft.ok) return geprueft;
    if (liegtIn(ziel, pfad)) return schlecht('ungueltiger_name', ziel);
    const r = await this.umbau({ aktion: 'kopieren', pfad, ziel }, optionen);
    return r.ok ? gut(ziel) : r;
  }

  inPapierkorb(pfad: RelPfad, optionen?: UmbauOptionen): Promise<Ergebnis<void>> {
    return this.umbau({ aktion: 'papierkorb', pfad }, optionen);
  }

  // ---- Überwachen und Schließen ----

  ueberwachen(rueckruf: Rueckruf): () => void {
    this.rueckrufe.add(rueckruf);
    if (this.rueckrufe.size === 1) this.beobachtungStarten();
    return () => {
      this.rueckrufe.delete(rueckruf);
      if (this.rueckrufe.size === 0) this.beobachtungBeenden();
    };
  }

  beiVerschwinden(rueckruf: (info: BereichVerschwunden) => void): () => void {
    this.verschwindenBeobachter.add(rueckruf);
    return () => this.verschwindenBeobachter.delete(rueckruf);
  }

  /** Sofort holen: Ereignisstrom neu (liefert Verpasstes nach) und den Ausgang senden. Auch bei Fensterfokus. */
  jetztHolen(): void {
    if (this.geschlossen || this.weg) return;
    if (this.rueckrufe.size > 0) this.stromNeu();
    this.a.ausgang.jetztVersuchen();
  }

  schliessen(): void {
    this.geschlossen = true;
    this.beobachtungBeenden();
    for (const ab of this.ausgangAbmelden.splice(0)) ab();
    for (const pfad of [...this.anzeigen.keys()]) this.anzeigeFreigeben(pfad);
  }

  // ---- Innenleben: Schreiben ----

  /**
   * Hat der Speicher den Inhalt gerade endgültig abgelehnt, sagt das der Seite, die schreibt, warum (der Inhalt bleibt im
   * Gerät). Eine neue Seite gehört zu einer Handlung: Ihr Anlegen gilt, den Grund zeigt die Liste der
   * Handlungen mit "Wiederholen".
   */
  private ablehnungFuerSeite(e: AusgangEintrag, r: SendeErgebnis): AblageFehler | undefined {
    if (r.art !== 'zusammenstoss' || gehoertZurHandlung(e)) return undefined;
    return this.abgelehnt(e.pfad);
  }

  /** Ohne Verbindung gleich in den Ausgang (der Zeitgeber sendet später), sonst jetzt senden. */
  private async sendenOderWarten(eintrag: AusgangEintrag): Promise<SendeErgebnis> {
    if (ohneVerbindung(this.a.dienst.verbindung)) {
      this.a.ausgang.planen();
      return { art: 'wartet' };
    }
    return this.a.ausgang.eintragSenden(eintrag);
  }

  private async standNach(pfad: RelPfad): Promise<{ fassung: string; text: string } | undefined> {
    const s = await this.a.speicher.stand.lesen(dateiSchluessel(this.id, pfad)).catch(() => undefined);
    return s ? { fassung: s.etag, text: s.text } : undefined;
  }

  /**
   * Basis eines neuen Schreibvorgangs: der Text, auf dem die Änderung beruht, und die Fassung beim Dienst, wenn sie
   * dazu passt. Basis ist immer ein Text, den der Dienst angenommen oder geliefert hat: Kommt der Inhalt aus
   * dem Ausgang (vor einem Umbau geschrieben) und beruht die Änderung auf ihm, ist es dessen Basis. Nimmt der Dienst ihn
   * an, steigt sie mit (`nachfolgerAnheben` im Ausgang).
   */
  private async basisVon(pfad: RelPfad, optionen?: SchreibOptionen): Promise<{ basis?: string; basisText?: string }> {
    if (optionen?.neu) return { basisText: optionen.basisText };
    const inhalt = await this.inhaltVon(pfad);
    if (inhalt.art === 'ohne') return { basisText: optionen?.basisText };
    if (inhalt.art === 'eintrag') {
      const e = inhalt.eintrag;
      const aufIhm = e.art === 'text' && (optionen?.basisText === undefined || optionen.basisText === e.text);
      return { basisText: aufIhm ? (e.basisText ?? '') : optionen?.basisText };
    }
    const stand = await this.a.speicher.stand.lesen(dateiSchluessel(this.id, inhalt.pfad)).catch(() => undefined);
    const basisText = optionen?.basisText ?? stand?.text;
    return { basis: stand && basisText !== undefined && stand.text === basisText ? stand.etag : undefined, basisText };
  }

  /** Nach einem Senden im Hintergrund: Weicht der geltende Text ab, ist es für das offene Dokument eine Änderung. */
  private nachSenden(m: AusgangMeldung): void {
    const ergebnis = m.ergebnis;
    if (ergebnis.art === 'zusammenstoss') {
      const e = m.eintrag;
      const umbau = e ? this.umbauten().find((u) => u.vorgang.id === e.vorgang?.id) : undefined;
      if (umbau) this.umbauMelden({ art: 'zusammenstoss', umbau });
      this.umbauMelden({ art: 'liste' });
      return;
    }
    if (ergebnis.art !== 'gesendet') return;
    if (ergebnis.gesendet.nurAnlegen) {
      // Eine neu angelegte Seite ist beim Dienst: Sie steht nicht mehr als vorgemerkt im Baum und in der Liste.
      this.umbauMelden({ art: 'liste' });
      this.melden([{ art: 'unklar', pfad: elternPfad(m.pfad) }]);
    }
    if (ergebnis.text && ergebnis.text.text !== ergebnis.gesendet.text) this.melden([{ art: 'geaendert', pfad: m.pfad }]);
  }

  private async existiert(pfad: RelPfad): Promise<boolean> {
    if (this.a.ausgang.eintrag(this.id, pfad)) return true;
    const alle = await this.eintraege(true);
    if (alle.ok) return alle.wert.some((e) => e.pfad === pfad);
    return (await this.a.speicher.stand.lesen(dateiSchluessel(this.id, pfad)).catch(() => undefined)) !== undefined;
  }

  /**
   * Ein Umbau. Mit Verbindung und ohne Wartendes, das ihn berührt, geht er gleich zum Dienst, wie bisher:
   * Fehler kommen sofort zurück. Sonst (ohne Netz, oder es wartet noch etwas davor) merkt ihn das Gerät vor, der Baum
   * zeigt ihn gleich, und er geht in Reihenfolge hinaus, sobald es geht.
   */
  private async umbau(a: UmbauAktion, optionen?: UmbauOptionen): Promise<Ergebnis<void>> {
    const geprueft = pfadPruefen(a.pfad, false);
    if (!geprueft.ok) return geprueft;
    await this.a.ausgang.geladen();
    if (!ohneVerbindung(this.a.dienst.verbindung)) {
      await this.a.ausgang.allesSenden(this.id);
      const probe: AusgangEintrag = { bereich: this.id, pfad: a.pfad, geraet: '', nummer: 0, seit: 0, zeit: 0, art: 'umbau', umbau: umbauVon(a) };
      if (!this.a.ausgang.liste(this.id).some((e) => beruehrt(e, probe))) {
        try {
          const r = await this.umbauBeimDienst(a, optionen);
          // Ein leer gewordener Ordner, in dem inzwischen etwas liegt, bleibt: nichts zu tun.
          if (!r.ok && optionen?.nurLeer && r.fehler.art === 'konflikt') return gut(undefined);
          if (r.ok) {
            await this.a.nachGesendet(probe);
            this.fassungen.vergessen(a.pfad);
            this.projektionWert = null;
          }
          return r;
        } catch (fehler) {
          if (!(fehler instanceof Getrennt)) throw fehler;
          // Verbindung gerade weg: vormerken wie ohne Netz.
        }
      }
    }
    const r = await this.a.umbauten.vormerken(this.id, a, { vorgang: optionen?.vorgang, seit: this.seit, nurLeer: optionen?.nurLeer });
    if (r.ok) {
      this.fassungen.vergessen(a.pfad);
      if (ohneVerbindung(this.a.dienst.verbindung)) this.a.ausgang.planen();
    }
    return r;
  }

  private async umbauBeimDienst(a: UmbauAktion, optionen?: UmbauOptionen): Promise<Ergebnis<void>> {
    const d = this.a.dienst;
    const r =
      a.aktion === 'ordner'
        ? await d.ordnerAnlegen(this.id, a.pfad)
        : a.aktion === 'verschieben'
          ? await d.verschieben(this.id, a.pfad, a.ziel)
          : a.aktion === 'kopieren'
            ? await d.kopieren(this.id, a.pfad, a.ziel)
            : await d.papierkorb(this.id, a.pfad, optionen?.nurLeer ? { erwartet: {} } : {});
    return r.ok ? gut(undefined) : r;
  }

  // ---- Innenleben: Baum und Projektion ----

  private async baumHolen(): Promise<Ergebnis<DienstEintrag[]>> {
    const b = await this.a.baumImGeraet(this.id);
    const gemerkt = () => (b ? gut(b) : keineVerbindung<DienstEintrag[]>());
    if (ohneVerbindung(this.a.dienst.verbindung) && b) return gemerkt();
    try {
      const r = await this.a.dienst.baum(this.id);
      if (!r.ok) return r;
      await this.a.baumMerken(this.id, r.wert);
      return r;
    } catch (fehler) {
      if (fehler instanceof Getrennt) return gemerkt();
      throw fehler;
    }
  }

  /** Projektion des Bereichs mit allem im Ausgang; `frisch` holt den Baum vorher vom Dienst (wenn verbunden). */
  private async projektion(frisch: boolean): Promise<Ergebnis<Projektion>> {
    await this.a.ausgang.geladen();
    let baum: DienstEintrag[] | null;
    if (frisch) {
      const r = await this.baumHolen();
      if (!r.ok) return r;
      baum = r.wert;
    } else {
      baum = await this.a.baumImGeraet(this.id);
      if (!baum) return keineVerbindung();
    }
    const stand = this.a.ausgang.stand;
    const p = this.projektionWert;
    if (p && p.stand === stand && p.baum === baum) return gut(p.wert);
    const wert = projizieren(baum, this.a.ausgang.liste(this.id));
    this.projektionWert = { stand, baum, wert };
    return gut(wert);
  }

  /**
   * Woher der Inhalt einer Datei kommt: aus dem Ausgang oder von dem Pfad, an dem sie beim Dienst liegt (vor einem
   * vorgemerkten Verschieben noch am alten). Ohne Wartendes ist es immer der Pfad selbst. Den Spiegel einer Seite
   * (Kommentare) zeigt der Baum nicht; er folgt den vorgemerkten Umbauten seiner Seite (`spiegelHerkunft`).
   */
  private async inhaltVon(pfad: RelPfad): Promise<SpiegelHerkunft> {
    await this.a.ausgang.geladen();
    const liste = this.a.ausgang.liste(this.id);
    if (liste.length > 0 && seiteImSpiegel(pfad)) return spiegelHerkunftIm((await this.a.baumImGeraet(this.id)) ?? [], liste, pfad);
    if (liste.length === 0 || liegtIn(pfad, KLARTEXT_ORDNER)) {
      const offen = this.a.ausgang.eintrag(this.id, pfad);
      return offen ? { art: 'eintrag', eintrag: offen } : { art: 'speicher', pfad };
    }
    const p = await this.projektion(false);
    return (p.ok ? p.wert.get(pfad)?.inhalt : undefined) ?? { art: 'speicher', pfad };
  }

  /** Einträge der Schnittstelle aus der Projektion, mit Fassungen im Gerät für Wartendes. */
  private async eintraege(frisch: boolean): Promise<Ergebnis<Eintrag[]>> {
    const p = await this.projektion(frisch);
    if (!p.ok) return p;
    const ergebnis: Eintrag[] = [];
    for (const e of p.wert.values()) {
      const vorgemerkt = e.vorgemerkt ? { vorgemerkt: true } : {};
      if (e.art === 'ordner') {
        ergebnis.push({ pfad: e.pfad, name: e.name, art: 'ordner', ...vorgemerkt });
        continue;
      }
      const s = e.speicher;
      const fassung =
        e.inhalt?.art === 'eintrag'
          ? this.lokaleFassung(e.pfad, e.inhalt.eintrag)
          : this.fassungen.fuer(e.pfad, s?.fassung ?? `${s?.geaendert}-${s?.groesse}`, s?.groesse ?? 0, s?.geaendert);
      ergebnis.push({ pfad: e.pfad, name: e.name, art: 'datei', fassung, ...vorgemerkt });
    }
    return gut(ergebnis);
  }

  /** Fassung eines Inhalts aus dem Ausgang an einem Pfad (Projektion: der Eintrag kann woanders stehen). */
  private lokaleFassung(pfad: RelPfad, e: AusgangEintrag): Fassung {
    return this.fassungen.fuer(pfad, `lokal:${e.folge ?? 0}:${e.nummer}`, e.art === 'text' ? bytes(e.text ?? '') : (e.daten?.length ?? 0));
  }

  private anzeigeFreigeben(pfad: RelPfad): void {
    const adresse = this.anzeigen.get(pfad);
    if (adresse === undefined) return;
    URL.revokeObjectURL(adresse);
    this.anzeigen.delete(pfad);
  }

  // ---- Innenleben: Ereignisse ----

  private beobachtungStarten(): void {
    if (this.geschlossen) return;
    this.stromOeffnen();
    const f = this.a.fenster;
    if (!f) return;
    const holen = () => this.jetztHolen();
    const sichtbar = () => {
      if (f.document?.visibilityState === 'visible') this.jetztHolen();
    };
    f.addEventListener('focus', holen);
    f.addEventListener('online', holen);
    f.document?.addEventListener('visibilitychange', sichtbar);
    this.abbauen.push(() => {
      f.removeEventListener('focus', holen);
      f.removeEventListener('online', holen);
      f.document?.removeEventListener('visibilitychange', sichtbar);
    });
  }

  private beobachtungBeenden(): void {
    clearTimeout(this.stromZeitgeber);
    this.stromZeitgeber = undefined;
    clearTimeout(this.stilleZeitgeber);
    this.strom?.schliessen();
    this.strom = null;
    for (const a of this.abbauen.splice(0)) a();
  }

  private stromNeu(): void {
    clearTimeout(this.stromZeitgeber);
    this.stromZeitgeber = undefined;
    clearTimeout(this.stilleZeitgeber);
    this.strom?.schliessen();
    this.strom = null;
    this.stromAbstand = this.a.wiederverbinden.ab;
    this.stromOeffnen();
  }

  private stromOeffnen(): void {
    if (this.geschlossen || this.weg || this.rueckrufe.size === 0 || this.strom) return;
    const strom: SseVerbindung = this.a.sse(this.a.dienst.ereignisAdresse(this.id, this.seit), {
      offen: () => {
        if (this.strom !== strom) return;
        this.stilleUeberwachen(strom);
        this.stromAbstand = this.a.wiederverbinden.ab;
        this.abrisse = 0;
        this.a.dienst.verbindungMelden('verbunden');
        if (this.seit === undefined && !this.seitUnbekanntGemeldet) {
          // Ohne bekannte Fassung lässt sich Verpasstes nicht nachliefern: einmal alles neu lesen.
          this.seitUnbekanntGemeldet = true;
          this.melden([{ art: 'unklar', pfad: '' }]);
        }
      },
      nachricht: (n) => {
        if (this.strom !== strom) return;
        this.stilleUeberwachen(strom);
        this.nachricht(n);
      },
      fehler: () => {
        if (this.strom === strom) this.stromVerloren();
      },
    });
    this.strom = strom;
  }

  private stromVerloren(): void {
    clearTimeout(this.stilleZeitgeber);
    this.strom = null;
    // Eine abgelaufene Anmeldung bleibt gemeldet (auch der Strom scheitert dann), bis eine Anfrage wieder durchgeht.
    if (this.a.dienst.verbindung !== 'anmeldung') this.a.dienst.verbindungMelden('getrennt');
    if (++this.abrisse >= 2) void this.nochDa();
    this.wiederPlanen();
  }

  /**
   * Nach wiederholtem Abriss (etwa offline beim Löschen auf einem anderen Gerät): Antwortet der Speicher und kennt den
   * Bereich nicht mehr, ist er weg; ein Blick in den Papierkorb sagt, ob er dort liegt.
   */
  private async nochDa(): Promise<void> {
    try {
      const { verzeichnis, frisch } = await this.a.verzeichnisLaden();
      if (!frisch || this.geschlossen || this.weg || !ZentralAnschluss.speicherErreichbar(verzeichnis, this.speicherOrt)) return;
      if (verzeichnis.bereiche.some((b) => b.id === this.id)) return;
      // Fehlt er nur in der Liste (etwa weil der Speicher sie gerade nicht liefern konnte), zählt das nicht: Erst ein
      // klares `bereich_weg` des Dienstes für genau diesen Bereich schließt ihn.
      const probe = await this.a.dienst.baum(this.id);
      if (probe.ok || probe.fehler.art !== 'bereich_weg' || this.geschlossen || this.weg) return;
      const korb = await this.a.dienst.bereichePapierkorb();
      this.verschwunden(korb.ok && korb.wert.some((b) => `${b.speicher}:${b.id}` === this.id));
    } catch {
      /* Dienst weg: beim nächsten Abriss erneut */
    }
  }

  /** Den Bereich gibt es nicht mehr: nicht weiter verbinden und einmal melden. */
  private verschwunden(imPapierkorb: boolean): void {
    if (this.weg || this.geschlossen) return;
    this.weg = true;
    this.beobachtungBeenden();
    void this.a.bereichVergessen(this.id);
    const info: BereichVerschwunden = { name: this.name, imPapierkorb, ungesendet: this.a.ausgang.liste(this.id).length };
    for (const r of [...this.verschwindenBeobachter]) r(info);
  }

  /** Jede Nachricht (auch der Herzschlag) setzt die Frist neu; bleibt der Strom still, gilt er als abgerissen. */
  private stilleUeberwachen(strom: SseVerbindung): void {
    clearTimeout(this.stilleZeitgeber);
    this.stilleZeitgeber = setTimeout(() => {
      if (this.strom !== strom) return;
      strom.schliessen();
      this.stromVerloren();
    }, this.a.wiederverbinden.stille);
  }

  private wiederPlanen(): void {
    if (this.geschlossen || this.weg || this.rueckrufe.size === 0) return;
    const warten = this.stromAbstand;
    this.stromAbstand = Math.min(this.a.wiederverbinden.bis, this.stromAbstand * 2);
    this.stromZeitgeber = setTimeout(() => {
      this.stromZeitgeber = undefined;
      this.stromOeffnen();
    }, warten);
  }

  private nachricht(n: SseNachricht): void {
    let daten: unknown;
    try {
      daten = JSON.parse(n.daten);
    } catch {
      return;
    }
    if (n.ereignis === HERZSCHLAG) {
      const fassung = (daten as { fassung?: unknown }).fassung;
      if (this.seit === undefined && typeof fassung === 'number') this.seitSetzen(fassung);
      return;
    }
    if (n.ereignis === BEREICH_ENTFERNT) {
      const e = daten as DienstBereichEntfernt;
      if (e?.geraet === this.a.dienst.geraet) return;
      return this.verschwunden(!e?.von_aussen);
    }
    if (n.ereignis !== 'message') return;
    const e = daten as DienstEreignis;
    if (typeof e?.fassung !== 'number' || typeof e.art !== 'string') return;
    if (e.art !== 'neu_laden' && this.seit !== undefined && e.fassung <= this.seit) return;
    this.seitSetzen(e.fassung);
    if (e.art !== 'neu_laden' && e.geraet === this.a.dienst.geraet) return;
    // Was ein anderes Gerät geändert hat, auch für die Zeit ohne Netz holen (Stufe 7).
    this.a.bereithalter.nachAenderung(this.id);
    this.melden(e.art === 'neu_laden' ? [{ art: 'unklar', pfad: '' }] : this.alsAenderungen(e));
  }

  private alsAenderungen(e: DienstEreignis): Aenderung[] {
    switch (e.art) {
      case 'neu':
        return [{ art: 'neu', pfad: e.pfad }];
      case 'geaendert':
        return [{ art: 'geaendert', pfad: e.pfad }];
      case 'entfernt':
        this.fassungen.vergessen(e.pfad);
        void this.a.staendeVergessen(this.id, e.pfad);
        return [{ art: 'entfernt', pfad: e.pfad }];
      case 'verschoben':
        this.fassungen.vergessen(e.pfad);
        if (e.nach) void this.a.staendeUmziehen(this.id, e.pfad, e.nach);
        return e.nach ? [{ art: 'entfernt', pfad: e.pfad, nach: e.nach }, { art: 'neu', pfad: e.nach }] : [{ art: 'unklar', pfad: elternPfad(e.pfad) }];
      default:
        return [{ art: 'unklar', pfad: '' }];
    }
  }

  private seitSetzen(fassung: number): void {
    this.seit = fassung;
    void this.a.seitMerken(this.id, fassung);
  }

  private melden(aenderungen: Aenderung[]): void {
    if (aenderungen.length === 0) return;
    for (const r of [...this.rueckrufe]) r(aenderungen);
  }
}

// ---- Hilfen ----

/** Der Umbau, wie der Ausgang ihn führt (ohne Bedingungen, für den Vergleich der Pfade). */
function umbauVon(a: UmbauAktion): AusgangEintrag['umbau'] {
  return a.aktion === 'verschieben' || a.aktion === 'kopieren' ? { aktion: a.aktion, ziel: a.ziel } : { aktion: a.aktion };
}

/**
 * Ein Schreibvorgang ohne Antwort, den das Gerät nicht ablegen konnte: Er wird zurückgenommen, und die Seite
 * meldet, dass er nicht gespeichert ist; so geht nichts später still hinaus, worauf die Seite nicht aufbaut. Ging er
 * schon hinaus, bleibt er wie jede Übergabe (undefined).
 */
async function nichtGespeichert(e: Eingereiht): Promise<Ergebnis<never> | undefined> {
  if (!e.nichtAbgelegt || !(await e.zuruecknehmen?.())) return undefined;
  return { ok: false, fehler: e.nichtAbgelegt };
}

function pfadPruefen(pfad: RelPfad, leerErlaubt: boolean): Ergebnis<void> {
  if (pfad === '' && leerErlaubt) return gut(undefined);
  if (pfad === '' || normalisieren(pfad) !== pfad || !teile(pfad).every(gueltigerName)) return schlecht('ungueltiger_name', pfad);
  return gut(undefined);
}
