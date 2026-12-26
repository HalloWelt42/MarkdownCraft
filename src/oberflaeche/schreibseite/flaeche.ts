/**
 * Schreibfläche der Handschrift: verbindet Pointer Events mit dem Stift-Kern (`handschrift/eingabe/gesten.ts`),
 * führt Werkzeuge als Befehle aus und zeichnet.
 *
 * Maßstab (Nutzer, "Quer gleiche Zeilenhöhe"): Eingepasst folgt er der kürzeren Bildschirmseite (`einpassMassstab`),
 * nicht der Breite der Fläche. Beim Drehen bleibt die Schrift so gleich groß und an ihrer Stelle, quer passen mehr
 * Zeilen auf den Schirm.
 *
 * Seiten (`handschrift/seiten.ts`): Die Fläche zeigt immer genau eine Seite des Blatts, ein loses Blatt hat
 * eine oder mehrere gleich große, eine Seite eines Hefts (Stufe 4, `blatt.fest`) ist genau eine. Papier und
 * Schreibfläche enden am Rand der offenen Seite, daneben liegt der Tisch; die Seite wächst beim Schreiben nicht. Ist sie
 * in diesem Maßstab breiter als die Fläche (A4 am iPad mini, A4 quer), passt Einpassen sie in die Breite: Jede Zeile
 * lässt sich ohne seitliches Rollen schreiben, größer zoomen geht mit zwei Fingern. Ein Strich zählt, sobald er die
 * offene Seite berührt, auch wenn er am Rand auf dem Tisch beginnt; ein Strich ganz daneben entsteht nicht. Striche über
 * einer Seitengrenze bleiben ganz, jede Seite zeigt ihren Teil. Kleiner zoomen geht bis zur ganzen Seite
 * (`ganzeSeite`). Geblättert wird von außen (`seiteZeigen`, "+" mit `seiteAnfuegen`); Wischen meldet die Fläche nur
 * (`blaettern`), die Regel dazu steht in `handschrift/blaettern.ts`.
 *
 * Schichten (Blattkoordinaten, gemeinsam per CSS-Transformation verschoben und gezoomt): Papier (SVG), fertige Tinte
 * (`tinte.ts`: Kacheln aus dem Worker, Rückfall SVG), der entstehende Strich (je Bild neu, mit Vorhersagepunkten nur zur
 * Anzeige; bei Kacheln im Vordergrund auf einer Leinwand), Hilfen (Radiererkreis, Lasso, Rahmen der Auswahl).
 * Ereignisse sammeln nur Punkte; gezeichnet wird einmal je `requestAnimationFrame`. Rollen und Zoomen sind reine
 * Transformation, es wird dabei nichts neu gezeichnet.
 *
 * Werkzeuge (Stufe 5): Füller, Bleistift und Marker zeichnen Striche ihrer Art; der Radierer nimmt ganze Striche (mit
 * "Nur Marker" nur Marker); das Lasso wählt mit dem Stift Striche aus (`handschrift/auswahl.ts`). Eine Auswahl zieht nur
 * der Stift (oder die zeichnende Maus); Finger rollen und zoomen wie immer, auch über der Auswahl. Jede Handlung an der
 * Auswahl ist ein Befehl mit Rückgängig.
 *
 * Formen (`formbedienung.ts`): Füller oder Bleistift kurz still halten (`formen.halteMs`, bis `ruhePx`) macht
 * aus dem Strich die ideale Form, solange der Stift liegt, folgt sie ihm. Das Werkzeug Formen begradigt beim Absetzen
 * ("Automatisch") oder zieht die gewählte Art auf. Antippen mit dem Finger (mit dem Werkzeug Formen auch mit dem Stift)
 * wählt eine Form; Griffe und Verschieben ziehen Stift, Finger und Maus. Radierer und Lasso nehmen Formen mit.
 *
 * Radierer, Lasso und das Wählen einer Form wirken nur auf der offenen Seite: Was sie treffen, muss die Seite
 * berühren, und auf dem Tisch daneben (auch dem Bereich der nächsten Seite unter ihr, den der Beschnitt verbirgt) tun sie
 * nichts und zeigen dort auch keinen Radiererkreis und kein Lasso.
 *
 * Buchseite (`handschrift/buchseite.ts`): Das Papier ist das Bild der Seite, die Tinte trägt immer die Farben
 * des Schemas Hell. Die Fläche zeigt die ganze Seite oder so groß wie möglich eine Kachel (`kachelZeigen`). Hat diese
 * einen Zettel, liegt er über der Seite: Was dort entsteht, gehört auf ihn, was unter ihm auf der Seite steht, ist weder
 * zu sehen noch zu treffen (`zuSehen`).
 */
import {
  aufSeiteGehalten, auswahlRahmen, einfuegeVersatz, formenImLasso, formenStaerkePaare, formenUmfaerbenPaare, formenVerschiebenPaare, formKopien,
  gewaehlteFormen, gewaehlteStriche, imLassoGewaehlt, kopien, staerkePaare, umfaerbenPaare, verschiebenPaare,
} from '../../handschrift/auswahl';
import { sichtRahmen, zugeordnet, zuSehen, type Bereich, type Ding, type Kachel } from '../../handschrift/buchseite';
import { Gesten, type Absichten, type Zeiger } from '../../handschrift/eingabe/gesten';
import { punktAus, strichAbschliessen, strichBeginnen, zeigerAnbinden, type LaufenderStrich, type ZeigerBruecke } from '../../handschrift/eingabe/zeiger';
import { aufMarke, endLagen, lageAuf, punktAuf, schnittLagen, streckenVereint, type Anlage, type HilfeLage, type Strecke } from '../../handschrift/zeichenhilfe';
import { Nebenverlauf, type Nebenschritt } from '../../handschrift/nebenverlauf';
import { MM } from '../../handschrift/papier/katalog';
import { formErkennen } from '../../handschrift/formen/erkennen';
import { formTrifft, linienzuege } from '../../handschrift/formen/geometrie';
import { formAus, formGeaendert, type Form, type FormArt, type FormUmriss, type OffeneForm } from '../../handschrift/formen/modell';
import { mitziehenAlle } from '../../handschrift/formen/verbindung';
import { massAusweichen, massNachbarnAusweichen } from '../../handschrift/formen/mass';
import { radiererTrifft, sichtbareBreite } from '../../handschrift/geometrie';
import { farbName, rahmenVon, STRICHARTEN, type Blatt, type Gefuehl, type Papier, type Punkt, type Rahmen, type Strich, type StrichArt } from '../../handschrift/modell';
import {
  befehlBuendel, befehlEntfernen, befehlErsetzen, befehlFormenEntfernen, befehlFormenErsetzen, befehlFormenHinzu, befehlHinzu, befehlKacheln, befehlPapier,
  befehlSeiteAnfuegen, befehlSeitenBis, Verlauf, type Befehl,
} from '../../handschrift/verlauf';
import { amRechtenRand, aufSeite, hoeheAllerSeiten, punktAufSeite, seiteAnfuegbar, seiteBegrenzt, seitenHoehe, seitenRahmen, seitenZahl } from '../../handschrift/seiten';
import { formRahmen } from '../../handschrift/formen/geometrie';
import { zeilenRaster } from '../../handschrift/papier/papier';
import { APP_VARIABLEN, blattPapierSvg, sorteDunkel, tintenVariablen, type TintenSchema } from '../../handschrift/papier/zeichnung';
import { VORGABEN } from '../../handschrift/vorgaben';
import { ablageInhalt, zwischenablage } from '../../handschrift/zwischenablage';
import type { NeuGeladenAnlass } from '../../kern/vertrag';
import { T } from '../../texte/huelle';
import { FormBedienung, type FormGastgeber } from './formbedienung';
import { geraeteFaktor, gerundet, KachelTinte, kachelnMoeglich } from './kacheln';
import { SvgTinte, type Tinte } from './tinte';

const NS = 'http://www.w3.org/2000/svg';
const A = VORGABEN.ansicht;
const L = VORGABEN.lasso;
const FV = VORGABEN.formen;
const BV = VORGABEN.buchseite;

export type Werkzeug = StrichArt | 'radierer' | 'lasso' | 'formen';

/** Art des Werkzeugs Formen: begradigen ("Automatisch") oder eine Art aufziehen. */
export type FormWahl = 'auto' | FormArt;

export interface Wahl {
  werkzeug: Werkzeug;
  /** Farbe und Stärke des gewählten Stifts (beim Werkzeug Formen die des Füllers). */
  farbe: string;
  staerke: number;
  /** Federwinkel (wie er gezeichnet wird, Linkshand schon eingerechnet) und Druckgefühl des Stifts. */
  winkel?: number;
  gefuehl?: Gefuehl;
  /** Durchmesser des Radierers in Pixeln der Fläche. */
  radierer: number;
  /** Der Radierer nimmt nur Marker. */
  nurMarker?: boolean;
  /** Werkzeug Formen: Art (Vorgabe Automatisch) und ob neue Formen gefüllt sind. */
  formArt?: FormWahl;
  fuellung?: boolean;
}

/** Zeichnet das Werkzeug Striche (sonst radiert oder wählt es)? */
export function istStift(w: Werkzeug): w is StrichArt {
  return (STRICHARTEN as readonly string[]).includes(w);
}

export interface FlaechenRueckmeldung {
  /** Das Blatt hat sich durch einen Befehl geändert (speichern). */
  geaendert(): void;
  /** Rückgängig, Wiederholen oder Zoom haben sich geändert (Leiste neu zeichnen). */
  zustand(): void;
  /** Kurzer Hinweis über der Fläche (Zoom in Prozent, Rückgängig). */
  hinweis(text: string): void;
  /** Zur nächsten (1) oder vorigen (-1) Seite gewischt (Stufe 3); wohin das führt, regelt die Schreibseite. */
  blaettern?(richtung: 1 | -1): void;
  /**
   * Auswahl des Lassos geändert: Rahmen in Pixeln der Fläche (für das Menü der Auswahl), null ohne Auswahl oder
   * während sie gezogen wird.
   */
  auswahl?(rahmen: Rahmen | null): void;
  /** Gewählte Form geändert: sie und ihr Rahmen in Pixeln der Fläche, null ohne Wahl oder während des Ziehens. */
  form?(wahl: { form: Form; rahmen: Rahmen; verbunden: boolean } | null): void;
  /** Ein Strich mit dem gewählten Stift ist fertig ("zuletzt benutzt"). */
  gezeichnet?(art: StrichArt): void;
  /** Doppeltippen mit dem Stift: wechselt zum Radierer und zurück; false, wenn es abgeschaltet ist. */
  radiererWechsel?(): boolean;
  /** Ein Finger drückt lange auf einen Strich (Farbe vom Blatt): true, wenn seine Farbe übernommen wurde. */
  vomBlatt?(strich: Strich): boolean;
  /**
   * Lage des sichtbaren eigenen Papiers in Pixeln der Fläche (Register, Lesezeichen und Ecken des Kalenders
   * liegen am Rand des Buchs), null ohne eigenes Papier.
   */
  papierLage?(rahmen: Rahmen | null): void;
  /** Buchseite: wie viel größer als in der Ansicht der ganzen Seite sie steht, und die offene Kachel in Pixeln der Fläche. */
  buchAnsicht?(sicht: { fach: number; kachel: Rahmen | null }): void;
}

/** Freier Rand um eigenes Papier in Pixeln der Fläche (der Tisch, auf dem das Buch liegt). */
export interface PapierRand {
  oben: number;
  rechts: number;
  unten: number;
  links: number;
}

const OHNE_RAND: PapierRand = { oben: 0, rechts: 0, unten: 0, links: 0 };

