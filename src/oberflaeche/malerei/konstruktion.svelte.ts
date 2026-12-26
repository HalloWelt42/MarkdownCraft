/**
 * Konstruieren auf der Malfläche: was entsteht, was gewählt ist und wie Zeiger und Zahlen es ändern.
 *
 * Eine Form entsteht auf zwei Wegen, und beide gelten immer: ziehen (Stift) oder Klick für Klick (Maus). Bleibt der
 * Zeiger beim Aufsetzen liegen, folgt die Form ihm bis zum nächsten Klick. Währenddessen halten eingetippte Maße.
 */
import { fuellenAn, mitQuellen, nachfuehren, ohneVerwaiste } from '../../malerei/konstruktion/bezuege';
import { drittelLinien, fangen, netzVon, type Fang, type FangLage, type Netzpunkte, type RasterNetz } from '../../malerei/konstruktion/einrasten';
import { abbilden, alsKurve, blaetter, bogenDurch, istFuellbar, istGeschlossen, liegtImRahmen, objektAn, rahmenVon, schluesselpunkte, umPunkt, umriss, verschiebung, weit, winkelVon, zwischenpunkt, type Abbildung, type Rahmen } from '../../malerei/konstruktion/geometrie';
import { glattDurch, istGlatt, knotenGlatt, knotenOrt, knotenWeg } from '../../malerei/konstruktion/kurve';
import { abbildungAus, ausrichten, verteilen, formgriffe, griffRunden, griffSetzen, masseVon, massGeht, masseZwischen, massSetzen, messungAn, runden, verlaufNeu, verlaufOrte, zwingen, type Ausrichtung, type Feldname, type Formgriff, type Masse, type Zugart } from '../../malerei/konstruktion/masse';
import { gestaltet, istBehaelter, kennungNeu, kopien, listeErsetzen, listeIn, objekteWandeln, type Aussehen, type Bezug, type KombiWeise, type Kurve, type Mass, type Objekt, type Ort, type Pfad, type Pfeil, type Schrifttext, type Verlauf } from '../../malerei/konstruktion/modell';
import { APP_SCHRIFT_KENNUNGEN, familie, istAppSchrift, textBild, textSetzen } from '../../malerei/konstruktion/schrift';
import type { Gerade } from '../../malerei/konstruktion/geometrie';
import type { Ebene, Schriftdatei } from '../../malerei/modell';
import type { Vorlage } from '../../malerei/format/vorlage';
import { svgLesen, type SvgBild } from '../../malerei/svg/lesen';
import { svgSchreiben } from '../../malerei/svg/schreiben';
import { deckendUeber, istSichtbar, konstruktionUeber } from '../../malerei/gruppen';
import { griffOrte, lageVon, ziehen, type Griff, type Lage } from '../../malerei/verwandeln';
import { MALEREI } from '../../malerei/vorgaben';
import type { KonstruktionWahl, KonstruktionWerkzeug } from '../../malerei/wahl';
import { M } from '../../texte/malerei';
import { melden } from '../zustand/meldungen.svelte';
import { schriftenIn, type Beigaben } from './mittel';
import { laengeText } from './namen';
import type { MalZeiger, Studio } from './studio.svelte';

const K = MALEREI.konstruktion;
type Formwerkzeug = Exclude<KonstruktionWerkzeug, 'waehlen' | 'fuellen' | 'text'>;
const ZUGARTEN: Record<Formwerkzeug, Zugart> = { linie: 'strecke', zug: 'strecke', kurve: 'strecke', bogen: 'strecke', mass: 'strecke', kreis: 'kreis', vieleck: 'radius', rechteck: 'kasten', ellipse: 'kasten' };

/** Formen, die Punkt für Punkt entstehen. */
const reiht = (art: Formwerkzeug | undefined): boolean => art === 'zug' || art === 'kurve';

export interface Entwurf {
  art: Formwerkzeug;
  /** Feste Punkte; außer bei Linienzug und Kurve ist es einer. */
  punkte: Ort[];
  jetzt: Ort;
  bezuege: (Bezug | null)[];
  /** Der Zeiger ist oben, die Form folgt ihm bis zum nächsten Klick. */
  wartet: boolean;
}
/** Ecken des Rahmens um mehrere Objekte; Kanten fehlen, weil nur gleichmäßig vergrößert wird. */
export const RAHMENGRIFFE = ['nw', 'no', 'so', 'sw', 'drehen'] as const satisfies readonly Griff[];

type Zug =
  | { art: 'schieben'; von: Ort; ids: Set<string>; basis: readonly Objekt[]; punkte: Ort[]; netz: Netzpunkte; kopie: boolean }
  | { art: 'griff'; griff: Formgriff; objekt: Objekt; basis: readonly Objekt[]; netz: Netzpunkte; mit: ReadonlyMap<string, number[]> }
  | { art: 'rahmen'; griff: Griff; von: Ort; rahmen: Rahmen; lage: Lage; ids: Set<string>; basis: readonly Objekt[] }
  | { art: 'auswahl'; von: Ort; vorher: string[] };

/** Kopierte Objekte mit den Dateien, die sie brauchen; so lassen sie sich auch in ein anderes Bild einfügen. */
/** `text` ist dasselbe als SVG in der Zwischenablage des Systems: daran ist beim Einfügen die eigene Kopie zu erkennen. */
interface Ablage { text: string; objekte: Objekt[]; ordner: string; schriften: Schriftdatei[]; beigaben: Promise<Beigaben> }
let ablage: Ablage | null = null;

/** Schrift der App oder des Bilds mit diesem Namen. */
function schriftFinden(name: string, eigene: readonly Schriftdatei[]): string | null {
  const n = name.toLowerCase();
  return APP_SCHRIFT_KENNUNGEN.find((id) => familie(id).toLowerCase() === n) ?? eigene.find((s) => s.name.toLowerCase() === n || familie(s.id).toLowerCase() === n)?.id ?? null;
}
/** Sagt, was aus einem SVG nicht mitkam. */
function svgMelden(svg: SvgBild): void {
  if (!svg.hinweise.size) return;
  const was = [...svg.hinweise].map((h) => (h === 'schrift' ? M.svg.schrift([...svg.schriften].join(', ')) : M.svg.fehlt[h]));
  melden(M.svg.nichtDabei(was.join(', ')), 'info', undefined, { dauer: 12_000 });
}

export class Konstruktion {
  gewaehlt = $state.raw<string[]>([]);
  /** Geöffnete Gruppen, die innerste zuletzt: Nur ihre Teile lassen sich fassen. */
  offen = $state.raw<string[]>([]);
  entwurf = $state.raw<Entwurf | null>(null);
  fang = $state.raw<Fang | null>(null);
  /** Kurve, deren Knoten gerade offen liegen, und der gewählte davon. */
  knotenVon = $state<string | null>(null);
  knoten = $state<number | null>(null);
  /** Anfang und Ende des Farbverlaufs lassen sich auf dem Blatt ziehen. */
  verlaufOffen = $state(false);
  auswahlrahmen = $state.raw<[Ort, Ort] | null>(null);
  /** Weitere Objekte dazuwählen, ohne Tastatur. */
  mehrfach = $state(false);
  /** Eingetippte Maße der entstehenden Form. */
  fest = $state.raw<Masse>({});
  hatAblage = $state(!!ablage);
  /** Liegt gerade ein Zeiger auf? */
  laeuft = $state(false);
  /** Setzt die Eingabe der Maße; so landet eine getippte Ziffer gleich im ersten Feld. */
  zifferAn: ((ziffer: string) => void) | null = null;

