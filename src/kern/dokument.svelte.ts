/**
 * Das offene Dokument: Laden, automatisches Speichern mit Fassungsprüfung, Konflikte, Änderungen von außen,
 * "Speichern unter" für neue Dokumente samt Anhängen aus dem Entwurf, Schutz vor Verlust beim Verlassen.
 *
 * Automatisch gespeichert wird nach einer Tipp-Pause, spätestens aber `spaetestensNachMs` nach der ersten ungesendeten
 * Änderung, auch beim Tippen ohne Pause. Ob und nach welcher Pause, sagt die Regel des Orts (`einstellungen.autoSpeichern`,
 *); ein Dokument ohne Ort sichert immer. Ist sie aus, schreibt nur `jetztSpeichern` (Mod+S, Taste); Wechsel,
 * Schließen und Strukturänderungen speichern dann nicht von selbst, die Hülle fragt vorher nach. Jeder Schreibvorgang nennt den Text, auf dem er beruht
 * (`basisText`). Ablagen, die zusammenführen (zentral), antworten mit dem Text, der jetzt gilt; dann gibt es nie
 * einen Konfliktdialog: Abweichender Text geht über `beiZusammengefuehrt` an den Editor, Änderungen anderer Geräte
 * bei eigenen ungesendeten Änderungen führt der nächste Schreibvorgang zusammen. Legt die Ablage den Text vor der
 * Antwort ab (Ausgang, `SchreibOptionen.abgelegt`), beginnt der nächste Schreibvorgang schon dann.
 *
 * Basis ist immer ein Text, den der Speicher angenommen oder geliefert hat, nie einer, über den er noch
 * nicht oder ablehnend entschieden hat. Darum führt der Kern je Dokument drei Texte: den im Editor, den zuletzt
 * übergebenen (`OffenesDokument.text`, im Gerät gesichert; "Verwerfen" kehrt zu ihm zurück) und den zuletzt bestätigten
 * (`bestaetigt`). Nur eine Annahme hebt ihn an, eine Ablehnung ändert ihn nie.
 *
 * Jedes Dokument hat eine Art: Markdown (`.md`, `.markdown`) oder wörtlicher Text (`.txt` und andere reine
 * Textdateien). Text hat keine Bearbeitungsansicht mit Blöcken und gilt darum als `nurQuelltext`; die Hülle zeigt ihn im
 * schlichten Texteditor und speichert ihn Zeichen für Zeichen.
 *
 * Dateien, deren Stände sich ohne Verlust zusammenführen lassen (Handschrift,: Striche mit Kennung; `heft.json`),
 * haben einen `Zusammenfuehrer` (`zusammenfuehren.ts`): Wo sonst der Konfliktdialog erschiene, gilt der
 * zusammengeführte Stand als eigene Änderung.
 */
import { gut, schlecht, type AblageFehler, type Arbeitsbereich, type Eintrag, type Ergebnis, type FehlerArt, type Fassung, type RelPfad, type SchreibOptionen, type Zusammengefuehrt } from '../ablage/schnittstelle';
import { ausgangVon, type AusgangsAnzeige, type AusgangsMeldung } from '../ablage/ausgang-anzeige';
import type { ArbeitsbereichDienst, DokumentDienst, NeuGeladenAnlass, OffenesDokument, SpeicherZustand } from './vertrag';
import { einstellungen } from './einstellungen.svelte';
import { regelFuer, regelOhneOrt, type AutoSpeichernRegel } from './autospeichern';
import { ohneOrtVon } from './ohne-ort.svelte';
import { speicherOrtVon } from '../ablage/speicherort';
import { arbeitsbereich as geteilterArbeitsbereich } from './arbeitsbereich.svelte';
import { ereignisse as geteilteEreignisse, type EreignisBus, type KernEreignisse, type Umzug } from './ereignisse';
import { anhangOrdnerVon } from './seitenbaum';
import { findeLinks, istExtern, pfadKodieren, zielAufloesen } from './links';
import { quelleErlaubt } from './extern';
import { dateiName, dokumentArt, eindeutigerName, endung, liegtIn, ohneEndung, relativerPfad, verbinden, type DokumentArt } from './pfade';
import { kuenftigeSeite, pfadNachHandlung, vonPfadBetroffen } from './seitenpfade';
import { istHandschriftOrdner } from './handschrift';
import { neuerVorgang } from './vorgang';
import { ablageFehlerMeldung, DOKUMENT_MELDUNGEN, fehlerMeldung, KERN_TEXTE } from '../texte/kern';
import { zusammenfuehrerFuer, type Zusammenfuehrer } from './zusammenfuehren';

export const DOKUMENT_VORGABEN = {
  /** Ordnername der Anhänge im Entwurf, bevor die Seite einen Namen hat. */
  entwurfSeite: 'entwurf',
  /** Spätestens so lange nach der ersten ungespeicherten Änderung wird geschrieben, auch ohne Tipp-Pause (SYNC.md). */
  spaetestensNachMs: 10_000,
} as const;

/** Wie ein Anhang abgelegt wird. */
export interface AnhangOptionen {
  /**
   * Liegt im Ordner für Anhänge schon eine Datei mit demselben Inhalt, gilt sie, statt die Datei ein zweites Mal abzulegen
   * (Bilder aus dem Netz). Verglichen werden Dateien gleicher Größe, bei unbekannter Größe nur die mit demselben
   * Namen samt Zählung ("bild.png", "bild-1.png"). Abgelegte Dateien, die später an ihrem Ort überschrieben werden
   * (Skizze, Zeichnung), legen immer neu ab.
   */
  gleichenInhaltNutzen?: boolean;
}

/** Ein abgelegter Anhang: der Verweis von der Seite aus. */
export interface AbgelegterAnhang {
  verweis: string;
  /** Dieselbe Datei lag schon da; geschrieben wurde nichts. */
  schonDa: boolean;
}

/** Rückruf, wenn die Ablage beim Schreiben Änderungen anderer Geräte eingearbeitet hat. */
export type ZusammengefuehrtRueckruf = (text: string, gesendet: string) => void;

/** Offenes Dokument mit seiner Art (Markdown oder wörtlicher Text). */
export interface OffenesDokumentVoll extends OffenesDokument {
  art: DokumentArt;
}