/** Eine Linie, die gerade an einer Kante der Hilfe entsteht (Lagen auf der Kante in CSS-Pixeln der Fläche). */
interface LinealZug {
  anlage: Anlage;
  anfang: number;
  ende: number;
  /** Stift, Farbe und Beginn; als Strich gezeichnet hat die Linie gleich ihre fertigen Enden. */
  laufend: LaufenderStrich;
  /** Breite, die der Stift hier zeichnet (Blattpixel); so breit wird die Linie mit Längenangabe. */
  breite: number;
  /** Profil Mathematik und Geometrie: Die Linie wird eine Form mit ihrer Länge daneben. */
  alsForm: boolean;
}

/** Die neue Strecke mit allen passenden, die sie berührt, zusammenwachsen lassen (auch über mehrere hinweg). */
function vereinen<T>(neu: Strecke, kandidaten: readonly T[], strecke: (x: T) => Strecke, toleranz: number): { strecke: Strecke; alte: T[] } {
  let s = neu;
  const alte: T[] = [];
  let weiter = true;
  while (weiter) {
    weiter = false;
    for (const k of kandidaten) {
      if (alte.includes(k)) continue;
      const v = streckenVereint(strecke(k), s, toleranz);
      if (!v) continue;
      s = v;
      alte.push(k);
      weiter = true;
    }
  }
  return { strecke: s, alte };
}

/**
 * Lineal oder Geodreieck über der Fläche (`zeichenhilfe.svelte.ts`): Finger und Maus bewegen es, ein Strich,
 * der an einer Kante beginnt, läuft an ihr entlang. Orte in CSS-Pixeln der Fläche.
 */
/** Meldet eine Änderung an Lage oder Sichtbarkeit der Hilfe; `buendel` fasst kurze Folgen zusammen. */
export type HilfeAenderung = (vorher: HilfeLage | null, nachher: HilfeLage | null, buendel?: string) => void;

export interface HilfeZugang {
  /** Wer die Änderungen bekommt; null meldet ab, aber nur, wenn `wer` gerade angemeldet ist. */
  beobachten(wer: object, melden: HilfeAenderung | null): void;
  /** Setzt die Lage aus dem Rückgängig-Stapel, ohne es als neue Änderung zu melden. */
  lageSetzen(lage: HilfeLage | null): void;
  greifen(id: number, p: { x: number; y: number }): boolean;
  weiter(id: number, p: { x: number; y: number }): void;
  los(id: number): void;
  /**
   * Die Kante, an der ein Strich mit dieser halben Breite (CSS-Pixel) anliegt, wenn er hier beginnt; `mmPx` ist ein
   * Millimeter des Blatts auf dem Schirm (für das Raster der Länge).
   */
  anlage(p: { x: number; y: number }, halbeBreite: number, mmPx: number): Anlage | null;
  /** Profil Mathematik und Geometrie: Ein Strich am Lineal wird eine Linie mit Längenangabe. */
  readonly mathematik: boolean;
  /** Mausrad über der Hilfe dreht sie (fein in Zehntelgrad); true, wenn es gewirkt hat. */
  rad(p: { x: number; y: number }, richtung: 1 | -1, fein: boolean): boolean;
}

interface Ansicht {
  x: number;
  y: number;
  z: number;
}

function klemme(w: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, w));
}

/**
 * Zoom des eingepassten Blatts: Blattbreite über die kürzere Bildschirmseite, höchstens über die Breite der Fläche
 * (schmales Fenster, geteilter Bildschirm) und höchstens `einpassenHoechstens`. Hängt nicht an der Lage des Geräts und
 * nicht an der Breite eines einzelnen Blatts (ein quer gewachsenes Blatt schreibt hochkant gleich groß weiter und
 * rollt dann seitwärts). Ohne Maße (kein Layout) gilt die Breite des Blatts.
 */
export function einpassMassstab(flaecheBreite: number, bildschirm: { width: number; height: number } | null): number {
  const breite = VORGABEN.blatt.breite;
  const kurz = bildschirm && bildschirm.width > 0 && bildschirm.height > 0 ? Math.min(bildschirm.width, bildschirm.height) : Infinity;
  const sichtbar = Math.min(flaecheBreite > 0 ? flaecheBreite : breite, kurz);
  return Math.min(sichtbar / breite, A.einpassenHoechstens);
}

/** Zettel einer Kachel wie im Entwurf: Schatten, heller Grund, Karo (im dunklen Modus wie die Buchseite gedämpft). */
function zettelSvg(z: Bereich | undefined): string {
  if (!z) return '';
  const karo = BV.zettelKaro;
  let linien = '';
  for (let x = z.x + karo; x < z.x + z.w; x += karo) linien += `M${x} ${z.y}v${z.h}`;
  for (let y = z.y + karo; y < z.y + z.h; y += karo) linien += `M${z.x} ${y}h${z.w}`;
  const flaeche = (dx: number, dy: number, stil: string) => `<rect x="${z.x + dx}" y="${z.y + dy}" width="${z.w}" height="${z.h}" rx="3" style="${stil}"/>`;
  return `${flaeche(3, 5, 'fill:#000;opacity:.16')}${flaeche(0, 0, 'fill:light-dark(#fffdf2, #e0dfd5)')}<path d="${linien}" style="fill:none;stroke:light-dark(#c9dbe6, #b1c1ca);stroke-width:.8"/>`;
}

let instanzen = 0;

export class Schreibflaeche implements Absichten {
  readonly verlauf = new Verlauf();
  /** Lineal, Geodreieck und Einträge im Kalender lassen sich mit derselben Taste zurücknehmen wie Striche. */
  readonly nebenVerlauf = new Nebenverlauf();
  readonly gesten: Gesten;
  blatt: Blatt;
  wahl: Wahl;
  private ansicht: Ansicht = { x: 0, y: 0, z: 1 };
  /** Zoom entspricht dem eingepassten Maßstab (dann folgt er Fläche und Bildschirm, `einpassMassstab`). */
  private eingepasst = true;
  /** Waagrechter Versatz beim Wischen zum Blättern (nur Anzeige). */
  private wischVersatz = 0;
  /** Unten so viel Platz (Pixel der Fläche), etwa über der Leiste zum Blättern: Die Seite rollt bis darüber. */
  private untenRaum = 0;
  private rand: PapierRand = OHNE_RAND;
  /**
   * Eigenes Papier statt der Vorlage des Blatts (Notizkalender): liefert das SVG für Breite und Höhe in
   * Blattpixeln. Mit ihm passt die Fläche die ganze Seite ein (oder die halbe, `haelfte`).
   */
  private papierEigen: ((breite: number, hoehe: number) => string) | null = null;
  /** Nur eine Hälfte des Blatts eingepasst (Doppelseite hochkant): die linke oder die rechte. */
  private haelfteSicht: 'links' | 'rechts' | null = null;
  /** Ebene über dem Blatt in Blattpixeln (bewegt sich mit Zoom und Rollen), etwa getippte Einträge. */
  private ebeneEl: HTMLElement | null = null;
  /** Offene Kachel einer Buchseite; null zeigt die ganze Seite. */
  private kachelId: string | null = null;
  /** Bild der Buchseite; liegt als eigene Schicht unter Zettel und Tinte. */
  private readonly buchEl: HTMLDivElement | null = null;
  /** Offene Seite des Blatts (0 die erste). */
  private seiteIndex = 0;
  private readonly seiteEl: HTMLDivElement;
  private readonly welt: HTMLDivElement;
  private readonly blattEl: HTMLDivElement;
  private readonly fertig: SVGSVGElement;
  /** Schema, dessen Tinte das Papier gerade braucht (`tintenFarbenSetzen`); null: das der App. */
  private tintenSchema: TintenSchema | null = null;
  private readonly papierEl: SVGGElement;
  private readonly live: SVGSVGElement;
  private readonly hilfe: SVGSVGElement;
  private readonly radiererEl: SVGCircleElement;
  private readonly lassoEl: SVGPathElement;
  private readonly auswahlEl: SVGRectElement;
  private readonly tinte: Tinte;
  private readonly kennung = `kt-papier-${++instanzen}`;
  private bruecke: ZeigerBruecke | null = null;
  private laufend: LaufenderStrich | null = null;
  /** Lineal oder Geodreieck. */
  private hilfeZugang: HilfeZugang | null = null;

  get zeichenhilfe(): HilfeZugang | null {
    return this.hilfeZugang;
  }

  set zeichenhilfe(h: HilfeZugang | null) {
    if (h === this.hilfeZugang) return;
    this.hilfeZugang?.beobachten(this, null);
    this.hilfeZugang = h;
    h?.beobachten(this, (vorher, nachher, buendel) => this.hilfeGeaendert(vorher, nachher, buendel));
  }

  /** Rückgängig hat etwas zurückzunehmen, im Blatt oder bei Lineal und Geodreieck. */
  get kannRueckgaengig(): boolean {
    return this.verlauf.kannRueckgaengig || this.nebenVerlauf.kannRueckgaengig;
  }

  get kannWiederholen(): boolean {
    return this.verlauf.kannWiederholen || this.nebenVerlauf.kannWiederholen;
  }

  /** Ein Schritt neben dem Blatt, der sich mit Rückgängig zurücknehmen lässt (Kalender, Lineal). */
  nebenSchritt(schritt: Nebenschritt): void {
    this.nebenVerlauf.merken(schritt, this.verlauf.tiefe);
    this.melde.zustand();
  }

  private hilfeGeaendert(vorher: HilfeLage | null, nachher: HilfeLage | null, buendel?: string): void {
    this.nebenSchritt({ zurueck: () => this.hilfeZugang?.lageSetzen(vorher), tun: () => this.hilfeZugang?.lageSetzen(nachher), buendel });
  }
  /** Linie, die gerade an einer Kante der Hilfe entsteht; fest wird sie erst beim Absetzen. */
  private linealZug: LinealZug | null = null;
  /** Der laufende Strich wird beim Halten zur Form (`haltbar`) bzw. beim Absetzen begradigt (Werkzeug Formen). */
  private laufendWird = { haltbar: false, begradigen: false };
  /** Ruhepunkt des Stifts (Pixel der Fläche) und Uhr bis zum Begradigen. */
  private halten: { x: number; y: number; uhr: ReturnType<typeof setTimeout> } | null = null;
  /** Halten mit Füller oder Bleistift macht Formen (Menü "Formen beim Halten"). */
  private formenBeimHalten = true;
  readonly formen: FormBedienung;
  private radieren: Map<string, Strich | Form> | null = null;
  /** Lasso, das der Stift gerade zieht (Blattpixel), und der Weg auf dem Schirm (Tippen oder Lasso?). */
  private lasso: { punkte: { x: number; y: number }[]; weg: number; letzter: { x: number; y: number } } | null = null;
  /** Gewählte Striche (Kennungen) und ihr Rahmen in Blattpixeln. */
  private auswahl = new Set<string>();
  private auswahlR: Rahmen | null = null;
  /** Die Auswahl wird gezogen: Start im Blatt und Versatz. */
  private ziehen: { start: { x: number; y: number }; dx: number; dy: number } | null = null;
  private bildAngefordert = 0;
  private ausrollenBild = 0;
  private uebergangUhr: ReturnType<typeof setTimeout> | undefined;
  private zoomUhr: ReturnType<typeof setTimeout> | undefined;
  private readonly abmelden: (() => void)[] = [];

