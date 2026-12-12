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
 */
import {
  aufSeiteGehalten, auswahlRahmen, einfuegeVersatz, formenImLasso, formenStaerkePaare, formenUmfaerbenPaare, formenVerschiebenPaare, formKopien,
  gewaehlteFormen, gewaehlteStriche, imLassoGewaehlt, kopien, staerkePaare, umfaerbenPaare, verschiebenPaare,
} from '../../handschrift/auswahl';
import { Gesten, type Absichten, type Zeiger } from '../../handschrift/eingabe/gesten';
import { punktAus, strichAbschliessen, strichBeginnen, zeigerAnbinden, type LaufenderStrich, type ZeigerBruecke } from '../../handschrift/eingabe/zeiger';
import { papierSvg } from '../../handschrift/format/svg';
import { formErkennen } from '../../handschrift/formen/erkennen';
import { formTrifft } from '../../handschrift/formen/geometrie';
import { formAus, type Form, type FormArt, type FormUmriss } from '../../handschrift/formen/modell';
import { radiererTrifft } from '../../handschrift/geometrie';
import { farbName, rahmenVon, type Blatt, type Papier, type Punkt, type Rahmen, type Strich, type StrichArt } from '../../handschrift/modell';
import {
  befehlBuendel, befehlEntfernen, befehlErsetzen, befehlFormenEntfernen, befehlFormenErsetzen, befehlFormenHinzu, befehlHinzu, befehlPapier,
  befehlSeiteAnfuegen, befehlSeitenBis, Verlauf, type Befehl,
} from '../../handschrift/verlauf';
import { amRechtenRand, aufSeite, hoeheAllerSeiten, punktAufSeite, seiteAnfuegbar, seiteBegrenzt, seitenHoehe, seitenRahmen, seitenZahl } from '../../handschrift/seiten';
import { formRahmen } from '../../handschrift/formen/geometrie';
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

export type Werkzeug = StrichArt | 'radierer' | 'lasso' | 'formen';

/** Art des Werkzeugs Formen: begradigen ("Automatisch") oder eine Art aufziehen. */
export type FormWahl = 'auto' | FormArt;

export interface Wahl {
  werkzeug: Werkzeug;
  /** Farbe und Stärke des gewählten Stifts (Füller, Bleistift oder Marker; beim Werkzeug Formen die des Füllers). */
  farbe: string;
  staerke: number;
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
  return w === 'fueller' || w === 'bleistift' || w === 'marker';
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
  form?(wahl: { form: Form; rahmen: Rahmen } | null): void;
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

let instanzen = 0;

export class Schreibflaeche implements Absichten {
  readonly verlauf = new Verlauf();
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
  /** Offene Seite des Blatts (0 die erste). */
  private seiteIndex = 0;
  private readonly seiteEl: HTMLDivElement;
  private readonly welt: HTMLDivElement;
  private readonly blattEl: HTMLDivElement;
  private readonly fertig: SVGSVGElement;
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
    this.tinte.farbenNeu();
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
    return seitenRahmen(this.blatt, this.seiteIndex);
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
    this.seiteEl.style.height = `${s.y1 - s.y0}px`;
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
    this.papierEl.innerHTML = papierSvg({ ...this.blatt, breite: b, hoehe: h }, { linie: 'var(--kt-linie-stark)', staerke }, this.kennung);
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
    this.tinte.setzen(this.blatt.striche, this.blatt.formen);
    this.zaehlen();
    if (this.auswahl.size) this.auswahlZeigen();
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

  // ---------- Ansicht ----------

  /** Eingepasster Maßstab; eine Seite, die breiter wäre als die Fläche, passt in die Breite. */
  private passend(): number {
    const vw = this.el.clientWidth;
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
    this.ansicht = { z, x: 0, y: -blattOben * z };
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
    const vw = this.el.clientWidth;
    const vh = this.el.clientHeight;
    const a = this.ansicht;
    const bw = this.anzeigeBreite() * a.z;
    const s = this.seiteR();
    const oben = -s.y0 * a.z;
    a.x = bw <= vw ? (vw - bw) / 2 : klemme(a.x, vw - bw, 0);
    a.y = klemme(a.y, Math.min(oben, vh - s.y1 * a.z - this.untenRaum), oben);
  }

  private anwenden(): void {
    const a = this.ansicht;
    // Auf Gerätepixel gerundet: Kacheln und Vordergrund liegen genau auf dem Raster des Bildschirms.
    const f = geraeteFaktor();
    this.welt.style.transform = `translate(${gerundet(a.x + this.wischVersatz, f)}px, ${gerundet(a.y, f)}px) scale(${a.z})`;
    this.el.dataset.klein = a.z < 0.5 ? 'ja' : 'nein';
    this.tinteAnsicht(false);
    if (this.auswahl.size && !this.ziehen) this.melde.auswahl?.(this.auswahlAufSchirm());
    this.formen?.melden();
  }

