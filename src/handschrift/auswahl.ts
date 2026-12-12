/**
 * Lasso (Stufe 5): Auswahl von Strichen und Formen und was man mit ihr tut, als reine Funktionen
 * ohne DOM. Jede Änderung erzeugt neue Objekte (Befehle ersetzen, nichts wird verändert): Geänderte Striche und Formen
 * behalten ihre Kennung, den neuen Stand gibt ihnen der Befehl (`verlauf.ts`); Kopien bekommen neue
 * Kennungen und den Stand ihrer Entstehung (`alsKopie`). Zeit, Druck und Neigung der Rohpunkte bleiben, damit die Erkennung später dieselben Daten hat.
 */
import { verschoben as formVerschoben } from './formen/bearbeiten';
import { formImLasso, formRahmen } from './formen/geometrie';
import { formGeaendert, formNeu, type Form } from './formen/modell';
import { imLasso, polygonRahmen } from './geometrie';
import { neueKennung, rahmenVereint, rahmenVon, strichGestuft, type Blatt, type Rahmen, type Strich, type StrichArt } from './modell';
import { alsKopie } from './stand';
import { MARKER_FARBEN, TINTEN, VORGABEN } from './vorgaben';

/** Kennungen der Striche, von denen genug Punkte im Lasso liegen (`VORGABEN.lasso.anteil`), in Zeichenreihenfolge. */
export function imLassoGewaehlt(striche: readonly Strich[], polygon: ReadonlyArray<{ x: number; y: number }>, anteil: number = VORGABEN.lasso.anteil): string[] {
  if (polygon.length < 3) return [];
  const rahmen = polygonRahmen(polygon);
  return striche.filter((s) => imLasso(s, polygon, anteil, rahmen)).map((s) => s.id);
}

/** Kennungen der Formen, deren Umriss zu genug im Lasso liegt, in Zeichenreihenfolge. */
export function formenImLasso(formen: readonly Form[], polygon: ReadonlyArray<{ x: number; y: number }>, anteil: number = VORGABEN.lasso.anteil): string[] {
  if (polygon.length < 3) return [];
  const rahmen = polygonRahmen(polygon);
  return formen.filter((f) => formImLasso(f, polygon, anteil, rahmen)).map((f) => f.id);
}

/** Rahmen der gewählten Striche und Formen, oder null. */
export function auswahlRahmen(striche: readonly Strich[], formen: readonly Form[] = []): Rahmen | null {
  let r: Rahmen | null = null;
  for (const s of striche) r = rahmenVereint(r, rahmenVon(s));
  for (const f of formen) r = rahmenVereint(r, formRahmen(f));
  return r;
}

/** Derselbe Strich mit verschobenen Punkten (auf die Stufen des Formats gerundet), mit seiner Kennung. */
export function verschoben(s: Strich, dx: number, dy: number): Strich {
  return strichGestuft({ ...s, punkte: s.punkte.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) });
}

/** Paare alt/neu für das Verschieben um dx, dy. */
export function verschiebenPaare(striche: readonly Strich[], dx: number, dy: number): [Strich, Strich][] {
  return striche.map((s) => [s, verschoben(s, dx, dy)]);
}

/** Palette einer Art: Tinte für Füller und Bleistift, eigene Farben für den Marker. */
export function farbenFuer(art: StrichArt): readonly { id: string; name: string }[] {
  return art === 'marker' ? MARKER_FARBEN : TINTEN;
}

/** Stärken einer Art (Fein, Mittel, Breit). */
export function staerkenFuer(art: StrichArt): readonly { wert: number; name: string }[] {
  if (art === 'marker') return VORGABEN.marker.staerken;
  if (art === 'bleistift') return VORGABEN.bleistift.staerken;
  return VORGABEN.stift.staerken;
}

/**
 * Farbe ändern: Jeder Strich, dessen Palette die Farbe kennt, bekommt sie (eine Tintenfarbe ändert Füller und
 * Bleistift, eine Markerfarbe den Marker); die anderen bleiben, wie sie sind.
 */
export function umfaerbenPaare(striche: readonly Strich[], farbe: string): [Strich, Strich][] {
  return striche
    .filter((s) => s.farbe !== farbe && farbenFuer(s.werkzeug).some((f) => f.id === farbe))
    .map((s) => [s, { ...s, farbe }]);
}