  constructor(
    private readonly el: HTMLElement,
    blatt: Blatt,
    wahl: Wahl,
    private readonly melde: FlaechenRueckmeldung,
    einstellung: { lesen: boolean; mausZeichnet: boolean; blaettern?: boolean },
  ) {
    this.verlauf.nachNeuemSchritt = () => this.nebenVerlauf.vorVerwerfen();
    this.blatt = blatt;
    this.wahl = wahl;
    this.gesten = new Gesten(this, einstellung);
    el.classList.add('sf-flaeche');
    el.innerHTML = `<div class="sf-welt"><div class="sf-seite" aria-hidden="true"></div><div class="sf-blatt">
        <svg class="sf-fertig" xmlns="${NS}"><g class="sf-papier"></g><g class="sf-tinte"></g></svg>
        <div class="sf-kacheln" aria-hidden="true"></div>
        <svg class="sf-live" xmlns="${NS}" aria-hidden="true"><path/></svg>
        <svg class="sf-hilfe" xmlns="${NS}" aria-hidden="true"><rect class="sf-auswahl" hidden/><path class="sf-lasso" hidden/><circle class="sf-radierer" hidden/></svg>
      </div></div><canvas class="sf-vorne" aria-hidden="true"></canvas>`;
    this.welt = el.querySelector('.sf-welt') as HTMLDivElement;
    this.blattEl = el.querySelector('.sf-blatt') as HTMLDivElement;
    this.seiteEl = el.querySelector('.sf-seite') as HTMLDivElement;
    this.fertig = el.querySelector('.sf-fertig') as SVGSVGElement;
    this.papierEl = el.querySelector('.sf-papier') as SVGGElement;
    this.live = el.querySelector('.sf-live') as SVGSVGElement;
    this.hilfe = el.querySelector('.sf-hilfe') as SVGSVGElement;
    this.radiererEl = el.querySelector('.sf-radierer') as SVGCircleElement;
    this.lassoEl = el.querySelector('.sf-lasso') as SVGPathElement;
    this.auswahlEl = el.querySelector('.sf-auswahl') as SVGRectElement;
    if (blatt.buch) {
      this.buchEl = document.createElement('div');
      this.buchEl.className = 'sf-buch';
      this.blattEl.prepend(this.buchEl);
      this.blattEl.classList.add('sf-mit-buch');
    }
    this.formen = new FormBedienung(this.formGastgeber(), this.hilfe);
    const vorne = el.querySelector('.sf-vorne') as HTMLCanvasElement;
    if (kachelnMoeglich()) {
      this.tinte = new KachelTinte(el.querySelector('.sf-kacheln') as HTMLDivElement, vorne, (bereit) => (el.dataset.bereit = bereit ? 'ja' : 'nein'));
      el.dataset.bereit = 'nein';
    } else {
      vorne.remove();
      this.tinte = new SvgTinte(el.querySelector('.sf-tinte') as SVGGElement, this.live.querySelector('path') as SVGPathElement);
      el.dataset.bereit = 'ja';
    }
    el.dataset.maler = this.tinte.art;
    this.anbinden();
    this.werkzeugGesetzt();
    this.alles();
    this.einpassen(false);
  }

  zerstoeren(): void {
    this.zeichenhilfe = null;
    this.haltenAus();
    cancelAnimationFrame(this.bildAngefordert);
    cancelAnimationFrame(this.ausrollenBild);
    clearTimeout(this.uebergangUhr);
    clearTimeout(this.zoomUhr);
    for (const ab of this.abmelden) ab();
    this.tinte.zerstoeren();
    this.el.innerHTML = '';
  }

  /** Wie die Tinte gezeichnet wird (`worker`, `haupt` oder `svg`). */
  get maler(): string {
    return this.tinte.art;
  }

  /** Das Farbschema hat gewechselt (Kacheln in den neuen Farben). */
  farbenNeu(): void {
    this.tinte.farbenNeu(this.tintenSchema);
  }

  /** Auf dunklem Papier schreibt die Tinte in den Farben des Schemas Dunkel, im Buch in denen von Hell (SVG über Variablen, Kacheln neu). */
  private tintenFarbenSetzen(): void {
    const schema: TintenSchema | null = this.blatt.buch ? 'hell' : sorteDunkel(this.blatt.papier.sorte) ? 'dunkel' : null;
    if (schema === this.tintenSchema) return;
    this.tintenSchema = schema;
    for (const [name, wert] of tintenVariablen(schema ?? 'hell')) {
      if (schema) this.blattEl.style.setProperty(name, wert);
      else this.blattEl.style.removeProperty(name);
    }
    this.tinte.farbenNeu(schema);
  }

  // ---------- Blatt und Darstellung ----------

  /**
   * Anderer Stand desselben Blatts von außen (Sync, Zusammenführung, "Nicht speichern"): Lage bleibt, der Verlauf bleibt
   * über die Kennungen gültig, und gewählt bleibt, was es im neuen Stand noch gibt. Nach "Nicht speichern"
   * (`verworfen`) steht der Verlauf wieder an seiner Speichermarke.
   */
  blattSetzen(blatt: Blatt, anlass: NeuGeladenAnlass = 'aussen'): void {
    this.blatt = blatt;
    if (anlass === 'verworfen') this.verlauf.zurSpeichermarke(blatt);
    else this.verlauf.anpassen(blatt);
    this.formen.pruefen();
    this.kachelPruefen();
    this.alles();
    this.klemmen();
    this.anwenden();
    this.melde.zustand();
  }

  /**
   * Nur das Symbol im Kopf ist anders (etwa über den Seitenbaum gesetzt): Striche, Verlauf, Auswahl und Lage
   * bleiben; gezeichnet wird das Symbol nicht.
   */
  symbolSetzen(symbol: string | undefined): void {
    if (symbol) this.blatt.symbol = symbol;
    else delete this.blatt.symbol;
  }

  set lesen(an: boolean) {
    this.gesten.einstellung.lesen = an;
  }

  set mausZeichnet(an: boolean) {
    this.gesten.einstellung.mausZeichnet = an;
  }

  /** Halten mit Füller oder Bleistift macht Formen (abschaltbar im Menü). */
  set formenHalten(an: boolean) {
    this.formenBeimHalten = an;
  }

  werkzeugGesetzt(): void {
    this.el.dataset.werkzeug = this.wahl.werkzeug;
    if (this.wahl.werkzeug !== 'radierer') this.radiererEl.setAttribute('hidden', '');
    if (this.wahl.werkzeug !== 'lasso') this.auswahlAufheben();
    if (this.wahl.werkzeug === 'lasso' || this.wahl.werkzeug === 'radierer') this.formen.abwaehlen();
  }

  /** Angezeigte Höhe: alle Seiten (die letzte eines älteren Blatts ganz, auch wenn die Datei kürzer ist). */
  private anzeigeHoehe(): number {
    return hoeheAllerSeiten(this.blatt);
  }

  /** Angezeigte Breite: die der Seite. */
  private anzeigeBreite(): number {
    return this.blatt.breite;
  }

  /** Offene Seite in Blattpixeln. */
  private seiteR(): Rahmen {
    const buch = this.blatt.buch;
    if (!buch) return seitenRahmen(this.blatt, this.seiteIndex);
    const kachel = this.kachel;
    return { x0: 0, y0: 0, x1: this.blatt.breite, y1: Math.max(buch.hoehe, kachel?.zettel ? sichtRahmen(kachel).y1 : 0) };
  }

  /** Offene Seite (0 die erste) und Anzahl der Seiten. */
  get seite(): number {
    return this.seiteIndex;
  }

  get seiten(): number {
    return seitenZahl(this.blatt);
  }

  private groesseSetzen(): void {
    const b = this.anzeigeBreite();
    const h = this.anzeigeHoehe();
    const s = this.seiteR();
    this.blattEl.style.width = `${b}px`;
    this.blattEl.style.height = `${h}px`;
    // Nur die offene Seite ist zu sehen; ihr Rand liegt als eigene Schicht darunter (der Beschnitt nähme ihn mit).
    this.blattEl.style.clipPath = `inset(${s.y0}px 0 ${Math.max(0, h - s.y1)}px 0)`;
    this.seiteEl.style.top = `${s.y0}px`;
    this.seiteEl.style.width = `${s.x1 - s.x0}px`;
    this.seiteEl.style.height = `${this.blatt.buch?.hoehe ?? s.y1 - s.y0}px`;
    if (this.buchEl) this.buchEl.style.height = `${this.blatt.buch?.hoehe ?? 0}px`;
    this.el.dataset.seite = String(this.seiteIndex + 1);
    this.el.dataset.seiten = String(this.seiten);
    this.blattEl.classList.toggle('sf-fest', this.blatt.fest);
    this.blattEl.style.setProperty('--sf-zoom', String(this.ansicht.z));
    for (const svg of [this.fertig, this.live, this.hilfe]) {
      svg.setAttribute('viewBox', `0 0 ${b} ${h}`);
      svg.setAttribute('width', String(b));
      svg.setAttribute('height', String(h));
    }
    // Linien bleiben bei jedem Zoom einen Bildschirmpixel stark (sonst verschwimmen sie klein gezoomt).
    const staerke = Math.round((1 / this.ansicht.z) * 100) / 100;
    this.papierEl.innerHTML = this.blatt.buch
      ? zettelSvg(this.kachel?.zettel)
      : this.papierEigen
      ? this.papierEigen(b, h)
      : blattPapierSvg({ ...this.blatt, breite: b, hoehe: h }, { ziel: 'ansicht', app: APP_VARIABLEN, grund: true, mindestensPx: staerke, kennung: this.kennung });
    if (this.ebeneEl) {
      this.ebeneEl.style.width = `${b}px`;
      this.ebeneEl.style.height = `${h}px`;
    }
    this.tintenFarbenSetzen();
    this.tinteAnsicht(true);
    // Griffe sind auf dem Schirm bei jedem Zoom gleich groß.
    this.formen?.zeigen();
  }

  /** Die Tinte erfährt Lage, Zoom und Größe; `ruhig`: der Zoom steht. */
  private tinteAnsicht(ruhig: boolean): void {
    const a = this.ansicht;
    this.tinte.ansicht(
      { x: a.x, y: a.y, z: a.z, wisch: this.wischVersatz },
      { breite: this.anzeigeBreite(), hoehe: this.anzeigeHoehe(), seite: this.seiteR(), flaecheBreite: this.el.clientWidth, flaecheHoehe: this.el.clientHeight },
      ruhig,
    );
  }

  /** Alle Striche an die Tinte (Laden, nach jedem Befehl); sie vergleicht selbst, was sich geändert hat. */
  private alles(): void {
    this.seitePruefen();
    this.groesseSetzen();
    this.tinteSetzen();
    this.zaehlen();
    if (this.auswahl.size) this.auswahlZeigen();
  }

  private tinteSetzen(): void {
    const { buch, striche, formen } = this.blatt;
    if (!buch) this.tinte.setzen(striche, formen);
    else this.tinte.setzen(striche.filter((s) => this.zuSehen(s)), formen.filter((f) => this.zuSehen(f)));
  }

  /** Anzahl der Striche und Formen an der Fläche (für Messungen und Prüfungen). */
  private zaehlen(): void {
    this.el.dataset.striche = String(this.blatt.striche.length);
    this.el.dataset.formen = String(this.blatt.formen.length);
  }

  // ---------- Seiten ----------

  /** Gibt es die offene Seite nicht mehr (Rückgängig nach "+", ein Stand von außen), gilt die letzte, oben an ihr. */
  private seitePruefen(): void {
    const i = seiteBegrenzt(this.blatt, this.seiteIndex);
    if (i === this.seiteIndex) return;
    this.seiteIndex = i;
    this.ansicht.y = -this.seiteR().y0 * this.ansicht.z;
    this.klemmen();
    this.anwenden();
  }

  /** Seite `i` (0 die erste) zeigen, oben an ihr, im selben Zoom; Auswahl und gewählte Form bleiben auf ihrer Seite. */
  seiteZeigen(i: number): void {
    this.laufendAbschliessen();
    this.ausrollenAnhalten();
    this.auswahlAufheben();
    this.formen.abwaehlen();
    this.seiteIndex = seiteBegrenzt(this.blatt, i);
    this.wischVersatz = 0;
    this.ansicht.y = -this.seiteR().y0 * this.ansicht.z;
    this.klemmen();
    this.anwenden();
    this.groesseSetzen();
    this.melde.zustand();
  }

