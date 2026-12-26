/**
 * Datenkern des offenen Arbeitsbereichs: Seitenbaum, Anlegen, Umbenennen und Verschieben samt Unterseiten,
 * Anhängen und Linkanpassung, Duplizieren, Papierkorb, Favoriten, Zuletzt, Suche, Begriffe und Änderungen von außen.
 * Zugriff auf Dateien nur über die Ablage-Schnittstelle; Zustand als Svelte-`$state`.
 *
 * Links: Wiki-Links lösen über Begriffe, Titel und Pfad auf und bleiben beim Umzug unverändert; Umbenennen legt
 * dafür eine Weiterleitung vom alten Titel an (FORMAT.md). Links mit Pfad (relative Markdown-Links, Bilder,
 * HTML) brächen beim Umzug und werden weiter angepasst.
 */
import { untrack } from 'svelte';
import {
  gut,
  schlecht,
  type AblageFehler,
  type Aenderung,
  type Arbeitsbereich,
  type Eintrag,
  type Ergebnis,
  type Fassung,
  type RelPfad,
  type Vorgang,
  type VorgangsArt,
} from '../ablage/schnittstelle';
import { umbauVon, type Gewaehlt } from '../ablage/ausgang-anzeige';
import type { ArbeitsbereichDienst, ArbeitsbereichZustand, BegriffeDienst, Folgen, Knoten, SuchTreffer } from './vertrag';
import { einstellungen } from './einstellungen.svelte';
import { ereignisse as geteilteEreignisse, EreignisBus, type KernEreignisse, type Umzug } from './ereignisse';
import {
  alleKnoten,
  anhangJeSeite,
  anhangOrdnerVon,
  baueBaum,
  elternKette,
  heftSeitenRegel,
  knotenName,
  knotenOrt,
  REIHENFOLGE_DATEI,
  reihenfolgeLesen,
  reihenfolgeText,
  reihenfolgeUmziehen,
  titelImVorspannSetzen,
  titelSperre,
  type Reihenfolge,
} from './seitenbaum';
import { falten, SuchIndex } from './suche';
import { umfangBestimmen, type ExportUmfang } from './exportumfang';
import { istSymbolQuelle, symbolAusDatei, symbolDatei, symbolInTextSetzen, symbolSperre, type SymbolSperre } from './seitensymbol';
import type { FeldSperre } from '../markdown/eigenschaften';
import { KOPF_BYTES } from '../handschrift/format/svg';
import type { SeitenMeta } from './seitenbaum';
import { findeWikiLinks, fundAufloesen, istHandschriftZiel, linksAnpassen, zaehleLinksAuf, type LinkZiel as PfadZiel } from './links';
import { BegriffeKern, type BegriffeQuelle, type ZielWechsel } from './begriffe/dienst.svelte';
import { BEGRIFFE_DATEI, begriffSchluessel } from './begriffe/tabelle';
import { inGruppen } from './gruppen';
import {
  dateiName,
  dateinameAusTitel,
  eindeutigerName,
  elternPfad,
  endung,
  HANDSCHRIFT_ENDUNG,
  HANDSCHRIFT_ORDNER,
  HEFT_DATEI,
  istHandschrift,
  istOrdnerSeitenName,
  istSeitenDatei,
  istVerborgen,
  liegtIn,
  ohneEndung,
  praefixTauschen,
  verbinden,
} from './pfade';
import { KERN_TEXTE } from '../texte/kern';
import { kuenftigeSeite, pfadNachHandlung, vonPfadBetroffen } from './seitenpfade';
import { neuerVorgang } from './vorgang';
import { UMZUEGE_DATEI, umzuegeAnhaengen, umzuegeLesen, umzuegeText } from './umzuege';

/** Grenzen des Kerns; keine Nutzereinstellung, aber an einem Ort. */
export const ARBEITSBEREICH_GRENZEN = {
  /** Größere Dateien kommen nur mit Titel in die Suche. */
  indexHoechstBytes: 5 * 1024 * 1024,
  /** Ab so vielen Zeichen zerlegt der Index einen gespeicherten Text erst nach `indexPauseMs` ohne neues Speichern. */
  indexSpaeterAbZeichen: 200_000,
  indexPauseMs: 3000,
  /** Gleichzeitige Lesevorgänge beim Einlesen. */
  gleichzeitigLesen: 8,
  /** Änderungen von außen werden so lange gesammelt. */
  aussenSammelnMs: 250,
  zuletztHoechstens: 20,
} as const;

const SCHLUESSEL = {
  favoriten: (id: string) => `klartext.favoriten.${id}`,
  zuletzt: (id: string) => `klartext.zuletzt.${id}`,
};

class BereichsZustand implements ArbeitsbereichZustand {
  bereich = $state.raw<Arbeitsbereich | null>(null);
  baum = $state.raw<Knoten[]>([]);
  baumGelesen = $state(false);
  laedt = $state(false);
  favoriten = $state.raw<RelPfad[]>([]);
  zuletzt = $state.raw<RelPfad[]>([]);
}

interface Plan {
  schritte: Umzug[];
  anlegen: RelPfad[];
  /** Neuer Pfad des Knotens (seine neue id). */
  ziel: RelPfad;
  /** Ordner, in dem der Knoten danach steht, und sein Name dort. */
  zielOrdner: RelPfad;
  zielName: string;
  titel?: { pfad: RelPfad; titel: string };
  /** Ordner, aus dem der Knoten auszieht (nur beim Verschieben); leer geworden verschwindet er. */
  herkunft?: RelPfad;
}

const LEERE_FOLGEN: Folgen = { dateien: [], verweise: [] };

/** Überschrift einer Seite als Ziel für `[[Seite#Anker]]`. */
export interface Abschnitt {
  text: string;
  anker: string;
  ebene: number;
}

/**
 * Stand dessen, was ein Papierkorb wegnähme: jede Datei und jeder Ordner (auch alles in einem Ordner) mit Größe. Ein
 * aufgeschobener Papierkorb (Wegwischen mit Rückgängig) gilt nur für genau diesen Stand, damit er nie trifft,
 * was in der Frist dazukam, sich auf einem anderen Gerät änderte oder nun unter demselben Pfad liegt. Verglichen wird die
 * Größe, nicht die Zeit: Beim Sync-Dienst wechselt die Zeit, sobald ein wartender Stand beim Dienst ankommt, ohne dass
 * sich der Inhalt ändert.
 */
export interface PapierkorbStand {
  /** Kennung des Bereichs, in dem der Stand gilt. */
  bereich: string;
  /** Alle betroffenen Einträge, nach Pfad sortiert (für die Folgenvorschau). */
  eintraege: { pfad: RelPfad; art: Eintrag['art'] }[];
  /** Vergleichswert aus Art, Pfad und Größe aller Einträge. */
  kennung: string;
}

/** Was der Kern über den Vertrag hinaus bietet (Wunsch: in `ArbeitsbereichDienst` aufnehmen). */
export interface ArbeitsbereichErweitert extends ArbeitsbereichDienst {
  /** Stelle eines Knotens in der Reihe seiner Geschwister, -1 wenn er dort nicht steht. */
  stelleInReihe(id: string, eltern: string | null): number;
  /** Ordner für neue Unterseiten von `eltern` (null: oben), für das Importieren. */
  zielOrdner(eltern: string | null): Ergebnis<{ ordner: RelPfad; anlegen: boolean }>;
  /** Neue Handschrift-Notiz unter `eltern` oder im Ordner `Handschrift/`. */
  handschriftAnlegen(eltern: string | null, titel: string, inhalt: string): Promise<Ergebnis<RelPfad>>;
  /** Zuletzt geändert (ms seit 1970) nach der letzten Auflistung, etwa für die Übersicht der Handschrift; sonst undefined. */
  geaendert(pfad: RelPfad): number | undefined;
  /** Stand einer beliebigen Datei nach der letzten Auflistung (etwa `heft.json`); reaktiv wie der Baum. */
  fassungVon(pfad: RelPfad): Fassung | undefined;
  /** Was `inPapierkorb(id)` jetzt wegnähme, als Stand für einen aufgeschobenen Papierkorb. */
  papierkorbStand(id: string): Promise<Ergebnis<PapierkorbStand>>;
  /** Wie `inPapierkorb`, aber nur, solange der Bereich und alles Betroffene im Stand `stand` sind (sonst `konflikt`). */
  inPapierkorbImStand(id: string, stand: PapierkorbStand): Promise<Ergebnis<void>>;
  /** Dateien ohne Knoten im Baum (Seiten einer Scanmappe) als ein Vorgang in den Papierkorb. */
  dateienInPapierkorb(pfade: readonly RelPfad[], titel: string): Promise<{ erledigt: RelPfad[]; fehler: AblageFehler | null }>;
  /**
   * Was ein ZIP des Ordners `id` mitnimmt, null für den ganzen Bereich: nach einer frischen Auflistung, mit
   * den Anhängen nach der Anhangregel und den Dateien, auf die seine Seiten verweisen, auch weiter oben im Bereich
   * (`exportumfang.ts`).
   */
  exportUmfang(id: string | null): Promise<Ergebnis<ExportUmfang>>;
  /** Begriffe dieses Bereichs (`.klartext/begriffe.md`). */
  readonly begriffe: BegriffeDienst;
  /** Überschriften einer Seite mit Ankern (für `[[Seite#` und `kontext.abschnitte`). */
  abschnitte(pfad: RelPfad): Abschnitt[];
  /**
   * Setzt das Symbol eines Knotens in seiner Datei (`seitensymbol.ts`), null nimmt es heraus. Für eine Seite,
   * die gerade offen ist, geht das über ihr Dokument, nicht hierüber. Lässt es sich in der Datei nicht setzen, nennt
   * `sperre` den Grund.
   */
  symbolSetzen(id: string, symbol: string | null): Promise<Ergebnis<void> | { ok: false; sperre: SymbolSperre }>;
  /** Warum Umbenennen den Titel im Vorspann nicht mitändern kann; null, wenn es geht oder keiner dort steht. */
  titelSperre(id: string): FeldSperre | null;
  /** Umzüge aus `.klartext/umzuege.json`, älteste zuerst, für Adressen, die ihre Seite nicht mehr finden. */
  gemerkteUmzuege(): Promise<Umzug[]>;
}