/** Stärke ändern: je Strich die Stärke an Stelle `stufe` (0 Fein, 1 Mittel, 2 Breit) seiner Art. */
export function staerkePaare(striche: readonly Strich[], stufe: number): [Strich, Strich][] {
  const paare: [Strich, Strich][] = [];
  for (const s of striche) {
    const liste = staerkenFuer(s.werkzeug);
    const wert = liste[Math.max(0, Math.min(liste.length - 1, stufe))].wert;
    if (wert !== s.staerke) paare.push([s, { ...s, staerke: wert }]);
  }
  return paare;
}

/** Stelle der Stärke eines Strichs in seiner Art (die nächstliegende), für die Anzeige der Wahl. */
export function staerkeStufe(s: Strich): number {
  const liste = staerkenFuer(s.werkzeug);
  let beste = 0;
  for (const [i, x] of liste.entries()) if (Math.abs(x.wert - s.staerke) < Math.abs(liste[beste].wert - s.staerke)) beste = i;
  return beste;
}

/** Kopien mit neuen Kennungen und dem Stand ihrer Entstehung (Einfügen, Duplizieren), um dx, dy versetzt. */
export function kopien(striche: readonly Strich[], dx = 0, dy = 0): Strich[] {
  return striche.map((s) => alsKopie({ ...verschoben(s, dx, dy), id: neueKennung() }));
}

// ---------- Formen in der Auswahl ----------

/** Paare alt/neu für Formen, um dx, dy verschoben. */
export function formenVerschiebenPaare(formen: readonly Form[], dx: number, dy: number): [Form, Form][] {
  return formen.map((f) => [f, formGeaendert(formVerschoben(f, dx, dy))]);
}

/** Formen tragen die Farben der Tinte; eine Markerfarbe lässt sie, wie sie sind. */
export function formenUmfaerbenPaare(formen: readonly Form[], farbe: string): [Form, Form][] {
  if (!TINTEN.some((t) => t.id === farbe)) return [];
  return formen.filter((f) => f.farbe !== farbe).map((f) => [f, formGeaendert(f, { farbe })]);
}

/** Stärke der Formen an Stelle `stufe` der Stärken des Füllers. */
export function formenStaerkePaare(formen: readonly Form[], stufe: number): [Form, Form][] {
  const liste = VORGABEN.stift.staerken;
  const wert = liste[Math.max(0, Math.min(liste.length - 1, stufe))].wert;
  return formen.filter((f) => f.staerke !== wert).map((f) => [f, formGeaendert(f, { staerke: wert })]);
}

/** Stelle der Stärke einer Form unter den Stärken des Füllers (die nächstliegende). */
export function formStaerkeStufe(f: Form): number {
  const liste = VORGABEN.stift.staerken;
  let beste = 0;
  for (const [i, x] of liste.entries()) if (Math.abs(x.wert - f.staerke) < Math.abs(liste[beste].wert - f.staerke)) beste = i;
  return beste;
}

/** Kopien von Formen mit neuen Kennungen und dem Stand ihrer Entstehung (Einfügen, Duplizieren), um dx, dy versetzt. */
export function formKopien(formen: readonly Form[], dx = 0, dy = 0): Form[] {
  return formen.map((f) => alsKopie(formNeu(formVerschoben(f, dx, dy))));
}

/** Die gewählten Formen eines Blatts in Zeichenreihenfolge. */
export function gewaehlteFormen(b: Blatt, ids: ReadonlySet<string>): Form[] {
  return b.formen.filter((f) => ids.has(f.id));
}

export interface Sicht {
  /** Sichtbarer Teil des Blatts in Blattpixeln. */
  sichtbar: Rahmen;
  /** Offene Seite in Blattpixeln: Eingefügtes und Gezogenes bleibt auf ihr. */
  seite?: Rahmen;
}

function ganzDrin(r: Rahmen, in_: Rahmen): boolean {
  return r.x0 >= in_.x0 && r.y0 >= in_.y0 && r.x1 <= in_.x1 && r.y1 <= in_.y1;
}

