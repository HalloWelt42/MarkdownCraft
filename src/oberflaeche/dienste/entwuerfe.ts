/**
 * Entwürfe über das Neuladen: Steht noch ein Entwurf in einem Feld der offenen Seite, merkt sich die
 * App ihn, damit er ein Neuladen, das Schließen des Tabs oder ein Beenden ohne Rückfrage übersteht. Nach dem Laden
 * steht er wieder im Feld, noch nicht übernommen. Abwarten lässt sich beim Verlassen nichts, darum wird nichts
 * übernommen oder gespeichert, nur gemerkt. Einen Hinweis des Browsers gibt es dafür nicht.
 *
 * Wo: im Browser im Speicher des Tabs (jeder Tab hat seine Seite), in der App dauerhaft (sie hat nur ein Fenster). Der
 * Speicher des Tabs übersteht dort ein Beenden nicht, und Dock "Beenden", Abmelden und Herunterfahren beenden die App,
 * ohne sie zu fragen (`src-tauri/src/beenden.rs`); mit dem dauerhaften Speicher kommt der Entwurf beim nächsten Start
 * nach derselben Regel zurück.
 *
 * Wann: Der Speicher hält, was gerade in den Feldern steht, dazu, was nach dem Laden noch auf sein Feld wartet. Gemerkt
 * wird nach jeder Eingabe, jedem Loslassen einer Taste oder des Zeigers und jedem Fokuswechsel (kurz danach, in einem
 * Zug), beim Verlassen (`pagehide`, synchron) und sobald der Tab in den Hintergrund geht (`visibilitychange`: iOS
 * verwirft Tabs im Hintergrund, ohne dass `pagehide` kommt). Vor dem Beenden der App schließt sie alle Eingaben ab und
 * merkt dann, dass nichts mehr offen ist (`entwuerfeMerken`).
 *
 * Felder sind die des Seitenkopfs (Titel, Schlagwort-Eingabe, Werte und neue Eigenschaft der Karte Eigenschaften:
 * Enter übernimmt, Esc verwirft) und der Editor mit seinen offenen Eingaben (Formelfeld, Formel-Werkstatt, Quelltext
 * von Diagramm und SVG, Rohblock; `editor/eingaben.ts`).
 *
 * Gemerkt wird die offene Seite mit Bereich und Pfad und je Feld sein Entwurf (offen ist immer nur eine Seite). Er
 * gilt nur für dieselbe Seite: Meldet sich nach dem Laden das erste Feld auf einer anderen Seite an (die alte ist
 * umbenannt oder weg, eine andere ist geöffnet), wird er still verworfen. Ein Feld meldet sich erst an, wenn es
 * bearbeitbar ist. Solange keines bearbeitbar ist (Lesen, Startseite), wartet der Entwurf, auch über einen Umweg durch
 * andere Seiten in Lesen; er kommt dann nur dorthin zurück, wo er hingehört (gleiche Seite, im Editor dazu derselbe
 * Knoten mit derselben Quelle an derselben Stelle).
 *
 * Ein Entwurf setzt auf einem Stand auf (dem gespeicherten Wert, dem Titel, den Schlagwörtern). Den merkt sich die App
 * mit ihm; steht nach dem Laden ein anderer da (inzwischen auf einem anderen Gerät geändert), entfällt der Entwurf
 * still und überschreibt nichts Neueres.
 *
 * Gemerkt ist nur, was noch offen ist: Übernimmt oder verwirft die Pforte (`verlassen.ts`) die Eingaben, merkt sie das
 * gleich, auch ohne eine Eingabe danach (etwa über das Menü der App); das Schließen des Bereichs vergisst alles
 * (`entwuerfeVergessen`). Lässt sich ein Entwurf nicht ablegen (Speicher voll), geht der alte mit weg, damit nie ein
 * veralteter zurückkommt.
 *
 * Eine Stelle für alle Felder: Jedes meldet sich mit `entwurfAnmelden` an und sagt nur, wie sein Entwurf zu lesen, zu
 * setzen und aus dem Speicher zu prüfen ist und auf welchem Stand er aufsetzt.
 */
import type { RelPfad } from '../../ablage/schnittstelle';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { dokumente } from '../../kern/dokument.svelte';
import { ermittleUmgebung, jeUmgebung, type Umgebung } from '../../kern/umgebung';

/** Ein Entwurf in einem Textfeld und ob das Feld den Fokus hatte. */
export interface Textentwurf {
  readonly text: string;
  readonly fokus: boolean;
}

