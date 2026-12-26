/**
 * Blöcke des Dokumentmodells -> Blöcke des Druckdokuments. Je Knotenart ein Aufbereiter in einem Verzeichnis
 * (wie die Blöcke im Editor); unbekannte Knoten mit Inhalt werden durchgereicht, ohne Inhalt als Quelltext gesetzt
 * und gemeldet.
 */
import type { JSONContent } from '@tiptap/core';
import { einzigerLinkJson } from '../../editor/erweiterungen/basis/linkvorschau';
import { spaltenAnteile } from '../../editor/erweiterungen/medien/knoten/spalten';
import { istHinweisTyp } from '../../markdown/dialekt';
import { TEXTE_EDITOR_BASIS } from '../../texte/editor-basis';
import type { FarbName } from '../../themen/schemata';
import { melden } from '../bericht';
import type { Ausrichtung, Block, Listenpunkt, Tabelle, Zelle } from '../modell';
import { attr, textVon, type Arbeit } from './arbeit';
import { codeLaeufe } from './code';
import { formelAufbereiten } from './formel';
import { fussnotenLesen } from '../../markdown/fussnoten';
import { inlineAufbereiten } from './inline';
import { bildAufbereiten, diagrammAufbereiten, dienstkarteAufbereiten, mediumAufbereiten, svgBlockAufbereiten } from './medien';

type BlockAufbereiter = (k: JSONContent, arbeit: Arbeit) => Promise<Block[]>;

/** Boxen mit weniger Text als diesem bleiben auf einer Seite (Prüfliste Nr. 18). */
const UNGETEILT_BIS_ZEICHEN = 700;

function ausrichtung(k: JSONContent): Ausrichtung | null {
  const wert = k.attrs?.textAlign;
  return wert === 'center' || wert === 'right' || wert === 'justify' ? wert : null;
}

function kurz(k: JSONContent): boolean {
  const gross = (n: JSONContent): boolean => ['table', 'bild', 'diagramm', 'svgBlock', 'codeBlock'].includes(n.type ?? '') || (n.content ?? []).some(gross);
  return textVon(k).length < UNGETEILT_BIS_ZEICHEN && !gross(k);
}

async function listenpunkte(k: JSONContent, arbeit: Arbeit): Promise<Listenpunkt[]> {
  const punkte: Listenpunkt[] = [];
  for (const punkt of k.content ?? []) {
    punkte.push({ erledigt: Boolean(punkt.attrs?.checked), inhalt: await bloeckeAufbereiten(punkt.content, arbeit) });
  }
  return punkte;
}

/** Spaltenzahl einer Tabelle aus den Zeilen, verbundene Zellen eingerechnet. */
function spaltenzahl(zeilen: Zelle[][]): number {
  const belegt: number[] = [];
  let groesste = 0;
  zeilen.forEach((zeile, z) => {
    let spalte = 0;
    for (const zelle of zeile) {
      while ((belegt[spalte] ?? -1) >= z) spalte++;
      for (let s = spalte; s < spalte + zelle.colspan; s++) belegt[s] = z + zelle.rowspan - 1;
      spalte += zelle.colspan;
    }
    groesste = Math.max(groesste, spalte, belegt.length);
  });
  return Math.max(1, groesste);
}

/** Breite eines Zeichens im Mittel, in Geviert (für die Schätzung der natürlichen Tabellenbreite). */
const ZEICHEN_EM = 0.5;
/** Mindestanteil einer Spalte in Zeichen, damit kurze Spalten nicht verkümmern. */
const SPALTE_MIN_ZEICHEN = 4;

/** Längste Zeile je Spalte in Zeichen (Zellen über mehrere Spalten zählen nicht). */
function inhaltslaengen(knoten: JSONContent, anzahl: number): number[] {
  const laengen = Array.from({ length: anzahl }, () => 0);
  for (const zeile of knoten.content ?? []) {
    let spalte = 0;
    for (const zelle of zeile.content ?? []) {
      const span = Math.max(1, Number(zelle.attrs?.colspan ?? 1));
      if (span === 1 && spalte < anzahl) {
        const laengste = Math.max(0, ...textVon(zelle).split(/\n/).map((z) => z.length));
        laengen[spalte] = Math.max(laengen[spalte], laengste);
      }
      spalte += span;
    }
  }
  return laengen;
}

