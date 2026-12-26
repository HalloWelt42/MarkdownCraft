/** Maße der Objekte als Zahlen: anzeigen, eintippen und in Einheiten umrechnen. */
import type { Lage } from '../verwandeln';
import { abbilden, abgebildet, blaetter, bogenDurch, GRAD, imRahmen, lot, polar, rahmenVon, rechteckEcken, schluesselpunkte, umPunkt, vieleckEcken, weit, winkelNormal, winkelVon, zwischenpunkt, type Abbildung, type Rahmen } from './geometrie';
import { istGlatt, knotenAendern, knotenDazu, mit, type Matrix } from './kurve';
import { GRENZEN, type Bezug, type Objekt, type Ort, type Verlauf } from './modell';
import { textSetzen } from './schrift';

export const EINHEITEN = ['px', 'mm', 'cm', 'm'] as const;
export type Einheit = (typeof EINHEITEN)[number];
/** So viele Pixel misst eine Einheit auf dem Blatt. */
export interface Massstab {
  einheit: Einheit;
  px: number;
}
export const MASSSTAB_VORGABE: Massstab = { einheit: 'mm', px: 10 };
const JE_MM: Record<Exclude<Einheit, 'px'>, number> = { mm: 1, cm: 10, m: 1000 };
/** Andere Einheit, gleiche wirkliche Länge: Aus 10 px je mm werden 100 px je cm. */
export function einheitWechseln(m: Massstab, einheit: Einheit): Massstab {
  if (einheit === 'px') return { einheit, px: 1 };
  const jeMm = m.einheit === 'px' ? MASSSTAB_VORGABE.px : m.px / JE_MM[m.einheit];
  return { einheit, px: jeMm * JE_MM[einheit] };
}
/** Grenzen einer Auflösung, die zu einem Blatt Papier passt. Ein Raumplan in Metern läge weit darunter. */
const DRUCK_DPI = { min: 72, max: 2400 } as const;
/** Pixel je Zoll, mit denen das Blatt in seiner wirklichen Größe gedruckt wird; null, wenn der Maßstab nicht für Papier gedacht ist. */
export function druckDpi(m: Massstab): number | null {
  if (m.einheit === 'px') return null;
  const dpi = (m.px / JE_MM[m.einheit]) * 25.4;
  return dpi >= DRUCK_DPI.min && dpi <= DRUCK_DPI.max ? dpi : null;
}
export const STELLEN: Record<Einheit, number> = { px: 0, mm: 1, cm: 2, m: 3 };

export function massstabLesen(roh: unknown): Massstab {
  const o = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>;
  const einheit = (EINHEITEN as readonly unknown[]).includes(o.einheit) ? (o.einheit as Einheit) : MASSSTAB_VORGABE.einheit;
  const px = typeof o.px === 'number' && Number.isFinite(o.px) && o.px > 0 ? Math.min(1e5, Math.max(0.001, o.px)) : MASSSTAB_VORGABE.px;
  return { einheit, px: einheit === 'px' ? 1 : px };
}

export const FELDNAMEN = ['laenge', 'breite', 'hoehe', 'durchmesser', 'radius', 'ecken', 'weite', 'winkel', 'rundung', 'abstand', 'schriftgroesse'] as const;
export type Feldname = (typeof FELDNAMEN)[number];
export type Feldart = 'laenge' | 'winkel' | 'zahl';
export const feldart = (f: Feldname): Feldart => (f === 'winkel' || f === 'weite' ? 'winkel' : f === 'ecken' ? 'zahl' : 'laenge');
export type Masse = Partial<Record<Feldname, number>>;

/** Für Menschen zählen Winkel gegen den Uhrzeigersinn, 90 Grad zeigt nach oben. */
const gezeigt = (w: number): number => winkelNormal(-w);

