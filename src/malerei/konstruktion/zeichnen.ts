/**
 * Konstruktion als Folge von Zeichenschritten. Die Zeichenfläche hier und das SVG (`svg/schreiben.ts`) setzen
 * dieselben Schritte um, so sehen beide gleich aus.
 */
import { massLinien, rahmenVon, rechteckEcken, umriss, verlaufIm, weit, type Rahmen } from './geometrie';
import { determinante, faktor, mit } from './kurve';
import type { Aussehen, Bildobjekt, Kurve, Mass, Objekt, Ort, Schrifttext, Strichart, Verlauf } from './modell';
import { APP_SCHRIFTEN, schriftAngabe, textBild } from './schrift';

/** Länge in Blattpixeln als Text, etwa "52,3 mm". */
export type Masstext = (px: number) => string;
export const MASS_SCHRIFTART = `${APP_SCHRIFTEN.barlow}, sans-serif`;

/** Strich und Lücke im Verhältnis zur Linienstärke. */
const MUSTER: Record<Strichart, readonly number[]> = { voll: [], gestrichelt: [5, 3], punktiert: [0.01, 2.2], strichpunkt: [8, 3, 0.01, 3] };
export type Linienbild = Pick<Aussehen, 'strich' | 'staerke' | 'takt' | 'kappe' | 'ecke'>;
export const muster = (o: Linienbild): readonly number[] => o.takt ?? MUSTER[o.strich].map((x) => x * Math.max(1.5, o.staerke));
export const kappe = (o: Linienbild): 'round' | 'butt' | 'square' => (o.kappe ? ({ rund: 'round', flach: 'butt', eckig: 'square' } as const)[o.kappe] : o.strich === 'gestrichelt' && !o.takt ? 'butt' : 'round');
export const ecke = (o: Linienbild): 'miter' | 'round' | 'bevel' => (({ spitz: 'miter', rund: 'round', schraeg: 'bevel' }) as const)[o.ecke ?? 'spitz'];
const PFEIL_LAENGE = 4.5;

/** Dreieck der Pfeilspitze; `von` gibt die Richtung vor. */
function spitze(von: Ort, ende: Ort, laenge: number): Ort[] {
  const l = weit(von, ende) || 1;
  const [ux, uy] = [(ende.x - von.x) / l, (ende.y - von.y) / l];
  const fuss = { x: ende.x - ux * laenge, y: ende.y - uy * laenge };
  const b = laenge * 0.32;
  return [ende, { x: fuss.x - uy * b, y: fuss.y + ux * b }, { x: fuss.x + uy * b, y: fuss.y - ux * b }];
}
/** Linien enden im Fuß ihrer Spitze, sonst schaute die stumpfe Linie vorn heraus. */
function gekuerzt(p: readonly Ort[], um: number): Ort[] {
  const [a, b] = [p[p.length - 2], p[p.length - 1]];
  const l = weit(a, b);
  const t = Math.max(0, 1 - um / (l || 1));
  return [...p.slice(0, -1), { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }];
}

/** Womit gefüllt oder gezogen wird. */
export interface Farbe {
  farbe: string;
  verlauf?: Verlauf;
  deckung: number;
}
export type Zuege = readonly { punkte: readonly Ort[]; zu: boolean }[];
/** Zeichenfläche oder SVG. */
export interface Stift {
  flaeche(zuege: Zuege, f: Farbe, voll?: boolean): void;
  linie(zuege: Zuege, o: Linienbild, f: Farbe): void;
  /** Beschriftung eines Maßes, mittig. */
  beschriften(inhalt: string, ort: Ort, winkel: number, groesse: number, farbe: string): void;
  text(o: Schrifttext, fuellung: Farbe | null, linie: Farbe | null): void;
  bild(o: Bildobjekt, deckung: number): void;
  /** Formen, die ihr Format rund ausgeben kann; true, wenn erledigt. */
  form?(o: Objekt, fuellung: Farbe | null, linie: Farbe | null): boolean;
  /** Alles aus `innen` gemeinsam durchscheinend oder beschnitten. */
  gemeinsam(o: Objekt, deckung: number, ausschnitt: readonly Objekt[] | undefined, innen: () => void): void;
}

