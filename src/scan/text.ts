/**
 * Text einer gescannten Seite (Stufe E): reine Regeln ohne Ablage und ohne Oberfläche.
 *
 * Die Texterkennung (Sync-Dienst, Anbindung `texterkennung`) liefert Zeilen mit Rahmen in Anteilen der Seite (Ursprung
 * oben links), ihrer Sicherheit und den nächstbesten Lesarten. Daraus entstehen hier
 *
 * - der Text der Seite: Zeilen zu Absätzen gefügt (Abstand, Einzug, kurze letzte Zeile), Trennstriche am Zeilenende
 *   aufgelöst, größere Zeilen als Überschrift (`# `);
 * - die fraglichen Wörter: nur in unsicheren Zeilen, und dort die Wörter, die eine andere Lesart anders liest;
 * - der Text in einem gezogenen Bereich: Wörter, deren Mitte im Bereich liegt (die Lage im Wort ist geschätzt, nach
 *   der Zahl der Zeichen).
 *
 * Gespeichert wird je Seite in `mappe.json` (Angabe `texte`, docs/FORMAT.md): die Zeilen, wie sie gelesen wurden, und
 * der Text, wie er nach deinen Korrekturen ist, samt der Wörter, die noch fraglich sind.
 */

/** Grenzen und Regeln der Texterkennung an einer Stelle. */
export const TEXTERKENNUNG = {
  /**
   * Zeilen mit geringerer Sicherheit und ohne andere Lesart gelten ganz als fraglich. Die Bilderkennung meldet im
   * genauen Modus fast immer 1.0, auch bei verlesenen Seiten; das eigentliche Zeichen sind die anderen Lesarten.
   */
  sicherheitUnter: 0.75,
  /** Abstand zur vorigen Zeile ab diesem Vielfachen der üblichen Zeilenhöhe beginnt einen neuen Absatz. */
  absatzAbstand: 0.9,
  /** Zeilen ab diesem Vielfachen der üblichen Höhe sind Überschriften. */
  ueberschriftHoehe: 1.35,
  /** Endet eine Zeile vor diesem Anteil der Spaltenbreite, endet dort der Absatz. */
  kurzeZeile: 0.72,
  /** Einzug ab diesem Vielfachen der Zeilenhöhe beginnt einen neuen Absatz. */
  einzug: 1.2,
  /** Ein Bereich nimmt eine Zeile, wenn er mindestens diesen Anteil ihrer Höhe überdeckt. */
  bereichHoehe: 0.5,
  /** Sprachen der Erkennung in ihrer Reihenfolge. */
  sprachen: ['de-DE', 'en-US'],
} as const;

export interface TextRahmen {
  x: number;
  y: number;
  b: number;
  h: number;
}

export interface TextZeile {
  text: string;
  rahmen: TextRahmen;
  sicherheit: number;
  alternativen: string[];
}

/** Antwort der Texterkennung für eine Seite. */
export interface Gelesen {
  breite: number;
  hoehe: number;
  zeilen: TextZeile[];
  ms: number;
}

export interface Zusammenfuegen {
  /** Zeilen zu Absätzen fügen; sonst bleibt jede Zeile eine eigene. */
  absaetze: boolean;
}

export interface SeitenText {
  /** Wann gelesen (ISO 8601). */
  gelesen: string;
  /** Breite durch Höhe des Bildes beim Lesen: Stimmt sie nicht mehr (gedreht), passen die Rahmen nicht mehr. */
  verhaeltnis: number;
  zeilen: TextZeile[];
  /** Der Text der Seite, wie er jetzt ist (mit deinen Korrekturen); Absätze durch eine Leerzeile getrennt. */
  text: string;
  /** Wörter, die noch fraglich sind; ein korrigiertes Wort fällt heraus. */
  unsicher: string[];
  /** Vom Text abgewichen: Neu lesen fragt dann nach. */
  verbessert: boolean;
}

// ---------- Wörter ----------

