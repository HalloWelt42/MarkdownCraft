/**
 * Seitenbaum aus Dateien nach docs/FORMAT.md, ohne Zugriff auf die Ablage (reine Funktionen).
 *
 * - Seite = `.md`/`.markdown`/`.txt`, dazu Handschrift-Notizen `.handschrift.svg` (ohne Unterseiten); Unterseiten: `Seite.md` plus Ordner `Seite/`. Gleicher Name mit anderer Endung im
 *   selben Ordner (`probe.md` und `probe.txt`): beide sind Seiten, Kennung ist der volle Pfad samt Endung; den Ordner
 *   `probe/` bekommt die Datei mit Vorrang (`.md` vor `.markdown` vor `.txt`). Unterscheiden muss sie nur die Anzeige
 *   (`gleichnamigeSeiten`).
 * - Ordner ohne gleichnamige Datei: `index.md` oder `README.md` darin ist der Text der Ordnerseite, sonst eine Seite ohne
 *   Text (`datei` fehlt, die Datei `Ordner.md` entsteht beim ersten Speichern). Art `ordner` haben nur Anhangordner bei `alleDateien`.
 * - Ordner ohne eigene Seite mit `heft.json` darin: ein Heft der Handschrift (`heft`), seine Seiten sind seine Kinder.
 * - Reihenfolge aus `.klartext/reihenfolge.json` (Ordnerpfad -> Namen), Rest natürlich sortiert.
 * - Titel aus `title` im Vorspann, sonst Dateiname; Symbol aus `icon`. Vorspann gilt nur für Markdown: Eine `.txt`-Seite
 *   heißt immer wie ihre Datei, auch wenn sie mit `---` beginnt. Handschrift-Notizen und Hefte tragen ihr Symbol im Kopf
 *   der Notiz bzw. in `heft.json`; `meta` liefert es unter dem Pfad der Notiz bzw. von `heft.json`.
 */
import type { Eintrag, RelPfad } from '../ablage/schnittstelle';
import type { Knoten } from './vertrag';
import { dateiName, elternPfad, HEFT_DATEI, KALENDER_DATEI, MALEREI_DATEI, MAPPE_DATEI, istHandschrift, istMarkdown, istOrdnerSeitenName, istSeitenDatei, natuerlich, ohneEndung, verbinden } from './pfade';
import { jsonObjekt, namenAus, reiheZusammenfuehren } from './reihen';
import {
  eigenschaftAenderbar, eigenschaftEntfernen, eigenschaftSetzen, feldSperre, feldZeileVorhanden, seitenFelderLesen, SYMBOL_SCHLUESSEL,
  TITEL_SCHLUESSEL, titelSetzen, type FeldSperre,
} from '../markdown/eigenschaften';
import { sprache } from '../sprachen/sprachen';

export const REIHENFOLGE_DATEI = '.klartext/reihenfolge.json';

/** Ordnerpfad ("" = Wurzel) -> Namen in gewünschter Reihenfolge. */
export type Reihenfolge = Record<RelPfad, string[]>;

export interface SeitenMeta {
  titel?: string;
  symbol?: string;
  schlagwoerter: string[];
}

export interface BaumOptionen {
  alleDateien: boolean;
  /** Regel für Anhangordner (Einstellung `anhangOrdner`), etwa "assets" oder "{seite}.assets". */
  anhangOrdner: string;
  reihenfolge: Reihenfolge;
  /** Angaben einer Seite (Markdown, Handschrift) oder eines Hefts (Pfad von `heft.json`). */
  meta: (pfad: RelPfad) => SeitenMeta | undefined;
}

// ---- Vorspann ----

/** Lage des Vorspanns im Dateitext; erkannt nach `markdown/vorspann.ts`. */
export { vorspannFinden, type Vorspann } from '../markdown/vorspann';

/** Liest `title`, `icon` und `tags` aus dem Vorspann, nach der Regel aller Eigenschaften (`markdown/eigenschaften.ts`). */
export function seitenMeta(text: string): SeitenMeta {
  const felder = seitenFelderLesen(text);
  const meta: SeitenMeta = { schlagwoerter: felder.schlagwoerter };
  if (felder.titel) meta.titel = felder.titel.text;
  if (felder.symbol) meta.symbol = felder.symbol;
  return meta;
}

/**
 * Setzt den Titel, wo die Seite einen im Vorspann trägt (`title` oder `titel`,: `titelSetzen`);
 * Anführungszeichen, Abstand und ein Kommentar bleiben. Ohne Titel im Vorspann heißt die Seite wie ihre Datei, dann
 * bleibt der Text, wie er ist.
 */