/**
 * Spaltenbreiten: gespeicherte Breiten der ersten Zeile, wenn alle bekannt sind. Sonst nach Inhalt; passt die
 * Tabelle so nicht in die Satzbreite, bekommt jede Spalte einen Anteil nach ihrer Textmenge (lange Spalten breiter,
 * nie schmaler als ein kurzes Wort), damit nichts über den Rand ragt.
 */
function spaltenbreiten(knoten: JSONContent, anzahl: number, schrift: number, arbeit: Arbeit): number[] {
  const breiten = (knoten.content?.[0]?.content ?? []).flatMap((zelle) => {
    const werte = zelle.attrs?.colwidth as number[] | null | undefined;
    const span = Number(zelle.attrs?.colspan ?? 1);
    return werte && werte.length === span ? werte : Array.from({ length: span }, () => 0);
  });
  if (breiten.length === anzahl && breiten.every((b) => b > 0)) return breiten;
  const laengen = inhaltslaengen(knoten, anzahl);
  const natuerlichPt = laengen.reduce((summe, l) => summe + (l + 2) * ZEICHEN_EM * arbeit.schriftPt * schrift, 0);
  if (natuerlichPt <= arbeit.satzbreitePt) return Array.from({ length: anzahl }, () => 0);
  return laengen.map((l) => Math.round(Math.sqrt(Math.max(SPALTE_MIN_ZEICHEN, l)) * 100) / 100);
}

async function tabelle(k: JSONContent, arbeit: Arbeit): Promise<Tabelle> {
  const zeilen: Zelle[][] = [];
  for (const zeile of k.content ?? []) {
    const zellen: Zelle[] = [];
    for (const z of zeile.content ?? []) {
      const ausr = z.attrs?.align;
      const zelle: Zelle = {
        colspan: Math.max(1, Number(z.attrs?.colspan ?? 1)),
        rowspan: Math.max(1, Number(z.attrs?.rowspan ?? 1)),
        ausrichtung: ausr === 'center' || ausr === 'right' || ausr === 'left' ? ausr : null,
        kopf: z.type === 'tableHeader',
        inhalt: await bloeckeAufbereiten(z.content, arbeit),
      };
      if (z.attrs?.farbe) zelle.flaeche = `mark-${z.attrs.farbe as string}` as FarbName;
      zellen.push(zelle);
    }
    zeilen.push(zellen);
  }
  let kopfzeilen = 0;
  while (kopfzeilen < zeilen.length - 1 && zeilen[kopfzeilen].length && zeilen[kopfzeilen].every((z) => z.kopf)) kopfzeilen++;
  const anzahl = spaltenzahl(zeilen);
  const schrift = tabellenSchrift(k, anzahl, arbeit);
  return { art: 'tabelle', spalten: spaltenbreiten(k, anzahl, schrift, arbeit), kopfzeilen, schrift, zeilen };
}

/** So viele Zeichen eines Wortes bleiben in einer Zelle mindestens beisammen (kurze Wörter trennt der Satz nicht). */
const UNTEILBAR_ZEICHEN = 5;
/** Breite eines Zeichens im ungünstigen Fall (breite Schriften), in Geviert. */
const ZEICHEN_EM_BREIT = 0.6;
/** Innenabstand links und rechts einer Zelle samt Linie, in Geviert (Vorlage: `inset: (x: 0.45em)`). */
const ZELLE_INNEN_EM = 1;
/** Kleinste Tabellenschrift relativ zum Text. */
const TABELLE_SCHRIFT_MIN = 0.6;

