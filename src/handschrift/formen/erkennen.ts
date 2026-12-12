/**
 * Begradigen: aus einem Freihandstrich die ideale Form, sonst null (der Strich bleibt, wie er ist). Schwellen
 * in `VORGABEN.formen`, Regeln wie im abgenommenen Entwurf Schreibseite 02:
 *
 * - Linie, wenn alle Punkte nah an der Verbindung von Anfang und Ende liegen (höchstens 7 % ihrer Länge).
 * - Sonst nur geschlossene Formen: Die Lücke zwischen Anfang und Ende misst höchstens 22 % der größeren Seite. Dann drei
 *   Ecken: Dreieck, vier Ecken: Rechteck, rund: Kreis (Achsen höchstens 14 % verschieden), sonst Ellipse.
 * - Fast waagrecht oder senkrecht (bis 6 Grad) wird genau, beim Dreieck werden fast gleiche Höhen gleich.
 * - Striche unter 24 Blattpixeln werden nie zur Form. Einen Pfeil gibt es nur über das Werkzeug.
 *
 * Gegen Fehlauslösung beim Halten mitten im Schreiben (Gegenprüfung mit echten Schriftproben und nachgebildeter
 * Schrift): Die Lücke gilt nur relativ, auch höchstens halb so weit wie die Form quer zu ihrer Längsachse misst (ein u, v
 * oder n mit schmaler Öffnung bleibt offen); eine geschlossene Form braucht eine Mindestdicke (schmale Schleifen und hin
 * und zurück gezogene Striche bleiben Striche); passen Vieleck und Ellipse, gilt die besser passende (eine runde Schleife
 * wird kein Rechteck). Ein flacher Rahmen um ein Wort bleibt ein Rechteck: Die Ecken seiner kurzen Seiten verschmelzen nicht.
 */
import { VORGABEN } from '../vorgaben';
import { abstand, abstandZuStrecke, GRAD, lokal, rahmenVonOrten, streckeFangen, welt, winkelFangen } from './geometrie';
import type { FormUmriss, Kasten, Ort } from './modell';

const E = VORGABEN.formen;

function laenge(punkte: readonly Ort[]): number {
  let l = 0;
  for (let i = 1; i < punkte.length; i++) l += abstand(punkte[i - 1], punkte[i]);
  return l;
}

/** n Punkte im gleichen Abstand entlang des Strichs. */
export function neuAbtasten(punkte: readonly Ort[], n: number): Ort[] {
  const l = laenge(punkte);
  if (!l || punkte.length < 2) return punkte.slice(0, 1).map((p) => ({ ...p }));
  const schritt = l / (n - 1);
  const neu: Ort[] = [{ ...punkte[0] }];
  let rest = schritt;
  let vorher = punkte[0];
  for (let i = 1; i < punkte.length; i++) {
    const p = punkte[i];
    let d = abstand(vorher, p);
    while (d >= rest && neu.length < n) {
      const t = rest / d;
      const q = { x: vorher.x + t * (p.x - vorher.x), y: vorher.y + t * (p.y - vorher.y) };
      neu.push(q);
      vorher = q;
      d = abstand(vorher, p);
      rest = schritt;
    }
    rest -= d;
    vorher = p;
  }
  while (neu.length < n) neu.push({ ...punkte[punkte.length - 1] });
  return neu;
}

/** Vereinfachen nach Ramer-Douglas-Peucker. */
function vereinfachen(punkte: readonly Ort[], eps: number): Ort[] {
  if (punkte.length < 3) return punkte.slice();
  const a = punkte[0];
  const b = punkte[punkte.length - 1];
  let max = 0;
  let stelle = 0;
  for (let i = 1; i < punkte.length - 1; i++) {
    const d = abstandZuStrecke(punkte[i], a, b);
    if (d > max) {
      max = d;
      stelle = i;
    }
  }
  if (max <= eps) return [a, b];
  const links = vereinfachen(punkte.slice(0, stelle + 1), eps);
  return links.slice(0, -1).concat(vereinfachen(punkte.slice(stelle), eps));
}

/**
 * Ecken eines geschlossenen Rings: vereinfachen, nahe Punkte zusammenlegen, fast gerade Knicke streichen. Zusammengelegt
 * wird höchstens bis zu einem Teil der Ausdehnung quer (`quer`): Sonst verschmölzen bei einem flachen Rahmen um ein Wort
 * die Ecken einer kurzen Seite, und aus dem Rechteck würde ein Dreieck.
 */
