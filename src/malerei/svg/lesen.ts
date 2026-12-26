/**
 * Liest ein SVG in Objekte der Konstruktion, so dass jede Form danach änderbar ist.
 *
 * Die Datei kommt nie in die Seite: Skripte laufen nicht, und nichts wird aus dem Netz nachgeladen. Was sich nicht als
 * Objekt darstellen lässt, steht in `hinweise`, damit niemand es erst später vermisst.
 */
import { rahmenVon } from '../konstruktion/geometrie';
import { determinante, EINHEIT, ellipsenTeil, faktor, mal, mit, pfadLesen, rechteckTeil, teilAbbilden, type Matrix } from '../konstruktion/kurve';
import { GRENZEN, kennungNeu, type Aussehen, type Bildobjekt, type Buendig, type Eckart, type Kappe, type Objekt, type Ort, type Schrifttext, type Stufe, type Teilpfad, type Verlauf } from '../konstruktion/modell';
import { textBild } from '../konstruktion/schrift';
import { farbeLesen } from './farben';
import { ANFANG, deckungVon, laenge, Stile, type Stil } from './stile';

export const HINWEISE = ['maske', 'filter', 'muster', 'mischung', 'markierung', 'schrift', 'textpfad', 'fremdbild', 'einbettung', 'zuviel'] as const;
export type SvgHinweis = (typeof HINWEISE)[number];
export interface SvgBild {
  breite: number;
  hoehe: number;
  objekte: Objekt[];
  /** Eingebettete Bilder unter dem Dateinamen, auf den die Objekte zeigen. */
  dateien: Map<string, Uint8Array>;
  hinweise: Set<SvgHinweis>;
  /** Schriften, die es in der App nicht gibt. */
  schriften: Set<string>;
}
export interface LeseWahl {
  /** Schrift für einen Namen aus der Datei; null, wenn es sie hier nicht gibt. */
  schrift?(name: string): string | null;
}
const HOECHSTENS = { objekte: 20_000, zeichen: 30e6, tiefe: 40 } as const;

const NAMENSRAUM = 'http://www.w3.org/1999/xlink';
const verweis = (e: Element): string => e.getAttribute('href') ?? e.getAttributeNS(NAMENSRAUM, 'href') ?? e.getAttribute('xlink:href') ?? '';
const zahlen = (t: string | null): number[] => (t?.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi) ?? []).map(Number);
const adresse = (t: string | undefined): string | null => /url\(\s*["']?#([^"')]+)["']?\s*\)/.exec(t ?? '')?.[1] ?? null;

export function verwandlungLesen(t: string | null | undefined): Matrix {
  let m = EINHEIT;
  for (const [, name, inhalt] of (t ?? '').matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const w = zahlen(inhalt);
    const grad = (x: number): number => (x * Math.PI) / 180;
    const drehen = (x: number): Matrix => [Math.cos(grad(x)), Math.sin(grad(x)), -Math.sin(grad(x)), Math.cos(grad(x)), 0, 0];
    switch (name) {
      case 'matrix': if (w.length === 6) m = mal(m, w as unknown as Matrix); break;
      case 'translate': m = mal(m, [1, 0, 0, 1, w[0] ?? 0, w[1] ?? 0]); break;
      case 'translateX': m = mal(m, [1, 0, 0, 1, w[0] ?? 0, 0]); break;
      case 'translateY': m = mal(m, [1, 0, 0, 1, 0, w[0] ?? 0]); break;
      case 'scale': m = mal(m, [w[0] ?? 1, 0, 0, w[1] ?? w[0] ?? 1, 0, 0]); break;
      case 'rotate': m = w.length > 2 ? mal(mal(mal(m, [1, 0, 0, 1, w[1], w[2]]), drehen(w[0])), [1, 0, 0, 1, -w[1], -w[2]]) : mal(m, drehen(w[0] ?? 0)); break;
      case 'skewX': m = mal(m, [1, 0, Math.tan(grad(w[0] ?? 0)), 1, 0, 0]); break;
      case 'skewY': m = mal(m, [1, Math.tan(grad(w[0] ?? 0)), 0, 1, 0, 0]);
    }
  }
  return m;
}
interface Kasten { x: number; y: number; b: number; h: number }
/** Bildet `viewBox` in den Kasten ab, wie `preserveAspectRatio` es sagt. */
function sichtMatrix(box: readonly number[], k: Kasten, wie: string | null): Matrix {
  const [x, y, b, h] = box;
  if (!(b > 0) || !(h > 0)) return [1, 0, 0, 1, k.x, k.y];
  const [sx, sy] = [k.b / b, k.h / h];
  if (wie?.includes('none')) return [sx, 0, 0, sy, k.x - x * sx, k.y - y * sy];
  const s = wie?.includes('slice') ? Math.max(sx, sy) : Math.min(sx, sy);
  const lage = (t: string): number => (wie?.includes(`${t}Min`) ? 0 : wie?.includes(`${t}Max`) ? 1 : 0.5);
  return [s, 0, 0, s, k.x + (k.b - b * s) * lage('x') - x * s, k.y + (k.h - h * s) * lage('Y') - y * s];
}
/** Bleiben Kreise Kreise? Nur dann behalten Rechteck, Ellipse und Text ihre Art. */
const aehnlich = (m: Matrix): boolean => {
  const f = Math.max(1e-9, Math.abs(determinante(m)));
  return Math.abs(m[0] * m[2] + m[1] * m[3]) / f < 1e-4 && Math.abs(m[0] ** 2 + m[1] ** 2 - m[2] ** 2 - m[3] ** 2) / f < 1e-4;
};
const drehungVon = (m: Matrix): number => (((Math.atan2(m[1], m[0]) * 180) / Math.PI) + 360) % 360;