export class ArbeitsbereichKern implements ArbeitsbereichErweitert {
  readonly zustand = new BereichsZustand();
  readonly begriffe: BegriffeKern;
  private eintraege: Eintrag[] = [];
  private reihenfolge: Reihenfolge = {};
  private reihenfolgeVorhanden = false;
  private readonly fassungen = new Map<RelPfad, Fassung>();
  private readonly suchIndex: SuchIndex;
  /** Gespeicherter langer Text, den der Index erst in einer Tipp-Pause oder bei der nächsten Frage zerlegt. */
  private indexAusstehend: { pfad: RelPfad; text: string } | null = null;
  private indexZeitgeber: ReturnType<typeof setTimeout> | undefined;
  /**
   * Symbole, die nicht im Text einer Seite stehen: aus dem Kopf einer Handschrift-Notiz und aus `heft.json`,
   * je Pfad der Datei mit der Fassung, aus der sie gelesen sind. Kommen nach dem Baum (`symboleNachladen`).
   */
  private readonly symbole = new Map<RelPfad, { symbol?: string; fassung: Fassung }>();
  private symbolLauf: Promise<void> = Promise.resolve();
  private nachPfad = new Map<string, Knoten>();
  private generation = 0;
  private laden: Promise<void> = Promise.resolve();
  private ueberwachungAbmelden: (() => void) | null = null;
  private umbauAbmelden: (() => void) | null = null;
  private aussenGesammelt: Aenderung[] = [];
  private aussenZeitgeber: ReturnType<typeof setTimeout> | undefined;
  /** Eigene Umbauten, die gerade laufen (`alsUmbau`): Änderungen von außen warten auf sie. */
  private readonly laufendeUmbauten = new Set<Promise<unknown>>();

  constructor(private readonly bus: EreignisBus<KernEreignisse> = geteilteEreignisse) {
    this.suchIndex = new SuchIndex({ ortVon: (pfad) => this.ortVon(pfad), wikiZiel: (ziel, von) => this.wikiPfad(ziel, von) });
    this.begriffe = new BegriffeKern(this.begriffeQuelle());
    bus.an('gespeichert', (d) => this.nachSpeichern(d.pfad, d.text, d.fassung));
    bus.an('geoeffnet', (d) => {
      if (d.bereich !== this.zustand.bereich) return;
      this.besucht(d.pfad);
      // Die Ablage meldet Änderungen in `.klartext/` nicht: beim Seitenwechsel die Fassung der Begriffe prüfen.
      void this.begriffe.laden();
    });
    $effect.root(() => {
      $effect(() => {
        void einstellungen.alleDateien;
        void einstellungen.anhangOrdner;
        untrack(() => this.baumBauen());
      });
    });
  }

  // ---- Öffnen und Laden ----

  async oeffnen(bereich: Arbeitsbereich): Promise<void> {
    this.schliessen();
    this.zustand.bereich = bereich;
    this.zustand.favoriten = lokalLesen(SCHLUESSEL.favoriten(bereich.id));
    this.zustand.zuletzt = lokalLesen(SCHLUESSEL.zuletzt(bereich.id));
    await this.neuLaden();
    if (this.zustand.bereich !== bereich) return;
    this.ueberwachungAbmelden = bereich.ueberwachen((a) => this.aussenGemeldet(a));
    // Nach einer Wahl zu einem vorgemerkten Umbau liegen Seiten anders als vorgemerkt: Links nachziehen.
    this.umbauAbmelden =
      umbauVon(bereich)?.beiUmbau((m) => {
        if (m.art === 'gewaehlt' && this.zustand.bereich === bereich) void this.umzugNachziehen(m.gewaehlt);
      }) ?? null;
    await this.bus.senden('bereichGeoeffnet', { bereich });
  }

  schliessen(): void {
    const bereich = this.zustand.bereich;
    this.generation++;
    this.ueberwachungAbmelden?.();
    this.ueberwachungAbmelden = null;
    this.umbauAbmelden?.();
    this.umbauAbmelden = null;
    clearTimeout(this.aussenZeitgeber);
    this.aussenGesammelt = [];
    this.eintraege = [];
    this.reihenfolge = {};
    this.reihenfolgeVorhanden = false;
    this.fassungen.clear();
    this.symbole.clear();
    this.indexAusstehend = null;
    clearTimeout(this.indexZeitgeber);
    this.index.leeren();
    this.begriffe.leeren();
    this.nachPfad = new Map();
    this.zustand.bereich = null;
    this.zustand.baum = [];
    this.zustand.baumGelesen = false;
    this.zustand.favoriten = [];
    this.zustand.zuletzt = [];
    if (!bereich) return;
    bereich.schliessen();
    void this.bus.senden('bereichGeschlossen', { bereich });
  }

  neuLaden(): Promise<void> {
    this.laden = this.laden.then(() => this.ladenIntern()).catch(() => undefined);
    return this.laden;
  }

  private async ladenIntern(): Promise<void> {
    const bereich = this.zustand.bereich;
    if (!bereich) return;
    const generation = this.generation;
    this.zustand.laedt = true;
    try {
      const liste = await bereich.auflisten('', { rekursiv: true });
      if (generation !== this.generation || !liste.ok) return;
      this.eintraege = liste.wert;
      await this.reihenfolgeLaden(bereich);
      await this.texteAbgleichen(bereich, generation);
      if (generation !== this.generation) return;
      await this.begriffe.laden();
      if (generation !== this.generation) return;
      this.baumBauen();
      this.zustand.baumGelesen = true;
    } finally {
      if (generation === this.generation) this.zustand.laedt = false;
    }
    if (generation === this.generation) this.symboleNachladen(bereich, generation);
  }

  /** Ende des Nachladens der Symbole (für Tests und Prüfungen); der Baum wartet nie darauf. */
  symboleGeladen(): Promise<void> {
    return this.symbolLauf;
  }

  private async reihenfolgeLaden(bereich: Arbeitsbereich): Promise<void> {
    if (!bereich.faehigkeiten.ordner) return;
    const r = await bereich.leseText(REIHENFOLGE_DATEI);
    this.reihenfolgeVorhanden = r.ok;
    this.reihenfolge = reihenfolgeLesen(r.ok ? r.wert.text : null);
  }

  /** Liest nur Seiten, deren Fassung sich seit dem letzten Lesen geändert hat. */
  private async texteAbgleichen(bereich: Arbeitsbereich, generation: number): Promise<void> {
    const seiten = this.eintraege.filter((e) => e.art === 'datei' && istSeitenDatei(e.name) && !istVerborgen(e.pfad));
    const vorhanden = new Set(seiten.map((s) => s.pfad));
    for (const pfad of this.index.seiten()) {
      if (vorhanden.has(pfad)) continue;
      this.index.entfernen(pfad);
      this.fassungen.delete(pfad);
    }
    // Seiten eines Hefts (Stufe 4) heißen nach einer Kennung, gefunden werden sie über ihr Heft: nicht in die
    // Suche, nur ihr Stand wird gemerkt (Zeit auf der Kachel, Vorschau).
    const imHeft = this.heftSeitenRegel();
    for (const s of seiten) {
      if (!imHeft(s.pfad)) continue;
      if (this.index.analyse(s.pfad)) this.index.entfernen(s.pfad);
      if (s.fassung) this.fassungen.set(s.pfad, s.fassung);
    }
    const zuLesen = seiten.filter((s) => !imHeft(s.pfad) && (!this.index.analyse(s.pfad) || !gleich(this.fassungen.get(s.pfad), s.fassung)));
    await inGruppen(zuLesen, ARBEITSBEREICH_GRENZEN.gleichzeitigLesen, async (s) => {
      // Handschrift ist kein Text: Sie kommt nur mit Titel in die Suche und wird hier nicht gelesen; ihr
      // Symbol kommt nach dem Baum aus dem Kopf (`symboleNachladen`).
      if ((s.fassung?.groesse ?? 0) > ARBEITSBEREICH_GRENZEN.indexHoechstBytes || istHandschrift(s.name)) {
        this.index.setzen(s.pfad, '');
        if (s.fassung) this.fassungen.set(s.pfad, s.fassung);
        return;
      }
      const r = await bereich.leseText(s.pfad);
      if (generation !== this.generation || !r.ok) return;
      this.index.setzen(s.pfad, r.wert.text);
      this.fassungen.set(s.pfad, r.wert.fassung);
    });
  }

  /**
   * Symbole von Handschrift-Notizen und Heften, nachdem der Baum steht: je Notiz nur der Anfang mit dem Kopf
   * (`leseAnfang`, wenige KB statt der ganzen Datei), je Heft `heft.json`, beides nur bei neuer Fassung. Ohne Verbindung
   * bleibt ein Symbol aus, bis die Datei wieder zu lesen ist. Läuft nacheinander, nie zweimal zugleich.
   */
  private symboleNachladen(bereich: Arbeitsbereich, generation: number): void {
    this.symbolLauf = this.symbolLauf.then(() => this.symboleAbgleichen(bereich, generation)).catch(() => undefined);
  }