const RAND = /^[\s"'([{<.,;:!?)\]}>-]+|[\s"'([{<.,;:!?)\]}>-]+$/g;

/** Ein Wort ohne Satzzeichen am Rand, zum Vergleichen. */
export function wortKern(wort: string): string {
  return wort.replace(RAND, '');
}

function woerter(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

/** Ist `kurz` aus `lang` nur durch Weglassen von Zeichen entstanden ("Regenrine" aus "Regenrinne")? */
function nurWeggelassen(kurz: string, lang: string): boolean {
  if (kurz.length >= lang.length) return false;
  let i = 0;
  for (const c of lang) if (i < kurz.length && kurz[i] === c) i++;
  return i === kurz.length;
}

/** Eine Stelle, an der zwei Lesarten auseinandergehen: Wörter der ersten Lesart (Stellen) und der anderen. */
interface Abweichung {
  eigene: number[];
  andere: string[];
}

/** Stellen, an denen `andere` von `eigene` abweicht (Abgleich über die längste gemeinsame Folge). */
function abweichungen(eigene: readonly string[], andere: readonly string[]): Abweichung[] {
  const n = eigene.length;
  const m = andere.length;
  const l: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) l[i][j] = eigene[i] === andere[j] ? l[i + 1][j + 1] + 1 : Math.max(l[i + 1][j], l[i][j + 1]);
  }
  const aus: Abweichung[] = [];
  let i = 0;
  let j = 0;
  let luecke: Abweichung = { eigene: [], andere: [] };
  const schliessen = () => {
    if (luecke.eigene.length) aus.push(luecke);
    luecke = { eigene: [], andere: [] };
  };
  while (i < n || j < m) {
    if (i < n && j < m && eigene[i] === andere[j]) {
      schliessen();
      i++;
      j++;
    } else if (j >= m || (i < n && l[i + 1][j] >= l[i][j + 1])) {
      luecke.eigene.push(i++);
    } else {
      luecke.andere.push(andere[j++]);
    }
  }
  schliessen();
  return aus;
}

/**
 * Fragliche Wörter einer Zeile: die, an deren Stelle eine andere Lesart ein anderes Wort sieht, das nicht nur durch
 * weggelassene Zeichen entstanden ist (gemessen: auf sauberen Seiten lassen die anderen Lesarten nur Buchstaben weg,
 * auf verlesenen sehen sie andere Wörter). Eine unsichere Zeile ohne andere Lesart ist ganz fraglich.
 */
export function fraglicheWoerter(z: TextZeile): string[] {
  const eigene = woerter(z.text).map(wortKern).filter(Boolean);
  if (!z.alternativen.length) return z.sicherheit < TEXTERKENNUNG.sicherheitUnter ? [...new Set(eigene)] : [];
  const fraglich = new Set<string>();
  for (const alt of z.alternativen) {
    const andere = woerter(alt).map(wortKern).filter(Boolean);
    for (const a of abweichungen(eigene, andere)) {
      // Nur Leerzeichen oder Buchstaben verloren ("Aufstellender" für "Aufstellen der"): nichts fraglich.
      const hier = a.eigene.map((k) => eigene[k]).join('');
      const dort = a.andere.join('');
      if (!dort || dort === hier || nurWeggelassen(dort, hier)) continue;
      for (const k of a.eigene) {
        const w = eigene[k];
        if (a.andere.some((x) => x !== w && !nurWeggelassen(x, w))) fraglich.add(w);
      }
    }
  }
  return eigene.filter((w, k) => fraglich.has(w) && eigene.indexOf(w) === k);
}

// ---------- Absätze ----------

