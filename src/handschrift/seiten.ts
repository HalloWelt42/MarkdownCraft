/**
 * Seiten eines Blatts (docs/FORMAT.md, Abschnitt Handschrift): die eine Stelle, an der ein Blatt in Seiten
 * geteilt wird. Reine Regeln ohne Ablage und ohne DOM.
 *
 * Ein loses Blatt (auch eines Stapels) bleibt eine Datei, geteilt in Seiten gleicher Größe: so breit wie das Blatt und
 * `VORGABEN.blatt.seitenhoehe` hoch. Die Datei nennt keine Seitenzahl, sie ergibt sich aus der Höhe (aufgerundet). Ein
 * älteres Blatt, dessen Höhe kein Vielfaches ist, hat so beim Öffnen Seiten, ohne dass sich die Datei ändert; seine
 * letzte Seite reicht in der Ansicht über die Höhe der Datei hinaus. Eine Seite eines Hefts (`fest`) ist derselbe Fall
 * mit genau einer Seite in ihrer eigenen Größe.
 *
 * Eine Seite wächst nie von selbst: Schreiben ändert die Seitenzahl nicht, nur "+" (`befehlSeiteAnfuegen` in
 * `verlauf.ts`). Inhalt, der auf einer späteren Seite beginnt (von einem anderen Gerät, aus einem Import), lässt die
 * Seitenzahl so weit steigen, dass er zu sehen ist (`noetigeHoehe`).
 */
import { blattHoehe } from './buchseite';
import { formRahmen } from './formen/geometrie';
import type { Form } from './formen/modell';
import { halbeStrichbreite, neueKennung, rahmenVon, strichGestuft, type Blatt, type Punkt, type Rahmen, type Strich } from './modell';
import { VORGABEN } from './vorgaben';

/** Was die Seitenteilung vom Blatt braucht. */
export type Teilbar = Pick<Blatt, 'fest' | 'breite' | 'hoehe'>;

/** Höhe einer Seite in Blattpixeln: beim Heft die ganze Seite, sonst die Vorgabe. */
export function seitenHoehe(b: Pick<Blatt, 'fest' | 'hoehe'>): number {
  return b.fest ? b.hoehe : VORGABEN.blatt.seitenhoehe;
}

/** So viele Seiten passen höchstens in ein Blatt (Grenze der Höhe einer Datei). */
function hoechstensSeiten(b: Pick<Blatt, 'fest' | 'hoehe'>): number {
  return Math.max(1, Math.floor(VORGABEN.blatt.grenzen.hoehe.max / seitenHoehe(b)));
}

/** Anzahl der Seiten: die Höhe der Datei durch die Seitenhöhe, aufgerundet, mindestens eine. */
export function seitenZahl(b: Pick<Blatt, 'fest' | 'hoehe'>): number {
  if (b.fest) return 1;
  // Ein Rest unter einem Hundertstel Blattpixel (Rundung der Datei) zählt nicht als angebrochene Seite.
  return Math.max(1, Math.ceil(b.hoehe / seitenHoehe(b) - 1e-4));
}

/** Seite `i` (0 die erste), auf die vorhandenen Seiten begrenzt. */
export function seiteBegrenzt(b: Pick<Blatt, 'fest' | 'hoehe'>, i: number): number {
  return Math.min(seitenZahl(b) - 1, Math.max(0, Math.floor(Number.isFinite(i) ? i : 0)));
}

/** Rahmen der Seite `i` in Blattpixeln (begrenzt auf die vorhandenen Seiten). */
export function seitenRahmen(b: Teilbar, i: number): Rahmen {
  const h = seitenHoehe(b);
  const k = seiteBegrenzt(b, i);
  return { x0: 0, y0: k * h, x1: b.breite, y1: (k + 1) * h };
}

/** Höhe aller Seiten zusammen (die angezeigte Höhe, mindestens die der Datei). */
export function hoeheAllerSeiten(b: Pick<Blatt, 'fest' | 'hoehe'>): number {
  return b.fest ? b.hoehe : Math.max(b.hoehe, seitenZahl(b) * seitenHoehe(b));
}