/** Was die Hülle über den Vertrag hinaus braucht: neue Dokumente und Anhänge für den Editor-Kontext. */
export interface DokumentDienstVoll extends DokumentDienst {
  oeffnen(pfad: RelPfad): Promise<Ergebnis<OffenesDokumentVoll>>;
  /**
   * Neues Dokument der gewählten Art, leer oder mit `text` als Ausgangsstand (der als unverändert gilt); vorher offene
   * Änderungen werden gespeichert. Ohne `pfad` ein Entwurf ohne Ort, der erst mit "Speichern unter" schreibt; mit `pfad`
   * die Datei eines Bereichs, die beim ersten Speichern entsteht (Sicherung ohne Ort).
   */
  neu(titel?: string, art?: DokumentArt, text?: string, pfad?: RelPfad): Promise<Ergebnis<OffenesDokumentVoll>>;
  /**
   * "Speichern unter" in einen anderen Bereich (neue Datei, Speicher im Browser): schreibt den aktuellen Text nach
   * `pfad` im Bereich `ziel`; Anhänge eines Entwurfs gehen mit, wenn das Ziel einen Ordner hat. Das offene Dokument
   * bleibt, wie es ist; danach öffnet die Hülle den Zielbereich.
   */
  inBereichSichern(ziel: Arbeitsbereich, pfad: RelPfad): Promise<Ergebnis<Fassung>>;
  readonly zustand: DokumentZustand;
  /**
   * Die Ablage hat beim Schreiben Änderungen anderer Geräte eingearbeitet (auch wenn der Ausgang später im Hintergrund
   * sendet): `text` gilt jetzt, `gesendet` war der Stand des Editors beim Senden (der Editor hat seitdem nichts
   * geändert). Die Hülle setzt den Text als eine Änderung mit Rückgängig-Schritt und hält den Cursor. Ohne Anmeldung
   * hier geht der Text an `beiNeuGeladen`.
   */
  beiZusammengefuehrt(rueckruf: ZusammengefuehrtRueckruf): () => void;
  /** Ungespeicherte Änderungen bewusst verwerfen und das Dokument schließen. */
  verwerfen(): void;
  /** Gibt es Änderungen, die noch nicht in der Datei stehen? */
  hatUngespeichertes(): boolean;
  /** Speichert der Ort des offenen Dokuments automatisch? Reaktiv. */
  automatisch(): boolean;
  /** Speichert wie `jetztSpeichern`, aber nur, wenn der Ort automatisch speichert (Wegschalten, Abbau der Ansicht). */
  sichernWennAutomatisch(): Promise<void>;
  /**
   * Verwirft die ungespeicherten Änderungen; das Dokument bleibt offen, der Editor bekommt den gespeicherten Text
   * (`beiNeuGeladen` mit Anlass `verworfen`).
   */
  aenderungenVerwerfen(): void;
  /**
   * Die Regel für automatisches Speichern hat sich geändert (Einstellungen): eingeschaltet plant sie das Speichern
   * offener Änderungen, ausgeschaltet hält sie eine laufende Wartezeit an.
   */
  regelGeaendert(): void;
  /** Legt eine Datei als Anhang der Seite ab (im Entwurf zunächst im Arbeitsspeicher); liefert den Verweis. */
  anhangSpeichern(datei: File, optionen?: AnhangOptionen): Promise<Ergebnis<AbgelegterAnhang>>;
  /**
   * Kann die offene Seite Anhänge ablegen? Nein ohne Seite und bei einem Einzeldokument (Bereich ohne Ordner) oder einem
   * Ort, der nicht schreiben kann. Reaktiv.
   */
  anhaengeMoeglich(): boolean;
  anhangSchreiben(verweis: string, daten: Uint8Array | string): Promise<Ergebnis<void>>;
  anhangLesen(verweis: string): Promise<Uint8Array | null>;
  anzeigeUrl(verweis: string): Promise<string | null>;
}

interface Adressen {
  erstellen(daten: Blob): string;
  freigeben(adresse: string): void;
}

export interface DokumentOptionen {
  arbeitsbereich: ArbeitsbereichDienst;
  bus: EreignisBus<KernEreignisse>;
  /** Fenster für `beforeunload` und `visibilitychange`; undefined ohne Fenster. */
  fenster?: Window;
  adressen?: Adressen;
  /** Regel für automatisches Speichern je Bereich; Vorgabe aus den Einstellungen. */
  autoRegel?: (bereich: Arbeitsbereich | null) => AutoSpeichernRegel;
  /** Zusammenführung je Datei statt Konfliktdialog; Vorgabe `zusammenfuehrerFuer`. */
  zusammenfuehrer?: (pfad: RelPfad) => Zusammenfuehrer | undefined;
}

/** Geltende Regel für automatisches Speichern: ohne Ort immer, sonst die des Speicherorts. */
export function geltendeRegel(bereich: Arbeitsbereich | null): AutoSpeichernRegel {
  if (ohneOrtVon(bereich)) return regelOhneOrt(einstellungen.autoSpeichern);
  return regelFuer(einstellungen.autoSpeichern, bereich ? speicherOrtVon(bereich) : undefined);
}

export class DokumentZustand {
  aktuell = $state<OffenesDokumentVoll | null>(null);
  /**
   * Der Text liegt nur im Gerät und geht raus, sobald Verbindung besteht (Ablage "zentral"). Das Dokument gilt dabei
   * als gespeichert (`zustand` 'gespeichert', `meldung` = `DOKUMENT_MELDUNGEN.wirdGesendet`); Wechseln geht ohne Verlust.
   * Lehnt der Speicher ihn danach ab, bleibt er im Gerät, und die Seite zeigt ihn beim Öffnen mit dem Grund.
   */
  wartet = $state(false);
}

/** Zustände, in denen Text noch nicht in der Datei steht (`fehler` zählt nur mit eigener Änderung). */
const UNGESICHERT = new Set<SpeicherZustand>(['ungespeichert', 'speichert', 'konflikt']);

/**
 * Ein Text, den der Kern der Ablage übergeben hat. `stand` ist der Stand der Änderungen, bei dem der Editor zuletzt
 * genau diesen Text zeigte: beim Übergeben, und wieder, wenn er danach zu ihm zurückkehrt.
 */
interface Uebergabe {
  nummer: number;
  text: string;
  stand: number;
}

export class DokumentKern implements DokumentDienstVoll {
  readonly zustand = new DokumentZustand();
  private holeText: (() => string) | null = null;
  private zeitgeber: ReturnType<typeof setTimeout> | undefined;
  /** Endet, sobald der zuletzt angestoßene Schreibvorgang seinen Text abgelegt hat; erst dann beginnt der nächste. */
  private uebergabeKette: Promise<void> = Promise.resolve();
  /** Endet, wenn alles Angestoßene samt Antworten verarbeitet ist. */
  private speichernKette: Promise<void> = Promise.resolve();
  /** Die neueste Übergabe an die Ablage, solange ihre Antwort aussteht (`speichern`). */
  private unterwegs: Uebergabe | null = null;
  /** Nummer der neuesten Übergabe. */
  private uebergaben = 0;
  /** Nummer der neuesten Übergabe, deren Antwort der Kern übernommen hat; eine ältere Antwort gilt danach nicht mehr. */
  private beantwortet = 0;
  private aenderungen = 0;
  /**
   * Der zuletzt bestätigte Text: angenommen oder vom Speicher geliefert. Basis jedes Schreibvorgangs
   * (`schreibOptionen`) und Maßstab für eigene Änderungen (`hatEigeneAenderung`).
   */
  private bestaetigt = '';
  /** Übergebene Texte, die der Speicher noch nicht angenommen hat, der älteste zuerst (`angenommen`). */
  private unbestaetigt: string[] = [];
  private fremdFassung: Fassung | undefined;
  private letzterFehler: FehlerArt | undefined;
  private readonly neuGeladen = new Set<(text: string, anlass: NeuGeladenAnlass) => void>();
  private readonly zusammengefuehrt = new Set<ZusammengefuehrtRueckruf>();
  /** Zeit der ersten Änderung seit dem letzten Schreibvorgang (für "spätestens nach"). */
  private ersteAenderung: number | undefined;
  private ausgangAbmelden: (() => void) | null = null;
  private ausgangBereich: Arbeitsbereich | null = null;
  private readonly entwurf = new Map<string, Uint8Array>();
  private readonly entwurfAdressen = new Map<string, string>();
  private readonly ab: ArbeitsbereichDienst;
  private readonly bus: EreignisBus<KernEreignisse>;
  private readonly adressen: Adressen;
  private readonly autoRegel: (bereich: Arbeitsbereich | null) => AutoSpeichernRegel;
  private readonly zusammenfuehrer: (pfad: RelPfad) => Zusammenfuehrer | undefined;

