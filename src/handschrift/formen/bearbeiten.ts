/**
 * Formen bearbeiten ohne DOM: aufziehen mit dem Werkzeug, Griffe der gewählten Form und was ein Zug an einem
 * Griff bewirkt, verschieben und das Nachführen nach dem Halten. Jede Funktion liefert eine neue Form (die alte bleibt);
 * die Kennung vergibt erst, wer die Änderung übernimmt.
 */
import { VORGABEN } from '../vorgaben';
import { abstand, lokal, streckeFangen, welt, winkelFangen } from './geometrie';
import { massGriffOrt, massLage, massTrifft, massVersatzAus } from './mass';
import { DREIECK_VORGABE, formKopie, istOffen, type Form, type FormArt, type FormUmriss, type GeschlosseneForm, type Ort } from './modell';

const F = VORGABEN.formen;

/** Form der Art `art` zwischen Startpunkt und Zeiger: Linie und Pfeil vom Anfang zum Ende, sonst von Ecke zu Ecke. */
export function aufziehen(art: FormArt, start: Ort, p: Ort): FormUmriss {
  if (art === 'linie' || art === 'pfeil') return { art, a: { ...start }, b: streckeFangen(start, p, F.ziehenFangGrad) };
  const kasten = { cx: (start.x + p.x) / 2, cy: (start.y + p.y) / 2, breite: Math.abs(p.x - start.x), hoehe: Math.abs(p.y - start.y), drehung: 0 };
  return art === 'dreieck' ? { art, kasten, fuellung: false, ecken: DREIECK_VORGABE.map((e) => ({ ...e })) } : { art, kasten, fuellung: false };
}

/** Groß genug, um sie zu behalten (ein kurzes Antippen erzeugt keine Form). */
export function sichtbar(f: FormUmriss | Form): boolean {
  if (istOffen(f)) return abstand(f.a, f.b) >= F.mindestGroesse;
  return Math.max(f.kasten.breite, f.kasten.hoehe) >= F.mindestGroesse;
}

export type GriffArt = 'a' | 'b' | 'ecke0' | 'ecke1' | 'ecke2' | 'ecke3' | 'drehen' | 'mass' | 'schieben';

export interface Griff {
  id: Exclude<GriffArt, 'schieben'>;
  p: Ort;
  /** Beim Drehgriff: Ansatz der Verbindungslinie am Rahmen. */
  von?: Ort;
}

