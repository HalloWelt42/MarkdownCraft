/**
 * Tinte in Kacheln (Stufe 5, Recherche 10, Abschnitte 3.1 bis 3.4): Fertige Striche und Formen zeichnet ein Worker auf
 * einer OffscreenCanvas in Kacheln fester Größe (`VORGABEN.kacheln`) und schickt sie als ImageBitmap; ohne Worker
 * zeichnet derselbe Code (`handschrift/zeichnen/kachelwerk.ts`) im Hauptfaden, je Bild nur so lange, dass der Stift
 * flüssig bleibt. Der laufende Strich, eben fertige Striche (bis ihre Kacheln stehen) und gezogene Striche des Lassos
 * stehen im Vordergrund auf einer Leinwand in Größe der Fläche, gezeichnet mit demselben Zeichner wie die Kacheln.
 *
 * - Die Kacheln liegen im Blatt und rollen und zoomen mit dessen Transformation, ohne neu gezeichnet zu werden.
 * - Gezeichnet wird im Zoom, in dem die Ansicht ruht; nach dem Zoomen kommen die Kacheln im neuen Maßstab und ersetzen
 *   die gestreckten erst, wenn alle sichtbaren stehen (nie zwei Lagen übereinander, sonst würden Marker dunkler).
 * - Jede Änderung zählt `stand` hoch und markiert die Kacheln, die sie berührt; eine Kachel zeigt den Stand, zu dem sie
 *   gezeichnet wurde, und wird neu gewünscht, solange sie älter ist. Die Wunschliste geht je Bild ganz an den Worker.
 * - Höchstens `hoechstens` Kacheln bleiben im Speicher (iOS begrenzt den Speicher aller Leinwände); die am längsten
 *   nicht gesehenen gehen zuerst.
 */
import type { TintenSchema } from '../../handschrift/papier/zeichnung';
import type { LaufenderStrich } from '../../handschrift/eingabe/zeiger';
import type { Form } from '../../handschrift/formen/modell';
import { bleistiftTeile, stilPfad, umrissVon } from '../../handschrift/geometrie';
import { stiftVon } from '../../handschrift/stifte';
import { rahmenTreffen, rahmenVereint, type Rahmen, type Strich } from '../../handschrift/modell';
import { VORGABEN } from '../../handschrift/vorgaben';
import { formDaten, istForm, strichDaten, zeichenDaten, zeichenRahmen, type FormDaten, type StrichDaten, type Zeichen, type ZeichenDaten } from '../../handschrift/zeichnen/daten';
import { malfarben, type Malfarben } from '../../handschrift/zeichnen/farben';
import { Kachelwerk, kachelBlatt } from '../../handschrift/zeichnen/kachelwerk';
import { Maler, umrissPfad2d, type Leinwand } from '../../handschrift/zeichnen/maler';
import type { AnWorker, KachelAuftrag, VonWorker } from '../../handschrift/zeichnen/nachrichten';
import { schemaNach } from '../../themen/schemata';
import type { Ansicht, Tinte, TintenRahmen } from './tinte';

const K = VORGABEN.kacheln;

/** Gibt es Leinwände (sonst bleibt es bei SVG, etwa in jsdom)? */
export function kachelnMoeglich(): boolean {
  return typeof document !== 'undefined' && typeof CanvasRenderingContext2D !== 'undefined' && typeof Path2D !== 'undefined';
}

/** Gerätepixel je CSS-Pixel, in denen Kacheln und Vordergrund zeichnen (höchstens `faktorHoechstens`). */
export function geraeteFaktor(): number {
  return Math.min(K.faktorHoechstens, Math.max(1, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1));
}

function workerMoeglich(): boolean {
  return typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && typeof OffscreenCanvas.prototype.transferToImageBitmap === 'function';
}

/**
 * Farben des Schemas, das gerade gilt (`themen/darstellung.ts` setzt `data-schema`); auf dunklem Papier (Tafel,
 * Blaupause, Schwarz) die des Schemas Dunkel, auf einer Buchseite immer die des Schemas Hell, damit
 * die Schrift lesbar bleibt.
 */
export function aktuelleMalfarben(papier: TintenSchema | null = null): Malfarben {
  return malfarben(schemaNach(papier ?? document.documentElement.dataset.schema ?? 'hell').farben);
}

function dokumentLeinwand(b: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = b;
  c.height = h;
  return c;
}

// ---------- Quellen: Worker oder Hauptfaden, dieselben Nachrichten ----------

interface Quelle {
  readonly art: 'worker' | 'haupt';
  senden(n: AnWorker): void;
  zerstoeren(): void;
}

class WorkerQuelle implements Quelle {
  readonly art = 'worker' as const;
  private readonly w: Worker;