/** Wie groß eine Form mit fester Gestalt ist: die Seite eines gleich großen Quadrats. */
function groesseVon(o: Objekt): number | null {
  if (o.art === 'rechteck') return Math.sqrt(o.b * o.h);
  if (o.art === 'ellipse') return Math.sqrt(o.rx * o.ry);
  return o.art === 'vieleck' || o.art === 'bogen' ? o.r : null;
}
/** Wächst die Linie mit, gilt das auch, wenn eine einzelne Form an ihrem Griff oder über eine Zahl größer wird. */
function linieMitwachsen(alt: Objekt, neu: Objekt): Objekt {
  const [von, nach] = [groesseVon(alt), groesseVon(neu)];
  if (!alt.waechst || !von || !nach || Math.abs(von - nach) < 1e-9) return neu;
  const k = nach / von;
  return { ...neu, staerke: alt.staerke * k, ...(alt.takt ? { takt: alt.takt.map((x) => x * k) } : {}) };
}

/** Die änderbaren Maße eines Objekts, Längen in Blattpixeln. */
export function masseVon(o: Objekt): Masse {
  switch (o.art) {
    case 'pfad': return { ...(o.punkte.length === 2 ? { laenge: weit(o.punkte[0], o.punkte[1]), winkel: gezeigt(winkelVon(o.punkte[0], o.punkte[1])) } : { rundung: o.rundung }) };
    case 'rechteck': return { breite: o.b, hoehe: o.h, winkel: gezeigt(o.w), rundung: o.rundung };
    case 'ellipse': return Math.abs(o.rx - o.ry) < 1e-6 ? { durchmesser: o.rx * 2 } : { breite: o.rx * 2, hoehe: o.ry * 2, winkel: gezeigt(o.w) };
    case 'bogen': return { radius: o.r, weite: o.weite };
    case 'vieleck': return { radius: o.r, ecken: o.ecken, winkel: gezeigt(o.w), rundung: o.rundung };
    case 'mass': return { abstand: o.abstand };
    case 'text': return { schriftgroesse: o.groesse, winkel: gezeigt(o.w) };
    case 'bild': return { breite: o.b, hoehe: o.h, winkel: gezeigt(o.w) };
    default: return {};
  }
}
/** Längen brauchen eine Ausdehnung; Rundung und Abstand eines Maßes dürfen null sein. */
export const massGeht = (feld: Feldname, wert: number, anMass = false): boolean => anMass || feld === 'rundung' || feldart(feld) !== 'laenge' || wert > 0;
export const massSetzen = (o: Objekt, feld: Feldname, wert: number): Objekt => linieMitwachsen(o, massGesetzt(o, feld, wert));
function massGesetzt(o: Objekt, feld: Feldname, wert: number): Objekt {
  const laenge = Math.min(GRENZEN.wert, Math.max(0.01, wert));
  switch (o.art) {
    case 'pfad':
      if (feld === 'rundung') return { ...o, rundung: Math.max(0, wert) };
      if (feld === 'laenge') return { ...o, punkte: [o.punkte[0], polar(o.punkte[0], laenge, winkelVon(o.punkte[0], o.punkte[1]))] };
      return { ...o, punkte: [o.punkte[0], polar(o.punkte[0], weit(o.punkte[0], o.punkte[1]), -wert)] };
    case 'rechteck': {
      if (feld === 'rundung') return { ...o, rundung: Math.max(0, wert) };
      if (feld === 'winkel') return { ...o, w: winkelNormal(-wert) };
      // Die Ecke oben links bleibt stehen.
      const neu = { ...o, [feld === 'breite' ? 'b' : 'h']: laenge };
      const [alt, jetzt] = [rechteckEcken(o)[0], rechteckEcken(neu)[0]];
      return { ...neu, x: neu.x + alt.x - jetzt.x, y: neu.y + alt.y - jetzt.y };
    }
    case 'ellipse':
      if (feld === 'winkel') return { ...o, w: winkelNormal(-wert) };
      return feld === 'durchmesser' ? { ...o, rx: laenge / 2, ry: laenge / 2 } : { ...o, [feld === 'breite' ? 'rx' : 'ry']: laenge / 2 };
    case 'bogen': return feld === 'radius' ? { ...o, r: laenge } : { ...o, weite: Math.min(360, Math.max(0.1, wert)) };
    case 'vieleck':
      if (feld === 'ecken') return { ...o, ecken: Math.round(Math.min(GRENZEN.ecken.max, Math.max(GRENZEN.ecken.min, wert))) };
      return feld === 'radius' ? { ...o, r: laenge } : feld === 'winkel' ? { ...o, w: winkelNormal(-wert) } : { ...o, rundung: Math.max(0, wert) };
    case 'mass': return { ...o, abstand: wert };
    case 'text': return feld === 'winkel' ? { ...o, w: winkelNormal(-wert) } : textSetzen(o, { groesse: Math.min(GRENZEN.schrift.max, Math.max(GRENZEN.schrift.min, wert)) });
    // Das Seitenverhältnis eines Bilds bleibt.
    case 'bild': return feld === 'winkel' ? { ...o, w: winkelNormal(-wert) } : abbilden(o, umPunkt(o, { k: laenge / (feld === 'breite' ? o.b : o.h), w: 0, s: 1 }));
    default: return o;
  }
}