  constructor(o: DokumentOptionen) {
    this.ab = o.arbeitsbereich;
    this.bus = o.bus;
    this.adressen = o.adressen ?? { erstellen: (d) => URL.createObjectURL(d), freigeben: (a) => URL.revokeObjectURL(a) };
    this.autoRegel = o.autoRegel ?? geltendeRegel;
    this.zusammenfuehrer = o.zusammenfuehrer ?? zusammenfuehrerFuer;
    // Umbenennen und Verschieben nehmen ungespeicherte Änderungen mit (der Pfad folgt), gespeichert wird nur automatisch.
    this.bus.an('vorStrukturAenderung', () => this.sichernWennAutomatisch());
    this.bus.an('verschoben', (d) => this.nachUmzug(d.umzuege));
    this.bus.an('entfernt', (d) => this.nachEntfernen(d.pfade));
    this.bus.an('aussenGeaendert', (d) => this.dateiPruefen(d.aenderungen));
    this.bus.an('dateienGeschrieben', (d) => this.dateiPruefen(d.pfade.map((pfad) => ({ art: 'geaendert' as const, pfad }))));
    this.bus.an('bereichGeschlossen', () => this.leeren());
    if (o.fenster) this.verlassenSchuetzen(o.fenster);
  }

  // ---- Öffnen und Schließen ----

  /**
   * Erst lesen, dann wechseln: Die offene Seite bleibt stehen, bis die neue gelesen ist. Lässt sie sich nicht
   * lesen (gibt es sie nicht mehr, fehlt das Netz), ändert sich nichts, und der Fehler geht an den Aufrufer.
   */
  async oeffnen(pfad: RelPfad): Promise<Ergebnis<OffenesDokumentVoll>> {
    const bereit = await this.wechselErlaubt();
    if (!bereit.ok) return bereit;
    const bereich = this.bereich();
    if (!bereich) return schlecht('nicht_gefunden', pfad);
    const geladen = await this.laden(bereich, pfad);
    if (!geladen.ok) return geladen;
    if (this.bereich() !== bereich) return schlecht('abgebrochen', pfad);
    // Während des Lesens getippt: wieder sichern oder bleiben.
    const nochBereit = await this.wechselErlaubt();
    if (!nochBereit.ok) return nochBereit;
    this.leeren();
    this.basisSetzen(geladen.wert.doc.text, geladen.wert.bestaetigt);
    return this.setzen(bereich, geladen.wert.doc, geladen.wert.merkPfad);
  }

  /** Liest eine Seite als Dokument, ohne das offene anzufassen; `merkPfad` ist der Pfad für "Zuletzt". */
  private async laden(bereich: Arbeitsbereich, pfad: RelPfad): Promise<Ergebnis<{ doc: OffenesDokumentVoll; merkPfad: RelPfad; bestaetigt?: string }>> {
    const k = this.ab.knoten(pfad);
    if (k?.art === 'seite' && !k.datei && k.ordner && !istHandschriftOrdner(k)) {
      // Seite ohne Text: die Datei `Ordner.md` entsteht erst beim ersten Speichern einer echten Änderung.
      const doc: OffenesDokumentVoll = { pfad: kuenftigeSeite(k.ordner), titel: k.titel, text: '', zustand: 'gespeichert', nurQuelltext: false, art: 'markdown' };
      return gut({ doc, merkPfad: k.id });
    }
    const datei = k?.datei ?? pfad;
    const gelesen = await bereich.leseText(datei);
    if (!gelesen.ok) return gelesen;
    const grenze = einstellungen.quelltextAbBytes;
    const art = dokumentArt(datei);
    const doc: OffenesDokumentVoll = {
      pfad: datei,
      titel: k?.titel ?? ohneEndung(datei),
      text: gelesen.wert.text,
      fassung: gelesen.wert.fassung,
      zustand: 'gespeichert',
      // Handschrift hat ihre eigene Fläche, unabhängig von der Größe.
      nurQuelltext: art === 'text' || (art === 'markdown' && gelesen.wert.fassung.groesse > grenze),
      art,
    };
    return gut({ doc, merkPfad: datei, bestaetigt: gelesen.wert.bestaetigt });
  }

  async neu(titel?: string, art: DokumentArt = 'markdown', text = '', pfad?: RelPfad): Promise<Ergebnis<OffenesDokumentVoll>> {
    const bereit = await this.wechselVorbereiten();
    if (!bereit.ok) return bereit;
    this.zustand.aktuell = {
      pfad, titel: titel ?? KERN_TEXTE.ohneTitel, text, zustand: 'gespeichert', nurQuelltext: art === 'text', art,
    };
    this.basisSetzen(text);
    const bereich = this.bereich();
    if (bereich) this.ausgangBeobachten(bereich);
    return gut(this.zustand.aktuell);
  }

  /** Speichert (nur automatisch) und schließt; bleibt etwas ungesichert, bleibt das Dokument offen. */
  async schliessen(): Promise<void> {
    await this.sichernWennAutomatisch();
    if (this.hatUngespeichertes()) return;
    this.leeren();
  }

  verwerfen(): void {
    this.leeren();
  }

  hatUngespeichertes(): boolean {
    const doc = this.zustand.aktuell;
    if (!doc) return false;
    if (doc.pfad === undefined || doc.zustand === 'fehler') return this.nichtUebergeben(doc);
    return UNGESICHERT.has(doc.zustand);
  }

  automatisch(): boolean {
    return this.regel().an;
  }

  sichernWennAutomatisch(): Promise<void> {
    return this.regel().an ? this.jetztSpeichern() : this.speichernKette;
  }

  aenderungenVerwerfen(): void {
    const doc = this.zustand.aktuell;
    if (!doc || doc.zustand === 'konflikt' || doc.zustand === 'speichert') return;
    clearTimeout(this.zeitgeber);
    this.ersteAenderung = undefined;
    this.holeText = null;
    // Steht die Antwort auf den zuletzt übergebenen Text noch aus, gilt er, und sie entscheidet.
    const unterwegs = this.unterwegs;
    if (unterwegs) {
      unterwegs.stand = this.aenderungen;
      doc.zustand = 'speichert';
    } else if (doc.zustand === 'ungespeichert') doc.zustand = 'gespeichert';
    this.neuGeladenMelden(unterwegs?.text ?? doc.text, 'verworfen');
  }

  regelGeaendert(): void {
    const doc = this.zustand.aktuell;
    if (doc?.zustand === 'ungespeichert' && doc.pfad !== undefined) this.speichernPlanen();
    else clearTimeout(this.zeitgeber);
  }

  private regel(): AutoSpeichernRegel {
    return this.autoRegel(this.bereich());
  }

  /** Setzt das offene Dokument; `merkPfad` ist der Pfad für "Zuletzt" (bei einer Seite ohne Datei der Knoten). */
  private setzen(bereich: Arbeitsbereich, doc: OffenesDokumentVoll, merkPfad = doc.pfad): Ergebnis<OffenesDokumentVoll> {
    this.zustand.aktuell = doc;
    const offen = this.zustand.aktuell;
    this.ausgangBeobachten(bereich);
    const ausgang = ausgangVon(bereich);
    if (offen.pfad !== undefined && ausgang) {
      // Hat der Speicher den Text abgelehnt, liegt er nur im Gerät: Die Seite zeigt ihn und nennt den Grund.
      const abgelehnt = ausgang.abgelehnt(offen.pfad);
      if (abgelehnt) this.fehlgeschlagen(offen, abgelehnt);
      else if (ausgang.ausstehend(offen.pfad)) this.wartetSetzen(offen, true);
    }
    if (merkPfad) void this.bus.senden('geoeffnet', { bereich, pfad: merkPfad });
    return gut(offen);
  }