  private async symboleAbgleichen(bereich: Arbeitsbereich, generation: number): Promise<void> {
    if (generation !== this.generation) return;
    const imHeft = this.heftSeitenRegel();
    const quellen = this.eintraege.filter((e) => e.art === 'datei' && !istVerborgen(e.pfad) && istSymbolQuelle(e.name) && !imHeft(e.pfad));
    const vorhanden = new Set(quellen.map((q) => q.pfad));
    let geaendert = false;
    for (const [pfad, alt] of [...this.symbole]) {
      if (vorhanden.has(pfad)) continue;
      this.symbole.delete(pfad);
      geaendert ||= !!alt.symbol;
    }
    const zuLesen = quellen.filter((q) => !gleich(this.symbole.get(q.pfad)?.fassung, q.fassung));
    await inGruppen(zuLesen, ARBEITSBEREICH_GRENZEN.gleichzeitigLesen, async (q) => {
      const vorher = this.symbole.get(q.pfad);
      const r = istHandschrift(q.name) ? await bereich.leseAnfang(q.pfad, KOPF_BYTES) : await bereich.leseText(q.pfad);
      // Inzwischen gespeichert (`nachSpeichern`): Der neuere Stand gilt.
      if (generation !== this.generation || !r.ok || this.symbole.get(q.pfad) !== vorher) return;
      geaendert = this.symbolMerken(q.pfad, symbolAusDatei(q.pfad, r.wert.text), r.wert.fassung) || geaendert;
    });
    if (geaendert && generation === this.generation) this.baumBauen();
  }

  /** Merkt das Symbol einer Notiz oder eines Hefts; true, wenn es sich geändert hat. */
  private symbolMerken(pfad: RelPfad, symbol: string | undefined, fassung: Fassung): boolean {
    const vorher = this.symbole.get(pfad)?.symbol;
    this.symbole.set(pfad, { ...(symbol ? { symbol } : {}), fassung });
    return vorher !== symbol;
  }

  /** Angaben für den Baum: Symbol aus Kopf oder `heft.json`, sonst Titel, Symbol und Schlagwörter aus dem Text. */
  private metaVon(pfad: RelPfad): SeitenMeta | undefined {
    const gelesen = this.symbole.get(pfad);
    if (gelesen) return { schlagwoerter: [], ...(gelesen.symbol ? { symbol: gelesen.symbol } : {}) };
    return this.index.analyse(pfad);
  }

  private baumBauen(): void {
    const baum = baueBaum(this.eintraege, {
      alleDateien: einstellungen.alleDateien,
      anhangOrdner: einstellungen.anhangOrdner,
      reihenfolge: this.reihenfolge,
      meta: (pfad) => this.metaVon(pfad),
    });
    const nachPfad = new Map<string, Knoten>();
    for (const k of alleKnoten(baum)) {
      // Eine Seite ohne Text ist auch unter ihrer künftigen Datei `Ordner.md` zu finden.
      const kuenftig = k.art === 'seite' && !k.datei && k.ordner ? kuenftigeSeite(k.ordner) : undefined;
      for (const schluessel of [kuenftig, k.ordner, k.datei, k.id]) if (schluessel !== undefined) nachPfad.set(schluessel, k);
    }
    this.nachPfad = nachPfad;
    this.zustand.baum = baum;
    this.begriffe.quelleGeaendert();
  }

  // ---- Abfragen ----

  knoten(pfad: RelPfad): Knoten | undefined {
    return this.nachPfad.get(pfad);
  }

  eltern(pfad: RelPfad): Knoten[] {
    const k = this.knoten(pfad);
    return k ? (elternKette(this.zustand.baum, k.id) ?? []) : [];
  }

  ortVon(pfad: RelPfad): string {
    return this.eltern(pfad)
      .map((k) => k.titel)
      .join(KERN_TEXTE.ortTrenner);
  }

  /** Volltext; Seiten, auf die ein passender Begriff oder eine Variante zeigt, stehen vorn. */
  suchen(anfrage: string, grenze = 20): SuchTreffer[] {
    const treffer = this.index.suchen(anfrage, grenze);
    const ueberBegriffe = this.seitenUeberBegriffe(anfrage);
    if (ueberBegriffe.length === 0) return treffer;
    const vorn = ueberBegriffe.map((pfad) => treffer.find((t) => t.pfad === pfad) ?? { pfad, titel: this.index.titel(pfad), ort: this.ortVon(pfad) });
    return [...vorn, ...treffer.filter((t) => !ueberBegriffe.includes(t.pfad))].slice(0, grenze);
  }

  /** Seiten, auf die ein Begriff zeigt, dessen Name oder Variante mit der Anfrage beginnt (Umlaute gefaltet). */
  private seitenUeberBegriffe(anfrage: string): RelPfad[] {
    const gesucht = falten(anfrage.trim());
    if (!gesucht) return [];
    const pfade: RelPfad[] = [];
    for (const b of this.begriffe.liste()) {
      if (![b.name, ...b.varianten].some((w) => falten(w).startsWith(gesucht))) continue;
      const ziel = this.begriffe.begriffZiel(b);
      if (ziel.art === 'seite' && ziel.pfad && !pfade.includes(ziel.pfad)) pfade.push(ziel.pfad);
    }
    return pfade;
  }

  seitenNachTitel(anfrage: string, grenze?: number): SuchTreffer[] {
    return this.index.nachTitel(anfrage, grenze);
  }

  rueckverweise(pfad: RelPfad): SuchTreffer[] {
    return this.index.rueckverweise(this.knoten(pfad)?.datei ?? pfad);
  }

  async symbolSetzen(id: string, symbol: string | null): Promise<Ergebnis<void> | { ok: false; sperre: SymbolSperre }> {
    const bereich = this.zustand.bereich;
    const k = this.knoten(id);
    const pfad = k ? symbolDatei(k) : undefined;
    if (!bereich || !pfad) return schlecht('nicht_gefunden', pfad);
    // Wie beim Umschreiben von Links: frisch lesen, mit dem gelesenen Stand schreiben, bei einem Konflikt einmal neu.
    for (let versuch = 0; versuch < 2; versuch++) {
      const r = await bereich.leseText(pfad);
      if (!r.ok) return { ok: false, fehler: r.fehler };
      const text = symbolInTextSetzen(pfad, r.wert.text, symbol);
      if (text === null) return { ok: false, sperre: symbolSperre(pfad, r.wert.text) };
      if (text === r.wert.text) return gut(undefined);
      const w = await bereich.schreibeText(pfad, text, { erwartet: r.wert.fassung, basisText: r.wert.text });
      if (w.ok) {
        this.nachSpeichern(pfad, w.wert.text ?? text, w.wert);
        await this.bus.senden('dateienGeschrieben', { pfade: [pfad] });
        return gut(undefined);
      }
      if (w.fehler.art !== 'konflikt') return { ok: false, fehler: w.fehler };
    }
    return schlecht('konflikt', pfad);
  }

  abschnitte(pfad: RelPfad): Abschnitt[] {
    const datei = this.knoten(pfad)?.datei ?? pfad;
    return (this.index.analyse(datei)?.ueberschriften ?? []).map((u) => ({ text: u.text, anker: u.anker, ebene: u.ebene }));
  }

  schlagwoerter(): { name: string; anzahl: number }[] {
    return this.index.schlagwoerter();
  }

  // ---- Anlegen ----

  async seiteAnlegen(eltern: string | null, titel?: string, inhalt = ''): Promise<Ergebnis<RelPfad>> {
    const bereich = this.zustand.bereich;
    if (!bereich) return schlecht('nicht_gefunden');
    if (!bereich.faehigkeiten.ordner) return schlecht('keine_berechtigung');
    const ziel = this.unterseitenOrdner(eltern);
    if (!ziel.ok) return ziel;
    if (ziel.wert.anlegen && !bereich.faehigkeiten.ordnerMitSchreiben) {
      const r = await bereich.ordnerAnlegen(ziel.wert.ordner);
      if (!r.ok) return r;
    }
    const stamm = dateinameAusTitel(titel ?? KERN_TEXTE.ohneTitel, KERN_TEXTE.ohneTitel);
    const name = this.freierStamm(ziel.wert.ordner, stamm, '.md') + '.md';
    const pfad = verbinden(ziel.wert.ordner, name);
    const r = await bereich.schreibeText(pfad, inhalt, { neu: true, vorgang: neuerVorgang('seite', ohneEndung(name)) });
    if (!r.ok) return r;
    await this.neuLaden();
    return gut(pfad);
  }

  /**
   * Neue Handschrift-Notiz mit `inhalt` (dem leeren Blatt): unter `eltern` wie eine Unterseite, ohne Eltern
   * im Ordner `Handschrift/` des Bereichs (FORMAT.md), der dabei entsteht.
   */
  async handschriftAnlegen(eltern: string | null, titel: string, inhalt: string): Promise<Ergebnis<RelPfad>> {
    const bereich = this.zustand.bereich;
    if (!bereich) return schlecht('nicht_gefunden');
    if (!bereich.faehigkeiten.ordner) return schlecht('keine_berechtigung');
    const ziel = eltern ? this.unterseitenOrdner(eltern) : gut({ ordner: HANDSCHRIFT_ORDNER, anlegen: !this.istOrdner(HANDSCHRIFT_ORDNER) });
    if (!ziel.ok) return ziel;
    if (ziel.wert.anlegen && !bereich.faehigkeiten.ordnerMitSchreiben) {
      const r = await bereich.ordnerAnlegen(ziel.wert.ordner, { vorgang: neuerVorgang('ordner', dateiName(ziel.wert.ordner)) });
      if (!r.ok) return r;
    }
    const stamm = dateinameAusTitel(titel, KERN_TEXTE.ohneTitel);
    const freier = this.freierStamm(ziel.wert.ordner, stamm, HANDSCHRIFT_ENDUNG);
    const pfad = verbinden(ziel.wert.ordner, freier + HANDSCHRIFT_ENDUNG);
    const r = await bereich.schreibeText(pfad, inhalt, { neu: true, vorgang: neuerVorgang('notiz', freier) });
    if (!r.ok) return r;
    await this.neuLaden();
    return gut(pfad);
  }