// ---------- Entstehende Formen ----------

/** Formen aus zwei Punkten: als Strecke (Länge, Winkel) oder als Kasten (Breite, Höhe). */
export type Zugart = 'strecke' | 'kreis' | 'radius' | 'kasten';
export function masseZwischen(art: Zugart, a: Ort, b: Ort): Masse {
  if (art === 'kasten') return { breite: Math.abs(b.x - a.x), hoehe: Math.abs(b.y - a.y) };
  const l = weit(a, b);
  if (art === 'kreis') return { durchmesser: l * 2 };
  return { [art === 'radius' ? 'radius' : 'laenge']: l, winkel: gezeigt(winkelVon(a, b)) };
}
/** Rückt `b` so, dass die eingetippten Maße stimmen; der Rest folgt dem Zeiger. */
export function zwingen(art: Zugart, a: Ort, b: Ort, fest: Masse): Ort {
  if (art === 'kasten') {
    const seite = (von: number, bis: number, w: number | undefined) => (w === undefined ? bis : von + (bis < von ? -w : w));
    return { x: seite(a.x, b.x, fest.breite), y: seite(a.y, b.y, fest.hoehe) };
  }
  const r = fest.laenge ?? fest.radius ?? (fest.durchmesser === undefined ? undefined : fest.durchmesser / 2);
  if (r === undefined && fest.winkel === undefined) return b;
  return polar(a, r ?? weit(a, b), fest.winkel === undefined ? winkelVon(a, b) : -fest.winkel);
}

/** Nächste Länge auf dem Längenschritt, nie null. */
const aufStufe = (l: number, stufe: number): number => Math.max(1, Math.round(l / stufe)) * stufe;
/** Rückt `b` so, dass die Längen auf dem Längenschritt liegen (`stufe` in Blattpixeln); die Richtung bleibt. */
export function runden(art: Zugart, a: Ort, b: Ort, stufe: number): Ort {
  const { winkel: _, ...laengen } = masseZwischen(art, a, b);
  return zwingen(art, a, b, Object.fromEntries(Object.entries(laengen).map(([f, l]) => [f, aufStufe(l, stufe)])));
}

// ---------- Griffe ----------

/** Punkte zum Anfassen, wenn genau ein Objekt gewählt ist. `neu` fügt beim Ziehen einen Punkt ein. */
export interface Formgriff extends Ort {
  nr: number;
  /** `ein` und `aus` sind die Griffe eines Knotens, `verlauf...` Anfang und Ende des Farbverlaufs. */
  art: 'punkt' | 'neu' | 'drehen' | 'abstand' | 'ein' | 'aus' | 'verlaufVon' | 'verlaufBis';
}
export const verlaufOrte = (v: Verlauf): [Ort, Ort] => [mit(v.m, { x: 0, y: 0 }), mit(v.m, { x: 1, y: 0 })];
const verlaufMatrix = (a: Ort, b: Ort): Matrix => [b.x - a.x, b.y - a.y, a.y - b.y, b.x - a.x, a.x, a.y];
/** Verlauf quer über den Rahmen, gerade von links nach rechts oder rund aus der Mitte. */
export function verlaufNeu(art: Verlauf['art'], r: Rahmen, stufen: Verlauf['stufen']): Verlauf {
  const m = { x: r.x + r.b / 2, y: r.y + r.h / 2 };
  const halb = Math.max(1, art === 'linear' ? r.b / 2 : Math.max(r.b, r.h) / 2);
  return { art, stufen, m: verlaufMatrix(art === 'linear' ? { x: m.x - halb, y: m.y } : m, { x: m.x + halb, y: m.y }) };
}