  /** Vor dem Wechsel speichern (nur automatisch); bleibt dabei etwas ungesichert, wird nicht gewechselt. */
  private async wechselErlaubt(): Promise<Ergebnis<void>> {
    await this.sichernWennAutomatisch();
    const doc = this.zustand.aktuell;
    if (doc && this.hatUngespeichertes()) return schlecht(this.grundOffen(doc), doc.pfad);
    return gut(undefined);
  }

  /** Wechsel ohne vorher zu lesen (neues Dokument): sichern wie beim Öffnen, dann das offene Dokument abgeben. */
  private async wechselVorbereiten(): Promise<Ergebnis<void>> {
    const bereit = await this.wechselErlaubt();
    if (bereit.ok) this.leeren();
    return bereit;
  }

  /** Warum ein Wechsel nicht geht: offener Konflikt, der letzte Speicherfehler oder ein Entwurf ohne Ort. */
  private grundOffen(doc: OffenesDokument): FehlerArt {
    if (doc.zustand === 'konflikt') return 'konflikt';
    if (doc.pfad === undefined) return 'abgebrochen';
    return this.letzterFehler ?? 'unbekannt';
  }

  private leeren(): void {
    clearTimeout(this.zeitgeber);
    this.ersteAenderung = undefined;
    this.unterwegs = null;
    this.letzterFehler = undefined;
    this.zustand.aktuell = null;
    this.zustand.wartet = false;
    this.ausgangAbmelden?.();
    this.ausgangAbmelden = null;
    this.ausgangBereich = null;
    this.holeText = null;
    this.basisSetzen('');
    this.fremdFassung = undefined;
    this.entwurf.clear();
    for (const adresse of this.entwurfAdressen.values()) this.adressen.freigeben(adresse);
    this.entwurfAdressen.clear();
  }

  // ---- Speichern ----

  geaendert(holeText: () => string): void {
    const doc = this.zustand.aktuell;
    if (!doc) return;
    this.holeText = holeText;
    this.aenderungen++;
    if (doc.zustand !== 'konflikt') doc.zustand = 'ungespeichert';
    clearTimeout(this.zeitgeber);
    if (doc.pfad === undefined || doc.zustand === 'konflikt') return;
    this.speichernPlanen();
  }

  /**
   * Nach der Tipp-Pause speichern, spätestens `spaetestensNachMs` nach der ersten ungespeicherten Änderung; nur, wenn
   * der Ort automatisch speichert.
   */
  private speichernPlanen(): void {
    clearTimeout(this.zeitgeber);
    const regel = this.regel();
    if (!regel.an) return;
    const jetzt = Date.now();
    this.ersteAenderung ??= jetzt;
    const rest = this.ersteAenderung + DOKUMENT_VORGABEN.spaetestensNachMs - jetzt;
    this.zeitgeber = setTimeout(() => void this.jetztSpeichern(), Math.max(0, Math.min(regel.nachMs, rest)));
  }

  /**
   * Speichert, was im Editor steht. Schreibvorgänge beginnen nacheinander, jeder aber nur, bis sein Text abgelegt ist
   *: Wartet ein Speichern auf die Antwort des Dienstes, liegt der nächste Stand trotzdem gleich im Ausgang des
   * Geräts und übersteht Neuladen, Schließen und einen Tab, den das System beendet. Die Zusage ist erfüllt, wenn alles
   * Angestoßene samt Antworten verarbeitet ist.
   */
  jetztSpeichern(): Promise<void> {
    clearTimeout(this.zeitgeber);
    let freigeben: () => void = () => undefined;
    const abgelegt = new Promise<void>((ok) => (freigeben = ok));
    const fertig = this.uebergabeKette
      .then(() => this.speichern({ abgelegt: freigeben }))
      .catch(() => undefined)
      .finally(freigeben);
    this.uebergabeKette = abgelegt;
    this.speichernKette = Promise.all([this.speichernKette, fertig]).then(() => undefined);
    return this.speichernKette;
  }

  /**
   * Ein Schreibvorgang. Geschrieben wird, was sich gegenüber dem zuletzt übergebenen Text geändert hat; die Basis ist
   * immer der zuletzt bestätigte (`schreibOptionen`). Steht die Antwort auf den vorigen noch aus, liegt er im
   * Ausgang, und der hängt den neuen Stand an dessen Eintrag, der seine Basis behält. Zustand, Meldung und Editor bestimmt
   * allein die Antwort auf die neueste Übergabe; die Antwort auf eine ältere zählt nur für die Basis und den übergebenen
   * Text (`ueberholtBeantwortet`).
   */
  private async speichern(o: { abgelegt?: () => void; zusammenfuehren?: boolean } = {}): Promise<void> {
    const doc = this.zustand.aktuell;
    const bereich = this.bereich();
    if (!doc || !bereich || doc.pfad === undefined || doc.zustand === 'konflikt') return;
    const vorige = this.unterwegs;
    const uebergeben = vorige?.text ?? doc.text;
    const text = this.holeText ? this.holeText() : uebergeben;
    this.ersteAenderung = undefined;
    if (vorige && text === uebergeben) {
      // Der Editor zeigt wieder, was unterwegs ist: dessen Antwort entscheidet.
      vorige.stand = this.aenderungen;
      doc.zustand = 'speichert';
      return;
    }
    if (text === uebergeben) {
      // Nur echte Änderungen schreiben. Eine außerhalb gelöschte Datei (ohne Fassung) bleibt gelöscht, bis getippt wird;
      // ein Text, den der Speicher abgelehnt hat, bleibt mit seinem Grund stehen, bis er sich ändert.
      const abgelehnt = !!ausgangVon(bereich)?.abgelehnt(doc.pfad);
      if ((doc.fassung || doc.zustand !== 'fehler') && !abgelehnt) this.unveraendert(doc);
      return;
    }
    const uebergabe: Uebergabe = { nummer: ++this.uebergaben, text, stand: this.aenderungen };
    const pfad = doc.pfad;
    this.unterwegs = uebergabe;
    doc.zustand = 'speichert';
    this.unbestaetigt.push(text);
    let r: Ergebnis<Fassung & Partial<Zusammengefuehrt>>;
    try {
      r = await bereich.schreibeText(pfad, text, { ...this.schreibOptionen(bereich, doc), abgelegt: o.abgelegt });
    } finally {
      if (this.unterwegs === uebergabe) this.unterwegs = null;
    }
    if (uebergabe.nummer !== this.uebergaben) return this.ueberholtBeantwortet(doc, pfad, uebergabe, r);
    const stand = uebergabe.stand;
    if (r.ok) {
      this.beantwortet = uebergabe.nummer;
      const gilt = r.wert.text ?? text;
      if (!r.wert.wartet) this.angenommen(text);
      if (gilt === text) this.gesichert(doc, text, r.wert, stand);
      else this.zusammenGesichert(doc, gilt, text, r.wert, stand);
      this.wartetSetzen(doc, !!ausgangVon(bereich)?.ausstehend(pfad));
      await this.bus.senden('gespeichert', { pfad, text: gilt, fassung: r.wert });
      return;
    }
    if (!fuehrtZusammen(bereich) && (r.fehler.art === 'konflikt' || r.fehler.art === 'existiert_schon')) {
      await this.konfliktFeststellen(bereich, doc, text, stand, o.zusammenfuehren ?? true);
      return;
    }
    this.fehlgeschlagen(doc, r.fehler);
  }