  private zug = $state.raw<Zug | null>(null);
  private unten: Ort = { x: 0, y: 0 };
  private bewegt = false;
  /** Hier entsteht beim Loslassen ein Text. */
  private textAn: Ort | null = null;
  private letzterTipp = { id: '', zeit: 0 };
  private zeiger: Pick<MalZeiger, 'art' | 'umschalt' | 'alt'> = { art: 'maus' };

  constructor(private readonly s: Studio) {}

  get wahl(): KonstruktionWahl {
    return this.s.wahl.konstruktion;
  }
  get aktiv(): boolean {
    return this.s.werkzeug === 'konstruktion';
  }
  /** Zieht gerade jemand an Objekten? Dann wartet, was von außen kommt. */
  get zieht(): boolean {
    return !!this.zug;
  }

  // ---------- Objekte ----------

  /** Die gewählte Ebene, wenn sie eine Konstruktion ist. */
  get ebene(): (Ebene & { zeichnung: Objekt[] }) | null {
    const e = this.s.aktive;
    return e.zeichnung ? (e as Ebene & { zeichnung: Objekt[] }) : null;
  }
  get liste(): readonly Objekt[] {
    return listeIn(this.ebene?.zeichnung ?? [], this.offen);
  }
  get auswahl(): Objekt[] {
    return this.liste.filter((o) => this.gewaehlt.includes(o.id));
  }
  get eines(): Objekt | null {
    const a = this.auswahl;
    return a.length === 1 ? a[0] : null;
  }
  get geoeffnet(): Objekt | null {
    const aussen = this.offen.slice(0, -1);
    return listeIn(this.ebene?.zeichnung ?? [], aussen).find((o) => o.id === this.offen.at(-1)) ?? null;
  }
  /** Nach einer Änderung von außen oder Rückgängig: was es nicht mehr gibt, ist nicht mehr gewählt. */
  abgleichen(): void {
    if (this.offen.length && !this.geoeffnet) this.offen = [];
    const da = new Set(this.liste.map((o) => o.id));
    if (this.gewaehlt.some((id) => !da.has(id))) this.gewaehlt = this.gewaehlt.filter((id) => da.has(id));
  }
  leeren(): void {
    this.knotenZu();
    this.gewaehlt = [];
    this.offen = [];
    this.verwerfen();
  }

  private setzen(basis: readonly Objekt[], tun: (l: readonly Objekt[]) => Objekt[]): void {
    const e = this.ebene;
    if (e) this.s.ebeneLaufend(e.id, { zeichnung: nachfuehren(listeErsetzen(basis, this.offen, tun)) });
  }
  /** Ein Schritt für Rückgängig. */
  private aendern(tun: (l: readonly Objekt[]) => Objekt[]): void {
    if (!this.ebene || !this.frei()) return;
    this.setzen(this.ebene.zeichnung, tun);
    this.s.angabenFertig();
  }
  private frei(): boolean {
    return this.s.bearbeitbar();
  }
  /** Ebene für ein neues Objekt: die gewählte, sonst eine Konstruktion darüber, sonst eine neue über der gewählten. */
  private ebeneFuerNeues(): boolean {
    if (this.ebene) return this.frei();
    const da = konstruktionUeber(this.s.bild);
    if (da) this.s.ebeneWaehlen(da.id);
    else if (!this.s.ebeneDazu(undefined, this.neueEbene)) return false;
    return !!this.ebene;
  }

  /** Ab der zweiten Konstruktion steht eine Nummer im Namen, sonst sind sie in der Liste nicht zu unterscheiden. */
  private get neueEbene(): Partial<Ebene> {
    const da = this.s.bild.ebenen.filter((e) => e.zeichnung).length;
    return { name: this.s.freierName((n) => (n > 1 ? `${M.konstruktion.ebene} ${n}` : M.konstruktion.ebene), da + 1), zeichnung: [] };
  }
  /** Eine weitere Konstruktion über der gewählten Ebene. */
  ebeneNeu(): void {
    if (this.s.ebeneDazu(undefined, this.neueEbene)) this.s.werkzeugWaehlen('konstruktion');
  }

  // ---------- Werkzeuge ----------

  werkzeugWaehlen(w: KonstruktionWerkzeug): void {
    this.verwerfen();
    this.wahl.werkzeug = w;
    if (w !== 'waehlen') {
      this.offen = [];
      this.knotenZu();
    }
    this.s.werkzeugWaehlen('konstruktion');
  }
  /** Verwirft die entstehende Form; false, wenn es keine gab. */
  verwerfen(): boolean {
    const da = !!this.entwurf;
    this.entwurf = null;
    this.fang = null;
    this.fest = {};
    this.auswahlrahmen = null;
    return da;
  }

  // ---------- Einrasten ----------

  private mass(was: { maus: number; stift: number }): number {
    return (this.zeiger.art === 'maus' ? was.maus : was.stift) / this.s.ansicht.zoom;
  }
  get raster(): RasterNetz {
    const r = this.s.raster;
    return r.art === 'quadrat' || r.art === 'iso' ? { art: r.art, abstand: r.abstand, breite: this.s.bild.breite } : null;
  }
  /** Drittel haben Linien statt eines Netzes aus Punkten. */
  get rasterlinien(): readonly Gerade[] {
    return this.s.raster.art === 'drittel' ? drittelLinien(this.s.bild.breite, this.s.bild.hoehe) : [];
  }
  private sichtbar: { teile: readonly Objekt[][]; alle: readonly Objekt[] } = { teile: [], alle: [] };
  /** Alle sichtbaren Objekte; dieselbe Liste, solange sich nichts ändert, denn daran hängt das gemerkte Fangnetz. */
  private get alle(): readonly Objekt[] {
    const teile = this.s.bild.ebenen.filter((e) => istSichtbar(this.s.bild, e) && e.zeichnung).map((e) => e.zeichnung as Objekt[]);
    if (teile.length !== this.sichtbar.teile.length || teile.some((t, i) => t !== this.sichtbar.teile[i])) this.sichtbar = { teile, alle: teile.length === 1 ? teile[0] : teile.flat() };
    return this.sichtbar.alle;
  }
  /** Punkte, an denen eine Hilfslinie beim Ziehen einrastet: an Objekten, Mitte und Rand des Blatts. */
  get ziehpunkte(): Ort[] {
    const { breite: b, hoehe: h } = this.s.bild;
    return [...netzVon(this.alle).punkte, ...netzVon(this.alle).schnitte, ...this.s.fluchtpunkte, { x: 0, y: 0 }, { x: b, y: h }, { x: b / 2, y: h / 2 }];
  }
  private lage(mehr: Partial<FangLage> = {}): FangLage {
    return { netz: netzVon(this.alle), raster: this.raster, rasterlinien: this.rasterlinien, hilfslinien: this.s.hilfslinien, flucht: this.s.fluchtpunkte, wahl: this.wahl.fang, weite: this.mass(K.fang), frei: !!this.zeiger.alt === this.wahl.fang.an, ...mehr };
  }
  /** Längenschritt in Blattpixeln, 0 ohne. Was an einem Punkt oder einer Linie eingerastet ist, bleibt dort. */
  private stufeFuer(f: Fang): number {
    const frei = !!this.zeiger.alt === this.wahl.fang.an;
    return frei || (f.art && f.art !== 'winkel') ? 0 : this.wahl.fang.laenge * this.s.bild.massstab.px;
  }
  /** Einrasten für das Messwerkzeug; `von` hält dazu die Winkelschritte. */
  fangAn(p: Ort, z: Pick<MalZeiger, 'art' | 'umschalt' | 'alt'>, von?: Ort): Fang {
    this.zeiger = z;
    return fangen(p, this.lage(von ? { von, nurWinkel: true } : {}));
  }
  get sichtbare(): readonly Objekt[] {
    return this.alle;
  }
  trefferweite(z: Pick<MalZeiger, 'art' | 'umschalt' | 'alt'>): number {
    this.zeiger = z;
    return this.mass(K.treffer);
  }
  /** Netz ohne die Objekte, die sich gerade bewegen, dafür mit eigenen Punkten. */
  private netzOhne(ids: ReadonlySet<string>, eigene: readonly Ort[] = []): Netzpunkte {
    const n = netzVon(objekteWandeln(this.alle, ids, () => null));
    return eigene.length ? { ...n, punkte: [...n.punkte, ...eigene.map((p) => ({ x: p.x, y: p.y, art: 'ende' as const }))] } : n;
  }