/** `luft` ist der Abstand des Drehgriffs von der Form, `knoten` der gewählte einer Kurve: Nur er zeigt seine Griffe. */
export function formgriffe(o: Objekt, luft: number, knoten: number | null = null): Formgriff[] {
  const punkte = (l: readonly Ort[]): Formgriff[] => l.map((p, nr) => ({ x: p.x, y: p.y, nr, art: 'punkt' }));
  switch (o.art) {
    case 'pfad': {
      const n = o.punkte.length;
      const mitten = n > 2 ? o.punkte.slice(0, o.zu ? n : n - 1).map((p, nr): Formgriff => ({ ...zwischenpunkt(p, o.punkte[(nr + 1) % n]), nr, art: 'neu' })) : [];
      // Punkte zuletzt: Sie liegen oben und gewinnen, wo es eng wird.
      return [...mitten, ...punkte(o.punkte)];
    }
    case 'rechteck': return [{ ...polar(o, o.h / 2 + luft, o.w - 90), nr: 0, art: 'drehen' }, ...punkte(rechteckEcken(o))];
    case 'ellipse': {
      const viertel = [[o.rx, 0], [o.ry, 90], [o.rx, 180], [o.ry, 270]].map(([r, w]) => polar(o, r, o.w + w));
      return [...(Math.abs(o.rx - o.ry) < 1e-6 ? [] : [{ ...polar(o, o.ry + luft, o.w - 90), nr: 0, art: 'drehen' as const }]), ...punkte(viertel)];
    }
    case 'bogen': return punkte([polar(o, o.r, o.von), polar(o, o.r, o.von + o.weite), polar(o, o.r, o.von + o.weite / 2)]);
    case 'vieleck': return punkte(vieleckEcken(o).slice(0, 1));
    case 'mass': {
      const l = weit(o.a, o.b) || 1;
      const m = zwischenpunkt(o.a, o.b);
      return [...punkte([o.a, o.b]), { x: m.x + ((o.b.y - o.a.y) / l) * o.abstand, y: m.y - ((o.b.x - o.a.x) / l) * o.abstand, nr: 0, art: 'abstand' }];
    }
    case 'kurve': {
      const alle = o.teile.flatMap((t) => t.knoten.map((k, i) => ({ k, teil: t, i })));
      const k = knoten === null ? undefined : alle[knoten]?.k;
      const hebel = k && knoten !== null ? (['ein', 'aus'] as const).flatMap((art): Formgriff[] => (k[art] ? [{ ...(k[art] as Ort), nr: knoten, art }] : [])) : [];
      // Zwischen vielen Knoten wäre kein Platz mehr; neue gibt es dann neben dem gewählten.
      const eng = alle.length > 60;
      const mitten = alle.flatMap(({ teil, i }, nr): Formgriff[] => {
        if ((!teil.zu && i === teil.knoten.length - 1) || (eng && (knoten === null || Math.abs(nr - knoten) > 1))) return [];
        const geteilt = knotenDazu([teil], i)[0].knoten[i + 1];
        return [{ x: geteilt.x, y: geteilt.y, nr, art: 'neu' }];
      });
      return [...mitten, ...punkte(alle.map((a) => a.k)), ...hebel];
    }
    default: return [];
  }
}
/** Das Objekt, wenn der Griff nach `p` gezogen wird. `gleich` hält das Seitenverhältnis, `einzeln` löst die beiden Griffe eines glatten Knotens voneinander. */
/** Dasselbe für einen Griff, der nach `p` gezogen wird; `nachbar` ist der feste Punkt daneben. */
export function griffRunden(o: Objekt, nr: number, p: Ort, stufe: number, nachbar?: Ort): Ort {
  const gedreht = (um: Ort, w: number, neu: (d: Ort) => Ort): Ort => abgebildet(neu(imRahmen(um, p, w)), { k: 1, w, s: 1, x: um.x, y: um.y });
  switch (o.art) {
    case 'pfad': return nachbar ? runden('strecke', nachbar, p, stufe) : p;
    case 'rechteck': return gedreht(rechteckEcken(o)[(nr + 2) % 4], o.w, (d) => runden('kasten', { x: 0, y: 0 }, d, stufe));
    case 'ellipse':
      if (Math.abs(o.rx - o.ry) < 1e-6) return runden('kreis', o, p, stufe);
      return gedreht(o, o.w, (d) => runden('kasten', { x: 0, y: 0 }, d, stufe / 2));
    case 'vieleck': return runden('radius', o, p, stufe);
    default: return p;
  }
}
export const griffSetzen = (o: Objekt, g: Pick<Formgriff, 'nr' | 'art'>, p: Ort, gleich = false, einzeln = false): Objekt => linieMitwachsen(o, griffGesetzt(o, g, p, gleich, einzeln));
function griffGesetzt(o: Objekt, g: Pick<Formgriff, 'nr' | 'art'>, p: Ort, gleich: boolean, einzeln: boolean): Objekt {
  if ((g.art === 'verlaufVon' || g.art === 'verlaufBis') && o.verlauf) {
    const [a, b] = verlaufOrte(o.verlauf).map((q, i) => (i === (g.art === 'verlaufVon' ? 0 : 1) ? p : q));
    // Der Anfang eines radialen Verlaufs ist seine Mitte: Sie nimmt den Rand mit.
    const ende = g.art === 'verlaufVon' && o.verlauf.art === 'radial' ? { x: b.x + p.x - verlaufOrte(o.verlauf)[0].x, y: b.y + p.y - verlaufOrte(o.verlauf)[0].y } : b;
    return weit(a, ende) < 1 ? o : { ...o, verlauf: { ...o.verlauf, m: verlaufMatrix(a, ende) } };
  }
  if (g.art === 'drehen' && 'w' in o) return { ...o, w: winkelNormal(winkelVon(o, p) + 90) };
  switch (o.art) {
    case 'pfad': {
      if (g.art === 'neu') return { ...o, punkte: [...o.punkte.slice(0, g.nr + 1), p, ...o.punkte.slice(g.nr + 1)] };
      return { ...o, punkte: o.punkte.map((q, i) => (i === g.nr ? p : q)) };
    }
    case 'rechteck': {
      const fest = rechteckEcken(o)[(g.nr + 2) % 4];
      let d = imRahmen(fest, p, o.w);
      if (gleich) {
        const k = Math.max(Math.abs(d.x) / o.b, Math.abs(d.y) / o.h);
        d = { x: Math.sign(d.x) * o.b * k, y: Math.sign(d.y) * o.h * k };
      }
      const ecke = abgebildet(d, { k: 1, w: o.w, s: 1, x: fest.x, y: fest.y });
      return { ...o, ...zwischenpunkt(fest, ecke), b: Math.max(0.01, Math.abs(d.x)), h: Math.max(0.01, Math.abs(d.y)) };
    }
    case 'ellipse': {
      const r = Math.max(0.01, weit(o, p));
      if (Math.abs(o.rx - o.ry) < 1e-6 || gleich) return { ...o, rx: r, ry: r };
      return { ...o, [g.nr % 2 ? 'ry' : 'rx']: Math.max(0.01, Math.abs(imRahmen(o, p, o.w)[g.nr % 2 ? 'y' : 'x'])) };
    }
    case 'bogen': {
      const [a, b, m] = [polar(o, o.r, o.von), polar(o, o.r, o.von + o.weite), polar(o, o.r, o.von + o.weite / 2)].map((q, i) => (i === g.nr ? p : q));
      const neu = bogenDurch(a, b, m);
      return neu ? { ...o, ...neu } : o;
    }
    case 'vieleck': return { ...o, r: Math.max(0.01, weit(o, p)), w: winkelVon(o, p) };
    case 'mass': {
      if (g.art !== 'abstand') return { ...o, [g.nr ? 'b' : 'a']: p, bezug: g.nr ? [o.bezug[0], null] : [null, o.bezug[1]] };
      const l = weit(o.a, o.b) || 1;
      return { ...o, abstand: ((p.x - o.a.x) * (o.b.y - o.a.y) - (p.y - o.a.y) * (o.b.x - o.a.x)) / l };
    }
    case 'kurve': {
      if (g.art === 'ein' || g.art === 'aus') {
        const [hier, dort] = g.art === 'ein' ? (['ein', 'aus'] as const) : (['aus', 'ein'] as const);
        return { ...o, teile: knotenAendern(o.teile, g.nr, (k) => {
          const l = weit(k, p);
          const gegen = !einzeln && istGlatt(k) && l > 1e-6 && k[dort] ? weit(k, k[dort] as Ort) / l : 0;
          return { ...k, [hier]: p, ...(gegen ? { [dort]: { x: k.x - (p.x - k.x) * gegen, y: k.y - (p.y - k.y) * gegen } } : {}) };
        }) };
      }
      const [teile, nr] = g.art === 'neu' ? [knotenDazu(o.teile, g.nr), g.nr + 1] : [o.teile, g.nr];
      return { ...o, teile: knotenAendern(teile, nr, (k) => {
        const mit = (q: Ort | undefined) => q && { x: q.x + p.x - k.x, y: q.y + p.y - k.y };
        return { ...p, ...(k.ein ? { ein: mit(k.ein) } : {}), ...(k.aus ? { aus: mit(k.aus) } : {}) };
      }) };
    }
    default: return o;
  }
}