  /**
   * Antwort auf eine Übergabe, hinter der schon Neueres übergeben ist. Hat der Speicher den Text angenommen,
   * wird er die Basis (`angenommen`), wie im Ausgang, der die Basis des neueren Stands nach ihr anhebt; so erscheint
   * nichts Angenommenes beim Zusammenführen ein zweites Mal. Eine Ablehnung ändert nichts. Kam die Antwort auf Neueres
   * schon, bleibt auch der übergebene Text, wie er ist.
   */
  private async ueberholtBeantwortet(doc: OffenesDokument, pfad: RelPfad, uebergabe: Uebergabe, r: Ergebnis<Fassung & Partial<Zusammengefuehrt>>): Promise<void> {
    if (!r.ok) return;
    if (!r.wert.wartet) this.angenommen(uebergabe.text);
    if (uebergabe.nummer < this.beantwortet) return;
    this.beantwortet = uebergabe.nummer;
    doc.text = uebergabe.text;
    doc.fassung = r.wert;
    await this.bus.senden('gespeichert', { pfad, text: r.wert.text ?? uebergabe.text, fassung: r.wert });
  }

  /**
   * Statt eines Konflikts: Lässt sich die Datei verlustfrei zusammenführen, gilt die Datei (`fremd`) als neue Basis und
   * der zusammengeführte Stand als eigene Änderung; die Fläche zeigt ihn sofort. Liefert, ob zusammengeführt wurde.
   */
  private zusammenfuehren(doc: OffenesDokumentVoll, fremd: string, fassung: Fassung): boolean {
    const fuehrer = doc.pfad === undefined ? undefined : this.zusammenfuehrer(doc.pfad);
    if (!fuehrer) return false;
    const eigen = this.holeText ? this.holeText() : doc.text;
    const zusammen = fuehrer(this.bestaetigt, eigen, fremd);
    if (zusammen === null) return false;
    this.gesichert(doc, fremd, fassung, this.aenderungen);
    this.basisSetzen(fremd);
    this.neuGeladenMelden(zusammen);
    if (zusammen !== fremd) this.geaendert(() => zusammen);
    return true;
  }

  /**
   * Basis jedes Schreibvorgangs, die einzige Stelle, die sie nennt: immer der zuletzt bestätigte Text.
   * Zusammenführende Ablagen legen eine fehlende Datei ohne `neu` an (nie Konflikt).
   */
  private schreibOptionen(bereich: Arbeitsbereich, doc: OffenesDokument): SchreibOptionen {
    if (doc.fassung) return { erwartet: doc.fassung, basisText: this.bestaetigt };
    return fuehrtZusammen(bereich) ? { basisText: this.bestaetigt } : { neu: true };
  }

  /**
   * Der Speicher hat einen Text geliefert (gelesen, zusammengeführt übernommen): Er ist die Basis. Liegt der Text nur im
   * Gerät, nennt `bestaetigt` den angenommenen, auf dem er beruht, und er selbst wartet auf seine Annahme.
   */
  private basisSetzen(text: string, bestaetigt = text): void {
    this.bestaetigt = bestaetigt;
    this.unbestaetigt = bestaetigt === text ? [] : [text];
  }

  /**
   * Der Speicher hat einen übergebenen Text angenommen (direkt oder im Hintergrund): Er wird die Basis, und alles davor
   * Übergebene ist erledigt. Liefert false, wenn das Dokument den Text nicht übergeben hat; dann bleibt die
   * Basis. Eine Ablehnung ruft das nie.
   */
  private angenommen(text: string): boolean {
    const i = this.unbestaetigt.lastIndexOf(text);
    if (i < 0) return false;
    this.bestaetigt = text;
    this.unbestaetigt = this.unbestaetigt.slice(i + 1);
    return true;
  }

  /**
   * Die Ablage hat zusammengeführt. Steht im Editor noch der gesendete Text, gilt der neue Text sofort (Rückruf an den
   * Editor). Wurde seitdem getippt, bleibt der gesendete Text die Basis: Der nächste Schreibvorgang führt die neuen
   * Eingaben mit dem geltenden Stand zusammen, ohne etwas zu verlieren.
   */
  private zusammenGesichert(doc: OffenesDokument, gilt: string, gesendet: string, fassung: Fassung, stand: number): void {
    const imEditor = this.holeText ? this.holeText() : gesendet;
    if (this.aenderungen === stand && imEditor === gesendet) {
      this.gesichert(doc, gilt, fassung, stand);
      this.basisSetzen(gilt);
      this.holeText = null;
      this.zusammengefuehrtMelden(gilt, gesendet);
      return;
    }
    this.gesichert(doc, gesendet, fassung, stand);
    doc.zustand = 'ungespeichert';
    this.speichernPlanen();
  }

  private zusammengefuehrtMelden(text: string, gesendet: string): void {
    if (this.zusammengefuehrt.size === 0) return this.neuGeladenMelden(text);
    for (const r of this.zusammengefuehrt) r(text, gesendet);
  }

  beiZusammengefuehrt(rueckruf: ZusammengefuehrtRueckruf): () => void {
    this.zusammengefuehrt.add(rueckruf);
    return () => this.zusammengefuehrt.delete(rueckruf);
  }

  // ---- Ausgang der Ablage "zentral" ----

  private ausgangBeobachten(bereich: Arbeitsbereich): void {
    if (this.ausgangBereich === bereich) return;
    this.ausgangAbmelden?.();
    this.ausgangAbmelden = null;
    this.ausgangBereich = bereich;
    const ausgang = ausgangVon(bereich);
    if (ausgang) this.ausgangAbmelden = ausgang.beiAusgang((m) => this.ausgangGemeldet(ausgang, m));
  }

  private ausgangGemeldet(ausgang: AusgangsAnzeige, m: AusgangsMeldung): void {
    const doc = this.zustand.aktuell;
    if (!doc?.pfad) return;
    if (doc.pfad !== m.pfad) {
      // Angenommen an einem anderen Pfad (vor dem Umbenennen, an der Quelle einer Kopie, die noch ausstand): Nennt der
      // Ausgang dieses Dokument als Ziel, steigt die Basis, wenn es den Text übergeben oder gelesen hat; alles andere gilt
      // dem neuen Ort.
      if (m.art === 'gesendet' && m.gesendet !== undefined && m.ziele?.includes(doc.pfad)) this.angenommen(m.gesendet);
      return;
    }
    if (m.art === 'fehler' && this.zustand.wartet) {
      // Im Hintergrund endgültig abgewiesen: Der Text steht noch im Editor und im Gerät, der nächste Schreibvorgang
      // versucht es neu.
      this.wartetSetzen(doc, false);
      doc.zustand = 'fehler';
      this.letzterFehler = m.fehler.art;
      doc.meldung = DOKUMENT_MELDUNGEN.speichernFehlgeschlagen(ablageFehlerMeldung(m.fehler));
      return;
    }
    if (m.art === 'gesendet' && m.gesendet !== undefined && this.angenommen(m.gesendet)) this.imHintergrundGesendet(doc, m);
    this.wartetSetzen(doc, ausgang.ausstehend(m.pfad));
  }

  /**
   * Ein Schreibvorgang aus dem Ausgang ging im Hintergrund raus (etwa nach dem Wiederverbinden). Hat der Dienst dabei
   * zusammengeführt und beruht das Dokument noch auf dem gesendeten Text, gilt das wie beim Schreiben im Vordergrund:
   * unveränderter Editor bekommt den Text über `beiZusammengefuehrt`, sonst führt der nächste Schreibvorgang zusammen.
   * Läuft gerade ein Schreibvorgang des Dokuments, übernimmt dessen Antwort. Die Annahme hat die Basis schon angehoben
   * (`angenommen`).
   */
  private imHintergrundGesendet(doc: OffenesDokument, m: Extract<AusgangsMeldung, { art: 'gesendet' }>): void {
    if (!m.gilt || m.gesendet === undefined || doc.zustand === 'speichert' || doc.text !== m.gesendet) return;
    if (m.gilt.text === m.gesendet) return;
    const imEditor = this.holeText ? this.holeText() : doc.text;
    if (imEditor !== m.gesendet) {
      doc.fassung = m.gilt.fassung;
      return;
    }
    this.gesichert(doc, m.gilt.text, m.gilt.fassung, this.aenderungen);
    this.basisSetzen(m.gilt.text);
    this.holeText = null;
    this.zusammengefuehrtMelden(m.gilt.text, m.gesendet);
  }

