/**
 * Zeichnet Striche auf eine 2D-Leinwand (Stufe 5), gleich im Worker (OffscreenCanvas), im Hauptfaden ohne
 * Worker und im Vordergrund (laufender Strich): So sieht ein Strich unter dem Stift genauso aus wie danach in der
 * Kachel. Ohne DOM; die Leinwand für die Körnung kommt von der Fabrik des jeweiligen Fadens.
 *
 * - Marker zuerst, darüber die Formen, darüber die Tinte (Füller, Bleistift, unbekannte Arten), je Schicht in
 *   Zeichenreihenfolge. So bleibt Schrift in einer gefüllten Form lesbar.
 * - Formen als nachgezogener Umriss mit runden Enden, gefüllte blass in derselben Farbe.
 * - Marker durchscheinend in der Farbe aus `farben.ts`.
 * - Bleistift körnig: je Abschnitt gleicher Deckung ein Umriss, gefüllt mit einem Muster aus deckenden Körnern, das je
 *   Stufe einen größeren Anteil deckt. Die Körnung ist am Blatt fest und je Strich verschoben: Abschnitte desselben
 *   Strichs teilen ihre Körner (Überlappungen an den Enden werden nicht dunkler), zwei Striche übereinander decken
 *   mehr, wie Graphit auf Papier. Ein Korn ist ein Gerätepixel.
 */
import { bleistiftTeile } from '../geometrie';
import type { Rahmen } from '../modell';
import type { Umriss } from '../strichform';
import { VORGABEN } from '../vorgaben';
import { punkteAus, type FormDaten, type StrichDaten, type ZeichenDaten } from './daten';
import { farbeFuer, farbeLesen, type Malfarben } from './farben';

export type Ziel2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type Leinwand = HTMLCanvasElement | OffscreenCanvas;
export type Leinwandfabrik = (breite: number, hoehe: number) => Leinwand;

/** Umriss als Path2D, geglättet wie `umrissAlsPfad` (quadratische Kurven durch die Mittelpunkte). */
export function umrissPfad2d(umriss: Umriss): Path2D {
  const p = new Path2D();
  const n = umriss.length;
  if (n < 2) return p;
  p.moveTo(umriss[0][0], umriss[0][1]);
  for (let i = 0; i < n; i++) {
    const [x0, y0] = umriss[i];
    const [x1, y1] = umriss[(i + 1) % n];
    p.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
  }
  p.closePath();
  return p;
}

/** Fester Zufall je Saat (gleich in jedem Faden). */
function zufall(saat: number): () => number {
  let s = saat >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 2 ** 32;
  };
}