  geaendert(pfad: RelPfad): number | undefined {
    // Lesen des Baums macht die Angabe abhängig: Nach dem nächsten Auflisten ist sie frisch.
    void this.zustand.baum;
    const datei = this.fassungen.get(pfad)?.geaendert;
    if (datei !== undefined) return datei;
    // Bilder, Hefte und Mappen sind Ordner: Es zählt ihre jüngste Datei.
    const darin = `${pfad}/`;
    return this.eintraege.reduce<number | undefined>((jung, e) => {
      const zeit = e.pfad.startsWith(darin) ? e.fassung?.geaendert : undefined;
      return zeit !== undefined && (jung === undefined || zeit > jung) ? zeit : jung;
    }, undefined);
  }

  fassungVon(pfad: RelPfad): Fassung | undefined {
    void this.zustand.baum;
    return this.eintraege.find((e) => e.pfad === pfad)?.fassung;
  }

  /** `art` sagt, was der Ordner ist (Stapel und Heft der Handschrift), für die Anzeige eines vorgemerkten Umbaus. */
  async ordnerAnlegen(eltern: string | null, name: string, art: Extract<VorgangsArt, 'ordner' | 'stapel' | 'heft'> = 'ordner'): Promise<Ergebnis<RelPfad>> {
    const bereich = this.zustand.bereich;
    if (!bereich) return schlecht('nicht_gefunden');
    if (!bereich.faehigkeiten.ordner) return schlecht('keine_berechtigung');
    const ziel = this.unterseitenOrdner(eltern);
    if (!ziel.ok) return ziel;
    const stamm = this.freierStamm(ziel.wert.ordner, dateinameAusTitel(name, KERN_TEXTE.neuerOrdner), '.md');
    const pfad = verbinden(ziel.wert.ordner, stamm);
    const r = await bereich.ordnerAnlegen(pfad, { vorgang: neuerVorgang(art, stamm) });
    if (!r.ok) return r;
    await this.neuLaden();
    return gut(pfad);
  }

  // ---- Umbenennen und Verschieben ----

  /**
   * Folgen des Umbenennens: Dateien, die mitwandern, und Seiten mit Links auf die Seite (Links mit Pfad werden
   * angepasst, Wiki-Links lösen über die Weiterleitung weiter auf; "Links umschreiben" bietet die Hülle danach
   * über `begriffe.folgenUmbenennen(alterTitel, neuerTitel)` an).
   */
  folgenUmbenennen(id: string, neuerTitel: string): Folgen {
    const plan = this.planUmbenennen(id, neuerTitel);
    const k = this.knoten(id);
    return plan.ok ? this.folgenAus(plan.wert, k?.datei ?? k?.id) : LEERE_FOLGEN;
  }

  titelSperre(id: string): FeldSperre | null {
    const datei = this.knoten(id)?.datei;
    const text = datei ? this.index.analyse(datei)?.roh : undefined;
    return text === undefined ? null : titelSperre(text);
  }

  async umbenennen(id: string, neuerTitel: string): Promise<Ergebnis<RelPfad>> {
    const plan = this.planUmbenennen(id, neuerTitel);
    if (!plan.ok) return plan;
    const alterTitel = this.knoten(id)?.titel ?? '';
    const mitVerweisen = this.begriffe.verweiseAufTitel(alterTitel) > 0;
    const v = neuerVorgang('umbenennen', alterTitel, neuerTitel.trim());
    return this.planAusfuehren(plan.wert, (rf) => rf, false, v, (neu) => {
      const titel = this.knoten(neu)?.titel ?? '';
      return mitVerweisen && begriffSchluessel(titel) !== begriffSchluessel(alterTitel) ? { titel: alterTitel, pfad: neu } : undefined;
    });
  }

  folgenVerschieben(id: string, zielEltern: string | null): Folgen {
    const plan = this.planVerschieben(id, zielEltern);
    return plan.ok ? this.folgenAus(plan.wert) : LEERE_FOLGEN;
  }

  /**
   * Links auf den verschobenen Seiten, die danach über die Begriffe ein anderes Ziel finden, weil dort andere Mappen
   * gelten. Leer, wenn sich kein Ziel ändert: Dann verschiebt die Hülle ohne Frage.
   */
  begriffWechselVerschieben(id: string, zielEltern: string | null): ZielWechsel[] {
    const plan = this.planVerschieben(id, zielEltern);
    return plan.ok && plan.wert.schritte.length ? this.begriffe.umzugsWechsel(umzugFunktion(plan.wert.schritte)) : [];
  }

  /**
   * Verschiebt eine Seite. `festhalten`: Links aus `begriffWechselVerschieben`, die danach ihr bisheriges Ziel als Pfad
   * behalten sollen ("Ziel festhalten").
   */
  async verschieben(id: string, zielEltern: string | null, index?: number, festhalten: readonly ZielWechsel[] = []): Promise<Ergebnis<RelPfad>> {
    const plan = this.planVerschieben(id, zielEltern);
    if (!plan.ok) return plan;
    const p = plan.wert;
    const v = neuerVorgang('verschieben', this.knoten(id)?.titel ?? '', zielEltern ? (this.knoten(zielEltern)?.titel ?? '') : '');
    const nachher = festhalten.length ? (umzug: (pfad: RelPfad) => RelPfad | null) => this.begriffe.zieleFesthalten(festhalten, umzug) : undefined;
    if (index === undefined) return this.planAusfuehren(p, (rf) => rf, false, v, undefined, nachher);
    const geschwister = this.kinderVon(zielEltern)
      .filter((k) => k.id !== id)
      .map(knotenName);
    geschwister.splice(Math.max(0, Math.min(index, geschwister.length)), 0, p.zielName);
    return this.planAusfuehren(p, (rf) => ({ ...rf, [p.zielOrdner]: geschwister }), true, v, undefined, nachher);
  }

  private planUmbenennen(id: string, neuerTitel: string): Ergebnis<Plan> {
    const k = this.knoten(id);
    if (!k) return schlecht('nicht_gefunden', id);
    if (!this.zustand.bereich?.faehigkeiten.ordner) return schlecht('keine_berechtigung', id);
    const ort = knotenOrt(k);
    const eigene = new Set(this.eigenePfade(k));
    const belegt = this.namenIn(ort, eigene);
    const schritte: Umzug[] = [];
    let stamm: string;
    if (k.art === 'datei') {
      const name = dateinameAusTitel(neuerTitel, KERN_TEXTE.ohneTitel);
      const mitEndung = endung(name) ? name : name + echteEndung(k.id);
      stamm = mitEndung;
      schritte.push({ alt: k.id, neu: verbinden(ort, mitEndung) });
    } else {
      stamm = dateinameAusTitel(neuerTitel, KERN_TEXTE.ohneTitel);
      schritte.push(...this.seitenSchritte(k, ort, stamm));
    }
    for (const s of schritte) {
      if (elternPfad(s.neu) === ort && belegt.has(dateiName(s.neu).toLowerCase())) return schlecht('existiert_schon', s.neu);
    }
    if (k.art !== 'datei' && belegt.has(stamm.toLowerCase())) return schlecht('existiert_schon', verbinden(ort, stamm));
    const bewegt = schritte.filter((s) => s.alt !== s.neu);
    const umzug = umzugFunktion(bewegt);
    const ziel = umzug(k.id) ?? k.id;
    const plan: Plan = { schritte: bewegt, anlegen: [], ziel, zielOrdner: ort, zielName: '' };
    plan.zielName = this.nameNachUmzug(k, umzug);
    const datei = k.datei ? (umzug(k.datei) ?? k.datei) : undefined;
    if (datei && k.datei && this.index.analyse(k.datei)?.titel) plan.titel = { pfad: datei, titel: neuerTitel.trim() };
    return gut(plan);
  }

  private planVerschieben(id: string, zielEltern: string | null): Ergebnis<Plan> {
    const k = this.knoten(id);
    if (!k) return schlecht('nicht_gefunden', id);
    if (!this.zustand.bereich?.faehigkeiten.ordner) return schlecht('keine_berechtigung', id);
    const ziel = this.unterseitenOrdner(zielEltern);
    if (!ziel.ok) return ziel;
    const zielOrdner = ziel.wert.ordner;
    if (zielEltern === k.id || (k.ordner && liegtIn(zielOrdner, k.ordner))) return schlecht('ungueltiger_name', zielOrdner);
    const ort = knotenOrt(k);
    if (zielOrdner === ort) return gut({ schritte: [], anlegen: [], ziel: k.id, zielOrdner, zielName: knotenName(k) });
    const altStamm = k.art === 'datei' ? ohneEndung(k.id) : this.stammVon(k);
    const ext = k.art === 'datei' ? echteEndung(k.id) : k.datei && !this.istOrdnerSeite(k) ? echteEndung(k.datei) : '';
    const stamm = this.freierStamm(zielOrdner, altStamm, ext || '.md');
    const schritte =
      k.art === 'datei' ? [{ alt: k.id, neu: verbinden(zielOrdner, stamm + ext) }] : this.seitenSchritte(k, zielOrdner, stamm);
    if (k.datei && !this.istOrdnerSeite(k) && !anhangJeSeite(einstellungen.anhangOrdner)) {
      schritte.push(...this.anhangSchritte(k.datei, verbinden(zielOrdner, stamm + ext)));
    }
    const umzug = umzugFunktion(schritte);
    const plan: Plan = {
      schritte,
      anlegen: ziel.wert.anlegen ? [zielOrdner] : [],
      ziel: umzug(k.id) ?? k.id,
      zielOrdner,
      zielName: this.nameNachUmzug(k, umzug),
      herkunft: ort,
    };
    return gut(plan);
  }