  private wartetSetzen(doc: OffenesDokument, wartet: boolean): void {
    this.zustand.wartet = wartet;
    if (wartet) doc.meldung = DOKUMENT_MELDUNGEN.wirdGesendet;
    else if (doc.meldung === DOKUMENT_MELDUNGEN.wirdGesendet) doc.meldung = undefined;
  }

  private unveraendert(doc: OffenesDokument): void {
    doc.zustand = 'gespeichert';
    doc.meldung = this.zustand.wartet ? DOKUMENT_MELDUNGEN.wirdGesendet : undefined;
    this.letzterFehler = undefined;
  }

  private gesichert(doc: OffenesDokument, text: string, fassung: Fassung, stand: number): void {
    doc.text = text;
    doc.fassung = fassung;
    doc.meldung = undefined;
    doc.fremdText = undefined;
    this.fremdFassung = undefined;
    this.letzterFehler = undefined;
    doc.zustand = this.aenderungen === stand ? 'gespeichert' : 'ungespeichert';
  }

  private fehlgeschlagen(doc: OffenesDokument, fehler: FehlerArt | AblageFehler): void {
    const f = typeof fehler === 'string' ? { art: fehler } : fehler;
    this.letzterFehler = f.art;
    this.zustand.wartet = false;
    doc.zustand = 'fehler';
    doc.meldung = DOKUMENT_MELDUNGEN.speichernFehlgeschlagen(ablageFehlerMeldung(f));
  }

  /**
   * Die Fassung der Datei weicht ab. Steht dort der eigene Text, ist nichts zu tun; steht dort noch der zuletzt
   * gelesene Text (nur die Fassung ist neu, etwa nach Verschieben durch Kopieren), wird einmal neu geschrieben.
   * Sonst wurde die Datei außerhalb geändert und die Wahl erscheint.
   */
  private async konfliktFeststellen(bereich: Arbeitsbereich, doc: OffenesDokumentVoll, text: string, stand: number, nochmal = true): Promise<void> {
    const pfad = doc.pfad as RelPfad;
    const fremd = await bereich.leseText(pfad);
    if (!fremd.ok) {
      if (fremd.fehler.art !== 'nicht_gefunden') return this.fehlgeschlagen(doc, fremd.fehler.art);
      this.aussenEntfernt(doc);
      return;
    }
    if (fremd.wert.text === text) {
      this.gesichert(doc, text, fremd.wert.fassung, stand);
      this.basisSetzen(text);
      return;
    }
    if (nochmal && fremd.wert.text === doc.text) {
      const r = await bereich.schreibeText(pfad, text, { erwartet: fremd.wert.fassung });
      if (r.ok) {
        this.gesichert(doc, text, r.wert, stand);
        this.basisSetzen(text);
        await this.bus.senden('gespeichert', { pfad, text, fassung: r.wert });
        return;
      }
      if (r.fehler.art !== 'konflikt') return this.fehlgeschlagen(doc, r.fehler.art);
      return this.konfliktFeststellen(bereich, doc, text, stand, false);
    }
    // Beim Speichern zusammengeführt: gleich schreiben (einmal; ändert sich die Datei wieder, erscheint der Dialog).
    if (nochmal && this.zusammenfuehren(doc, fremd.wert.text, fremd.wert.fassung)) return this.speichern({ zusammenfuehren: false });
    clearTimeout(this.zeitgeber);
    doc.zustand = 'konflikt';
    doc.fremdText = fremd.wert.text;
    doc.meldung = fehlerMeldung('konflikt');
    this.fremdFassung = fremd.wert.fassung;
  }

  async konfliktLoesen(wahl: 'meine' | 'datei'): Promise<void> {
    const doc = this.zustand.aktuell;
    const bereich = this.bereich();
    if (!doc || !bereich || doc.zustand !== 'konflikt' || doc.pfad === undefined) return;
    if (wahl === 'datei') {
      const text = doc.fremdText ?? doc.text;
      this.gesichert(doc, text, this.fremdFassung ?? (doc.fassung as Fassung), this.aenderungen);
      this.basisSetzen(text);
      this.neuGeladenMelden(text);
      return;
    }
    const text = this.holeText ? this.holeText() : doc.text;
    const stand = this.aenderungen;
    const pfad = doc.pfad;
    doc.zustand = 'speichert';
    const r = await bereich.schreibeText(pfad, text, this.fremdFassung ? { erwartet: this.fremdFassung } : undefined);
    if (r.ok) {
      this.gesichert(doc, text, r.wert, stand);
      this.basisSetzen(text);
      await this.bus.senden('gespeichert', { pfad, text, fassung: r.wert });
      return;
    }
    if (r.fehler.art === 'konflikt') return this.konfliktFeststellen(bereich, doc, text, stand);
    this.fehlgeschlagen(doc, r.fehler.art);
  }

  async speichernUnter(zielOrdner: string | null, titel: string): Promise<Ergebnis<RelPfad>> {
    const doc = this.zustand.aktuell;
    const bereich = this.bereich();
    if (!doc || !bereich) return schlecht('nicht_gefunden');
    const angelegt = await this.ab.seiteAnlegen(zielOrdner, titel, '');
    if (!angelegt.ok) return angelegt;
    const pfad = angelegt.wert;
    const roh = this.holeText ? this.holeText() : doc.text;
    const text = doc.pfad === undefined ? await this.entwurfUebernehmen(bereich, roh, pfad) : roh;
    const r = await bereich.schreibeText(pfad, text, { basisText: '' });
    if (!r.ok) return r;
    clearTimeout(this.zeitgeber);
    const gilt = r.wert.text ?? text;
    doc.pfad = pfad;
    doc.titel = this.ab.knoten(pfad)?.titel ?? ohneEndung(dateiName(pfad));
    this.gesichert(doc, gilt, r.wert, this.aenderungen);
    this.basisSetzen(gilt, r.wert.wartet ? '' : gilt);
    this.ausgangBeobachten(bereich);
    this.wartetSetzen(doc, !!ausgangVon(bereich)?.ausstehend(pfad));
    await this.bus.senden('gespeichert', { pfad, text: gilt, fassung: r.wert });
    void this.bus.senden('geoeffnet', { bereich, pfad });
    if (gilt !== roh) this.neuGeladenMelden(gilt);
    return gut(pfad);
  }

  async inBereichSichern(ziel: Arbeitsbereich, pfad: RelPfad): Promise<Ergebnis<Fassung>> {
    const doc = this.zustand.aktuell;
    if (!doc) return schlecht('nicht_gefunden');
    const roh = this.holeText ? this.holeText() : doc.text;
    const text = doc.pfad === undefined && ziel.faehigkeiten.ordner ? await this.entwurfUebernehmen(ziel, roh, pfad) : roh;
    return ziel.schreibeText(pfad, text, neueSeiteIn(ziel, pfad, doc.art));
  }