  constructor(empfang: (n: VonWorker) => void, fehler: () => void) {
    this.w = new Worker(new URL('../../handschrift/zeichnen/kachel-worker.ts', import.meta.url), { type: 'module' });
    this.w.onmessage = (e: MessageEvent<VonWorker>) => empfang(e.data);
    this.w.onerror = (e) => {
      e.preventDefault();
      fehler();
    };
  }

  senden(n: AnWorker): void {
    this.w.postMessage(n);
  }

  zerstoeren(): void {
    this.w.terminate();
  }
}

/** Ohne Worker: dasselbe Kachelwerk im Hauptfaden, je Bild höchstens `hauptBudgetMs`. */
class HauptQuelle implements Quelle {
  readonly art = 'haupt' as const;
  private werk: Kachelwerk | null = null;
  private leinwand: Leinwand | null = null;
  private ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null;
  private liste: KachelAuftrag[] = [];
  private readonly gemalt = new Map<string, number>();
  private bild = 0;
  private aus = false;

  constructor(private readonly empfang: (n: VonWorker) => void) {}

  senden(n: AnWorker): void {
    switch (n.art) {
      case 'start': {
        const fabrik = typeof OffscreenCanvas !== 'undefined' ? (b: number, h: number) => new OffscreenCanvas(b, h) : dokumentLeinwand;
        this.leinwand = fabrik(n.groesse, n.groesse);
        this.ctx = this.leinwand.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
        this.werk = new Kachelwerk(fabrik, n.groesse, n.faktor);
        queueMicrotask(() => this.empfang({ art: 'bereit' }));
        break;
      }
      case 'striche':
        this.werk?.aendern(n.hinzu, n.weg, n.alle);
        break;
      case 'farben':
        this.werk?.farben(n.farben);
        break;
      case 'blass':
        this.werk?.blassSetzen(n.ids);
        break;
      case 'heben':
        this.werk?.hebenSetzen(n.ids);
        break;
      case 'malen':
        this.liste = n.auftraege;
        if (this.liste.length && !this.bild) this.bild = requestAnimationFrame(() => this.schritt());
        break;
    }
  }

  private schritt(): void {
    this.bild = 0;
    if (this.aus || !this.werk || !this.ctx || !this.leinwand) return;
    const ende = performance.now() + K.hauptBudgetMs;
    while (this.liste.length && performance.now() < ende) {
      const a = this.liste.shift() as KachelAuftrag;
      if ((this.gemalt.get(a.schluessel) ?? -1) >= a.noetig) continue;
      this.werk.malen(this.ctx, a.stufe, a.ix, a.iy);
      this.gemalt.set(a.schluessel, a.stand);
      const l = this.leinwand;
      if ('transferToImageBitmap' in l) this.empfang({ art: 'kachel', schluessel: a.schluessel, stand: a.stand, bild: l.transferToImageBitmap() });
      else void createImageBitmap(l).then((bild) => this.empfang({ art: 'kachel', schluessel: a.schluessel, stand: a.stand, bild }));
    }
    if (this.liste.length) this.bild = requestAnimationFrame(() => this.schritt());
  }

  zerstoeren(): void {
    this.aus = true;
    cancelAnimationFrame(this.bild);
  }
}

// ---------- Kacheln ----------

interface Kachel {
  schluessel: string;
  stufe: number;
  ix: number;
  iy: number;
  el: HTMLCanvasElement;
  bild: ImageBitmapRenderingContext | CanvasRenderingContext2D | null;
  /** Stand, zu dem sie gezeichnet ist (-1: noch nie). */
  gemalt: number;
  /** Seit diesem Stand ist sie veraltet. */
  dreck: number;
  zuletzt: number;
}

interface Frisch {
  daten: ZeichenDaten;
  stand: number;
}

/** Gehobene Striche und Formen (das Lasso zieht sie), um dx, dy versetzt im Vordergrund. */
interface Gehoben {
  ids: Set<string>;
  dx: number;
  dy: number;
  daten: ZeichenDaten[];
}

export class KachelTinte implements Tinte {
  private quelle: Quelle;
  private readonly kacheln = new Map<string, Kachel>();
  private readonly nachSchluessel = new Map<string, Kachel>();
  private stand = 0;
  private generation = 0;
  /** Striche und Formen in Zeichenreihenfolge, wie die Kacheln sie kennen. */
  private readonly bekannt = new Map<string, Zeichen>();
  private a: Ansicht = { x: 0, y: 0, z: 1, wisch: 0 };
  private r: TintenRahmen | null = null;
  private zielStufe = 0;
  private angezeigt = 0;
  private faktor = geraeteFaktor();
  /** Meldet einen Wechsel der Pixeldichte (Fenster auf einem anderen Bildschirm, Zoom des Browsers). */
  private dichteAbmelden: () => void = () => {};
  private readonly vorne: Vorne;
  private frischListe: Frisch[] = [];
  private blassIds = new Set<string>();
  private gehoben: Gehoben = { ids: new Set(), dx: 0, dy: 0, daten: [] };
  /** Form, die gerade entsteht oder an einem Griff gezogen wird, und Formen, die solange in den Kacheln fehlen. */
  private vorschauForm: FormDaten | null = null;
  private verborgen = new Set<string>();
  private laufend: LaufenderStrich | null = null;
  private farben: Malfarben = aktuelleMalfarben();
  private planBild = 0;
  private letzteWuensche = '';
  private istBereit = false;
  private readonly bitmapAnzeige = typeof ImageBitmapRenderingContext !== 'undefined';

