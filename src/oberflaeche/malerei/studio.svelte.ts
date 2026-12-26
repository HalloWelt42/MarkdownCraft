/**
 * Zustand und Handlungen der Malfläche: verbindet Malkern, Verlauf, Eingabe und Sicherung. Was auf dem
 * Schirm steht, zeigen die Komponenten; was eine Taste tut, steht in `befehle.ts`.
 */
import { untrack } from 'svelte';
import type { AblageFehler, Arbeitsbereich, RelPfad } from '../../ablage/schnittstelle';
import { formErkennen } from '../../handschrift/formen/erkennen';
import { nachfuehren } from '../../handschrift/formen/bearbeiten';
import { umrissPunkte } from '../../handschrift/formen/geometrie';
import { formAus, type Form } from '../../handschrift/formen/modell';
import { einstellungen } from '../../kern/einstellungen.svelte';
import { istLeer, maskenUmfang, umfang, umgekehrt, verknuepfen, versetzt, weicheKante, type AuswahlWeise, type Umfang } from '../../malerei/auswahl';
import type { Beruehrung, Bewegung, Empfaenger } from '../../malerei/eingabe/gesten';
import { hexNormal } from '../../malerei/farbe/umrechnen';
import { fluchtAbbilden, fluchtBegrenzt, fluchtMit, fluchtNeu, fluchtOrte, raumGeraden, type Flucht } from '../../malerei/flucht';
import { durch, geradeZumStrich, HILFSLINIEN_MAX, hilfslinieAbbilden, hilfslinieFrei, rastend, type Hilfslinie } from '../../malerei/hilfslinien';
import { rasterPunkt } from '../../malerei/konstruktion/einrasten';
import { flaecheFinden, maskeWeiten } from '../../malerei/fuellen';
import { aufEbene, ausGruppe, blockTauschen, gruppeNeu, gruppenSammeln, gruppeVon, inGruppe, istSichtbar, type Gruppe } from '../../malerei/gruppen';
import { spitzeAus } from '../../malerei/pinsel/spitze';
import { ansichtMatrix, anwenden, Maler, umkehren, type Ansicht, type EbenenLage, type FilterWahl } from '../../malerei/gl/maler';
import { AuswahlSchritt, einfacherSchritt, EbenenSchritt, gemeinsamerSchritt, Verlauf, type Schritt } from '../../malerei/gl/verlauf';
import { abbilden, alsMatrix, fusspunkt, verschiebung, type Abbildung, type Gerade } from '../../malerei/konstruktion/geometrie';
import { kopien, type Objekt } from '../../malerei/konstruktion/modell';
import { malen } from '../../malerei/konstruktion/zeichnen';
import { angabenWenden, bildNeu, ebeneNeu, flaechen, flaechenVon, maskeNeu, type Bild, type Ebene } from '../../malerei/modell';
import { kachelAus, musterMaske, MUSTER_GRENZEN } from '../../malerei/muster';
import { VORLAGE_ANSICHT, type Vorlage } from '../../malerei/format/vorlage';
import { pinselFinden } from '../../malerei/pinsel/katalog';
import { hatFarbe, istNass, pinselAus, type Pinsel } from '../../malerei/pinsel/modell';
import { StrichRechner, strichRechnen, type MalPunkt, type StrichWahl } from '../../malerei/pinsel/strich';
import { faeden, FELDER as SYMMETRIE_FELDER, stempelWandeln, type Faden, type Symmetrie } from '../../malerei/symmetrie';
import { eckenMatrix, eckenVon, eckenZiehen, lageMatrix, lageVon, ziehen, type Griff, type Lage, type Ecken } from '../../malerei/verwandeln';
import { hoechstEbenen, MALEREI } from '../../malerei/vorgaben';
import { PLATZ_AUTO, rolleVon, type FeldId, type GestenZiel, type MalereiWahl, type PinselRolle, type PinselStand } from '../../malerei/wahl';
import { neuerStart } from '../../malerei/zufall';
import { M } from '../../texte/malerei';
import { fehlerText } from '../logik/fehler';
import { melden } from '../zustand/meldungen.svelte';
import { Konstruktion } from './konstruktion.svelte';
import { Messen } from './messen.svelte';
import { Mittel } from './mittel';
import { laengeText } from './namen';
import { alsFlaeche, Sicherung } from './sicherung';
import { Vorlagen } from './vorlagen.svelte';

export const FUELL_ARTEN = ['flaeche', 'linear', 'radial'] as const;
export type FuellArt = (typeof FUELL_ARTEN)[number];
export type Werkzeug = PinselRolle | 'fuellen' | 'pipette' | 'auswahl' | 'verschieben' | 'hand' | 'konstruktion' | 'messen';
export const istPinselWerkzeug = (w: Werkzeug): w is PinselRolle => w === 'pinsel' || w === 'wischen' || w === 'radieren';

export const RASTER = ['aus', 'quadrat', 'drittel', 'iso', 'flucht'] as const;
export type RasterArt = (typeof RASTER)[number];

export interface Ort {
  x: number;
  y: number;
}
/** Zeiger samt Druck und Stellung des Stifts. */
export interface MalZeiger extends Beruehrung {
  druck: number;
  neigung: number;
  azimut: number;
  /** Zusatztasten der Tastatur. */
  umschalt?: boolean;
  alt?: boolean;
}

interface Strich {
  wahl: StrichWahl;
  rechner: StrichRechner;
  faeden: Faden[];
  punkte: MalPunkt[];
  /** Darf durch Halten zur Form werden. */
  formbar: boolean;
  /** Ort auf dem Schirm, an dem der Zeiger zuletzt weiterwanderte. */
  ruhe: Ort;
  wecker?: ReturnType<typeof setTimeout>;
  form?: { basis: Form; von: Ort };
  /** Läuft an dieser Geraden entlang; `offen`, solange die Richtung noch nicht feststeht und nichts gestempelt ist. */
  an?: Gerade | 'offen';
}

/** Kopierter Inhalt; gilt auch in der nächsten Leinwand. */
let ablage: HTMLCanvasElement | null = null;
/** Kopierte Maske; auch sie gilt in der nächsten Leinwand. */
let maskenablage: { b: number; h: number; daten: Uint8Array } | null = null;

/** Womit Masken und Auswahl sich verrechnen lassen; `ebene` und `maske` nennen die Kennung der Ebene. */
export type Mengenquelle = 'auswahl' | 'muster' | 'kopie' | `ebene:${string}` | `maske:${string}`;
/** Referenzbild im Ordner des Bilds, verkleinert auf diese lange Seite. */
export const REFERENZ_DATEI = 'referenz.jpg';
const REFERENZ_SEITE = 1600;
const FUELLPINSEL = pinselAus('fuellen', 'malen');
const lageAus = (b: Bild, e: Ebene): EbenenLage => ({ id: e.id, sichtbar: istSichtbar(b, e), deckkraft: e.deckkraft, modus: e.modus, alphaSperre: e.alphaSperre, schnitt: e.schnitt, ...(e.maske?.an ? { maske: e.maske.id } : {}) });

/** Angaben und gesicherte Pixel aller Ebenen, um eine Leinwand anderer Größe wiederherzustellen. */
interface Umbaustand {
  bild: Bild;
  pixel: ReadonlyMap<string, Uint8Array>;
}

export class Studio implements Empfaenger {
  /** Dauerhafte Wahl; dasselbe Objekt wie in den Einstellungen. */
  readonly wahl: MalereiWahl = einstellungen.malerei;

  bild = $state.raw<Bild>(bildNeu(''));
  bereit = $state(false);
  fehler = $state('');
  werkzeug = $state<Werkzeug>('pinsel');
  ansicht = $state.raw<Ansicht>({ x: 0, y: 0, zoom: 1, drehung: 0, spiegel: false });
  groesse = $state.raw({ b: 1, h: 1 });
  /** Läuft gerade ein Strich? Dann treten die Leisten zurück. */
  malt = $state(false);
  leistenAus = $state(false);
  anordnen = $state(false);
  /** Womit zuletzt gearbeitet wurde: Mit der Maus bleiben die Leisten stehen, und die Tasten nennen ihr Kürzel. */
  mitMaus = $state(matchMedia('(hover: hover) and (pointer: fine)').matches);
  /** Ränder, die feste Leisten und angedockte Felder belegen; das eingepasste Blatt liegt dazwischen. */
  belegt = $state.raw({ oben: 0, unten: 0, links: 0, rechts: 0 });
  /** Offenes, nicht angeheftetes Feld und wo es aufgehen soll. */
  feld = $state.raw<{ id: FeldId; anker: DOMRect | null } | null>(null);
  schnellmenue = $state.raw<Ort | null>(null);

  kannZurueck = $state(false);
  kannVor = $state(false);
  stand = $state<'gesichert' | 'offen' | 'laeuft' | 'fehler'>('gesichert');
  /** Zählt je Ebene mit, damit ihre kleinen Bilder neu entstehen. */
  bildstand = $state.raw<Record<string, number>>({});
  /** Neue Zeichenfläche nötig (verlorener Grafikspeicher, neue Maße). */
  flaechenNr = $state(0);

  hatAuswahl = $state(false);
  hatAblage = $state(!!ablage);
  hatMaskenablage = $state(!!maskenablage);
  /** Stift und Finger wirken auf die Maske der gewählten Ebene statt auf die Ebene selbst. */
  maskeOffen = $state(false);
  auswahlWeise = $state<AuswahlWeise>('neu');
  auswahlKante = $state(0);
  auswahlZug = $state.raw<Ort[] | null>(null);
  filter = $state.raw<FilterWahl | null>(null);
  /** `ecken` gelten beim freien Verzerren an Stelle der Lage. */
  verwandelt = $state.raw<{ umfang: Umfang; lage: Lage; ecken?: Ecken } | null>(null);
  symmetrie = $state<Symmetrie>({ art: 'aus', felder: SYMMETRIE_FELDER.vorgabe, x: 0, y: 0 });
  raster = $state<{ art: RasterArt; abstand: number }>({ art: 'aus', abstand: MALEREI.konstruktion.raster.vorgabe });
  klonquelle = $state.raw<Ort | null>(null);
  /** Lupe der Pipette auf dem Schirm mit der Farbe darunter. */
  lupe = $state.raw<(Ort & { farbe: string | null }) | null>(null);
  fuellSchwelle = $state<number>(MALEREI.fuellen.schwelle);
  /** Füllen richtet sich nach allen Ebenen oder nur nach der gewählten. */
  fuellQuelle = $state<'alle' | 'ebene'>('alle');
  fuellUeberall = $state(false);
  /** Farbeimer füllt eine Fläche oder zieht einen Verlauf auf. */
  fuellArt = $state<FuellArt>('flaeche');
  /** Der Verlauf endet durchsichtig statt in der zweiten Farbe. */
  verlaufAus = $state(false);

  maler: Maler | null = null;
  readonly konstruktion = new Konstruktion(this);
  private readonly verlauf = new Verlauf(() => this.schritteZaehlen());
  /** Stände vor und nach einem Umbau der Leinwand: Dort endet der Verlauf des Malkerns, Rückgängig geht hier weiter. */
  private umbautenZurueck: Umbaustand[] = [];
  private umbautenVor: Umbaustand[] = [];
  private readonly sicherung: Sicherung;
  /** Bilder und Schriften für Objekte. */
  readonly vorlagen: Vorlagen;
  readonly messen = new Messen(this);
  readonly mittel = new Mittel({ lesen: (d) => this.beilageLesen(d), schreiben: async (d, daten) => !(await this.beilageSchreiben(d, daten)) }, () => this.mittelNeu());
  /** Ende des letzten Strichs: Mit Umschalt geht es von dort gerade weiter. */
  private letztesEnde: MalPunkt | null = null;
  /** Weise der Auswahl, solange eine Zusatztaste sie umstellt. */
  private weiseVorher: AuswahlWeise | null = null;
  private auswahl: Uint8Array | null = null;
  private strich: Strich | null = null;
  private klonVersatz: [number, number] | null = null;
  private fuellung: { start: Ort; schirm: Ort; pixel: Uint8Array; maske: Uint8Array; schwelle: number } | null = null;
  private zug: { griff: Griff; von: Ort; lage: Lage; ecken?: Ecken } | null = null;
  private verlaufZug: { von: Ort; nach: Ort } | null = null;
  private bildNr = 0;
  private tisch = '#888888';
  private dichte = 1;
  private letzteAenderung = 0;
  private letzteSicherung = Date.now();
  private takt: ReturnType<typeof setInterval> | undefined;
  private beendet = false;
  private gemeldeterFehler = '';

  /** Ordner des Bildes in der Ablage; er folgt, wenn das Bild umbenannt oder verschoben wird. */
  ordner = $state('');