  // ---------- Zeiger ----------

  anfang(z: MalZeiger): void {
    this.zeiger = z;
    this.unten = { x: z.x, y: z.y };
    this.bewegt = false;
    this.laeuft = true;
    const p = this.s.zumBlatt(z);
    const w = this.wahl.werkzeug;
    if (w === 'waehlen') this.waehlenAnfang(z, p);
    else if (w === 'fuellen') this.fuellen(p);
    else if (w === 'text') this.textAn = fangen(p, this.lage()).p;
    else if (this.entwurf) this.fuehren(p);
    else {
      const f = fangen(p, this.lage());
      this.gewaehlt = [];
      this.fest = {};
      this.fang = f;
      this.entwurf = { art: w, punkte: [f.p], jetzt: f.p, bezuege: [f.bezug ?? null], wartet: false };
    }
  }
  weiter(z: MalZeiger): void {
    this.zeiger = z;
    this.bewegt ||= weit(this.unten, z) > K.ziehenAb;
    if (!this.bewegt) return;
    const p = this.s.zumBlatt(z);
    if (this.zug) this.ziehen(this.zug, p);
    else if (this.entwurf) this.fuehren(p);
  }
  ende(z: MalZeiger): void {
    this.zeiger = z;
    this.laeuft = false;
    if (this.zug) this.zugEnde();
    else if (this.textAn) this.textNeu(this.textAn);
    else if (this.entwurf) this.entwurfEnde();
  }
  abbruch(): void {
    this.textAn = null;
    this.laeuft = false;
    if (this.zug && this.zug.art !== 'auswahl') this.setzenZurueck(this.zug.basis);
    this.zug = null;
    this.auswahlrahmen = null;
    if (!this.entwurf?.wartet) this.verwerfen();
  }
  private setzenZurueck(basis: readonly Objekt[]): void {
    const e = this.ebene;
    if (e) this.s.ebeneLaufend(e.id, { zeichnung: basis as Objekt[] });
    this.s.angabenFertig();
  }
  /** Maus oder Stift über dem Blatt: Die Form folgt, oder der Fangpunkt zeigt sich schon vor dem Klick. */
  schweben(z: MalZeiger | null): void {
    if (!this.aktiv || this.laeuft) return;
    if (!z) {
      if (!this.entwurf) this.fang = null;
      return;
    }
    this.zeiger = z;
    const p = this.s.zumBlatt(z);
    if (this.entwurf) this.fuehren(p);
    else this.fang = ['waehlen', 'fuellen', 'text'].includes(this.wahl.werkzeug) ? null : fangen(p, this.lage());
  }
  /** Finger ohne Stift: Ein Tipp wirkt wie ein Klick, Ziehen bewegt weiter das Blatt. */
  tippen(z: MalZeiger): void {
    this.anfang(z);
    this.ende(z);
  }

  // ---------- Entstehende Form ----------

  private fuehren(p: Ort): void {
    const e = this.entwurf;
    if (!e) return;
    const art = ZUGARTEN[e.art];
    const von = e.punkte[e.punkte.length - 1];
    const eigene = reiht(e.art) ? e.punkte : [];
    const netz = netzVon(this.alle);
    let f = fangen(p, this.lage({
      ...(art === 'strecke' || art === 'radius' ? { von, nurWinkel: this.zeiger.umschalt } : {}),
      netz: eigene.length ? { ...netz, punkte: [...netz.punkte, ...eigene.map((q) => ({ ...q, art: 'ende' as const }))] } : netz,
    }));
    if (art === 'kasten' && this.zeiger.umschalt) {
      const seite = Math.max(Math.abs(f.p.x - von.x), Math.abs(f.p.y - von.y));
      f = { p: { x: von.x + (f.p.x < von.x ? -seite : seite), y: von.y + (f.p.y < von.y ? -seite : seite) }, art: null };
    }
    const stufe = this.stufeFuer(f);
    if (stufe) f = { ...f, p: runden(art, von, f.p, stufe) };
    if (Object.keys(this.fest).length) f = { p: zwingen(art, von, f.p, this.fest), art: null };
    this.fang = f;
    this.entwurf = { ...e, jetzt: f.p, bezuege: [e.bezuege[0], f.bezug ?? null] };
  }

  private entwurfEnde(): void {
    const e = this.entwurf;
    if (!e) return;
    const erster = !e.wartet && !this.bewegt;
    if (erster && e.art === 'mass' && !['ende', 'schnitt', 'zentrum'].includes(this.fang?.art ?? '') && this.messen(this.s.zumBlatt(this.unten))) return;
    if (erster) this.entwurf = { ...e, wartet: true };
    else if (reiht(e.art)) this.zugpunkt(e);
    else this.fertig();
  }
  private zugpunkt(e: Entwurf): void {
    const nah = (q: Ort) => weit(q, e.jetzt) < 1e-3;
    if (e.punkte.length > 2 && nah(e.punkte[0])) this.fertig(true);
    else if (nah(e.punkte[e.punkte.length - 1])) {
      if (e.punkte.length > 1) this.fertig();
    } else {
      this.fest = {};
      this.entwurf = { ...e, punkte: [...e.punkte, e.jetzt], wartet: true };
    }
  }

