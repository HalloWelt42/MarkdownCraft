/**
 * Tage des Notizkalenders: ein Tag ist ein Text `JJJJ-MM-TT` (ISO 8601), wie er in der Kalenderdatei steht.
 * So gibt es keine Zeitzonen und keine Uhrzeit, und Tage lassen sich als Text vergleichen und sortieren. Gerechnet wird
 * über die Tageszahl seit 1970 in UTC, damit die Umstellung auf Sommerzeit keinen Tag verschluckt.
 */

/** Tag als `JJJJ-MM-TT`. */
export type Tag = string;

const MUSTER = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_JE_TAG = 86_400_000;

/** Ist der Text ein gültiger Tag (auch kein 31. Februar)? */
export function istTag(w: unknown): w is Tag {
  if (typeof w !== 'string') return false;
  const m = MUSTER.exec(w);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

export function tagAus(jahr: number, monat: number, tag: number): Tag {
  const d = new Date(Date.UTC(jahr, monat - 1, tag));
  return d.toISOString().slice(0, 10);
}

/** Heutiger Tag in der Zeitzone des Geräts. */
export function heute(jetzt: Date = new Date()): Tag {
  return tagAus(jetzt.getFullYear(), jetzt.getMonth() + 1, jetzt.getDate());
}

export function teile(t: Tag): { jahr: number; monat: number; tag: number } {
  const [j, m, d] = t.split('-').map(Number);
  return { jahr: j, monat: m, tag: d };
}

function tageszahl(t: Tag): number {
  const { jahr, monat, tag } = teile(t);
  return Date.UTC(jahr, monat - 1, tag) / MS_JE_TAG;
}

function ausTageszahl(n: number): Tag {
  return new Date(n * MS_JE_TAG).toISOString().slice(0, 10);
}

export function plus(t: Tag, tage: number): Tag {
  return ausTageszahl(tageszahl(t) + tage);
}

/** Tage von `a` bis `b` (positiv, wenn `b` später liegt). */
export function abstand(a: Tag, b: Tag): number {
  return tageszahl(b) - tageszahl(a);
}

/** Wochentag: 0 Montag bis 6 Sonntag. */
export function wochentag(t: Tag): number {
  // 1970-01-01 war ein Donnerstag (3).
  return (((tageszahl(t) + 3) % 7) + 7) % 7;
}

export function montagDer(t: Tag): Tag {
  return plus(t, -wochentag(t));
}

/** Kalenderwoche nach ISO 8601 samt Wochenjahr (die Woche gehört zum Jahr ihres Donnerstags). */
export function kalenderwoche(t: Tag): { jahr: number; woche: number } {
  const donnerstag = plus(montagDer(t), 3);
  const jahr = teile(donnerstag).jahr;
  const erster = tagAus(jahr, 1, 1);
  return { jahr, woche: Math.floor(abstand(erster, donnerstag) / 7) + 1 };
}

export function tageImMonat(jahr: number, monat: number): number {
  return new Date(Date.UTC(jahr, monat, 0)).getUTCDate();
}

/** Monat als `JJJJ-MM`. */
export type Monat = string;

export function monatVon(t: Tag): Monat {
  return t.slice(0, 7);
}

export function monatPlus(m: Monat, n: number): Monat {
  const [j, mo] = m.split('-').map(Number);
  const gesamt = j * 12 + (mo - 1) + n;
  return `${Math.floor(gesamt / 12)}-${String((gesamt % 12) + 1).padStart(2, '0')}`;
}

export function ersterDes(m: Monat): Tag {
  return `${m}-01`;
}

/** Raster eines Monats wie im Kalender: Wochen von Montag bis Sonntag, mit den Tagen davor und danach. */
export function monatsRaster(m: Monat): Tag[][] {
  const [j, mo] = m.split('-').map(Number);
  let t = montagDer(ersterDes(m));
  const letzter = tagAus(j, mo, tageImMonat(j, mo));
  const wochen: Tag[][] = [];
  while (t <= letzter) {
    wochen.push(Array.from({ length: 7 }, (_, i) => plus(t, i)));
    t = plus(t, 7);
  }
  return wochen;
}

/** Uhrzeit `HH:MM` (24 Stunden). */
export function istUhrzeit(w: unknown): w is string {
  return typeof w === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(w);
}