  /** Schreibt Anhänge des Entwurfs neben die neue Seite und passt ihre Verweise im Text an. */
  private async entwurfUebernehmen(bereich: Arbeitsbereich, text: string, seite: RelPfad): Promise<string> {
    if (this.entwurf.size === 0) return text;
    const zielOrdner = anhangOrdnerVon(einstellungen.anhangOrdner, seite);
    const belegt = await this.namenIn(bereich, zielOrdner);
    const neuerVerweis = new Map<string, string>();
    for (const [verweis, daten] of this.entwurf) {
      const name = eindeutigerName(ohneEndung(verweis), endungVon(verweis), belegt, '-', 1);
      belegt.add(name.toLowerCase());
      const ziel = verbinden(zielOrdner, name);
      const r = await bereich.schreibeBinaer(ziel, daten, { neu: true });
      if (r.ok) neuerVerweis.set(verweis, pfadKodieren(relativerPfad(seite, ziel)));
    }
    this.entwurf.clear();
    return verweiseErsetzen(text, neuerVerweis);
  }

  // ---- Änderungen von außen und vom Kern ----

  beiNeuGeladen(rueckruf: (text: string, anlass: NeuGeladenAnlass) => void): () => void {
    this.neuGeladen.add(rueckruf);
    return () => this.neuGeladen.delete(rueckruf);
  }

  private neuGeladenMelden(text: string, anlass: NeuGeladenAnlass = 'aussen'): void {
    for (const r of this.neuGeladen) r(text, anlass);
  }

  private async dateiPruefen(aenderungen: { art: string; pfad: RelPfad }[]): Promise<void> {
    const doc = this.zustand.aktuell;
    const bereich = this.bereich();
    if (!doc?.pfad || !bereich) return;
    const pfad = doc.pfad;
    const betroffen = aenderungen.filter((a) => a.art === 'unklar' ? liegtIn(pfad, a.pfad) : a.pfad === pfad);
    if (betroffen.length === 0) return;
    await this.speichernKette;
    const gelesen = await bereich.leseText(pfad);
    if (this.zustand.aktuell !== doc) return;
    if (!gelesen.ok) {
      if (gelesen.fehler.art === 'nicht_gefunden' && doc.fassung) this.aussenEntfernt(doc);
      return;
    }
    const { text, fassung, bestaetigt } = gelesen.wert;
    if (doc.fassung && doc.fassung.geaendert === fassung.geaendert && doc.fassung.groesse === fassung.groesse) return;
    if (text === doc.text) {
      doc.fassung = fassung;
      if (bestaetigt === undefined) this.basisSetzen(text);
      return;
    }
    // Steht dort schon, was der Editor zeigt, ist nichts fremd: nichts zu übernehmen und nichts noch einmal zu senden.
    // So liest sich etwa ein Text, den der Speicher abgelehnt hat und den das Gerät hält.
    if (this.holeText?.() === text) return;
    if (doc.zustand !== 'konflikt' && doc.zustand !== 'speichert' && !this.hatEigeneAenderung(doc)) {
      this.gesichert(doc, text, fassung, this.aenderungen);
      this.basisSetzen(text, bestaetigt);
      this.neuGeladenMelden(text);
      return;
    }
    if (fuehrtZusammen(bereich)) {
      // Eigene Änderungen und solche eines anderen Geräts: der nächste Schreibvorgang führt beim Dienst zusammen.
      void this.sichernWennAutomatisch();
      return;
    }
    if (doc.zustand !== 'speichert' && this.zusammenfuehren(doc, text, fassung)) return;
    clearTimeout(this.zeitgeber);
    doc.zustand = 'konflikt';
    doc.fremdText = text;
    doc.meldung = fehlerMeldung('konflikt');
    this.fremdFassung = fassung;
  }

  private aussenEntfernt(doc: OffenesDokument): void {
    doc.fassung = undefined;
    doc.zustand = 'fehler';
    doc.meldung = DOKUMENT_MELDUNGEN.aussenEntfernt;
    this.letzterFehler = 'nicht_gefunden';
  }

  /**
   * Zeigt der Editor etwas, das der Speicher nicht bestätigt hat? Auch ein übergebener Text, der nur im Gerät
   * liegt oder abgelehnt wurde, zählt; über ihn lädt das Dokument nie still einen anderen Stand.
   */
  private hatEigeneAenderung(doc: OffenesDokument): boolean {
    return (this.holeText ? this.holeText() : doc.text) !== this.bestaetigt;
  }

  /** Steht im Editor etwas, das noch nicht übergeben ist (also auch nicht im Gerät liegt)? */
  private nichtUebergeben(doc: OffenesDokument): boolean {
    return this.holeText !== null && this.holeText() !== doc.text;
  }

  private nachUmzug(umzuege: Umzug[]): void {
    const doc = this.zustand.aktuell;
    if (!doc?.pfad) return;
    const neu = pfadNachHandlung(doc.pfad, umzuege);
    if (neu === null) return;
    doc.pfad = neu;
    doc.titel = this.ab.knoten(neu)?.titel ?? ohneEndung(dateiName(neu));
  }

  private nachEntfernen(pfade: RelPfad[]): void {
    const doc = this.zustand.aktuell;
    if (doc?.pfad && pfade.some((p) => vonPfadBetroffen(doc.pfad as RelPfad, p))) this.leeren();
  }

  // ---- Anhänge ----

  anhaengeMoeglich(): boolean {
    const bereich = this.bereich();
    return this.zustand.aktuell !== null && bereich !== null && bereich.faehigkeiten.ordner && bereich.faehigkeiten.schreiben;
  }

  async anhangSpeichern(datei: File, optionen: AnhangOptionen = {}): Promise<Ergebnis<AbgelegterAnhang>> {
    const doc = this.zustand.aktuell;
    const bereich = this.bereich();
    if (!doc || !bereich) return schlecht('nicht_gefunden');
    const daten = new Uint8Array(await datei.arrayBuffer());
    const stammName = ohneEndung(datei.name) || KERN_TEXTE.ohneTitel;
    const ext = endungVon(datei.name);
    if (doc.pfad === undefined) {
      // Ein Einzeldokument (Bereich ohne Ordner) hat keinen Platz für Anhänge, auch nicht nach "Speichern unter".
      if (!bereich.faehigkeiten.ordner) return schlecht('keine_berechtigung');
      const gleich = optionen.gleichenInhaltNutzen ? [...this.entwurf].find(([, d]) => gleicheDaten(d, daten)) : undefined;
      if (gleich) return gut({ verweis: pfadKodieren(gleich[0]), schonDa: true });
      const ordner = anhangOrdnerVon(einstellungen.anhangOrdner, `${DOKUMENT_VORGABEN.entwurfSeite}.md`);
      const name = eindeutigerName(stammName, ext, [...this.entwurf.keys()].map(dateiName), '-', 1);
      const verweis = verbinden(ordner, name);
      this.entwurf.set(verweis, daten);
      return gut({ verweis: pfadKodieren(verweis), schonDa: false });
    }
    const ordner = anhangOrdnerVon(einstellungen.anhangOrdner, doc.pfad);
    const vorhanden = await this.dateienIn(bereich, ordner);
    if (optionen.gleichenInhaltNutzen) {
      const gleich = await gleicheDatei(bereich, vorhanden, daten, namensFamilie(stammName, ext));
      if (gleich) return gut({ verweis: pfadKodieren(relativerPfad(doc.pfad, gleich)), schonDa: true });
    }
    const name = eindeutigerName(stammName, ext, vorhanden.map((e) => e.name), '-', 1);
    const ziel = verbinden(ordner, name);
    const r = await bereich.schreibeBinaer(ziel, daten, { neu: true });
    if (!r.ok) return r;
    return gut({ verweis: pfadKodieren(relativerPfad(doc.pfad, ziel)), schonDa: false });
  }