  /** "+": eine Seite anfügen (ein Schritt mit Rückgängig) und sie zeigen. */
  seiteAnfuegen(): void {
    if (!seiteAnfuegbar(this.blatt)) return;
    this.laufendAbschliessen();
    this.ausfuehren(befehlSeiteAnfuegen());
    this.seiteZeigen(this.seiten - 1);
  }

  // ---------- Buchseite ----------

  /** Die offene Kachel, wie sie gerade auf dem Blatt steht. */
  get kachel(): Kachel | null {
    return this.kachelId === null ? null : (this.blatt.buch?.kacheln.find((k) => k.id === this.kachelId) ?? null);
  }

  /** Auf einer Buchseite: gehört das Ding zu dem, was offen ist? Sonst ist alles auf der Seite zu sehen. */
  private zuSehen(d: Ding): boolean {
    return !this.blatt.buch || zuSehen(d, this.kachel);
  }

  /** Neues und Verschobenes gehört dorthin, wo es liegt: auf den Zettel oder auf die Seite. */
  private zugeordnet<T extends Ding>(d: T): T {
    return this.blatt.buch ? zugeordnet(d, this.kachel) : d;
  }

  /** Eine Kachel so groß wie möglich zeigen; null zeigt die ganze Seite. */
  kachelZeigen(id: string | null): void {
    if (!this.blatt.buch) return;
    this.laufendAbschliessen();
    this.ausrollenAnhalten();
    this.auswahlAufheben();
    this.formen.abwaehlen();
    this.kachelId = id;
    this.einpassen(true);
    this.alles();
    this.melde.zustand();
  }

  /** Kacheln oder Zettel ändern: ein Schritt mit Rückgängig. */
  kachelnSetzen(kacheln: readonly Kachel[]): void {
    if (!this.blatt.buch) return;
    this.laufendAbschliessen();
    this.ausfuehren(befehlKacheln(kacheln));
    if (this.eingepasst) this.einpassen(true);
  }

  /** Bild der Buchseite; ein größeres löst das kleinere ab, sobald es fertig ist (nichts blinkt). */
  async buchbildSetzen(adresse: string): Promise<void> {
    const ort = this.buchEl;
    if (!ort) return;
    const bild = new Image();
    bild.alt = '';
    bild.draggable = false;
    bild.src = adresse;
    await bild.decode();
    ort.append(bild);
    while (ort.childElementCount > 1) ort.firstElementChild?.remove();
  }

  /** Feld der Fläche über der Fußleiste, in dem die Buchseite steht. */
  private buchFeld(): { breite: number; hoehe: number } {
    return { breite: this.el.clientWidth, hoehe: this.el.clientHeight - BV.fussPlatz };
  }

  /** Maßstab, in dem die ganze Buchseite zu sehen ist. */
  private buchseiteGanz(): number {
    const feld = this.buchFeld();
    const z = Math.min((feld.breite - 2 * BV.seitenRand) / this.blatt.breite, (feld.hoehe - 1.5 * BV.seitenRand) / (this.blatt.buch?.hoehe ?? 1));
    return z > 0 ? z : 1;
  }

  /** Was eingepasst wird: die offene Kachel mit etwas Rand, sonst die ganze Seite. */
  private buchPassend(): { z: number; mitte: { x: number; y: number } } {
    const kachel = this.kachel;
    if (!kachel) return { z: this.buchseiteGanz(), mitte: { x: this.blatt.breite / 2, y: (this.blatt.buch?.hoehe ?? 0) / 2 } };
    const r = sichtRahmen(kachel);
    const feld = this.buchFeld();
    const z = Math.min(feld.breite / (r.x1 - r.x0 + 2 * BV.kachelRand), feld.hoehe / (r.y1 - r.y0 + 2 * BV.kachelRand), A.zoomMax);
    return { z: z > 0 ? z : 1, mitte: { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 } };
  }

  /** Die ganze Seite steht mittig, eine Kachel darf bis an ihren Rand in die Mitte rücken (Aufgaben am Seitenrand). */
  private buchKlemmen(): void {
    const a = this.ansicht;
    const s = this.seiteR();
    const feld = this.buchFeld();
    const achse = (lage: number, von: number, bis: number, platz: number): number => {
      const groesse = (bis - von) * a.z;
      if (this.kachel) return klemme(lage, platz / 2 - bis * a.z, platz / 2 - von * a.z);
      return groesse <= platz ? (platz - groesse) / 2 - von * a.z : klemme(lage, platz - bis * a.z, -von * a.z);
    };
    a.x = achse(a.x, s.x0, s.x1, feld.breite);
    a.y = achse(a.y, s.y0, s.y1, feld.hoehe);
  }

  // ---------- Ansicht ----------

  /**
   * Eigenes Papier: `zeichnen` liefert das SVG des Papiers; die Fläche passt dann die ganze Seite ein, mit
   * `haelfte` nur deren linke oder rechte Hälfte. `null` kehrt zur Vorlage des Blatts zurück.
   */
  eigenesPapier(zeichnen: ((breite: number, hoehe: number) => string) | null, haelfte: 'links' | 'rechts' | null = null): void {
    const neuEinpassen = !!zeichnen !== !!this.papierEigen || (zeichnen ? haelfte : null) !== this.haelfteSicht;
    this.papierEigen = zeichnen;
    this.haelfteSicht = zeichnen ? haelfte : null;
    // Nur ein anderer Ausschnitt passt neu ein; neue Einträge zeichnen das Papier, die Lage bleibt.
    if (neuEinpassen) this.einpassen(true);
    else this.groesseSetzen();
  }

  /** Eigenes Papier neu zeichnen (etwa nach geänderten Einträgen oder einem neuen Tag). */
  eigenesPapierNeu(): void {
    this.groesseSetzen();
  }

  /** Hochkant die andere Hälfte des eigenen Papiers zeigen (Blättern im Kalender). */
  eigenesPapierHaelfte(h: 'links' | 'rechts'): void {
    if (!this.papierEigen || this.haelfteSicht === h) return;
    this.laufendAbschliessen();
    this.auswahlAufheben();
    this.haelfteSicht = h;
    this.einpassen(true);
    this.melde.zustand();
  }

  get haelfte(): 'links' | 'rechts' | null {
    return this.haelfteSicht;
  }

  /** Ebene über dem Blatt: liegt in der Welt, folgt Zoom und Rollen, hat die Größe des Blatts in Blattpixeln. */
  ebeneSetzen(el: HTMLElement | null): void {
    this.ebeneEl?.remove();
    this.ebeneEl = el;
    if (!el) return;
    el.classList.add('sf-ebene');
    this.welt.append(el);
    this.groesseSetzen();
  }

  /** Eingepasster Maßstab; eine Seite, die breiter wäre als die Fläche, passt in die Breite. */
  private passend(): number {
    const vw = this.el.clientWidth;
    if (this.blatt.buch) return this.buchPassend().z;
    if (this.papierEigen) {
      // Eigenes Papier: die ganze Seite (oder Hälfte) sichtbar, im freien Rand des Tischs und über dem Platz unten.
      const { breite: fb, hoehe: fh } = this.papierFeld();
      const breite = this.haelfteSicht ? this.blatt.breite / 2 : this.blatt.breite;
      return fb > 0 && fh > 0 ? Math.min(fb / breite, fh / seitenHoehe(this.blatt)) : 1;
    }
    const z = einpassMassstab(vw, typeof screen !== 'undefined' ? screen : null);
    return vw > 0 ? Math.min(z, vw / this.blatt.breite) : z;
  }

  get zoom(): number {
    return this.ansicht.z;
  }

  /** Zoom, in dem die ganze Seite in die Fläche passt (über dem Platz unten). */
  private ganzerMassstab(): number {
    const vw = this.el.clientWidth;
    const vh = this.el.clientHeight - this.untenRaum;
    if (this.blatt.buch) return this.buchseiteGanz();
    if (vw <= 0 || vh <= 0) return this.passend();
    return Math.min(this.passend(), vw / this.blatt.breite, vh / seitenHoehe(this.blatt));
  }

  /** Ganze Seite zeigen (Menü), oben an der Seite. */
  ganzeSeite(): void {
    const z = this.ganzerMassstab();
    this.ansicht = { z, x: 0, y: -this.seiteR().y0 * z };
    this.eingepasst = Math.abs(z - this.passend()) < 0.001;
    this.weich();
    this.klemmen();
    this.anwenden();
    this.groesseSetzen();
    this.melde.zustand();
  }

  /** Feld für eigenes Papier: die Fläche ohne Rand und ohne den Platz unten. */
  private papierFeld(): { x: number; y: number; breite: number; hoehe: number } {
    const r = this.rand;
    const unten = Math.max(r.unten, this.untenRaum);
    return { x: r.links, y: r.oben, breite: this.el.clientWidth - r.links - r.rechts, hoehe: this.el.clientHeight - r.oben - unten };
  }

  /** Freier Rand um eigenes Papier (Kalender: Platz für die Register); eingepasst bleibt es eingepasst. */
  set papierRand(r: PapierRand | null) {
    const neu = r ?? OHNE_RAND;
    const alt = this.rand;
    if (alt.oben === neu.oben && alt.rechts === neu.rechts && alt.unten === neu.unten && alt.links === neu.links) return;
    this.rand = neu;
    if (this.papierEigen) this.groesseGeaendert();
  }

  /** Platz unten in Pixeln der Fläche (Leiste zum Blättern); die Ansicht hält ihn frei. */
  set platzUnten(px: number) {
    if (Math.abs(px - this.untenRaum) < 0.5) return;
    this.untenRaum = px;
    this.klemmen();
    this.anwenden();
  }

  /** Eingepasster Maßstab am linken Rand; `oben` false behält die Stelle im Blatt (Drehen, Größe geändert). */
  einpassen(weich = false, oben = true): void {
    const z = this.passend();
    const blattOben = oben ? this.seiteR().y0 : -this.ansicht.y / this.ansicht.z;
    this.ansicht = { z, x: this.haelfteSicht === 'rechts' ? -(this.blatt.breite / 2) * z : 0, y: -blattOben * z };
    if (this.blatt.buch) {
      const { mitte } = this.buchPassend();
      const feld = this.buchFeld();
      this.ansicht = { z, x: feld.breite / 2 - mitte.x * z, y: feld.hoehe / 2 - mitte.y * z };
    }
    this.eingepasst = true;
    if (weich) this.weich();
    this.klemmen();
    this.anwenden();
    this.groesseSetzen();
  }

  /** Größe der Fläche geändert: eingepasst bleibt es eingepasst, an derselben Stelle. */
  groesseGeaendert(): void {
    if (this.eingepasst) this.einpassen(false, false);
    else {
      this.klemmen();
      this.anwenden();
      this.groesseSetzen();
    }
  }

  private weich(): void {
    this.welt.style.transition = 'transform 0.2s ease-out';
    clearTimeout(this.uebergangUhr);
    this.uebergangUhr = setTimeout(() => (this.welt.style.transition = ''), 220);
  }