  constructor(private readonly container: HTMLElement, vorneEl: HTMLCanvasElement, private readonly bereitGemeldet: (bereit: boolean, art: string) => void) {
    this.vorne = new Vorne(vorneEl, this.faktor);
    this.vorne.farben(this.farben);
    this.quelle = this.quelleStarten(workerMoeglich());
    this.dichteBeobachten();
  }

  /**
   * Auf den nächsten Wechsel der Pixeldichte warten: Die Abfrage gilt je Wert, darum nach jedem Wechsel neu. Manche
   * Wechsel (Zoom des Browsers, nachgebildete Geräte) melden sich nur als `resize`, darum zählt auch das.
   */
  private dichteBeobachten(): void {
    this.dichteAbmelden();
    if (typeof devicePixelRatio !== 'number' || typeof addEventListener !== 'function') return;
    const dichte = devicePixelRatio;
    const abfrage = typeof matchMedia === 'function' ? matchMedia(`(resolution: ${dichte}dppx)`) : null;
    const wechsel = () => {
      if (devicePixelRatio === dichte) return;
      this.dichteBeobachten();
      this.faktorPruefen();
    };
    abfrage?.addEventListener?.('change', wechsel);
    addEventListener('resize', wechsel);
    this.dichteAbmelden = () => {
      abfrage?.removeEventListener?.('change', wechsel);
      removeEventListener('resize', wechsel);
    };
  }

  /**
   * Andere Pixeldichte: Kacheln in der neuen Dichte neu zeichnen, sonst wären sie unscharf und lägen neben dem Raster
   * des Vordergrunds. Das Kachelwerk beginnt mit der neuen Dichte von vorn und bekommt alle Striche wieder.
   */
  private faktorPruefen(): void {
    const f = geraeteFaktor();
    if (f === this.faktor) return;
    this.faktor = f;
    this.vorne.faktorSetzen(f);
    if (this.r) this.vorne.groesse(this.r.flaecheBreite, this.r.flaecheHoehe);
    for (const [ort, k] of [...this.kacheln]) this.entfernen(ort, k);
    this.angezeigt = 0;
    this.quelle.senden({ art: 'start', groesse: K.groesse, faktor: f });
    this.quelle.senden({ art: 'farben', farben: this.farben });
    this.quelle.senden({ art: 'striche', hinzu: [...this.bekannt.values()].map(zeichenDaten), weg: [], alle: true });
    this.quelle.senden({ art: 'blass', ids: [...this.blassIds] });
    this.quelle.senden({ art: 'heben', ids: this.ausDenKacheln() });
    this.stand++;
    this.letzteWuensche = '';
    this.planAnfordern();
    this.vorneZeichnen();
  }

  get art(): 'worker' | 'haupt' {
    return this.quelle.art;
  }

  get bereit(): boolean {
    return this.istBereit;
  }

  private quelleStarten(mitWorker: boolean): Quelle {
    const empfang = (n: VonWorker) => this.empfangen(n);
    let q: Quelle;
    try {
      q = mitWorker ? new WorkerQuelle(empfang, () => this.ohneWorker()) : new HauptQuelle(empfang);
    } catch {
      q = new HauptQuelle(empfang);
    }
    q.senden({ art: 'start', groesse: K.groesse, faktor: this.faktor });
    q.senden({ art: 'farben', farben: this.farben });
    return q;
  }

  /** Der Worker kann nicht (kein 2D im Worker, Fehler): alles an den Hauptfaden, alle Kacheln neu. */
  private ohneWorker(): void {
    if (this.quelle.art === 'haupt') return;
    this.quelle.zerstoeren();
    this.quelle = this.quelleStarten(false);
    this.quelle.senden({ art: 'striche', hinzu: [...this.bekannt.values()].map(zeichenDaten), weg: [], alle: true });
    this.quelle.senden({ art: 'blass', ids: [...this.blassIds] });
    this.quelle.senden({ art: 'heben', ids: this.ausDenKacheln() });
    this.stand++;
    for (const k of this.kacheln.values()) k.dreck = this.stand;
    this.letzteWuensche = '';
    this.planAnfordern();
  }