export function titelImVorspannSetzen(text: string, titel: string): string {
  return titelSetzen(text, titel);
}

/**
 * Warum `titelImVorspannSetzen` einen Titel, der im Vorspann steht, nicht ändern kann: Der Vorspann ist kein
 * gültiges YAML, oder der Titel steht in einer Form, die nur der Quelltext ändert. Null, wenn es geht oder der Vorspann
 * keine Zeile `title` oder `titel` hat.
 */
export function titelSperre(text: string): FeldSperre | null {
  if (seitenFelderLesen(text).titel || !feldZeileVorhanden(text, TITEL_SCHLUESSEL)) return null;
  return feldSperre(text, TITEL_SCHLUESSEL);
}

/**
 * Setzt `icon` im Vorspann, `null` nimmt es heraus; geschrieben wie jede Eigenschaft (* `eigenschaftSetzen`). Ein vorhandener Eintrag behält Abstand, Anführungszeichen und Kommentar, ein neuer kommt als
 * letzte Zeile in den Vorspann, ohne Vorspann entsteht einer, ein dann leerer Vorspann entfällt. Null, wenn der Vorspann
 * kein gültiges YAML ist oder `icon` nur der Quelltext ändert: Dann bleibt die Datei, wie sie ist.
 */
export function symbolImVorspannSetzen(text: string, symbol: string | null): string | null {
  if (!eigenschaftAenderbar(text, SYMBOL_SCHLUESSEL)) return null;
  return symbol ? eigenschaftSetzen(text, SYMBOL_SCHLUESSEL, { art: 'text', text: symbol }) : eigenschaftEntfernen(text, SYMBOL_SCHLUESSEL);
}

// ---- Anhangordner ----

/** Erster Pfadteil der Anhangregel für eine Seite, etwa "assets" oder "Seite.assets". */
export function anhangOrdnerName(regel: string, seitenStamm: string): string {
  return (regel.split('/')[0] || 'assets').replace(/\{seite\}/g, seitenStamm);
}

/** Anhangordner einer Seite relativ zum Arbeitsbereich. */
export function anhangOrdnerVon(regel: string, seitenPfad: RelPfad): RelPfad {
  return verbinden(elternPfad(seitenPfad), regel.replace(/\{seite\}/g, ohneEndung(seitenPfad)));
}

/** Hängt der Anhangordner am Seitennamen? Dann wandert er beim Umbenennen mit. */
export function anhangJeSeite(regel: string): boolean {
  return regel.includes('{seite}');
}

function istAnhangOrdner(name: string, regel: string, staemme: string[]): boolean {
  const erster = regel.split('/')[0] || 'assets';
  if (!erster.includes('{seite}')) return name.toLowerCase() === erster.toLowerCase();
  return staemme.some((s) => anhangOrdnerName(regel, s).toLowerCase() === name.toLowerCase());
}

// ---- Baum ----

/** Name eines Knotens in seinem Ordner (Schlüssel in der Reihenfolge). */
export function knotenName(k: Knoten): string {
  if (k.datei && !(k.ordner && istOrdnerSeitenName(dateiName(k.datei)) && elternPfad(k.datei) === k.ordner)) return dateiName(k.datei);
  return dateiName(k.ordner ?? k.id);
}

/**
 * Seitenbaum ohne Notizkalender: Kalender erscheinen nur in der Übersicht, nie unter "Seiten". Unveränderte
 * Zweige bleiben dieselben Objekte.
 */
export function ohneKalender(knoten: readonly Knoten[]): Knoten[] {
  let geaendert = false;
  const aus: Knoten[] = [];
  for (const k of knoten) {
    if (k.kalender) {
      geaendert = true;
      continue;
    }
    const kinder = k.kinder.length ? ohneKalender(k.kinder) : k.kinder;
    if (kinder !== k.kinder) geaendert = true;
    aus.push(kinder === k.kinder ? k : { ...k, kinder });
  }
  return geaendert ? aus : (knoten as Knoten[]);
}

/** Handschrift-Notiz: eine Seite eigener Art ohne Unterseiten. */
export function istHandschriftKnoten(k: Pick<Knoten, 'datei'>): boolean {
  return !!k.datei && istHandschrift(k.datei);
}

/** Ordner, in dem der Knoten steht. */
export function knotenOrt(k: Knoten): RelPfad {
  return elternPfad(k.ordner && (!k.datei || elternPfad(k.datei) === k.ordner) ? k.ordner : (k.datei ?? k.id));
}