  private get stil(): Aussehen {
    const w = this.wahl;
    return { farbe: this.s.wahl.farbe, staerke: w.staerke, strich: w.strich, fuellung: w.gefuellt ? this.s.wahl.zweitfarbe : null };
  }
  /** Das Objekt, das aus dem Entwurf würde; null, solange es zu klein ist. */
  get entwurfObjekt(): Objekt | null {
    const e = this.entwurf;
    if (!e) return null;
    const [a, b] = [e.punkte[0], e.jetzt];
    if (e.art === 'zug' || e.art === 'kurve') {
      const punkte = weit(e.punkte[e.punkte.length - 1], b) < 1e-3 ? e.punkte : [...e.punkte, b];
      return punkte.length > 1 ? this.gereiht(e.art, punkte, false) : null;
    }
    const l = weit(a, b);
    if (l < 0.5) return null;
    const grund = { ...this.stil, id: '' };
    const m = zwischenpunkt(a, b);
    switch (e.art) {
      case 'linie': return this.pfad([a, b], false);
      case 'rechteck': case 'ellipse': {
        const [bx, hy] = [Math.abs(b.x - a.x), Math.abs(b.y - a.y)];
        if (bx < 0.5 || hy < 0.5) return null;
        return e.art === 'rechteck' ? { ...grund, ...m, art: 'rechteck', b: bx, h: hy, w: 0, rundung: 0 } : { ...grund, ...m, art: 'ellipse', rx: bx / 2, ry: hy / 2, w: 0 };
      }
      case 'kreis': return { ...grund, x: a.x, y: a.y, art: 'ellipse', rx: l, ry: l, w: 0 };
      case 'vieleck': return { ...grund, x: a.x, y: a.y, art: 'vieleck', r: l, ecken: this.wahl.ecken, w: winkelVon(a, b), rundung: 0 };
      case 'bogen': {
        const d = K.woelbung;
        const g = bogenDurch(a, b, { x: m.x + (b.y - a.y) * d, y: m.y - (b.x - a.x) * d });
        return g ? { ...grund, fuellung: null, art: 'bogen', ...g } : null;
      }
      case 'mass': return this.massObjekt({ a, b, bezug: [e.bezuege[0] ?? null, e.bezuege[1] ?? null], seite: b.x >= a.x ? 1 : -1, durchmesser: false });
    }
  }
  private gereiht(art: 'zug' | 'kurve', punkte: Ort[], zu: boolean): Pfad | Kurve {
    if (art === 'zug') return this.pfad(punkte, zu);
    return { ...this.stil, fuellung: zu ? this.stil.fuellung : null, id: '', art: 'kurve', teile: [glattDurch(punkte, zu)], voll: false };
  }
  private pfad(punkte: Ort[], zu: boolean): Pfad {
    const stil = this.stil;
    return { ...stil, id: '', fuellung: zu ? stil.fuellung : null, art: 'pfad', punkte: punkte.map((p) => ({ x: p.x, y: p.y })), zu, rundung: 0, pfeil: zu ? 'keiner' : this.wahl.pfeil };
  }
  private massObjekt(m: { a: Ort; b: Ort; bezug: Mass['bezug']; seite: number; durchmesser: boolean }): Mass {
    const { seite, ...rest } = m;
    return { ...rest, id: '', art: 'mass', farbe: this.s.wahl.farbe, staerke: Math.min(this.wahl.staerke, 3), strich: 'voll', fuellung: null, schrift: K.massSchrift, abstand: m.durchmesser ? 0 : seite * K.massSchrift * K.massAbstand };
  }

  /** Nimmt den letzten Punkt eines Linienzugs zurück; false, wenn es keinen gibt. */
  punktZurueck(): boolean {
    const e = this.entwurf;
    if (!e || !reiht(e.art) || e.punkte.length < 2) return false;
    const punkte = e.punkte.slice(0, -1);
    // Der Stift schwebt nicht: Ohne ihn endet die Vorschau am letzten Punkt.
    this.entwurf = { ...e, punkte, jetzt: this.zeiger.art === 'maus' ? e.jetzt : punkte[punkte.length - 1] };
    this.fang = null;
    return true;
  }
  /** Übernimmt den Entwurf als Objekt und wählt es, damit seine Maße gleich änderbar sind. */
  fertig(zu = false): void {
    const e = this.entwurf;
    if (!e) return;
    // Der Punkt unter dem Zeiger gehört nur dazu, wenn er gesetzt wurde.
    const o = e.art === 'zug' || e.art === 'kurve' ? (e.punkte.length > 1 ? this.gereiht(e.art, e.punkte, zu) : null) : this.entwurfObjekt;
    this.verwerfen();
    if (o) this.dazu([o]);
  }
  /** Eingabetaste oder Knopf: setzt beim Linienzug mit eingetippten Maßen erst den Punkt. */
  abschliessen(): void {
    const e = this.entwurf;
    if (e && reiht(e.art) && Object.keys(this.fest).length) this.zugpunkt(e);
    else this.fertig();
  }
  private dazu(neue: readonly Objekt[]): void {
    if (!this.ebeneFuerNeues()) return;
    const mit = neue.map((o) => (o.id ? o : { ...o, id: kennungNeu() }));
    this.aendern((l) => [...l, ...mit]);
    this.gewaehlt = mit.map((o) => o.id);
    this.verdecktMelden(blaetter(mit).flatMap(schluesselpunkte).slice(0, 12));
  }
  /** Liegt Neues unsichtbar unter einer gefüllten Ebene, sagt das eine Meldung und holt die Konstruktion auf Wunsch davor. */
  private verdecktMelden(orte: readonly Ort[]): void {
    const { s } = this;
    const oben = deckendUeber(s.bild).find((e) => s.maler?.decktAn(e.id, orte));
    if (!oben) return;
    const { aktiv } = s.bild;
    melden(M.meldung.verdeckt(oben.name), 'info', {
      titel: M.konstruktion.nachVorn,
      ausfuehren: () => {
        s.ordnen({ ebene: aktiv }, { ebene: oben.id });
        s.angabenFertig();
      },
    });
  }
  /** Ein Tipp auf eine Kante oder einen Kreis bemaßt sie gleich. */
  private messen(p: Ort): boolean {
    const m = messungAn(this.alle, p, this.mass(K.treffer));
    if (!m) return false;
    this.verwerfen();
    this.dazu([this.massObjekt(m)]);
    return true;
  }

  fuellen(p: Ort): void {
    if (!this.ebene && !this.ebeneFuerNeues()) return;
    const da = fuellenAn(this.liste, p, this.s.wahl.farbe);
    if (!da) melden(M.meldung.nichtGeschlossen, 'info');
    else this.aendern(() => da);
  }

  // ---------- Maße eintippen ----------

  /** Änderbare Maße der entstehenden oder der gewählten Form. */
  get masse(): Masse {
    const e = this.entwurf;
    if (e) return masseZwischen(ZUGARTEN[e.art], e.punkte[e.punkte.length - 1], e.jetzt);
    const o = this.eines;
    return o ? masseVon(o) : {};
  }
  massEingeben(feld: Feldname, wert: number): void {
    const e = this.entwurf;
    if (!massGeht(feld, wert, this.eines?.art === 'mass')) {
      // Beim Tippen steht die Null oft nur vor dem Komma.
      if (!e) melden(M.meldung.massZuKlein, 'info');
      return;
    }
    if (e) {
      this.fest = { ...this.fest, [feld]: wert };
      this.entwurf = { ...e, jetzt: zwingen(ZUGARTEN[e.art], e.punkte[e.punkte.length - 1], e.jetzt, this.fest) };
      return;
    }
    const o = this.eines;
    if (o) this.aendern((l) => l.map((x) => (x === o ? massSetzen(x, feld, wert) : x)));
  }

  // ---------- Wählen ----------

  /** Griffe der Auswahl im Blatt: die der Form selbst oder der Rahmen um mehrere. */
  get griffe(): { form: Formgriff[] } | { rahmen: Rahmen; orte: Record<string, Ort> } | null {
    if (!this.aktiv || this.wahl.werkzeug !== 'waehlen' || !this.gewaehlt.length || this.s.aktive.gesperrt) return null;
    const luft = 30 / this.s.ansicht.zoom;
    const o = this.eines;
    if (o?.verlauf && this.verlaufOffen) {
      const [a, b] = verlaufOrte(o.verlauf);
      return { form: [{ ...a, nr: 0, art: 'verlaufVon' }, { ...b, nr: 0, art: 'verlaufBis' }] };
    }
    if (o?.art === 'flaeche') return null;
    const imRahmen = o && (istBehaelter(o) || o.art === 'text' || o.art === 'bild' || (o.art === 'kurve' && !this.knotenOffen));
    if (o && !imRahmen) return { form: formgriffe(o, luft, this.knoten) };
    const r = this.rahmen;
    return r ? { rahmen: r, orte: griffOrte(r, lageVon(r), luft) } : null;
  }
  get rahmen(): Rahmen | null {
    const ids = mitQuellen(this.liste, this.gewaehlt);
    return rahmenVon(this.liste.filter((o) => ids.has(o.id)));
  }