  /** Datei, Unterseiten-Ordner und Anhangordner (bei `{seite}`) einer Seite an einen neuen Ort/Namen. */
  private seitenSchritte(k: Knoten, zielOrdner: RelPfad, stamm: string): Umzug[] {
    const schritte: Umzug[] = [];
    if (this.istOrdnerSeite(k) || !k.datei) {
      if (k.ordner) schritte.push({ alt: k.ordner, neu: verbinden(zielOrdner, stamm) });
      return schritte;
    }
    const neueDatei = verbinden(zielOrdner, stamm + echteEndung(k.datei));
    schritte.push({ alt: k.datei, neu: neueDatei });
    // Die Seite hat ihre eigene Datei und ihren eigenen Schritt: Mit dem Ordner allein zieht sie nicht um.
    if (k.ordner) schritte.push({ alt: k.ordner, neu: verbinden(zielOrdner, stamm), seiteMitDatei: true });
    const regel = einstellungen.anhangOrdner;
    if (anhangJeSeite(regel)) {
      const alt = anhangOrdnerVon(regel, k.datei);
      if (this.istOrdner(alt)) schritte.push({ alt, neu: anhangOrdnerVon(regel, neueDatei) });
    }
    return schritte;
  }

  /** Anhänge im gemeinsamen Anhangordner, die nur diese Seite nutzt, wandern mit. */
  private anhangSchritte(seite: RelPfad, neueSeite: RelPfad): Umzug[] {
    const regel = einstellungen.anhangOrdner;
    const ordner = anhangOrdnerVon(regel, seite);
    const zielOrdner = anhangOrdnerVon(regel, neueSeite);
    const seiten = this.index.linkSeiten();
    const wiki = (z: string, von: RelPfad) => this.wikiPfad(z, von);
    const eigene = new Set<RelPfad>();
    for (const l of this.index.analyse(seite)?.links ?? []) {
      const ziel = fundAufloesen(l, seite, wiki)?.pfad;
      if (ziel && liegtIn(ziel, ordner) && ziel !== ordner && this.istDatei(ziel)) eigene.add(ziel);
    }
    for (const andere of seiten) {
      if (andere === seite || eigene.size === 0) continue;
      for (const l of this.index.analyse(andere)?.links ?? []) {
        const ziel = fundAufloesen(l, andere, wiki)?.pfad;
        if (ziel) eigene.delete(ziel);
      }
    }
    const belegt = this.namenIn(zielOrdner, new Set());
    return [...eigene].map((alt) => {
      const name = eindeutigerName(ohneEndung(alt), echteEndung(alt), belegt, '-', 1);
      belegt.add(name.toLowerCase());
      return { alt, neu: verbinden(zielOrdner, praefixTauschen(alt, ordner, '')?.replace(/[^/]+$/, name) ?? name) };
    });
  }

  /** Folgen eines Plans; mit `wikiAuf` zählen auch Wiki-Links auf diese Seite mit. */
  private folgenAus(plan: Plan, wikiAuf?: RelPfad): Folgen {
    const umzug = umzugFunktion(plan.schritte);
    const verweise: Folgen['verweise'] = [];
    for (const pfad of this.index.linkSeiten()) {
      const roh = this.index.analyse(pfad)?.roh ?? '';
      let { anzahl } = linksAnpassen(roh, { altBasis: pfad, neuBasis: umzug(pfad) ?? pfad, umzug });
      // Wiki-Links auf Handschrift zählt schon `linksAnpassen` (sie nennen einen Pfad und ziehen mit).
      if (wikiAuf && pfad !== wikiAuf) anzahl += findeWikiLinks(roh).filter((f) => !istHandschriftZiel(f.ziel) && this.wikiPfad(f.ziel, pfad)?.pfad === wikiAuf).length;
      if (anzahl > 0) verweise.push({ pfad, anzahl });
    }
    return { dateien: plan.schritte.map((s) => s.alt), verweise };
  }

  /**
   * Führt einen Umzug aus. `weiterleitung` liefert nach dem Umzug (mit dem neuen Pfad) die Weiterleitung vom alten
   * Titel, falls eine nötig ist.
   */
  private planAusfuehren(...args: Parameters<ArbeitsbereichKern['planUmsetzen']>): Promise<Ergebnis<RelPfad>> {
    return this.alsUmbau(() => this.planUmsetzen(...args));
  }

  private async planUmsetzen(
    plan: Plan,
    reihenfolge: (rf: Reihenfolge) => Reihenfolge,
    reihenfolgeErzwingen: boolean,
    v: Vorgang,
    weiterleitung?: (neu: RelPfad) => { titel: string; pfad: RelPfad } | undefined,
    /** Nach dem Umzug und dem Nachziehen der Begriffe, mit den neuen Pfaden (etwa "Ziel festhalten"). */
    danach?: (umzug: (pfad: RelPfad) => RelPfad | null) => Promise<RelPfad[]>,
  ): Promise<Ergebnis<RelPfad>> {
    const bereich = this.zustand.bereich;
    if (!bereich) return schlecht('nicht_gefunden');
    if (plan.schritte.length === 0 && !plan.titel && !reihenfolgeErzwingen) return gut(plan.ziel);
    await this.bus.senden('vorStrukturAenderung', { pfade: plan.schritte.map((s) => s.alt) });
    // Nur Markdown hat Links und einen Vorspann; wörtlicher Text bleibt beim Umzug unberührt.
    const seitenVorher = this.index.linkSeiten();
    const texteVorher = new Map(seitenVorher.map((p) => [p, this.index.analyse(p)?.roh ?? '']));
    for (const ordner of plan.anlegen) {
      const r = await bereich.ordnerAnlegen(ordner, { vorgang: v });
      if (!r.ok) return r;
    }
    const erledigt: Umzug[] = [];
    let fehler: AblageFehler | null = null;
    for (const s of plan.schritte) {
      const r = await bereich.verschieben(s.alt, s.neu, { vorgang: v });
      if (!r.ok) {
        fehler = r.fehler;
        break;
      }
      erledigt.push(s);
    }
    const umzug = umzugFunktion(erledigt);
    const geschrieben = await this.linksNachziehen(bereich, seitenVorher, texteVorher, umzug, fehler ? undefined : plan.titel);
    if (!fehler && plan.herkunft !== undefined) await this.leerenUnterordnerEntfernen(bereich, plan.herkunft, v);
    await this.reihenfolgeAktualisieren(fehler ? reihenfolgeUmziehen(this.reihenfolge, umzug) : reihenfolge(reihenfolgeUmziehen(this.reihenfolge, umzug)), reihenfolgeErzwingen);
    this.listenUmziehen(umzug);
    await this.neuLaden();
    if (erledigt.length > 0 || plan.titel) await this.begriffe.nachUmzug(umzug, fehler ? undefined : weiterleitung?.(plan.ziel));
    // Erst nach dem Umzug melden: Eine offene Seite hört dann schon unter ihrem neuen Pfad und lädt die umgeschriebene
    // Datei nach ("Ziel festhalten" auf der gerade offenen Seite).
    const festgehalten = !fehler && danach ? await danach(umzug) : [];
    if (festgehalten.length) {
      await this.neuLaden();
      for (const pfad of festgehalten) if (!geschrieben.includes(pfad)) geschrieben.push(pfad);
    }
    await this.umzuegeMerken(bereich, erledigt);
    if (erledigt.length > 0) await this.bus.senden('verschoben', { bereich, umzuege: erledigt });
    if (geschrieben.length > 0) await this.bus.senden('dateienGeschrieben', { pfade: geschrieben });
    return fehler ? { ok: false, fehler } : gut(plan.ziel);
  }

  /**
   * Hängt die Schritte eines Umzugs an `.klartext/umzuege.json`: Alte Adressen, etwa Links aus anderen
   * Programmen, finden ihre Seite so auch nach einem Neustart. Frisch gelesen, mit Fassungsprüfung.
   */
  private async umzuegeMerken(bereich: Arbeitsbereich, erledigt: readonly Umzug[]): Promise<void> {
    if (erledigt.length === 0 || !bereich.faehigkeiten.ordner) return;
    for (let versuch = 0; versuch < 2; versuch++) {
      const frisch = await bereich.leseText(UMZUEGE_DATEI);
      if (!frisch.ok && frisch.fehler.art !== 'nicht_gefunden') return;
      const text = umzuegeText(umzuegeAnhaengen(umzuegeLesen(frisch.ok ? frisch.wert.text : null), erledigt));
      const w = await bereich.schreibeText(UMZUEGE_DATEI, text, frisch.ok ? { erwartet: frisch.wert.fassung } : undefined);
      if (w.ok || w.fehler.art !== 'konflikt') return;
    }
  }

  /** Die gemerkten Umzüge des offenen Bereichs, älteste zuerst (für Adressen, die ihre Seite nicht mehr finden). */
  async gemerkteUmzuege(): Promise<Umzug[]> {
    const bereich = this.zustand.bereich;
    if (!bereich) return [];
    const r = await bereich.leseText(UMZUEGE_DATEI);
    return r.ok ? umzuegeLesen(r.wert.text) : [];
  }

  /** Passt Links in allen betroffenen Seiten an (frisch gelesen, mit Fassungsprüfung) und setzt den Titel im Vorspann. */
  private async linksNachziehen(
    bereich: Arbeitsbereich,
    seitenVorher: RelPfad[],
    texteVorher: Map<RelPfad, string>,
    umzug: (p: RelPfad) => RelPfad | null,
    titel?: { pfad: RelPfad; titel: string },
  ): Promise<RelPfad[]> {
    const geschrieben: RelPfad[] = [];
    for (const alt of seitenVorher) {
      const neu = umzug(alt) ?? alt;
      const anpassung = { altBasis: alt, neuBasis: neu, umzug };
      const titelHier = titel?.pfad === neu;
      if (!titelHier && linksAnpassen(texteVorher.get(alt) ?? '', anpassung).anzahl === 0) continue;
      const umschreiben = (text: string) => {
        const angepasst = linksAnpassen(text, anpassung).text;
        return titelHier && titel ? titelImVorspannSetzen(angepasst, titel.titel) : angepasst;
      };
      if (await this.frischUmschreiben(bereich, neu, umschreiben)) geschrieben.push(neu);
    }
    return geschrieben;
  }