  constructor(bereich: Arbeitsbereich, ordner: RelPfad) {
    this.ordner = ordner;
    if (this.wahl.arbeitsplatz === PLATZ_AUTO) {
      this.wahl.arbeitsplatz = this.mitMaus ? 'rechner' : 'standard';
      if (this.mitMaus && !this.wahl.felder.length) this.wahl.felder = [{ id: 'farbe', x: 1, y: 0, rand: 'rechts' }, { id: 'ebenen', x: 1, y: 1, rand: 'rechts' }];
    }
    this.vorlagen = new Vorlagen(bereich);
    this.sicherung = new Sicherung(bereich, {
      ordner: () => this.ordner,
      bild: () => this.bild,
      maler: () => {
        this.zeichnungenMalen();
        return this.maler;
      },
      zieht: () => !!this.vorher || this.konstruktion.zieht,
      uebernehmen: (b, anders) => {
        if (anders.length) this.verlauf.vergessen(anders);
        this.stellen(b);
        for (const id of anders) this.kleinNeu(id);
        if (this.verwandelt && anders.includes(b.aktiv)) this.verwandelnBeginnen();
      },
      neuesMass: (b) => {
        this.offenesAbschliessen();
        this.auswahlSetzen(null);
        [this.umbautenZurueck, this.umbautenVor] = [[], []];
        this.bild = b;
        this.mitteSetzen();
        this.neuAufbauen((m) => this.ebenenLaden(m));
        this.einpassen();
      },
      geteilt: (name) => melden(M.meldung.geteilt(name), 'info', undefined, { dauer: 12_000 }),
    });
  }

  // ---------- Aufbau ----------

  /** Umbenannt oder verschoben: Die Leinwand bleibt stehen, mit allen Schritten zum Zurücknehmen. */
  umziehen(ordner: RelPfad): void {
    this.ordner = ordner;
    void this.sicherung.umgezogen();
  }

  async laden(): Promise<void> {
    const r = await this.sicherung.angabenLesen();
    if (this.beendet) return;
    if (!r.ok) {
      this.fehler = fehlerText(r.fehler, 'oeffnen');
      return;
    }
    if (!r.wert) {
      this.fehler = M.meldung.unlesbar;
      return;
    }
    this.bild = r.wert;
    this.mitteSetzen();
    this.flaechenNr = 1;
  }

  private mitteSetzen(): void {
    this.symmetrie.x = this.bild.breite / 2;
    this.symmetrie.y = this.bild.hoehe / 2;
  }