  // ---------- Absichten der Eingabe ----------

  private blattPunkt(z: { x: number; y: number }): { x: number; y: number } {
    const a = this.ansicht;
    return { x: (z.x - a.x) / a.z, y: (z.y - a.y) / a.z };
  }

  private punktAus(z: Zeiger, l: LaufenderStrich): Punkt {
    return punktAus(z, this.bruecke?.ereignis(z), l, this.blattPunkt(z));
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
    this.laufend = strichBeginnen(z, farbName(this.wahl.farbe), this.wahl.staerke, art);
    this.laufendWird = { haltbar: w === 'formen' || (art !== 'marker' && this.formenBeimHalten), begradigen: w === 'formen' };
    this.laufend.punkte.push(this.punktAus(z, this.laufend));
    this.haltenPruefen(z);
    this.bild();
  }

  private aufDerSeite(p: { x: number; y: number }): boolean {
    return punktAufSeite(p, this.seiteR());
  }

  /** Berührt ein Strich oder eine Form die offene Seite (nur dort wirken Radierer und Lasso)? */
  private aufOffenerSeite(x: Strich | Form): boolean {
    return aufSeite('punkte' in x ? rahmenVon(x) : formRahmen(x), this.seiteR());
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
    const l = this.laufend;
    if (!l) return;
    for (const z of punkte) l.punkte.push(this.punktAus(z, l));
    l.vorhersage = vorhersage.map((z) => this.punktAus(z, l));
    const letzter = punkte.at(-1);
    if (letzter) this.haltenPruefen(letzter);
    this.bild();
  }

  strichEnde(): void {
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
    const strich = strichAbschliessen(l);
    // Ganz auf dem Tisch neben der Seite: kein Strich. Rechts über den Rand hinaus endet er an der Kante.
    const teile = strich.punkte.some((p) => this.aufDerSeite(p)) ? amRechtenRand(strich, this.seiteR().x1) : [];
    if (!teile.length) {
      this.tinte.live(null);
      return;
    }
    const vorher = { breite: this.blatt.breite, hoehe: this.blatt.hoehe };
    this.verlauf.ausfuehren(this.blatt, befehlHinzu(teile));
    if (this.blatt.hoehe !== vorher.hoehe || this.blatt.breite !== vorher.breite) this.groesseSetzen();
    this.tinte.setzen(this.blatt.striche, this.blatt.formen);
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
    this.melde.hinweis(`${Math.round((z / zFit) * 100)} %`);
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
    if (!this.verlauf.rueckgaengig(this.blatt)) return;
    this.auswahlAufheben();
    this.formen.abwaehlen();
    this.alles();
    this.nachBefehl();
    this.melde.hinweis(T.schreibseite.rueckgaengig);
  }

  wiederholen(): void {
    if (!this.verlauf.wiederholen(this.blatt)) return;
    this.auswahlAufheben();
    this.formen.abwaehlen();
    this.alles();
    this.nachBefehl();
    this.melde.hinweis(T.schreibseite.wiederholen);
  }

  /** Rollt das Blatt waagrecht nicht weiter in diese Richtung (1: nach rechts, Finger nach links)? */
  amRand(richtung: 1 | -1): boolean {
    const vw = this.el.clientWidth;
    const bw = this.anzeigeBreite() * this.ansicht.z;
    if (bw <= vw + 0.5) return true;
    return richtung === 1 ? this.ansicht.x <= vw - bw + 0.5 : this.ansicht.x >= -0.5;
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
  private ersetzen(striche: readonly (readonly [Strich, Strich])[], formen: readonly (readonly [Form, Form])[]): Befehl {
    if (!formen.length) return befehlErsetzen(striche);
    if (!striche.length) return befehlFormenErsetzen(formen);
    return befehlBuendel([befehlErsetzen(striche), befehlFormenErsetzen(formen)]);
  }

  /** Striche und Formen in einem Schritt hinzufügen. */
  private hinzufuegen(striche: readonly Strich[], formen: readonly Form[]): Befehl {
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
    const s = this.seiteR();
    this.auswahlSetzen([
      ...this.blatt.striche.filter((x) => aufSeite(rahmenVon(x), s)).map((x) => x.id),
      ...this.blatt.formen.filter((f) => aufSeite(formRahmen(f), s)).map((f) => f.id),
    ]);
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
    this.ansicht.y = -(y - this.blatt.papier.zeilenhoehe) * this.ansicht.z;
    this.klemmen();
    this.anwenden();
  }

  private ausfuehren(befehl: Befehl): void {
    this.verlauf.ausfuehren(this.blatt, befehl);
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
    if (e.ctrlKey) {
      this.zoomen(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
      return;
    }
    this.rollen(-e.deltaX, -e.deltaY);
  }
}