function ecken(ring: readonly Ort[], diagonale: number, quer: number): Ort[] {
  // Am weitesten entfernten Punkt teilen, damit die Vereinfachung den Ring nicht an einer Ecke zerschneidet.
  let fern = 0;
  let stelle = 0;
  for (let i = 0; i < ring.length; i++) {
    const d = abstand(ring[0], ring[i]);
    if (d > fern) {
      fern = d;
      stelle = i;
    }
  }
  const eps = 0.06 * diagonale;
  const teil = vereinfachen(ring.slice(0, stelle + 1), eps).slice(0, -1).concat(vereinfachen(ring.slice(stelle), eps).slice(0, -1));
  const nah = Math.min(0.12 * diagonale, 0.4 * quer);
  const liste: Ort[] = [];
  for (const p of teil) if (!liste.length || abstand(liste[liste.length - 1], p) > nah) liste.push(p);
  if (liste.length > 2 && abstand(liste[0], liste[liste.length - 1]) <= nah) liste.pop();
  let geaendert = true;
  while (geaendert && liste.length > 3) {
    geaendert = false;
    for (let i = 0; i < liste.length; i++) {
      const v = liste[(i - 1 + liste.length) % liste.length];
      const p = liste[i];
      const n = liste[(i + 1) % liste.length];
      let innen = Math.abs(Math.atan2(v.y - p.y, v.x - p.x) - Math.atan2(n.y - p.y, n.x - p.x));
      if (innen > Math.PI) innen = 2 * Math.PI - innen;
      if (innen > 150 * GRAD) {
        liste.splice(i, 1);
        geaendert = true;
        break;
      }
    }
  }
  return liste;
}

function fehlerZumVieleck(ring: readonly Ort[], vieleck: readonly Ort[]): number {
  let summe = 0;
  for (const p of ring) {
    let min = Infinity;
    for (let i = 0; i < vieleck.length; i++) min = Math.min(min, abstandZuStrecke(p, vieleck[i], vieleck[(i + 1) % vieleck.length]));
    summe += min;
  }
  return summe / ring.length;
}

interface Einpassung {
  kasten: Kasten;
  fehler: number;
}

/** Hauptachsen der Punkte: Schwerpunkt und Drehung der Längsachse (ein Rahmen ohne Maße). */
function hauptachsen(punkte: readonly Ort[]): Kasten {
  const n = punkte.length;
  let mx = 0;
  let my = 0;
  for (const p of punkte) {
    mx += p.x;
    my += p.y;
  }
  mx /= n;
  my /= n;
  let sxx = 0, syy = 0, sxy = 0;
  for (const p of punkte) {
    sxx += (p.x - mx) ** 2;
    syy += (p.y - my) ** 2;
    sxy += (p.x - mx) * (p.y - my);
  }
  return { cx: mx, cy: my, breite: 0, hoehe: 0, drehung: (0.5 * Math.atan2(2 * sxy, sxx - syy)) / GRAD };
}

/** Ausdehnung quer zur Längsachse (Blattpixel), unabhängig davon, wie der Strich auf dem Blatt liegt. */
function querAusdehnung(punkte: readonly Ort[]): number {
  const achsen = hauptachsen(punkte);
  const r = rahmenVonOrten(punkte.map((p) => lokal(achsen, p)));
  return Math.min(r.breite, r.hoehe);
}

/** Ellipse über die Hauptachsen der Punkte; Fehler ist die mittlere Abweichung vom Einheitskreis. */
function ellipseEinpassen(ring: readonly Ort[]): Einpassung {
  const n = ring.length;
  // Achsen aus dem Mittelwert, Mitte und Halbachsen aus der Ausdehnung längs der Achsen (die Hand zeichnet ungleich schnell).
  const hilf = hauptachsen(ring);
  const { drehung } = hilf;
  const r = rahmenVonOrten(ring.map((p) => lokal(hilf, p)));
  const rx = r.breite / 2 || 1;
  const ry = r.hoehe / 2 || 1;
  const mitte = welt(hilf, { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 });
  const kasten: Kasten = { cx: mitte.x, cy: mitte.y, breite: 2 * rx, hoehe: 2 * ry, drehung };
  let fehler = 0;
  for (const p of ring) {
    const q = lokal(kasten, p);
    fehler += Math.abs(Math.hypot(q.x / rx, q.y / ry) - 1);
  }
  return { kasten, fehler: fehler / n };
}

/** Mittlerer Abstand der Punkte zum Umriss der Ellipse (Blattpixel, längs des Strahls aus der Mitte), vergleichbar mit dem Vieleck. */
function abstandZurEllipse(ring: readonly Ort[], k: Kasten): number {
  const rx = k.breite / 2;
  const ry = k.hoehe / 2;
  let summe = 0;
  for (const p of ring) {
    const q = lokal(k, p);
    const d = Math.hypot(q.x, q.y);
    const rand = d ? (rx * ry) / Math.hypot((ry * q.x) / d, (rx * q.y) / d) : Math.min(rx, ry);
    summe += Math.abs(d - rand);
  }
  return summe / ring.length;
}

function ellipseAus({ kasten }: Einpassung): FormUmriss {
  let { breite, hoehe, drehung } = kasten;
  if (Math.abs(breite - hoehe) / Math.max(breite, hoehe) < E.kreisAnteil) {
    breite = hoehe = (breite + hoehe) / 2;
    drehung = 0;
  }
  const gefangen = winkelFangen(drehung);
  if (gefangen !== drehung) {
    // Vierteldrehung: Achsen tauschen, damit die Drehung 0 bleibt.
    if (Math.round(gefangen / 90) % 2 !== 0) [breite, hoehe] = [hoehe, breite];
    drehung = 0;
  }
  return { art: 'ellipse', kasten: { cx: kasten.cx, cy: kasten.cy, breite, hoehe, drehung }, fuellung: false };
}