export function baueBaum(eintraege: Eintrag[], o: BaumOptionen): Knoten[] {
  const gruppen = new Map<RelPfad, Eintrag[]>();
  for (const e of eintraege) {
    const eltern = elternPfad(e.pfad);
    const liste = gruppen.get(eltern);
    if (liste) liste.push(e);
    else gruppen.set(eltern, [e]);
  }
  const baum = ebene('', gruppen, o);
  const vorgemerkt = new Set(eintraege.filter((e) => e.vorgemerkt).map((e) => e.pfad));
  if (vorgemerkt.size > 0) vormerkenZeigen(baum, vorgemerkt);
  return baum;
}

/** Vorgemerkt ist eine Seite nach ihrer Datei, ein Ordner ohne Datei nach dem Ordner selbst. */
function vormerkenZeigen(knoten: Knoten[], vorgemerkt: Set<RelPfad>): void {
  for (const k of knoten) {
    if (vorgemerkt.has(k.datei ?? k.ordner ?? k.id)) k.vorgemerkt = true;
    vormerkenZeigen(k.kinder, vorgemerkt);
  }
}

function ebene(ordner: RelPfad, gruppen: Map<RelPfad, Eintrag[]>, o: BaumOptionen, ausgenommen?: RelPfad): Knoten[] {
  const kinder = (gruppen.get(ordner) ?? []).filter((e) => !e.name.startsWith('.') && e.pfad !== ausgenommen);
  const seiten = kinder.filter((e) => e.art === 'datei' && istSeitenDatei(e.name)).sort(endungsVorrang);
  const nachStamm = new Map<string, Eintrag>();
  // Handschrift-Notizen haben keine Unterseiten: ein gleichnamiger Ordner bleibt eine eigene Seite.
  for (const s of seiten) if (!istHandschrift(s.name) && !nachStamm.has(ohneEndung(s.name).toLowerCase())) nachStamm.set(ohneEndung(s.name).toLowerCase(), s);
  const staemme = seiten.map((s) => ohneEndung(s.name));
  const verbraucht = new Set<RelPfad>();
  const knoten: Knoten[] = [];

  for (const unter of kinder.filter((e) => e.art === 'ordner')) {
    // Gibt es eine Seite gleichen Namens ("Assets.md" neben "Assets/"), ist der Ordner ihr Ordner für Unterseiten, kein
    // Anhangordner: Sonst verschwänden ihre Unterseiten aus dem Baum.
    const anhang = !nachStamm.has(unter.name.toLowerCase()) && istAnhangOrdner(unter.name, o.anhangOrdner, staemme);
    if (anhang && !o.alleDateien) continue;
    const seite = anhang ? undefined : nachStamm.get(unter.name.toLowerCase());
    if (seite) {
      verbraucht.add(seite.pfad);
      knoten.push(seitenKnoten(seite.pfad, ohneEndung(seite.name), o, unter.pfad, ebene(unter.pfad, gruppen, o)));
      continue;
    }
    const index = anhang ? undefined : ordnerSeite(gruppen.get(unter.pfad) ?? []);
    if (index) {
      knoten.push(seitenKnoten(index.pfad, unter.name, o, unter.pfad, ebene(unter.pfad, gruppen, o, index.pfad)));
      continue;
    }
    const art = anhang ? {} : ordnerArt(gruppen.get(unter.pfad) ?? [], o);
    knoten.push({ id: unter.pfad, art: anhang ? 'ordner' : 'seite', titel: unter.name, ordner: unter.pfad, kinder: ebene(unter.pfad, gruppen, o), ...art });
  }
  for (const s of seiten) if (!verbraucht.has(s.pfad)) knoten.push(seitenKnoten(s.pfad, ohneEndung(s.name), o));
  if (o.alleDateien) for (const d of kinder.filter((e) => e.art === 'datei' && !istSeitenDatei(e.name))) knoten.push(dateiKnoten(d));
  return sortieren(knoten, o.reihenfolge[ordner]);
}

function seitenKnoten(datei: RelPfad, ersatzTitel: string, o: BaumOptionen, ordner?: RelPfad, kinder: Knoten[] = []): Knoten {
  const meta = istMarkdown(datei) || istHandschrift(datei) ? o.meta(datei) : undefined;
  const k: Knoten = { id: datei, art: 'seite', titel: (istMarkdown(datei) && meta?.titel) || ersatzTitel, datei, kinder };
  if (ordner) k.ordner = ordner;
  if (meta?.symbol) k.symbol = meta.symbol;
  return k;
}