  /**
   * Liest die Datei frisch, schreibt sie mit Fassungsprüfung um und versucht es einmal neu, wenn sie sich
   * dazwischen geändert hat. Liefert, ob geschrieben wurde.
   */
  private async frischUmschreiben(bereich: Arbeitsbereich, pfad: RelPfad, umschreiben: (text: string) => string): Promise<boolean> {
    for (let versuch = 0; versuch < 2; versuch++) {
      const frisch = await bereich.leseText(pfad);
      if (!frisch.ok) return false;
      const text = umschreiben(frisch.wert.text);
      if (text === frisch.wert.text) return false;
      const w = await bereich.schreibeText(pfad, text, { erwartet: frisch.wert.fassung });
      if (w.ok) return true;
      if (w.fehler.art !== 'konflikt') return false;
    }
    return false;
  }

  /** Ein Unterseiten-Ordner (`Seite/` neben `Seite.md`), der leer geworden ist, verschwindet in den Papierkorb. */
  private async leerenUnterordnerEntfernen(bereich: Arbeitsbereich, ordner: RelPfad, v: Vorgang): Promise<void> {
    if (ordner === '') return;
    const k = this.knoten(ordner);
    if (!k?.datei || k.ordner !== ordner || this.istOrdnerSeite(k)) return;
    const inhalt = await bereich.auflisten(ordner);
    if (inhalt.ok && inhalt.wert.length === 0) await bereich.inPapierkorb(ordner, { vorgang: v, nurLeer: true });
  }

  // ---- Duplizieren ----

  async duplizieren(id: string): Promise<Ergebnis<RelPfad>> {
    const bereich = this.zustand.bereich;
    const k = this.knoten(id);
    if (!bereich || !k) return schlecht('nicht_gefunden', id);
    if (!bereich.faehigkeiten.ordner) return schlecht('keine_berechtigung', id);
    const ort = knotenOrt(k);
    const ext = k.art === 'datei' ? echteEndung(k.id) : k.datei && !this.istOrdnerSeite(k) ? echteEndung(k.datei) : '';
    const altStamm = k.art === 'datei' ? ohneEndung(k.id) : this.stammVon(k);
    const stamm = this.freierStamm(ort, `${altStamm} ${KERN_TEXTE.kopieZusatz}`, ext || '.md');
    const kopien = k.art === 'datei' ? [{ alt: k.id, neu: verbinden(ort, stamm + ext) }] : this.seitenSchritte(k, ort, stamm);
    const v = neuerVorgang('kopieren', k.titel);
    await this.bus.senden('vorStrukturAenderung', { pfade: [] });
    const seitenVorher = this.index.linkSeiten();
    const erledigt: Umzug[] = [];
    for (const s of kopien) {
      const r = await bereich.kopieren(s.alt, s.neu, { vorgang: v });
      if (!r.ok) {
        await this.neuLaden();
        return r;
      }
      erledigt.push(s);
    }
    const umzug = umzugFunktion(erledigt);
    const titel = k.datei ? this.index.analyse(k.datei)?.titel : undefined;
    const neueDatei = k.datei ? (umzug(k.datei) ?? k.datei) : undefined;
    for (const alt of seitenVorher) {
      const neu = umzug(alt);
      if (!neu) continue;
      await this.frischUmschreiben(bereich, neu, (text) => {
        const angepasst = linksAnpassen(text, { altBasis: alt, neuBasis: neu, umzug }).text;
        return titel && neu === neueDatei ? titelImVorspannSetzen(angepasst, `${titel} ${KERN_TEXTE.kopieZusatz}`) : angepasst;
      });
    }
    const liste = this.reihenfolge[ort];
    if (liste) {
      const neuerName = this.nameNachUmzug(k, umzug);
      const stelle = liste.findIndex((n) => n.toLowerCase() === knotenName(k).toLowerCase());
      const neu = [...liste];
      neu.splice(stelle < 0 ? neu.length : stelle + 1, 0, neuerName);
      await this.reihenfolgeAktualisieren({ ...this.reihenfolge, [ort]: neu }, false);
    }
    await this.neuLaden();
    return gut(umzug(k.id) ?? k.id);
  }

  // ---- Nach einer Wahl zu einem vorgemerkten Umbau ----

  /**
   * Liegen Seiten nach einer Wahl anders als vorgemerkt (unter neuem Namen, zurückgenommen, dort, wohin ein anderes
   * Gerät sie verschoben hat), zieht der Kern nach, was er beim Umbau angepasst hatte: Links mit Pfad, Reihenfolge,
   * Favoriten und Zuletzt, Begriffe, beim Umbenennen den Titel im Vorspann. Läuft, bevor der Baum neu gelesen ist: Der
   * Index kennt die Seiten noch an ihrem vorgemerkten Ort.
   */
  umzugNachziehen(g: Gewaehlt): Promise<void> {
    return this.alsUmbau(() => this.umzugNachziehenIntern(g));
  }

  private async umzugNachziehenIntern(g: Gewaehlt): Promise<void> {
    const bereich = this.zustand.bereich;
    if (!bereich || g.umzuege.length === 0) return;
    const umzug = umzugFunktion(g.umzuege);
    const seitenVorher = this.index.linkSeiten();
    const texteVorher = new Map(seitenVorher.map((p) => [p, this.index.analyse(p)?.roh ?? '']));
    const titel = this.titelNachWahl(g, umzug);
    const geschrieben = await this.linksNachziehen(bereich, seitenVorher, texteVorher, umzug, titel);
    await this.reihenfolgeAktualisieren(reihenfolgeUmziehen(this.reihenfolge, umzug), false);
    this.listenUmziehen(umzug);
    await this.neuLaden();
    await this.begriffe.nachUmzug(umzug);
    await this.bus.senden('verschoben', { bereich, umzuege: g.umzuege });
    if (geschrieben.length > 0) await this.bus.senden('dateienGeschrieben', { pfade: geschrieben });
  }

  /** Titel im Vorspann nach der Wahl, wenn die Seite beim Umbenennen den neuen bekam: zurück oder zum neuen Namen. */
  private titelNachWahl(g: Gewaehlt, umzug: (p: RelPfad) => RelPfad | null): { pfad: RelPfad; titel: string } | undefined {
    if (g.vorgang.art !== 'umbenennen' || !g.vorgang.ziel) return undefined;
    for (const pfad of this.index.linkSeiten()) {
      const neu = umzug(pfad);
      if (!neu || this.index.analyse(pfad)?.titel !== g.vorgang.ziel) continue;
      return { pfad: neu, titel: g.wahl === 'verwerfen' ? g.vorgang.titel : ohneEndung(dateiName(neu)) };
    }
    return undefined;
  }

  // ---- Papierkorb ----

  folgenPapierkorb(id: string): Folgen {
    const k = this.knoten(id);
    if (!k) return LEERE_FOLGEN;
    const pfade = this.papierkorbPfade(k);
    const trifft = (p: RelPfad) => pfade.some((x) => liegtIn(p, x));
    const seiten = this.index.linkSeiten();
    const verweise: Folgen['verweise'] = [];
    for (const pfad of seiten) {
      if (trifft(pfad)) continue;
      const anzahl = zaehleLinksAuf(this.index.analyse(pfad)?.roh ?? '', pfad, trifft, (z, von) => this.wikiPfad(z, von));
      if (anzahl > 0) verweise.push({ pfad, anzahl });
    }
    return { dateien: pfade, verweise };
  }

  inPapierkorb(id: string): Promise<Ergebnis<void>> {
    return this.alsUmbau(() => this.papierkorbAusfuehren(id));
  }

  private async papierkorbAusfuehren(id: string): Promise<Ergebnis<void>> {
    const bereich = this.zustand.bereich;
    const k = this.knoten(id);
    if (!bereich || !k) return schlecht('nicht_gefunden', id);
    if (!bereich.faehigkeiten.ordner) return schlecht('keine_berechtigung', id);
    const pfade = this.papierkorbPfade(k);
    const v = neuerVorgang('papierkorb', k.titel);
    await this.bus.senden('vorStrukturAenderung', { pfade });
    const erledigt: RelPfad[] = [];
    let fehler: AblageFehler | null = null;
    for (const pfad of pfade) {
      const r = await bereich.inPapierkorb(pfad, { vorgang: v });
      if (!r.ok) {
        fehler = r.fehler;
        break;
      }
      erledigt.push(pfad);
    }
    const weg = (p: RelPfad) => erledigt.some((x) => vonPfadBetroffen(p, x));
    if (!fehler) await this.leerenUnterordnerEntfernen(bereich, knotenOrt(k), v);
    await this.reihenfolgeAktualisieren(reihenfolgeOhne(this.reihenfolge, weg), false);
    this.listenFiltern(weg);
    await this.neuLaden();
    if (erledigt.length > 0) await this.bus.senden('entfernt', { bereich, pfade: erledigt });
    return fehler ? { ok: false, fehler } : gut(undefined);
  }

  /**
   * Dateien, die nicht als Knoten im Baum stehen (Seiten einer Scanmappe), als ein Vorgang in den Papierkorb.
   * Liefert die Pfade, die drin sind; beim ersten Fehler hört es auf und meldet ihn mit dem, was bis dahin ging.
   */
  dateienInPapierkorb(pfade: readonly RelPfad[], titel: string): Promise<{ erledigt: RelPfad[]; fehler: AblageFehler | null }> {
    return this.alsUmbau(async () => {
      const bereich = this.zustand.bereich;
      if (!bereich || !pfade.length) return { erledigt: [], fehler: null };
      const v = neuerVorgang('papierkorb', titel);
      await this.bus.senden('vorStrukturAenderung', { pfade: [...pfade] });
      const erledigt: RelPfad[] = [];
      let fehler: AblageFehler | null = null;
      for (const pfad of pfade) {
        const r = await bereich.inPapierkorb(pfad, { vorgang: v });
        if (!r.ok) {
          fehler = r.fehler;
          break;
        }
        erledigt.push(pfad);
      }
      await this.neuLaden();
      if (erledigt.length > 0) await this.bus.senden('entfernt', { bereich, pfade: erledigt });
      return { erledigt, fehler };
    });
  }