  /** Die Zeichenfläche steht: Malkern anlegen und Ebenen füllen. */
  async flaecheAnbinden(leinwand: HTMLCanvasElement, aufbauen: (m: Maler) => Promise<AblageFehler | null> = (m) => this.ebenenLaden(m)): Promise<void> {
    try {
      this.maler = new Maler(leinwand, this.bild.breite, this.bild.hoehe);
    } catch {
      this.fehler = M.meldung.grafikFehlt;
      return;
    }
    const maler = this.maler;
    leinwand.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      if (this.maler === maler && !this.beendet) this.verloren();
    });
    const fehler = await (this.aufbau ?? aufbauen)(maler);
    this.aufbau = null;
    if (this.beendet || this.maler !== maler) return;
    if (fehler) {
      this.fehler = fehlerText(fehler, 'oeffnen');
      return;
    }
    if (this.auswahl) maler.auswahlSetzen(this.auswahl);
    this.bereit = true;
    this.stellen(this.bild);
    for (const e of flaechen(this.bild)) this.kleinNeu(e.id);
    this.takt ??= setInterval(() => this.ticken(), 1000);
  }
  private aufbau: ((m: Maler) => Promise<AblageFehler | null>) | null = null;

  private async ebenenLaden(maler: Maler): Promise<AblageFehler | null> {
    // Ohne ihre Schriften und Bilder malte der erste Aufbau die Objekte mit Ersatz.
    await this.mittel.holen(this.bild);
    for (const e of this.bild.ebenen) {
      const fehler = await this.sicherung.ebeneLaden(maler, e);
      if (fehler) return fehler;
      if (this.beendet) return null;
    }
    return null;
  }

  /** Das System hat den Grafikspeicher genommen: aus dem zuletzt gesicherten Stand neu aufbauen. */
  private verloren(): void {
    const offen = this.sicherung.offen;
    this.malt = false;
    this.strich = null;
    this.neuAufbauen(async (m) => {
      for (const e of flaechen(this.bild)) if (e.art !== 'zeichnung') await this.sicherung.ebeneFuellen(m, e.id);
      return null;
    });
    melden(offen ? M.meldung.grafikVerlorenOffen : M.meldung.grafikVerloren, offen ? 'fehler' : 'info');
  }

  private neuAufbauen(aufbau: (m: Maler) => Promise<AblageFehler | null>): void {
    this.bereit = false;
    this.verlauf.leeren();
    this.gemalt.clear();
    this.filter = null;
    this.verwandelt = null;
    this.maler?.beenden();
    this.maler = null;
    this.aufbau = aufbau;
    this.flaechenNr++;
  }

  /** Neue Maße; der Inhalt bleibt in der Mitte und wächst auf Wunsch so weit mit, wie nichts verloren geht. */
  async massAendern(breite: number, hoehe: number, mitwachsen: boolean): Promise<void> {
    const { breite: ab, hoehe: ah } = this.bild;
    const k = mitwachsen ? Math.min(breite / ab, hoehe / ah) : 1;
    await this.blattAbbilden(breite, hoehe, { k, w: 0, s: 1, x: (breite - ab * k) / 2, y: (hoehe - ah * k) / 2 });
  }
  /** Dreht das ganze Bild um 90 Grad, mit allen Ebenen, Masken und Hilfslinien. */
  async blattDrehen(rechts: boolean): Promise<void> {
    const { breite: b, hoehe: h } = this.bild;
    await this.blattAbbilden(h, b, { k: 1, w: rechts ? 90 : -90, s: 1, x: rechts ? h : 0, y: rechts ? 0 : b });
  }
  async blattSpiegeln(waagrecht: boolean): Promise<void> {
    const { breite: b, hoehe: h } = this.bild;
    await this.blattAbbilden(b, h, { k: 1, w: waagrecht ? 180 : 0, s: -1, x: waagrecht ? b : 0, y: waagrecht ? 0 : h });
  }
  /** Schneidet die Leinwand auf das Rechteck um die Auswahl zu. */
  async blattZuschneiden(): Promise<void> {
    const m = this.auswahl;
    const { breite, hoehe } = this.bild;
    const u = m && maskenUmfang(m, breite, hoehe);
    if (!u) return;
    const { min } = MALEREI.blatt;
    if (u.b < min || u.h < min) {
      melden(M.blatt.zuKlein(min, u.b, u.h), 'info');
      return;
    }
    await this.blattAbbilden(u.b, u.h, verschiebung(-u.x, -u.y));
  }

  /** Neue Leinwand, auf die der ganze Inhalt mit `a` abgebildet ist. */
  private async blattAbbilden(breite: number, hoehe: number, a: Abbildung): Promise<void> {
    if (!this.maler || !this.bereit) return;
    this.offenesAbschliessen();
    this.auswahlSetzen(null);
    const vorher = await this.umbaustand();
    if (!vorher) return;
    this.umbautenZurueck = [...this.umbautenZurueck, vorher].slice(-MALEREI.blatt.zurueck);
    this.umbautenVor = [];
    const { breite: ab, hoehe: ah, massstab } = this.bild;
    this.umbauen({
      ...this.bild, breite, hoehe, massstab: massstab.einheit === 'px' ? massstab : { ...massstab, px: massstab.px * a.k },
      hilfslinien: this.bild.hilfslinien.map((l) => hilfslinieAbbilden(l, a)),
      flucht: fluchtAbbilden(this.bild.flucht, a),
      ebenen: this.bild.ebenen.map((e) => (e.zeichnung ? { ...e, zeichnung: e.zeichnung.map((o) => abbilden(o, a, true)) } : e)),
    }, (c, bild) => {
      c.setTransform(...alsMatrix(a));
      c.drawImage(bild, 0, 0, ab, ah);
    });
  }

  private async umbaustand(): Promise<Umbaustand | null> {
    if (!this.maler) return null;
    this.zeichnungenMalen();
    await this.sicherung.festhalten(this.maler);
    return { bild: this.bild, pixel: this.sicherung.pixelstand() };
  }
  private schritteZaehlen(): void {
    this.kannZurueck = this.verlauf.kannZurueck || this.umbautenZurueck.length > 0;
    this.kannVor = this.verlauf.kannVor || this.umbautenVor.length > 0;
  }
  /** Rückgängig oder Wiederholen über einen Umbau hinweg; der jetzige Stand geht auf die andere Seite. */
  private async umbauWenden(zurueck: boolean): Promise<void> {
    const ziel = (zurueck ? this.umbautenZurueck : this.umbautenVor).at(-1);
    if (!ziel || !this.bereit) return;
    this.offenesAbschliessen();
    this.auswahlSetzen(null);
    const jetzt = await this.umbaustand();
    if (!jetzt) return;
    if (zurueck) [this.umbautenZurueck, this.umbautenVor] = [this.umbautenZurueck.slice(0, -1), [...this.umbautenVor, jetzt]];
    else [this.umbautenZurueck, this.umbautenVor] = [[...this.umbautenZurueck, jetzt], this.umbautenVor.slice(0, -1)];
    this.sicherung.pixelstandSetzen(ziel.pixel);
    this.umbauen(ziel.bild);
  }

  /** Baut die Leinwand mit den Angaben `neu` neu auf; `zeichnen` bringt die gesicherten Pixel an ihren Platz. */
  private umbauen(neu: Bild, zeichnen?: (c: CanvasRenderingContext2D, bild: CanvasImageSource) => void): void {
    this.konstruktion.leeren();
    this.maskeOffen = false;
    this.bild = neu;
    this.mitteSetzen();
    this.neuAufbauen(async (m) => {
      for (const e of flaechen(this.bild)) {
        if (e.art !== 'zeichnung') await this.sicherung.ebeneFuellen(m, e.id, zeichnen);
        this.sicherung.ebeneGeaendert(e.id);
      }
      this.sicherung.angabenGeaendert();
      this.beruehrt();
      this.einpassen();
      return null;
    });
  }

  beenden(): void {
    this.beendet = true;
    clearInterval(this.takt);
    this.vorlagen.beenden();
    cancelAnimationFrame(this.bildNr);
    this.sicherung.beenden();
    this.mittel.beenden();
    this.verlauf.leeren();
    this.maler?.beenden();
    this.maler = null;
  }

  // ---------- Zeichnen auf den Schirm ----------

  groesseSetzen(b: number, h: number, dichte: number, tisch: string): void {
    const erste = this.groesse.b === 1;
    const [dx, dy] = [(b - this.groesse.b) / 2, (h - this.groesse.h) / 2];
    this.groesse = { b, h };
    this.dichte = dichte;
    this.tisch = hexNormal(tisch) ?? this.tisch;
    if (erste || (this.eingepasst && !this.wahl.ansichtFest)) this.einpassen();
    // Dreht jemand das Gerät, bleibt die Mitte in der Mitte.
    else if (dx || dy) this.ansichtSetzen({ ...this.ansicht, x: this.ansicht.x + dx, y: this.ansicht.y + dy });
    this.anfordern();
  }

  anfordern(): void {
    if (!this.bildNr && this.maler) this.bildNr = requestAnimationFrame((t) => this.zeichnen(t));
  }

  private zeichnen(zeit: number): void {
    this.bildNr = 0;
    if (!this.maler || !this.bereit || this.maler.gl.gl.isContextLost()) return;
    this.zeichnungenMalen();
    this.maler.zusammensetzen(this.bild.aktiv);
    // Beim Verschieben zeigt der Rahmen, wo der Inhalt ist; die Auswahl läge noch am alten Platz.
    this.maler.zeigen(this.ansicht, this.dichte, this.tisch, zeit / 1000, !this.verwandelt);
  }

  /** Zuletzt gemalte Objekte je Konstruktion mit dem Maßstab, der in ihren Maßen steht. */
  private readonly gemalt = new Map<string, { objekte: Objekt[]; massstab: Bild['massstab'] }>();
  private readonly zeichenflaeche = document.createElement('canvas');
  /** Bringt geänderte Konstruktionen als Pixel in ihre Ebene. Läuft vor jedem Bild und bevor jemand Pixel liest. */
  private zeichnungenMalen(): void {
    const m = this.maler;
    if (!m || !this.bereit || m.gl.gl.isContextLost()) return;
    const { breite, hoehe, massstab } = this.bild;
    for (const e of this.bild.ebenen) {
      const da = this.gemalt.get(e.id);
      if (e.zeichnung && da?.objekte !== e.zeichnung) void this.mittel.holen(this.bild);
      if (!e.zeichnung) {
        if (da) this.gemalt.delete(e.id);
        continue;
      }
      if (m.ebene(e.id) && da?.objekte === e.zeichnung && da.massstab === massstab) continue;
      const c = this.zeichenflaeche;
      if (c.width !== breite || c.height !== hoehe) [c.width, c.height] = [breite, hoehe];
      const k = c.getContext('2d');
      if (!k) return;
      k.clearRect(0, 0, breite, hoehe);
      malen(k, e.zeichnung, { text: (px) => laengeText(px, massstab), bild: (d) => this.mittel.bild(d) });
      m.gl.bildSchreiben(m.ebene(e.id) ?? m.ebeneAnlegen(e.id), c);
      m.allesNeu();
      this.gemalt.set(e.id, { objekte: e.zeichnung, massstab });
      // Kleine Bilder liest der Grafikchip zurück; am Zug reicht das nach dem Loslassen.
      if (!this.vorher) this.kleinNeu(e.id);
    }
  }

  /** Ein Bild oder eine Schrift ist angekommen: alle Konstruktionen neu zeichnen. */
  private mittelNeu(): void {
    this.gemalt.clear();
    this.anfordern();
  }

  private ticken(): void {
    if (this.malt || this.konstruktion.laeuft || !this.maler) return;
    this.verlauf.aufraeumen();
    const jetzt = Date.now();
    if (!this.sicherung.offen || this.stand === 'laeuft' || this.maler.malt) return;
    const ruhe = jetzt - this.zuletztVonAussen < MALEREI.sichern.gemeinsamMs ? MALEREI.sichern.ruheGemeinsamMs : MALEREI.sichern.ruheMs;
    // Nach einem Fehler nicht im Sekundentakt erneut anklopfen.
    if (this.stand === 'fehler' && jetzt - this.letzteSicherung < MALEREI.sichern.abstandMs) return;
    if (jetzt - this.letzteAenderung >= ruhe || jetzt - this.letzteSicherung >= MALEREI.sichern.abstandMs) void this.sichern();
  }

  // ---------- Sichern ----------

  private beruehrt(): void {
    this.letzteAenderung = Date.now();
    this.stand = 'offen';
  }

  /** Gibt es Gemaltes, das noch nicht in der Ablage liegt? */
  get ungesichert(): boolean {
    return this.bereit && (this.sicherung.offen || this.stand === 'laeuft');
  }

  async sichern(): Promise<boolean> {
    if (!this.sicherung.offen) return true;
    this.stand = 'laeuft';
    const fehler = await this.sicherung.jetzt();
    this.letzteSicherung = Date.now();
    this.stand = fehler ? 'fehler' : this.sicherung.offen ? 'offen' : 'gesichert';
    if (fehler && this.gemeldeterFehler !== fehler.art) melden(fehlerText(fehler, 'speichern'), 'fehler');
    this.gemeldeterFehler = fehler?.art ?? '';
    return !fehler;
  }

  private zuletztVonAussen = 0;
  /** Ein anderes Gerät hat an diesem Bild gesichert: Seinen Stand gleich übernehmen. */
  async vonAussen(): Promise<void> {
    if (!this.bereit || this.beendet) return;
    this.zuletztVonAussen = Date.now();
    await this.sicherung.nachholen();
  }

  /** Vor dem Verlassen: Offenes übernehmen und sichern. */
  async abschliessen(): Promise<boolean> {
    this.offenesAbschliessen();
    return this.bereit ? this.sichern() : true;
  }
  verwaiste(): RelPfad[] {
    return this.sicherung.verwaiste();
  }
  beilageLesen = (datei: string): Promise<Uint8Array | null> => this.sicherung.beilageLesen(datei);
  beilageSchreiben = (datei: string, daten: Uint8Array): Promise<AblageFehler | null> => this.sicherung.beilageSchreiben(datei, daten);

  // ---------- Blatt und Ebenen ----------

  get aktive(): Ebene {
    return this.bild.ebenen.find((e) => e.id === this.bild.aktiv) ?? this.bild.ebenen[0];
  }
  /** Fläche, auf der gemalt wird: die Ebene oder ihre Maske. */
  get malziel(): string {
    return (this.maskeOffen && this.aktive.maske?.id) || this.bild.aktiv;
  }
  get aufMaske(): boolean {
    return this.malziel !== this.bild.aktiv;
  }
  /** Belegte Plätze: Eine Maske braucht so viel Speicher wie eine Ebene. */
  get plaetze(): number {
    return flaechen(this.bild).length;
  }
  get hoechstens(): number {
    return hoechstEbenen(this.bild.breite, this.bild.hoehe);
  }

  private stellen(roh: Bild): void {
    const ebenen = gruppenSammeln(roh.ebenen);
    const b = ebenen === roh.ebenen ? roh : { ...roh, ebenen };
    this.bild = b;
    this.konstruktion.abgleichen();
    this.maler?.setzeLage({ ebenen: b.ebenen.map((e) => lageAus(b, e)), hintergrund: b.hintergrund, hintergrundSichtbar: b.hintergrundSichtbar, papier: b.papier, papierStaerke: b.papierStaerke });
    this.anfordern();
  }
  private angabenOffen(): void {
    this.sicherung.angabenGeaendert();
    this.beruehrt();
  }
  private kleinNeu(id: string): void {
    this.bildstand = { ...this.bildstand, [id]: (this.bildstand[id] ?? 0) + 1 };
  }
  private pixelGeaendert(ids: readonly string[]): void {
    for (const id of ids) {
      this.sicherung.ebeneGeaendert(id);
      this.kleinNeu(id);
    }
    this.sicherung.angabenGeaendert();
    this.beruehrt();
    this.anfordern();
  }

  /** Merkt einen Schritt; beim Zurücknehmen gelten seine Ebenen wieder als geändert. */
  private merken(schritt: Schritt | null, ebenen: readonly string[]): void {
    if (!schritt) return;
    this.umbautenVor = [];
    this.pixelGeaendert(ebenen);
    this.verlauf.dazu({
      tauschen: () => {
        schritt.tauschen();
        this.pixelGeaendert(ebenen);
      },
      grafikBytes: () => schritt.grafikBytes(), bytes: () => schritt.bytes(), packen: () => schritt.packen(), verwerfen: () => schritt.verwerfen(), ebenen,
    });
  }

  private vorher: Bild | null = null;
  /** Änderung während eines Zugs am Regler; `angabenFertig` macht daraus einen Schritt. */
  angabenLaufend(teil: Partial<Bild>): void {
    this.vorher ??= this.bild;
    this.stellen({ ...this.bild, ...teil });
  }
  angabenFertig(): void {
    const alt = this.vorher;
    this.vorher = null;
    if (!alt || alt === this.bild) return;
    // Konstruktionen, die der Schritt ändert: Ihr PNG ist neu zu schreiben.
    const massstab = alt.massstab !== this.bild.massstab;
    const ids = this.bild.ebenen.filter((e) => e.zeichnung !== alt.ebenen.find((x) => x.id === e.id)?.zeichnung || (massstab && e.zeichnung)).map((e) => e.id);
    this.merken(this.angabenSchritt(alt, this.bild), ids);
  }
  angaben(teil: Partial<Bild>): void {
    this.angabenLaufend(teil);
    this.angabenFertig();
  }
  private angabenSchritt(alt: Bild, neu: Bild): Schritt {
    return einfacherSchritt(() => this.stellen(angabenWenden(this.bild, alt, neu)), () => this.stellen(angabenWenden(this.bild, neu, alt)));
  }

  ebeneLaufend(id: string, teil: Partial<Ebene>): void {
    this.angabenLaufend({ ebenen: this.bild.ebenen.map((e) => (e.id === id ? { ...e, ...teil } : e)) });
  }
  ebeneAendern(id: string, teil: Partial<Ebene>): void {
    this.ebeneLaufend(id, teil);
    this.angabenFertig();
  }
  ebeneWaehlen(id: string): void {
    if (id === this.bild.aktiv) return;
    this.offenesAbschliessen();
    this.konstruktion.leeren();
    this.maskeOffen = false;
    this.bild = { ...this.bild, aktiv: id };
    this.angabenOffen();
    if (this.werkzeug === 'verschieben') this.verschiebenBeginnen();
  }

  private platzFuerEbene(anzahl = 1): boolean {
    if (this.plaetze + anzahl <= this.hoechstens) return true;
    melden(M.meldung.ebenenVoll(this.hoechstens, this.bild.breite, this.bild.hoehe), 'fehler');
    return false;
  }

  private ebenenSchritt(id: string, draussen: ReturnType<Maler['ebeneLoesen']> | null): Schritt {
    const m = this.maler as Maler;
    return new EbenenSchritt(m.gl, m, draussen ?? null, (z) => m.ebeneEinhaengen(id, z), () => m.ebeneLoesen(id));
  }

  /** Der erste Name mit Nummer, den noch keine Ebene trägt. */
  freierName(name: (n: number) => string, ab: number): string {
    let n = ab;
    while (this.bild.ebenen.some((e) => e.name === name(n))) n++;
    return name(n);
  }
  /** Neue Ebene über der gewählten, in deren Gruppe, die dafür aufklappt; `fuellen` schreibt ihren ersten Inhalt. */
  ebeneDazu(fuellen?: (m: Maler, id: string) => void, wie?: Partial<Ebene>): string | null {
    if (!this.maler || !this.platzFuerEbene(wie?.maske ? 2 : 1)) return null;
    this.offenesAbschliessen();
    this.maskeOffen = false;
    const e = { ...ebeneNeu(this.freierName(M.ebenen.name, this.bild.ebenen.length + 1)), gruppe: this.aktive.gruppe, ...wie };
    for (const f of flaechenVon(e)) this.maler.ebeneAnlegen(f.id);
    fuellen?.(this.maler, e.id);
    const alt = this.bild;
    const stelle = alt.ebenen.findIndex((x) => x.id === alt.aktiv) + 1;
    const neu = { ...alt, aktiv: e.id, ebenen: [...alt.ebenen.slice(0, stelle), e, ...alt.ebenen.slice(stelle)], gruppen: alt.gruppen.map((g) => (g.id === e.gruppe && g.zu ? { ...g, zu: false } : g)) };
    this.stellen(neu);
    const ids = flaechenVon(e).map((f) => f.id);
    this.merken(gemeinsamerSchritt([...ids.map((i) => this.ebenenSchritt(i, null)), this.angabenSchritt(alt, neu)]), ids);
    return e.id;
  }

  /** Kopie der Ebene, mit Auswahl nur des ausgewählten Teils. */
  ebeneVerdoppeln(): void {
    const { id, ...a } = this.aktive;
    const nurAuswahl = this.hatAuswahl;
    const maske = a.maske && { ...maskeNeu(), an: a.maske.an };
    this.ebeneDazu((m, neu) => {
      if (nurAuswahl) m.auswahlKopieren(id, neu);
      else m.ebeneKopieren(id, neu);
      if (a.maske && maske) m.ebeneKopieren(a.maske.id, maske.id);
    }, { ...(maske ? { maske } : {}), name: M.ebenen.kopie(a.name), deckkraft: a.deckkraft, modus: a.modus, schnitt: a.schnitt, ...(a.zeichnung && !nurAuswahl ? { zeichnung: kopien(a.zeichnung) } : {}) });
  }

  ebeneEntfernen(id = this.bild.aktiv): void {
    if (!this.maler) return;
    if (this.bild.ebenen.length < 2) {
      melden(M.ebenen.letzte, 'info', { titel: M.bausteine.ebeneLeeren, ausfuehren: () => this.ebeneLeeren() });
      return;
    }
    this.offenesAbschliessen();
    const alt = this.bild;
    const stelle = alt.ebenen.findIndex((e) => e.id === id);
    const ebenen = alt.ebenen.filter((e) => e.id !== id);
    const neu = { ...alt, ebenen, aktiv: alt.aktiv === id ? ebenen[Math.max(0, stelle - 1)].id : alt.aktiv };
    this.maskeOffen = false;
    this.stellen(neu);
    const ids = flaechenVon(alt.ebenen[stelle]).map((f) => f.id);
    this.merken(gemeinsamerSchritt([this.angabenSchritt(alt, neu), ...this.flaechenLoesen(alt.ebenen[stelle])]), ids);
  }

  /** Nimmt die Flächen einer Ebene aus dem Malkern; die Schritte halten sie für Rückgängig. */
  private flaechenLoesen(e: Ebene, nurMaske = false): Schritt[] {
    return flaechenVon(e).filter((f) => !nurMaske || f.art === 'maske').map((f) => {
      this.sicherung.ebeneEntfernt(f.datei);
      return this.ebenenSchritt(f.id, this.maler?.ebeneLoesen(f.id));
    });
  }

  ebeneVereinen(): void {
    const alt = this.bild;
    const stelle = alt.ebenen.findIndex((e) => e.id === alt.aktiv);
    if (!this.maler || stelle < 1) return;
    this.offenesAbschliessen();
    const [unten, oben] = [alt.ebenen[stelle - 1], alt.ebenen[stelle]];
    this.zeichnungenMalen();
    // Zwei Konstruktionen bleiben änderbar, solange nichts am Aussehen verloren geht; sonst werden sie zu Pixeln.
    const zeichnung = unten.zeichnung && oben.zeichnung && istSichtbar(alt, oben) && oben.deckkraft === 1 && oben.modus === 'normal' && !oben.schnitt && !oben.maske && !unten.maske ? [...unten.zeichnung, ...oben.zeichnung] : undefined;
    // Die Maske der unteren Ebene gilt nur für das, was schon auf ihr liegt: vorher fest einrechnen.
    const einrechnen = unten.maske?.an ? this.maler.maskeEinrechnen(unten.id, unten.maske.id) : null;
    const kacheln = this.maler.vereinen(lageAus(alt, oben), unten.id);
    if (!kacheln) return;
    const neu = { ...alt, aktiv: unten.id, ebenen: alt.ebenen.filter((e) => e.id !== oben.id).map((e) => (e.id === unten.id ? { ...e, maske: undefined, ...(unten.zeichnung ? { zeichnung } : {}) } : e)) };
    this.maskeOffen = false;
    this.stellen(neu);
    this.merken(gemeinsamerSchritt([...(einrechnen ? [einrechnen] : []), kacheln, this.angabenSchritt(alt, neu), ...this.flaechenLoesen(oben), ...this.flaechenLoesen(unten, true)]), [unten.id, ...flaechenVon(oben).map((f) => f.id), ...(unten.maske ? [unten.maske.id] : [])]);
  }

  /** Alle sichtbaren Ebenen werden zu einer; ausgeblendete bleiben, wie sie sind. */
  ebenenZusammenfuehren(): void {
    const sichtbar = this.bild.ebenen.filter((e) => istSichtbar(this.bild, e));
    if (!this.maler || sichtbar.length < 2) return;
    this.offenesAbschliessen();
    this.zeichnungenMalen();
    const alt = this.bild;
    const e = ebeneNeu(M.ebenen.zusammen);
    // Hintergrund und Papier gehören zum Bild, nicht zu den Ebenen: Sie dürfen nicht mit hinein.
    this.stellen({ ...alt, hintergrundSichtbar: false, papier: 'keins' });
    this.maler.zusammensetzen(alt.aktiv);
    this.maler.gesamtUebernehmen(e.id);
    const oberste = alt.ebenen.lastIndexOf(sichtbar[sichtbar.length - 1]);
    // Bleibt von der Gruppe der obersten Ebene noch etwas übrig, liegt das Ergebnis darin.
    const { gruppe } = alt.ebenen[oberste];
    if (gruppe && alt.ebenen.some((x) => x.gruppe === gruppe && !sichtbar.includes(x))) e.gruppe = gruppe;
    const neu = { ...alt, aktiv: e.id, ebenen: alt.ebenen.flatMap((x, i) => (i === oberste ? [e] : sichtbar.includes(x) ? [] : [x])) };
    this.maskeOffen = false;
    this.stellen(neu);
    this.merken(gemeinsamerSchritt([this.ebenenSchritt(e.id, null), this.angabenSchritt(alt, neu), ...sichtbar.flatMap((x) => this.flaechenLoesen(x))]), [e.id, ...sichtbar.flatMap((x) => flaechenVon(x).map((f) => f.id))]);
  }

  /**
   * Umordnen durch Ziehen auf eine andere Zeile der Liste; der ganze Zug wird mit `angabenFertig` ein Schritt. Eine Ebene
   * nimmt Platz und Gruppe der Zielebene ein, eine Gruppe wechselt als Ganzes die Seite.
   */
  ordnen(was: { ebene: string } | { gruppe: string }, ziel: { ebene: string } | { gruppe: string }): void {
    const { ebenen, gruppen } = this.bild;
    const zielgruppe = 'gruppe' in ziel ? ziel.gruppe : (ebenen.find((e) => e.id === ziel.ebene)?.gruppe ?? null);
    const amZiel = (e: Ebene): boolean => (zielgruppe ? e.gruppe === zielgruppe : 'ebene' in ziel && e.id === ziel.ebene);
    let neu: Ebene[];
    if ('gruppe' in was) {
      if (zielgruppe === was.gruppe) return;
      neu = blockTauschen(ebenen, (e) => e.gruppe === was.gruppe, amZiel);
    } else if ('ebene' in ziel) neu = aufEbene(ebenen, was.ebene, ziel.ebene);
    else if (gruppen.find((g) => g.id === ziel.gruppe)?.zu) neu = blockTauschen(ebenen, (e) => e.id === was.ebene, amZiel);
    else neu = inGruppe(ebenen, was.ebene, ziel.gruppe);
    this.angabenLaufend({ ebenen: neu });
  }
  ebeneSchieben(um: 1 | -1): void {
    const { ebenen, aktiv } = this.bild;
    const ziel = ebenen[ebenen.findIndex((e) => e.id === aktiv) + um];
    if (!ziel) return;
    this.ordnen({ ebene: aktiv }, { ebene: ziel.id });
    this.angabenFertig();
  }

  // ---------- Gruppen ----------

  gruppeAendern(id: string, teil: Partial<Gruppe>): void {
    this.angaben({ gruppen: this.bild.gruppen.map((g) => (g.id === id ? { ...g, ...teil } : g)) });
  }
  /** Die gewählte Ebene bekommt eine eigene Gruppe oder verlässt ihre. */
  gruppeWechseln(): void {
    const { ebenen, gruppen, aktiv } = this.bild;
    if (this.aktive.gruppe) {
      this.angaben({ ebenen: ausGruppe(ebenen, aktiv) });
      return;
    }
    const g = gruppeNeu(M.gruppe.name(new Set(ebenen.map((e) => e.gruppe).filter(Boolean)).size + 1));
    this.angaben({ gruppen: [...gruppen, g], ebenen: ebenen.map((e) => (e.id === aktiv ? { ...e, gruppe: g.id } : e)) });
  }
  /** Die Ebenen bleiben, nur die Klammer um sie geht. */
  gruppeAufloesen(id: string): void {
    this.angaben({ ebenen: this.bild.ebenen.map((e) => (e.gruppe === id ? { ...e, gruppe: null } : e)) });
  }

  /** Eine Konstruktion wird zur gewöhnlichen Ebene; ihre Objekte sind danach nur noch Pixel. */
  ebeneInPixel(): void {
    if (this.aktive.zeichnung && this.bearbeitbar()) this.ebeneAendern(this.bild.aktiv, { zeichnung: undefined });
  }
  ebeneLeeren(): void {
    if (this.aktive.zeichnung && !this.aufMaske) {
      if (this.bearbeitbar()) this.ebeneAendern(this.bild.aktiv, { zeichnung: [] });
      return;
    }
    if (!this.maler || !this.malbar()) return;
    this.offenesAbschliessen();
    this.merken(this.maler.leeren(this.malziel), [this.malziel]);
  }

  zurueck(): void {
    if (this.malt || this.konstruktion.laeuft) return;
    // Eine entstehende Form oder Messung ist noch kein Schritt: Ihr letzter Punkt geht zuerst.
    if (this.konstruktion.punktZurueck() || this.konstruktion.verwerfen()) return;
    if (this.messen.offen) {
      this.messen.punktZurueck();
      return;
    }
    // Eine offene Anpassung oder Verschiebung ist noch kein Schritt: Sie geht zuerst zurück.
    if (this.maler?.malt) this.offenesVerwerfen();
    else if (this.verlauf.zurueck()) this.nachSchritt();
    else void this.umbauWenden(true);
  }
  vor(): void {
    if (this.malt || this.konstruktion.laeuft || this.maler?.malt) return;
    if (this.verlauf.vor()) this.nachSchritt();
    else void this.umbauWenden(false);
  }
  private nachSchritt(): void {
    if (this.werkzeug === 'verschieben') this.verschiebenBeginnen();
    this.angabenOffen();
    this.anfordern();
  }

  /** Ist die gewählte Ebene zum Malen frei? Sonst sagt eine Meldung, was fehlt. */
  private malbar(): boolean {
    if (!this.aktive.zeichnung || this.aufMaske) return this.bearbeitbar();
    melden(M.meldung.ebeneKonstruktion(this.aktive.name), 'info', { titel: M.bausteine.ebeneNeu, ausfuehren: () => void this.ebeneDazu() });
    return false;
  }
  /** Sichtbar und nicht gesperrt. */
  bearbeitbar(): boolean {
    const e = this.aktive;
    if (istSichtbar(this.bild, e) && !e.gesperrt) return true;
    const g = gruppeVon(this.bild, e);
    if (g && !g.sichtbar) {
      melden(M.meldung.ebeneUnsichtbar(g.name), 'info', { titel: M.ebenen.zeigen, ausfuehren: () => this.gruppeAendern(g.id, { sichtbar: true }) });
      return false;
    }
    melden(e.gesperrt ? M.meldung.ebeneGesperrt(e.name) : M.meldung.ebeneUnsichtbar(e.name), 'info', {
      titel: e.gesperrt ? M.ebenen.entsperren : M.ebenen.zeigen,
      ausfuehren: () => this.ebeneAendern(e.id, e.gesperrt ? { gesperrt: false } : { sichtbar: true }),
    });
    return false;
  }

  // ---------- Hilfslinien ----------

  /** Fluchtpunkte, solange ihr Raster an ist. */
  get fluchtpunkte(): Ort[] {
    return this.raster.art === 'flucht' ? fluchtOrte(this.flucht) : [];
  }
  get flucht(): Flucht {
    return this.bild.flucht ?? fluchtNeu(this.bild.breite, this.bild.hoehe);
  }
  fluchtZahl(n: 1 | 2): void {
    if (this.flucht.x.length !== n) this.angaben({ flucht: fluchtMit(this.flucht, n, this.bild.breite) });
  }
  /** Verschiebt den Horizont und, mit `nr`, einen Punkt darauf. */
  fluchtLaufend(y: number, nr?: number, x = 0): void {
    const f = this.flucht;
    this.angabenLaufend({ flucht: fluchtBegrenzt({ y, x: f.x.map((alt, i) => (i === nr ? x : alt)) }, this.bild.breite, this.bild.hoehe) });
  }

  /** Hilfslinien, die gerade gelten: Ausgeblendet rastet nichts an ihnen ein. */
  get hilfslinien(): readonly Hilfslinie[] {
    return this.wahl.hilfslinien.zeigen ? this.bild.hilfslinien : [];
  }
  hilfslinieDazu(w: number): void {
    const { breite, hoehe, hilfslinien } = this.bild;
    if (hilfslinien.length >= HILFSLINIEN_MAX) return;
    const l = hilfslinieFrei(hilfslinien, breite, hoehe, w, MALEREI.konstruktion.raster.vorgabe);
    this.wahl.hilfslinien.zeigen = true;
    this.angaben({ hilfslinien: [...hilfslinien, l] });
  }
  hilfslinieLaufend(id: string, teil: Partial<Hilfslinie>): void {
    this.angabenLaufend({ hilfslinien: this.bild.hilfslinien.map((l) => (l.id === id ? { ...l, ...teil } : l)) });
  }
  /** Zieht eine Hilfslinie durch p; in der Nähe von Objekten, Raster, Mitte und Rand rastet sie ein. */
  hilfslinieZiehen(id: string, p: Ort, art: 'maus' | 'stift'): void {
    const l = this.bild.hilfslinien.find((x) => x.id === id);
    if (!l) return;
    const { an } = this.wahl.konstruktion.fang;
    const raster = this.konstruktion.raster;
    const weite = MALEREI.konstruktion.fang[art] / 2 / this.ansicht.zoom;
    this.hilfslinieLaufend(id, an ? rastend(l, p, [...this.konstruktion.ziehpunkte, ...(raster ? [rasterPunkt(p, raster)] : [])], weite) : durch(l, p));
  }
  hilfslinieWeg(id: string): void {
    this.angaben({ hilfslinien: this.bild.hilfslinien.filter((l) => l.id !== id) });
  }

  // ---------- Ansicht ----------

  /** Noch so, wie `einpassen` es hingelegt hat? */
  private eingepasst = false;
  ansichtSetzen(a: Ansicht): void {
    this.eingepasst = false;
    this.ansicht = a;
    this.anfordern();
  }
  einpassen(): void {
    const f = this.belegt;
    const b = Math.max(120, this.groesse.b - f.links - f.rechts);
    const h = Math.max(120, this.groesse.h - f.oben - f.unten);
    const rand = 14;
    const zoom = Math.min((b - rand * 2) / this.bild.breite, (h - rand * 2) / this.bild.hoehe);
    this.ansichtSetzen({ x: f.links + (b - this.bild.breite * zoom) / 2, y: f.oben + (h - this.bild.hoehe * zoom) / 2, zoom, drehung: 0, spiegel: false });
    this.eingepasst = true;
  }
  /** Leisten oder angedockte Felder haben sich geändert: Ein eingepasstes Blatt rückt nach. */
  belegtSetzen(b: { oben: number; unten: number; links: number; rechts: number }): void {
    const alt = this.belegt;
    if (alt.oben === b.oben && alt.unten === b.unten && alt.links === b.links && alt.rechts === b.rechts) return;
    this.belegt = b;
    if (this.eingepasst && !this.wahl.ansichtFest) this.einpassen();
  }
  /** Zoomen und Drehen um einen Punkt des Schirms, der dabei nach `nach` wandert. */
  wenden(von: Ort, nach: Ort, faktor: number, drehung: number): void {
    const a = this.ansicht;
    const zoom = Math.min(MALEREI.ansicht.zoomMax, Math.max(MALEREI.ansicht.zoomMin, a.zoom * faktor));
    const k = zoom / a.zoom;
    const [c, s] = [Math.cos(drehung) * k, Math.sin(drehung) * k];
    const [dx, dy] = [a.x - von.x, a.y - von.y];
    this.ansichtSetzen({ ...a, zoom, drehung: a.drehung + drehung, x: nach.x + c * dx - s * dy, y: nach.y + s * dx + c * dy });
  }
  private get mitte(): Ort {
    return { x: this.groesse.b / 2, y: this.groesse.h / 2 };
  }
  zoomen(faktor: number, um: Ort = this.mitte): void {
    this.wenden(um, um, faktor, 0);
  }
  aufrecht(): void {
    this.wenden(this.mitte, this.mitte, 1, -this.ansicht.drehung);
  }
  spiegeln(): void {
    const a = this.ansicht;
    this.ansichtSetzen({ ...a, drehung: -a.drehung, spiegel: !a.spiegel, x: this.groesse.b - a.x });
  }
  zumBlatt(p: Ort): Ort {
    const m = umkehren(ansichtMatrix(this.ansicht));
    return m ? anwenden(m, p.x, p.y) : { x: 0, y: 0 };
  }
  zumSchirm(p: Ort): Ort {
    return anwenden(ansichtMatrix(this.ansicht), p.x, p.y);
  }

  /** Bewegung aus Trackpad, Mausrad oder Fingern; eine festgestellte Ansicht bleibt dabei liegen. */
  bewegen(b: Bewegung): void {
    if (this.wahl.ansichtFest) return;
    this.wenden(b.von, b.nach, b.zoom, this.wahl.drehen ? b.drehung : 0);
  }
  bewegenEnde(): void {
    if (this.wahl.ansichtFest) return;
    const viertel = Math.PI / 2;
    const ziel = Math.round(this.ansicht.drehung / viertel) * viertel;
    if (this.ansicht.drehung !== ziel && Math.abs(this.ansicht.drehung - ziel) < (MALEREI.ansicht.rastGrad * Math.PI) / 180) {
      this.wenden(this.mitte, this.mitte, 1, ziel - this.ansicht.drehung);
    }
  }

  // ---------- Pinsel ----------

  /** Pinsel eines Werkzeugs mit Größe und Deckkraft, wie zuletzt eingestellt. */
  pinselFuer(rolle: PinselRolle): { pinsel: Pinsel; groesse: number; deckkraft: number } {
    const grund = pinselFinden(this.wahl.stift[rolle], this.wahl.eigenePinsel) ?? pinselAus('ersatz', 'malen');
    const s = this.wahl.staende[grund.id];
    const pinsel = { ...grund, fluss: s?.fluss ?? grund.fluss, glaettung: s?.glaettung ?? grund.glaettung };
    return { pinsel, groesse: s?.groesse ?? pinsel.groesse, deckkraft: s?.deckkraft ?? pinsel.deckkraft };
  }
  fingerPinsel(): { pinsel: Pinsel; groesse: number; deckkraft: number } {
    const { rolle, groesse, staerke, ...f } = this.wahl.finger;
    const id = rolle === 'malen' || rolle === 'radieren' ? f[rolle] : f.wischen;
    return { pinsel: pinselFinden(id, this.wahl.eigenePinsel) ?? pinselAus('ersatz', 'wischen'), groesse, deckkraft: staerke };
  }
  /** Das Werkzeug, auf das Regler und Pinselfelder wirken. */
  get pinselRolle(): PinselRolle {
    return istPinselWerkzeug(this.werkzeug) ? this.werkzeug : 'pinsel';
  }
  get aktuell(): { pinsel: Pinsel; groesse: number; deckkraft: number } {
    return this.pinselFuer(this.pinselRolle);
  }
  pinselStand(teil: Partial<PinselStand>): void {
    const { pinsel, groesse, deckkraft } = this.aktuell;
    this.wahl.staende[pinsel.id] = { ...(this.wahl.staende[pinsel.id] ?? { groesse, deckkraft }), ...teil };
  }
  /** Pinsel eine Stufe größer oder kleiner, bei großen in größeren Schritten. */
  groesseStufen(um: 1 | -1): void {
    const g = this.aktuell.groesse;
    const neu = um > 0 ? Math.max(g + 1, g * 1.12) : Math.min(g - 1, g / 1.12);
    this.pinselStand({ groesse: Math.min(600, Math.max(1, Math.round(neu))) });
  }
  /** Nimmt den Pinsel und das Werkzeug, zu dem er gehört: Ein Bleistift landet nie auf der Radiertaste. */
  pinselWaehlen(id: string): void {
    const p = pinselFinden(id, this.wahl.eigenePinsel);
    if (!p) return;
    const rolle = rolleVon(p);
    this.wahl.stift[rolle] = id;
    this.werkzeugWaehlen(rolle);
  }

  werkzeugWaehlen(w: Werkzeug): void {
    if (w === this.werkzeug) return;
    this.offenesAbschliessen();
    this.konstruktion.verwerfen();
    if (w === 'konstruktion') this.maskeOffen = false;
    if (w !== 'messen') this.messen.leeren();
    this.werkzeug = w;
    if (w === 'verschieben') this.verschiebenBeginnen();
  }
  /** Auf einer Konstruktion verschiebt und verwandelt deren eigene Auswahl. */
  private verschiebenBeginnen(): void {
    if (!this.aktive.zeichnung || this.aufMaske) {
      this.verwandelnBeginnen();
      return;
    }
    this.verwandelt = null;
    this.konstruktion.werkzeugWaehlen('waehlen');
    if (!this.konstruktion.gewaehlt.length) this.konstruktion.allesWaehlen();
  }

  farbeSetzen(hex: string): void {
    this.wahl.farbe = hex;
  }
  farbenTauschen(): void {
    [this.wahl.farbe, this.wahl.zweitfarbe] = [this.wahl.zweitfarbe, this.wahl.farbe];
  }
  private farbeBenutzt(hex: string): void {
    if (this.wahl.zuletzt[0] === hex) return;
    this.wahl.zuletzt = [hex, ...this.wahl.zuletzt.filter((f) => f !== hex)].slice(0, MALEREI.farben.zuletzt);
  }

  // ---------- Eingabe: Strich, Füllen, Auswahl, Verschieben ----------

  rolle = () => {
    // Beim Konstruieren gibt es nichts zu verwischen oder zu radieren; der Finger bewegt dann das Bild.
    const r = this.wahl.finger.rolle;
    return (this.konstruktion.aktiv || this.werkzeug === 'messen') && (r === 'wischen' || r === 'radieren') ? 'bewegen' : r;
  };
  /** Zugleich gemeldete Punkte eines Zeigers; die Fläche legt sie vor `strichWeiter` hier ab. */
  zusammen: MalZeiger[] = [];

  private malPunkt(z: MalZeiger): MalPunkt {
    const p = this.zumBlatt(z);
    return { ...p, druck: z.druck ** this.wahl.druck, neigung: z.neigung, azimut: (this.ansicht.spiegel ? Math.PI - z.azimut : z.azimut) - this.ansicht.drehung, t: z.zeit };
  }

  strichAnfang(z: Beruehrung, mit: 'stift' | 'finger'): void {
    this.feld = null;
    this.schnellmenue = null;
    if (!this.maler || !this.bereit) return;
    if (this.werkzeug === 'konstruktion' && (mit === 'stift' || this.wahl.finger.rolle === 'malen')) {
      this.konstruktion.anfang(z as MalZeiger);
      return;
    }
    if (this.werkzeug === 'messen' && (mit === 'stift' || this.wahl.finger.rolle === 'malen')) {
      this.messen.anfang(z as MalZeiger);
      return;
    }
    const w: Werkzeug = mit === 'stift' ? this.werkzeug : 'pinsel';
    const { alt, umschalt } = z as MalZeiger;
    if (alt && istPinselWerkzeug(w)) {
      // Beim Kopierstempel setzt Alt die Quelle, sonst nimmt es Farbe auf.
      if (this.aktuell.pinsel.wirkung === 'klonen') {
        this.klonquelle = this.zumBlatt(z);
        this.klonVersatz = null;
      } else this.pipette(z, false);
      return;
    }
    if (w === 'auswahl' && (alt || umschalt)) {
      this.weiseVorher = this.auswahlWeise;
      this.auswahlWeise = alt ? 'weg' : 'dazu';
    }
    if (mit === 'finger' || istPinselWerkzeug(w)) {
      const p = mit === 'finger' ? this.fingerPinsel() : this.pinselFuer(w as PinselRolle);
      this.pinselAnsetzen(z as MalZeiger, p, mit === 'finger' && this.wahl.finger.rolle === 'wischen' && this.wahl.finger.unten);
    } else if (w === 'fuellen' && this.aktive.zeichnung && !this.aufMaske) this.konstruktion.fuellen(this.zumBlatt(z));
    else if (w === 'fuellen' && this.fuellArt !== 'flaeche') this.verlaufBeginnen(z);
    else if (w === 'fuellen') this.fuellenBeginnen(z);
    else if (w === 'pipette') this.pipette(z, false);
    else if (w === 'auswahl') this.auswahlBeginnen(z);
    else if (w === 'verschieben' && this.verwandelt) this.griffFassen('innen', this.zumBlatt(z));
    else if (w === 'hand') this.handVon = { x: z.x, y: z.y };
  }
  private handVon: Ort | null = null;

  private pinselAnsetzen(z: MalZeiger, { pinsel: p, groesse, deckkraft }: { pinsel: Pinsel; groesse: number; deckkraft: number }, unten: boolean): void {
    if (this.filter || this.verwandelt) this.offenesAbschliessen();
    if (!this.maler || !this.malbar()) return;
    const start = this.malPunkt(z);
    if (p.wirkung === 'klonen' && !this.klonBereit(start)) return;
    // Nasse Pinsel kennen keinen Strichpuffer; bei ihnen dämpft die Deckkraft den Auftrag.
    const pinsel = istNass(p) ? { ...p, fluss: Math.max(0.01, p.fluss * deckkraft) } : p;
    const ok = this.maler.strichBeginnen({
      ebene: this.malziel, pinsel, groesse, deckkraft: istNass(p) ? 1 : deckkraft, alphaSperre: this.alphaGesperrt, unten: unten && !this.aufMaske, versatz: this.klonVersatz ?? undefined,
    });
    if (!ok) return;
    const wahl: StrichWahl = { pinsel, groesse, farbe: this.wahl.farbe, zweitfarbe: this.wahl.zweitfarbe, start: neuerStart() };
    this.strich = {
      wahl, rechner: new StrichRechner(wahl), faeden: faeden(this.symmetrie), punkte: [start], ruhe: { x: z.x, y: z.y },
      formbar: this.wahl.formHalten && !istNass(p) && this.symmetrie.art === 'aus',
    };
    this.malt = true;
    const von = z.umschalt && this.letztesEnde ? { ...start, x: this.letztesEnde.x, y: this.letztesEnde.y, t: start.t - 200 } : null;
    if (von) this.strich.punkte = [von, start];
    // Vielleicht folgt der Strich einer Hilfslinie: Dann erst stempeln, wenn seine Richtung feststeht.
    if (!von && this.geradeAb(start, null, z.art)) this.strich.an = 'offen';
    else this.stempeln(this.strich.rechner.punkte(this.strich.punkte));
    this.halteWecker();
  }

  /** Gerade, der ein Strich von `von` aus folgen würde; ohne `nach` zählt nur die Nähe. */
  private geradeAb(von: Ort, nach: Ort | null, art: MalZeiger['art']): Gerade | null {
    const { folgen } = this.wahl.hilfslinien;
    const H = MALEREI.konstruktion.hilfslinie;
    const raster = folgen === 'alles' ? this.konstruktion.raster : null;
    const raum = folgen === 'alles' ? [...raumGeraden(von, this.fluchtpunkte), ...this.konstruktion.rasterlinien] : [];
    if (folgen === 'aus' || (!raster && !raum.length && !this.hilfslinien.length)) return null;
    return geradeZumStrich(von, nach ?? von, [...this.hilfslinien, ...raum], raster, (art === 'maus' ? H.nah.maus : H.nah.stift) / this.ansicht.zoom, nach ? H.grad : 90);
  }
  /** Sobald der Strich weit genug ist: folgen oder frei weiter. Liefert die Punkte, die jetzt zu stempeln sind. */
  private richtungKlaeren(s: Strich, art: MalZeiger['art'], fertig = false): MalPunkt[] {
    const [von, nach] = [s.punkte[0], s.punkte[s.punkte.length - 1]];
    if (!fertig && Math.hypot(nach.x - von.x, nach.y - von.y) * this.ansicht.zoom < MALEREI.konstruktion.hilfslinie.entscheiden) return [];
    s.an = (nach !== von && this.geradeAb(von, nach, art)) || undefined;
    if (s.an) {
      s.formbar = false;
      s.punkte = s.punkte.map((p) => ({ ...p, ...fusspunkt(p, s.an as Gerade) }));
    }
    return s.punkte;
  }

  private klonBereit(start: Ort): boolean {
    if (!this.klonquelle) {
      this.klonquelle = { x: start.x, y: start.y };
      this.klonVersatz = null;
      return false;
    }
    this.klonVersatz ??= [this.klonquelle.x - start.x, this.klonquelle.y - start.y];
    return true;
  }
  klonquelleLoesen(): void {
    this.klonquelle = null;
    this.klonVersatz = null;
  }

  private stempeln(stempel: Float32Array): void {
    const s = this.strich;
    if (!s || !this.maler || !stempel.length) return;
    s.faeden.forEach((f, i) => this.maler?.strichStempel(stempelWandeln(stempel, f, this.symmetrie), i));
    this.anfordern();
  }

  strichWeiter(z: Beruehrung): void {
    if (this.konstruktion.laeuft) {
      this.konstruktion.weiter(z as MalZeiger);
      return;
    }
    if (this.messen.laeuft) {
      this.messen.weiter(z as MalZeiger);
      return;
    }
    const s = this.strich;
    if (s) {
      const punkte = (this.zusammen.length ? this.zusammen : [z as MalZeiger]).map((q) => this.malPunkt(q));
      if (s.form) {
        this.formZeichnen(nachfuehren(s.form.basis, s.form.von, punkte[punkte.length - 1]));
        return;
      }
      if (s.an === 'offen') {
        s.punkte.push(...punkte);
        this.stempeln(s.rechner.punkte(this.richtungKlaeren(s, z.art)));
      } else {
        const gerade = s.an;
        const neue = gerade ? punkte.map((q) => ({ ...q, ...fusspunkt(q, gerade) })) : punkte;
        s.punkte.push(...neue);
        this.stempeln(s.rechner.punkte(neue));
      }
      if (Math.hypot(z.x - s.ruhe.x, z.y - s.ruhe.y) > MALEREI.eingabe.haltePx) {
        s.ruhe = { x: z.x, y: z.y };
        this.halteWecker();
      }
    } else if (this.verlaufZug) this.verlaufWeiter(z);
    else if (this.fuellung) this.fuellenWeiter(z);
    else if (this.auswahlZug) this.auswahlWeiter(z);
    else if (this.zug) this.griffZiehen(this.zumBlatt(z));
    else if (this.handVon) {
      this.wenden(this.handVon, z, 1, 0);
      this.handVon = { x: z.x, y: z.y };
    } else if (this.lupe) this.pipette(z, false);
  }

  private halteWecker(): void {
    const s = this.strich;
    if (!s?.formbar) return;
    clearTimeout(s.wecker);
    s.wecker = setTimeout(() => this.zurForm(), MALEREI.eingabe.halteMs);
  }

  /** Der Zeiger liegt still: aus dem Zug wird eine saubere Form, wenn sich eine erkennen lässt. */
  private zurForm(): void {
    const s = this.strich;
    if (!s || s.form || s.punkte.length < 6) return;
    // Der Erkenner rechnet in Punkten des Schirms.
    const k = this.ansicht.zoom;
    const umriss = formErkennen(s.punkte.map((p) => ({ x: p.x * k, y: p.y * k })));
    if (!umriss) return;
    const f = formAus(umriss, { farbe: '', staerke: 1, fuellung: false, beginn: 0 });
    const gross = (o: Ort): Ort => ({ x: o.x / k, y: o.y / k });
    const basis: Form = 'kasten' in f
      ? { ...f, kasten: { ...f.kasten, cx: f.kasten.cx / k, cy: f.kasten.cy / k, breite: f.kasten.breite / k, hoehe: f.kasten.hoehe / k } }
      : { ...f, a: gross(f.a), b: gross(f.b) };
    s.form = { basis, von: s.punkte[s.punkte.length - 1] };
    this.formZeichnen(basis);
  }

  private formZeichnen(f: Form): void {
    const s = this.strich;
    if (!s) return;
    const druck = s.punkte.reduce((n, p) => n + p.druck, 0) / s.punkte.length;
    const muster = s.punkte[Math.floor(s.punkte.length / 2)];
    const zuege = umrissPunkte(f, 6).map((zug) => zug.map((o, i): MalPunkt => ({ ...muster, ...o, druck, t: i * 8 })));
    const wahl = { ...s.wahl, pinsel: { ...s.wahl.pinsel, glaettung: 0 } };
    this.maler?.strichErsetzen(zuege.map((z) => strichRechnen(z, wahl)));
    this.anfordern();
  }

  /** Schritt, den der letzte Strich hinterließ; war er der erste Tipp eines Doppeltipps, verschwindet er wieder. */
  private strichSchritt: Schritt | null = null;
  private vorRadierer: Werkzeug = 'pinsel';
  /** Doppeltippen wechselt zum Radierer und zurück. */
  stiftDoppelt = (): boolean => {
    if (!this.wahl.doppelTippen || !istPinselWerkzeug(this.werkzeug)) return false;
    this.strichAbbruch();
    if (this.strichSchritt && this.verlauf.oberster === this.strichSchritt) this.verlauf.verwerfen();
    this.strichSchritt = null;
    const radiert = this.werkzeug === 'radieren';
    if (!radiert) this.vorRadierer = this.werkzeug;
    this.werkzeugWaehlen(radiert ? this.vorRadierer : 'radieren');
    // Ohne Leisten zeigt sonst nichts den Wechsel.
    if (this.leistenAus) melden(M.bausteine[radiert ? 'pinsel' : 'radieren'], 'info');
    this.anfordern();
    return true;
  };

  strichEnde(z: Beruehrung): void {
    const vorher = this.verlauf.oberster;
    this.strichBeenden(z);
    const jetzt = this.verlauf.oberster;
    this.strichSchritt = jetzt && jetzt !== vorher ? jetzt : null;
  }
  private strichBeenden(z: Beruehrung): void {
    if (this.konstruktion.laeuft) {
      this.konstruktion.ende(z as MalZeiger);
      return;
    }
    if (this.messen.laeuft) {
      this.messen.ende(z as MalZeiger);
      return;
    }
    this.handVon = null;
    this.zug = null;
    if (this.verlaufZug) this.verlaufEnde();
    if (this.fuellung) this.fuellenEnde();
    else if (this.auswahlZug) this.auswahlEnde();
    else if (this.lupe) this.pipette(z, true);
    this.weiseZurueck();
    const s = this.strich;
    if (!s || !this.maler) return;
    clearTimeout(s.wecker);
    if (s.an === 'offen') this.stempeln(s.rechner.punkte(this.richtungKlaeren(s, z.art, true)));
    if (!s.form) {
      const letzter = s.punkte[s.punkte.length - 1];
      this.stempeln(s.rechner.ende(letzter));
      // Erst jetzt ist die Länge bekannt: den Strich mit Auslauf neu setzen.
      if (!istNass(s.wahl.pinsel) && s.wahl.pinsel.auslaufEnde > 0) {
        const fertig = strichRechnen(s.punkte, s.wahl);
        this.maler.strichErsetzen(s.faeden.map((f) => stempelWandeln(fertig, f, this.symmetrie)));
      }
    }
    this.letztesEnde = s.punkte[s.punkte.length - 1];
    this.strich = null;
    this.malt = false;
    this.merken(this.maler.strichEnden(), [this.malziel]);
    if (hatFarbe(s.wahl.pinsel) && !this.aufMaske) this.farbeBenutzt(s.wahl.farbe);
    this.anfordern();
  }

  private weiseZurueck(): void {
    if (this.weiseVorher) this.auswahlWeise = this.weiseVorher;
    this.weiseVorher = null;
  }

  strichAbbruch(): void {
    if (this.konstruktion.laeuft) {
      this.konstruktion.abbruch();
      return;
    }
    if (this.messen.laeuft) {
      this.messen.abbruch();
      return;
    }
    this.weiseZurueck();
    clearTimeout(this.strich?.wecker);
    if (this.strich || this.fuellung || this.verlaufZug) this.maler?.verwerfen();
    this.verlaufZug = null;
    if (this.zug?.ecken) this.eckenSetzen(this.zug.ecken);
    else if (this.zug && this.verwandelt) this.lageSetzen(this.zug.lage);
    this.strich = null;
    this.fuellung = null;
    this.zug = null;
    this.handVon = null;
    this.auswahlZug = null;
    this.lupe = null;
    this.malt = false;
    this.anfordern();
  }

  pipette(z: Beruehrung, fertig: boolean): void {
    const p = this.zumBlatt(z);
    const farbe = this.maler?.farbeAn(p.x, p.y) ?? null;
    if (fertig) {
      if (farbe ?? this.lupe?.farbe) this.farbeSetzen(farbe ?? (this.lupe?.farbe as string));
      this.lupe = null;
    } else this.lupe = { x: z.x, y: z.y, farbe };
  }

  tippen(finger: number, z?: Beruehrung): void {
    if (finger === 1 && z && this.werkzeug === 'konstruktion') this.konstruktion.tippen(z as MalZeiger);
    if (finger === 1 && z && this.werkzeug === 'messen') this.messen.tippen(z as MalZeiger);
    this.geste(finger === 2 ? 'zwei' : finger === 3 ? 'drei' : finger >= 4 ? 'vier' : null, this.mitte);
  }
  lang(z: Beruehrung): void {
    if (this.wahl.gesten.lang === 'pipette') {
      const p = this.zumBlatt(z);
      const farbe = this.maler?.farbeAn(p.x, p.y);
      if (farbe) this.farbeSetzen(farbe);
      this.lupe = { x: z.x, y: z.y, farbe: farbe ?? null };
      setTimeout(() => (this.lupe = null), 700);
    } else this.geste('lang', z);
  }
  /** Setzt die Ansicht ein; so hängt das Studio nicht von den Befehlen ab. */
  beiGeste: (ziel: GestenZiel, ort: Ort) => void = () => {};
  /** Öffnet die Dateiwahl der Ansicht. */
  beiBildwahl: () => void = () => {};
  private geste(g: keyof MalereiWahl['gesten'] | null, ort: Ort): void {
    if (g) this.beiGeste(this.wahl.gesten[g], { x: ort.x, y: ort.y });
  }

  // ---------- Füllen ----------

  private fuellenBeginnen(z: Beruehrung): void {
    if (!this.maler || !this.malbar()) return;
    const start = this.zumBlatt(z);
    if (start.x < 0 || start.y < 0 || start.x >= this.bild.breite || start.y >= this.bild.hoehe) return;
    const quelle = this.fuellQuelle === 'ebene' ? this.maler.ebene(this.malziel) : this.maler.gesamt;
    if (!quelle) return;
    this.fuellung = { start, schirm: { x: z.x, y: z.y }, pixel: this.maler.gl.lesen(quelle, this.maler.ganz), maske: new Uint8Array(0), schwelle: this.fuellSchwelle };
    this.fuellungRechnen();
  }
  /** Ziehen nach rechts nimmt mehr ähnliche Farben mit, nach links weniger. */
  private fuellenWeiter(z: Beruehrung): void {
    const f = this.fuellung;
    if (!f) return;
    const neu = Math.min(1, Math.max(0, f.schwelle + (z.x - f.schirm.x) * MALEREI.fuellen.jePixel));
    if (Math.abs(neu - this.fuellSchwelle) < 0.01) return;
    this.fuellSchwelle = neu;
    this.fuellungRechnen();
  }
  private fuellungRechnen(): void {
    const f = this.fuellung;
    if (!f || !this.maler) return;
    f.maske = flaecheFinden(f.pixel, this.bild.breite, this.bild.hoehe, f.start.x, f.start.y, this.fuellSchwelle, this.fuellUeberall);
    this.maler.fuellen(this.malziel, f.maske, this.wahl.farbe, this.aktuell.deckkraft, this.alphaGesperrt, FUELLPINSEL);
    this.anfordern();
  }
  private fuellenEnde(): void {
    const f = this.fuellung;
    this.fuellung = null;
    if (!f || !this.maler) return;
    this.maler.fuellen(this.malziel, maskeWeiten(f.maske, this.bild.breite, this.bild.hoehe), this.wahl.farbe, this.aktuell.deckkraft, this.alphaGesperrt, FUELLPINSEL);
    this.merken(this.maler.strichEnden(), [this.malziel]);
    this.farbeBenutzt(this.wahl.farbe);
  }
  private verlaufBeginnen(z: Beruehrung): void {
    if (!this.maler || !this.malbar()) return;
    const p = this.zumBlatt(z);
    this.verlaufZug = { von: p, nach: p };
  }
  private verlaufWeiter(z: Beruehrung): void {
    if (!this.verlaufZug || !this.maler) return;
    this.verlaufZug.nach = this.zumBlatt(z);
    this.maler.verlaufen(this.malziel, {
      ...this.verlaufZug, rund: this.fuellArt === 'radial', anfang: this.wahl.farbe, ende: this.verlaufAus ? null : this.wahl.zweitfarbe,
    }, this.aktuell.deckkraft, this.alphaGesperrt, FUELLPINSEL);
    this.anfordern();
  }
  /** Ein Tipp ohne Zug hat keine Richtung und malt nichts. */
  private verlaufEnde(): void {
    const v = this.verlaufZug;
    this.verlaufZug = null;
    if (!v || !this.maler?.malt) return;
    if (Math.hypot(v.nach.x - v.von.x, v.nach.y - v.von.y) * this.ansicht.zoom < 6) this.maler.verwerfen();
    else {
      this.merken(this.maler.strichEnden(), [this.malziel]);
      this.farbeBenutzt(this.wahl.farbe);
    }
    this.anfordern();
  }
  /** Füllt die Auswahl mit der Farbe. */
  auswahlFuellen(): void {
    if (!this.maler || !this.malbar()) return;
    this.maler.fuellen(this.malziel, new Uint8Array(this.bild.breite * this.bild.hoehe).fill(255), this.wahl.farbe, 1, this.alphaGesperrt, FUELLPINSEL);
    this.merken(this.maler.strichEnden(), [this.malziel]);
    this.farbeBenutzt(this.wahl.farbe);
  }

  // ---------- Auswahl ----------

  private auswahlBeginnen(z: Beruehrung): void {
    if (this.wahl.auswahl === 'zauberstab') {
      if (!this.maler) return;
      const p = this.zumBlatt(z);
      const pixel = this.maler.gl.lesen(this.maler.gesamt, this.maler.ganz);
      this.auswahlNehmen(maskeWeiten(flaecheFinden(pixel, this.bild.breite, this.bild.hoehe, p.x, p.y, this.fuellSchwelle, this.fuellUeberall), this.bild.breite, this.bild.hoehe));
      return;
    }
    this.auswahlZug = [this.zumBlatt(z)];
  }
  private auswahlWeiter(z: Beruehrung): void {
    const zug = this.auswahlZug;
    if (!zug) return;
    const p = this.zumBlatt(z);
    this.auswahlZug = this.wahl.auswahl === 'lasso' ? [...zug, p] : [zug[0], p];
  }
  private auswahlEnde(): void {
    const zug = this.auswahlZug;
    this.auswahlZug = null;
    if (!zug) return;
    const pfad = this.auswahlPfad(zug);
    // Nur getippt: Das hebt die Auswahl auf.
    if (!pfad) {
      if (this.auswahlWeise === 'neu') this.auswahlAufheben();
      return;
    }
    const { breite, hoehe } = this.bild;
    const c = document.createElement('canvas');
    c.width = breite;
    c.height = hoehe;
    const k = c.getContext('2d', { willReadFrequently: true });
    if (!k) return;
    k.fill(new Path2D(pfad));
    const daten = k.getImageData(0, 0, breite, hoehe).data;
    const maske = new Uint8Array(breite * hoehe);
    for (let i = 0; i < maske.length; i++) maske[i] = daten[i * 4 + 3];
    this.auswahlNehmen(maske);
  }
  /** Umriss des Zugs als SVG-Pfad im Blatt; null, solange er zu klein ist. */
  auswahlPfad(zug: readonly Ort[]): string | null {
    const [x0, x1, y0, y1] = [Math.min(...zug.map((p) => p.x)), Math.max(...zug.map((p) => p.x)), Math.min(...zug.map((p) => p.y)), Math.max(...zug.map((p) => p.y))];
    if (Math.max(x1 - x0, y1 - y0) * this.ansicht.zoom < 4) return null;
    if (this.wahl.auswahl === 'lasso') return `M${zug.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}Z`;
    // Auf ganzen Pixeln: Halb getroffene ließen beim Verschieben einen feinen Rand zurück.
    if (this.wahl.auswahl === 'rechteck') return `M${Math.round(x0)} ${Math.round(y0)}H${Math.round(x1)}V${Math.round(y1)}H${Math.round(x0)}Z`;
    const [rx, ry] = [(x1 - x0) / 2, (y1 - y0) / 2];
    return `M${x0} ${y0 + ry}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0Z`;
  }
  private auswahlNehmen(neu: Uint8Array): void {
    const weich = weicheKante(neu, this.bild.breite, this.bild.hoehe, this.auswahlKante);
    this.auswahlAendern(verknuepfen(this.auswahl, weich, this.auswahlWeise));
  }
  private auswahlSetzen(m: Uint8Array | null): void {
    this.auswahl = m && !istLeer(m) ? m : null;
    this.hatAuswahl = !!this.auswahl;
    this.maler?.auswahlSetzen(this.auswahl);
    this.anfordern();
  }
  /** Setzt die Auswahl und liefert den Schritt dazu; null, wenn vorher und nachher nichts gewählt ist. */
  private auswahlSchritt(m: Uint8Array | null): Schritt | null {
    const vorher = this.auswahl;
    this.auswahlSetzen(m);
    return vorher || this.auswahl ? new AuswahlSchritt(vorher, () => this.auswahl, (x) => this.auswahlSetzen(x)) : null;
  }
  /** Ändert die Auswahl so, dass Rückgängig sie zurückholt. Am Bild ändert sich nichts, zu sichern gibt es also auch nichts. */
  private auswahlAendern(m: Uint8Array | null): void {
    const schritt = this.auswahlSchritt(m);
    if (!schritt) return;
    this.umbautenVor = [];
    this.verlauf.dazu(schritt);
  }
  auswahlAufheben(): void {
    if (this.verwandelt) this.offenesAbschliessen();
    this.auswahlAendern(null);
  }
  auswahlUmkehren(): void {
    this.auswahlAendern(this.auswahl ? umgekehrt(this.auswahl) : null);
  }
  /** Rückt den Rand der Auswahl um `pixel` nach außen, negativ nach innen. */
  auswahlVersetzen(pixel: number): void {
    if (this.auswahl) this.auswahlAendern(versetzt(this.auswahl, this.bild.breite, this.bild.hoehe, pixel));
  }
  /** Wählt, was auf der Ebene liegt, so deckend, wie es gemalt ist. */
  auswahlAusEbene(): void {
    this.zeichnungenMalen();
    const m = this.maler?.deckkraft(this.bild.aktiv);
    if (!m || istLeer(m)) melden(M.meldung.ebeneLeer(this.aktive.name), 'info');
    else this.auswahlAendern(verknuepfen(this.auswahl, m, this.auswahlWeise));
  }
  auswahlAlles(): void {
    this.auswahlAendern(new Uint8Array(this.bild.breite * this.bild.hoehe).fill(255));
  }

  // ---------- Masken ----------

  /** Auf einer Maske gibt es nichts zu sperren. */
  private get alphaGesperrt(): boolean {
    return this.aktive.alphaSperre && !this.aufMaske;
  }
  /** Gibt der gewählten Ebene eine Maske: aus der Auswahl, ohne Auswahl zeigt sie alles. */
  maskeDazu(): void {
    const e = this.aktive;
    if (!this.maler || e.maske || !this.bearbeitbar() || !this.platzFuerEbene()) return;
    this.offenesAbschliessen();
    const maske = maskeNeu();
    this.maler.ebeneAnlegen(maske.id);
    this.maler.deckungSchreiben(maske.id, this.auswahl ?? undefined);
    const alt = this.bild;
    const neu = { ...alt, ebenen: alt.ebenen.map((x) => (x.id === e.id ? { ...x, maske } : x)) };
    this.stellen(neu);
    const auswahlWeg = this.auswahlSchritt(null);
    this.merken(gemeinsamerSchritt([this.ebenenSchritt(maske.id, null), this.angabenSchritt(alt, neu), ...(auswahlWeg ? [auswahlWeg] : [])]), [maske.id]);
    this.maskeBemalen(true);
  }
  maskeBemalen(an: boolean): void {
    this.offenesAbschliessen();
    this.maskeOffen = an && !!this.aktive.maske;
    if (this.maskeOffen && !istPinselWerkzeug(this.werkzeug)) this.werkzeugWaehlen('pinsel');
  }
  maskeSchalten(an: boolean): void {
    const { maske, id } = this.aktive;
    if (maske) this.ebeneAendern(id, { maske: { ...maske, an } });
  }
  /** Entfernt die Maske; mit `einrechnen` bleibt verschwunden, was sie verbirgt. */
  maskeWeg(einrechnen = false): void {
    const e = this.aktive;
    if (!this.maler || !e.maske || (einrechnen && (e.zeichnung || !this.bearbeitbar()))) return;
    this.offenesAbschliessen();
    const kacheln = einrechnen ? this.maler.maskeEinrechnen(e.id, e.maske.id) : null;
    const alt = this.bild;
    const neu = { ...alt, ebenen: alt.ebenen.map((x) => (x.id === e.id ? { ...x, maske: undefined } : x)) };
    this.maskeOffen = false;
    this.stellen(neu);
    this.merken(gemeinsamerSchritt([...(kacheln ? [kacheln] : []), this.angabenSchritt(alt, neu), ...this.flaechenLoesen(e, true)]), [...(kacheln ? [e.id] : []), e.maske.id]);
  }

  private mengeLesen(q: Mengenquelle): Uint8Array | null {
    const { breite, hoehe } = this.bild;
    if (q === 'auswahl') return this.auswahl;
    if (q === 'muster') return musterMaske(breite, hoehe, this.wahl.muster, this.wahl.eigeneMuster.find((k) => k.id === this.wahl.muster.kachel));
    if (q === 'kopie') return maskenablage && inBlatt(maskenablage, breite, hoehe);
    const [art, id] = q.split(':');
    const e = this.bild.ebenen.find((x) => x.id === id);
    const flaeche = art === 'maske' ? e?.maske?.id : e?.id;
    this.zeichnungenMalen();
    return (flaeche && this.maler?.deckung(flaeche)) || null;
  }
  private maskeSchreiben(m: Uint8Array): void {
    const id = this.aktive.maske?.id;
    if (!this.maler || !id) return;
    const s = this.maler.sichern(id);
    this.maler.deckungSchreiben(id, m);
    this.merken(s, [id]);
  }
  /** Rechnet eine Quelle auf die Maske der Ebene oder auf die Auswahl; false, wenn die Quelle leer ist. */
  verrechnen(ziel: 'maske' | 'auswahl', quelle: Mengenquelle, weise: AuswahlWeise): boolean {
    this.offenesAbschliessen();
    const menge = this.mengeLesen(quelle);
    if (!menge) return false;
    const neu = weicheKante(menge, this.bild.breite, this.bild.hoehe, this.auswahlKante);
    if (ziel === 'auswahl') this.auswahlAendern(verknuepfen(this.auswahl, neu, weise));
    else {
      const alt = this.mengeLesen(`maske:${this.bild.aktiv}`);
      if (alt) this.maskeSchreiben(verknuepfen(alt, neu, weise));
    }
    return true;
  }
  maskeUmkehren(): void {
    const alt = this.mengeLesen(`maske:${this.bild.aktiv}`);
    if (alt) this.maskeSchreiben(umgekehrt(alt));
  }
  /** Merkt Maske oder Auswahl, auch für das nächste Bild. */
  maskeKopieren(ziel: 'maske' | 'auswahl'): void {
    const daten = this.mengeLesen(ziel === 'maske' ? `maske:${this.bild.aktiv}` : 'auswahl');
    if (!daten) return;
    maskenablage = { b: this.bild.breite, h: this.bild.hoehe, daten };
    this.hatMaskenablage = true;
    melden(M.meldung.kopiert, 'erfolg');
  }
  /** Macht aus dem Inhalt der Auswahl (ohne Auswahl aus der ganzen Ebene) eine Kachel für Muster. */
  kachelDazu(): boolean {
    const deckung = this.mengeLesen(`ebene:${this.bild.aktiv}`);
    if (!deckung || this.wahl.eigeneMuster.length >= MUSTER_GRENZEN.eigene) return false;
    const { breite, hoehe } = this.bild;
    // Die Lücken am Rand der Auswahl gehören zum Muster: Ihr Umfang zählt, nicht der des Inhalts.
    const alsPixel = (m: Uint8Array): Uint8Array => {
      const p = new Uint8Array(m.length * 4);
      for (let i = 0; i < m.length; i++) p[i * 4 + 3] = m[i];
      return p;
    };
    const u = umfang(alsPixel(this.auswahl ?? deckung), breite, hoehe, null);
    if (!u) return false;
    const m = this.auswahl;
    const k = kachelAus(m ? deckung.map((w, i) => Math.min(w, m[i])) : deckung, breite, u);
    this.wahl.eigeneMuster = [...this.wahl.eigeneMuster, k];
    this.wahl.muster = { ...this.wahl.muster, art: 'kachel', kachel: k.id };
    return true;
  }

  /** Auswahl oder Ebene als Pinselspitze; null, wenn dort nichts ist. */
  spitzeAusEbene(): string | null {
    const deckung = this.mengeLesen(`ebene:${this.bild.aktiv}`);
    if (!deckung) return null;
    const m = this.auswahl;
    const d = m ? deckung.map((w, i) => Math.min(w, m[i])) : deckung;
    const u = maskenUmfang(d, this.bild.breite, this.bild.hoehe, 8);
    return u && spitzeAus(d, this.bild.breite, u);
  }

  // ---------- Verschieben und Verwandeln ----------

  private verwandelnBeginnen(): void {
    this.verwandelt = null;
    if (!this.maler || !this.malbar()) return;
    const u = this.inhaltUmfang();
    if (u) this.verwandelt = { umfang: u, lage: lageVon(u) };
  }
  /** Wo auf der Ebene (in der Auswahl) etwas liegt; ist dort nichts, sagt eine Meldung das. */
  private inhaltUmfang(): ReturnType<typeof umfang> {
    const z = this.maler?.ebene(this.malziel);
    const u = this.maler && z ? umfang(this.maler.gl.lesen(z, this.maler.ganz), this.bild.breite, this.bild.hoehe, this.auswahl) : null;
    if (!u) melden(this.hatAuswahl ? M.meldung.auswahlLeer : M.meldung.ebeneLeer(this.aktive.name), 'info');
    return u;
  }
  griffFassen(griff: Griff, von: Ort): void {
    if (this.verwandelt) this.zug = { griff, von, lage: this.verwandelt.lage, ecken: this.verwandelt.ecken };
  }
  griffZiehen(nach: Ort): void {
    if (!this.zug || !this.verwandelt) return;
    const { griff, von, lage, ecken } = this.zug;
    if (!ecken) this.lageSetzen(ziehen(this.verwandelt.umfang, lage, griff, von, nach));
    else {
      const neu = eckenZiehen(ecken, griff, von, nach);
      if (neu) this.eckenSetzen(neu);
    }
  }
  griffLoslassen(): void {
    this.zug = null;
  }
  lageSetzen(lage: Lage): void {
    if (!this.verwandelt || !this.maler) return;
    this.verwandelt = { ...this.verwandelt, lage };
    this.maler.verschieben(this.malziel, lageMatrix(this.verwandelt.umfang, lage));
    this.anfordern();
  }

  /** Freies Verzerren an oder aus; aus heißt zurück zur letzten Lage ohne Verzerrung. */
  verzerren(an: boolean): void {
    if (!this.verwandelt) return;
    if (an) this.eckenSetzen(eckenVon(this.verwandelt.umfang, this.verwandelt.lage));
    else {
      this.verwandelt = { umfang: this.verwandelt.umfang, lage: this.verwandelt.lage };
      this.lageSetzen(this.verwandelt.lage);
    }
  }
  eckenSetzen(ecken: Ecken): void {
    if (!this.verwandelt || !this.maler) return;
    this.verwandelt = { ...this.verwandelt, ecken };
    this.maler.verschieben(this.malziel, eckenMatrix(this.verwandelt.umfang, ecken));
    this.anfordern();
  }

  // ---------- Anpassen ----------

  filterSetzen(f: FilterWahl | null): void {
    if (!f) {
      this.offenesVerwerfen();
      return;
    }
    if (!this.filter && !this.malbar()) return;
    if (this.verwandelt) this.offenesAbschliessen();
    if (!this.filter && !this.aufMaske && !this.inhaltUmfang()) return;
    this.filter = f;
    this.maler?.filtern(this.malziel, f);
    this.anfordern();
  }

  /** Übernimmt, was gerade nur als Vorschau steht (Anpassung, Verschieben). */
  offenesAbschliessen(): void {
    if (this.strich) this.strichAbbruch();
    if (!this.filter && !this.verwandelt) return;
    const auswahlWeg = !!this.verwandelt;
    this.filter = null;
    this.verwandelt = null;
    const inhalt = this.maler?.malt ? this.maler.strichEnden() : null;
    // Die Auswahl läge sonst dort, wo der Inhalt nicht mehr ist. Rückgängig holt beides zusammen zurück.
    const auswahl = auswahlWeg ? this.auswahlSchritt(null) : null;
    if (inhalt) this.merken(auswahl ? gemeinsamerSchritt([inhalt, auswahl]) : inhalt, [this.malziel]);
    else if (auswahl) this.verlauf.dazu(auswahl);
  }
  offenesVerwerfen(): void {
    this.maler?.verwerfen();
    this.filter = null;
    if (this.verwandelt) this.verwandelt = { umfang: this.verwandelt.umfang, lage: lageVon(this.verwandelt.umfang) };
    this.anfordern();
  }
  /** Fertig mit Verschieben: übernehmen und zurück zum Pinsel. */
  verschiebenFertig(): void {
    this.offenesAbschliessen();
    this.werkzeug = 'pinsel';
  }

  // ---------- Ablage, Bilder ----------

  /** Der sichtbare Ausschnitt der Ebene in der Auswahl als Zeichenfläche. */
  private ausschnitt(): HTMLCanvasElement | null {
    this.zeichnungenMalen();
    const z = this.maler?.ebene(this.bild.aktiv);
    if (!this.maler || !z) return null;
    const pixel = this.maler.gl.lesen(z, this.maler.ganz);
    const m = this.auswahl;
    if (m) for (let i = 0; i < pixel.length; i++) pixel[i] = (pixel[i] * m[i >> 2]) / 255;
    return alsFlaeche(pixel, this.bild.breite, this.bild.hoehe);
  }
  kopieren(): void {
    if (this.werkzeug === 'konstruktion' && this.konstruktion.kopieren()) return;
    const c = this.ausschnitt();
    const pixel = c?.getContext('2d')?.getImageData(0, 0, c.width, c.height).data;
    if (!c || !pixel || !umfang(new Uint8Array(pixel.buffer), c.width, c.height, null)) {
      melden(this.hatAuswahl ? M.meldung.auswahlLeer : M.meldung.ebeneLeer(this.aktive.name), 'info');
      return;
    }
    this.konstruktion.ablageVergessen();
    ablage = c;
    this.hatAblage = true;
    // Auch in die Zwischenablage des Systems, wo der Browser das erlaubt; intern geht es immer.
    if ('ClipboardItem' in window) {
      const png = new Promise<Blob>((ok, nein) => c.toBlob((b) => (b ? ok(b) : nein()), 'image/png'));
      void navigator.clipboard?.write([new ClipboardItem({ 'image/png': png })]).catch(() => {});
    }
    melden(M.meldung.kopiert, 'erfolg');
  }
  einfuegen(): void {
    if (this.konstruktion.einfuegen()) this.werkzeugWaehlen('konstruktion');
    else if (ablage) this.bildDazu(ablage, M.ebenen.eingefuegt, false);
  }
  /** Auswahl oder ganze Ebene als Vorlage; null, wenn es nichts zu merken gibt. */
  async alsVorlage(name: string): Promise<Vorlage | null> {
    this.offenesAbschliessen();
    const klein = document.createElement('canvas');
    klein.width = klein.height = VORLAGE_ANSICHT;
    const k = klein.getContext('2d');
    if (!k) return null;
    const einpassen = (r: { x: number; y: number; b: number; h: number }): void => {
      const f = VORLAGE_ANSICHT / Math.max(r.b, r.h, 1);
      k.setTransform(f, 0, 0, f, (VORLAGE_ANSICHT - r.b * f) / 2 - r.x * f, (VORLAGE_ANSICHT - r.h * f) / 2 - r.y * f);
      k.imageSmoothingQuality = 'high';
    };
    const teile = this.auswahl ? null : this.konstruktion.vorlage();
    if (teile) {
      einpassen(teile.rahmen);
      const { massstab } = this.bild;
      malen(k, teile.objekte, { text: (px) => laengeText(px, massstab), bild: (d) => this.mittel.bild(d) });
      return { name, objekte: teile.objekte, schriften: teile.schriften, beigaben: await this.mittel.beigaben(teile.objekte, teile.schriften), klein: await pngAus(klein) };
    }
    const c = this.ausschnitt();
    const z = c?.getContext('2d');
    const u = c && z && umfang(new Uint8Array(z.getImageData(0, 0, c.width, c.height).data.buffer), c.width, c.height, null);
    if (!c || !u) return null;
    const bild = document.createElement('canvas');
    [bild.width, bild.height] = [u.b, u.h];
    bild.getContext('2d')?.drawImage(c, -u.x, -u.y);
    einpassen(u);
    k.drawImage(c, 0, 0);
    return { name, objekte: [], schriften: [], beigaben: new Map(), bild: await pngAus(bild), klein: await pngAus(klein) };
  }
  /** Setzt eine Vorlage in die Mitte; Formen bleiben änderbar, Gemaltes wird Ebene oder beim Konstruieren ein Bild. */
  async vorlageEinsetzen(v: Vorlage): Promise<boolean> {
    if (v.objekte.length) return this.konstruktion.vorlageEinsetzen(v);
    const datei = new Blob([v.bild as BlobPart], { type: 'image/png' });
    if (this.konstruktion.aktiv) return this.konstruktion.bildEinfuegen(datei);
    const bild = await createImageBitmap(datei).catch(() => null);
    if (!bild) return false;
    this.bildDazu(bild, v.name || M.ebenen.eingefuegt);
    bild.close();
    return true;
  }
  /** Zählt mit jedem neuen Referenzbild; das Feld liest dann neu. */
  referenzStand = $state(0);
  /** Verkleinert ein Bild und merkt es als Referenz neben der Leinwand. */
  async referenzSetzen(datei: Blob): Promise<boolean> {
    const bild = await createImageBitmap(datei).catch(() => null);
    if (!bild) return false;
    const k = Math.min(1, REFERENZ_SEITE / Math.max(bild.width, bild.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bild.width * k));
    c.height = Math.max(1, Math.round(bild.height * k));
    c.getContext('2d')?.drawImage(bild, 0, 0, c.width, c.height);
    bild.close();
    const klein = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.88));
    if (!klein) return false;
    const fehler = await this.beilageSchreiben(REFERENZ_DATEI, new Uint8Array(await klein.arrayBuffer()));
    if (fehler) melden(fehlerText(fehler, 'speichern'), 'fehler');
    this.referenzStand++;
    return true;
  }
  /** Bild als neue Ebene, danach gleich zum Zurechtrücken. */
  bildDazu(quelle: CanvasImageSource & { width: number; height: number }, name: string, einpassen = true): void {
    const { breite, hoehe } = this.bild;
    const k = einpassen ? Math.min(1, breite / quelle.width, hoehe / quelle.height) : 1;
    const c = document.createElement('canvas');
    c.width = breite;
    c.height = hoehe;
    const z = c.getContext('2d');
    if (!z) return;
    z.imageSmoothingQuality = 'high';
    z.drawImage(quelle, (breite - quelle.width * k) / 2, (hoehe - quelle.height * k) / 2, quelle.width * k, quelle.height * k);
    this.auswahlAufheben();
    const id = this.ebeneDazu((m, neu) => m.gl.bildSchreiben(m.ebene(neu) as NonNullable<ReturnType<Maler['ebene']>>, c), { name: name.slice(0, 80) });
    if (!id) return;
    this.werkzeug = 'pinsel';
    this.werkzeugWaehlen('verschieben');
  }

  /** Das ganze Bild als PNG oder JPEG in voller Größe. */
  /** Ein JPEG lässt sich auf eine längste Seite verkleinern. */
  async gesamtDatei(art: 'png' | 'jpeg', ohneHintergrund = false, seite = Infinity): Promise<Blob | null> {
    if (!this.maler) return null;
    this.offenesAbschliessen();
    const alt = this.bild;
    if (ohneHintergrund) this.stellen({ ...alt, hintergrundSichtbar: false });
    this.zeichnungenMalen();
    this.maler.zusammensetzen(this.bild.aktiv);
    const pixel = this.maler.gl.lesen(this.maler.gesamt, this.maler.ganz);
    if (ohneHintergrund) this.stellen(alt);
    if (art === 'png') return new Blob([(await this.sicherung.pixelPng(pixel, alt.breite, alt.hoehe)) as BlobPart], { type: 'image/png' });
    const f = Math.min(1, seite / Math.max(alt.breite, alt.hoehe));
    const c = document.createElement('canvas');
    c.width = Math.round(alt.breite * f);
    c.height = Math.round(alt.hoehe * f);
    const k = c.getContext('2d');
    if (!k) return null;
    k.fillStyle = alt.hintergrund;
    k.fillRect(0, 0, c.width, c.height);
    k.drawImage(alsFlaeche(pixel, alt.breite, alt.hoehe), 0, 0, c.width, c.height);
    return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.94));
  }
  /** Mit `masken: 'einrechnen'` zeigt jede Ebene nur noch, was ihre Maske freigibt; sonst liegen Masken als eigene Dateien dabei. */
  async ebenenDateien(masken: 'einrechnen' | 'eigene' = 'einrechnen'): Promise<{ dateien: Map<string, Uint8Array>; gesamt: Uint8Array; klein: Uint8Array } | null> {
    if (!this.maler) return null;
    this.offenesAbschliessen();
    const { breite, hoehe, hintergrund } = this.bild;
    this.zeichnungenMalen();
    const dateien = await this.sicherung.ebenenPng(this.maler);
    if (masken === 'einrechnen') {
      for (const f of flaechen(this.bild)) if (f.art === 'maske') dateien.delete(f.datei);
      for (const e of this.bild.ebenen) {
        const m = e.maske?.an && this.maler.deckung(e.maske.id);
        const z = this.maler.ebene(e.id);
        if (!m || !z) continue;
        const pixel = this.maler.gl.lesen(z, this.maler.ganz);
        for (let i = 0; i < pixel.length; i++) pixel[i] = (pixel[i] * m[i >> 2]) / 255;
        dateien.set(e.datei, await this.sicherung.pixelPng(pixel, breite, hoehe));
      }
    }
    const { r, g, b } = { r: parseInt(hintergrund.slice(1, 3), 16), g: parseInt(hintergrund.slice(3, 5), 16), b: parseInt(hintergrund.slice(5, 7), 16) };
    const flaeche = new Uint8Array(breite * hoehe * 4);
    for (let i = 0; i < flaeche.length; i += 4) flaeche.set([r, g, b, 255], i);
    dateien.set('hintergrund.png', await this.sicherung.pixelPng(flaeche, breite, hoehe));
    this.maler.zusammensetzen(this.bild.aktiv);
    const k = 256 / Math.max(breite, hoehe);
    const [kb, kh] = [Math.round(breite * k), Math.round(hoehe * k)];
    return {
      dateien,
      gesamt: await this.sicherung.pixelPng(this.maler.gl.lesen(this.maler.gesamt, this.maler.ganz), breite, hoehe),
      klein: await this.sicherung.pixelPng(this.maler.vorschau(kb, kh), kb, kh),
    };
  }

  /** Kleines Bild einer Ebene oder des Ganzen auf `c`. */
  kleinZeichnen(c: HTMLCanvasElement, ebene?: string): void {
    if (!this.maler || !this.bereit || !c.width) return;
    const pixel = untrack(() => this.maler?.vorschau(c.width, c.height, ebene));
    if (pixel) c.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(alsGeloest(pixel)), c.width, c.height), 0, 0);
  }
}

