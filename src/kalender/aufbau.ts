/**
 * Aufbau einer Doppelseite des Notizkalenders in Blattpixeln: zwei Seiten A5 hoch nebeneinander
 * (`SEITE` breit), mit Kopf, Feldern für Tage und Notizen und den Rastern für Monat, Jahr und Gewohnheiten. Aus diesem
 * Aufbau zeichnet `bild.ts` das Papier, und die Ansicht legt die getippten Einträge in die Felder (`Feld.eintraege`).
 * Rein und ohne Texte: Namen kommen über `Worte` von außen.
 */
import { seitenMass } from '../handschrift/heft';
import { kalenderwoche, monatPlus, monatsRaster, plus, tageImMonat, teile, type Monat, type Tag } from './datum';
import { monateVon, type KalenderAngaben } from './angaben';
import type { Doppelseite } from './seiten';

/** Eine Seite A5 hoch in den Pixeln der Hefte; die Doppelseite ist doppelt so breit. */
export const SEITE = seitenMass('a5', 'hoch');
export const DOPPELSEITE = { breite: SEITE.breite * 2, hoehe: SEITE.hoehe };

// Maße nach dem Entwurf Kalender 01 (dort 15 px Schrift auf 528 px Seitenbreite, hier 800 Blattpixel): Rand 4 % der
// Doppelseite, Kopf 5,6 em hoch mit Linie, darunter 2 % Abstand bis zum ersten Feld.
const RAND = { aussen: 64, innen: 64, oben: 67, unten: 54 };
/** Höhe des Seitenkopfs bis zu seiner Linie (Blattpixel). */
export const KOPF_HOEHE = 127;
const KOPF = KOPF_HOEHE + 32;
const ZEILE = 38;
const FELD_KOPF = 44;
/** Höhe einer Zeile getippter Einträge (Blattpixel). */
/** Rechts im Kopf eines Tagesfelds frei für die Taste "Eintrag" der Oberfläche; der Feiertagsname steht davor. */
export const TAG_KNOPF = 44;

export const EINTRAG_ZEILE = 34;

export interface Rechteck { x: number; y: number; b: number; h: number }

/** Feld für einen Tag oder eine Fläche zum Schreiben. */
export interface Feld extends Rechteck {
  art: 'tag' | 'notizen' | 'rueckblick' | 'ziele' | 'zelle';
  tag?: Tag;
  /** Linien zum Schreiben ab dieser Höhe (Blattpixel), im Abstand `ZEILE`. */
  linienAb?: number;
  /** Platz für getippte Einträge (Chips); fehlt bei Flächen ohne Einträge. */
  eintraege?: Rechteck;
  /** Tag außerhalb des Monats (Raster des Monats): leise. */
  fremd?: boolean;
}

/** Kleiner Monat (Jahresübersicht, Kopf der Wochenseite). */
export interface MiniMonat extends Rechteck {
  monat: Monat;
  /** Kantenlänge einer Zelle (eine Spalte für die Kalenderwoche, sieben für die Tage). */
  zelle: number;
  /** Wochen mit Kalenderwoche und Tagen (Tage außerhalb des Monats leer). */
  wochen: { kw: number; tage: (Tag | null)[] }[];
  /** Name über dem Monat zeigen. */
  mitName: boolean;
  /** Höhe einer Zeile (sonst `zelle`) und Höhe der Zeile mit dem Namen. */
  zeile: number;
  nameH: number;
  /** Schriftgröße der Zahlen (Blattpixel). */
  schrift: number;
}

export interface Kopf { x: number; y: number; b: number; titel: KopfText; unter?: KopfText }

/** Text im Kopf, als Bausteine: die Zeichnung setzt sie mit den Worten zusammen. */
export type KopfText =
  | { art: 'monatJahr'; monat: Monat }
  | { art: 'monat'; monat: Monat }
  | { art: 'woche'; kw: number }
  | { art: 'jahr'; text: string }
  | { art: 'tag'; tag: Tag }
  | { art: 'monate'; von: Monat; bis: Monat; unterstrichen: boolean }
  | { art: 'wort'; wort: 'notizen' | 'ziele' | 'gewohnheiten' | 'rueckblickMonat' | 'tippenOeffnet' };

export interface Gewohnheiten extends Rechteck { monat: Monat; tage: number; zeilen: number; namenBreite: number }

