/**
 * Laden und Sichern einer Leinwand. Geschrieben wird nur, was sich geändert hat: erst die PNG der Ebenen,
 * dann `malerei.json`, zuletzt das Gesamtbild. So zeigt die Angabendatei nie auf Pixel, die es noch nicht gibt.
 *
 * Hat ein anderes Gerät dieselbe Ebene bemalt, bleiben beide Fassungen als zwei Ebenen stehen. Die Angaben selbst führt
 * `bildZusammenfuehren` zusammen.
 */
import type { AblageFehler, Arbeitsbereich, Ergebnis, Fassung, RelPfad } from '../../ablage/schnittstelle';
import { gut } from '../../ablage/schnittstelle';
import { MALEREI_DATEI, verbinden } from '../../kern/pfade';
import { Packer } from '../../malerei/format/packer';
import { geloest } from '../../malerei/format/png';
import type { Maler } from '../../malerei/gl/maler';
import { bildLesen, bildSchreiben, bildZusammenfuehren, ebeneNeu, flaechen, flaechenVon, GESAMTBILD, type Bild, type Ebene, type Flaeche } from '../../malerei/modell';
import { istBeilage } from '../../malerei/konstruktion/modell';
import { MALEREI } from '../../malerei/vorgaben';
import { bilderIn } from './mittel';

/** Was die Sicherung vom Studio braucht. */
export interface Quelle {
  /** Ordner des Bildes; er wechselt, wenn das Bild umbenannt oder verschoben wird. */
  ordner(): RelPfad;
  bild(): Bild;
  maler(): Maler | null;
  /** Das Bild nach dem Zusammenführen; die Pixel der Ebenen in `anders` sind im Malkern schon nachgezogen. */
  uebernehmen(bild: Bild, anders: readonly string[]): void;
  /** Ein anderes Gerät hat das Blatt umgebaut: Alles entsteht aus der Ablage neu. */
  neuesMass(bild: Bild): void;
  geteilt(name: string): void;
  /** Ändert gerade jemand Angaben oder Objekte an einem Zug? */
  zieht(): boolean;
}

type Zeichnen = (c: CanvasRenderingContext2D, bild: CanvasImageSource, b: number, h: number) => void;
/** So lange wartet das Zusammenführen höchstens auf das Ende eines Strichs, bevor es ihn später noch einmal versucht. */
const WARTEN_MS = 30_000;

/** Pixel (vormultipliziert) als Zeichenfläche. */
export function alsFlaeche(daten: Uint8Array, breite: number, hoehe: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = breite;
  c.height = hoehe;
  c.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(geloest(daten)), breite, hoehe), 0, 0);
  return c;
}

export class Sicherung {
  private readonly packer = new Packer();
  private readonly fassungen = new Map<string, Fassung>();
  private basis: { text: string; fassung: Fassung } | null = null;
  /** Zuletzt gesicherte PNG je Ebene: daraus entsteht das Bild neu, wenn der Grafikspeicher verloren geht. */
  private readonly png = new Map<string, Uint8Array>();
  private readonly geaendert = new Set<string>();
  private angabenOffen = false;
  /** Dateien von Ebenen, die es nicht mehr gibt; sie gehen beim Verlassen in den Papierkorb. */
  private readonly verwaist = new Set<string>();
  private laeuft: Promise<AblageFehler | null> | null = null;

  constructor(private readonly bereich: Arbeitsbereich, private readonly quelle: Quelle) {}

  private get ordner(): RelPfad {
    return this.quelle.ordner();
  }

  get offen(): boolean {
    return this.angabenOffen || this.geaendert.size > 0;
  }
  ebeneGeaendert(id: string): void {
    this.geaendert.add(id);
  }
  angabenGeaendert(): void {
    this.angabenOffen = true;
  }

  // ---------- Laden ----------