  private empfangen(n: VonWorker): void {
    if (n.art === 'unfaehig') {
      this.ohneWorker();
      return;
    }
    if (n.art !== 'kachel') return;
    const k = this.nachSchluessel.get(n.schluessel);
    if (!k || n.stand < k.gemalt) {
      n.bild.close();
      return;
    }
    if (k.bild && 'transferFromImageBitmap' in k.bild) k.bild.transferFromImageBitmap(n.bild);
    else {
      k.bild?.clearRect(0, 0, K.groesse, K.groesse);
      k.bild?.drawImage(n.bild, 0, 0);
      n.bild.close();
    }
    k.gemalt = n.stand;
    this.planAnfordern();
  }

  // ---------- Striche und Formen ----------

  setzen(striche: readonly Strich[], formen: readonly Form[]): void {
    const neu = new Map<string, Zeichen>();
    for (const s of striche) neu.set(s.id, s);
    for (const f of formen) neu.set(f.id, f);
    const weg: string[] = [];
    const rahmen: Rahmen[] = [];
    for (const [id, z] of this.bekannt) {
      if (neu.get(id) === z) continue;
      weg.push(id);
      rahmen.push(zeichenRahmen(z));
      this.bekannt.delete(id);
    }
    const hinzu: ZeichenDaten[] = [];
    const alle = this.bekannt.size === 0 && weg.length === 0;
    for (const z of neu.values()) {
      if (this.bekannt.has(z.id)) continue;
      this.bekannt.set(z.id, z);
      hinzu.push(zeichenDaten(z));
      if (!alle) rahmen.push(zeichenRahmen(z));
    }
    if (!weg.length && !hinzu.length) return;
    this.quelle.senden({ art: 'striche', hinzu, weg, alle });
    this.stand++;
    if (alle) for (const k of this.kacheln.values()) k.dreck = this.stand;
    else this.markieren(rahmen);
    // Frisch bleibt nur, was unverändert da ist: Ein geändertes Ding behält seine Kennung, sein alter Stand
    // stünde sonst im Vordergrund, bis die Kacheln den neuen zeigen.
    const veraltet = new Set(weg);
    this.frischListe = this.frischListe.filter((f) => this.bekannt.has(f.daten.id) && !veraltet.has(f.daten.id));
    this.planAnfordern();
  }

  frisch(striche: readonly Strich[], formen: readonly Form[] = []): void {
    for (const s of striche) this.frischListe.push({ daten: strichDaten(s), stand: this.stand });
    for (const f of formen) this.frischListe.push({ daten: formDaten(f), stand: this.stand });
    this.vorneZeichnen();
  }

  live(l: LaufenderStrich | null): void {
    this.laufend = l;
    this.vorneZeichnen();
  }

  private rahmenDer(ids: Iterable<string>): Rahmen[] {
    return [...ids].map((id) => this.bekannt.get(id)).filter((z): z is Zeichen => !!z).map(zeichenRahmen);
  }

  blass(ids: ReadonlySet<string>): void {
    const geaendert = [...ids].filter((id) => !this.blassIds.has(id)).concat([...this.blassIds].filter((id) => !ids.has(id)));
    if (!geaendert.length) return;
    this.blassIds = new Set(ids);
    this.quelle.senden({ art: 'blass', ids: [...ids] });
    this.stand++;
    this.markieren(this.rahmenDer(geaendert));
    this.planAnfordern();
  }

  /** Kennungen, die die Kacheln gerade nicht zeichnen: gehoben (Lasso) und verborgen (Form am Griff). */
  private ausDenKacheln(): string[] {
    return [...new Set([...this.gehoben.ids, ...this.verborgen])];
  }

  heben(ids: ReadonlySet<string>, dx: number, dy: number): void {
    const gleich = ids.size === this.gehoben.ids.size && [...ids].every((id) => this.gehoben.ids.has(id));
    if (!gleich) {
      const betroffen = new Set([...ids, ...this.gehoben.ids]);
      const daten = [...ids].map((id) => this.bekannt.get(id)).filter((z): z is Zeichen => !!z).map(zeichenDaten);
      this.gehoben = { ids: new Set(ids), dx, dy, daten };
      this.quelle.senden({ art: 'heben', ids: this.ausDenKacheln() });
      this.stand++;
      this.markieren(this.rahmenDer(betroffen));
      this.planAnfordern();
    } else {
      this.gehoben.dx = dx;
      this.gehoben.dy = dy;
    }
    this.vorneZeichnen();
  }

  formVorschau(f: Form | null, verborgen: ReadonlySet<string>): void {
    this.vorschauForm = f ? formDaten(f) : null;
    const gleich = verborgen.size === this.verborgen.size && [...verborgen].every((id) => this.verborgen.has(id));
    if (!gleich) {
      const betroffen = new Set([...verborgen, ...this.verborgen]);
      this.verborgen = new Set(verborgen);
      this.quelle.senden({ art: 'heben', ids: this.ausDenKacheln() });
      this.stand++;
      this.markieren(this.rahmenDer(betroffen));
      this.planAnfordern();
    }
    this.vorneZeichnen();
  }