/** Ein Feld der offenen Seite, dessen Entwurf das Neuladen übersteht. */
export interface EntwurfFeld<W> {
  /** Eindeutig auf einer Seite, etwa `titel`, `schlagwort`, `wert:<Name>`, `liste:<Name>` oder `editor`. */
  readonly kennung: string;
  /** Der Entwurf, solange er nicht übernommen ist; sonst null. */
  lesen(): W | null;
  /** Setzt einen gemerkten Entwurf ins Feld, noch nicht übernommen. */
  setzen(entwurf: W): void;
  /** Liest, was für dieses Feld gemerkt ist; Unbrauchbares ist null. */
  pruefen(gemerkt: unknown): W | null;
  /**
   * Der übernommene Stand, auf dem ein Entwurf aufsetzt (etwa der gespeicherte Wert), als JSON-Wert. Ein gemerkter
   * Entwurf kommt nur zurück, wenn er noch derselbe ist. null: Er setzt auf nichts auf (eine neue Eigenschaft), oder
   * der Entwurf trägt seinen Stand selbst (der Editor je Eingabe, `editor/eingaben.ts`).
   */
  ausgang(): unknown;
}

/** `pruefen` der Textfelder: ein Text, dazu, ob das Feld den Fokus hatte. */
export function textentwurf(gemerkt: unknown): Textentwurf | null {
  const { text, fokus } = (gemerkt ?? {}) as Record<string, unknown>;
  return typeof text === 'string' ? { text, fokus: fokus === true } : null;
}

/** Je Feld gemerkt: der Entwurf und der Stand, auf dem er aufsetzt. */
interface FeldGemerkt {
  entwurf: unknown;
  ausgang: unknown;
}

/** Was gemerkt ist: die Seite und je Feld ihr Entwurf. */
interface Gemerkt {
  bereich: string;
  pfad: RelPfad;
  felder: Record<string, FeldGemerkt>;
}

const SCHLUESSEL = 'klartext.entwuerfe';

const felder = new Set<EntwurfFeld<unknown>>();
/** Nach dem Laden gemerkt und noch nicht wieder in seinen Feldern. */
let wartend: Gemerkt | null = null;

/**
 * Meldet ein Feld der offenen Seite an. Steht nach dem Laden ein Entwurf für dieses Feld dieser Seite bereit, setzt es
 * ihn gleich. Liefert die Abmeldung.
 */
export function entwurfAnmelden<W>(feld: EntwurfFeld<W>): () => void {
  const eingetragen = feld as EntwurfFeld<unknown>;
  felder.add(eingetragen);
  wiederherstellen(eingetragen);
  return () => felder.delete(eingetragen);
}

/**
 * Beim Start der App: holt, was beim letzten Mal gemerkt wurde, und merkt von nun an die Entwürfe. Im Speicher bleibt
 * es, bis die Felder es wieder halten oder es verworfen ist.
 */
export function entwuerfeAnbinden(fenster: Window = window, umgebung: Umgebung = ermittleUmgebung()): () => void {
  speicherArt = jeUmgebung(SPEICHER, umgebung);
  speicherFenster = fenster;
  wartend = holen();
  const dok = fenster.document;
  fenster.addEventListener('pagehide', entwuerfeMerken);
  dok.addEventListener('visibilitychange', entwuerfeMerken);
  for (const art of BEI) dok.addEventListener(art, merkenBald, { capture: true });
  return () => {
    clearTimeout(geplant);
    fenster.removeEventListener('pagehide', entwuerfeMerken);
    dok.removeEventListener('visibilitychange', entwuerfeMerken);
    for (const art of BEI) dok.removeEventListener(art, merkenBald, { capture: true });
  };
}

/** Wonach ein Entwurf neu oder weg sein kann: Eingabe, Taste (Enter, Esc), Zeiger (anderswo hin), Fokus. */
const BEI = ['input', 'keyup', 'pointerup', 'focusout'] as const;

let geplant: ReturnType<typeof setTimeout> | undefined;

/** Merkt kurz danach, wenn die Felder ihren Stand haben (etwa der Code-Editor nach seiner Eingabe); mehrere in einem Zug. */
function merkenBald(): void {
  clearTimeout(geplant);
  geplant = setTimeout(entwuerfeMerken, 0);
}

function offeneSeite(): { bereich: string; pfad: RelPfad } | null {
  const bereich = arbeitsbereich.zustand.bereich?.id;
  const pfad = dokumente.zustand.aktuell?.pfad;
  return bereich && pfad ? { bereich, pfad } : null;
}