  /** `null` als Wert: die Datei ist da, aber kein Bild. */
  async angabenLesen(): Promise<Ergebnis<Bild | null>> {
    const r = await this.bereich.leseText(verbinden(this.ordner, MALEREI_DATEI));
    if (!r.ok) return r;
    this.basis = { text: r.wert.text, fassung: r.wert.fassung };
    return gut(bildLesen(r.wert.text));
  }

  /** Legt die Ebene im Malkern an und füllt sie aus ihrer Datei; eine neue Ebene ohne Datei bleibt leer. */
  async ebeneLaden(maler: Maler, e: Ebene): Promise<AblageFehler | null> {
    // Eine Konstruktion malt sich aus ihren Objekten, das PNG ist nur für andere Programme da.
    for (const f of flaechenVon(e)) {
      if (f.art === 'zeichnung') continue;
      const geholt = await this.ebeneHolen(maler, f);
      if (typeof geholt !== 'function') return geholt;
      geholt();
    }
    return null;
  }

  /** Ebene aus dem zuletzt gesicherten PNG (nach verlorenem Grafikspeicher oder in ein Blatt anderer Größe). */
  async ebeneFuellen(maler: Maler, id: string, zeichnen?: Zeichnen): Promise<void> {
    (await this.ebeneVorbereiten(maler, id, this.png.get(id), zeichnen))();
  }

  /**
   * Liest die Datei der Ebene; was zurückkommt, setzt sie in einem Zug ein. So fehlt eine Ebene nie, während ihr PNG
   * noch unterwegs ist und auf ihr gemalt wird.
   */
  private async ebeneHolen(maler: Maler, e: Pick<Flaeche, 'id' | 'datei'>): Promise<(() => void) | AblageFehler> {
    const r = await this.bereich.leseBinaer(verbinden(this.ordner, e.datei));
    if (!r.ok && r.fehler.art !== 'nicht_gefunden') return r.fehler;
    const einsetzen = await this.ebeneVorbereiten(maler, e.id, r.ok ? r.wert.daten : undefined);
    return () => {
      if (r.ok) {
        this.fassungen.set(e.datei, r.wert.fassung);
        this.png.set(e.id, r.wert.daten);
      }
      einsetzen();
    };
  }

  private async ebeneVorbereiten(maler: Maler, id: string, datei: Uint8Array | undefined, zeichnen?: Zeichnen): Promise<() => void> {
    const gelesen = datei && (await this.packer.lesen(datei).catch(() => null));
    if (gelesen && !zeichnen && gelesen.breite === maler.breite && gelesen.hoehe === maler.hoehe) {
      return () => maler.gl.schreiben(maler.ebeneAnlegen(id), maler.ganz, gelesen.daten);
    }
    const leer = (): void => void maler.ebeneAnlegen(id);
    if (!datei) return leer;
    const bild = gelesen ? alsFlaeche(gelesen.daten, gelesen.breite, gelesen.hoehe) : await createImageBitmap(new Blob([datei as BlobPart])).catch(() => null);
    const c = document.createElement('canvas');
    c.width = maler.breite;
    c.height = maler.hoehe;
    const k = c.getContext('2d');
    if (!bild || !k) return leer;
    k.imageSmoothingQuality = 'high';
    if (zeichnen) zeichnen(k, bild, bild.width, bild.height);
    else k.drawImage(bild, 0, 0);
    return () => maler.gl.bildSchreiben(maler.ebeneAnlegen(id), c);
  }

  // ---------- Sichern ----------

  /** Sichert alles Offene; null, wenn es geklappt hat. Läuft schon eine Sicherung, folgt danach eine zweite. */
  async jetzt(): Promise<AblageFehler | null> {
    return this.allein(async () => (this.offen ? this.durchlauf() : null));
  }