  async papierkorbStand(id: string): Promise<Ergebnis<PapierkorbStand>> {
    const bereich = this.zustand.bereich;
    const k = this.knoten(id);
    if (!bereich || !k) return schlecht('nicht_gefunden', id);
    const eintraege: Eintrag[] = [];
    for (const pfad of this.papierkorbPfade(k)) {
      const info = await bereich.info(pfad);
      if (!info.ok) return info;
      eintraege.push(info.wert);
      if (info.wert.art !== 'ordner') continue;
      const inhalt = await bereich.auflisten(pfad, { rekursiv: true });
      if (!inhalt.ok) return inhalt;
      eintraege.push(...inhalt.wert);
    }
    eintraege.sort((a, b) => (a.pfad < b.pfad ? -1 : a.pfad > b.pfad ? 1 : 0));
    return gut({
      bereich: bereich.id,
      eintraege: eintraege.map((e) => ({ pfad: e.pfad, art: e.art })),
      kennung: eintraege.map((e) => `${e.art}|${e.pfad}|${e.fassung?.groesse ?? ''}`).join('\n'),
    });
  }

  async inPapierkorbImStand(id: string, stand: PapierkorbStand): Promise<Ergebnis<void>> {
    if (this.zustand.bereich?.id !== stand.bereich) return schlecht('konflikt', id);
    const jetzt = await this.papierkorbStand(id);
    if (!jetzt.ok) return jetzt;
    if (jetzt.wert.bereich !== stand.bereich || jetzt.wert.kennung !== stand.kennung) return schlecht('konflikt', id);
    return this.inPapierkorb(id);
  }

  async exportUmfang(id: string | null): Promise<Ergebnis<ExportUmfang>> {
    const bereich = this.zustand.bereich;
    if (!bereich?.faehigkeiten.ordner) return schlecht('nicht_gefunden', id ?? '');
    const k = id === null ? null : this.knoten(id);
    if (id !== null && !k?.ordner) return schlecht('nicht_gefunden', id);
    const liste = await bereich.auflisten('', { rekursiv: true });
    if (!liste.ok) return liste;
    const wiki = (z: string, von: RelPfad) => this.wikiPfad(z, von);
    return gut(
      umfangBestimmen({
        name: k ? k.titel : bereich.name,
        ort: k ? knotenOrt(k) : '',
        teile: k ? this.papierkorbPfade(k) : [''],
        eintraege: liste.wert,
        verweise: (seite) =>
          (this.index.analyse(seite)?.links ?? []).flatMap((l) => (l.art === 'wiki' ? [] : (fundAufloesen(l, seite, wiki)?.pfad ?? []))),
      }),
    );
  }

  /** Eigene Pfade eines Knotens: was mit ihm in den Papierkorb und in ein ZIP geht. */
  private papierkorbPfade(k: Knoten): RelPfad[] {
    const pfade: RelPfad[] = [];
    if (k.art === 'datei') return [k.id];
    if (k.datei && !this.istOrdnerSeite(k)) pfade.push(k.datei);
    if (k.ordner) pfade.push(k.ordner);
    const regel = einstellungen.anhangOrdner;
    if (k.datei && !this.istOrdnerSeite(k) && anhangJeSeite(regel)) {
      const anhang = anhangOrdnerVon(regel, k.datei);
      if (this.istOrdner(anhang)) pfade.push(anhang);
    }
    return pfade;
  }

  // ---- Favoriten und Zuletzt ----

  favorit(pfad: RelPfad, an: boolean): void {
    const bereich = this.zustand.bereich;
    if (!bereich) return;
    const ohne = this.zustand.favoriten.filter((p) => p !== pfad);
    this.zustand.favoriten = an ? [...ohne, pfad] : ohne;
    lokalSchreiben(SCHLUESSEL.favoriten(bereich.id), this.zustand.favoriten);
  }

  private besucht(pfad: RelPfad): void {
    const bereich = this.zustand.bereich;
    if (!bereich) return;
    this.zustand.zuletzt = [pfad, ...this.zustand.zuletzt.filter((p) => p !== pfad)].slice(0, ARBEITSBEREICH_GRENZEN.zuletztHoechstens);
    lokalSchreiben(SCHLUESSEL.zuletzt(bereich.id), this.zustand.zuletzt);
  }

  private listenUmziehen(umzug: (p: RelPfad) => RelPfad | null): void {
    const bereich = this.zustand.bereich;
    if (!bereich) return;
    this.zustand.favoriten = this.zustand.favoriten.map((p) => umzug(p) ?? p);
    this.zustand.zuletzt = this.zustand.zuletzt.map((p) => umzug(p) ?? p);
    lokalSchreiben(SCHLUESSEL.favoriten(bereich.id), this.zustand.favoriten);
    lokalSchreiben(SCHLUESSEL.zuletzt(bereich.id), this.zustand.zuletzt);
  }

  private listenFiltern(weg: (p: RelPfad) => boolean): void {
    const bereich = this.zustand.bereich;
    if (!bereich) return;
    this.zustand.favoriten = this.zustand.favoriten.filter((p) => !weg(p));
    this.zustand.zuletzt = this.zustand.zuletzt.filter((p) => !weg(p));
    lokalSchreiben(SCHLUESSEL.favoriten(bereich.id), this.zustand.favoriten);
    lokalSchreiben(SCHLUESSEL.zuletzt(bereich.id), this.zustand.zuletzt);
  }

  // ---- Reaktionen ----

  /** Der Index mit allem, was gespeichert ist: Wer ihn fragt, bekommt nie einen alten Stand. */
  private get index(): SuchIndex {
    this.indexNachholen();
    return this.suchIndex;
  }

  /** Zerlegt den aufgeschobenen Text; Titel und Symbol im Baum folgen gleich danach (gefragt wird auch mitten im Zeichnen). */
  private indexNachholen(): void {
    const offen = this.indexAusstehend;
    if (!offen) return;
    this.indexAusstehend = null;
    clearTimeout(this.indexZeitgeber);
    const generation = this.generation;
    if (this.indexSetzen(offen.pfad, offen.text)) queueMicrotask(() => generation === this.generation && this.baumBauen());
  }

  /** Nimmt den Text in den Index; true, wenn sich dabei etwas ändert, das der Baum zeigt. */
  private indexSetzen(pfad: RelPfad, text: string): boolean {
    const vorher = this.suchIndex.analyse(pfad);
    const nachher = this.suchIndex.setzen(pfad, text);
    return vorher?.titel !== nachher.titel || vorher?.symbol !== nachher.symbol;
  }

  private indexSpaeter(pfad: RelPfad, text: string): void {
    if (this.indexAusstehend && this.indexAusstehend.pfad !== pfad) this.indexNachholen();
    this.indexAusstehend = { pfad, text };
    clearTimeout(this.indexZeitgeber);
    this.indexZeitgeber = setTimeout(() => {
      const offen = this.indexAusstehend;
      this.indexAusstehend = null;
      if (!offen || !this.zustand.bereich) return;
      if (this.indexSetzen(offen.pfad, offen.text)) this.baumBauen();
      else this.begriffe.quelleGeaendert();
    }, ARBEITSBEREICH_GRENZEN.indexPauseMs);
  }

  private nachSpeichern(pfad: RelPfad, text: string, fassung: Fassung): void {
    if (!this.zustand.bereich) return;
    if (pfad === BEGRIFFE_DATEI) return this.begriffe.textUebernehmen(text, fassung);
    if (istVerborgen(pfad)) return;
    if (dateiName(pfad).toLowerCase() === HEFT_DATEI) {
      const e = this.eintraege.find((x) => x.pfad === pfad);
      if (e) e.fassung = fassung;
      if (this.symbolMerken(pfad, symbolAusDatei(pfad, text), fassung)) this.baumBauen();
      return;
    }
    if (this.heftSeitenRegel()(pfad)) {
      // Seite eines Hefts: nicht in die Suche (wie beim Einlesen), nur der Stand.
      this.fassungen.set(pfad, fassung);
      const e = this.eintraege.find((x) => x.pfad === pfad);
      if (e) e.fassung = fassung;
      else void this.neuLaden();
      return;
    }
    // Beim Tippen in einem langen Text speichert MarkdownCraft immer wieder; ihn jedes Mal zu zerlegen, hielte das Tippen an.
    const spaeter = text.length > ARBEITSBEREICH_GRENZEN.indexSpaeterAbZeichen && !!this.suchIndex.analyse(pfad);
    if (spaeter) this.indexSpaeter(pfad, text);
    else if (this.indexAusstehend?.pfad === pfad) this.indexAusstehend = null;
    const baumNeu = !spaeter && this.indexSetzen(pfad, text);
    this.fassungen.set(pfad, fassung);
    const symbolNeu = istHandschrift(pfad) && this.symbolMerken(pfad, symbolAusDatei(pfad, text), fassung);
    const eintrag = this.eintraege.find((e) => e.pfad === pfad);
    if (!eintrag) {
      void this.neuLaden();
      return;
    }
    eintrag.fassung = fassung;
    if (symbolNeu || baumNeu) this.baumBauen();
    else if (!spaeter) this.begriffe.quelleGeaendert();
  }

  private aussenGemeldet(aenderungen: Aenderung[]): void {
    this.aussenGesammelt.push(...aenderungen);
    clearTimeout(this.aussenZeitgeber);
    this.aussenZeitgeber = setTimeout(() => void this.aussenVerarbeiten(), ARBEITSBEREICH_GRENZEN.aussenSammelnMs);
  }