  private markieren(rahmen: readonly Rahmen[]): void {
    if (!rahmen.length) return;
    for (const k of this.kacheln.values()) {
      const b = kachelBlatt(K.groesse, k.stufe, this.faktor);
      // Mit dem Saum eines Gerätepixels wie beim Zeichnen (`Kachelwerk.malen`).
      const saum = 1 / (k.stufe * this.faktor);
      const x0 = k.ix * b - saum;
      const y0 = k.iy * b - saum;
      const x1 = (k.ix + 1) * b + saum;
      const y1 = (k.iy + 1) * b + saum;
      if (rahmen.some((r) => r.x1 >= x0 && r.x0 <= x1 && r.y1 >= y0 && r.y0 <= y1)) k.dreck = this.stand;
    }
  }

  farbenNeu(papier: TintenSchema | null): void {
    this.farben = aktuelleMalfarben(papier);
    this.vorne.farben(this.farben);
    this.quelle.senden({ art: 'farben', farben: this.farben });
    this.stand++;
    for (const k of this.kacheln.values()) k.dreck = this.stand;
    this.planAnfordern();
    this.vorneZeichnen();
  }

  // ---------- Ansicht und Plan ----------

  ansicht(a: Ansicht, r: TintenRahmen, ruhig: boolean): void {
    this.faktorPruefen();
    this.a = a;
    this.r = r;
    this.vorne.groesse(r.flaecheBreite, r.flaecheHoehe);
    const stufe = Number(a.z.toFixed(K.stufeStellen));
    if ((ruhig || !this.zielStufe) && stufe > 0 && stufe !== this.zielStufe) {
      this.zielStufe = stufe;
      this.letzteWuensche = '';
    }
    this.planAnfordern();
    if (this.frischListe.length || this.gehoben.ids.size || this.laufend || this.vorschauForm) this.vorneZeichnen();
  }

  private planAnfordern(): void {
    if (this.planBild) return;
    this.planBild = requestAnimationFrame(() => {
      this.planBild = 0;
      this.planen();
    });
  }

  /** Sichtbarer Teil der offenen Seite in Blattpixeln, oder null. */
  private sicht(): Rahmen | null {
    const r = this.r;
    if (!r || r.flaecheBreite <= 0 || r.flaecheHoehe <= 0) return null;
    const a = this.a;
    const x0 = Math.max(r.seite.x0, (-a.x - a.wisch) / a.z);
    const y0 = Math.max(r.seite.y0, -a.y / a.z);
    const x1 = Math.min(r.breite, r.seite.x1, (r.flaecheBreite - a.x - a.wisch) / a.z);
    const y1 = Math.min(r.hoehe, r.seite.y1, (r.flaecheHoehe - a.y) / a.z);
    return x1 > x0 && y1 > y0 ? { x0, y0, x1, y1 } : null;
  }

  private bereich(stufe: number, sicht: Rahmen, vorrat: number): { ix0: number; ix1: number; iy0: number; iy1: number } {
    const b = kachelBlatt(K.groesse, stufe, this.faktor);
    const r = this.r as TintenRahmen;
    const letzte = Math.max(0, Math.ceil(r.hoehe / b) - 1);
    return {
      ix0: Math.floor(sicht.x0 / b),
      ix1: Math.floor(Math.max(sicht.x0, sicht.x1 - 0.001) / b),
      iy0: Math.max(0, Math.floor(sicht.y0 / b) - vorrat),
      iy1: Math.min(letzte, Math.floor(Math.max(sicht.y0, sicht.y1 - 0.001) / b) + vorrat),
    };
  }

  private kachel(stufe: number, ix: number, iy: number): Kachel {
    const ort = `${stufe}:${ix}:${iy}`;
    let k = this.kacheln.get(ort);
    if (k) return k;
    const b = kachelBlatt(K.groesse, stufe, this.faktor);
    const el = document.createElement('canvas');
    el.className = 'sf-kachel';
    el.width = K.groesse;
    el.height = K.groesse;
    el.style.left = `${ix * b}px`;
    el.style.top = `${iy * b}px`;
    el.style.width = `${b}px`;
    el.style.height = `${b}px`;
    el.hidden = stufe !== this.angezeigt;
    const bild = this.bitmapAnzeige ? el.getContext('bitmaprenderer') : el.getContext('2d');
    k = { schluessel: `${ort}:${++this.generation}`, stufe, ix, iy, el, bild, gemalt: -1, dreck: 0, zuletzt: 0 };
    this.container.append(el);
    this.kacheln.set(ort, k);
    this.nachSchluessel.set(k.schluessel, k);
    return k;
  }