  private griffAn(p: Ort): Zug | null {
    const g = this.griffe;
    const e = this.ebene;
    if (!g || !e) return null;
    const nah = (q: Ort) => weit(p, q) <= this.mass(K.griff);
    if ('form' in g) {
      const griff = g.form.filter(nah).sort((a, b) => weit(p, a) - weit(p, b))[0];
      const o = this.eines;
      if (griff?.art === 'punkt' && this.knotenOffen) this.knoten = griff.nr;
      return griff && o ? this.griffZug(griff, o, e.zeichnung) : null;
    }
    const name = RAHMENGRIFFE.find((n) => nah(g.orte[n]));
    return name ? { art: 'rahmen', griff: name, von: p, rahmen: g.rahmen, lage: lageVon(g.rahmen), ids: mitQuellen(this.liste, this.gewaehlt), basis: e.zeichnung } : null;
  }
  private griffZug(griff: Formgriff, o: Objekt, basis: readonly Objekt[]): Zug {
    // Punkte anderer Linien an derselben Stelle gehen mit, sonst rissen verbundene Ecken auf.
    const mit = new Map<string, number[]>();
    if (o.art === 'pfad' && griff.art === 'punkt' && !this.zeiger.alt) {
      for (const x of this.liste) {
        if (x === o || x.art !== 'pfad') continue;
        const nrn = x.punkte.flatMap((q, i) => (weit(q, griff) < 0.5 ? [i] : []));
        if (nrn.length) mit.set(x.id, nrn);
      }
    }
    const eigene = o.art === 'pfad' ? o.punkte.filter((_, i) => i !== griff.nr || griff.art === 'neu') : [];
    return { art: 'griff', griff, objekt: o, basis, mit, netz: this.netzOhne(new Set([o.id, ...mit.keys()]), eigene) };
  }

  private waehlenAnfang(z: MalZeiger, p: Ort): void {
    const griff = this.griffAn(p);
    if (griff) {
      this.zug = griff;
      return;
    }
    const dazu = this.mehrfach || !!z.umschalt;
    const o = objektAn(this.liste, p, this.mass(K.treffer)) ?? this.andereEbene(p);
    if (!o) {
      this.zug = { art: 'auswahl', von: p, vorher: dazu ? this.gewaehlt : [] };
      return;
    }
    const zweimal = this.letzterTipp.id === o.id && z.zeit - this.letzterTipp.zeit < K.doppeltMs;
    this.letzterTipp = { id: o.id, zeit: z.zeit };
    if (o.id !== this.knotenVon) this.knotenZu();
    if (zweimal && (istBehaelter(o) || o.art === 'kurve' || o.art === 'text')) {
      this.oeffnen(o.id);
      return;
    }
    if (dazu) this.gewaehlt = this.gewaehlt.includes(o.id) ? this.gewaehlt.filter((id) => id !== o.id) : [...this.gewaehlt, o.id];
    else if (!this.gewaehlt.includes(o.id)) this.gewaehlt = [o.id];
    if (this.gewaehlt.includes(o.id)) this.schiebenBeginnen(p);
  }
  /** Liegt hier etwas auf einer anderen Konstruktion, wird sie zur gewählten Ebene. */
  private andereEbene(p: Ort): Objekt | null {
    if (this.offen.length) return null;
    for (const e of [...this.s.bild.ebenen].reverse()) {
      if (!e.zeichnung || !istSichtbar(this.s.bild, e) || e.gesperrt || e.id === this.s.bild.aktiv) continue;
      const o = objektAn(e.zeichnung, p, this.mass(K.treffer));
      if (!o) continue;
      this.s.ebeneWaehlen(e.id);
      return o;
    }
    return null;
  }
  private schiebenBeginnen(p: Ort): void {
    const e = this.ebene;
    const o = this.eines;
    if (!e || !this.frei()) return;
    // Ein Maß hängt an seinem Objekt; ziehen ändert, wie weit es daneben steht.
    if (o?.art === 'mass') {
      const griff = formgriffe(o, 0).find((g) => g.art === 'abstand');
      if (griff) this.zug = this.griffZug(griff, o, e.zeichnung);
      return;
    }
    const ids = mitQuellen(this.liste, this.gewaehlt);
    this.zug = {
      art: 'schieben', von: p, ids, basis: e.zeichnung, kopie: !!this.zeiger.alt, netz: this.netzOhne(ids),
      punkte: this.liste.filter((x) => ids.has(x.id)).flatMap(schluesselpunkte).slice(0, 60),
    };
  }

  private ziehen(z: Zug, p: Ort): void {
    switch (z.art) {
      case 'auswahl':
        this.auswahlrahmen = [z.von, p];
        return;
      case 'rahmen': {
        const a = abbildungAus(z.rahmen, ziehen(z.rahmen, z.lage, z.griff, z.von, p));
        this.abbildenAlle(z.basis, z.ids, a);
        return;
      }
      case 'schieben': this.schieben(z, p); return;
      case 'griff': this.griffZiehen(z, p);
    }
  }
  private abbildenAlle(basis: readonly Objekt[], ids: ReadonlySet<string>, a: Abbildung): void {
    this.setzen(basis, (l) => l.map((o) => (ids.has(o.id) ? abbilden(o, a) : o)));
  }
  private schieben(z: Zug & { art: 'schieben' }, p: Ort): void {
    if (z.kopie) {
      // Mit Alt bleibt das Original stehen, eine Kopie zieht los.
      const neu = kopien(this.liste.filter((o) => z.ids.has(o.id)));
      z = { ...z, kopie: false, ids: new Set(neu.map((o) => o.id)), basis: listeErsetzen(z.basis, this.offen, (l) => [...l, ...neu]) };
      this.gewaehlt = neu.map((o) => o.id);
      this.zug = z;
    }
    let d = { x: p.x - z.von.x, y: p.y - z.von.y };
    if (this.zeiger.umschalt) d = Math.abs(d.x) > Math.abs(d.y) ? { x: d.x, y: 0 } : { x: 0, y: d.y };
    this.fang = null;
    const lage = this.lage({ netz: z.netz, wahl: { ...this.wahl.fang, linien: false, winkel: false }, frei: !this.wahl.fang.an });
    let bester = Infinity;
    let ruck = { x: 0, y: 0 };
    for (const q of z.punkte) {
      const hier = { x: q.x + d.x, y: q.y + d.y };
      const f = fangen(hier, lage);
      const w = f.art ? weit(f.p, hier) : Infinity;
      if (w < bester) [bester, ruck, this.fang] = [w, { x: f.p.x - hier.x, y: f.p.y - hier.y }, f];
    }
    if (this.zeiger.umschalt) ruck = d.x ? { x: ruck.x, y: 0 } : { x: 0, y: ruck.y };
    this.abbildenAlle(z.basis, z.ids, verschiebung(d.x + ruck.x, d.y + ruck.y));
  }
  private griffZiehen(z: Zug & { art: 'griff' }, p: Ort): void {
    const { griff: g, objekt: o } = z;
    const nachbar = o.art === 'pfad' ? o.punkte[g.nr > 0 && g.art === 'punkt' ? g.nr - 1 : g.nr === 0 && g.art === 'punkt' ? 1 : g.nr] : undefined;
    const drehen = g.art === 'drehen' && 'x' in o ? { x: o.x, y: o.y } : undefined;
    let f: Fang = !['punkt', 'neu', 'drehen'].includes(g.art) ? { p, art: null } : fangen(p, this.lage({ netz: z.netz, von: drehen ?? nachbar, nurWinkel: this.zeiger.umschalt && !!(drehen ?? nachbar) }));
    const stufe = g.art === 'punkt' || g.art === 'neu' ? this.stufeFuer(f) : 0;
    if (stufe) f = { ...f, p: griffRunden(o, g.nr, f.p, stufe, nachbar) };
    this.fang = f;
    const neu = griffSetzen(o, g, f.p, this.zeiger.umschalt, this.zeiger.alt);
    this.setzen(z.basis, (l) => l.map((x) => {
      if (x.id === o.id) return neu.art === 'mass' && g.art === 'punkt' ? { ...neu, bezug: neu.bezug.map((b, i) => (i === g.nr ? (f.bezug ?? null) : b)) as Mass['bezug'] } : neu;
      const nrn = z.mit.get(x.id);
      return nrn && x.art === 'pfad' ? { ...x, punkte: x.punkte.map((q, i) => (nrn.includes(i) ? f.p : q)) } : x;
    }));
  }