  /** Für Tests und die Hülle: gesammelte Änderungen von außen sofort verarbeiten (nach einem laufenden eigenen Umbau). */
  async aussenVerarbeiten(): Promise<void> {
    clearTimeout(this.aussenZeitgeber);
    while (this.laufendeUmbauten.size > 0) await Promise.allSettled([...this.laufendeUmbauten]);
    const aenderungen = this.aussenGesammelt;
    const bereich = this.zustand.bereich;
    this.aussenGesammelt = [];
    if (aenderungen.length === 0 || !bereich) return;
    await this.neuLaden();
    await this.bus.senden('aussenGeaendert', { bereich, aenderungen });
  }

  // ---- Hilfen ----

  /**
   * Ein eigener Umbau läuft. Was die Ablage währenddessen von außen meldet (die Ablage "zentral" meldet nach
   * jedem gesendeten Umbau `unklar`), verarbeitet der Kern erst danach: Das Ereignis des Umbaus (`verschoben`,
   * `entfernt`) kommt so vor dem Abgleich mit dem neu gelesenen Baum, und was sich einen Pfad merkt (offene Seite, Tabs),
   * verliert ihn nicht dazwischen.
   */
  private alsUmbau<T>(tun: () => Promise<T>): Promise<T> {
    const lauf = tun();
    this.laufendeUmbauten.add(lauf);
    const fertig = () => void this.laufendeUmbauten.delete(lauf);
    lauf.then(fertig, fertig);
    return lauf;
  }

  /** Wiki-Ziel als Pfad im Bereich (Seite oder Handschrift), aufgelöst über die Begriffe, die auf der Seite `von` gelten. */
  private wikiPfad(ziel: string, von: RelPfad): PfadZiel | null {
    const z = this.begriffe.aufloesen(ziel, von);
    if (z.art === 'seite' && z.pfad) return { pfad: z.pfad, anker: z.anker };
    if (z.art === 'handschrift') return { pfad: z.pfad };
    return null;
  }

  /** Schmale Sicht für den Begriffe-Dienst. */
  private begriffeQuelle(): BegriffeQuelle {
    return {
      bereich: () => this.zustand.bereich,
      eintraege: () => this.eintraege,
      seiten: () => this.index.seiten(),
      titel: (pfad) => this.index.titel(pfad),
      text: (pfad) => this.index.analyse(pfad)?.roh ?? '',
      umschreiben: async (pfad, umschreiben) => {
        const bereich = this.zustand.bereich;
        return bereich ? this.frischUmschreiben(bereich, pfad, umschreiben) : false;
      },
      geschrieben: async (pfade) => {
        await this.neuLaden();
        await this.bus.senden('dateienGeschrieben', { pfade });
      },
    };
  }

  private async reihenfolgeAktualisieren(neu: Reihenfolge, erzwingen: boolean): Promise<void> {
    const bereich = this.zustand.bereich;
    const vorher = reihenfolgeText(this.reihenfolge);
    this.reihenfolge = neu;
    if (!bereich?.faehigkeiten.ordner || (!erzwingen && !this.reihenfolgeVorhanden)) return;
    const text = reihenfolgeText(neu);
    if (text === vorher && this.reihenfolgeVorhanden) return;
    const r = await bereich.schreibeText(REIHENFOLGE_DATEI, text);
    if (r.ok) this.reihenfolgeVorhanden = true;
  }

  /** Ordner, in den Unterseiten von `eltern` kommen; bei einer Seite ohne Ordner wird er angelegt. */
  /**
   * Ordner für neue Unterseiten von `eltern` (null: oben im Bereich), für das Importieren; `anlegen`, wenn es
   * ihn noch nicht gibt.
   */
  zielOrdner(eltern: string | null): Ergebnis<{ ordner: RelPfad; anlegen: boolean }> {
    return this.unterseitenOrdner(eltern);
  }

  private unterseitenOrdner(eltern: string | null): Ergebnis<{ ordner: RelPfad; anlegen: boolean }> {
    if (eltern === null || eltern === '') return gut({ ordner: '', anlegen: false });
    const k = this.knoten(eltern);
    if (!k) return schlecht('nicht_gefunden', eltern);
    if (k.ordner) return gut({ ordner: k.ordner, anlegen: false });
    // Handschrift-Notizen haben keine Unterseiten.
    if (k.art !== 'seite' || !k.datei || istHandschrift(k.datei)) return schlecht('ungueltiger_name', eltern);
    const ordner = verbinden(elternPfad(k.datei), ohneEndung(k.datei));
    // Gleicher Name, andere Endung (`probe.txt` neben `probe.md`): Der Ordner `probe/` gehört schon der Seite mit
    // Vorrang (seitenbaum.ts); neue Unterseiten landeten sonst stillschweigend dort.
    const belegt = [...alleKnoten(this.zustand.baum)].some((x) => x !== k && x.ordner?.toLowerCase() === ordner.toLowerCase());
    if (belegt) return schlecht('existiert_schon', ordner);
    return gut({ ordner, anlegen: true });
  }

  /** Stelle eines Knotens in der Reihe seiner Geschwister (für Rückgängig nach dem Verschieben). */
  stelleInReihe(id: string, eltern: string | null): number {
    return this.kinderVon(eltern).findIndex((k) => k.id === id);
  }

  private kinderVon(eltern: string | null): Knoten[] {
    if (eltern === null || eltern === '') return this.zustand.baum;
    return this.knoten(eltern)?.kinder ?? [];
  }

  private istOrdnerSeite(k: Knoten): boolean {
    return !!k.datei && !!k.ordner && elternPfad(k.datei) === k.ordner && istOrdnerSeitenName(dateiName(k.datei));
  }

  private stammVon(k: Knoten): string {
    if (k.datei && !this.istOrdnerSeite(k)) return ohneEndung(k.datei);
    return dateiName(k.ordner ?? k.id);
  }

  private nameNachUmzug(k: Knoten, umzug: (p: RelPfad) => RelPfad | null): string {
    if (k.art === 'datei') return dateiName(umzug(k.id) ?? k.id);
    if (k.datei && !this.istOrdnerSeite(k)) return dateiName(umzug(k.datei) ?? k.datei);
    return dateiName(umzug(k.ordner ?? k.id) ?? k.ordner ?? k.id);
  }

  private eigenePfade(k: Knoten): RelPfad[] {
    const pfade = [k.id];
    if (k.datei) pfade.push(k.datei);
    if (k.ordner) pfade.push(k.ordner);
    if (k.datei && anhangJeSeite(einstellungen.anhangOrdner)) pfade.push(anhangOrdnerVon(einstellungen.anhangOrdner, k.datei));
    return pfade;
  }

  /** Namen (klein) der Einträge in `ordner`, ohne die genannten Pfade. */
  private namenIn(ordner: RelPfad, ausser: Set<RelPfad>): Set<string> {
    const namen = new Set<string>();
    for (const e of this.eintraege) if (elternPfad(e.pfad) === ordner && !ausser.has(e.pfad)) namen.add(e.name.toLowerCase());
    return namen;
  }

  /** Stamm, unter dem weder `stamm + endung` noch ein Ordner `stamm` im Ordner liegt. */
  private freierStamm(ordner: RelPfad, stamm: string, ext: string): string {
    const belegt = this.namenIn(ordner, new Set());
    const frei = (s: string) => !belegt.has((s + ext).toLowerCase()) && !belegt.has(s.toLowerCase());
    if (frei(stamm)) return stamm;
    for (let n = 2; ; n++) if (frei(`${stamm} ${n}`)) return `${stamm} ${n}`;
  }

  /** Liegt der Pfad als Seite in einem Heft (Handschrift in einem Ordner mit `heft.json`)? */
  private heftSeitenRegel(): (pfad: RelPfad) => boolean {
    return heftSeitenRegel(this.eintraege);
  }

  private istOrdner(pfad: RelPfad): boolean {
    return this.eintraege.some((e) => e.pfad === pfad && e.art === 'ordner');
  }

  private istDatei(pfad: RelPfad): boolean {
    return this.eintraege.some((e) => e.pfad === pfad && e.art === 'datei');
  }
}

// ---- Freie Hilfen ----

/** Umzug einer Handlung als Funktion, mit der Seite ohne Text eines Ordners (`seitenpfade.ts`). */
function umzugFunktion(umzuege: Umzug[]): (pfad: RelPfad) => RelPfad | null {
  return (pfad) => pfadNachHandlung(pfad, umzuege);
}

function reihenfolgeOhne(rf: Reihenfolge, weg: (p: RelPfad) => boolean): Reihenfolge {
  const neu: Reihenfolge = {};
  for (const [ordner, namen] of Object.entries(rf)) {
    if (ordner !== '' && weg(ordner)) continue;
    neu[ordner] = namen.filter((n) => !weg(verbinden(ordner, n)));
  }
  return neu;
}

/** Endung wie in der Datei geschrieben (".md", ".MD"). */
function echteEndung(pfad: RelPfad): string {
  const e = endung(pfad);
  return e ? dateiName(pfad).slice(-e.length) : '';
}

function gleich(a: Fassung | undefined, b: Fassung | undefined): boolean {
  return !!a && !!b && a.geaendert === b.geaendert && a.groesse === b.groesse;
}

function lokalLesen(schluessel: string): RelPfad[] {
  try {
    const roh = localStorage.getItem(schluessel);
    const liste = roh ? (JSON.parse(roh) as unknown) : [];
    return Array.isArray(liste) ? liste.filter((p): p is string => typeof p === 'string') : [];
  } catch {
    return [];
  }
}

function lokalSchreiben(schluessel: string, liste: RelPfad[]): void {
  try {
    localStorage.setItem(schluessel, JSON.stringify(liste));
  } catch {
    /* nicht speicherbar: gilt für diese Sitzung */
  }
}

export const arbeitsbereich: ArbeitsbereichErweitert = new ArbeitsbereichKern();