const schlicht = (farbe: string): Farbe => ({ farbe, deckung: 1 });
function zeichneMass(s: Stift, o: Mass, text: Masstext): void {
  if (!o.farbe) return;
  const { a, b, hilfen } = massLinien(o);
  const l = weit(a, b);
  const pfeil = Math.min(o.schrift * 0.45, l / 3);
  const f = schlicht(o.farbe);
  const duenn = { strich: 'voll' as const, staerke: Math.max(0.75, o.staerke * 0.6) };
  const dreieck = (punkte: Ort[]) => [{ punkte, zu: true }];
  if (hilfen.length) s.linie(hilfen.map((punkte) => ({ punkte, zu: false })), duenn, f);
  s.linie([{ punkte: gekuerzt(gekuerzt([a, b], pfeil * 0.8).reverse(), pfeil * 0.8), zu: false }], { strich: 'voll', staerke: o.staerke }, f);
  for (const [von, ende] of [[b, a], [a, b]]) s.flaeche(dreieck(spitze(von, ende, pfeil)), f);
  // Der Text steht immer lesbar, nie auf dem Kopf.
  let w = Math.atan2(b.y - a.y, b.x - a.x);
  if (w > Math.PI / 2 + 1e-6 || w <= -Math.PI / 2 + 1e-6) w += Math.PI;
  const d = o.schrift * 0.62 + o.staerke / 2;
  const m = { x: (a.x + b.x) / 2 + Math.sin(w) * d, y: (a.y + b.y) / 2 - Math.cos(w) * d };
  s.beschriften(`${o.durchmesser ? '\u2300 ' : ''}${text(weit(o.a, o.b))}`, m, w, o.schrift, o.farbe);
}

/** Alle Objekte von unten nach oben. Liegt eine Fläche über gefüllten Formen, bleiben deren Linien am Rand trotzdem ganz. */
export function zeichneAlle(s: Stift, objekte: readonly Objekt[], text: Masstext): void {
  objekte.forEach((o, i) => {
    zeichneObjekt(s, o, text);
    if (o.art !== 'flaeche') return;
    for (const q of objekte.slice(0, i)) {
      const deckt = q.farbe && (q.deckung ?? 1) >= 1 && (q.linienDeckung ?? 1) >= 1;
      if (deckt && q.art !== 'gruppe' && q.art !== 'mass' && o.quellen.includes(q.id)) zeichneObjekt(s, { ...q, fuellung: null, verlauf: undefined }, text);
    }
  });
}
export function zeichneObjekt(s: Stift, o: Objekt, text: Masstext): void {
  if (o.art === 'gruppe') {
    const kinder = () => zeichneAlle(s, o.kinder, text);
    s.gemeinsam(o, o.deckung ?? 1, o.ausschnitt, kinder);
    return;
  }
  if (o.art === 'mass') {
    zeichneMass(s, o, text);
    return;
  }
  const deckung = o.deckung ?? 1;
  if (o.art === 'bild') {
    s.bild(o, deckung);
    return;
  }
  // Fläche und Linie überdecken sich: Zusammen durchscheinen geht nur, wenn erst beide fertig sind.
  if (deckung < 1 && o.fuellung && o.farbe) {
    s.gemeinsam(o, deckung, undefined, () => zeichneForm(s, o, 1));
    return;
  }
  zeichneForm(s, o, deckung);
}
function zeichneForm(s: Stift, o: Exclude<Objekt, { art: 'gruppe' | 'mass' | 'bild' }>, deckung: number): void {
  const fuellung = o.fuellung ? { farbe: o.fuellung, verlauf: o.verlauf, deckung: deckung * (o.fuellDeckung ?? 1) } : null;
  const linie = o.farbe ? { farbe: o.farbe, verlauf: o.linienVerlauf, deckung: deckung * (o.linienDeckung ?? 1) } : null;
  if (o.art === 'text') {
    s.text(o, fuellung, linie);
    return;
  }
  if (s.form?.(o, fuellung, linie)) return;
  let zuege = umriss(o);
  if (fuellung) {
    // Eine offene Kurve füllt sich bis zur Verbindung ihrer Enden, andere offene Linien nie.
    const zu = o.art === 'kurve' ? zuege.map((z) => ({ punkte: z.punkte, zu: true })) : zuege.filter((z) => z.zu);
    if (zu.length) s.flaeche(zu, fuellung, o.art === 'kurve' && o.voll);
  }
  if (!linie) return;
  if (o.art === 'pfad' && !o.zu && o.pfeil !== 'keiner') {
    const p = zuege[0].punkte;
    const laenge = PFEIL_LAENGE * Math.max(2, o.staerke);
    let gerade = gekuerzt(p, laenge * 0.8);
    s.flaeche([{ punkte: spitze(p[p.length - 2], p[p.length - 1], laenge), zu: true }], linie);
    if (o.pfeil === 'beide') {
      s.flaeche([{ punkte: spitze(p[1], p[0], laenge), zu: true }], linie);
      gerade = gekuerzt(gerade.reverse(), laenge * 0.8);
    }
    zuege = [{ punkte: gerade, zu: false }];
  }
  s.linie(zuege, o, linie);
}