  /** Holt nach, was ein anderes Gerät inzwischen gesichert hat. Eigenes, noch nicht Gesichertes bleibt. */
  async nachholen(): Promise<AblageFehler | null> {
    return this.allein(async () => {
      const maler = this.quelle.maler();
      if (!maler || !this.basis || maler.gl.gl.isContextLost()) return null;
      const r = await this.bereich.leseText(verbinden(this.ordner, MALEREI_DATEI));
      if (!r.ok) return r.fehler;
      if (r.wert.text === this.basis.text) {
        this.basis.fassung = r.wert.fassung;
        return null;
      }
      const alt = this.basis.text;
      const fehler = await this.nachziehen(maler, alt, r.wert.text);
      // Erst jetzt ist der fremde Stand übernommen: Scheitert es, versucht es das nächste Sichern wieder.
      if (!fehler) this.basis = { text: r.wert.text, fassung: r.wert.fassung };
      return fehler;
    });
  }

  /**
   * Das Bild liegt jetzt in einem anderen Ordner. Manche Ablage gibt den Dateien dabei eine neue Zeit; ohne die neuen
   * Fassungen hielte das nächste Sichern sie für die Arbeit eines anderen Geräts und legte jede Ebene doppelt an.
   */
  async umgezogen(): Promise<void> {
    await this.allein(async () => {
      const r = await this.bereich.auflisten(this.ordner, { rekursiv: true });
      if (!r.ok) return r.fehler;
      const da = new Map(r.wert.map((e) => [e.pfad, e.fassung]));
      const nach = (datei: string, alt: Fassung): Fassung => {
        const neu = da.get(verbinden(this.ordner, datei));
        return neu?.groesse === alt.groesse ? neu : alt;
      };
      for (const [datei, alt] of this.fassungen) this.fassungen.set(datei, nach(datei, alt));
      if (this.basis) this.basis.fassung = nach(MALEREI_DATEI, this.basis.fassung);
      return null;
    });
  }

  private async allein(tun: () => Promise<AblageFehler | null>): Promise<AblageFehler | null> {
    while (this.laeuft) await this.laeuft;
    this.laeuft = tun().catch((f: unknown): AblageFehler => ({ art: 'unbekannt', ursache: String(f) }));
    try {
      return await this.laeuft;
    } finally {
      this.laeuft = null;
    }
  }

  private async durchlauf(): Promise<AblageFehler | null> {
    const maler = this.quelle.maler();
    if (!maler || maler.gl.gl.isContextLost()) return { art: 'unbekannt', ursache: 'grafik' };
    const ids = [...this.geaendert];
    for (const id of ids) {
      this.geaendert.delete(id);
      const fehler = await this.ebeneSichern(maler, id);
      if (fehler) {
        this.geaendert.add(id);
        return fehler;
      }
    }
    this.angabenOffen = false;
    const fehler = await this.angabenSichern(maler);
    if (fehler) {
      this.angabenOffen = true;
      return fehler;
    }
    await this.gesamtSichern(maler);
    return null;
  }

  private async pngVon(maler: Maler, id: string): Promise<Uint8Array | null> {
    const ziel = maler.ebene(id);
    if (!ziel) return null;
    return this.packer.schreiben(await maler.gl.lesenSpaeter(ziel), maler.breite, maler.hoehe);
  }

  private async ebeneSichern(maler: Maler, id: string): Promise<AblageFehler | null> {
    const e = flaechen(this.quelle.bild()).find((x) => x.id === id);
    const png = e && (await this.pngVon(maler, id));
    if (!e || !png) return null;
    const r = await this.schreiben(e.datei, png);
    if (r.ok) {
      this.png.set(id, png);
      this.standSetzen(id);
      return null;
    }
    if (r.fehler.art !== 'konflikt' && r.fehler.art !== 'existiert_schon') return r.fehler;
    const ebene = this.quelle.bild().ebenen.find((x) => x.id === id);
    if (ebene && !ebene.zeichnung) return this.teilen(maler, ebene, png);
    // Objekte führt die Angabendatei zusammen, ihr Bild folgt nur; eine zweite Maske an einer Ebene gibt es nicht: Das neueste gewinnt.
    const fehler = await this.ueberschreiben(e.datei, png);
    if (!fehler) this.standSetzen(id);
    return fehler;
  }