  private entfernen(ort: string, k: Kachel): void {
    k.el.remove();
    k.el.width = 0;
    k.el.height = 0;
    this.kacheln.delete(ort);
    this.nachSchluessel.delete(k.schluessel);
  }

  private planen(): void {
    const sicht = this.sicht();
    const stufe = this.zielStufe;
    if (!sicht || !stufe) {
      this.bereitSetzen(this.frischListe.length === 0);
      return;
    }
    const jetzt = performance.now();
    const b = kachelBlatt(K.groesse, stufe, this.faktor);
    const innen = this.bereich(stufe, sicht, 0);
    const mitVorrat = this.bereich(stufe, sicht, K.vorrat);
    const sichtbar: Kachel[] = [];
    const wuensche: { k: Kachel; abstand: number }[] = [];
    const mitte = { x: (sicht.x0 + sicht.x1) / 2, y: (sicht.y0 + sicht.y1) / 2 };
    for (let iy = mitVorrat.iy0; iy <= mitVorrat.iy1; iy++) {
      for (let ix = mitVorrat.ix0; ix <= mitVorrat.ix1; ix++) {
        const k = this.kachel(stufe, ix, iy);
        k.zuletzt = jetzt;
        const drin = iy >= innen.iy0 && iy <= innen.iy1;
        if (drin) sichtbar.push(k);
        if (k.gemalt < k.dreck) wuensche.push({ k, abstand: (drin ? 0 : 1e9) + Math.hypot((ix + 0.5) * b - mitte.x, (iy + 0.5) * b - mitte.y) });
      }
    }
    wuensche.sort((p, q) => p.abstand - q.abstand);
    const auftraege: KachelAuftrag[] = wuensche.map(({ k }) => ({ schluessel: k.schluessel, stufe, ix: k.ix, iy: k.iy, stand: this.stand, noetig: k.dreck }));
    const kennung = auftraege.map((a) => `${a.schluessel}@${a.noetig}`).join(',');
    if (kennung !== this.letzteWuensche) {
      this.letzteWuensche = kennung;
      this.quelle.senden({ art: 'malen', auftraege });
    }
    // Neuer Maßstab: erst tauschen, wenn alle sichtbaren Kacheln stehen.
    const alleDa = sichtbar.every((k) => k.gemalt >= 0 && k.gemalt >= k.dreck);
    if (this.angezeigt !== stufe && sichtbar.every((k) => k.gemalt >= 0)) {
      this.angezeigt = stufe;
      for (const [ort, k] of this.kacheln) {
        if (k.stufe === stufe) k.el.hidden = false;
        else this.entfernen(ort, k);
      }
    }
    this.aufraeumen(new Set(sichtbar), sicht);
    this.frischPruefen(sichtbar);
    this.bereitSetzen(this.angezeigt === stufe && alleDa && this.frischListe.length === 0);
  }

  /** Über der Obergrenze: zuerst Kacheln anderer Maßstäbe außer Sicht, dann die am längsten nicht gesehenen. */
  private aufraeumen(sichtbar: Set<Kachel>, sicht: Rahmen): void {
    if (this.kacheln.size <= K.hoechstens) return;
    const alteSichtbar = this.angezeigt !== this.zielStufe && this.angezeigt ? new Set(this.inSicht(this.angezeigt, sicht)) : new Set<Kachel>();
    const kandidaten = [...this.kacheln.entries()]
      .filter(([, k]) => !sichtbar.has(k) && !alteSichtbar.has(k))
      .sort(([, p], [, q]) => (p.stufe === this.zielStufe ? 1 : 0) - (q.stufe === this.zielStufe ? 1 : 0) || p.zuletzt - q.zuletzt);
    for (const [ort, k] of kandidaten) {
      if (this.kacheln.size <= K.hoechstens) break;
      this.entfernen(ort, k);
    }
  }

  private inSicht(stufe: number, sicht: Rahmen): Kachel[] {
    const g = this.bereich(stufe, sicht, 0);
    const liste: Kachel[] = [];
    for (let iy = g.iy0; iy <= g.iy1; iy++) for (let ix = g.ix0; ix <= g.ix1; ix++) {
      const k = this.kacheln.get(`${stufe}:${ix}:${iy}`);
      if (k) liste.push(k);
    }
    return liste;
  }

  /** Ein frischer Strich geht aus dem Vordergrund, sobald jede sichtbare Kachel unter ihm ihn zeigt. */
  private frischPruefen(sichtbar: Kachel[]): void {
    if (!this.frischListe.length) return;
    const vorher = this.frischListe.length;
    this.frischListe = this.frischListe.filter((f) => {
      if (this.angezeigt !== this.zielStufe) return true;
      const r = f.daten.rahmen;
      return sichtbar.some((k) => {
        const b = kachelBlatt(K.groesse, k.stufe, this.faktor);
        const trifft = r.x1 >= k.ix * b && r.x0 <= (k.ix + 1) * b && r.y1 >= k.iy * b && r.y0 <= (k.iy + 1) * b;
        return trifft && k.gemalt < f.stand;
      });
    });
    if (this.frischListe.length !== vorher) this.vorneZeichnen();
  }