/** Alle Umrisse eines Ausschnitts zusammen. */
export const ausschnittZuege = (objekte: readonly Objekt[]): Zuege => objekte.flatMap((o) => umriss(o).map((z) => ({ punkte: z.punkte, zu: true })));
export const ausschnittVoll = (objekte: readonly Objekt[]): boolean => objekte.length > 1 || objekte.some((o) => o.art === 'kurve' && (o as Kurve).voll);

// ---------- Zeichenfläche ----------

const mitDeckung = (hex: string, d: number): string => (d >= 1 ? hex : `${hex}${Math.round(d * 255).toString(16).padStart(2, '0')}`);
/** Linear geht jede Verzerrung in zwei Punkten auf; radial gilt für Linien der mittlere Radius. */
function verlaufGerade(c: CanvasRenderingContext2D, v: Verlauf): CanvasGradient {
  const a = mit(v.m, { x: 0, y: 0 });
  let g: CanvasGradient;
  if (v.art === 'linear') {
    // Gleiche Farbe steht quer zur Bildrichtung der y-Achse; der Endpunkt ist der Fußpunkt darauf.
    const [nx, ny] = [-v.m[3], v.m[2]];
    const l2 = nx * nx + ny * ny || 1;
    const t = (v.m[0] * nx + v.m[1] * ny) / l2;
    g = c.createLinearGradient(a.x, a.y, a.x + nx * t, a.y + ny * t);
  } else {
    const f = mit(v.m, v.fokus ?? { x: 0, y: 0 });
    g = c.createRadialGradient(f.x, f.y, 0, a.x, a.y, faktor(v.m));
  }
  return stufen(g, v);
}
function stufen(g: CanvasGradient, v: Verlauf): CanvasGradient {
  for (const s of v.stufen) g.addColorStop(s.t, mitDeckung(s.farbe, s.deckung));
  return g;
}