// ---------- Ausrichten ----------

export const AUSRICHTUNGEN = ['links', 'mitteX', 'rechts', 'oben', 'mitteY', 'unten'] as const;
export type Ausrichtung = (typeof AUSRICHTUNGEN)[number];
/** Rahmen des Objekts, auf dem alle anderen liegen, etwa ein Schild unter seinem Text; sonst null. */
function unterlage(rahmen: readonly (Rahmen | null)[]): Rahmen | null {
  return rahmen.find((r) => r && rahmen.every((q) => !q || q === r
    || (q.b * q.h < r.b * r.h && q.x + q.b / 2 > r.x && q.x + q.b / 2 < r.x + r.b && q.y + q.h / 2 > r.y && q.y + q.h / 2 < r.y + r.h))) ?? null;
}
/**
 * Versatz je Objekt, damit alle an derselben Kante oder Mitte ihres gemeinsamen Rahmens stehen. Beim Zentrieren bleibt
 * eine Unterlage liegen, auch wenn ihr Text übersteht.
 */
export function ausrichten(objekte: readonly Objekt[], wie: Ausrichtung): Ort[] {
  const einzeln = objekte.map((o) => rahmenVon([o]));
  const alle = (wie === 'mitteX' || wie === 'mitteY' ? unterlage(einzeln) : null) ?? rahmenVon(objekte);
  return einzeln.map((r) => {
    if (!alle || !r) return { x: 0, y: 0 };
    const [dx, dy] = [alle.b - r.b, alle.h - r.h];
    const [x, y] = [alle.x - r.x, alle.y - r.y];
    switch (wie) {
      case 'links': return { x, y: 0 };
      case 'mitteX': return { x: x + dx / 2, y: 0 };
      case 'rechts': return { x: x + dx, y: 0 };
      case 'oben': return { x: 0, y };
      case 'mitteY': return { x: 0, y: y + dy / 2 };
      case 'unten': return { x: 0, y: y + dy };
    }
  });
}