export interface Seitenaufbau {
  /** Linke Kante der Seite im Blatt (0 oder `SEITE.breite`). */
  x0: number;
  seite: 'links' | 'rechts';
  nummer: number;
  kopf?: Kopf;
  /** Kleiner Monat oben rechts im Kopf. */
  kopfMonat?: MiniMonat;
  felder: Feld[];
  /** Raster des Monats: Kopfzeile der Wochentage und Spalte der Kalenderwochen. */
  monatsRaster?: { x: number; y: number; spalte: number; kopfH: number; kwB: number; wochen: { kw: number; y: number; h: number }[] };
  minimonate: MiniMonat[];
  gewohnheiten?: Gewohnheiten;
  /** Ganze Seite gemustert (Notizen). */
  muster?: { art: KalenderAngaben['notizpapier']; flaeche: Rechteck };
  /** Listen auf der Seite (Monat rechts): Feiertage und Geburtstage des Monats. */
  listen?: { art: 'geburtstage' | 'feiertage'; monat: Monat; flaeche: Rechteck }[];
}

export interface Doppelseitenaufbau { links: Seitenaufbau; rechts: Seitenaufbau }

function inhalt(seite: 'links' | 'rechts'): { x: number; b: number; y: number; h: number; x0: number } {
  const x0 = seite === 'links' ? 0 : SEITE.breite;
  const links = seite === 'links' ? RAND.aussen : RAND.innen;
  const rechts = seite === 'links' ? RAND.innen : RAND.aussen;
  return { x0, x: x0 + links, b: SEITE.breite - links - rechts, y: RAND.oben, h: SEITE.hoehe - RAND.oben - RAND.unten };
}

function leer(seite: 'links' | 'rechts', nummer: number): Seitenaufbau {
  return { x0: inhalt(seite).x0, seite, nummer, felder: [], minimonate: [] };
}

/** Felder untereinander mit gleicher Höhe. */
function stapel(x: number, y: number, b: number, h: number, n: number): Rechteck[] {
  const fh = h / n;
  return Array.from({ length: n }, (_, i) => ({ x, y: y + i * fh, b, h: fh }));
}

function tagFeld(r: Rechteck, tag: Tag): Feld {
  return { ...r, art: 'tag', tag, eintraege: { x: r.x, y: r.y + FELD_KOPF, b: r.b, h: EINTRAG_ZEILE }, linienAb: r.y + FELD_KOPF + EINTRAG_ZEILE + 5 };
}

/**
 * Kleiner Monat in der Breite `b`, höchstens `hoechstens` hoch (für sechs Wochen gerechnet, damit alle gleich groß sind);
 * `rechts`: an der rechten Kante von `x + b` ausgerichtet (Kopf der Seite).
 */
export function miniMonat(m: Monat, x: number, y: number, b: number, mitName: boolean, o: { hoechstens?: number; rechts?: boolean; zeile?: number; schrift?: number; nameH?: number } = {}): MiniMonat {
  const raster = monatsRaster(m);
  // Nur Wochen mit Tagen des Monats (wie im Entwurf); die Zelle ist für sechs Wochen gerechnet, damit alle gleich groß sind.
  const wochen = raster.map((w) => ({ kw: kalenderwoche(w[0]).woche, tage: w.map((t) => (t.slice(0, 7) === m ? t : null)) })).filter((w) => w.tage.some(Boolean));
  const zeilen = (mitName ? 1.5 : 0) + 7;
  const zelle = Math.min(b / 8, (o.hoechstens ?? Infinity) / zeilen);
  const zeile = o.zeile ?? zelle;
  const nameH = mitName ? (o.nameH ?? 1.5 * zelle) : 0;
  return { monat: m, x: o.rechts ? x + b - 8 * zelle : x, y, b: 8 * zelle, h: nameH + (1 + wochen.length) * zeile, zelle, zeile, nameH, schrift: o.schrift ?? zeile * 0.66, wochen, mitName };
}

/** Kleiner Monat im Seitenkopf: rechts, unten auf der Linie des Kopfs (wie im Entwurf), so hoch wie seine Wochen. */
function kopfMonat(m: Monat, c: { x: number; y: number; b: number }, mitName: boolean): MiniMonat {
  const mm = miniMonat(m, c.x + c.b - 160, c.y, 160, mitName, { hoechstens: KOPF_HOEHE - 6, rechts: true });
  return { ...mm, y: c.y + KOPF_HOEHE - 4 - mm.h };
}

