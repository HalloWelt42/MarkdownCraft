/**
 * Striche und Formen als Daten zum Zeichnen (Stufe 5), so knapp, dass sie billig an den Worker gehen:
 * Füller, Marker und unbekannte Arten mit ihrem fertigen Umriss (`d`, beim Öffnen aus der Datei übernommen), der
 * Bleistift mit seinen Punkten (x, y, Druck, Höhenwinkel), aus denen der Zeichner die Abschnitte gleicher Deckung bildet,
 * eine Form mit dem Pfad, den der Zeichner nachzieht (und füllt).
 */
import { zahl } from '../../sprachen/format';
import { formPfad, formRahmen } from '../formen/geometrie';
import { MASS_SCHRIFT, massLage, massRahmen, massZentimeter } from '../formen/mass';
import { istOffen, type Form } from '../formen/modell';
import { pfadVon, umrissRahmen } from '../geometrie';
import { type Punkt, type Rahmen, type Strich, type StrichArt } from '../modell';

export interface StrichDaten {
  id: string;
  art: StrichArt;
  farbe: string;
  staerke: number;
  ohneDruck: boolean;
  /** Rahmen des gezeichneten Umrisses (`umrissRahmen`). */
  rahmen: Rahmen;
  /** Umriss als SVG-Pfad (Füller, Marker). */
  d?: string;
  /** Bleistift: je Punkt x, y, Druck, Höhenwinkel. */
  punkte?: Float32Array;
}

/** Eine Form zum Zeichnen: Umriss als SVG-Pfad, nachgezogen in der Stärke, bei `fuellung` blass gefüllt. */
export interface FormDaten {
  id: string;
  art: 'form';
  farbe: string;
  staerke: number;
  /** Rahmen samt halber Stärke (`formRahmen`). */
  rahmen: Rahmen;
  d: string;
  fuellung: boolean;
  /** Längenangabe einer Linie: Text, Ort der Mitte, Drehung in Grad, Schriftgröße (alles in Blattpixeln). */
  mass?: { text: string; x: number; y: number; winkel: number; groesse: number };
}

/** Längenangabe einer Linie zum Zeichnen ("5,2 cm" im Zahlformat der Sitzung). */
export function massDaten(f: Form): FormDaten['mass'] {
  if (!istOffen(f) || !f.mass) return undefined;
  const { ort, winkel } = massLage(f);
  return { text: `${zahl(massZentimeter(f), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} cm`, x: ort.x, y: ort.y, winkel, groesse: MASS_SCHRIFT };
}

/** Was eine Kachel zeichnet: Striche und Formen. */
export type ZeichenDaten = StrichDaten | FormDaten;

export function formDaten(f: Form): FormDaten {
  const mass = massDaten(f);
  const r = formRahmen(f);
  const rahmen = mass && istOffen(f) ? massRahmen(f, r) : r;
  return { id: f.id, art: 'form', farbe: f.farbe, staerke: f.staerke, rahmen, d: formPfad(f), fuellung: !istOffen(f) && f.fuellung, ...(mass ? { mass } : {}) };
}

export function strichDaten(s: Strich): StrichDaten {
  const basis = { id: s.id, art: s.werkzeug, farbe: s.farbe, staerke: s.staerke, ohneDruck: s.ohneDruck, rahmen: umrissRahmen(s) };
  if (s.werkzeug !== 'bleistift') return { ...basis, d: pfadVon(s) };
  const p = new Float32Array(s.punkte.length * 4);
  s.punkte.forEach((q, i) => p.set([q.x, q.y, q.druck, q.hoehe], i * 4));
  return { ...basis, punkte: p };
}

/** Punkte des Bleistifts zurück (Zeit und Azimut braucht das Zeichnen nicht). */
export function punkteAus(p: Float32Array): Punkt[] {
  const liste: Punkt[] = [];
  for (let i = 0; i + 3 < p.length; i += 4) liste.push({ x: p[i], y: p[i + 1], t: 0, druck: p[i + 2], azimut: 0, hoehe: p[i + 3] });
  return liste;
}

/** Was das Blatt zeigt: Striche und Formen; beide tragen verschiedene Kennungen (`s-...`, `f-...`). */
export type Zeichen = Strich | Form;

export function istForm(z: Zeichen): z is Form {
  return 'art' in z;
}

export function zeichenDaten(z: Zeichen): ZeichenDaten {
  return istForm(z) ? formDaten(z) : strichDaten(z);
}

/** Gezeichneter Rahmen (Kacheln erneuern danach). */
export function zeichenRahmen(z: Zeichen): Rahmen {
  return istForm(z) ? formRahmen(z) : umrissRahmen(z);
}