/** Höhe eines Blatts mit `n` Seiten (für "+"), auf die Grenze der Datei begrenzt. */
export function hoeheMitSeiten(b: Pick<Blatt, 'fest' | 'hoehe'>, n: number): number {
  if (b.fest) return b.hoehe;
  return Math.min(hoechstensSeiten(b), Math.max(1, Math.floor(n))) * seitenHoehe(b);
}

/** Kann an das Blatt eine Seite angefügt werden ("+")? Nie bei einer Heftseite, nie über die Grenze der Datei. */
export function seiteAnfuegbar(b: Pick<Blatt, 'fest' | 'hoehe'>): boolean {
  return !b.fest && seitenZahl(b) < hoechstensSeiten(b);
}

/** Seite, auf der ein Rahmen beginnt (seine Oberkante). */
function seiteVon(r: Rahmen, h: number): number {
  return Math.floor(Math.max(0, r.y0) / h);
}

/**
 * Höhe, die das Blatt für Striche und Formen braucht. Reicht nichts unter die Höhe der Datei, bleibt sie. Sonst so viele
 * volle Seiten, dass jede Seite, auf der etwas beginnt, da ist: Auf der angebrochenen letzten Seite eines älteren Blatts
 * geschrieben, rundet die Höhe auf volle Seiten; ein Strich, der unten über die letzte Seite rutscht, fügt keine an.
 * Eine Seite eines Hefts behält ihre Höhe.
 */
export function noetigeHoehe(b: Pick<Blatt, 'fest' | 'hoehe' | 'buch'>, striche: readonly Strich[], formen: readonly Form[] = []): number {
  // Eine Buchseite ist so hoch wie die Seite, tiefer nur, wo ein Zettel unten hinausragt.
  if (b.buch) return blattHoehe(b.buch);
  if (b.fest) return b.hoehe;
  const h = seitenHoehe(b);
  let unten = 0;
  let seiten = 0;
  const pruefen = (r: Rahmen) => {
    if (r.y1 > unten) unten = r.y1;
    seiten = Math.max(seiten, seiteVon(r, h) + 1);
  };
  for (const s of striche) pruefen(rahmenVon(s));
  for (const f of formen) pruefen(formRahmen(f));
  if (unten <= b.hoehe) return b.hoehe;
  return Math.max(b.hoehe, hoeheMitSeiten(b, seiten));
}

/**
 * Breite, die das Blatt nach einer Änderung für Striche und Formen braucht. Eine Seite wird beim Schreiben nie breiter:
 * Ein neuer Strich endet am rechten Rand (`amRechtenRand`), eine Form bleibt beim Aufziehen auf der Seite. Nur was ganz
 * rechts neben dem Blatt beginnt (aus einer älteren Fassung, deren Blatt in die Breite wuchs, mit dem Kopf eines
 * schmaleren Stands), verbreitert es auf volle Hundert, damit es zu sehen bleibt. Eine Seite eines Hefts behält ihre
 * Breite. Beim Lesen gilt `breiteBeimLesen`.
 */
export function noetigeBreite(b: Pick<Blatt, 'fest' | 'breite'>, striche: readonly Strich[], formen: readonly Form[] = []): number {
  if (b.fest) return b.breite;
  let rechts = 0;
  const pruefen = (r: Rahmen) => {
    if (r.x0 > b.breite && r.x1 > rechts) rechts = r.x1;
  };
  for (const s of striche) pruefen(rahmenVon(s));
  for (const f of formen) pruefen(formRahmen(f));
  if (rechts <= b.breite) return b.breite;
  return Math.max(b.breite, Math.min(VORGABEN.blatt.grenzen.breite.max, Math.ceil(rechts / 100) * 100));
}

/**
 * Breite beim Lesen einer Datei, wie vor den Seiten (Entscheidung des Nutzers vom 12.12.2026, "alte breite Blätter
 * behalten ihre Breite"): Ragt etwas rechts über die Breite der Datei, wird das Blatt auf volle Hundert so breit, dass
 * es ganz zu sehen ist; die Datei ändert sich dabei nicht. MarkdownCraft selbst schreibt seit den Seiten nichts mehr über den
 * rechten Rand (`amRechtenRand`), so wird ein neues Blatt dadurch nie breiter. Eine Seite eines Hefts behält ihre Breite.
 */