/** Ecken im Uhrzeigersinn ab oben links, als Vorzeichen der halben Breite und Höhe. */
const ECKEN: readonly (readonly [number, number])[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

/** Griffe der gewählten Form; `zoom` hält den Drehgriff auf dem Schirm immer gleich weit über dem Rahmen. */
export function griffe(f: Form, zoom: number): Griff[] {
  // Die Längenangabe einer Linie hat einen eigenen Griff: Gezogen steht sie, wo man sie hinlegt.
  if (istOffen(f)) return [{ id: 'a', p: f.a }, { id: 'b', p: f.b }, ...(f.mass ? [{ id: 'mass' as const, p: massGriffOrt(f, (F.griffRadiusPx * 1.6) / zoom) }] : [])];
  const { breite: w, hoehe: h } = f.kasten;
  const liste: Griff[] = ECKEN.map(([sx, sy], i) => ({ id: `ecke${i}` as Griff['id'], p: welt(f.kasten, { x: (sx * w) / 2, y: (sy * h) / 2 }) }));
  liste.push({ id: 'drehen', p: welt(f.kasten, { x: 0, y: -h / 2 - F.drehAbstandPx / zoom }), von: welt(f.kasten, { x: 0, y: -h / 2 }) });
  return liste;
}

/** Nächster Griff innerhalb der Fangweite `fang` (Blattpixel), sonst "schieben", wenn p in der Form liegt, sonst null. */
export function griffAn(f: Form, p: Ort, zoom: number, fang: number, innen: (f: Form, p: Ort, fang: number) => boolean): GriffArt | null {
  let beste: GriffArt | null = null;
  let weite = Infinity;
  for (const g of griffe(f, zoom)) {
    const d = abstand(g.p, p);
    if (d <= fang && d < weite) {
      weite = d;
      beste = g.id;
    }
  }
  if (beste) return beste;
  // Wer genau auf die Linie tippt, verschiebt sie, auch wenn ihre Längenangabe dicht daneben steht.
  if (istOffen(f) && f.mass && innen(f, p, fang / 3)) return 'schieben';
  // Die ganze Längenangabe greift wie ihr Griff.
  if (istOffen(f) && f.mass && massTrifft(f, p, fang / 2)) return 'mass';
  return innen(f, p, fang) ? 'schieben' : null;
}

/** Um dx, dy verschoben. */
export function verschoben<T extends Form | FormUmriss>(f: T, dx: number, dy: number): T {
  if (istOffen(f)) return { ...f, a: { x: f.a.x + dx, y: f.a.y + dy }, b: { x: f.b.x + dx, y: f.b.y + dy } };
  const g = f as GeschlosseneForm;
  return { ...g, kasten: { ...g.kasten, cx: g.kasten.cx + dx, cy: g.kasten.cy + dy } } as T;
}

/** Neue Gestalt nach dem Zug an einem Griff: `basis` beim Aufsetzen, `start` Aufsetzpunkt, `p` der Zeiger. */
export function ziehen(basis: Form, griff: GriffArt, start: Ort, p: Ort): Form {
  const dx = p.x - start.x;
  const dy = p.y - start.y;
  if (griff === 'schieben') return verschoben(formKopie(basis), dx, dy);
  if (istOffen(basis)) {
    const f = formKopie(basis);
    if (griff === 'a') f.a = streckeFangen(basis.b, { x: basis.a.x + dx, y: basis.a.y + dy }, F.ziehenFangGrad);
    if (griff === 'b') f.b = streckeFangen(basis.a, { x: basis.b.x + dx, y: basis.b.y + dy }, F.ziehenFangGrad);
    if (griff === 'mass') {
      const { ort } = massLage(basis);
      f.massVersatz = { ...massVersatzAus(basis, { x: ort.x + dx, y: ort.y + dy }), hand: true };
    }
    return f;
  }
  const f = formKopie(basis);
  const k = basis.kasten;
  if (griff === 'drehen') {
    const w = (Math.atan2(p.y - k.cy, p.x - k.cx) * 180) / Math.PI + 90;
    f.kasten.drehung = winkelFangen(w, F.drehFangGrad);
    return f;
  }
  if (griff === 'a' || griff === 'b' || griff === 'mass') return f;
  const [sx, sy] = ECKEN[Number(griff.slice(4))];
  // Die Gegenecke bleibt stehen, die gezogene Ecke folgt dem Zeiger (im gedrehten Rahmen gerechnet).
  const gegen = { x: (-sx * k.breite) / 2, y: (-sy * k.hoehe) / 2 };
  const d = lokal({ ...k, cx: 0, cy: 0 }, { x: dx, y: dy });
  const q = { x: (sx * k.breite) / 2 + d.x, y: (sy * k.hoehe) / 2 + d.y };
  const mitte = welt(k, { x: (gegen.x + q.x) / 2, y: (gegen.y + q.y) / 2 });
  const min = F.mindestGroesse;
  f.kasten = { ...k, cx: mitte.x, cy: mitte.y, breite: Math.max(min, Math.abs(q.x - gegen.x)), hoehe: Math.max(min, Math.abs(q.y - gegen.y)) };
  // Über die Gegenecke hinaus gezogen: das Dreieck spiegeln, damit es der Hand folgt.
  if (basis.ecken) {
    const spiegelX = Math.sign(q.x - gegen.x) === sx ? 1 : -1;
    const spiegelY = Math.sign(q.y - gegen.y) === sy ? 1 : -1;
    f.ecken = basis.ecken.map((e) => ({ x: e.x * spiegelX, y: e.y * spiegelY }));
  }
  return f;
}

/** Nach dem Halten mit aufgesetztem Stift nachführen: Linie und Pfeil folgen mit dem Ende, andere Formen wachsen mit. */
export function nachfuehren(basis: Form, p0: Ort, p: Ort): Form {
  if (istOffen(basis)) {
    const o = formKopie(basis);
    o.b = streckeFangen(o.a, p);
    return o;
  }
  const f = formKopie(basis);
  const c = { x: basis.kasten.cx, y: basis.kasten.cy };
  const d0 = abstand(c, p0);
  if (d0 < 4) return f;
  const faktor = Math.max(0.2, Math.min(5, abstand(c, p) / d0));
  f.kasten = { ...f.kasten, breite: basis.kasten.breite * faktor, hoehe: basis.kasten.hoehe * faktor };
  return f;
}