  private zugEnde(): void {
    const z = this.zug;
    this.zug = null;
    this.fang = null;
    if (!z) return;
    if (z.art === 'auswahl') {
      const r = this.auswahlrahmen;
      this.auswahlrahmen = null;
      if (!r && this.knotenOffen) this.knoten === null ? this.knotenZu() : (this.knoten = null);
      else if (!r && !z.vorher.length && this.offen.length) this.schliessen();
      else if (!r) this.gewaehlt = z.vorher;
      else {
        const [a, b] = r;
        const rahmen = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), b: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
        this.gewaehlt = [...new Set([...z.vorher, ...this.liste.filter((o) => liegtImRahmen(o, rahmen)).map((o) => o.id)])];
      }
      return;
    }
    if (!this.bewegt) return;
    if (z.art === 'griff' && z.objekt.art === 'kurve' && z.griff.art === 'neu') this.knoten = z.griff.nr + 1;
    if (z.art === 'griff' && z.objekt.art === 'pfad') this.punkteBereinigen(z.objekt.id, z.basis);
    this.s.angabenFertig();
  }
  /** Ein Punkt auf seinen Nachbarn gezogen verschwindet, das Ende auf den Anfang gezogen schließt den Zug. */
  private punkteBereinigen(id: string, basis: readonly Objekt[]): void {
    const o = this.liste.find((x) => x.id === id);
    const e = this.ebene;
    if (!o || o.art !== 'pfad' || !e) return;
    let punkte = o.punkte.filter((p, i) => !i || weit(p, o.punkte[i - 1]) > 1e-3);
    const trifftSich = punkte.length > 1 && weit(punkte[0], punkte[punkte.length - 1]) < 1e-3;
    if (trifftSich) punkte = punkte.slice(0, -1);
    const zu = o.zu || (trifftSich && punkte.length > 2);
    if (punkte.length === o.punkte.length) return;
    if (punkte.length < 2) this.s.ebeneLaufend(e.id, { zeichnung: basis as Objekt[] });
    else this.setzen(e.zeichnung, (l) => l.map((x) => (x.id === id ? { ...o, punkte, zu: zu && punkte.length > 2 } : x)));
  }

  // ---------- Handlungen ----------

  oeffnen(id: string): void {
    const o = this.liste.find((x) => x.id === id);
    // Bearbeiten heißt Fassen: Mit einem Formwerkzeug finge der nächste Zug eine neue Form an.
    this.wahl.werkzeug = 'waehlen';
    if (o?.art === 'text') {
      this.gewaehlt = [id];
      this.s.feld = { id: 'schrift', anker: null };
      return;
    }
    if (o?.art === 'kurve') {
      this.gewaehlt = [id];
      [this.knotenVon, this.knoten] = [id, null];
      return;
    }
    this.offen = [...this.offen, id];
    this.gewaehlt = [];
  }
  schliessen(): void {
    if (this.knotenOffen) {
      this.knotenZu();
      return;
    }
    const id = this.offen.at(-1);
    this.offen = this.offen.slice(0, -1);
    this.gewaehlt = id ? [id] : [];
  }
  allesWaehlen(): void {
    this.gewaehlt = this.liste.map((o) => o.id);
  }
  private mitAuswahl(tun: (o: Objekt) => Objekt | null): void {
    const ids = new Set(this.gewaehlt);
    if (ids.size) this.aendern((l) => objekteWandeln(l, ids, tun));
  }
  loeschen(): void {
    if (this.knotenOffen && this.knoten !== null) this.knotenLoeschen();
    else if (this.gewaehlt.length) this.aendern((l) => ohneVerwaiste(l, objekteWandeln(l, new Set(this.gewaehlt), () => null)));
  }

  // ---------- Knoten einer Kurve ----------

  get knotenOffen(): Kurve | null {
    const o = this.eines;
    return o?.art === 'kurve' && o.id === this.knotenVon ? o : null;
  }
  private knotenZu(): void {
    [this.knotenVon, this.knoten] = [null, null];
  }
  /** Null ohne gewählten Knoten. */
  get knotenGlatt(): boolean | null {
    const [o, nr] = [this.knotenOffen, this.knoten];
    const ort = o && nr !== null ? knotenOrt(o.teile, nr) : null;
    return o && ort ? istGlatt(o.teile[ort.teil].knoten[ort.i]) : null;
  }
  knotenRunden(an: boolean): void {
    const [o, nr] = [this.knotenOffen, this.knoten];
    if (o && nr !== null) this.mitAuswahl(() => ({ ...o, teile: knotenGlatt(o.teile, nr, an) }));
  }
  private knotenLoeschen(): void {
    const [o, nr] = [this.knotenOffen, this.knoten];
    if (!o || nr === null) return;
    const teile = knotenWeg(o.teile, nr);
    this.knoten = null;
    this.mitAuswahl(() => (teile.length ? { ...o, teile } : null));
  }
  /** Formen, die sich in eine freie Kurve umwandeln lassen. */
  get umwandelbar(): boolean {
    return this.auswahl.some((o) => ['pfad', 'rechteck', 'ellipse', 'vieleck', 'bogen'].includes(o.art));
  }
  inKurve(): void {
    this.mitAuswahl((o) => alsKurve(o) ?? o);
    const o = this.eines;
    if (o?.art === 'kurve') this.oeffnen(o.id);
  }

  // ---------- Text, Bilder, SVG ----------

  private textNeu(p: Ort): void {
    this.textAn = null;
    const { breite, hoehe, schriften } = this.s.bild;
    const wahl = this.wahl.schrift;
    const satz = { inhalt: M.konstruktion.textNeu, schrift: istAppSchrift(wahl) || schriften.some((s) => s.id === wahl) ? wahl : 'barlow', groesse: Math.round(Math.max(breite, hoehe) * MALEREI.text.groesse), fett: false, kursiv: false, buendig: 'links' as const, zeile: 1.2 };
    const t = textBild(satz);
    // Der Tipp ist der Anfang der Grundlinie.
    this.dazu([{ ...satz, id: '', art: 'text', x: p.x + t.b / 2, y: p.y - t.grund, b: t.b, h: t.h, w: 0, farbe: null, staerke: 2, strich: 'voll', fuellung: this.s.wahl.farbe }]);
    this.wahl.werkzeug = 'waehlen';
    const o = this.eines;
    if (o) this.oeffnen(o.id);
  }
  get text(): Schrifttext | null {
    const o = this.eines;
    return o?.art === 'text' ? o : null;
  }
  /** Satz des gewählten Texts; `laufend` beim Tippen, danach `s.angabenFertig()`. */
  textAendern(teil: Partial<Pick<Schrifttext, 'inhalt' | 'schrift' | 'groesse' | 'fett' | 'kursiv' | 'buendig' | 'zeile'>>, laufend = false): void {
    const o = this.text;
    if (!o || !this.ebene || !this.frei()) return;
    if (teil.schrift) this.wahl.schrift = teil.schrift;
    this.setzen(this.ebene.zeichnung, (l) => l.map((x) => (x.id === o.id && x.art === 'text' ? textSetzen(x, teil) : x)));
    if (!laufend) this.s.angabenFertig();
  }
  /** Schriftdatei für dieses Bild; der gewählte Text bekommt sie gleich. */
  async schriftDazu(datei: File): Promise<boolean> {
    const s = await this.s.mittel.schriftDazu(datei);
    if (!s) return false;
    this.s.angabenLaufend({ schriften: [...this.s.bild.schriften, s] });
    if (this.text) this.textAendern({ schrift: s.id }, true);
    this.wahl.schrift = s.id;
    this.s.angabenFertig();
    return true;
  }
  schriftWeg(id: string): void {
    this.s.angaben({ schriften: this.s.bild.schriften.filter((s) => s.id !== id) });
  }

  /** Bild als Objekt in der Mitte des Blatts. */
  async bildEinfuegen(datei: Blob): Promise<boolean> {
    const b = await this.s.mittel.bildDazu(datei);
    if (!b) return false;
    const { breite, hoehe } = this.s.bild;
    const k = Math.min(1, (breite * 0.8) / b.breite, (hoehe * 0.8) / b.hoehe);
    this.dazu([{ id: '', art: 'bild', x: breite / 2, y: hoehe / 2, b: b.breite * k, h: b.hoehe * k, w: 0, spiegel: false, datei: b.datei, farbe: null, staerke: 1, strich: 'voll', fuellung: null }]);
    this.werkzeugWaehlen('waehlen');
    return true;
  }
  /** SVG als eigene Konstruktion, eingepasst und als Ganzes gewählt. */
  async svgEinfuegen(text: string, name: string): Promise<boolean> {
    const da = this.s.bild.schriften;
    await this.s.mittel.appSchriften();
    const svg = svgLesen(text, { schrift: (n) => schriftFinden(n, da) });
    if (!svg?.objekte.length) return false;
    if (svg.dateien.size && !(await this.s.mittel.ablegen(svg.dateien))) return false;
    if (!this.s.ebeneDazu(undefined, { name: name.slice(0, 80) || M.konstruktion.ebene, zeichnung: [] })) return true;
    const { breite, hoehe } = this.s.bild;
    const k = Math.min((breite * 0.9) / svg.breite, (hoehe * 0.9) / svg.hoehe);
    const teile = svg.objekte.map((o) => abbilden(o, { k, w: 0, s: 1, x: (breite - svg.breite * k) / 2, y: (hoehe - svg.hoehe * k) / 2 }));
    this.offen = [];
    this.dazu(teile.length > 1 ? [{ id: '', art: 'gruppe', kinder: teile, farbe: null, staerke: 1, strich: 'voll', fuellung: null }] : teile);
    this.werkzeugWaehlen('waehlen');
    svgMelden(svg);
    return true;
  }
  schiebenUm(dx: number, dy: number): void {
    const ids = mitQuellen(this.liste, this.gewaehlt);
    if (ids.size) this.aendern((l) => l.map((o) => (ids.has(o.id) ? abbilden(o, verschiebung(dx, dy)) : o)));
  }
  duplizieren(): void {
    this.dazu(this.versetzt(this.auswahl));
  }
  private versetzt(objekte: readonly Objekt[]): Objekt[] {
    return kopien(objekte).map((o) => abbilden(o, verschiebung(K.versatz, K.versatz)));
  }
  kopieren(): boolean {
    if (!this.gewaehlt.length) return false;
    const { schriften } = this.s.bild;
    const objekte = this.auswahl;
    const { breite, hoehe, massstab } = this.s.bild;
    // Andere Programme bekommen ein SVG; eingesetzte Bilder bleiben dabei außen vor.
    const text = svgSchreiben([{ name: M.konstruktion.ebene, deckkraft: 1, objekte }], breite, hoehe, { text: (px) => laengeText(px, massstab), bild: () => undefined });
    void navigator.clipboard?.writeText(text).catch(() => {});
    ablage = { text, objekte, ordner: this.s.ordner, schriften: schriftenIn(objekte, schriften), beigaben: this.s.mittel.beigaben(objekte, schriften) };
    this.hatAblage = true;
    melden(M.meldung.kopiert, 'erfolg');
    return true;
  }
  einfuegen(): boolean {
    if (!ablage) return false;
    const a = ablage;
    const einsetzen = (): void => {
      const objekte = this.versetzt(a.objekte);
      ablage = { ...a, objekte };
      this.schriftenDazu(a.schriften);
      this.dazu(objekte);
      this.s.angabenFertig();
    };
    if (a.ordner === this.s.ordner) einsetzen();
    // In einem anderen Bild müssen die Dateien da sein, bevor Objekte auf sie zeigen.
    else void a.beigaben.then((b) => this.s.mittel.ablegen(b)).then((gut) => (gut ? einsetzen() : melden(M.meldung.beigabenFehler, 'fehler')));
    return true;
  }
  /** Ist das der Text, den `kopieren` in die Zwischenablage des Systems gelegt hat? */
  istEigeneKopie(text: string): boolean {
    return !!ablage && ablage.text.replace(/\s+/g, '') === text.replace(/\s+/g, '');
  }
  /** Gewählte Objekte oder die ganze Konstruktion, für eine Vorlage. */
  vorlage(): { objekte: Objekt[]; schriften: Schriftdatei[]; rahmen: Rahmen } | null {
    const alles = this.ebene?.zeichnung;
    const objekte = this.auswahl.length ? this.auswahl : alles;
    const r = objekte?.length ? rahmenVon(objekte) : null;
    if (!objekte || !r) return null;
    const luft = Math.max(0, ...blaetter(objekte).map((o) => o.staerke));
    return { objekte: kopien(objekte), schriften: schriftenIn(objekte, this.s.bild.schriften), rahmen: { x: r.x - luft, y: r.y - luft, b: r.b + 2 * luft, h: r.h + 2 * luft } };
  }
  async vorlageEinsetzen(v: Vorlage): Promise<boolean> {
    if (!(await this.s.mittel.ablegen(v.beigaben))) return false;
    const r = rahmenVon(v.objekte);
    if (!r) return false;
    this.schriftenDazu(v.schriften);
    const { breite, hoehe } = this.s.bild;
    const k = Math.min(1, (breite * 0.9) / Math.max(1, r.b), (hoehe * 0.9) / Math.max(1, r.h));
    const lage = umPunkt({ x: r.x + r.b / 2, y: r.y + r.h / 2 }, { k, w: 0, s: 1 }, { x: breite / 2, y: hoehe / 2 });
    this.offen = [];
    this.dazu(kopien(v.objekte).map((o) => abbilden(o, lage)));
    this.s.angabenFertig();
    this.werkzeugWaehlen('waehlen');
    return true;
  }
  private schriftenDazu(neue: readonly Schriftdatei[]): void {
    const fehlt = neue.filter((s) => !this.s.bild.schriften.some((d) => d.id === s.id));
    if (fehlt.length) this.s.angabenLaufend({ schriften: [...this.s.bild.schriften, ...fehlt] });
  }
  /** Zuletzt wurde etwas anderes kopiert. */
  ablageVergessen(): void {
    ablage = null;
    this.hatAblage = false;
  }
  spiegeln(quer: boolean): void {
    const r = this.rahmen;
    if (!r) return;
    const a = umPunkt({ x: r.x + r.b / 2, y: r.y + r.h / 2 }, { k: 1, w: quer ? 180 : 0, s: -1 });
    const ids = mitQuellen(this.liste, this.gewaehlt);
    this.aendern((l) => l.map((o) => (ids.has(o.id) ? abbilden(o, a) : o)));
  }
  ordnen(nachVorn: boolean): void {
    const ids = new Set(this.gewaehlt);
    this.aendern((l) => {
      const [mit, ohne] = [l.filter((o) => ids.has(o.id)), l.filter((o) => !ids.has(o.id))];
      return nachVorn ? [...ohne, ...mit] : [...mit, ...ohne];
    });
  }
  ausrichten(wie: Ausrichtung): void {
    this.versetzen(ausrichten(this.auswahl, wie));
  }
  /** Gleicher Abstand zwischen den gewählten Objekten. */
  verteilen(waagrecht: boolean): void {
    this.versetzen(verteilen(this.auswahl, waagrecht));
  }
  /** Schiebt jedes gewählte Objekt um seinen eigenen Versatz. */
  private versetzen(je: readonly Ort[]): void {
    const a = this.auswahl;
    const um = new Map(je.map((v, i) => [a[i].id, v]));
    this.mitAuswahl((o) => abbilden(o, verschiebung(um.get(o.id)?.x ?? 0, um.get(o.id)?.y ?? 0)));
  }

  /** Ersetzt die Auswahl durch ein Objekt an der Stelle des obersten. */
  private ersetzen(neu: Objekt): void {
    const ids = new Set(this.gewaehlt);
    this.aendern((l) => {
      const stelle = l.reduce((n, o, i) => (ids.has(o.id) ? i : n), 0);
      return l.flatMap((o, i) => (i === stelle ? [neu] : ids.has(o.id) ? [] : [o]));
    });
    this.gewaehlt = [neu.id];
  }
  gruppieren(): void {
    const kinder = this.auswahl;
    if (kinder.length > 1) this.ersetzen({ ...this.stil, id: kennungNeu(), art: 'gruppe', kinder });
  }
  get kombinierbar(): boolean {
    return this.auswahl.filter(istGeschlossen).length > 1;
  }
  kombinieren(weise: KombiWeise): void {
    const o = this.eines;
    if (o?.art === 'kombi') {
      if (this.bleibtEtwas({ ...o, weise })) this.mitAuswahl((x) => ({ ...x, weise }) as Objekt);
      return;
    }
    const kinder = this.auswahl.filter((x) => istGeschlossen(x) && x.art !== 'flaeche');
    if (kinder.length < 2) return;
    const { farbe, staerke, strich, fuellung } = kinder[0];
    const neu: Objekt = { id: kennungNeu(), art: 'kombi', weise, kinder, farbe, staerke, strich, fuellung };
    if (!this.bleibtEtwas(neu)) return;
    this.gewaehlt = kinder.map((x) => x.id);
    this.ersetzen(neu);
  }
  /** Eine Verrechnung ohne Rest nähme die Formen wortlos vom Blatt. */
  private bleibtEtwas(o: Objekt): boolean {
    const da = umriss(o).length > 0;
    if (!da) melden(M.meldung.nichtsUebrig, 'info');
    return da;
  }
  aufloesen(): void {
    const inhalt = new Map(this.auswahl.flatMap((o): [string, Objekt[]][] => {
      if (istBehaelter(o)) return [[o.id, o.kinder]];
      return o.art === 'kurve' && o.teile.length > 1 ? [[o.id, o.teile.map((t) => ({ ...o, id: kennungNeu(), teile: [t] }))]] : [];
    }));
    if (!inhalt.size) return;
    this.aendern((l) => l.flatMap((o) => inhalt.get(o.id) ?? [o]));
    this.gewaehlt = [...inhalt.values()].flat().map((o) => o.id);
  }

  /** Aussehen der Auswahl; `laufend` am Regler, danach `s.angabenFertig()`. */
  aussehen(teil: Partial<Aussehen> & { pfeil?: Pfeil; schrift?: number; zu?: boolean }, laufend = false): void {
    if (!this.gewaehlt.length || !this.ebene || !this.frei()) return;
    const setzen = (o: Objekt): Objekt | null => {
      const { pfeil, schrift, zu, ...stil } = teil;
      if (o.art === 'gruppe') {
        // Durchscheinen soll die Gruppe als Ganzes, alles andere gilt ihren Teilen.
        if ('deckung' in stil) return gestaltet(o, { deckung: stil.deckung });
        const kinder = o.kinder.map(setzen).filter((k): k is Objekt => !!k);
        return kinder.length ? { ...o, kinder } : null;
      }
      if (o.art === 'flaeche' && stil.fuellung === null) return null;
      if (o.art === 'flaeche' || o.art === 'bild') for (const n of Object.keys(stil) as (keyof Aussehen)[]) if (n !== 'deckung' && (o.art === 'bild' || (n !== 'fuellung' && n !== 'verlauf'))) delete stil[n];
      if (!istFuellbar(o) && o.art !== 'kurve') delete stil.fuellung;
      const neu = gestaltet(o, stil);
      if (neu.art === 'kurve' && zu !== undefined) return { ...neu, teile: neu.teile.map((t) => ({ ...t, zu })) };
      if (neu.art === 'pfad') return { ...neu, ...(pfeil ? { pfeil } : {}), ...(zu !== undefined ? { zu: zu && neu.punkte.length > 2 } : {}) };
      return neu.art === 'mass' && schrift ? { ...neu, schrift } : neu;
    };
    const ids = new Set(this.gewaehlt);
    this.setzen(this.ebene.zeichnung, (l) => objekteWandeln(l, ids, setzen));
    if (!laufend) this.s.angabenFertig();
  }
  /** Verlauf als Füllung der Auswahl; `null` macht wieder die schlichte Farbe daraus. */
  verlaufSetzen(art: Verlauf['art'] | null): void {
    const { farbe, zweitfarbe } = this.s.wahl;
    this.verlaufOffen = !!art;
    this.mitAuswahl((o) => {
      if (!art) return gestaltet(o, { verlauf: undefined });
      const r = istFuellbar(o) || o.art === 'flaeche' ? rahmenVon([o]) : null;
      if (!r) return o;
      const stufen = o.verlauf?.stufen ?? [{ t: 0, farbe: o.fuellung ?? farbe, deckung: 1 }, { t: 1, farbe: o.fuellung === zweitfarbe ? farbe : zweitfarbe, deckung: 1 }];
      return gestaltet(o, { fuellung: stufen[0].farbe, verlauf: verlaufNeu(art, r, stufen) });
    });
  }
  verlaufStufen(stufen: Verlauf['stufen'], laufend = false): void {
    if (this.eines?.verlauf) this.aussehen({ fuellung: stufen[0].farbe, verlauf: { ...this.eines.verlauf, stufen } }, laufend);
  }
  /**
   * Escape: schließt das Innerste, erst den Entwurf, dann die Knoten, die Auswahl und die Gruppe. Ein Linienzug endet
   * dabei nach dem letzten gesetzten Punkt; ganz weg ist er erst mit Rückgängig oder dem Knopf zum Abbrechen.
   */
  zurueckziehen(): boolean {
    if (this.entwurf && reiht(this.entwurf.art) && this.entwurf.punkte.length > 1) {
      this.fertig();
      return true;
    }
    if (this.verwerfen()) return true;
    if (this.knotenOffen) this.knotenZu();
    else if (this.gewaehlt.length) this.gewaehlt = [];
    else if (this.offen.length) this.schliessen();
    else return false;
    return true;
  }
}
