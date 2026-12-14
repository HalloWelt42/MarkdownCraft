/**
 * Längenangabe an einer Linie: Im Profil Mathematik und Geometrie bekommt ein Strich am Lineal seine
 * berechnete Länge dazugeschrieben, sehr dünn, damit sie die Zeichnung nicht stört. Hier steht nur die Rechnung:
 * Länge in Zentimetern des Blatts, Lage und Fläche der Angabe und das Ausweichen; Zahlformat und Zeichnen machen
 * `zeichnen/` und `vorschau.ts`.
 *
 * Ausweichen: Überdeckt die Angabe eine Linie, eine Form, einen Strich oder eine andere Angabe, rückt sie auf
 * den nächsten freien Platz (über und unter der Linie, entlang verschoben, weiter weg). Eine von Hand gesetzte Angabe
 * (`MassVersatz.hand`) bleibt, wo sie ist.
 */
import { MM } from '../papier/katalog';
import { rahmenTreffen, rahmenVon, type Rahmen, type Strich } from '../modell';
import { linienzuege, rahmenVonOrten } from './geometrie';
import { formGeaendert, formGestuft, istOffen, type Form, type MassVersatz, type OffeneForm, type Ort } from './modell';

/** Abstand der Grundlinie der Angabe von der Mitte der Linie (Blattpixel, zusätzlich zur halben Strichstärke). */
const ABSTAND = MM * 1.6;
/** Schriftgröße der Angabe (Blattpixel). */
export const MASS_SCHRIFT = MM * 2.8;
/** Anteile der Schriftgröße über und unter der Grundlinie, die die Schrift belegt. */
const OBEN = 0.8;
const UNTEN = 0.25;
/** Mittlere Breite eines Zeichens der Angabe als Anteil der Schriftgröße (zum Schätzen ihrer Breite). */
const ZEICHEN = 0.56;
/** Luft zwischen Linie und Schrift auf beiden Seiten: wie über der Linie beim Grundort. */
const LUECKE = ABSTAND - UNTEN * MASS_SCHRIFT;
/** Zeilen, die die Angabe beim Ausweichen weiter weg rückt, und Schritte entlang der Linie. */
const ZEILEN = 3;
const ENTLANG = [0, 0.65, -0.65, 1.3, -1.3];

type Lesbar = Pick<OffeneForm, 'a' | 'b' | 'staerke'> & { massVersatz?: MassVersatz };

/** Länge der Linie in Zentimetern, auf Zehntel gerundet (also auf Millimeter genau). */
export function massZentimeter(f: Pick<OffeneForm, 'a' | 'b'>): number {
  return Math.round(Math.hypot(f.b.x - f.a.x, f.b.y - f.a.y) / MM) / 10;
}

/** Richtung der Linie in Leserichtung (nie auf dem Kopf), Mitte und Länge. */
function achse(f: Pick<OffeneForm, 'a' | 'b'>): { dx: number; dy: number; mitte: Ort; laenge: number } {
  let dx = f.b.x - f.a.x;
  let dy = f.b.y - f.a.y;
  if (dx < 0 || (dx === 0 && dy < 0)) {
    dx = -dx;
    dy = -dy || 0;
  }
  const laenge = Math.hypot(dx, dy);
  const l = laenge || 1;
  return { dx: dx / l, dy: dy / l, mitte: { x: (f.a.x + f.b.x) / 2, y: (f.a.y + f.b.y) / 2 }, laenge };
}

/** Grundort der Angabe: mittig über der Linie. */
export function massGrund(staerke: number): MassVersatz {
  return { entlang: 0, quer: staerke / 2 + ABSTAND };
}

/** Ort im Blatt zu einer Lage entlang und quer zur Linie; quer zeigt nach oben der Leserichtung. */
function ortAus(f: Pick<OffeneForm, 'a' | 'b'>, entlang: number, quer: number): Ort {
  const { dx, dy, mitte } = achse(f);
  return { x: mitte.x + dx * entlang + dy * quer, y: mitte.y + dy * entlang - dx * quer };
}