function dateiKnoten(e: Eintrag): Knoten {
  return { id: e.pfad, art: 'datei', titel: e.name, kinder: [] };
}

/** Ein Ordner ohne eigene Seite mit `heft.json` darin ist ein Heft der Handschrift (FORMAT.md). */
/** Was ein Ordner ist, an seiner Angabendatei: Heft (mit Symbol), Scanmappe, Notizkalender oder gemaltes Bild. */
function ordnerArt(inhalt: Eintrag[], o: BaumOptionen): Pick<Knoten, 'heft' | 'symbol' | 'mappe' | 'kalender' | 'malerei'> {
  const heftDatei = heftDateiIn(inhalt);
  if (heftDatei) {
    const symbol = o.meta(heftDatei.pfad)?.symbol;
    return symbol ? { heft: true, symbol } : { heft: true };
  }
  if (mappeDateiIn(inhalt)) return { mappe: true };
  if (kalenderDateiIn(inhalt)) return { kalender: true };
  if (inhalt.some((e) => e.art === 'datei' && e.name.toLowerCase() === MALEREI_DATEI)) return { malerei: true };
  return {};
}

function heftDateiIn(inhalt: Eintrag[]): Eintrag | undefined {
  return inhalt.find((e) => e.art === 'datei' && e.name.toLowerCase() === HEFT_DATEI);
}

/** Ein Ordner mit `mappe.json` ist eine Scanmappe (FORMAT.md). */
function mappeDateiIn(inhalt: Eintrag[]): Eintrag | undefined {
  return inhalt.find((e) => e.art === 'datei' && e.name.toLowerCase() === MAPPE_DATEI);
}

/** Ein Ordner mit `kalender.json` ist ein Notizkalender (FORMAT.md). */
function kalenderDateiIn(inhalt: Eintrag[]): Eintrag | undefined {
  return inhalt.find((e) => e.art === 'datei' && e.name.toLowerCase() === KALENDER_DATEI);
}

/**
 * Liegt ein Pfad als Seite in einem Heft (Handschrift in einem Ordner mit `heft.json`)? Solche Seiten kommen
 * nicht in die Suche und tragen kein Symbol. Dieselbe Regel hat der Sync-Dienst (`seiten/symbol.py`).
 */
export function heftSeitenRegel(eintraege: readonly Eintrag[]): (pfad: RelPfad) => boolean {
  const hefte = new Set(eintraege.filter((e) => e.art === 'datei' && e.name.toLowerCase() === HEFT_DATEI).map((e) => elternPfad(e.pfad)));
  return (pfad) => istHandschrift(pfad) && hefte.has(elternPfad(pfad));
}

/** `.md` vor `.markdown` vor `.txt`, damit bei Namensgleichheit die Markdown-Datei die Seite ist. */
function endungsVorrang(a: Eintrag, b: Eintrag): number {
  const rang = (e: Eintrag) => (e.name.toLowerCase().endsWith('.md') ? 0 : e.name.toLowerCase().endsWith('.markdown') ? 1 : 2);
  return rang(a) - rang(b) || natuerlich.compare(a.name, b.name);
}

/** `index.md` vor `README.md` als Text der Ordnerseite. */
function ordnerSeite(inhalt: Eintrag[]): Eintrag | undefined {
  const kandidaten = inhalt.filter((e) => e.art === 'datei' && istOrdnerSeitenName(e.name));
  return kandidaten.sort((a, b) => Number(ohneEndung(a.name).toLowerCase() !== 'index') - Number(ohneEndung(b.name).toLowerCase() !== 'index') || endungsVorrang(a, b))[0];
}

function sortieren(knoten: Knoten[], gewuenscht: string[] | undefined): Knoten[] {
  const rang = new Map((gewuenscht ?? []).map((name, i) => [name.toLowerCase(), i]));
  const position = (k: Knoten) => rang.get(knotenName(k).toLowerCase()) ?? Number.POSITIVE_INFINITY;
  return knoten.sort((a, b) => {
    const pa = position(a);
    const pb = position(b);
    if (pa !== pb) return pa - pb;
    return natuerlich.compare(a.titel, b.titel) || natuerlich.compare(knotenName(a), knotenName(b));
  });
}

/**
 * Seiten einer Geschwisterreihe, deren Titel mit einer anderen Seite derselben Reihe übereinstimmt (Groß/Klein egal),
 * etwa `probe.md` und `probe.txt`: Die Anzeige nennt bei ihnen den Dateinamen samt Endung.
 */