  async anhangSchreiben(verweis: string, daten: Uint8Array | string): Promise<Ergebnis<void>> {
    const bytes = typeof daten === 'string' ? new TextEncoder().encode(daten) : daten;
    const ziel = this.verweisAufloesen(verweis);
    if (ziel === 'entwurf') {
      this.entwurf.set(entwurfSchluessel(verweis), bytes);
      this.entwurfAdresseFreigeben(entwurfSchluessel(verweis));
      return gut(undefined);
    }
    const bereich = this.bereich();
    if (!ziel || !bereich) return schlecht('nicht_gefunden');
    const r = await bereich.schreibeBinaer(ziel, bytes);
    return r.ok ? gut(undefined) : r;
  }

  async anhangLesen(verweis: string): Promise<Uint8Array | null> {
    const ziel = this.verweisAufloesen(verweis);
    if (ziel === 'entwurf') return this.entwurf.get(entwurfSchluessel(verweis)) ?? null;
    const bereich = this.bereich();
    if (!ziel || !bereich) return null;
    const r = await bereich.leseBinaer(ziel);
    return r.ok ? r.wert.daten : null;
  }

  async anzeigeUrl(verweis: string): Promise<string | null> {
    // Adressen von außen nur aus dem Netz oder als Data-Adresse eines Mediums, nie `javascript:`.
    if (istExtern(verweis) && !verweis.startsWith('#')) return quelleErlaubt(verweis) ? verweis : null;
    const ziel = this.verweisAufloesen(verweis);
    if (ziel === 'entwurf') {
      const schluessel = entwurfSchluessel(verweis);
      const daten = this.entwurf.get(schluessel);
      if (!daten) return null;
      let adresse = this.entwurfAdressen.get(schluessel);
      if (!adresse) {
        adresse = this.adressen.erstellen(new Blob([daten as Uint8Array<ArrayBuffer>]));
        this.entwurfAdressen.set(schluessel, adresse);
      }
      return adresse;
    }
    const bereich = this.bereich();
    if (!ziel || !bereich) return null;
    const r = await bereich.anzeigeUrl(ziel);
    return r.ok ? r.wert : null;
  }

  /** Pfad im Arbeitsbereich, "entwurf" für Anhänge eines Dokuments ohne Ort, null für Unauflösbares. */
  private verweisAufloesen(verweis: string): RelPfad | 'entwurf' | null {
    const doc = this.zustand.aktuell;
    if (!doc) return null;
    if (doc.pfad === undefined) return this.entwurf.has(entwurfSchluessel(verweis)) ? 'entwurf' : null;
    return zielAufloesen(doc.pfad, verweis)?.pfad ?? null;
  }

  private entwurfAdresseFreigeben(schluessel: string): void {
    const adresse = this.entwurfAdressen.get(schluessel);
    if (!adresse) return;
    this.adressen.freigeben(adresse);
    this.entwurfAdressen.delete(schluessel);
  }

  // ---- Hilfen ----

  private bereich(): Arbeitsbereich | null {
    return this.ab.zustand.bereich;
  }

  private async namenIn(bereich: Arbeitsbereich, ordner: RelPfad): Promise<Set<string>> {
    return new Set((await this.dateienIn(bereich, ordner)).map((e) => e.name.toLowerCase()));
  }

  /** Einträge eines Ordners; ein fehlender Ordner ist leer. */
  private async dateienIn(bereich: Arbeitsbereich, ordner: RelPfad): Promise<Eintrag[]> {
    const r = await bereich.auflisten(ordner);
    return r.ok ? r.wert : [];
  }

  private verlassenSchuetzen(fenster: Window): void {
    // Mehr als diesen Hinweis des Browsers erlaubt das Schließen eines Tabs nicht; ein eigener Dialog geht hier nie.
    fenster.addEventListener('beforeunload', (e) => {
      if (!this.hatUngespeichertes()) return;
      void this.sichernWennAutomatisch();
      e.preventDefault();
      e.returnValue = DOKUMENT_MELDUNGEN.ungespeichertVerlassen;
    });
    fenster.document?.addEventListener('visibilitychange', () => {
      if (fenster.document.visibilityState === 'hidden' && this.hatUngespeichertes()) void this.sichernWennAutomatisch();
    });
  }
}

function endungVon(name: string): string {
  const e = endung(name);
  return e ? dateiName(name).slice(-e.length) : '';
}

function gleicheDaten(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

/** Erkennt die Namen, die `eindeutigerName` mit "-" und Zählung ab 1 aus Stamm und Endung bildet. */
function namensFamilie(stamm: string, endungMitPunkt: string): (name: string) => boolean {
  const maskiert = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const muster = new RegExp(`^${maskiert(stamm)}(?:-\\d+)?${maskiert(endungMitPunkt)}$`, 'iu');
  return (name) => muster.test(name);
}

/**
 * Die Datei mit demselben Inhalt unter den Einträgen eines Ordners, falls es sie gibt. Gelesen werden nur Dateien
 * gleicher Größe; ohne bekannte Größe nur die aus der Namensfamilie, damit nie ein ganzer Ordner geladen wird.
 */
async function gleicheDatei(bereich: Arbeitsbereich, eintraege: Eintrag[], daten: Uint8Array, familie: (name: string) => boolean): Promise<RelPfad | null> {
  const kandidaten = eintraege.filter((e) => e.art === 'datei' && (e.fassung ? e.fassung.groesse === daten.length : familie(e.name)));
  for (const e of kandidaten) {
    const r = await bereich.leseBinaer(e.pfad);
    if (r.ok && gleicheDaten(r.wert.daten, daten)) return e.pfad;
  }
  return null;
}

function entwurfSchluessel(verweis: string): string {
  try {
    return decodeURIComponent(verweis);
  } catch {
    return verweis;
  }
}

/** Ersetzt Linkziele, die genau einem alten Verweis entsprechen; sonst bleibt der Text unverändert. */
function verweiseErsetzen(text: string, neu: Map<string, string>): string {
  if (neu.size === 0) return text;
  let ergebnis = text;
  for (const fund of findeLinks(text).reverse()) {
    const ziel = neu.get(entwurfSchluessel(fund.ziel.replace(/^<|>$/g, '')));
    if (ziel !== undefined) ergebnis = ergebnis.slice(0, fund.start) + ziel + ergebnis.slice(fund.ende);
  }
  return ergebnis;
}

export const dokumente: DokumentDienstVoll = new DokumentKern({
  arbeitsbereich: geteilterArbeitsbereich,
  bus: geteilteEreignisse,
  fenster: typeof window === 'undefined' ? undefined : window,
});

/** Ablagen mit Ausgang führen beim Schreiben zusammen (zentral) und zeigen nie einen Konflikt. */
function fuehrtZusammen(bereich: Arbeitsbereich): boolean {
  return ausgangVon(bereich) !== null;
}

/**
 * Schreiben in einen anderen Bereich: In einem ganzen Bereich entsteht an einem freien Pfad eine neue Seite.
 * Sie beginnt ohne den Spiegel einer früheren (Kommentare); eine einzelne Datei hat keinen.
 */
function neueSeiteIn(ziel: Arbeitsbereich, pfad: RelPfad, art: DokumentArt): SchreibOptionen | undefined {
  if (ziel.einzeldatei !== undefined) return undefined;
  return { neu: true, vorgang: neuerVorgang(art === 'handschrift' ? 'notiz' : 'seite', ohneEndung(dateiName(pfad))) };
}
