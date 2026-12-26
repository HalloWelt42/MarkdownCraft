/**
 * Darstellung der Tinte auf der Schreibfläche (Stufe 5) hinter einer Schnittstelle: Die Fläche meldet Striche
 * und Formen, den laufenden Strich, die Form unter dem Stift, Hervorhebungen und die Ansicht; wie gezeichnet
 * wird, entscheidet die Umsetzung. Schichten von unten: Marker, Formen, Tinte.
 *
 * - `kacheln.ts`: fertige Striche in Kacheln, gezeichnet im Worker (OffscreenCanvas) oder ohne Worker im Hauptfaden,
 *   der laufende Strich und frisch fertige Striche im Vordergrund auf einer Leinwand. Gilt überall, wo es Leinwände gibt.
 * - `SvgTinte` (hier): jeder Strich ein SVG-Pfad. Rückfall ohne Leinwand (etwa jsdom in den Tests); so zeichnete die
 *   Schreibseite bis Stufe 4.
 */
import { mittlereDeckung } from '../../handschrift/bleistift';
import type { LaufenderStrich } from '../../handschrift/eingabe/zeiger';
import { formPfad } from '../../handschrift/formen/geometrie';
import { istOffen, type Form } from '../../handschrift/formen/modell';
import { VORGABEN } from '../../handschrift/vorgaben';
import { pfadVon, stilPfad } from '../../handschrift/geometrie';
import { farbName, type Rahmen, type Strich, type StrichArt } from '../../handschrift/modell';
import type { TintenSchema } from '../../handschrift/papier/zeichnung';
import { ersatzFarbe } from '../../handschrift/zeichnen/farben';

export interface Ansicht {
  x: number;
  y: number;
  z: number;
  /** Waagrechter Versatz beim Wischen zum Blättern (nur Anzeige). */
  wisch: number;
}

export interface TintenRahmen {
  /** Angezeigte Größe des Blatts in Blattpixeln (mindestens die Fläche). */
  breite: number;
  hoehe: number;
  /** Offene Seite in Blattpixeln: Striche enden an ihrem Rand, gezeichnet wird nur, was sie zeigt. */
  seite: Rahmen;
  /** Größe der Fläche in CSS-Pixeln. */
  flaecheBreite: number;
  flaecheHoehe: number;
}

export interface Tinte {
  /** Wie gezeichnet wird: `worker`, `haupt` (Kacheln ohne Worker) oder `svg`. */
  readonly art: 'worker' | 'haupt' | 'svg';
  /**
   * Alle Striche und Formen des Blatts in Zeichenreihenfolge (nach jedem Befehl). Die Umsetzung vergleicht über die
   * Kennungen und die Objekte: Ein geändertes Ding behält seine Kennung und ist ein neues Objekt.
   */
  setzen(striche: readonly Strich[], formen: readonly Form[]): void;
  /** Eben fertige Striche und Formen: bleiben im Vordergrund, bis ihre Kacheln stehen (sonst blinken sie). */
  frisch(striche: readonly Strich[], formen?: readonly Form[]): void;
  /** Der laufende Strich (null: keiner). */
  live(l: LaufenderStrich | null): void;
  /**
   * Form, die gerade entsteht oder an einem Griff gezogen wird (null: keine), und Formen, die solange fehlen (die
   * gezogene Form an ihrer alten Stelle).
   */
  formVorschau(f: Form | null, verborgen: ReadonlySet<string>): void;
  /** Getroffene Striche und Formen des Radierers blass. */
  blass(ids: ReadonlySet<string>): void;
  /** Gezogene Striche und Formen des Lassos, um dx, dy versetzt; leere Menge: abgelegt. */
  heben(ids: ReadonlySet<string>, dx: number, dy: number): void;
  /** Ansicht geändert; `ruhig`: Zoom steht (neu zeichnen in diesem Maßstab), sonst nur verschoben oder mitten im Zoomen. */
  ansicht(a: Ansicht, r: TintenRahmen, ruhig: boolean): void;
  /** Das Farbschema oder das Papier hat gewechselt; `papier`: Schema, dessen Tinte das Papier braucht (null: das der App). */
  farbenNeu(papier: TintenSchema | null): void;
  /** Steht alles Sichtbare (für Messungen und Prüfungen)? */
  readonly bereit: boolean;
  zerstoeren(): void;
}

const NS = 'http://www.w3.org/2000/svg';

/** Füllung eines Strichs in der Farbe des Schemas; nur geprüfte Namen der Palette gelangen ins CSS. */
export function tinteStil(farbe: string, deckung?: number, art: StrichArt = 'fueller'): string {
  return `fill:var(--kt-${farbName(farbe)}, var(--kt-${ersatzFarbe(art)}))${deckung !== undefined ? `;fill-opacity:${Math.round(deckung * 100) / 100}` : ''}`;
}

/** Stil einer Form: Umriss in der Farbe der Tinte, gefüllt blass in derselben Farbe. */
export function formStil(f: Form): string {
  const farbe = `var(--kt-${farbName(f.farbe)}, var(--kt-text))`;
  const fuellung = !istOffen(f) && f.fuellung ? `fill:${farbe};fill-opacity:${VORGABEN.formen.fuellDeckung}` : 'fill:none';
  return `${fuellung};stroke:${farbe};stroke-width:${f.staerke};stroke-linecap:round;stroke-linejoin:round`;
}