/** Versatz je Objekt, damit zwischen allen gleich viel Platz ist. Das erste und das letzte bleiben stehen. */
export function verteilen(objekte: readonly Objekt[], waagrecht: boolean): Ort[] {
  const lagen = objekte.map((o) => {
    const r = rahmenVon([o]);
    return r ? (waagrecht ? { von: r.x, mass: r.b } : { von: r.y, mass: r.h }) : { von: 0, mass: 0 };
  });
  const reihe = lagen.map((_, i) => i).sort((a, b) => lagen[a].von + lagen[a].mass / 2 - (lagen[b].von + lagen[b].mass / 2));
  const versatz: Ort[] = objekte.map(() => ({ x: 0, y: 0 }));
  if (reihe.length < 3) return versatz;
  const [erste, letzte] = [lagen[reihe[0]], lagen[reihe[reihe.length - 1]]];
  const luecke = (letzte.von + letzte.mass - erste.von - lagen.reduce((s, l) => s + l.mass, 0)) / (reihe.length - 1);
  let ort = erste.von;
  for (const i of reihe) {
    versatz[i] = waagrecht ? { x: ort - lagen[i].von, y: 0 } : { x: 0, y: ort - lagen[i].von };
    ort += lagen[i].mass + luecke;
  }
  return versatz;
}