  private async schreiben(datei: string, daten: Uint8Array): Promise<Ergebnis<Fassung>> {
    const erwartet = this.fassungen.get(datei);
    const r = await this.bereich.schreibeBinaer(verbinden(this.ordner, datei), daten, erwartet ? { erwartet } : { neu: true });
    if (r.ok) this.fassungen.set(datei, r.wert);
    return r;
  }

  /** Steigt je Ebene immer, auch wenn die Uhr eines Geräts nachgeht. */
  private standSetzen(id: string): void {
    const neuer = (stand: number): number => Math.max(Date.now(), stand + 1);
    const b = this.quelle.bild();
    this.quelle.uebernehmen({ ...b, ebenen: b.ebenen.map((e) => (e.id === id ? { ...e, stand: neuer(e.stand) } : e.maske?.id === id ? { ...e, maske: { ...e.maske, stand: neuer(e.maske.stand) } } : e)) }, []);
  }

  /** Dieselbe Ebene hat ein anderes Gerät geändert: Seine Fassung bleibt an ihrem Platz, diese kommt als Ebene darüber. */
  private async teilen(maler: Maler, e: Ebene, png: Uint8Array): Promise<AblageFehler | null> {
    // Die Maske bleibt bei der Fassung des anderen Geräts; an zweien zugleich hinge dieselbe Datei.
    const { maske: _, ...ohneMaske } = e;
    const eigene: Ebene = { ...ohneMaske, ...(({ id, datei }) => ({ id, datei }))(ebeneNeu('')), name: `${e.name} 2`, stand: Date.now() };
    const r = await this.schreiben(eigene.datei, png);
    if (!r.ok) return r.fehler;
    const einsetzen = await this.ebeneHolen(maler, e);
    if (typeof einsetzen !== 'function') return einsetzen;
    if (!(await this.ruhig(maler))) return { art: 'unbekannt', ursache: 'strich' };
    const pixel = maler.ebeneLoesen(e.id);
    if (pixel) maler.ebeneEinhaengen(eigene.id, pixel);
    this.png.set(eigene.id, png);
    // Was inzwischen dazukam, liegt mit auf der eigenen Fassung.
    if (this.geaendert.delete(e.id)) this.geaendert.add(eigene.id);
    einsetzen();
    const b = this.quelle.bild();
    this.quelle.uebernehmen({ ...b, aktiv: b.aktiv === e.id ? eigene.id : b.aktiv, ebenen: b.ebenen.flatMap((x) => (x.id === e.id ? [x, eigene] : [x])) }, [e.id, eigene.id]);
    this.quelle.geteilt(e.name);
    return null;
  }

  /** Wartet, bis kein Strich und keine Vorschau mehr läuft; false, wenn es zu lange dauert. */
  private async ruhig(maler: Maler): Promise<boolean> {
    for (let ms = 0; maler.malt || this.quelle.zieht(); ms += 60) {
      if (ms > WARTEN_MS) return false;
      await new Promise((ok) => setTimeout(ok, 60));
    }
    return this.quelle.maler() === maler;
  }

  private async angabenSichern(maler: Maler): Promise<AblageFehler | null> {
    const pfad = verbinden(this.ordner, MALEREI_DATEI);
    for (let versuch = 0; versuch < 3; versuch++) {
      const b = this.quelle.bild();
      const text = bildSchreiben(b);
      const w = await this.bereich.schreibeText(pfad, text, this.basis ? { erwartet: this.basis.fassung, basisText: this.basis.text } : { neu: true });
      if (w.ok) {
        const gilt = w.wert.text ?? text;
        const fassung = { geaendert: w.wert.geaendert, groesse: w.wert.groesse };
        const fehler = gilt === text ? null : await this.nachziehen(maler, text, gilt);
        this.basis = fehler ? { text, fassung } : { text: gilt, fassung };
        return fehler;
      }
      if (w.fehler.art !== 'konflikt') return w.fehler;
      const fremd = await this.bereich.leseText(pfad);
      if (!fremd.ok) return fremd.fehler;
      const fehler = await this.nachziehen(maler, this.basis?.text ?? fremd.wert.text, fremd.wert.text);
      if (fehler) return fehler;
      this.basis = { text: fremd.wert.text, fassung: fremd.wert.fassung };
    }
    return { art: 'konflikt', pfad };
  }