/** Rechteck: mittlere Kantenrichtung (über den vierfachen Winkel), dann der Rahmen der Ecken in dieser Lage. */
function rechteckAus(vieleck: readonly Ort[]): FormUmriss {
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < 4; i++) {
    const p = vieleck[i];
    const q = vieleck[(i + 1) % 4];
    const w = Math.atan2(q.y - p.y, q.x - p.x);
    const l = abstand(p, q);
    sx += l * Math.cos(4 * w);
    sy += l * Math.sin(4 * w);
  }
  let drehung = winkelFangen(Math.atan2(sy, sx) / 4 / GRAD);
  if (Math.abs(drehung % 90) < 1e-9) drehung = 0;
  const hilf: Kasten = { cx: 0, cy: 0, breite: 0, hoehe: 0, drehung };
  const r = rahmenVonOrten(vieleck.map((p) => lokal(hilf, p)));
  const mitte = welt(hilf, { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 });
  return { art: 'rechteck', kasten: { cx: mitte.x, cy: mitte.y, breite: r.breite, hoehe: r.hoehe, drehung }, fuellung: false };
}

/** Dreieck: die drei Ecken; fast gleiche Höhen oder Lagen werden gleich (gerade Grundlinie, senkrechte Kante). */
function dreieckAus(vieleck: readonly Ort[]): FormUmriss {
  const r = rahmenVonOrten(vieleck);
  const p = vieleck.map((q) => ({ ...q }));
  for (let i = 0; i < 3; i++) {
    for (let j = i + 1; j < 3; j++) {
      if (Math.abs(p[i].y - p[j].y) < 0.1 * r.hoehe) p[i].y = p[j].y = (p[i].y + p[j].y) / 2;
      if (Math.abs(p[i].x - p[j].x) < 0.1 * r.breite) p[i].x = p[j].x = (p[i].x + p[j].x) / 2;
    }
  }
  const q = rahmenVonOrten(p);
  const kasten: Kasten = { cx: (q.x0 + q.x1) / 2, cy: (q.y0 + q.y1) / 2, breite: Math.max(1, q.breite), hoehe: Math.max(1, q.hoehe), drehung: 0 };
  return { art: 'dreieck', kasten, fuellung: false, ecken: p.map((e) => ({ x: (e.x - kasten.cx) / kasten.breite, y: (e.y - kasten.cy) / kasten.hoehe })) };
}

/** Aus einem Freihandstrich (Mittelpunkte in Blattpixeln) die ideale Form, sonst null. */
export function formErkennen(roh: readonly Ort[]): FormUmriss | null {
  const punkte = roh.map((p) => ({ x: p.x, y: p.y }));
  const l = laenge(punkte);
  if (punkte.length < 4 || l < E.mindestLaenge) return null;
  const a = punkte[0];
  const b = punkte[punkte.length - 1];
  const sehne = abstand(a, b);

  if (sehne > E.linieSehne * l) {
    let abweichung = 0;
    for (const p of punkte) abweichung = Math.max(abweichung, abstandZuStrecke(p, a, b));
    if (abweichung <= Math.max(4, E.linieAbweichung * sehne)) return { art: 'linie', a: { ...a }, b: streckeFangen(a, b) };
  }

  const r = rahmenVonOrten(punkte);
  const seite = Math.max(r.breite, r.hoehe);
  if (seite < E.mindestLaenge || sehne > E.geschlossenAnteil * seite) return null;
  const quer = querAusdehnung(punkte);
  if (quer < E.mindestDicke || sehne > E.geschlossenQuer * quer) return null;

  // Über den Anfang hinaus gezogen: am Punkt des letzten Drittels abschneiden, der dem Anfang am nächsten liegt.
  let schluss = punkte.length - 1;
  let nah = Infinity;
  for (let i = Math.floor(punkte.length * 0.66); i < punkte.length; i++) {
    const d = abstand(punkte[i], a);
    if (d < nah) {
      nah = d;
      schluss = i;
    }
  }
  const ring = neuAbtasten([...punkte.slice(0, schluss + 1), a], E.ringPunkte);
  const diagonale = Math.hypot(r.breite, r.hoehe);
  const vieleck = ecken(ring, diagonale, quer);
  const vieleckAbstand = vieleck.length >= 3 ? fehlerZumVieleck(ring, vieleck) : Infinity;
  const vieleckPasst = (vieleck.length === 3 || vieleck.length === 4) && vieleckAbstand / diagonale < E.eckenFehler;
  const ellipse = ellipseEinpassen(ring);
  const ellipsePasst = ellipse.fehler < E.ellipseFehler;
  // Passen beide, gilt die besser passende: Eine runde Schleife hat auch drei oder vier Ecken, liegt aber näher an der Ellipse.
  if (vieleckPasst && (!ellipsePasst || vieleckAbstand <= abstandZurEllipse(ring, ellipse.kasten))) {
    return vieleck.length === 4 ? rechteckAus(vieleck) : dreieckAus(vieleck);
  }
  return ellipsePasst ? ellipseAus(ellipse) : null;
}
