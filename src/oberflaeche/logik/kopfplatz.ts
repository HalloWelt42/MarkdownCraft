/**
 * Platz im Kopf in drei Stufen. Passen die Zusätze (Netz, Speicherzustand, Ansicht, Gliederung, in der Datei
 * auch "Speichern unter", "Im Ordner öffnen" und Darstellung) nicht neben die festen Teile und den Mindestplatz des
 * Pfads, ist der Kopf eng und die Zusätze wandern ins Seitenmenü. Reicht es auch dann nicht, wandert zusätzlich das Haus
 * ("Zur Startseite") ins Seitenmenü. Fehlt dem Pfad selbst dann noch sein Mindestplatz, steht im Kopf nur noch der
 * Titel der offenen Seite, ohne die übergeordneten Ebenen ("… >"). Entschieden wird nach gemessenen Breiten, nicht nach der Fensterbreite, damit es
 * bei jeder Schrift, Dichte und Sprache stimmt. Einzige Stelle für diese Regel, für alle Köpfe gleich.
 */

export const KOPFPLATZ = {
  /** So viel Platz behält der Pfad (bzw. Dateiname oder Titel) mindestens, bevor Teile ins Menü wandern. */
  pfadMinRem: 6,
} as const;

/**
 * `weit`: alles im Kopf; `eng`: die Zusätze im Seitenmenü; `enger`: auch das Haus im Seitenmenü; `engste`: dazu nur
 * noch der Titel im Pfad (übergeordnete Seiten über die Seitenleiste).
 */
export type KopfStufe = 'weit' | 'eng' | 'enger' | 'engste';

export interface KopfMasse {
  /** Innenbreite des Kopfs ohne Polster in px. */
  verfuegbar: number;
  /** Breiten der Teile, die immer im Kopf stehen (Leiste, Menü), ohne Pfad, Haus und Zusätze, in px. */
  feste: number[];
  /** Breite des Hauses in px, wenn es ins Menü wandern kann; sonst 0 (es zählt dann unter `feste`). */
  haus: number;
  /** Breite der Zusätze in px; 0, wenn es keine gibt. */
  zusatz: number;
  /** Abstand zwischen zwei Teilen in px. */
  abstand: number;
  /** Mindestplatz des Pfads in px. */
  pfadMin: number;
}

/** Welche wandernden Teile im Kopf stehen. */
interface ImKopf {
  haus: boolean;
  zusatz: boolean;
}

const ALLES: ImKopf = { haus: true, zusatz: true };

/** Platz, den der Kopf mit den genannten Teilen bräuchte, in px; ohne Angabe mit allen. */
export function kopfBedarf(m: KopfMasse, im: ImKopf = ALLES): number {
  const wandernd = [im.haus ? m.haus : 0, im.zusatz ? m.zusatz : 0].filter((b) => b > 0);
  const teile = m.feste.length + 1 + wandernd.length;
  return [...m.feste, ...wandernd].reduce((s, b) => s + b, 0) + m.pfadMin + m.abstand * (teile - 1);
}

/** Halbe Pixel aus dem Runden zählen nicht. */
function passt(m: KopfMasse, im: ImKopf): boolean {
  return kopfBedarf(m, im) <= m.verfuegbar + 0.5;
}

const NICHTS: ImKopf = { haus: false, zusatz: false };

/**
 * Stufe nach den Maßen: weit, solange dem Pfad mit allem sein Mindestplatz bleibt; enger, wenn er ihn selbst ohne die
 * Zusätze nicht hätte und das Haus wandern kann; engste, wenn er ihn auch ohne Haus nicht hat; sonst eng, sofern es
 * Zusätze gibt. Die Stufe hängt nur von Breiten ab, die sich mit der Stufe nicht ändern: Wandernde Teile werden auch
 * unsichtbar in voller Breite gemessen, und der Pfad zählt nur mit seinem Mindestplatz, nie mit seiner Breite.
 */
export function kopfStufe(m: KopfMasse): KopfStufe {
  if (passt(m, ALLES)) return 'weit';
  if (m.haus > 0 && !passt(m, { haus: true, zusatz: false })) return passt(m, NICHTS) ? 'enger' : 'engste';
  return m.zusatz > 0 ? 'eng' : 'weit';
}

/** Stand der Entscheidung zwischen zwei Messungen. */
export interface KopfStand {
  /** Kennzeichen des Rahmens: verfügbare Breite, feste Teile, Haus, Abstand, Mindestplatz. */
  rahmen: string;
  /** Größte Breite der Zusätze, seit der Rahmen so ist. */
  zusatz: number;
  stufe: KopfStufe;
}

/**
 * Nächster Stand nach einer Messung. Solange der Rahmen gleich bleibt, zählt die größte Breite der Zusätze: Der
 * Speicherzustand wechselt beim Schreiben zwischen Punkt und "Gespeichert 22:41"; ohne dieses Gedächtnis spränge der
 * Kopf mit jedem Speichern zwischen eng und weit. Ändert sich der Rahmen (Fenster, Schrift, Dichte, Leiste), gilt die
 * neue Messung.
 */
export function kopfStand(vorher: KopfStand | null, m: KopfMasse): KopfStand {
  const rund = (px: number) => Math.round(px * 2) / 2;
  const rahmen = [m.verfuegbar, ...m.feste, m.haus, m.abstand, m.pfadMin].map(rund).join('|');
  const zusatz = vorher && vorher.rahmen === rahmen ? Math.max(vorher.zusatz, m.zusatz) : m.zusatz;
  return { rahmen, zusatz, stufe: kopfStufe({ ...m, zusatz }) };
}