function versetzt(r: Rahmen, dx: number, dy: number): Rahmen {
  return { x0: r.x0 + dx, y0: r.y0 + dy, x1: r.x1 + dx, y1: r.y1 + dy };
}

/**
 * Wohin eingefügte Striche kommen (Versatz dx, dy):
 * - Steht die Stelle, von der sie kamen, ganz in der Sicht: aus einem anderen Blatt genau dorthin (Seite für Seite
 *   gleich), im selben Blatt um `versatz` versetzt, damit das Original frei bleibt.
 * - Kamen sie von einer anderen Seite, an dieselbe Stelle der offenen Seite, wenn die gerade im Bild ist.
 * - Sonst in die Mitte der Sicht (bei einer großen Auswahl ab ihrer linken oberen Ecke).
 * Auf der offenen Seite bleiben sie, so weit es geht, ganz auf der Seite.
 */
export function einfuegeVersatz(rahmen: Rahmen, sicht: Sicht, gleichesBlatt: boolean, versatz: number = VORGABEN.lasso.versatz): { dx: number; dy: number } {
  let dx = gleichesBlatt ? versatz : 0;
  let dy = dx;
  const seite = sicht.seite;
  const seitenHoehe = seite ? seite.y1 - seite.y0 : 0;
  // Dieselbe Stelle auf der offenen Seite: um ganze Seiten verschoben.
  const umSeiten = seite && seitenHoehe > 0 ? seite.y0 - Math.floor(Math.max(0, rahmen.y0) / seitenHoehe) * seitenHoehe : 0;
  if (ganzDrin(rahmen, sicht.sichtbar)) {
    // wie oben
  } else if (umSeiten !== 0 && ganzDrin(versetzt(rahmen, 0, umSeiten), sicht.sichtbar)) {
    dx = 0;
    dy = umSeiten;
  } else {
    const s = sicht.sichtbar;
    dx = Math.max((s.x0 + s.x1) / 2 - (rahmen.x0 + rahmen.x1) / 2, s.x0 - rahmen.x0);
    dy = Math.max((s.y0 + s.y1) / 2 - (rahmen.y0 + rahmen.y1) / 2, s.y0 - rahmen.y0);
  }
  if (seite) ({ dx, dy } = aufSeiteGehalten(rahmen, dx, dy, seite, true));
  return { dx: Math.round(dx * 100) / 100, dy: Math.round(dy * 100) / 100 };
}

/**
 * Verschiebung, die eine Auswahl auf der offenen Seite hält (beim Ziehen über den Rand): Sie rückt nie weiter hinaus,
 * als sie schon ragt. Ragt sie über eine Seitengrenze (ein Strich zwischen zwei Seiten), springt sie beim Ziehen nicht
 * auf die Seite, sondern folgt dem Stift, solange sie nicht weiter hinausrückt; beim Loslassen bleibt sie, wo sie ist.
 * Ist sie größer als die Seite, bleibt die Verschiebung in dieser Richtung frei.
 * Mit `anfang` (Einfügen, Duplizieren einer Kopie) kommt sie dagegen ganz auf die Seite, so weit es geht, und beginnt
 * an ihr, wenn sie größer ist.
 */
export function aufSeiteGehalten(rahmen: Rahmen, dx: number, dy: number, seite: Rahmen | null, anfang = false): { dx: number; dy: number } {
  if (!seite) return { dx: Math.max(dx, -rahmen.x0), dy: Math.max(dy, -rahmen.y0) };
  const halten = (d: number, a0: number, a1: number, s0: number, s1: number) => {
    if (a1 - a0 > s1 - s0) return anfang ? s0 - a0 : d;
    if (anfang) return Math.min(Math.max(d, s0 - a0), s1 - a1);
    return Math.min(Math.max(d, Math.min(0, s0 - a0)), Math.max(0, s1 - a1));
  };
  return { dx: halten(dx, rahmen.x0, rahmen.x1, seite.x0, seite.x1), dy: halten(dy, rahmen.y0, rahmen.y1, seite.y0, seite.y1) };
}

/** Die gewählten Striche eines Blatts in Zeichenreihenfolge. */
export function gewaehlteStriche(b: Blatt, ids: ReadonlySet<string>): Strich[] {
  return b.striche.filter((s) => ids.has(s.id));
}