/** Längstes unteilbares Stück je Spalte in Zeichen (Zellen über mehrere Spalten zählen nicht). */
function unteilbareLaengen(knoten: JSONContent, anzahl: number): number[] {
  const laengen = Array.from({ length: anzahl }, () => 1);
  for (const zeile of knoten.content ?? []) {
    let spalte = 0;
    for (const zelle of zeile.content ?? []) {
      const span = Math.max(1, Number(zelle.attrs?.colspan ?? 1));
      if (span === 1 && spalte < anzahl) {
        const wort = Math.max(0, ...textVon(zelle).split(/\s+/).map((w) => Math.min(UNTEILBAR_ZEICHEN, w.length)));
        laengen[spalte] = Math.max(laengen[spalte], wort);
      }
      spalte += span;
    }
  }
  return laengen;
}

/**
 * Schrift einer Tabelle relativ zum Text: viele Spalten etwas kleiner, und so klein, dass in jeder Spalte das
 * längste unteilbare Stück samt Innenabstand Platz hat; sonst ragt die letzte Spalte über den Rand (Prüfliste Nr. 13).
 */
function tabellenSchrift(knoten: JSONContent, anzahl: number, arbeit: Arbeit): number {
  const nachZahl = anzahl >= 12 ? 0.8 : anzahl >= 8 ? 0.9 : 1;
  const mindestEm = unteilbareLaengen(knoten, anzahl).reduce((summe, l) => summe + l * ZEICHEN_EM_BREIT + ZELLE_INNEN_EM, 0);
  const passend = arbeit.satzbreitePt / (mindestEm * arbeit.schriftPt);
  return Math.max(TABELLE_SCHRIFT_MIN, Math.min(nachZahl, Math.floor(passend * 100) / 100));
}

/**
 * Absatz mit Vorschau, der nur aus einem Link auf eine Adresse besteht: die abgelegte Karte aus einem eigenen Dienst
 *; null, wenn es keine gibt. Linkvorschauen anderer Seiten bleiben ein Link.
 */