export function breiteBeimLesen(b: Pick<Blatt, 'fest' | 'breite'>, striche: readonly Strich[], formen: readonly Form[] = []): number {
  if (b.fest) return b.breite;
  let rechts = 0;
  for (const s of striche) rechts = Math.max(rechts, rahmenVon(s).x1);
  for (const f of formen) rechts = Math.max(rechts, formRahmen(f).x1);
  // Rundungsreste der Datei an der Kante verbreitern nicht.
  if (rechts <= b.breite + RUNDUNGSREST) return b.breite;
  return Math.max(b.breite, Math.min(VORGABEN.blatt.grenzen.breite.max, Math.ceil(rechts / 100) * 100));
}

/** Kleinste Stufe der Datei (Punkte und Formen auf zwei Nachkommastellen, `format/werte.ts`). */
const RUNDUNGSREST = 0.01;

/** Punkt auf der Strecke von a nach b, wo sie die Senkrechte x = `rechts` kreuzt (alle Kanäle linear). */
function amRand(a: Punkt, b: Punkt, rechts: number): Punkt {
  const k = (rechts - a.x) / (b.x - a.x);
  const mitte = (u: number, v: number) => u + (v - u) * k;
  return { x: rechts, y: mitte(a.y, b.y), t: mitte(a.t, b.t), druck: mitte(a.druck, b.druck), azimut: mitte(a.azimut, b.azimut), hoehe: mitte(a.hoehe, b.hoehe) };
}

/**
 * Ein neuer Strich endet am rechten Rand der Seite (Entscheidung des Nutzers vom 12.12.2026, "Am Rand enden"): Was
 * rechts daneben auf dem Tisch liegt, ist ohnehin nicht zu sehen und fällt weg, an der Kante kommt ein Punkt dazu, so
 * weit innen, dass auch die Tinte an der Kante endet (sonst würde das Blatt beim nächsten Lesen breiter,
 * `breiteBeimLesen`). Läuft der Strich hinaus und wieder herein, werden es mehrere Striche; der erste behält die
 * Kennung. Liegt nichts rechts daneben, bleibt er, wie er ist; liegt nichts auf dieser Seite der Kante, bleibt nichts.
 */
export function amRechtenRand(s: Strich, seitenRand: number): Strich[] {
  // Auf die Stufe der Datei abgerundet, damit das Runden beim Speichern die Tinte nicht über die Kante schiebt.
  const rechts = Math.floor((seitenRand - halbeStrichbreite(s)) * 100) / 100;
  if (s.punkte.every((p) => p.x <= rechts)) return [s];
  const teile: Punkt[][] = [];
  let teil: Punkt[] = [];
  s.punkte.forEach((p, i) => {
    const vorher = s.punkte[i - 1];
    if (p.x <= rechts) {
      if (vorher && vorher.x > rechts) teil.push(amRand(vorher, p, rechts));
      teil.push(p);
    } else if (vorher && vorher.x <= rechts) {
      teil.push(amRand(vorher, p, rechts));
      teile.push(teil);
      teil = [];
    }
  });
  if (teil.length) teile.push(teil);
  return teile.filter((t) => t.length > 1).map((punkte, i) => {
    // Zeit ab dem ersten Punkt des Teils (das Aufsetzen ist 0), sein Beginn rückt entsprechend nach.
    const ab = punkte[0].t;
    return strichGestuft({ ...s, id: i === 0 ? s.id : neueKennung(), beginn: s.beginn + ab, punkte: punkte.map((p) => ({ ...p, t: Math.max(0, p.t - ab) })) });
  });
}

/** Berühren Striche oder Formen (ihr Rahmen) die Seite? */
export function aufSeite(r: Rahmen, seite: Rahmen): boolean {
  return r.x0 <= seite.x1 && seite.x0 <= r.x1 && r.y0 <= seite.y1 && seite.y0 <= r.y1;
}

/** Liegt ein Punkt auf der Seite (Rand eingeschlossen)? */
export function punktAufSeite(p: { x: number; y: number }, seite: Rahmen): boolean {
  return p.x >= seite.x0 && p.y >= seite.y0 && p.x <= seite.x1 && p.y <= seite.y1;
}