/**
 * Wo und wie die Angabe steht: Mitte ihrer Grundlinie, entlang der Linie gedreht, nie auf dem Kopf (Winkel in Grad
 * zwischen -90 und 90). Ohne eigene Lage mittig über der Linie.
 */
export function massLage(f: Lesbar): { ort: Ort; winkel: number } {
  const v = f.massVersatz ?? massGrund(f.staerke);
  const { dx, dy } = achse(f);
  return { ort: ortAus(f, v.entlang, v.quer), winkel: (Math.atan2(dy, dx) * 180) / Math.PI };
}

/** Lage der Angabe zur Linie für einen Ort im Blatt (ihre Grundlinienmitte), etwa nach dem Ziehen von Hand. */
export function massVersatzAus(f: Pick<OffeneForm, 'a' | 'b'>, ort: Ort): MassVersatz {
  const { dx, dy, mitte } = achse(f);
  const x = ort.x - mitte.x;
  const y = ort.y - mitte.y;
  return { entlang: x * dx + y * dy, quer: x * dy - y * dx };
}

/** Geschätzte Breite der Angabe ("12,3 cm") in Blattpixeln. */
function massBreite(f: Pick<OffeneForm, 'a' | 'b'>): number {
  return (massZentimeter(f).toFixed(1).length + 3) * ZEICHEN * MASS_SCHRIFT;
}

/** Die vier Ecken der Fläche, die die Angabe belegt (gedrehtes Rechteck). */
export function massEcken(f: Lesbar): Ort[] {
  const v = f.massVersatz ?? massGrund(f.staerke);
  const halb = massBreite(f) / 2;
  const unten = v.quer - UNTEN * MASS_SCHRIFT;
  const oben = v.quer + OBEN * MASS_SCHRIFT;
  return [
    ortAus(f, v.entlang - halb, unten),
    ortAus(f, v.entlang + halb, unten),
    ortAus(f, v.entlang + halb, oben),
    ortAus(f, v.entlang - halb, oben),
  ];
}

/** Ort des Griffs der Angabe: rechts neben ihr in Leserichtung, `abstand` vom Ende der Schrift (Blattpixel). */
export function massGriffOrt(f: Lesbar, abstand: number): Ort {
  const e = massEcken(f);
  const { dx, dy } = achse(f);
  return { x: (e[1].x + e[2].x) / 2 + dx * abstand, y: (e[1].y + e[2].y) / 2 + dy * abstand };
}

/** Liegt p auf der Angabe (mit `toleranz` Rand)? */
export function massTrifft(f: Lesbar, p: Ort, toleranz: number): boolean {
  return vieleckeTreffen(massEcken(f), dickeStrecke(p, p, 2 * toleranz));
}

/** Rahmen, den Linie und Angabe zusammen belegen (für Kacheln und Auswahl). */
export function massRahmen(f: Lesbar, linie: Rahmen): Rahmen {
  const r = rahmenVonOrten(massEcken(f));
  return { x0: Math.min(linie.x0, r.x0), y0: Math.min(linie.y0, r.y0), x1: Math.max(linie.x1, r.x1), y1: Math.max(linie.y1, r.y1) };
}

// ---------- Ausweichen ----------

/** Was auf dem Blatt liegt und der Angabe im Weg sein kann. */
export interface MassUmgebung {
  formen: readonly Form[];
  striche: readonly Strich[];
}

/** Ein Hindernis: konvexes Vieleck (eine dicke Strecke oder die Fläche einer Angabe). */
type Vieleck = readonly Ort[];