  /**
   * Bringt Blatt und Malkern auf den Stand von `fremd`, zusammengeführt mit dem, was hier seit `basis` geschah: Ebenen,
   * die ein anderes Gerät angelegt, bemalt oder entfernt hat. Eine Ebene mit eigenen ungesicherten Pixeln bleibt, wie
   * sie ist; beim Sichern entstehen daraus zwei (`teilen`).
   */
  private async nachziehen(maler: Maler, basis: string, fremd: string): Promise<AblageFehler | null> {
    const f = bildLesen(fremd);
    // Eine unlesbare Angabendatei überschreibt MarkdownCraft nie.
    if (!f) return { art: 'konflikt', pfad: verbinden(this.ordner, MALEREI_DATEI) };
    const zusammen = (): Bild => bildLesen(bildZusammenfuehren(basis, bildSchreiben(this.quelle.bild()), fremd) ?? fremd) ?? f;
    const { breite, hoehe } = this.quelle.bild();
    if (f.breite !== breite || f.hoehe !== hoehe) {
      for (const id of [...this.geaendert]) {
        const fehler = await this.ebeneSichern(maler, id);
        if (fehler) return fehler;
        this.geaendert.delete(id);
      }
      this.quelle.neuesMass(zusammen());
      return null;
    }
    const alteFassung = bildLesen(basis);
    const vorher = new Map(alteFassung ? flaechen(alteFassung).map((e) => [e.id, e.stand]) : []);
    const geholt = new Map<string, () => void>();
    for (const e of flaechen(f)) {
      if (e.art === 'zeichnung' || this.geaendert.has(e.id) || (maler.ebene(e.id) && vorher.get(e.id) === e.stand)) continue;
      const einsetzen = await this.ebeneHolen(maler, e);
      if (typeof einsetzen !== 'function') return einsetzen;
      geholt.set(e.id, einsetzen);
    }
    if (!(await this.ruhig(maler))) return { art: 'unbekannt', ursache: 'strich' };
    // Ab hier ohne Pause: Was in der Zwischenzeit hier geschah, zählt mit.
    const alt = this.quelle.bild();
    const neu = zusammen();
    const anders: string[] = [];
    for (const [id, einsetzen] of geholt) {
      if (this.geaendert.has(id) || !flaechen(neu).some((e) => e.id === id)) continue;
      maler.gl.freigeben(maler.ebeneLoesen(id));
      einsetzen();
      anders.push(id);
    }
    for (const e of flaechen(alt)) {
      if (flaechen(neu).some((x) => x.id === e.id)) continue;
      maler.gl.freigeben(maler.ebeneLoesen(e.id));
      this.geaendert.delete(e.id);
      anders.push(e.id);
    }
    // Kamen Objekte beider Geräte zusammen, zeigt noch kein PNG das gemeinsame Bild.
    for (const e of neu.ebenen) if (e.zeichnung && JSON.stringify(e.zeichnung) !== JSON.stringify(f.ebenen.find((x) => x.id === e.id)?.zeichnung)) this.geaendert.add(e.id);
    // Welche Ebene gewählt ist, entscheidet jedes Gerät für sich.
    const aktiv = neu.ebenen.some((e) => e.id === alt.aktiv) ? alt.aktiv : neu.aktiv;
    this.quelle.uebernehmen({ ...neu, aktiv }, anders);
    return null;
  }