/** Kleine Zahl aus der Kennung (Versatz der Körnung je Strich). */
function streuung(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

interface Gezeichnet {
  /**
   * Die Daten, aus denen gezeichnet wurde: Ein geändertes Ding behält seine Kennung und kommt mit neuen Daten,
   * dann gilt der gemerkte Umriss nicht mehr.
   */
  quelle?: ZeichenDaten;
  pfad?: Path2D;
  teile?: { pfad: Path2D; stufe: number }[];
}

export class Maler {
  private farben: Malfarben = { farben: {}, ersatz: '#000' };
  private readonly gezeichnet = new Map<string, Gezeichnet>();
  private readonly muster = new Map<string, CanvasPattern | null>();
  private koerner: Float32Array | null = null;

  constructor(private readonly fabrik: Leinwandfabrik) {}

  farbenSetzen(m: Malfarben): void {
    this.farben = m;
    this.muster.clear();
  }

  /** Form eines Strichs vergessen (er ist weg). */
  vergessen(id: string): void {
    this.gezeichnet.delete(id);
  }

  /**
   * Striche und Formen zeichnen; die Transformation der Leinwand (Blatt zu Gerätepixeln) setzt der Aufrufer, `massstab`
   * sind Gerätepixel je Blattpixel. `blass` zeichnet getroffene Striche und Formen des Radierers blass.
   */
  malen(ctx: Ziel2D, liste: readonly ZeichenDaten[], massstab: number, blass?: ReadonlySet<string>): void {
    for (const runde of [0, 1, 2]) {
      for (const s of liste) {
        if (schicht(s) !== runde) continue;
        ctx.globalAlpha = blass?.has(s.id) ? 0.22 : 1;
        if (s.art === 'form') this.formFertig(ctx, s);
        else this.strich(ctx, s, massstab);
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Eine fertige Form (ihr Pfad bleibt gemerkt, bis sie weg ist). */
  private formFertig(ctx: Ziel2D, f: FormDaten): void {
    let g = this.gezeichnet.get(f.id);
    if (!g?.pfad || g.quelle !== f) {
      g = { quelle: f, pfad: new Path2D(f.d) };
      this.gezeichnet.set(f.id, g);
    }
    this.formZeichnen(ctx, f, g.pfad as Path2D);
  }

  /** Eine Form, die gerade entsteht oder gezogen wird (nie gemerkt: sie ändert sich mit jedem Bild). */
  formLaufend(ctx: Ziel2D, f: FormDaten): void {
    this.formZeichnen(ctx, f, new Path2D(f.d));
  }

  /** Umriss nachziehen, gefüllte Formen vorher blass in derselben Farbe füllen. */
  private formZeichnen(ctx: Ziel2D, f: FormDaten, pfad: Path2D): void {
    const farbe = farbeFuer(this.farben, f.farbe);
    const alt = ctx.globalAlpha;
    if (f.fuellung) {
      ctx.fillStyle = farbe;
      ctx.globalAlpha = alt * VORGABEN.formen.fuellDeckung;
      ctx.fill(pfad);
      ctx.globalAlpha = alt;
    }
    ctx.strokeStyle = farbe;
    ctx.lineWidth = f.staerke;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke(pfad);
    if (f.mass) this.massZeichnen(ctx, f.mass, farbe);
  }

  /** Längenangabe einer Linie: sehr dünn und blass in der Farbe der Linie, entlang der Linie. */
  private massZeichnen(ctx: Ziel2D, m: NonNullable<FormDaten['mass']>, farbe: string): void {
    if (typeof ctx.fillText !== 'function') return;
    const alt = ctx.globalAlpha;
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate((m.winkel * Math.PI) / 180);
    ctx.font = `${VORGABEN.formen.massGewicht} ${m.groesse}px ${VORGABEN.formen.massSchrift}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = farbe;
    ctx.globalAlpha = alt * VORGABEN.formen.massDeckung;
    ctx.fillText(m.text, 0, 0);
    ctx.restore();
  }

  private form(s: StrichDaten): Gezeichnet {
    let f = this.gezeichnet.get(s.id);
    if (!f || f.quelle !== s) {
      if (s.art === 'bleistift' && s.punkte) {
        const teile = bleistiftTeile({ punkte: punkteAus(s.punkte), staerke: s.staerke, ohneDruck: s.ohneDruck });
        f = { quelle: s, teile: teile.map((t) => ({ pfad: umrissPfad2d(t.umriss), stufe: t.stufe })) };
      } else f = { quelle: s, pfad: new Path2D(s.d ?? '') };
      this.gezeichnet.set(s.id, f);
    }
    return f;
  }

  /** Form eines laufenden Strichs (nie gemerkt: er ändert sich mit jedem Bild). */
  /** Laufender Strich: ein Umriss (Freihand), ein fertiger Pfad (Feder) oder Teile (Bleistift). */
  malenLaufend(ctx: Ziel2D, s: StrichDaten, umriss: Umriss | string | null, teile: { umriss: Umriss; stufe: number }[] | null, massstab: number): void {
    const pfad = typeof umriss === 'string' ? new Path2D(umriss) : umrissPfad2d(umriss ?? []);
    const f: Gezeichnet = teile ? { teile: teile.map((t) => ({ pfad: umrissPfad2d(t.umriss), stufe: t.stufe })) } : { pfad };
    this.zeichnen(ctx, s, f, massstab);
  }

  private strich(ctx: Ziel2D, s: StrichDaten, massstab: number): void {
    this.zeichnen(ctx, s, this.form(s), massstab);
  }

  private zeichnen(ctx: Ziel2D, s: StrichDaten, f: Gezeichnet, massstab: number): void {
    const farbe = farbeFuer(this.farben, s.farbe, s.art);
    if (f.pfad) {
      ctx.fillStyle = farbe;
      ctx.fill(f.pfad);
      return;
    }
    const versatz = streuung(s.id);
    for (const t of f.teile ?? []) {
      const m = this.koernung(farbe, t.stufe);
      if (!m) {
        ctx.fillStyle = farbe;
        const alt = ctx.globalAlpha;
        ctx.globalAlpha = alt * (t.stufe / VORGABEN.bleistift.stufen);
        ctx.fill(t.pfad);
        ctx.globalAlpha = alt;
        continue;
      }
      if (typeof DOMMatrix !== 'undefined' && typeof m.setTransform === 'function') {
        const k = VORGABEN.bleistift.koernung;
        m.setTransform(new DOMMatrix().scale(1 / massstab).translate(versatz % k, (versatz >>> 8) % k));
      }
      ctx.fillStyle = m;
      ctx.fill(t.pfad);
    }
  }

  /**
   * Muster der Körnung einer Farbe und Stufe: Körner auf durchsichtigem Grund, je Stufe ein größerer Anteil gedeckt.
   * Die Kante eines Korns ist weich (Deckung steigt über `weich` des Rauschens an), so wirkt die Linie wie Graphit statt
   * gepunktet; auch voll gedrückt bleibt Papier sichtbar (`deckungHoechstens`).
   */
  private koernung(farbe: string, stufe: number): CanvasPattern | null {
    const schluessel = `${farbe}|${stufe}`;
    if (this.muster.has(schluessel)) return this.muster.get(schluessel) ?? null;
    const B = VORGABEN.bleistift;
    const k = B.koernung;
    const rgb = farbeLesen(farbe);
    let m: CanvasPattern | null = null;
    const l = rgb ? this.fabrik(k, k) : null;
    const c = l ? (l.getContext('2d') as Ziel2D | null) : null;
    if (rgb && l && c) {
      const bild = c.createImageData(k, k);
      const koerner = this.koernerHolen(k);
      const anteil = B.deckungHoechstens * (stufe / B.stufen);
      for (let i = 0; i < k * k; i++) {
        const deckung = Math.min(1, Math.max(0, (anteil - koerner[i]) / B.weich + 0.5));
        if (deckung <= 0) continue;
        bild.data[i * 4] = rgb[0];
        bild.data[i * 4 + 1] = rgb[1];
        bild.data[i * 4 + 2] = rgb[2];
        bild.data[i * 4 + 3] = Math.round(255 * deckung * Math.min(1, rgb[3]));
      }
      c.putImageData(bild, 0, 0);
      m = c.createPattern(l as CanvasImageSource & OffscreenCanvas, 'repeat');
    }
    this.muster.set(schluessel, m);
    return m;
  }

  /** Rauschen fester Saat, gleichmäßig verteilt (jeder Wert von 0 bis 1 gleich oft). */
  private koernerHolen(k: number): Float32Array {
    if (!this.koerner) {
      const z = zufall(0x4b54);
      const roh = Array.from({ length: k * k }, () => z());
      const ordnung = [...roh.keys()].sort((a, b) => roh[a] - roh[b]);
      this.koerner = new Float32Array(k * k);
      ordnung.forEach((i, rang) => ((this.koerner as Float32Array)[i] = (rang + 0.5) / (k * k)));
    }
    return this.koerner;
  }
}

/** Schicht beim Zeichnen: Marker unten, darüber Formen, oben die Tinte. */
export function schicht(d: Pick<ZeichenDaten, 'art'>): 0 | 1 | 2 {
  return d.art === 'marker' ? 0 : d.art === 'form' ? 1 : 2;
}

/** Rahmen in Gerätepixeln einer Kachel (für das Abschneiden). */
export function rahmenSchneidet(r: Rahmen, x0: number, y0: number, x1: number, y1: number): boolean {
  return r.x1 >= x0 && r.x0 <= x1 && r.y1 >= y0 && r.y0 <= y1;
}