function woche(d: Doppelseite, k: Pick<KalenderAngaben, 'rueckblick'>): Doppelseitenaufbau {
  const mo = d.tag!;
  const kw = kalenderwoche(mo).woche;
  const l = inhalt('links');
  const r = inhalt('rechts');
  const links = leer('links', d.seiten[0]);
  const rechts = leer('rechts', d.seiten[1]);
  links.kopf = { x: l.x, y: l.y, b: l.b, titel: { art: 'monatJahr', monat: d.monat! }, unter: { art: 'woche', kw } };
  rechts.kopf = { x: r.x, y: r.y, b: r.b, titel: { art: 'monat', monat: d.monat! } };
  rechts.kopfMonat = kopfMonat(d.monat!, r, false);
  const fl = stapel(l.x, l.y + KOPF, l.b, l.h - KOPF, 4);
  links.felder = [0, 1, 2].map((i) => tagFeld(fl[i], plus(mo, i)));
  links.felder.push({ ...fl[3], art: 'notizen', linienAb: fl[3].y + FELD_KOPF + 5 });
  const fr = stapel(r.x, r.y + KOPF, r.b, r.h - KOPF, 4);
  rechts.felder = [3, 4, 5, 6].map((i) => tagFeld(fr[i - 3], plus(mo, i)));
  if (k.rueckblick) {
    // Der Sonntag teilt sich: oben der Tag, unten der Wochenrückblick.
    const so = rechts.felder[3];
    const halb = Math.round(so.h / 2);
    rechts.felder[3] = { ...so, h: halb };
    rechts.felder.push({ x: so.x, y: so.y + halb, b: so.b, h: so.h - halb, art: 'rueckblick', linienAb: so.y + halb + FELD_KOPF + ZEILE - 14 });
  }
  return { links, rechts };
}

function tage(d: Doppelseite): Doppelseitenaufbau {
  const seite = (s: 'links' | 'rechts', tag: Tag, nummer: number): Seitenaufbau => {
    const c = inhalt(s);
    const a = leer(s, nummer);
    a.kopf = { x: c.x, y: c.y, b: c.b, titel: { art: 'tag', tag }, unter: { art: 'woche', kw: kalenderwoche(tag).woche } };
    a.felder = [{ ...tagFeld({ x: c.x, y: c.y + KOPF - FELD_KOPF, b: c.b, h: c.h - KOPF + FELD_KOPF }, tag) }];
    return a;
  };
  return { links: seite('links', d.tag!, d.seiten[0]), rechts: seite('rechts', plus(d.tag!, 1), d.seiten[1]) };
}

function monat(d: Doppelseite, k: Pick<KalenderAngaben, 'jahr' | 'beginn'>): Doppelseitenaufbau {
  const m = d.monat!;
  const l = inhalt('links');
  const r = inhalt('rechts');
  const links = leer('links', d.seiten[0]);
  const rechts = leer('rechts', d.seiten[1]);
  links.kopf = { x: l.x, y: l.y, b: l.b, titel: { art: 'monatJahr', monat: m }, unter: { art: 'wort', wort: 'tippenOeffnet' } };
  // Immer sechs Wochen wie im Entwurf: Tage des Folgemonats füllen leise auf.
  const raster = monatsRaster(m);
  while (raster.length < 6) {
    const letzte = raster[raster.length - 1];
    raster.push(letzte.map((t) => plus(t, 7)));
  }
  const kwB = 34;
  const kopfH = 30;
  const spalte = (l.b - kwB) / 7;
  const y0 = l.y + KOPF;
  const zh = (l.h - KOPF - kopfH) / 6;
  links.monatsRaster = { x: l.x, y: y0, spalte, kopfH, kwB, wochen: raster.map((w, i) => ({ kw: kalenderwoche(w[0]).woche, y: y0 + kopfH + i * zh, h: zh })) };
  raster.forEach((w, i) => w.forEach((t, j) => {
    const x = l.x + kwB + j * spalte;
    const y = y0 + kopfH + i * zh;
    links.felder.push({ x, y, b: spalte, h: zh, art: 'zelle', tag: t, fremd: t.slice(0, 7) !== m, eintraege: { x: x + 2, y: y + 44, b: spalte - 4, h: zh - 46 } });
  }));
  // Rechts: Ziele und Notizen, darunter Geburtstage und Feiertage des Monats; oben der nächste Monat.
  const monate = monateVon(k);
  // Der Folgemonat steht oben rechts, auch über das Ende des Kalenders hinaus (wie im gekauften Kalender).
  const naechster = monate[monate.indexOf(m) + 1] ?? monatPlus(m, 1);
  rechts.kopf = { x: r.x, y: r.y, b: r.b, titel: { art: 'wort', wort: 'ziele' } };
  if (naechster) rechts.kopfMonat = kopfMonat(naechster, r, true);
  const zielH = Math.round((r.h - KOPF) * 0.58);
  rechts.felder = [{ x: r.x, y: r.y + KOPF, b: r.b, h: zielH, art: 'ziele', linienAb: r.y + KOPF + 17 }];
  const rest = r.y + KOPF + zielH + 16;
  const listeH = (r.y + r.h - rest) / 2;
  rechts.listen = [
    { art: 'geburtstage', monat: m, flaeche: { x: r.x, y: rest, b: r.b, h: listeH } },
    { art: 'feiertage', monat: m, flaeche: { x: r.x, y: rest + listeH, b: r.b, h: listeH } },
  ];
  return { links, rechts };
}