function median(werte: number[]): number {
  if (!werte.length) return 0;
  const s = [...werte].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Zwei Zeilen zu einer: Trennstrich am Ende vor kleinem Anfang fällt weg, sonst ein Leerzeichen. */
function anfuegen(davor: string, zeile: string): string {
  if (/[A-Za-zÄÖÜäöüß]-$/.test(davor) && /^[a-zäöüß]/.test(zeile)) return davor.slice(0, -1) + zeile;
  return `${davor} ${zeile}`;
}

/** Absätze aus Zeilen (von oben nach unten); Überschriften beginnen mit `# `. */
export function absaetzeBilden(zeilen: readonly TextZeile[], wahl: Zusammenfuegen): string[] {
  const liste = zeilen.filter((z) => z.text.trim()).slice().sort((a, b) => a.rahmen.y - b.rahmen.y || a.rahmen.x - b.rahmen.x);
  if (!liste.length) return [];
  const hoehe = median(liste.map((z) => z.rahmen.h)) || 0.02;
  const links = Math.min(...liste.map((z) => z.rahmen.x));
  const rechts = Math.max(...liste.map((z) => z.rahmen.x + z.rahmen.b));
  const breite = Math.max(rechts - links, 1e-6);
  const ueberschrift = (z: TextZeile) => z.rahmen.h >= hoehe * TEXTERKENNUNG.ueberschriftHoehe;
  const absaetze: string[] = [];
  let laufend: string | null = null;
  let vorige: TextZeile | null = null;
  for (const z of liste) {
    const text = z.text.trim();
    if (ueberschrift(z)) {
      if (laufend !== null) absaetze.push(laufend);
      laufend = null;
      // Mehrzeilige Überschrift bleibt eine.
      if (vorige && ueberschrift(vorige) && absaetze.length && z.rahmen.y - (vorige.rahmen.y + vorige.rahmen.h) < z.rahmen.h) {
        absaetze[absaetze.length - 1] = anfuegen(absaetze[absaetze.length - 1], text);
      } else absaetze.push(`# ${text}`);
      vorige = z;
      continue;
    }
    const neu =
      !wahl.absaetze ||
      laufend === null ||
      !vorige ||
      ueberschrift(vorige) ||
      z.rahmen.y - (vorige.rahmen.y + vorige.rahmen.h) > hoehe * TEXTERKENNUNG.absatzAbstand ||
      z.rahmen.x - links > hoehe * TEXTERKENNUNG.einzug ||
      vorige.rahmen.x + vorige.rahmen.b - links < breite * TEXTERKENNUNG.kurzeZeile;
    if (neu) {
      if (laufend !== null) absaetze.push(laufend);
      laufend = text;
    } else laufend = anfuegen(laufend ?? '', text);
    vorige = z;
  }
  if (laufend !== null) absaetze.push(laufend);
  return absaetze;
}

// ---------- Bereiche ----------

/**
 * Die Zeilen im Bereich `bereich` (Anteile der Seite): Zeilen, die er mindestens zur Hälfte ihrer Höhe überdeckt, und
 * darin die Wörter, deren Mitte im Bereich liegt. Rahmen der Teilzeilen nach der Zahl der Zeichen geschätzt.
 */
export function zeilenImBereich(zeilen: readonly TextZeile[], bereich: TextRahmen): TextZeile[] {
  const aus: TextZeile[] = [];
  for (const z of zeilen) {
    const r = z.rahmen;
    const oben = Math.max(r.y, bereich.y);
    const unten = Math.min(r.y + r.h, bereich.y + bereich.h);
    if (r.h <= 0 || (unten - oben) / r.h < TEXTERKENNUNG.bereichHoehe) continue;
    const teile = [...z.text.matchAll(/\S+/g)];
    const laenge = Math.max(z.text.length, 1);
    const drin = teile.filter((t) => {
      const mitte = r.x + (r.b * (t.index + t[0].length / 2)) / laenge;
      return mitte >= bereich.x && mitte <= bereich.x + bereich.b;
    });
    if (!drin.length) continue;
    if (drin.length === teile.length) {
      aus.push(z);
      continue;
    }
    const erstes = drin[0];
    const letztes = drin[drin.length - 1];
    const von = r.x + (r.b * erstes.index) / laenge;
    const bis = r.x + (r.b * (letztes.index + letztes[0].length)) / laenge;
    aus.push({ ...z, text: drin.map((t) => t[0]).join(' '), rahmen: { ...r, x: von, b: Math.max(bis - von, 0) } });
  }
  return aus;
}

/** Text in einem Bereich, nach denselben Regeln wie die ganze Seite. */
export function textImBereich(zeilen: readonly TextZeile[], bereich: TextRahmen, wahl: Zusammenfuegen): string {
  return absaetzeBilden(zeilenImBereich(zeilen, bereich), wahl).join('\n\n');
}

// ---------- Seite ----------

/** Text einer frisch gelesenen Seite. */
export function seitenTextAus(g: Gelesen, wahl: Zusammenfuegen, jetzt: Date = new Date()): SeitenText {
  const text = absaetzeBilden(g.zeilen, wahl).join('\n\n');
  const unsicher = [...new Set(g.zeilen.flatMap(fraglicheWoerter))].filter((w) => enthaeltWort(text, w));
  return {
    gelesen: jetzt.toISOString(),
    verhaeltnis: g.hoehe > 0 ? g.breite / g.hoehe : 0,
    zeilen: g.zeilen,
    text,
    unsicher,
    verbessert: false,
  };
}

/** Kommt `wort` als ganzes Wort in `text` vor? */
export function enthaeltWort(text: string, wort: string): boolean {
  return woerter(text).some((w) => wortKern(w) === wort);
}

/** Eine Stelle eines fraglichen Wortes im Text (Zeichen von bis, ohne Satzzeichen am Rand). */
export interface WortStelle {
  von: number;
  bis: number;
  wort: string;
}

/** Wo die fraglichen Wörter im Text stehen, der Reihe nach; für Wellenlinie und Springen mit Tab. */
export function unsicherStellen(text: string, unsicher: readonly string[]): WortStelle[] {
  if (!unsicher.length) return [];
  const gesucht = new Set(unsicher);
  const stellen: WortStelle[] = [];
  for (const m of text.matchAll(/\S+/g)) {
    const roh = m[0];
    const kern = wortKern(roh);
    if (!kern || !gesucht.has(kern)) continue;
    const von = (m.index ?? 0) + roh.indexOf(kern);
    stellen.push({ von, bis: von + kern.length, wort: kern });
  }
  return stellen;
}

/** Neuer Text nach deiner Korrektur: fraglich bleiben nur die Wörter, die noch so dastehen. */
export function textVerbessert(alt: SeitenText, text: string): SeitenText {
  return { ...alt, text, unsicher: alt.unsicher.filter((w) => enthaeltWort(text, w)), verbessert: alt.verbessert || text !== alt.text };
}

/** Text der Seite neu gefügt (Schalter "Zeilen zu Absätzen"); nur für Text ohne deine Verbesserungen. */
export function textNeuGefuegt(alt: SeitenText, wahl: Zusammenfuegen): SeitenText {
  if (alt.verbessert) return alt;
  const text = absaetzeBilden(alt.zeilen, wahl).join('\n\n');
  return { ...alt, text, unsicher: alt.unsicher.filter((w) => enthaeltWort(text, w)) };
}

/** Ein fragliches Wort ist richtig, wie es dasteht. */
export function wortBestaetigt(alt: SeitenText, wort: string): SeitenText {
  return { ...alt, unsicher: alt.unsicher.filter((w) => w !== wort) };
}

/** Passen die Rahmen noch zum Bild? Nach dem Drehen nicht mehr (Breite und Höhe vertauscht). */
export function rahmenPassen(t: SeitenText, breite: number, hoehe: number): boolean {
  if (!t.verhaeltnis || !breite || !hoehe) return true;
  return Math.abs(breite / hoehe - t.verhaeltnis) / t.verhaeltnis < 0.05;
}

// ---------- Lesen und Schreiben (Angabe `texte` in mappe.json) ----------

const zahl = (w: unknown, standard = 0) => (typeof w === 'number' && Number.isFinite(w) ? w : standard);
const anteil = (w: unknown) => Math.min(1, Math.max(0, zahl(w)));

function rahmenLesen(roh: unknown): TextRahmen | null {
  if (!roh || typeof roh !== 'object') return null;
  const o = roh as Record<string, unknown>;
  return { x: anteil(o.x), y: anteil(o.y), b: anteil(o.b), h: anteil(o.h) };
}

/** Zeilen aus der Antwort des Dienstes oder aus `mappe.json`; unlesbare Zeilen fallen weg. */
export function zeilenLesen(roh: unknown): TextZeile[] {
  if (!Array.isArray(roh)) return [];
  const aus: TextZeile[] = [];
  for (const z of roh) {
    if (!z || typeof z !== 'object') continue;
    const o = z as Record<string, unknown>;
    const rahmen = rahmenLesen(o.rahmen);
    if (typeof o.text !== 'string' || !rahmen) continue;
    const alternativen = Array.isArray(o.alternativen) ? o.alternativen.filter((a): a is string => typeof a === 'string').slice(0, 8) : [];
    aus.push({ text: o.text, rahmen, sicherheit: anteil(o.sicherheit), alternativen });
  }
  return aus;
}

/** Antwort der Texterkennung; null, wenn sie nicht passt. */
export function gelesenLesen(roh: unknown): Gelesen | null {
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return null;
  const o = roh as Record<string, unknown>;
  if (!Array.isArray(o.zeilen)) return null;
  return { breite: zahl(o.breite), hoehe: zahl(o.hoehe), zeilen: zeilenLesen(o.zeilen), ms: zahl(o.ms) };
}

/** Ein Eintrag der Angabe `texte`; null, wenn er nicht lesbar ist (er bleibt dann unverändert erhalten). */
export function seitenTextLesen(roh: unknown): SeitenText | null {
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return null;
  const o = roh as Record<string, unknown>;
  if (typeof o.text !== 'string' || typeof o.gelesen !== 'string') return null;
  return {
    gelesen: o.gelesen,
    verhaeltnis: zahl(o.verhaeltnis),
    zeilen: zeilenLesen(o.zeilen),
    text: o.text,
    unsicher: Array.isArray(o.unsicher) ? [...new Set(o.unsicher.filter((w): w is string => typeof w === 'string'))] : [],
    verbessert: o.verbessert === true,
  };
}

/** Rahmen auf vier Stellen gerundet: genau genug für jede Anzeige, kleiner in `mappe.json`. */
export function seitenTextSchreiben(t: SeitenText): Record<string, unknown> {
  const r = (w: number) => Math.round(w * 10_000) / 10_000;
  return {
    gelesen: t.gelesen,
    verhaeltnis: r(t.verhaeltnis),
    text: t.text,
    unsicher: t.unsicher,
    verbessert: t.verbessert,
    zeilen: t.zeilen.map((z) => ({
      text: z.text,
      rahmen: { x: r(z.rahmen.x), y: r(z.rahmen.y), b: r(z.rahmen.b), h: r(z.rahmen.h) },
      sicherheit: r(z.sicherheit),
      ...(z.alternativen.length ? { alternativen: z.alternativen } : {}),
    })),
  };
}

// ---------- Ausgabe ----------

export interface Ausgabe {
  /** Seitenzahl als Überschrift vor jedem Teil. */
  seitenzahl: boolean;
}

/** Teile mehrerer Seiten oder Bereiche als ein Markdown-Text; aufeinanderfolgende Teile einer Seite unter einer Seitenzahl. */
export function ausgabeText(teile: readonly { nummer: number; text: string }[], wahl: Ausgabe, seiteWort: (n: number) => string): string {
  const stuecke: string[] = [];
  let vorige: number | null = null;
  for (const t of teile) {
    const text = t.text.trim();
    if (!text) continue;
    if (wahl.seitenzahl && t.nummer !== vorige) stuecke.push(`## ${seiteWort(t.nummer)}`);
    stuecke.push(text);
    vorige = t.nummer;
  }
  return stuecke.join('\n\n');
}