  private klemmen(): void {
    if (this.blatt.buch) return this.buchKlemmen();
    const vw = this.el.clientWidth;
    const vh = this.el.clientHeight;
    const a = this.ansicht;
    const s = this.seiteR();
    const oben = -s.y0 * a.z;
    if (this.papierEigen) {
      // Eigenes Papier liegt im Feld des Tischs: passt es, steht es mittig; hochkant ist die andere Hälfte abgedeckt
      // (`anwenden`).
      const feld = this.papierFeld();
      const sb = (this.haelfteSicht ? this.blatt.breite / 2 : this.anzeigeBreite()) * a.z;
      const versatz = this.haelfteSicht === 'rechts' ? sb : 0;
      a.x = sb <= feld.breite ? feld.x + (feld.breite - sb) / 2 - versatz : klemme(a.x, feld.x + feld.breite - sb - versatz, feld.x - versatz);
      const sh = (s.y1 - s.y0) * a.z;
      if (sh <= feld.hoehe) {
        a.y = feld.y + (feld.hoehe - sh) / 2 - s.y0 * a.z;
        return;
      }
    } else if (this.haelfteSicht) {
      const hb = (this.blatt.breite / 2) * a.z;
      const versatz = this.haelfteSicht === 'rechts' ? hb : 0;
      a.x = hb <= vw ? (vw - hb) / 2 - versatz : klemme(a.x, vw - hb - versatz, -versatz);
    } else {
      const bw = this.anzeigeBreite() * a.z;
      a.x = bw <= vw ? (vw - bw) / 2 : klemme(a.x, vw - bw, 0);
    }
    a.y = klemme(a.y, Math.min(oben, vh - s.y1 * a.z - this.untenRaum), oben);
  }

  private anwenden(): void {
    const a = this.ansicht;
    // Auf Gerätepixel gerundet: Kacheln und Vordergrund liegen genau auf dem Raster des Bildschirms.
    const f = geraeteFaktor();
    this.welt.style.transform = `translate(${gerundet(a.x + this.wischVersatz, f)}px, ${gerundet(a.y, f)}px) scale(${a.z})`;
    this.welt.style.clipPath = this.haelfteSicht === 'links' ? 'inset(0 50% 0 0)' : this.haelfteSicht === 'rechts' ? 'inset(0 0 0 50%)' : '';
    this.el.dataset.klein = a.z < 0.5 ? 'ja' : 'nein';
    this.papierLageMelden();
    this.buchAnsichtMelden();
    this.tinteAnsicht(false);
    if (this.auswahl.size && !this.ziehen) this.melde.auswahl?.(this.auswahlAufSchirm());
    this.formen?.melden();
  }

  private buchAnsichtMelden(): void {
    if (!this.blatt.buch) return;
    const a = this.ansicht;
    const r = this.kachel && sichtRahmen(this.kachel);
    const kachel = r && { x0: a.x + r.x0 * a.z, y0: a.y + r.y0 * a.z, x1: a.x + r.x1 * a.z, y1: a.y + r.y1 * a.z };
    this.melde.buchAnsicht?.({ fach: a.z / this.buchseiteGanz(), kachel });
  }

  /** Lage des sichtbaren eigenen Papiers auf der Fläche an die Ansicht (ohne eigenes Papier null). */
  private papierLageMelden(): void {
    if (!this.melde.papierLage) return;
    if (!this.papierEigen) return void this.melde.papierLage(null);
    const a = this.ansicht;
    const s = this.seiteR();
    const halb = this.blatt.breite / 2;
    const x0 = this.haelfteSicht === 'rechts' ? halb : 0;
    const x1 = this.haelfteSicht === 'links' ? halb : this.blatt.breite;
    this.melde.papierLage({ x0: a.x + this.wischVersatz + x0 * a.z, y0: a.y + s.y0 * a.z, x1: a.x + this.wischVersatz + x1 * a.z, y1: a.y + s.y1 * a.z });
  }

  // ---------- Absichten der Eingabe ----------

  private blattPunkt(z: { x: number; y: number }): { x: number; y: number } {
    const a = this.ansicht;
    return { x: (z.x - a.x) / a.z, y: (z.y - a.y) / a.z };
  }

  private punktAus(z: Zeiger, l: LaufenderStrich): Punkt {
    return punktAus(z, this.bruecke?.ereignis(z), l, this.blattPunkt(z));
  }

  /** Alle Striche und Umrisse der Formen des Blatts als Linienzüge in CSS-Pixeln der Fläche (für Schnittpunkte am Lineal). */
  private zuegeAufDemSchirm(): { x: number; y: number }[][] {
    const v = this.ansicht;
    const schirm = (p: { x: number; y: number }) => ({ x: p.x * v.z + v.x, y: p.y * v.z + v.y });
    return [...this.blatt.striche.map((s) => s.punkte.map(schirm)), ...this.blatt.formen.flatMap((f) => linienzuege(f).map((zug) => zug.map(schirm)))];
  }

  // ---------- Linie am Lineal ----------

  /**
   * Beginnt der Stift an einer Kante von Lineal oder Geodreieck, entsteht eine gerade Linie statt eines Strichs: Sie
   * läuft vom Ansatz bis zum Stift, beide Enden auf Marken der Skala oder an vorhandenen Linien, und zeigt sich bis zum
   * Absetzen als Vorschau (im Profil Mathematik mit Länge). Ihre Breite ist die, die der Stift an dieser Stelle zeichnet.
   */
  private linealBeginn(z: Zeiger, laufend: LaufenderStrich): boolean {
    const hilfe = this.zeichenhilfe;
    if (!hilfe) return false;
    const v = this.ansicht;
    const probe = hilfe.anlage(z, 0, MM * v.z);
    if (!probe) return false;
    const stil = { ...laufend, ohneDruck: false };
    const breite = sichtbareBreite(stil, probe.kante, VORGABEN.stift.druckOhneMessung);
    const roh = hilfe.anlage(z, (breite * v.z) / 2, MM * v.z);
    if (!roh) return false;
    const zuege = this.zuegeAufDemSchirm();
    const anlage: Anlage = { ...roh, anker: [...schnittLagen(roh.kante, zuege), ...endLagen(roh, zuege)] };
    const anfang = aufMarke(anlage, lageAuf(anlage.kante, z));
    this.linealZug = { anlage, anfang, ende: anfang, laufend: { ...stil, geschlossen: true }, breite, alsForm: hilfe.mathematik && laufend.werkzeug !== 'marker' };
    this.linealZeigen(this.linealZug);
    return true;
  }

  /** Die Linie, wie sie beim Absetzen jetzt würde: allein oder mit anschließenden Linien zusammengewachsen. */
  private linealErgebnis(zug: LinealZug): { art: 'form'; form: OffeneForm; alte: OffeneForm[] } | { art: 'strich'; strich: Strich; alte: Strich[] } {
    const strecke: Strecke = { a: this.blattPunkt(punktAuf(zug.anlage, zug.anfang)), b: this.blattPunkt(punktAuf(zug.anlage, zug.ende)) };
    const toleranz = VORGABEN.hilfe.vereinenPixel / this.ansicht.z;
    const l = zug.laufend;
    if (zug.alsForm && Math.hypot(strecke.b.x - strecke.a.x, strecke.b.y - strecke.a.y) >= MM) {
      const passend = this.blatt.formen.filter((f): f is OffeneForm => f.art === 'linie' && f.farbe === l.farbe && Math.abs(f.staerke - zug.breite) < 0.05);
      const { strecke: s, alte } = vereinen(strecke, passend, (f) => ({ a: f.a, b: f.b }), toleranz);
      const roh = alte.length
        ? formGeaendert(alte[0], { a: s.a, b: s.b, mass: true })
        : (this.neueForm({ art: 'linie', a: s.a, b: s.b, mass: true }, { farbe: l.farbe, staerke: zug.breite, beginn: l.beginn }) as OffeneForm);
      // Die Längenangabe weicht aus, solange sie etwas überdeckt; die verschmolzenen Linien sind dann fort.
      const weg = new Set(alte.map((f) => f.id));
      const form = massAusweichen(roh, { formen: this.blatt.formen.filter((f) => !weg.has(f.id)), striche: this.blatt.striche });
      return { art: 'form', form, alte };
    }
    const gleich = (x: Strich) => x.punkte.length === 2 && x.werkzeug === l.werkzeug && x.farbe === l.farbe && x.staerke === l.staerke
      && x.winkel === l.winkel && x.gefuehl === l.gefuehl && !x.ohneDruck;
    const { strecke: s, alte } = vereinen(strecke, this.blatt.striche.filter(gleich), (x) => ({ a: x.punkte[0], b: x.punkte[1] }), toleranz);
    const punkt = (o: { x: number; y: number }, t: number): Punkt => ({ x: o.x, y: o.y, t, druck: VORGABEN.stift.druckOhneMessung, azimut: 0, hoehe: Math.PI / 2 });
    const strich = strichAbschliessen({ ...l, punkte: [punkt(s.a, 0), punkt(s.b, 16)], vorhersage: [] });
    return { art: 'strich', strich, alte };
  }

  private linealZeigen(zug: LinealZug): void {
    const e = this.linealErgebnis(zug);
    if (e.art === 'form') {
      this.tinte.live(null);
      this.tinte.formVorschau(e.form, new Set(e.alte.map((f) => f.id)));
      return;
    }
    this.tinte.formVorschau(null, new Set());
    this.tinte.live({ ...zug.laufend, punkte: e.strich.punkte, vorhersage: [] });
  }

  private linealEnde(zug: LinealZug): void {
    this.linealZug = null;
    const e = this.linealErgebnis(zug);
    if (e.art === 'form') {
      const weg = new Set(e.alte.map((f) => f.id));
      // Längenangaben anderer Linien, die die neue jetzt überdeckt, weichen mit aus (im selben Schritt rückgängig).
      const nachbarn = e.alte.length ? massNachbarnAusweichen([e.form], { formen: this.blatt.formen.filter((f) => !weg.has(f.id)), striche: this.blatt.striche }) : [];
      if (e.alte.length) {
        const [erste, ...weitere] = e.alte;
        const ersetzen = befehlFormenErsetzen([[erste, e.form], ...nachbarn]);
        this.ausfuehren(weitere.length ? befehlBuendel([ersetzen, befehlFormenEntfernen(weitere.map((f) => f.id))]) : ersetzen);
      } else {
        this.formen.ablegen(e.form, false);
      }
      this.tinte.formVorschau(null, new Set());
      return;
    }
    if (e.alte.length) {
      const weg = new Set(e.alte.map((x) => x.id));
      const nachbarn = massNachbarnAusweichen([], { formen: this.blatt.formen, striche: [...this.blatt.striche.filter((x) => !weg.has(x.id)), e.strich] });
      const [erste, ...weitere] = e.alte;
      const ersetzen = befehlErsetzen([[erste, e.strich]]);
      this.ausfuehren(befehlBuendel([ersetzen, ...(weitere.length ? [befehlEntfernen(weitere.map((x) => x.id))] : []), ...(nachbarn.length ? [befehlFormenErsetzen(nachbarn)] : [])]));
      this.tinte.live(null);
      return;
    }
    this.strichUebernehmen(e.strich);
  }

  hilfeGreifen(z: Zeiger): boolean {
    return this.zeichenhilfe?.greifen(z.id, z) ?? false;
  }

  hilfeWeiter(z: Zeiger): void {
    this.zeichenhilfe?.weiter(z.id, z);
  }

  hilfeLos(z: Zeiger): void {
    this.zeichenhilfe?.los(z.id);
  }

  strichBeginn(z: Zeiger): void {
    // Neben der Seite liegt der Tisch. Ein Strich darf dort beginnen (der Stift setzt am Rand oft knapp daneben auf);
    // übernommen wird er nur, wenn er die offene Seite berührt (`strichEnde`).
    const w = this.wahl.werkzeug;
    const p = this.blattPunkt(z);
    // Eine gewählte Form: Griff oder Form ziehen; daneben aufsetzen hebt die Wahl auf und arbeitet wie sonst weiter.
    if (this.formen.zugAmGewaehlten(p)) return;
    this.formen.abwaehlen();
    if (w === 'radierer') {
      this.radieren = new Map();
      this.radiererTreffen(z);
      return;
    }
    if (w === 'lasso') {
      this.lassoBeginn(z);
      return;
    }
    if (w === 'formen') {
      this.auswahlAufheben();
      if (this.formen.waehlenUndZiehen(p)) return;
      const art = this.wahl.formArt ?? 'auto';
      if (art !== 'auto') {
        this.formen.aufziehenBeginn(art, p);
        return;
      }
    }
    // Das Werkzeug Formen zeichnet "Automatisch" wie der Füller und begradigt beim Absetzen.
    const art: StrichArt = w === 'formen' ? 'fueller' : w;
    const laufend = strichBeginnen(z, farbName(this.wahl.farbe), this.wahl.staerke, art, w === 'formen' ? {} : { winkel: this.wahl.winkel, gefuehl: this.wahl.gefuehl });
    if (this.linealBeginn(z, laufend)) return;
    this.laufend = laufend;
    this.laufendWird = {
      haltbar: w === 'formen' || (art !== 'marker' && this.formenBeimHalten),
      begradigen: w === 'formen',
    };
    this.laufend.punkte.push(this.punktAus(z, this.laufend));
    this.haltenPruefen(z);
    this.bild();
  }