function wiederherstellen(feld: EntwurfFeld<unknown>): void {
  if (!wartend) return;
  const seite = offeneSeite();
  if (!seite || seite.bereich !== wartend.bereich || seite.pfad !== wartend.pfad) {
    wartend = null;
    entwuerfeMerken();
    return;
  }
  const gemerkt = wartend.felder[feld.kennung];
  if (!gemerkt) return;
  delete wartend.felder[feld.kennung];
  const entwurf = gleicherStand(gemerkt.ausgang, feld.ausgang()) ? feld.pruefen(gemerkt.entwurf) : null;
  if (entwurf !== null) feld.setzen(entwurf);
  entwuerfeMerken();
}

/** Ist der Stand noch derselbe wie beim Merken? Verglichen wird, wie er gemerkt wird (als JSON). */
function gleicherStand(gemerkt: unknown, jetzt: unknown): boolean {
  return JSON.stringify(gemerkt ?? null) === JSON.stringify(jetzt ?? null);
}

/** Beim Schließen des Bereichs: Was gemerkt ist, gilt nicht mehr, auch was noch auf seine Felder wartet. */
export function entwuerfeVergessen(): void {
  wartend = null;
  entwuerfeMerken();
}

/**
 * Legt ab, was die Felder der offenen Seite gerade halten, mit dem, was für sie noch auf seine Felder wartet; ohne
 * Entwurf, was noch wartet; ohne beides nichts.
 */
export function entwuerfeMerken(): void {
  clearTimeout(geplant);
  const seite = offeneSeite();
  const jetzt: Record<string, FeldGemerkt> = {};
  for (const feld of felder) {
    const entwurf = feld.lesen();
    if (entwurf !== null) jetzt[feld.kennung] = { entwurf, ausgang: feld.ausgang() ?? null };
  }
  if (!seite || Object.keys(jetzt).length === 0) return ablegen(wartend && Object.keys(wartend.felder).length ? wartend : null);
  const gleich = wartend !== null && wartend.bereich === seite.bereich && wartend.pfad === seite.pfad;
  ablegen({ ...seite, felder: { ...(gleich ? wartend?.felder : {}), ...jetzt } });
}

// ---------- Speicher ----------

/** Im Browser der Speicher des Tabs, in der App der dauerhafte (siehe oben). */
const SPEICHER = { browser: 'sessionStorage', tauri: 'localStorage' } as const;
let speicherArt: (typeof SPEICHER)[Umgebung] = SPEICHER.browser;
let speicherFenster: Window | null = null;

function speicher(): Storage | null {
  try {
    return (speicherFenster ?? globalThis)[speicherArt] ?? null;
  } catch {
    return null;
  }
}

/** Legt ab oder entfernt; geht das Ablegen nicht (Speicher voll), geht auch der alte Stand weg, er wäre veraltet. */
function ablegen(gemerkt: Gemerkt | null): void {
  const ziel = speicher();
  try {
    if (gemerkt) return ziel?.setItem(SCHLUESSEL, JSON.stringify(gemerkt));
  } catch {
    /* nicht speicherbar: Der Entwurf geht verloren wie ohne Merken */
  }
  try {
    ziel?.removeItem(SCHLUESSEL);
  } catch {
    /* nicht erreichbar: Dann ist dort auch nichts zu entfernen */
  }
}

/** Liest, was gemerkt ist; Unbrauchbares gilt als nichts und geht weg. Die Entwürfe prüft jedes Feld selbst. */
function holen(): Gemerkt | null {
  let roh: unknown;
  try {
    roh = JSON.parse(speicher()?.getItem(SCHLUESSEL) ?? 'null');
  } catch {
    roh = null;
  }
  const gemerkt = gemerktPruefen(roh);
  if (!gemerkt) ablegen(null);
  return gemerkt;
}

function gemerktPruefen(wert: unknown): Gemerkt | null {
  if (!wert || typeof wert !== 'object') return null;
  const { bereich, pfad, felder: roh } = wert as Record<string, unknown>;
  if (typeof bereich !== 'string' || typeof pfad !== 'string' || !roh || typeof roh !== 'object' || Array.isArray(roh)) return null;
  const felder: Record<string, FeldGemerkt> = {};
  for (const [kennung, eintrag] of Object.entries(roh as Record<string, unknown>)) {
    if (eintrag && typeof eintrag === 'object' && 'entwurf' in eintrag) {
      const { entwurf, ausgang } = eintrag as Record<string, unknown>;
      felder[kennung] = { entwurf, ausgang: ausgang ?? null };
    }
  }
  return { bereich, pfad, felder };
}