/** Jeder Strich und jede Form ein Pfad; Marker und Formen in eigenen Gruppen unter der Tinte. */
export class SvgTinte implements Tinte {
  readonly art = 'svg' as const;
  readonly bereit = true;
  private readonly elemente = new Map<string, SVGPathElement>();
  /** Das Objekt, das jedes Element zeigt: Ein geändertes Ding kommt mit derselben Kennung als neues Objekt. */
  private readonly gezeigt = new Map<string, Strich | Form>();
  private readonly marker: SVGGElement;
  private readonly formen: SVGGElement;
  /** Der laufende Marker liegt wie die fertigen unter der Tinte, am Ende ihrer Gruppe (nur solange er läuft). */
  private readonly liveMarker: SVGPathElement;
  /** Die Form unter dem Stift, am Ende der Gruppe der Formen. */
  private readonly liveForm: SVGPathElement;
  private gehoben = new Set<string>();
  private verborgen = new Set<string>();

  constructor(private readonly tinte: SVGGElement, private readonly livePfad: SVGPathElement) {
    this.marker = document.createElementNS(NS, 'g');
    this.marker.setAttribute('class', 'sf-marker kt-hs-marker');
    this.formen = document.createElementNS(NS, 'g');
    this.formen.setAttribute('class', 'sf-formen');
    this.liveMarker = document.createElementNS(NS, 'path');
    this.liveForm = document.createElementNS(NS, 'path');
    this.liveForm.setAttribute('class', 'sf-form-live');
    tinte.append(this.marker, this.formen);
  }

  setzen(striche: readonly Strich[], formen: readonly Form[]): void {
    const neu = new Map<string, Strich | Form>([...striche.map((s) => [s.id, s] as const), ...formen.map((f) => [f.id, f] as const)]);
    for (const [id, el] of this.elemente) {
      if (neu.get(id) === this.gezeigt.get(id)) continue;
      el.remove();
      this.elemente.delete(id);
      this.gezeigt.delete(id);
    }
    for (const s of striche) if (!this.elemente.has(s.id)) this.anhaengen(s);
    for (const f of formen) if (!this.elemente.has(f.id)) this.formAnhaengen(f);
  }

  private formAnhaengen(f: Form): void {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', formPfad(f));
    p.setAttribute('style', formStil(f));
    p.setAttribute('class', 'sf-form');
    p.dataset.form = f.id;
    if (this.verborgen.has(f.id)) p.setAttribute('visibility', 'hidden');
    this.formen.insertBefore(p, this.liveForm.isConnected ? this.liveForm : null);
    this.elemente.set(f.id, p);
    this.gezeigt.set(f.id, f);
  }

  formVorschau(f: Form | null, verborgen: ReadonlySet<string>): void {
    for (const id of this.verborgen) if (!verborgen.has(id)) this.elemente.get(id)?.removeAttribute('visibility');
    this.verborgen = new Set(verborgen);
    for (const id of verborgen) this.elemente.get(id)?.setAttribute('visibility', 'hidden');
    if (!f) {
      this.liveForm.remove();
      return;
    }
    this.liveForm.setAttribute('d', formPfad(f));
    this.liveForm.setAttribute('style', formStil(f));
    this.formen.append(this.liveForm);
  }

  private anhaengen(s: Strich): void {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', pfadVon(s));
    p.setAttribute('style', tinteStil(s.farbe, s.werkzeug === 'bleistift' ? mittlereDeckung(s.punkte, s.ohneDruck) : undefined, s.werkzeug));
    if (s.werkzeug === 'marker') this.marker.insertBefore(p, this.liveMarker.isConnected ? this.liveMarker : null);
    else this.tinte.append(p);
    this.elemente.set(s.id, p);
    this.gezeigt.set(s.id, s);
  }

  frisch(): void {
    // Pfade stehen sofort.
  }

  live(l: LaufenderStrich | null): void {
    this.livePfad.setAttribute('d', '');
    if (l?.werkzeug !== 'marker') this.liveMarker.remove();
    if (!l) return;
    const punkte = l.vorhersage.length ? l.punkte.concat(l.vorhersage) : l.punkte;
    if (l.werkzeug === 'marker' && !this.liveMarker.isConnected) this.marker.append(this.liveMarker);
    const pfad = l.werkzeug === 'marker' ? this.liveMarker : this.livePfad;
    pfad.setAttribute('style', tinteStil(l.farbe, l.werkzeug === 'bleistift' ? mittlereDeckung(l.punkte, l.ohneDruck) : undefined, l.werkzeug));
    pfad.setAttribute('d', stilPfad(punkte, l, !!l.geschlossen));
  }

  blass(ids: ReadonlySet<string>): void {
    for (const [id, el] of this.elemente) el.classList.toggle('sf-getroffen', ids.has(id));
  }

  heben(ids: ReadonlySet<string>, dx: number, dy: number): void {
    for (const id of this.gehoben) if (!ids.has(id)) this.elemente.get(id)?.removeAttribute('transform');
    this.gehoben = new Set(ids);
    for (const id of ids) this.elemente.get(id)?.setAttribute('transform', `translate(${dx} ${dy})`);
  }

  ansicht(): void {
    // SVG folgt der Transformation der Welt.
  }

  farbenNeu(): void {
    // Farben sind Variablen des Schemas; braucht das Papier andere, setzt die Fläche sie am Blatt (`tintenVariablen`).
  }

  zerstoeren(): void {
    this.elemente.clear();
    this.gezeigt.clear();
  }
}