  private aufDerSeite(p: { x: number; y: number }): boolean {
    return punktAufSeite(p, this.seiteR());
  }

  /** Berührt ein Strich oder eine Form die offene Seite (nur dort wirken Radierer und Lasso)? */
  private aufOffenerSeite(x: Strich | Form): boolean {
    return this.zuSehen(x) && aufSeite('punkte' in x ? rahmenVon(x) : formRahmen(x), this.seiteR());
  }

  strichWeiter(punkte: readonly Zeiger[], vorhersage: readonly Zeiger[]): void {
    if (this.formen.zugLaeuft) {
      const letzter = punkte.at(-1);
      if (letzter) this.formen.zugWeiter(this.blattPunkt(letzter));
      return;
    }
    if (this.radieren) {
      for (const z of punkte) this.radiererTreffen(z);
      this.tinte.blass(new Set(this.radieren.keys()));
      return;
    }
    if (this.lasso || this.ziehen) {
      this.lassoWeiter(punkte);
      return;
    }
    const zug = this.linealZug;
    const ort = punkte.at(-1);
    if (zug) {
      if (ort) zug.ende = aufMarke(zug.anlage, lageAuf(zug.anlage.kante, ort));
      this.linealZeigen(zug);
      return;
    }
    const l = this.laufend;
    if (!l) return;
    for (const z of punkte) l.punkte.push(this.punktAus(z, l));
    l.vorhersage = vorhersage.map((z) => this.punktAus(z, l));
    const letzter = punkte.at(-1);
    if (letzter) this.haltenPruefen(letzter);
    this.bild();
  }

  /** Schritt, den der letzte Strich hinterließ; war er der erste Tipp eines Doppeltipps, verschwindet er wieder. */
  private strichSchritt: Befehl | null = null;

  stiftDoppelt(): boolean {
    const w = this.wahl.werkzeug;
    if (this.formen.zugLaeuft || (w !== 'radierer' && !istStift(w)) || !this.melde.radiererWechsel?.()) return false;
    this.strichVerwerfen();
    if (this.strichSchritt && this.verlauf.oberster === this.strichSchritt) {
      this.verlauf.verwerfen(this.blatt);
      this.alles();
      this.nachBefehl();
    }
    this.strichSchritt = null;
    return true;
  }

  strichEnde(): void {
    const vorher = this.verlauf.oberster;
    this.strichBeenden();
    const jetzt = this.verlauf.oberster;
    this.strichSchritt = jetzt && jetzt !== vorher ? jetzt : null;
  }

  private strichBeenden(): void {
    this.haltenAus();
    if (this.formen.zugLaeuft) {
      this.formen.zugEnde(true);
      return;
    }
    if (this.radieren) {
      const getroffen = [...this.radieren.keys()];
      this.radieren = null;
      this.radiererEl.setAttribute('hidden', '');
      this.tinte.blass(new Set());
      const formIds = new Set(this.blatt.formen.map((f) => f.id));
      const striche = getroffen.filter((id) => !formIds.has(id));
      const formen = getroffen.filter((id) => formIds.has(id));
      const befehle = [...(striche.length ? [befehlEntfernen(striche)] : []), ...(formen.length ? [befehlFormenEntfernen(formen)] : [])];
      if (befehle.length) this.ausfuehren(befehle.length === 1 ? befehle[0] : befehlBuendel(befehle));
      return;
    }
    if (this.lasso || this.ziehen) {
      this.lassoEnde();
      return;
    }
    if (this.linealZug) {
      this.linealEnde(this.linealZug);
      return;
    }
    const l = this.laufend;
    this.laufend = null;
    if (!l) return;
    if (this.laufendWird.begradigen) {
      // Werkzeug Formen, Automatisch: absetzen genügt; ohne erkannte Form bleibt der Strich mit einem Hinweis.
      const umriss = formErkennen(l.punkte);
      if (umriss) {
        this.tinte.live(null);
        this.formen.ablegen(this.neueForm(umriss, { farbe: l.farbe, staerke: l.staerke, beginn: l.beginn }));
        return;
      }
      this.melde.hinweis(T.schreibseite.keineForm);
    }
    this.strichUebernehmen(strichAbschliessen(l));
  }

  /** Einen fertigen Strich auf das Blatt legen. */
  private strichUebernehmen(strich: Strich): void {
    // Ganz auf dem Tisch neben der Seite: kein Strich. Rechts über den Rand hinaus endet er an der Kante.
    const teile = strich.punkte.some((p) => this.aufDerSeite(p)) ? amRechtenRand(strich, this.seiteR().x1).map((s) => this.zugeordnet(s)) : [];
    if (!teile.length) {
      this.tinte.live(null);
      return;
    }
    const vorher = { breite: this.blatt.breite, hoehe: this.blatt.hoehe };
    // Jeder neue Strich, ob mit dem Stift oder am Lineal: Längenangaben, die er überdeckt, weichen aus.
    const nachbarn = massNachbarnAusweichen([], { formen: this.blatt.formen, striche: [...this.blatt.striche, ...teile] });
    this.verlauf.ausfuehren(this.blatt, nachbarn.length ? befehlBuendel([befehlHinzu(teile), befehlFormenErsetzen(nachbarn)]) : befehlHinzu(teile));
    if (istStift(this.wahl.werkzeug)) this.melde.gezeichnet?.(strich.werkzeug);
    if (this.blatt.hoehe !== vorher.hoehe || this.blatt.breite !== vorher.breite) this.groesseSetzen();
    this.tinteSetzen();
    // Erst als frischen Strich zeigen, dann den laufenden leeren, sonst blinkt er.
    this.tinte.frisch(teile);
    this.tinte.live(null);
    this.zaehlen();
    this.nachBefehl();
  }

  /** Laufenden Strich (oder Radiergeste) jetzt übernehmen, etwa bevor die Seite verlassen wird. */
  laufendAbschliessen(): void {
    this.gesten.abschliessen(typeof performance !== 'undefined' ? performance.now() : 0);
  }

  strichVerwerfen(): void {
    this.haltenAus();
    if (this.formen.zugLaeuft) this.formen.zugEnde(false);
    if (this.linealZug) this.tinte.formVorschau(null, new Set());
    this.linealZug = null;
    this.laufend = null;
    this.tinte.live(null);
    if (this.radieren) {
      this.radieren = null;
      this.tinte.blass(new Set());
      this.radiererEl.setAttribute('hidden', '');
    }
    if (this.lasso) {
      this.lasso = null;
      this.lassoEl.setAttribute('hidden', '');
    }
    if (this.ziehen) {
      this.ziehen = null;
      this.tinte.heben(new Set(), 0, 0);
      this.auswahlZeigen();
    }
  }

  schweben(z: Zeiger | null): void {
    const p = z ? this.blattPunkt(z) : null;
    if (this.wahl.werkzeug !== 'radierer' || !p || !this.aufDerSeite(p)) {
      this.radiererEl.setAttribute('hidden', '');
      return;
    }
    this.radiererZeigen(p);
  }

  rollen(dx: number, dy: number): void {
    this.ansicht.x += dx;
    this.ansicht.y += dy;
    this.klemmen();
    this.anwenden();
  }

  zoomen(faktor: number, mx: number, my: number): void {
    const a = this.ansicht;
    const zFit = this.passend();
    const z = klemme(a.z * faktor, Math.max(A.zoomMin, Math.min(zFit, this.ganzerMassstab())), Math.max(zFit * 4, A.zoomMax));
    const bx = (mx - a.x) / a.z;
    const by = (my - a.y) / a.z;
    this.ansicht = { z, x: mx - bx * z, y: my - by * z };
    this.eingepasst = Math.abs(z - zFit) < 0.001;
    this.klemmen();
    this.anwenden();
    // Auf einer Buchseite steht der Zoom ständig da (`buchAnsicht`).
    if (!this.blatt.buch) this.melde.hinweis(`${Math.round((z / zFit) * 100)} %`);
    // Nach dem Zoomen (Ruhe) Papier und Höhe zum neuen Maßstab; während der Geste bleibt es reine Transformation.
    clearTimeout(this.zoomUhr);
    this.zoomUhr = setTimeout(() => this.groesseSetzen(), 150);
  }

  ausrollen(vx: number, vy: number): void {
    let x = vx * 16;
    let y = vy * 16;
    const schritt = () => {
      x *= A.ausrollenFaktor;
      y *= A.ausrollenFaktor;
      if (Math.hypot(x, y) < A.ausrollenAb) return;
      this.rollen(x, y);
      this.ausrollenBild = requestAnimationFrame(schritt);
    };
    cancelAnimationFrame(this.ausrollenBild);
    this.ausrollenBild = requestAnimationFrame(schritt);
  }

  ausrollenAnhalten(): void {
    cancelAnimationFrame(this.ausrollenBild);
  }

  rueckgaengig(): void {
    if (this.nebenVerlauf.zuerstZurueck(this.verlauf.tiefe)) {
      this.nebenVerlauf.rueckgaengig(this.verlauf.vorTiefe);
      this.melde.zustand();
      this.melde.hinweis(T.schreibseite.rueckgaengig);
      return;
    }
    if (!this.verlauf.rueckgaengig(this.blatt)) return;
    this.auswahlAufheben();
    this.formen.abwaehlen();
    this.kachelPruefen();
    if (this.blatt.buch && this.eingepasst) this.einpassen(true);
    this.alles();
    this.nachBefehl();
    this.melde.hinweis(T.schreibseite.rueckgaengig);
  }

  wiederholen(): void {
    if (this.nebenVerlauf.zuerstVor(this.verlauf.vorTiefe)) {
      this.nebenVerlauf.wiederholen(this.verlauf.tiefe);
      this.melde.zustand();
      this.melde.hinweis(T.schreibseite.wiederholen);
      return;
    }
    if (!this.verlauf.wiederholen(this.blatt)) return;
    this.auswahlAufheben();
    this.formen.abwaehlen();
    this.kachelPruefen();
    if (this.blatt.buch && this.eingepasst) this.einpassen(true);
    this.alles();
    this.nachBefehl();
    this.melde.hinweis(T.schreibseite.wiederholen);
  }

  /** Rollt das Blatt waagrecht nicht weiter in diese Richtung (1: nach rechts, Finger nach links)? */
  amRand(richtung: 1 | -1): boolean {
    const vw = this.el.clientWidth;
    const bw = this.anzeigeBreite() * this.ansicht.z;
    // Zeigt die Fläche nur eine Hälfte (Kalender hochkant), zählen deren Ränder: Wischen blättert zur anderen Hälfte.
    const halb = this.haelfteSicht ? bw / 2 : bw;
    const anfang = this.ansicht.x + (this.haelfteSicht === 'rechts' ? halb : 0);
    if (halb <= vw + 0.5) return true;
    return richtung === 1 ? anfang + halb <= vw + 0.5 : anfang >= -0.5;
  }

  wischen(dx: number): void {
    // Gedämpft folgt das Blatt dem Finger; zurück an die Stelle geht es weich.
    if (dx === 0 && this.wischVersatz !== 0) this.weich();
    this.wischVersatz = dx * 0.5;
    this.anwenden();
  }