function gewohnheiten(d: Doppelseite): Doppelseitenaufbau {
  const m = d.monat!;
  const l = inhalt('links');
  const r = inhalt('rechts');
  const links = leer('links', d.seiten[0]);
  const rechts = leer('rechts', d.seiten[1]);
  links.kopf = { x: l.x, y: l.y, b: l.b, titel: { art: 'wort', wort: 'gewohnheiten' }, unter: { art: 'monatJahr', monat: m } };
  const { jahr, monat: mo } = teile(`${m}-01`);
  const n = tageImMonat(jahr, mo);
  const namenBreite = 168;
  links.gewohnheiten = { x: l.x, y: l.y + KOPF, b: l.b, h: l.h - KOPF, monat: m, tage: n, zeilen: Math.floor((l.h - KOPF - 30) / 44), namenBreite };
  rechts.kopf = { x: r.x, y: r.y, b: r.b, titel: { art: 'wort', wort: 'rueckblickMonat' }, unter: { art: 'monatJahr', monat: m } };
  rechts.felder = [{ x: r.x, y: r.y + KOPF, b: r.b, h: r.h - KOPF, art: 'ziele', linienAb: r.y + KOPF + ZEILE }];
  return { links, rechts };
}

function jahr(d: Doppelseite, k: Pick<KalenderAngaben, 'jahr' | 'beginn'>, name: string): Doppelseitenaufbau {
  const monate = monateVon(k);
  const seite = (s: 'links' | 'rechts', teil: Monat[], nummer: number): Seitenaufbau => {
    const c = inhalt(s);
    const a = leer(s, nummer);
    a.kopf = { x: c.x, y: c.y, b: c.b, titel: { art: 'jahr', text: name } };
    if (teil.length) a.kopf.unter = { art: 'monate', von: teil[0], bis: teil[teil.length - 1], unterstrichen: s === 'rechts' };
    // Wie im Entwurf: zwei Spalten mit 7 % Abstand, je Monat Name, Kopfzeile und Wochen in kleiner Schrift.
    const abstand = c.b * 0.07;
    const sb = (c.b - abstand) / 2;
    const zh = (c.h - KOPF) / 3;
    a.minimonate = teil.map((m, i) => miniMonat(m, c.x + (i % 2) * (sb + abstand), c.y + KOPF + Math.floor(i / 2) * zh, sb, true, { zeile: 26, schrift: 15, nameH: 36 }));
    return a;
  };
  return { links: seite('links', monate.slice(0, 6), d.seiten[0]), rechts: seite('rechts', monate.slice(6), d.seiten[1]) };
}

function notizen(d: Doppelseite, k: Pick<KalenderAngaben, 'notizpapier'>): Doppelseitenaufbau {
  const seite = (s: 'links' | 'rechts', nummer: number): Seitenaufbau => {
    const c = inhalt(s);
    const a = leer(s, nummer);
    a.muster = { art: k.notizpapier, flaeche: { x: c.x, y: c.y, b: c.b, h: c.h } };
    return a;
  };
  return { links: seite('links', d.seiten[0]), rechts: seite('rechts', d.seiten[1]) };
}

/** Aufbau einer Doppelseite. `name`: der Name des Kalenders ("2027"), für die Jahresübersicht. */
export function doppelseitenAufbau(d: Doppelseite, k: KalenderAngaben, name: string): Doppelseitenaufbau {
  switch (d.art) {
    case 'woche': return woche(d, k);
    case 'tage': return tage(d);
    case 'monat': return monat(d, k);
    case 'gewohnheiten': return gewohnheiten(d);
    case 'jahr': return jahr(d, k, name);
    case 'notizen': return notizen(d, k);
  }
}

/** Zellen der Tage eines kleinen Monats (Blattpixel); dieselbe Rechnung zeichnet `bild.ts`. */
export function miniTage(m: MiniMonat): { tag: Tag; x: number; y: number; b: number; h: number }[] {
  const z = m.zelle;
  const y0 = m.y + m.nameH;
  const aus: { tag: Tag; x: number; y: number; b: number; h: number }[] = [];
  m.wochen.forEach((w, r) => w.tage.forEach((t, i) => {
    if (t) aus.push({ tag: t, x: m.x + (i + 1) * z, y: y0 + (r + 1) * m.zeile, b: z, h: m.zeile });
  }));
  return aus;
}

/** Alle Tagesfelder einer Doppelseite, in die getippte Einträge gehören. */
export function tagesfelder(a: Doppelseitenaufbau): Feld[] {
  return [...a.links.felder, ...a.rechts.felder].filter((f) => f.tag && f.eintraege && !f.fremd);
}

/** Zeilenabstand der Linien zum Schreiben (Blattpixel, etwa 7 mm). */
export const LINIEN_ABSTAND = ZEILE;