  private bereitSetzen(bereit: boolean): void {
    if (bereit === this.istBereit) return;
    this.istBereit = bereit;
    this.bereitGemeldet(bereit, this.art);
  }

  private vorneZeichnen(): void {
    if (!this.r) return;
    this.vorne.zeichnen(this.a, this.r, this.frischListe.map((f) => f.daten), this.gehoben, this.laufend, this.vorschauForm, (r, ohne) => this.tinteIn(r, ohne));
  }

  /** Daten je Strich, einmal gebildet (Striche ändern sich nie). */
  private readonly daten = new WeakMap<Strich, StrichDaten>();

  /** Fertige Tinte (Füller, Bleistift, unbekannte Arten) im Rahmen, in Zeichenreihenfolge, außer den Kennungen `ohne`. */
  private tinteIn(r: Rahmen, ohne: ReadonlySet<string>): StrichDaten[] {
    const liste: StrichDaten[] = [];
    for (const s of this.bekannt.values()) {
      if (istForm(s) || s.werkzeug === 'marker' || ohne.has(s.id) || this.blassIds.has(s.id)) continue;
      let d = this.daten.get(s);
      if (!d) this.daten.set(s, (d = strichDaten(s)));
      if (rahmenTreffen(d.rahmen, r)) liste.push(d);
    }
    return liste;
  }

  zerstoeren(): void {
    cancelAnimationFrame(this.planBild);
    this.dichteAbmelden();
    this.quelle.zerstoeren();
    for (const [ort, k] of [...this.kacheln]) this.entfernen(ort, k);
    this.vorne.zerstoeren();
  }
}

// ---------- Vordergrund ----------

/** Leinwand in Größe der Fläche über dem Blatt: laufender Strich, frische Striche, gezogene Auswahl. */
class Vorne {
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly maler = new Maler(dokumentLeinwand);
  private leer = true;
  private breite = 0;
  private hoehe = 0;

  constructor(private readonly el: HTMLCanvasElement, private faktor: number) {
    this.ctx = el.getContext('2d', { desynchronized: true });
  }

  /** Andere Pixeldichte: Leinwand in der neuen Größe (beim nächsten `groesse`). */
  faktorSetzen(faktor: number): void {
    this.faktor = faktor;
    this.breite = 0;
    this.hoehe = 0;
  }

  farben(m: Malfarben): void {
    this.maler.farbenSetzen(m);
  }

  groesse(breite: number, hoehe: number): void {
    if (breite === this.breite && hoehe === this.hoehe) return;
    this.breite = breite;
    this.hoehe = hoehe;
    this.el.width = Math.max(1, Math.round(breite * this.faktor));
    this.el.height = Math.max(1, Math.round(hoehe * this.faktor));
    this.leer = false;
  }