/** Strecke von a nach b mit der Dicke `breite` als Rechteck. */
function dickeStrecke(a: Ort, b: Ort, breite: number): Vieleck {
  const l = Math.hypot(b.x - a.x, b.y - a.y);
  const h = breite / 2;
  if (l < 1e-9) return [{ x: a.x - h, y: a.y - h }, { x: a.x + h, y: a.y - h }, { x: a.x + h, y: a.y + h }, { x: a.x - h, y: a.y + h }];
  const nx = (-(b.y - a.y) / l) * h;
  const ny = ((b.x - a.x) / l) * h;
  const ux = ((b.x - a.x) / l) * h;
  const uy = ((b.y - a.y) / l) * h;
  return [
    { x: a.x - ux + nx, y: a.y - uy + ny },
    { x: b.x + ux + nx, y: b.y + uy + ny },
    { x: b.x + ux - nx, y: b.y + uy - ny },
    { x: a.x - ux - nx, y: a.y - uy - ny },
  ];
}

/** Liegen die Vielecke auf einer Achse getrennt? */
function getrenntAuf(achseX: number, achseY: number, a: Vieleck, b: Vieleck): boolean {
  let aMin = Infinity, aMax = -Infinity, bMin = Infinity, bMax = -Infinity;
  for (const p of a) {
    const w = p.x * achseX + p.y * achseY;
    aMin = Math.min(aMin, w);
    aMax = Math.max(aMax, w);
  }
  for (const p of b) {
    const w = p.x * achseX + p.y * achseY;
    bMin = Math.min(bMin, w);
    bMax = Math.max(bMax, w);
  }
  return aMax <= bMin || bMax <= aMin;
}

/** Überdecken sich zwei konvexe Vielecke (Trennachsen)? Bloße Berührung zählt nicht. */
export function vieleckeTreffen(a: Vieleck, b: Vieleck): boolean {
  for (const v of [a, b]) {
    for (let i = 0; i < v.length; i++) {
      const p = v[i];
      const q = v[(i + 1) % v.length];
      if (getrenntAuf(-(q.y - p.y), q.x - p.x, a, b)) return false;
    }
  }
  return true;
}

/** Hindernisse um einen Bereich: Linien und Umrisse der Formen, Striche, die Flächen anderer Angaben. */
function hindernisse(bereich: Rahmen, umgebung: MassUmgebung, ohne: string): Vieleck[] {
  const liste: Vieleck[] = [];
  for (const f of umgebung.formen) {
    if (f.id === ohne) continue;
    for (const zug of linienzuege(f)) {
      for (let i = 1; i < zug.length; i++) {
        const strecke = dickeStrecke(zug[i - 1], zug[i], f.staerke);
        if (rahmenTreffen(rahmenVonOrten(strecke), bereich)) liste.push(strecke);
      }
    }
    if (istOffen(f) && f.mass) {
      const ecken = massEcken(f);
      if (rahmenTreffen(rahmenVonOrten(ecken), bereich)) liste.push(ecken);
    }
  }
  for (const s of umgebung.striche) {
    if (!rahmenTreffen(rahmenVon(s), bereich)) continue;
    const p = s.punkte;
    if (p.length === 1) liste.push(dickeStrecke(p[0], p[0], s.staerke));
    for (let i = 1; i < p.length; i++) {
      const strecke = dickeStrecke(p[i - 1], p[i], s.staerke);
      if (rahmenTreffen(rahmenVonOrten(strecke), bereich)) liste.push(strecke);
    }
  }
  return liste;
}

/** Plätze zum Ausweichen der Reihe nach: erst nah an der Linie über und unter ihr, dann entlang, dann weiter weg. */
function plaetze(f: OffeneForm): MassVersatz[] {
  const breite = massBreite(f);
  const ueber = f.staerke / 2 + LUECKE + UNTEN * MASS_SCHRIFT;
  const unter = -(f.staerke / 2 + LUECKE + OBEN * MASS_SCHRIFT);
  const zeile = MASS_SCHRIFT * 1.2;
  const liste: MassVersatz[] = [];
  for (let z = 0; z < ZEILEN; z++) {
    for (const e of ENTLANG) {
      liste.push({ entlang: e * breite, quer: ueber + z * zeile });
      liste.push({ entlang: e * breite, quer: unter - z * zeile });
    }
  }
  return liste;
}