function pfad(c: CanvasRenderingContext2D, zuege: Zuege, zu?: true): void {
  c.beginPath();
  for (const z of zuege) {
    z.punkte.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
    if (zu || z.zu) c.closePath();
  }
}
/** Bilder und Schriften, die der Zeichnung zur Verfügung stehen. */
export interface Zutaten {
  text: Masstext;
  bild(datei: string): CanvasImageSource | undefined;
}
export function malen(flaeche: CanvasRenderingContext2D, objekte: readonly Objekt[], zutaten: Zutaten): void {
  let c = flaeche;
  const einrichten = (): void => {
    c.miterLimit = 8;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
  };
  einrichten();
  const mitFarbe = (f: Farbe, tun: () => void): void => {
    c.globalAlpha = f.deckung;
    tun();
    c.globalAlpha = 1;
  };
  const linienbild = (o: Linienbild, f: Farbe): void => {
    c.strokeStyle = f.verlauf ? verlaufGerade(c, f.verlauf) : f.farbe;
    c.lineWidth = o.staerke;
    c.lineCap = kappe(o);
    c.lineJoin = ecke(o);
    c.setLineDash([...muster(o)]);
  };
  const stift: Stift = {
    flaeche(zuege, f, voll) {
      const regel = voll ? 'nonzero' : 'evenodd';
      mitFarbe(f, () => {
        pfad(c, zuege, true);
        const v = f.verlauf;
        if (v?.art === 'radial' && Math.abs(determinante(v.m)) > 1e-9) {
          // Der Umriss steht schon fest, die Abbildung verzerrt nur noch den Verlauf.
          c.save();
          c.transform(...v.m);
          c.fillStyle = stufen(c.createRadialGradient(v.fokus?.x ?? 0, v.fokus?.y ?? 0, 0, 0, 0, 1), v);
          c.fill(regel);
          c.restore();
          return;
        }
        c.fillStyle = v ? verlaufGerade(c, v) : f.farbe;
        c.fill(regel);
      });
    },
    linie(zuege, o, f) {
      mitFarbe(f, () => {
        linienbild(o, f);
        pfad(c, zuege);
        c.stroke();
        c.setLineDash([]);
      });
    },
    beschriften(inhalt, ort, winkel, groesse, farbe) {
      c.save();
      c.translate(ort.x, ort.y);
      c.rotate(winkel);
      c.font = `500 ${groesse}px ${MASS_SCHRIFTART}`;
      c.fillStyle = farbe;
      c.fillText(inhalt, 0, 0);
      c.restore();
    },
    text(o, fuellung, linie) {
      const { zeilen, x, grund, hoehe } = textBild(o);
      c.save();
      // Verläufe stehen im Blatt, gemalt wird im Raum des Texts.
      const [fuell, zug] = [fuellung, linie].map((f) => f?.verlauf && verlaufGerade(c, verlaufIm(f.verlauf, o)));
      c.translate(o.x, o.y);
      c.rotate((o.w * Math.PI) / 180);
      c.font = schriftAngabe(o);
      c.textAlign = ({ links: 'left', mitte: 'center', rechts: 'right' } as const)[o.buendig];
      c.textBaseline = 'alphabetic';
      zeilen.forEach((z, i) => {
        const y = grund + i * hoehe;
        if (linie) {
          linienbild({ ...o, ecke: o.ecke ?? 'rund' }, linie);
          if (zug) c.strokeStyle = zug;
          mitFarbe(linie, () => c.strokeText(z, x, y));
        }
        if (fuellung) {
          c.fillStyle = fuell || fuellung.farbe;
          mitFarbe(fuellung, () => c.fillText(z, x, y));
        }
      });
      c.restore();
    },
    bild(o, deckung) {
      const quelle = zutaten.bild(o.datei);
      c.save();
      if (!quelle) {
        // Fehlt die Datei noch, etwa weil sie gerade vom anderen Gerät kommt, steht ihr Platz schon da.
        pfad(c, [{ punkte: rechteckEcken(o), zu: true }]);
        c.fillStyle = '#80808033';
        c.fill();
      } else {
        c.translate(o.x, o.y);
        c.rotate((o.w * Math.PI) / 180);
        if (o.spiegel) c.scale(1, -1);
        c.globalAlpha = deckung;
        c.imageSmoothingQuality = 'high';
        c.drawImage(quelle, -o.b / 2, -o.h / 2, o.b, o.h);
      }
      c.restore();
    },
    gemeinsam(o, deckung, ausschnitt, innen) {
      const schneiden = (): void => {
        if (!ausschnitt) return;
        pfad(c, ausschnittZuege(ausschnitt), true);
        c.clip(ausschnittVoll(ausschnitt) ? 'nonzero' : 'evenodd');
      };
      if (deckung >= 1) {
        c.save();
        schneiden();
        innen();
        c.restore();
        return;
      }
      const r = sichtbar(o, c.canvas);
      if (!r) return;
      const [oben, blatt] = [c, document.createElement('canvas')];
      [blatt.width, blatt.height] = [r.b, r.h];
      const neu = blatt.getContext('2d');
      if (!neu) return;
      c = neu;
      const um = oben.getTransform();
      c.setTransform(um.a, um.b, um.c, um.d, um.e - r.x, um.f - r.y);
      einrichten();
      schneiden();
      innen();
      c = oben;
      c.save();
      c.setTransform(1, 0, 0, 1, r.x, r.y);
      c.globalAlpha = deckung;
      c.drawImage(blatt, 0, 0);
      c.restore();
      // Sofort freigeben, der Speicher für Zeichenflächen ist auf dem Tablet knapp.
      blatt.width = blatt.height = 0;
    },
  };
  /** Ganze Pixel, die das Objekt höchstens berührt. */
  function sichtbar(o: Objekt, blatt: { width: number; height: number }): Rahmen | null {
    const r = rahmenVon([o]);
    if (!r) return null;
    const m = c.getTransform();
    const rand = dickste(o) * 4 + 2;
    const ecken = [[r.x - rand, r.y - rand], [r.x + r.b + rand, r.y - rand], [r.x + r.b + rand, r.y + r.h + rand], [r.x - rand, r.y + r.h + rand]].map(([x, y]) => mit([m.a, m.b, m.c, m.d, m.e, m.f], { x, y }));
    const [xs, ys] = [ecken.map((p) => p.x), ecken.map((p) => p.y)];
    const [x0, y0] = [Math.max(0, Math.floor(Math.min(...xs))), Math.max(0, Math.floor(Math.min(...ys)))];
    const [x1, y1] = [Math.min(blatt.width, Math.ceil(Math.max(...xs))), Math.min(blatt.height, Math.ceil(Math.max(...ys)))];
    return x1 > x0 && y1 > y0 ? { x: x0, y: y0, b: x1 - x0, h: y1 - y0 } : null;
  }
  zeichneAlle(stift, objekte, zutaten.text);
}
const dickste = (o: Objekt): number => ('kinder' in o ? Math.max(o.art === 'kombi' && o.farbe ? o.staerke : 0, ...o.kinder.map(dickste)) : o.farbe ? o.staerke : 0);

export const alsPfad = (punkte: readonly Ort[], zu: boolean): string => {
  const z = (w: number): string => String(Number(w.toFixed(2)));
  return punkte.length ? `M${punkte.map((p) => `${z(p.x)} ${z(p.y)}`).join('L')}${zu ? 'Z' : ''}` : '';
};