/** Kopierte Maske mittig im Blatt; was darüber hinausgeht, fällt weg. */
function inBlatt(m: { b: number; h: number; daten: Uint8Array }, breite: number, hoehe: number): Uint8Array {
  if (m.b === breite && m.h === hoehe) return m.daten;
  const aus = new Uint8Array(breite * hoehe);
  const [dx, dy] = [Math.round((breite - m.b) / 2), Math.round((hoehe - m.h) / 2)];
  const [x0, x1] = [Math.max(0, dx), Math.min(breite, dx + m.b)];
  for (let y = Math.max(0, dy); y < Math.min(hoehe, dy + m.h); y++) aus.set(m.daten.subarray((y - dy) * m.b + x0 - dx, (y - dy) * m.b + x1 - dx), y * breite + x0);
  return aus;
}

async function pngAus(c: HTMLCanvasElement): Promise<Uint8Array> {
  const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
  return new Uint8Array((await b?.arrayBuffer()) ?? new ArrayBuffer(0));
}

function alsGeloest(p: Uint8Array): Uint8Array {
  for (let i = 0; i < p.length; i += 4) {
    const a = p[i + 3];
    if (a && a < 255) for (let k = 0; k < 3; k++) p[i + k] = Math.min(255, (p[i + k] * 255) / a);
  }
  return p;
}