interface Ort2 { m: Matrix; stil: Stil; tiefe: number; sicht: { b: number; h: number }; benutzt: readonly Element[] }

class Leser {
  readonly dateien = new Map<string, Uint8Array>();
  readonly hinweise = new Set<SvgHinweis>();
  readonly schriften = new Set<string>();
  private readonly stile: Stile;
  private readonly kennungen = new Map<string, Element>();
  private anzahl = 0;

  constructor(wurzel: Element, private readonly wahl: LeseWahl) {
    this.stile = new Stile(wurzel);
    for (const e of wurzel.querySelectorAll('[id]')) if (!this.kennungen.has(e.id)) this.kennungen.set(e.id, e);
  }

  // ---------- Baum ----------

  kinder(e: Element, o: Ort2): Objekt[] {
    return [...e.children].flatMap((k) => this.element(k, o));
  }
  private element(e: Element, oben: Ort2): Objekt[] {
    if (oben.tiefe > HOECHSTENS.tiefe) return [];
    if (this.anzahl >= HOECHSTENS.objekte) {
      this.hinweise.add('zuviel');
      return [];
    }
    const name = e.localName;
    if (!['g', 'a', 'svg', 'use', 'switch', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'image', 'foreignObject'].includes(name)) return [];
    const stil = this.stile.von(e, oben.stil);
    if (stil.display === 'none') return [];
    if (name === 'foreignObject') {
      this.hinweise.add('einbettung');
      return [];
    }
    if (stil.mask && stil.mask !== 'none') this.hinweise.add('maske');
    if (stil.filter && stil.filter !== 'none') this.hinweise.add('filter');
    if (stil['mix-blend-mode'] && stil['mix-blend-mode'] !== 'normal') this.hinweise.add('mischung');
    const o: Ort2 = { ...oben, stil, tiefe: oben.tiefe + 1, m: mal(oben.m, verwandlungLesen(stil.transform)) };
    let teile: Objekt[];
    switch (name) {
      case 'g': case 'a': teile = this.kinder(e, o); break;
      case 'switch': teile = [...e.children].filter((k) => !k.hasAttribute('requiredExtensions')).slice(0, 1).flatMap((k) => this.element(k, o)); break;
      case 'svg': teile = this.fenster(e, o, e); break;
      case 'use': teile = this.benutzen(e, o); break;
      default:
        if (stil.visibility === 'hidden' || stil.visibility === 'collapse') return [];
        teile = name === 'text' ? this.text(e, o) : name === 'image' ? this.bild(e, o) : this.form(e, o);
    }
    return this.huelle(teile, e, o, ['g', 'a', 'svg', 'use', 'switch', 'text'].includes(name));
  }
  /** Deckung, Ausschnitt und Zusammengehörigkeit; Gruppen, die nichts ausmachen, fallen weg. */
  private huelle(teile: Objekt[], e: Element, o: Ort2, sammelt: boolean): Objekt[] {
    if (!teile.length) return teile;
    const deckung = deckungVon(o.stil.opacity);
    const schnitt = this.ausschnitt(o, teile);
    if (schnitt && !schnitt.length) return [];
    if (!schnitt && teile.length === 1) {
      const einziges = teile[0];
      return deckung < 1 ? [{ ...einziges, deckung: (einziges.deckung ?? 1) * deckung }] : teile;
    }
    // Tiefer als das Modell es kennt, verschachtelt niemand von Hand; dort bleibt nur, was etwas bewirkt.
    if (!schnitt && deckung >= 1 && (!sammelt || tiefeVon(teile) >= GRENZEN.tiefe - 2 || (e.localName === 'g' && !e.attributes.length))) return teile;
    return [{ id: kennungNeu(), art: 'gruppe', kinder: teile, farbe: null, staerke: 1, strich: 'voll', fuellung: null, ...(deckung < 1 ? { deckung } : {}), ...(schnitt ? { ausschnitt: schnitt } : {}) }];
  }
  private ausschnitt(o: Ort2, teile: readonly Objekt[]): Objekt[] | null {
    const id = adresse(o.stil['clip-path']);
    const e = id ? this.kennungen.get(id) : undefined;
    if (!e || e.localName !== 'clipPath' || o.benutzt.includes(e)) return null;
    let m = o.m;
    if (e.getAttribute('clipPathUnits') === 'objectBoundingBox') {
      const r = rahmenVon(teile);
      if (!r) return null;
      m = [r.b, 0, 0, r.h, r.x, r.y];
    }
    m = mal(m, verwandlungLesen(e.getAttribute('transform')));
    const formen = this.kinder(e, { ...o, m, stil: { ...ANFANG, 'fill-rule': 'nonzero' }, benutzt: [...o.benutzt, e] });
    return formen.map((f) => ({ ...f, farbe: null, fuellung: '#000000' }));
  }
  private fenster(e: Element, o: Ort2, masse: Element): Objekt[] {
    const em = laenge(o.stil['font-size'], 16);
    const wert = (n: string, ganz: number, sonst: number): number => laenge(masse.getAttribute(n) ?? (masse === e ? null : e.getAttribute(n)), ganz, em, sonst);
    const k = { x: laenge(e.getAttribute('x'), o.sicht.b, em), y: laenge(e.getAttribute('y'), o.sicht.h, em), b: wert('width', o.sicht.b, o.sicht.b), h: wert('height', o.sicht.h, o.sicht.h) };
    const box = zahlen(e.getAttribute('viewBox'));
    const m = box.length === 4 ? sichtMatrix(box, k, e.getAttribute('preserveAspectRatio')) : ([1, 0, 0, 1, k.x, k.y] as Matrix);
    return this.kinder(e, { ...o, m: mal(o.m, m), sicht: box.length === 4 ? { b: box[2], h: box[3] } : k });
  }
  private benutzen(e: Element, o: Ort2): Objekt[] {
    const ziel = this.kennungen.get(verweis(e).replace(/^#/, ''));
    if (!ziel || o.benutzt.includes(ziel) || ziel.contains(e)) return [];
    const em = laenge(o.stil['font-size'], 16);
    const innen = { ...o, m: mal(o.m, [1, 0, 0, 1, laenge(e.getAttribute('x'), o.sicht.b, em), laenge(e.getAttribute('y'), o.sicht.h, em)]), benutzt: [...o.benutzt, ziel] };
    if (ziel.localName !== 'symbol' && ziel.localName !== 'svg') return this.element(ziel, innen);
    const stil = this.stile.von(ziel, o.stil);
    return this.fenster(ziel, { ...innen, stil }, e);
  }

  // ---------- Formen ----------

  private form(e: Element, o: Ort2): Objekt[] {
    const em = laenge(o.stil['font-size'], 16);
    const diagonal = Math.hypot(o.sicht.b, o.sicht.h) / Math.SQRT2;
    const x = (n: string): number => laenge(e.getAttribute(n), o.sicht.b, em);
    const y = (n: string): number => laenge(e.getAttribute(n), o.sicht.h, em);
    const echt = aehnlich(o.m);
    const w = drehungVon(o.m);
    const k = faktor(o.m);
    let teile: Teilpfad[] = [];
    let eigen: ((a: Aussehen & { id: string }) => Objekt) | null = null;
    switch (e.localName) {
      case 'path': teile = pfadLesen(e.getAttribute('d') ?? ''); break;
      case 'line': {
        const punkte = [{ x: x('x1'), y: y('y1') }, { x: x('x2'), y: y('y2') }];
        teile = [{ knoten: punkte, zu: false }];
        break;
      }
      case 'polyline': case 'polygon': {
        const z = zahlen(e.getAttribute('points'));
        const punkte = Array.from({ length: z.length >> 1 }, (_, i): Ort => ({ x: z[i * 2], y: z[i * 2 + 1] }));
        if (punkte.length > 1) teile = [{ knoten: punkte, zu: e.localName === 'polygon' && punkte.length > 2 }];
        break;
      }
      case 'circle': case 'ellipse': {
        const r = laenge(e.getAttribute('r'), diagonal, em);
        const [rx, ry] = e.localName === 'circle' ? [r, r] : [e.hasAttribute('rx') ? x('rx') : y('ry'), e.hasAttribute('ry') ? y('ry') : x('rx')];
        if (rx <= 0 || ry <= 0) return [];
        const c = { x: x('cx'), y: y('cy') };
        teile = [ellipsenTeil([rx, 0, 0, ry, c.x, c.y])];
        if (echt) eigen = (a) => ({ ...a, ...mit(o.m, c), art: 'ellipse', rx: rx * k, ry: ry * k, w: rx === ry ? 0 : w });
        break;
      }
      case 'rect': {
        const [b, h] = [x('width'), y('height')];
        if (b <= 0 || h <= 0) return [];
        const [ex, ey] = [e.getAttribute('rx'), e.getAttribute('ry')];
        const rx = Math.min(b / 2, Math.max(0, ex === null ? y('ry') : x('rx')));
        const ry = Math.min(h / 2, Math.max(0, ey === null ? x('rx') : y('ry')));
        teile = [rechteckTeil(x('x'), y('y'), b, h, rx, ry)];
        if (echt && Math.abs(rx - ry) < 1e-3) eigen = (a) => ({ ...a, ...mit(o.m, { x: x('x') + b / 2, y: y('y') + h / 2 }), art: 'rechteck', b: b * k, h: h * k, w, rundung: rx * k });
      }
    }
    if (!teile.length) return [];
    const kasten = kastenVon(teile);
    const a = this.aussehen(o, kasten);
    if (!a.farbe && !a.fuellung) return [];
    if (['marker-start', 'marker-mid', 'marker-end'].some((n) => o.stil[n] && o.stil[n] !== 'none')) this.hinweise.add('markierung');
    this.anzahl++;
    const grund = { id: kennungNeu(), ...a };
    if (eigen) return [eigen(grund)];
    const nurLinien = teile.length === 1 && teile[0].knoten.every((n) => !n.ein && !n.aus) && teile[0].knoten.length <= 64 && (teile[0].zu || !a.fuellung);
    if (nurLinien) return [{ ...grund, art: 'pfad', punkte: teile[0].knoten.map((p) => mit(o.m, p)), zu: teile[0].zu && teile[0].knoten.length > 2, rundung: 0, pfeil: 'keiner' }];
    return [{ ...grund, art: 'kurve', teile: teile.map((t) => teilAbbilden(t, (p) => mit(o.m, p))), voll: (o.stil[o.benutzt.at(-1)?.localName === 'clipPath' ? 'clip-rule' : 'fill-rule'] ?? 'nonzero') !== 'evenodd' }];
  }

  /** Farben, Linie und Deckung; `kasten` ist der Rahmen der Form im eigenen Raum, für Verläufe. */
  private aussehen(o: Ort2, kasten: Kasten): Aussehen {
    const s = o.stil;
    const flaeche = this.farbe(s.fill ?? '#000000', s, o, kasten);
    const linie = this.farbe(s.stroke ?? 'none', s, o, kasten);
    const k = faktor(o.m);
    const em = laenge(s['font-size'], 16);
    const diagonal = Math.hypot(o.sicht.b, o.sicht.h) / Math.SQRT2;
    const staerke = laenge(s['stroke-width'], diagonal, em, 1) * k;
    const takt = (s['stroke-dasharray'] ?? 'none') === 'none' ? [] : (s['stroke-dasharray'] ?? '').split(/[\s,]+/).filter(Boolean).map((x) => laenge(x, diagonal, em) * k);
    const mitLinie = linie && staerke > 0;
    const [fd, ld] = [(flaeche?.deckung ?? 1) * deckungVon(s['fill-opacity']), (linie?.deckung ?? 1) * deckungVon(s['stroke-opacity'])];
    return {
      farbe: mitLinie && ld > 0 ? linie.farbe : null, staerke: mitLinie ? staerke : Math.max(1, k), strich: 'voll', fuellung: flaeche && fd > 0 ? flaeche.farbe : null, waechst: true,
      ...(flaeche?.verlauf && fd > 0 ? { verlauf: flaeche.verlauf } : {}), ...(mitLinie && linie.verlauf ? { linienVerlauf: linie.verlauf } : {}),
      ...(flaeche && fd < 1 && fd > 0 ? { fuellDeckung: fd } : {}), ...(mitLinie && ld < 1 && ld > 0 ? { linienDeckung: ld } : {}),
      ...(mitLinie ? { kappe: (({ round: 'rund', square: 'eckig' }) as Record<string, Kappe>)[s['stroke-linecap']] ?? 'flach', ecke: (({ round: 'rund', bevel: 'schraeg' }) as Record<string, Eckart>)[s['stroke-linejoin']] ?? 'spitz' } : {}),
      ...(mitLinie && takt.some((x) => x > 0) ? { takt } : {}),
    };
  }
  private farbe(wert: string, s: Stil, o: Ort2, kasten: Kasten): { farbe: string; deckung: number; verlauf?: Verlauf } | null {
    const w = wert.trim();
    if (w === 'none') return null;
    const id = adresse(w);
    if (id) {
      const e = this.kennungen.get(id);
      const ersatz = w.slice(w.indexOf(')') + 1).trim();
      if (e?.localName === 'linearGradient' || e?.localName === 'radialGradient') {
        const v = this.verlauf(e, o, kasten);
        if (v) return v;
      } else if (e) this.hinweise.add('muster');
      return ersatz ? this.farbe(ersatz, s, o, kasten) : e?.localName === 'pattern' ? { farbe: '#9aa3ad', deckung: 1 } : null;
    }
    if (w.toLowerCase() === 'currentcolor') return farbeLesen(s.color ?? '#000000') ?? { farbe: '#000000', deckung: 1 };
    return farbeLesen(w) ?? { farbe: '#000000', deckung: 1 };
  }
  private verlauf(e: Element, o: Ort2, kasten: Kasten): { farbe: string; deckung: number; verlauf?: Verlauf } | null {
    // Verläufe erben voneinander, was ihnen selbst fehlt.
    const kette: Element[] = [];
    for (let v: Element | undefined = e; v && !kette.includes(v); v = this.kennungen.get(verweis(v).replace(/^#/, ''))) kette.push(v);
    const attribut = (n: string): string | null => kette.find((v) => v.hasAttribute(n))?.getAttribute(n) ?? null;
    const halte = kette.map((v) => [...v.children].filter((k) => k.localName === 'stop')).find((l) => l.length) ?? [];
    let bisher = 0;
    const stufen = halte.slice(0, GRENZEN.stufen).map((h): Stufe => {
      const s = this.stile.von(h, o.stil);
      const ton = s['stop-color']?.toLowerCase() === 'currentcolor' ? s.color : s['stop-color'];
      const f = farbeLesen(ton ?? '#000000') ?? { farbe: '#000000', deckung: 1 };
      bisher = Math.max(bisher, deckungVon(h.getAttribute('offset') ?? '0'));
      return { t: bisher, farbe: f.farbe, deckung: f.deckung * deckungVon(s['stop-opacity']) };
    });
    if (!stufen.length) return null;
    const letzte = stufen[stufen.length - 1];
    const einfarbig = { farbe: letzte.farbe, deckung: letzte.deckung };
    const amBlatt = attribut('gradientUnits') === 'userSpaceOnUse';
    if (stufen.length === 1 || (!amBlatt && (kasten.b <= 0 || kasten.h <= 0))) return einfarbig;
    const [gb, gh] = amBlatt ? [o.sicht.b, o.sicht.h] : [1, 1];
    const wert = (n: string, ganz: number, sonst: number): number => laenge(attribut(n), ganz, 16, sonst);
    const raum = mal(mal(o.m, amBlatt ? EINHEIT : [kasten.b, 0, 0, kasten.h, kasten.x, kasten.y]), verwandlungLesen(attribut('gradientTransform')));
    if (e.localName === 'linearGradient') {
      const [x1, y1, x2, y2] = [wert('x1', gb, 0), wert('y1', gh, 0), wert('x2', gb, gb), wert('y2', gh, 0)];
      const [dx, dy] = [x2 - x1, y2 - y1];
      if (!dx && !dy) return einfarbig;
      return { ...einfarbig, farbe: stufen[0].farbe, deckung: 1, verlauf: { art: 'linear', m: mal(raum, [dx, dy, -dy, dx, x1, y1]), stufen } };
    }
    const r = wert('r', Math.hypot(gb, gh) / Math.SQRT2, 0.5 * (amBlatt ? Math.hypot(gb, gh) / Math.SQRT2 : 1));
    if (r <= 0) return einfarbig;
    const [cx, cy] = [wert('cx', gb, gb / 2), wert('cy', gh, gh / 2)];
    const f = { x: (wert('fx', gb, cx) - cx) / r, y: (wert('fy', gh, cy) - cy) / r };
    // Ein Brennpunkt außerhalb rückt auf den Rand, sonst bliebe die Fläche leer.
    const weite = Math.hypot(f.x, f.y);
    const fokus = weite > 0.99 ? { x: (f.x / weite) * 0.99, y: (f.y / weite) * 0.99 } : f;
    return { ...einfarbig, farbe: stufen[0].farbe, deckung: 1, verlauf: { art: 'radial', m: mal(raum, [r, 0, 0, r, cx, cy]), stufen, ...(weite > 1e-6 ? { fokus } : {}) } };
  }

  // ---------- Bild und Text ----------

  private bild(e: Element, o: Ort2): Objekt[] {
    const quelle = verweis(e);
    const daten = /^data:image\/(png|jpe?g|webp|gif);base64,([\s\S]+)$/i.exec(quelle.trim());
    if (!daten) {
      this.hinweise.add('fremdbild');
      return [];
    }
    const em = laenge(o.stil['font-size'], 16);
    const [x, y, b, h] = [laenge(e.getAttribute('x'), o.sicht.b, em), laenge(e.getAttribute('y'), o.sicht.h, em), laenge(e.getAttribute('width'), o.sicht.b, em), laenge(e.getAttribute('height'), o.sicht.h, em)];
    if (b <= 0 || h <= 0) return [];
    let bytes: Uint8Array;
    try {
      bytes = Uint8Array.from(atob(daten[2].replace(/\s+/g, '')), (z) => z.charCodeAt(0));
    } catch {
      this.hinweise.add('fremdbild');
      return [];
    }
    const id = kennungNeu();
    const datei = `element-${id}.${daten[1].toLowerCase().replace('jpeg', 'jpg')}`;
    this.dateien.set(datei, bytes);
    this.anzahl++;
    const k = faktor(o.m);
    const gespiegelt = determinante(o.m) < 0;
    return [{ id, art: 'bild', ...mit(o.m, { x: x + b / 2, y: y + h / 2 }), b: b * k, h: h * k, w: drehungVon(o.m), spiegel: gespiegelt, datei, farbe: null, staerke: 1, strich: 'voll', fuellung: null } satisfies Bildobjekt];
  }

  private text(e: Element, o: Ort2): Objekt[] {
    interface Stueck { inhalt: string; stil: Stil; x: number; y: number; neueZeile: boolean }
    const stuecke: Stueck[] = [];
    const hier = { x: 0, y: 0, frisch: true };
    const besuchen = (n: Element, stil: Stil): void => {
      const em = laenge(stil['font-size'], 16);
      const erste = (name: string, ganz: number): number | null => {
        const t = n.getAttribute(name)?.trim();
        return t ? laenge(t.split(/[\s,]+/)[0], ganz, em) : null;
      };
      const [ax, ay, dx, dy] = [erste('x', o.sicht.b), erste('y', o.sicht.h), erste('dx', o.sicht.b), erste('dy', o.sicht.h)];
      if (ax !== null || ay !== null || dx || dy) {
        [hier.x, hier.y, hier.frisch] = [(ax ?? hier.x) + (dx ?? 0), (ay ?? hier.y) + (dy ?? 0), true];
      }
      const erhalten = n.getAttribute('xml:space') === 'preserve' || /^pre|^break-spaces/.test(stil['white-space'] ?? '');
      for (const k of n.childNodes) {
        if (k.nodeType === 3 || k.nodeType === 4) {
          let t = erhalten ? (k.nodeValue ?? '').replace(/[\n\t\r]/g, ' ') : (k.nodeValue ?? '').replace(/\s+/g, ' ');
          if (!erhalten && (hier.frisch || /\s$/.test(stuecke.at(-1)?.inhalt ?? ''))) t = t.trimStart();
          if (!t) continue;
          const vorher = stuecke.at(-1);
          if (vorher && !hier.frisch && gleicherSatz(vorher.stil, stil)) vorher.inhalt += t;
          else {
            stuecke.push({ inhalt: t, stil, x: hier.x, y: hier.y, neueZeile: hier.frisch });
          }
          hier.frisch = false;
          hier.x += textBild({ ...this.satz(stil), inhalt: t }).b;
        } else if (k.nodeType === 1) {
          const kind = k as Element;
          const s = this.stile.von(kind, stil);
          if (s.display === 'none') continue;
          if (kind.localName === 'textPath') this.hinweise.add('textpfad');
          if (['tspan', 'textPath', 'a'].includes(kind.localName)) besuchen(kind, s);
        }
      }
    };
    besuchen(e, o.stil);
    // Zeilen untereinander mit gleichem Satz werden ein Text, damit er sich als Ganzes ändern lässt.
    interface Block { zeilen: string[]; stil: Stil; x: number; y: number; abstand: number }
    const bloecke: Block[] = [];
    for (const s of stuecke) {
      const inhalt = s.inhalt.trimEnd();
      if (!inhalt) continue;
      const b = bloecke.at(-1);
      const abstand = b ? s.y - (b.y + b.abstand * (b.zeilen.length - 1)) : 0;
      const passt = b && s.neueZeile && gleicherSatz(b.stil, s.stil) && Math.abs(s.x - b.x) < 0.01 && abstand > 0 && (b.zeilen.length === 1 ? abstand < laenge(s.stil['font-size'], 16) * 4 : Math.abs(abstand - b.abstand) < 0.05);
      if (passt) {
        b.abstand = b.zeilen.length === 1 ? abstand : b.abstand;
        b.zeilen.push(inhalt);
      } else bloecke.push({ zeilen: [inhalt], stil: s.stil, x: s.x, y: s.y, abstand: 0 });
    }
    return bloecke.flatMap((b) => this.textblock(b.zeilen, b.stil, b, b.abstand, o));
  }
  private satz(s: Stil): Pick<Schrifttext, 'schrift' | 'groesse' | 'fett' | 'kursiv' | 'buendig' | 'zeile'> {
    const gewicht = s['font-weight'] ?? 'normal';
    const buendig = (({ middle: 'mitte', end: 'rechts' }) as Record<string, Buendig>)[s['text-anchor']] ?? 'links';
    return { schrift: this.schrift(s['font-family'] ?? ''), groesse: laenge(s['font-size'], 16), fett: gewicht === 'bold' || gewicht === 'bolder' || Number(gewicht) >= 600, kursiv: /italic|oblique/.test(s['font-style'] ?? ''), buendig, zeile: 1.2 };
  }
  private schrift(liste: string): string {
    const namen = liste.split(',').map((n) => n.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
    for (const n of namen) {
      const da = this.wahl.schrift?.(n);
      if (da) return da;
    }
    const art = namen.map((n) => n.toLowerCase());
    const name = namen.find((n) => !/^(ui-)?(sans-serif|serif|monospace|system-ui|cursive|fantasy|inherit)$/i.test(n));
    if (name) {
      this.schriften.add(name);
      this.hinweise.add('schrift');
    }
    return art.some((n) => /mono|courier|consol|menlo/.test(n)) ? 'mono' : art.some((n) => (/serif/.test(n) && !/sans/.test(n)) || /times|georgia|garamond|palatino/.test(n)) ? 'merriweather' : 'barlow';
  }
  private textblock(zeilen: string[], stil: Stil, ansatz: Ort, abstand: number, o: Ort2): Objekt[] {
    const roh = this.satz(stil);
    if (roh.groesse <= 0) return [];
    const satz = { ...roh, inhalt: zeilen.join('\n'), zeile: abstand > 0 ? abstand / roh.groesse : 1.2 };
    const t = textBild(satz);
    // Der Ansatz aus der Datei ist die bündige Kante auf der Grundlinie, das Objekt steht um seine Mitte.
    const mitte = { x: ansatz.x - t.x, y: ansatz.y - t.grund };
    const a = this.aussehen({ ...o, stil }, { x: mitte.x - t.b / 2, y: mitte.y - t.h / 2, b: t.b, h: t.h });
    if (!a.farbe && !a.fuellung) return [];
    const k = faktor(o.m);
    this.anzahl++;
    return [{ id: kennungNeu(), ...a, art: 'text', ...mit(o.m, mitte), b: t.b * k, h: t.h * k, w: drehungVon(o.m), ...satz, groesse: satz.groesse * k } satisfies Schrifttext];
  }
}

const gleicherSatz = (a: Stil, b: Stil): boolean => (['fill', 'stroke', 'fill-opacity', 'font-family', 'font-size', 'font-weight', 'font-style', 'text-anchor'] as const).every((n) => a[n] === b[n]);
const tiefeVon = (l: readonly Objekt[]): number => Math.max(0, ...l.map((o) => ('kinder' in o ? 1 + tiefeVon(o.kinder) : 0)));
function kastenVon(teile: readonly Teilpfad[]): Kasten {
  const r = rahmenVon([{ id: '', art: 'kurve', teile: teile as Teilpfad[], voll: false, farbe: null, staerke: 1, strich: 'voll', fuellung: null }]);
  return r ?? { x: 0, y: 0, b: 0, h: 0 };
}

export const istSvg = (datei: { name: string; type: string }): boolean => datei.type === 'image/svg+xml' || /\.svg$/i.test(datei.name);

/** Null, wenn der Text kein SVG ist. */
export function svgLesen(text: string, wahl: LeseWahl = {}): SvgBild | null {
  if (text.length > HOECHSTENS.zeichen) return null;
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const svg = doc.documentElement;
  if (svg?.localName !== 'svg' || doc.getElementsByTagName('parsererror').length) return null;
  const box = zahlen(svg.getAttribute('viewBox'));
  const mitBox = box.length === 4 && box[2] > 0 && box[3] > 0;
  const seite = (n: 'width' | 'height', ausBox: number, sonst: number): number => {
    const t = svg.getAttribute(n);
    const w = t && !t.trim().endsWith('%') ? laenge(t, 0) : 0;
    return w > 0 ? w : mitBox ? ausBox : sonst;
  };
  let [breite, hoehe] = [seite('width', box[2], 300), seite('height', box[3], 150)];
  // Steht nur eine Seite fest, folgt die andere dem Verhältnis des Inhalts.
  if (mitBox && svg.hasAttribute('width') !== svg.hasAttribute('height')) {
    if (svg.hasAttribute('width')) hoehe = (breite * box[3]) / box[2];
    else breite = (hoehe * box[2]) / box[3];
  }
  const l = new Leser(svg, wahl);
  const stil = new Stile(svg).von(svg, ANFANG);
  const m = mitBox ? sichtMatrix(box, { x: 0, y: 0, b: breite, h: hoehe }, svg.getAttribute('preserveAspectRatio')) : EINHEIT;
  const objekte = l.kinder(svg, { m, stil, tiefe: 0, sicht: mitBox ? { b: box[2], h: box[3] } : { b: breite, h: hoehe }, benutzt: [] });
  return { breite, hoehe, objekte, dateien: l.dateien, hinweise: l.hinweise, schriften: l.schriften };
}