/** Überdeckt die Angabe bei dieser Lage etwas (die eigene Linie eingeschlossen)? */
function belegt(f: OffeneForm, versatz: MassVersatz, wege: readonly Vieleck[]): boolean {
  const ecken = massEcken({ ...f, massVersatz: versatz });
  if (vieleckeTreffen(ecken, dickeStrecke(f.a, f.b, f.staerke))) return true;
  return wege.some((w) => vieleckeTreffen(ecken, w));
}

/** Bereich, in dem eine Angabe beim Ausweichen liegen kann. */
function suchbereich(f: OffeneForm): Rahmen {
  const weit = massBreite(f) * (Math.max(...ENTLANG) + 0.5) + f.staerke + ABSTAND + MASS_SCHRIFT * (1.2 * ZEILEN + 1);
  const r = rahmenVonOrten([f.a, f.b]);
  return { x0: r.x0 - weit, y0: r.y0 - weit, x1: r.x1 + weit, y1: r.y1 + weit };
}

/** Steht die Angabe einer Linie frei (überdeckt nichts in der Umgebung)? */
export function massFrei(f: OffeneForm, umgebung: MassUmgebung): boolean {
  if (!f.mass) return true;
  return !belegt(f, f.massVersatz ?? massGrund(f.staerke), hindernisse(rahmenVonOrten(massEcken(f)), umgebung, f.id));
}

/**
 * Die Linie mit ihrer Angabe auf dem ersten freien Platz. Eine von Hand gesetzte Angabe bleibt; findet
 * sich kein freier Platz, steht sie am Grundort. Am Grundort fehlt `massVersatz`.
 */
export function massAusweichen(f: OffeneForm, umgebung: MassUmgebung): OffeneForm {
  if (!f.mass || f.massVersatz?.hand) return f;
  const wege = hindernisse(suchbereich(f), umgebung, f.id);
  const frei = plaetze(f).find((v) => !belegt(f, v, wege));
  const { massVersatz: _alt, ...ohne } = f;
  if (!frei) return ohne;
  const grund = massGrund(f.staerke);
  return Math.abs(frei.entlang - grund.entlang) < 1e-6 && Math.abs(frei.quer - grund.quer) < 1e-6 ? ohne : formGestuft({ ...ohne, massVersatz: frei });
}

/**
 * Nach einer neuen oder geänderten Form `neu`: die anderen Linien, deren Angabe sie jetzt überdeckt, mit ausgewichener
 * Angabe (Paare alt, neu). Angaben von Hand bleiben.
 */
export function massNachbarnAusweichen(neu: readonly Form[], umgebung: MassUmgebung): [OffeneForm, OffeneForm][] {
  const ids = new Set(neu.map((f) => f.id));
  const formen = [...umgebung.formen.filter((f) => !ids.has(f.id)), ...neu];
  const paare: [OffeneForm, OffeneForm][] = [];
  for (const f of umgebung.formen) {
    if (ids.has(f.id) || !istOffen(f) || !f.mass || f.massVersatz?.hand) continue;
    const welt = { formen: formen.map((g) => (g.id === f.id ? f : (paare.find(([a]) => a.id === g.id)?.[1] ?? g))), striche: umgebung.striche };
    if (massFrei(f, welt)) continue;
    const gewichen = massAusweichen(f, welt);
    if (JSON.stringify(gewichen.massVersatz ?? null) === JSON.stringify(f.massVersatz ?? null)) continue;
    // Als Änderung der Linie (neuer Stand), damit andere Geräte sie übernehmen.
    const { massVersatz: _alt, ...ohne } = f;
    paare.push([f, formGeaendert(ohne as OffeneForm, gewichen.massVersatz ? { massVersatz: gewichen.massVersatz } : {})]);
  }
  return paare;
}