/** Lage eines aufgezogenen Rahmens (`verwandeln.ts`) als Abbildung. Nur gleichmäßig, damit jede Form ihre Art behält. */
export function abbildungAus(r: Rahmen, l: Lage): Abbildung {
  const w = l.drehung / GRAD + (l.sx < 0 ? 180 : 0);
  return umPunkt({ x: r.x + r.b / 2, y: r.y + r.h / 2 }, { k: Math.abs(l.sx), w, s: l.sx * l.sy < 0 ? -1 : 1 }, l);
}

// ---------- Bemaßen mit einem Tipp ----------

export interface Messung {
  a: Ort;
  b: Ort;
  bezug: [Bezug, Bezug];
  durchmesser: boolean;
  /** 1 oder -1: die Seite, die vom Objekt weg zeigt. */
  seite: number;
}
/** Die Kante oder der Kreis an dieser Stelle, so wie ein Maß sie braucht. */
export function messungAn(objekte: readonly Objekt[], p: Ort, toleranz: number): Messung | null {
  let bester: (Messung & { d: number }) | null = null;
  for (const o of blaetter(objekte)) {
    const s = schluesselpunkte(o);
    const nehmen = (i: number, j: number, d: number, durchmesser: boolean): void => {
      if (d > toleranz + o.staerke / 2 || (bester && d >= bester.d)) return;
      const [a, b] = [s[i], s[j]];
      const r = rahmenVon([o]) as Rahmen;
      const m = { x: r.x + r.b / 2 - a.x, y: r.y + r.h / 2 - a.y };
      const lage = m.x * (b.y - a.y) - m.y * (b.x - a.x);
      // Bei einer einzelnen Linie steht das Maß darüber.
      const seite = Math.abs(lage) > 1e-3 * weit(a, b) ** 2 ? -Math.sign(lage) : b.x >= a.x ? 1 : -1;
      bester = { d, a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y }, bezug: [{ id: o.id, nr: i }, { id: o.id, nr: j }], durchmesser, seite };
    };
    if (o.art === 'ellipse') nehmen(2, 0, Math.abs(weit(o, p) - (o.rx + o.ry) / 2), true);
    else if (o.art === 'pfad' || o.art === 'rechteck' || o.art === 'vieleck') {
      const n = s.filter((x) => x.art === 'ende').length;
      const zu = o.art !== 'pfad' || o.zu;
      for (let i = 0; i < (zu ? n : n - 1); i++) nehmen(i, (i + 1) % n, weit(p, lot(p, s[i], s[(i + 1) % n])), false);
    }
  }
  return bester;
}