  blaettern(richtung: 1 | -1): void {
    this.wischen(0);
    this.melde.blaettern?.(richtung);
  }

  gesteFertig(): void {
    clearTimeout(this.zoomUhr);
    this.groesseSetzen();
  }

  // ---------- Formen ----------

  /** Was die Bedienung der Formen von der Fläche braucht (Blatt und Zoom immer aktuell). */
  private formGastgeber(): FormGastgeber {
    const flaeche = this;
    return {
      get blatt() {
        return flaeche.blatt;
      },
      get zoom() {
        return flaeche.ansicht.z;
      },
      get seite() {
        return flaeche.seiteR();
      },
      ausfuehren: (befehl, neu) => {
        this.ausfuehren(befehl);
        if (neu.length) this.tinte.frisch([], neu);
      },
      zuSehen: (f) => this.zuSehen(f),
      zugeordnet: (f) => this.zugeordnet(f),
      vorschau: (f, verborgen) => this.tinte.formVorschau(f, verborgen),
      aufSchirm: (r) => this.aufSchirm(r),
      neueForm: (umriss, vorbild) => this.neueForm(umriss, vorbild),
      gemeldet: (wahl) => this.melde.form?.(wahl),
      entstanden: (f) => this.melde.hinweis(T.schreibseite.formName(f)),
    };
  }

  /** Neue Form mit Farbe und Stärke des Vorbilds (des Strichs, aus dem sie wurde) oder der Wahl. */
  private neueForm(umriss: FormUmriss, vorbild?: { farbe: string; staerke: number; beginn?: number }): Form {
    return formAus(umriss, {
      farbe: farbName(vorbild?.farbe ?? this.wahl.farbe),
      staerke: vorbild?.staerke ?? this.wahl.staerke,
      fuellung: !!this.wahl.fuellung,
      beginn: vorbild?.beginn ?? Date.now(),
    });
  }

  /** Rahmen in Blattpixeln zu Pixeln der Fläche. */
  private aufSchirm(r: Rahmen): Rahmen {
    const a = this.ansicht;
    return { x0: r.x0 * a.z + a.x, y0: r.y0 * a.z + a.y, x1: r.x1 * a.z + a.x, y1: r.y1 * a.z + a.y };
  }

  /** Ruht der Stift (bis `ruhePx` auf dem Schirm), läuft die Uhr; jede größere Bewegung stellt sie neu. */
  private haltenPruefen(z: { x: number; y: number }): void {
    if (!this.laufend || !this.laufendWird.haltbar) return;
    if (this.halten && Math.hypot(z.x - this.halten.x, z.y - this.halten.y) <= FV.ruhePx) return;
    this.haltenAus();
    this.halten = { x: z.x, y: z.y, uhr: setTimeout(() => this.gehalten(), FV.halteMs) };
  }

  private haltenAus(): void {
    if (!this.halten) return;
    clearTimeout(this.halten.uhr);
    this.halten = null;
  }

  /** Lange genug gehalten: aus dem Strich wird die ideale Form, die dem liegenden Stift folgt; ohne Form bleibt er. */
  private gehalten(): void {
    const l = this.laufend;
    const h = this.halten;
    this.halten = null;
    if (!l || !h) return;
    const umriss = formErkennen(l.punkte);
    if (!umriss) return;
    const form = this.neueForm(umriss, { farbe: l.farbe, staerke: l.staerke, beginn: l.beginn });
    this.laufend = null;
    this.tinte.live(null);
    this.formen.gehaltenBeginn(form, this.blattPunkt(h));
    this.melde.hinweis(T.schreibseite.formName(form));
  }

  /** Ein Finger tippt: Form darunter wählen (auch über einer Auswahl des Lassos), sonst eine gewählte Form abwählen. */
  tippen(z: Zeiger): void {
    const f = this.formen.an(this.blattPunkt(z));
    if (f) {
      this.auswahlAufheben();
      this.formen.waehlen(f.id);
    } else this.formen.abwaehlen();
  }

  greifen(z: Zeiger): boolean {
    return this.formen.zugAmGewaehlten(this.blattPunkt(z));
  }

  /**
   * Langes Drücken mit dem Finger, während ein Stift gewählt ist: der oberste Strich unter dem Finger auf der
   * offenen Seite gibt dem Stift seine Farbe und Breite (`vomBlatt`, die Regel steht in `stiftbedienung.ts`).
   */
  langGedrueckt(z: Zeiger): boolean {
    if (!istStift(this.wahl.werkzeug) || !this.melde.vomBlatt) return false;
    const p = this.blattPunkt(z);
    if (!this.aufDerSeite(p)) return false;
    const r = A.langDrueckenRadius / this.ansicht.z;
    const striche = this.blatt.striche;
    for (let i = striche.length - 1; i >= 0; i--) {
      const s = striche[i];
      if (this.aufOffenerSeite(s) && radiererTrifft(s, p.x, p.y, r, rahmenVon(s))) return this.melde.vomBlatt(s);
    }
    return false;
  }

  gegriffenWeiter(z: Zeiger): void {
    this.formen.zugWeiter(this.blattPunkt(z));
  }

  gegriffenEnde(): void {
    this.formen.zugEnde(true);
  }

  gegriffenAbbrechen(): void {
    this.formen.zugEnde(false);
  }

  // ---------- Lasso ----------

  /** Rahmen der Auswahl mit dem Rand, an dem der Stift sie greift (Blattpixel). */
  private greifRahmen(): Rahmen | null {
    const r = this.auswahlR;
    if (!r) return null;
    const rand = L.rand / this.ansicht.z;
    return { x0: r.x0 - rand, y0: r.y0 - rand, x1: r.x1 + rand, y1: r.y1 + rand };
  }

  private lassoBeginn(z: Zeiger): void {
    const p = this.blattPunkt(z);
    // Auf dem Tisch beginnt kein Lasso und kein Ziehen: Dort liegt nichts, was es wählen dürfte.
    if (!this.aufDerSeite(p)) return;
    const g = this.greifRahmen();
    if (g && p.x >= g.x0 && p.x <= g.x1 && p.y >= g.y0 && p.y <= g.y1) {
      this.ziehen = { start: p, dx: 0, dy: 0 };
      this.tinte.heben(this.auswahl, 0, 0);
      this.melde.auswahl?.(null);
      return;
    }
    this.auswahlAufheben();
    this.lasso = { punkte: [p], weg: 0, letzter: { x: z.x, y: z.y } };
    this.lassoEl.removeAttribute('hidden');
    this.lassoEl.setAttribute('d', '');
  }

  private lassoWeiter(punkte: readonly Zeiger[]): void {
    const letzter = punkte.at(-1);
    if (!letzter) return;
    if (this.ziehen) {
      const p = this.blattPunkt(letzter);
      const r = this.auswahlR as Rahmen;
      const d = aufSeiteGehalten(r, p.x - this.ziehen.start.x, p.y - this.ziehen.start.y, this.seiteR());
      this.ziehen.dx = d.dx;
      this.ziehen.dy = d.dy;
      this.tinte.heben(this.auswahl, d.dx, d.dy);
      this.auswahlEl.setAttribute('transform', `translate(${d.dx} ${d.dy})`);
      return;
    }
    const l = this.lasso;
    if (!l) return;
    for (const z of punkte) {
      l.weg += Math.hypot(z.x - l.letzter.x, z.y - l.letzter.y);
      l.letzter = { x: z.x, y: z.y };
      l.punkte.push(this.blattPunkt(z));
    }
    this.lassoEl.setAttribute('d', `M${l.punkte.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}Z`);
  }