export function gleichnamigeSeiten(geschwister: readonly Knoten[]): Set<string> {
  const nachTitel = new Map<string, Knoten[]>();
  for (const k of geschwister) {
    if (k.art !== 'seite' || !k.datei) continue;
    const schluessel = k.titel.toLocaleLowerCase(sprache());
    nachTitel.set(schluessel, [...(nachTitel.get(schluessel) ?? []), k]);
  }
  return new Set([...nachTitel.values()].filter((liste) => liste.length > 1).flat().map((k) => k.id));
}

/** Angezeigter Name eines Knotens: der Titel, bei Gleichnamigen in derselben Reihe der Dateiname samt Endung. */
export function anzeigeTitel(k: Knoten, gleichnamig: ReadonlySet<string>): string {
  return gleichnamig.has(k.id) && k.datei ? dateiName(k.datei) : k.titel;
}

// ---- Durchlaufen ----

export function* alleKnoten(baum: Knoten[]): Generator<Knoten> {
  for (const k of baum) {
    yield k;
    yield* alleKnoten(k.kinder);
  }
}

/** Elternkette eines Knotens (ohne ihn), oder null, wenn er fehlt. */
export function elternKette(baum: Knoten[], id: string, weg: Knoten[] = []): Knoten[] | null {
  for (const k of baum) {
    if (k.id === id) return weg;
    const tiefer = elternKette(k.kinder, id, [...weg, k]);
    if (tiefer) return tiefer;
  }
  return null;
}

/** Reihenfolge nach einem Umzug: Schlüssel und Namen in verschobenen Ordnern mitnehmen. */
export function reihenfolgeUmziehen(rf: Reihenfolge, umzug: (pfad: RelPfad) => RelPfad | null): Reihenfolge {
  const neu: Reihenfolge = {};
  for (const [ordner, namen] of Object.entries(rf)) {
    const zielOrdner = ordner === '' ? '' : (umzug(ordner) ?? ordner);
    const liste: string[] = [];
    for (const name of namen) {
      const ziel = umzug(verbinden(ordner, name));
      // In einen anderen Ordner gewandert: dort ordnet der Aufrufer ein, hier fällt der Name weg.
      if (ziel && elternPfad(ziel) !== zielOrdner) continue;
      liste.push(ziel ? dateiName(ziel) : name);
    }
    const vorhanden = neu[zielOrdner] ?? [];
    neu[zielOrdner] = [...vorhanden, ...liste.filter((n) => !vorhanden.includes(n))];
  }
  return neu;
}

/** Liest `.klartext/reihenfolge.json`; Unlesbares zählt als leer. */
export function reihenfolgeLesen(text: string | null): Reihenfolge {
  if (!text) return {};
  try {
    const roh = JSON.parse(text) as unknown;
    if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return {};
    const ergebnis: Reihenfolge = {};
    for (const [ordner, namen] of Object.entries(roh as Record<string, unknown>)) {
      if (Array.isArray(namen)) ergebnis[ordner] = namen.filter((n): n is string => typeof n === 'string');
    }
    return ergebnis;
  } catch {
    return {};
  }
}

export function reihenfolgeText(rf: Reihenfolge): string {
  const sortiert = Object.fromEntries(Object.entries(rf).filter(([, n]) => n.length > 0).sort(([a], [b]) => natuerlich.compare(a, b)));
  return `${JSON.stringify(sortiert, null, 2)}\n`;
}

/**
 * Drei-Wege-Zusammenführung von `.klartext/reihenfolge.json` (Stufe 7): je Ordner wie die Seiten eines Hefts
 * (`reiheZusammenfuehren`). So bleiben Umstellungen beider Geräte (Seiten, Notizen im Stapel) und das Ergebnis ist
 * gültiges JSON; Zeile für Zeile wäre es das nicht sicher, und eine unlesbare Datei verlöre die ganze Reihenfolge. Eine
 * fehlende Basis zählt als leer; null, wenn der eigene Stand oder der beim Speicher kein JSON-Objekt ist.
 */
export function reihenfolgeZusammenfuehren(basis: string, eigen: string, fremd: string): string | null {
  const e = jsonObjekt(eigen);
  const f = jsonObjekt(fremd);
  if (!e || !f) return null;
  const b = jsonObjekt(basis) ?? {};
  const aus: Reihenfolge = {};
  for (const ordner of new Set([...Object.keys(f), ...Object.keys(e)])) {
    aus[ordner] = reiheZusammenfuehren(namenAus(b[ordner]), namenAus(e[ordner]), namenAus(f[ordner]));
  }
  return reihenfolgeText(aus);
}