  private async gesamtSichern(maler: Maler): Promise<void> {
    const k = Math.min(1, MALEREI.sichern.vorschauSeite / Math.max(maler.breite, maler.hoehe));
    const [b, h] = [Math.max(1, Math.round(maler.breite * k)), Math.max(1, Math.round(maler.hoehe * k))];
    const png = await this.packer.schreiben(maler.vorschau(b, h), b, h);
    const r = await this.schreiben(GESAMTBILD, png);
    // Das Gesamtbild ist nur abgeleitet: Das neueste gewinnt.
    if (!r.ok && (r.fehler.art === 'konflikt' || r.fehler.art === 'existiert_schon')) await this.ueberschreiben(GESAMTBILD, png);
  }
  private async ueberschreiben(datei: string, daten: Uint8Array): Promise<AblageFehler | null> {
    const w = await this.bereich.schreibeBinaer(verbinden(this.ordner, datei), daten);
    if (w.ok) this.fassungen.set(datei, w.wert);
    return w.ok ? null : w.fehler;
  }

  // ---------- Ausgeben, Umbauen, Verlassen ----------

  /** PNG aller Ebenen auf dem neuesten Stand, nach Dateiname. */
  async ebenenPng(maler: Maler): Promise<Map<string, Uint8Array>> {
    const aus = new Map<string, Uint8Array>();
    for (const e of flaechen(this.quelle.bild())) {
      const png = (!this.geaendert.has(e.id) && this.png.get(e.id)) || (await this.pngVon(maler, e.id));
      if (png) aus.set(e.datei, png);
    }
    return aus;
  }
  pixelPng(daten: Uint8Array, breite: number, hoehe: number): Promise<Uint8Array> {
    return this.packer.schreiben(daten, breite, hoehe);
  }
  /** Hält alle Ebenen als PNG fest, bevor der Malkern neu entsteht. */
  async festhalten(maler: Maler): Promise<void> {
    for (const e of flaechen(this.quelle.bild())) {
      if (!this.geaendert.has(e.id) && this.png.has(e.id)) continue;
      const png = await this.pngVon(maler, e.id);
      if (png) this.png.set(e.id, png);
    }
  }

  /** Die Pixel aller Ebenen, wie `festhalten` sie zuletzt gesehen hat. Die Felder selbst ändert niemand. */
  pixelstand(): ReadonlyMap<string, Uint8Array> {
    return new Map(flaechen(this.quelle.bild()).flatMap((f) => { const p = this.png.get(f.id); return p ? [[f.id, p] as const] : []; }));
  }
  pixelstandSetzen(stand: ReadonlyMap<string, Uint8Array>): void {
    for (const [id, png] of stand) this.png.set(id, png);
  }

  ebeneEntfernt(datei: string): void {
    this.verwaist.add(datei);
  }
  /** Dateien, auf die keine Ebene mehr zeigt und die es in der Ablage gibt. */
  verwaiste(): RelPfad[] {
    const da = new Set(flaechen(this.quelle.bild()).map((e) => e.datei));
    const { schriften, ebenen } = this.quelle.bild();
    for (const d of [...schriften.map((s) => s.datei), ...bilderIn(ebenen.flatMap((e) => e.zeichnung ?? []))]) da.add(d);
    // Eingesetzte Bilder und Schriften kennt die Sicherung nur, wenn sie hier gelesen oder angelegt wurden.
    const beigaben = [...this.fassungen.keys()].filter(istBeilage);
    return [...new Set([...this.verwaist, ...beigaben])].filter((d) => !da.has(d) && this.fassungen.has(d)).map((d) => verbinden(this.ordner, d));
  }

  async beilageLesen(datei: string): Promise<Uint8Array | null> {
    const r = await this.bereich.leseBinaer(verbinden(this.ordner, datei));
    if (!r.ok) return null;
    this.fassungen.set(datei, r.wert.fassung);
    return r.wert.daten;
  }
  async beilageSchreiben(datei: string, daten: Uint8Array): Promise<AblageFehler | null> {
    const r = await this.schreiben(datei, daten);
    if (r.ok) return null;
    return r.fehler.art === 'existiert_schon' || r.fehler.art === 'konflikt' ? this.ueberschreiben(datei, daten) : r.fehler;
  }

  beenden(): void {
    this.packer.beenden();
  }
}