async function dienstkarte(k: JSONContent, a: Arbeit): Promise<Block | null> {
  if (!k.attrs?.vorschau || !a.umgebung.dienstkarte) return null;
  const link = einzigerLinkJson(k);
  if (!link || link.wiki || !/^https?:\/\//i.test(link.href)) return null;
  return dienstkarteAufbereiten(link.href, a);
}

const AUFBEREITER: Record<string, BlockAufbereiter> = {
  paragraph: async (k, a) => {
    const karte = await dienstkarte(k, a);
    if (karte) return [karte];
    const inhalt = await inlineAufbereiten(k.content, a);
    return inhalt.length ? [{ art: 'absatz', ausrichtung: ausrichtung(k), inhalt }] : [];
  },
  heading: async (k, a) => [
    {
      art: 'ueberschrift',
      ebene: Math.min(6, Math.max(1, Number(k.attrs?.level ?? 1))),
      anker: a.ankerFolge.shift() ?? null,
      inhalt: await inlineAufbereiten(k.content, a),
    },
  ],
  bulletList: async (k, a) => [{ art: 'liste', geordnet: false, aufgaben: false, start: 1, punkte: await listenpunkte(k, a) }],
  orderedList: async (k, a) => [
    { art: 'liste', geordnet: true, aufgaben: false, start: Number(k.attrs?.start ?? 1), punkte: await listenpunkte(k, a) },
  ],
  taskList: async (k, a) => [{ art: 'liste', geordnet: false, aufgaben: true, start: 1, punkte: await listenpunkte(k, a) }],
  blockquote: async (k, a) => [{ art: 'zitat', inhalt: await bloeckeAufbereiten(k.content, a) }],
  hinweisbox: async (k, a) => {
    const typ = String(k.attrs?.typ ?? 'neutral');
    const bekannt = istHinweisTyp(typ) ? typ : 'neutral';
    const titel = String(k.attrs?.titel ?? '').trim() || TEXTE_EDITOR_BASIS.hinweis.typen[bekannt];
    return [{ art: 'hinweis', typ: bekannt, titel, ungeteilt: kurz(k), inhalt: await bloeckeAufbereiten(k.content, a) }];
  },
  details: async (k, a) => {
    const kopf = k.content?.find((t) => t.type === 'detailsSummary');
    const rumpf = k.content?.find((t) => t.type === 'detailsContent');
    // Ein Titel als Überschrift nimmt seinen Anker in Dokumentreihenfolge, vor denen im Inhalt (wie im Editor).
    const ebene = Number(kopf?.attrs?.ebene) >= 1 ? Math.min(6, Number(kopf?.attrs?.ebene)) : null;
    const anker = ebene ? (a.ankerFolge.shift() ?? null) : null;
    const titel = await inlineAufbereiten(kopf?.content, a);
    return [{ art: 'aufklapper', titel, ebene, anker, ungeteilt: kurz(k), inhalt: await bloeckeAufbereiten(rumpf?.content, a) }];
  },
  spalten: async (k, a) => {
    const spalten: Block[][] = [];
    for (const spalte of k.content ?? []) spalten.push(await bloeckeAufbereiten(spalte.content, a));
    return [{ art: 'spalten', breiten: spaltenAnteile(String(k.attrs?.layout ?? ''), spalten.length), spalten }];
  },
  codeBlock: async (k) => {
    const sprache = (k.attrs?.language as string | null) ?? null;
    return [{ art: 'code', sprache, laeufe: codeLaeufe(textVon(k), sprache) }];
  },
  blockMath: async (k, a) => [await formelAufbereiten(attr(k, 'latex', ''), true, a)],
  diagramm: async (k, a) => [await diagrammAufbereiten(k, a)],
  svgBlock: async (k, a) => [await svgBlockAufbereiten(k, a)],
  table: async (k, a) => [await tabelle(k, a)],
  bild: async (k, a) => {
    const block = await bildAufbereiten(k, a);
    return block ? [block] : [];
  },
  video: async (k, a) => [mediumAufbereiten(k, 'video', a)],
  audio: async (k, a) => [mediumAufbereiten(k, 'audio', a)],
  pdf: async (k, a) => [mediumAufbereiten(k, 'pdf', a)],
  anhang: async (k, a) => [mediumAufbereiten(k, 'anhang', a)],
  tonnotiz: async (k, a) => [mediumAufbereiten(k, 'tonnotiz', a)],
  einbettung: async (k, a) => [mediumAufbereiten(k, 'einbettung', a)],
  inhaltsverzeichnis: async () => [{ art: 'verzeichnis' }],
  unterseiten: async (_k, a) => {
    const titel = a.umgebung.unterseiten();
    if (!titel.length) return [];
    const punkte = titel.map((t) => ({ erledigt: false, inhalt: [{ art: 'absatz' as const, ausrichtung: null, inhalt: [{ art: 'text' as const, text: t }] }] }));
    return [{ art: 'liste', geordnet: false, aufgaben: false, start: 1, punkte }];
  },
  seitenumbruch: async () => [{ art: 'seitenumbruch' }],
  horizontalRule: async () => [{ art: 'trennlinie' }],
  rohblock: async (k, a) => {
    const quelle = attr(k, 'quelle', '');
    // Fußnoten-Definitionen stehen an ihren Marken; der Block selbst entfällt.
    if (fussnotenLesen(quelle)) return [];
    if (!quelle.trim()) return [];
    melden(a.bericht, 'quelltext', quelle);
    return [{ art: 'quelltext', text: quelle }];
  },
};

export async function bloeckeAufbereiten(knoten: JSONContent[] | undefined, arbeit: Arbeit): Promise<Block[]> {
  const bloecke: Block[] = [];
  for (const k of knoten ?? []) {
    const aufbereiter = AUFBEREITER[k.type ?? ''];
    if (aufbereiter) bloecke.push(...(await aufbereiter(k, arbeit)));
    else if (k.content?.length) bloecke.push(...(await bloeckeAufbereiten(k.content, arbeit)));
    else if (textVon(k).trim()) {
      melden(arbeit.bericht, 'quelltext', textVon(k));
      bloecke.push({ art: 'quelltext', text: textVon(k) });
    }
  }
  return bloecke;
}