  /**
   * Marker liegen immer unter der Tinte, auch der laufende, ein frischer und ein gezogener: Die Tinte darunter steht in
   * den Kacheln unter dieser Leinwand, darum zeichnet sie hier im Umriss der Marker noch einmal über ihnen
   * (`tinteIn` liefert sie). Danach kommt die Tinte der Leinwand selbst.
   */
  zeichnen(
    a: Ansicht,
    r: TintenRahmen,
    frisch: ZeichenDaten[],
    gehoben: Gehoben,
    laufend: LaufenderStrich | null,
    vorschau: FormDaten | null,
    tinteIn: (r: Rahmen, ohne: ReadonlySet<string>) => StrichDaten[],
  ): void {
    const c = this.ctx;
    if (!c) return;
    const nichts = !frisch.length && !gehoben.daten.length && !laufend && !vorschau;
    if (nichts && this.leer) return;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.el.width, this.el.height);
    this.leer = nichts;
    if (nichts) return;
    const m = a.z * this.faktor;
    c.save();
    c.setTransform(m, 0, 0, m, gerundet(a.x + a.wisch, this.faktor) * this.faktor, gerundet(a.y, this.faktor) * this.faktor);
    c.beginPath();
    c.rect(r.seite.x0, r.seite.y0, r.seite.x1 - r.seite.x0, r.seite.y1 - r.seite.y0);
    c.clip();
    const istMarker = (d: ZeichenDaten) => d.art === 'marker';
    const istFormD = (d: ZeichenDaten) => d.art === 'form';
    const marker = { frisch: frisch.filter(istMarker) as StrichDaten[], gehoben: gehoben.daten.filter(istMarker) as StrichDaten[] };
    const formen = { frisch: frisch.filter(istFormD), gehoben: gehoben.daten.filter(istFormD) };
    const tinte = { frisch: frisch.filter((d) => !istMarker(d) && !istFormD(d)), gehoben: gehoben.daten.filter((d) => !istMarker(d) && !istFormD(d)) };
    const laufendMarker = laufend?.werkzeug === 'marker' && laufend.punkte.length ? this.laufendUmriss(laufend) : null;
    // Marker
    if (marker.frisch.length) this.maler.malen(c, marker.frisch, m);
    if (marker.gehoben.length) this.verschoben(c, gehoben, () => this.maler.malen(c, marker.gehoben, m));
    if (laufend && laufendMarker) this.maler.malenLaufend(c, laufendDaten(laufend), laufendMarker, null, m);
    // Tinte der Kacheln im Umriss der Marker über ihnen
    const umriss = new Path2D();
    let rahmen: Rahmen | null = null;
    for (const d of marker.frisch) {
      umriss.addPath(new Path2D(d.d ?? ''));
      rahmen = rahmenVereint(rahmen, d.rahmen);
    }
    for (const d of marker.gehoben) {
      umriss.addPath(new Path2D(d.d ?? ''), new DOMMatrix().translate(gehoben.dx, gehoben.dy));
      rahmen = rahmenVereint(rahmen, { x0: d.rahmen.x0 + gehoben.dx, y0: d.rahmen.y0 + gehoben.dy, x1: d.rahmen.x1 + gehoben.dx, y1: d.rahmen.y1 + gehoben.dy });
    }
    if (laufendMarker?.length) {
      umriss.addPath(umrissPfad2d(laufendMarker));
      for (const [x, y] of laufendMarker) rahmen = rahmenVereint(rahmen, { x0: x, y0: y, x1: x, y1: y });
    }
    if (rahmen) {
      const unter = tinteIn(rahmen, new Set([...frisch.map((d) => d.id), ...gehoben.ids]));
      if (unter.length) {
        c.save();
        c.clip(umriss);
        this.maler.malen(c, unter, m);
        c.restore();
      }
    }
    // Formen über den Markern, unter der Tinte des Vordergrunds; solange sie hier stehen, liegen sie auch über der Tinte
    // der Kacheln (kurz nach dem Ablegen und beim Ziehen).
    if (formen.frisch.length) this.maler.malen(c, formen.frisch, m);
    if (formen.gehoben.length) this.verschoben(c, gehoben, () => this.maler.malen(c, formen.gehoben, m));
    if (vorschau) this.maler.formLaufend(c, vorschau);
    // Tinte
    if (tinte.frisch.length) this.maler.malen(c, tinte.frisch, m);
    if (tinte.gehoben.length) this.verschoben(c, gehoben, () => this.maler.malen(c, tinte.gehoben, m));
    if (laufend && laufend.punkte.length && !laufendMarker) {
      if (laufend.werkzeug === 'bleistift') {
        this.maler.malenLaufend(c, laufendDaten(laufend), null, bleistiftTeile({ punkte: laufendPunkte(laufend), staerke: laufend.staerke, ohneDruck: laufend.ohneDruck }, !!laufend.geschlossen), m);
      } else if (stiftVon(laufend.werkzeug).form === 'feder') {
        this.maler.malenLaufend(c, laufendDaten(laufend), stilPfad(laufendPunkte(laufend), laufend, !!laufend.geschlossen), null, m);
      } else {
        this.maler.malenLaufend(c, laufendDaten(laufend), this.laufendUmriss(laufend), null, m);
      }
    }
    c.restore();
  }

  private laufendUmriss(l: LaufenderStrich): ReadonlyArray<readonly [number, number]> {
    return umrissVon(laufendPunkte(l), l.staerke, l.ohneDruck, !!l.geschlossen, l.werkzeug, undefined, l.gefuehl);
  }

  private verschoben(c: CanvasRenderingContext2D, g: Pick<Gehoben, 'dx' | 'dy'>, malen: () => void): void {
    c.save();
    c.translate(g.dx, g.dy);
    malen();
    c.restore();
  }

  zerstoeren(): void {
    this.el.width = 0;
    this.el.height = 0;
  }
}

/** Punkte des laufenden Strichs samt Vorhersage. */
function laufendPunkte(l: LaufenderStrich) {
  return l.vorhersage.length ? l.punkte.concat(l.vorhersage) : l.punkte;
}

function laufendDaten(l: LaufenderStrich): StrichDaten {
  return { id: 'laufend', art: l.werkzeug, farbe: l.farbe, staerke: l.staerke, ohneDruck: l.ohneDruck, rahmen: { x0: 0, y0: 0, x1: 0, y1: 0 } };
}

/** Auf Gerätepixel gerundet: Kacheln und Vordergrund liegen genau auf dem Raster des Bildschirms. */
export function gerundet(wert: number, faktor: number): number {
  return Math.round(wert * faktor) / faktor;
}