  private lassoEnde(): void {
    if (this.ziehen) {
      const { dx, dy } = this.ziehen;
      this.ziehen = null;
      this.auswahlEl.removeAttribute('transform');
      if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) {
        this.tinte.heben(new Set(), 0, 0);
        this.auswahlZeigen();
        return;
      }
      const paare = verschiebenPaare(gewaehlteStriche(this.blatt, this.auswahl), dx, dy);
      const formPaare = formenVerschiebenPaare(gewaehlteFormen(this.blatt, this.auswahl), dx, dy);
      this.auswahlBefehl(this.ersetzen(paare, formPaare), [...paare.map(([, n]) => n), ...formPaare.map(([, n]) => n)]);
      this.tinte.heben(new Set(), 0, 0);
      return;
    }
    const l = this.lasso;
    this.lasso = null;
    this.lassoEl.setAttribute('hidden', '');
    if (!l || l.weg < L.tippenPixel) return;
    // Nur was die offene Seite berührt; Striche der anderen Seiten sind nicht zu sehen.
    const striche = this.blatt.striche.filter((s) => this.aufOffenerSeite(s));
    const formen = this.blatt.formen.filter((f) => this.aufOffenerSeite(f));
    this.auswahlSetzen([...imLassoGewaehlt(striche, l.punkte), ...formenImLasso(formen, l.punkte)]);
  }

  /** Striche und Formen in einem Schritt ersetzen. */
  private ersetzen(roheStriche: readonly (readonly [Strich, Strich])[], roheFormen: readonly (readonly [Form, Form])[]): Befehl {
    const striche = roheStriche.map(([a, n]) => [a, this.zugeordnet(n)] as const);
    const gewaehlt = roheFormen.map(([a, n]) => [a, this.zugeordnet(n)] as const);
    // Linien außerhalb der Auswahl, die an einem bewegten Ende hängen, ziehen mit.
    const formen = [...gewaehlt, ...mitziehenAlle(gewaehlt, this.blatt.formen)];
    if (!formen.length) return befehlErsetzen(striche);
    if (!striche.length) return befehlFormenErsetzen(formen);
    return befehlBuendel([befehlErsetzen(striche), befehlFormenErsetzen(formen)]);
  }

  /** Striche und Formen in einem Schritt hinzufügen. */
  private hinzufuegen(roheStriche: readonly Strich[], roheFormen: readonly Form[]): Befehl {
    const striche = roheStriche.map((s) => this.zugeordnet(s));
    const formen = roheFormen.map((f) => this.zugeordnet(f));
    if (!formen.length) return befehlHinzu(striche);
    if (!striche.length) return befehlFormenHinzu(formen);
    return befehlBuendel([befehlHinzu(striche), befehlFormenHinzu(formen)]);
  }

  /** Auswahl setzen (Kennungen); leer hebt sie auf. */
  auswahlSetzen(ids: Iterable<string>): void {
    this.auswahl = new Set(ids);
    if (!this.auswahl.size) {
      this.auswahlAufheben();
      return;
    }
    this.auswahlZeigen();
    this.melde.zustand();
  }

  auswahlAufheben(): void {
    const war = this.auswahl.size > 0;
    this.auswahl = new Set();
    this.auswahlR = null;
    this.auswahlEl.setAttribute('hidden', '');
    // Ohne Auswahl gibt es nichts mehr zu ziehen (etwa wenn ein Stand von außen die gezogenen Striche nicht mehr hat).
    if (this.ziehen) {
      this.ziehen = null;
      this.auswahlEl.removeAttribute('transform');
      this.tinte.heben(new Set(), 0, 0);
    }
    if (war) {
      this.melde.auswahl?.(null);
      this.melde.zustand();
    }
  }

  /** Gewählte Striche in Zeichenreihenfolge. */
  get gewaehlt(): Strich[] {
    return gewaehlteStriche(this.blatt, this.auswahl);
  }

  /** Mit dem Lasso gewählte Formen in Zeichenreihenfolge. */
  get gewaehlteFormen(): Form[] {
    return gewaehlteFormen(this.blatt, this.auswahl);
  }

  private auswahlZeigen(): void {
    const striche = this.gewaehlt;
    const formen = this.gewaehlteFormen;
    this.auswahl = new Set([...striche.map((s) => s.id), ...formen.map((f) => f.id)]);
    this.auswahlR = auswahlRahmen(striche, formen);
    const r = this.auswahlR;
    if (!r) {
      this.auswahlAufheben();
      return;
    }
    const rand = L.rand / this.ansicht.z / 2;
    this.auswahlEl.removeAttribute('hidden');
    this.auswahlEl.setAttribute('x', String(r.x0 - rand));
    this.auswahlEl.setAttribute('y', String(r.y0 - rand));
    this.auswahlEl.setAttribute('width', String(r.x1 - r.x0 + 2 * rand));
    this.auswahlEl.setAttribute('height', String(r.y1 - r.y0 + 2 * rand));
    this.melde.auswahl?.(this.auswahlAufSchirm());
  }

  /** Rahmen der Auswahl in Pixeln der Fläche. */
  private auswahlAufSchirm(): Rahmen | null {
    const r = this.auswahlR;
    if (!r) return null;
    const a = this.ansicht;
    return { x0: r.x0 * a.z + a.x, y0: r.y0 * a.z + a.y, x1: r.x1 * a.z + a.x, y1: r.y1 * a.z + a.y };
  }

  /** Befehl an der Auswahl; danach sind die neuen Striche und Formen gewählt. */
  private auswahlBefehl(befehl: Befehl, neu: readonly (Strich | Form)[]): void {
    this.verlauf.ausfuehren(this.blatt, befehl);
    this.auswahl = new Set(neu.map((s) => s.id));
    this.alles();
    const ids = this.auswahl;
    this.tinte.frisch(this.blatt.striche.filter((s) => ids.has(s.id)), this.blatt.formen.filter((f) => ids.has(f.id)));
    this.nachBefehl();
  }

  /** Paare alt/neu an der Auswahl als ein Befehl; die übrigen gewählten bleiben gewählt. */
  private auswahlAendern(striche: [Strich, Strich][], formen: [Form, Form][]): void {
    if (!striche.length && !formen.length) return;
    const neu = new Map<string, Strich | Form>([...striche.map(([a, n]) => [a.id, n] as const), ...formen.map(([a, n]) => [a.id, n] as const)]);
    const alle: (Strich | Form)[] = [...this.gewaehlt, ...this.gewaehlteFormen];
    this.auswahlBefehl(this.ersetzen(striche, formen), alle.map((x) => neu.get(x.id) ?? x));
  }

  auswahlFaerben(farbe: string): void {
    this.auswahlAendern(umfaerbenPaare(this.gewaehlt, farbe), formenUmfaerbenPaare(this.gewaehlteFormen, farbe));
  }

  auswahlStaerke(stufe: number): void {
    this.auswahlAendern(staerkePaare(this.gewaehlt, stufe), formenStaerkePaare(this.gewaehlteFormen, stufe));
  }

  auswahlLoeschen(): void {
    const striche = this.gewaehlt.map((s) => s.id);
    const formen = this.gewaehlteFormen.map((f) => f.id);
    if (!striche.length && !formen.length) return;
    this.auswahlAufheben();
    const befehle = [...(striche.length ? [befehlEntfernen(striche)] : []), ...(formen.length ? [befehlFormenEntfernen(formen)] : [])];
    this.ausfuehren(befehle.length === 1 ? befehle[0] : befehlBuendel(befehle));
  }

  /** In die Zwischenablage; `quelle` ist die Datei dieses Blatts. */
  auswahlKopieren(quelle: string): boolean {
    const striche = this.gewaehlt;
    const formen = this.gewaehlteFormen;
    if (!striche.length && !formen.length) return false;
    zwischenablage.setzen(quelle, striche, formen);
    this.melde.hinweis(T.schreibseite.kopiert(striche.length, formen.length));
    this.melde.zustand();
    return true;
  }

  auswahlAusschneiden(quelle: string): void {
    if (this.auswahlKopieren(quelle)) this.auswahlLoeschen();
  }

  auswahlDuplizieren(): void {
    const striche = this.gewaehlt;
    const formen = this.gewaehlteFormen;
    const r = auswahlRahmen(striche, formen);
    if (!r) return;
    const v = einfuegeVersatz(r, this.sicht(), true);
    const neu = kopien(striche, v.dx, v.dy);
    const neuFormen = formKopien(formen, v.dx, v.dy);
    this.auswahlBefehl(this.hinzufuegen(neu, neuFormen), [...neu, ...neuFormen]);
  }

  /** Aus der Zwischenablage einfügen (`ziel` ist die Datei dieses Blatts); das Eingefügte ist danach gewählt. */
  einfuegen(ziel: string): boolean {
    const ablage = zwischenablage.holen();
    const inhalt = ablage ? ablageInhalt(ablage.text) : { striche: [], formen: [] };
    const r = auswahlRahmen(inhalt.striche, inhalt.formen);
    if (!ablage || !r) return false;
    const v = einfuegeVersatz(r, this.sicht(), ablage.quelle === ziel);
    const neu = kopien(inhalt.striche, v.dx, v.dy);
    const neuFormen = formKopien(inhalt.formen, v.dx, v.dy);
    this.formen.abwaehlen();
    this.auswahlBefehl(this.hinzufuegen(neu, neuFormen), [...neu, ...neuFormen]);
    this.melde.hinweis(T.schreibseite.eingefuegt(neu.length, neuFormen.length));
    return true;
  }

  /** Alles auf der offenen Seite wählen: jeden Strich und jede Form, die sie berühren. */
  allesWaehlen(): void {
    this.formen.abwaehlen();
    this.auswahlSetzen([...this.blatt.striche, ...this.blatt.formen].filter((x) => this.aufOffenerSeite(x)).map((x) => x.id));
  }

  /** Sichtbarer Teil der offenen Seite (Blattpixel) und die Seite. */
  private sicht(): { sichtbar: Rahmen; seite: Rahmen } {
    const a = this.ansicht;
    const seite = this.seiteR();
    const sichtbar = {
      x0: Math.max(seite.x0, -a.x / a.z),
      y0: Math.max(seite.y0, -a.y / a.z),
      x1: Math.min(seite.x1, (this.el.clientWidth - a.x) / a.z),
      y1: Math.min(seite.y1, (this.el.clientHeight - this.untenRaum - a.y) / a.z),
    };
    if (sichtbar.x1 <= sichtbar.x0 || sichtbar.y1 <= sichtbar.y0) Object.assign(sichtbar, { x0: seite.x0, y0: seite.y0, x1: seite.x1, y1: Math.min(seite.y1, seite.y0 + 800) });
    return { sichtbar, seite };
  }

  papierSetzen(papier: Papier): void {
    this.ausfuehren(befehlPapier(papier));
  }

  /**
   * Striche von außen (InkML-Import) als ein Schritt: Das Blatt bekommt so viele Seiten, dass sie ganz zu sehen sind,
   * und die Ansicht springt dorthin, wo sie beginnen.
   */
  stricheHinzufuegen(striche: Strich[]): void {
    const r = auswahlRahmen(striche);
    if (!r) return;
    this.laufendAbschliessen();
    this.ausfuehren(befehlBuendel([befehlHinzu(striche), befehlSeitenBis(r.y1)]));
    this.stelleZeigen(r.y0);
  }

  /** Die Stelle `y` (Blattpixel) zeigen: ihre Seite, so gerollt, dass `y` eine Zeile unter dem oberen Rand steht. */
  stelleZeigen(y: number): void {
    this.seiteZeigen(Math.floor(Math.max(0, y) / seitenHoehe(this.blatt)));
    this.ansicht.y = -(y - zeilenRaster(this.blatt.papier).hoehe) * this.ansicht.z;
    this.klemmen();
    this.anwenden();
  }

  /** Gibt es die offene Kachel nicht mehr (Rückgängig, ein Stand von außen), steht wieder die ganze Seite da. */
  private kachelPruefen(): void {
    if (this.kachelId === null || this.kachel) return;
    this.kachelId = null;
    this.einpassen(true);
  }

  private ausfuehren(befehl: Befehl): void {
    this.verlauf.ausfuehren(this.blatt, befehl);
    this.kachelPruefen();
    this.alles();
    this.nachBefehl();
  }

  private nachBefehl(): void {
    this.melde.geaendert();
    this.melde.zustand();
  }

  // ---------- Live-Strich und Radierer ----------

  private bild(): void {
    if (this.bildAngefordert) return;
    this.bildAngefordert = requestAnimationFrame(() => {
      this.bildAngefordert = 0;
      if (this.laufend) this.tinte.live(this.laufend);
    });
  }

  private radiusImBlatt(): number {
    return this.wahl.radierer / 2 / this.ansicht.z;
  }

  private radiererZeigen(p: { x: number; y: number }): void {
    this.radiererEl.removeAttribute('hidden');
    this.radiererEl.setAttribute('cx', String(p.x));
    this.radiererEl.setAttribute('cy', String(p.y));
    this.radiererEl.setAttribute('r', String(this.radiusImBlatt()));
  }

  private radiererTreffen(z: Zeiger): void {
    const treffer = this.radieren;
    if (!treffer) return;
    const p = this.blattPunkt(z);
    // Auf dem Tisch radiert er nicht und zeigt keinen Kreis; auf der Seite nimmt er nur, was sie berührt.
    if (!this.aufDerSeite(p)) {
      this.radiererEl.setAttribute('hidden', '');
      return;
    }
    this.radiererZeigen(p);
    const r = this.radiusImBlatt();
    const nurMarker = !!this.wahl.nurMarker;
    for (const s of this.blatt.striche) {
      if (treffer.has(s.id) || (nurMarker && s.werkzeug !== 'marker') || !this.aufOffenerSeite(s)) continue;
      if (radiererTrifft(s, p.x, p.y, r, rahmenVon(s))) treffer.set(s.id, s);
    }
    // Eine Form geht ganz, sobald der Radierer ihren Umriss berührt (eine gefüllte auch innen); "Nur Marker" lässt sie.
    if (nurMarker) return;
    for (const f of this.blatt.formen) if (!treffer.has(f.id) && this.aufOffenerSeite(f) && formTrifft(f, p, r)) treffer.set(f.id, f);
  }

  // ---------- Ereignisse ----------

  private anbinden(): void {
    const el = this.el;
    const an = <K extends keyof HTMLElementEventMap>(name: K, fn: (e: HTMLElementEventMap[K]) => void, passiv: boolean) => {
      el.addEventListener(name, fn as EventListener, { passive: passiv });
      this.abmelden.push(() => el.removeEventListener(name, fn as EventListener));
    };
    // Stift, Finger und Hand über die gemeinsame Brücke zum Stift-Kern (handschrift/eingabe/zeiger.ts).
    this.bruecke = zeigerAnbinden(el, this.gesten);
    this.abmelden.push(() => this.bruecke?.abmelden());
    an('wheel', (e) => this.rad(e), false);
    if (typeof ResizeObserver !== 'undefined') {
      const beobachter = new ResizeObserver(() => this.groesseGeaendert());
      beobachter.observe(el);
      this.abmelden.push(() => beobachter.disconnect());
    }
  }

  /** Mausrad und Trackpad: rollen; mit Strg (Trackpad zusammenziehen) zoomen. */
  private rad(e: WheelEvent): void {
    e.preventDefault();
    this.ausrollenAnhalten();
    const r = this.el.getBoundingClientRect();
    // Über Lineal oder Geodreieck dreht das Rad die Hilfe (mit Umschalt in Zehntelgrad).
    const richtung = Math.sign(e.deltaY || e.deltaX) as 1 | -1 | 0;
    if (!e.ctrlKey && richtung && this.zeichenhilfe?.rad({ x: e.clientX - r.left, y: e.clientY - r.top }, richtung, e.shiftKey)) return;
    if (e.ctrlKey) {
      this.zoomen(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
      return;
    }
    this.rollen(-e.deltaX, -e.deltaY);
  }
}
