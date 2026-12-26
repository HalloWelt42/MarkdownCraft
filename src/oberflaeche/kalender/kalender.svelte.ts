/**
 * Notizkalender im offenen Bereich: `kalender.json` je Kalender gelesen und je Stand gemerkt (wie die Hefte),
 * dazu die Handlungen Anlegen, Öffnen, Blättern und Ändern der Angaben. Ein Kalender ist ein Ordner unter `Kalender/`;
 * jede Doppelseite ist eine gewöhnliche Handschrift-Datei darin (`<schlüssel>.handschrift.svg`), angelegt beim ersten
 * Öffnen und geöffnet über die Schreibseite, die im Kalender ihre eigene Gestalt zeigt (`KalenderKopf.svelte`).
 *
 * Je Jahr gibt es genau einen Kalender. Alle liegen im gemeinsamen Kalender-Bereich (`kalenderbereich.svelte.ts`);
 * dort entsteht ein Jahr beim ersten Öffnen, mit den Einstellungen und jährlichen Einträgen des Vorjahrs.
 */
import { angabenZurueck, gleicheWerte } from '../../kalender/zuruecknehmen';
import type { Nebenschritt } from '../../handschrift/nebenverlauf';
import { SvelteMap } from 'svelte/reactivity';
import type { Arbeitsbereich, RelPfad } from '../../ablage/schnittstelle';
import { blattSchreiben } from '../../handschrift/format/svg';
import { neuesBlatt } from '../../handschrift/modell';
import { jahrName, kalenderLesen, kalenderSchreiben, type KalenderAngaben } from '../../kalender/angaben';
import { DOPPELSEITE } from '../../kalender/aufbau';
import { heute, type Tag } from '../../kalender/datum';
import { doppelseiteFuer, doppelseiten, schluesselAus, seitenDatei, type Doppelseite } from '../../kalender/seiten';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { dateiName, elternPfad, KALENDER_DATEI, KALENDER_ORDNER, verbinden } from '../../kern/pfade';
import type { Knoten } from '../../kern/vertrag';
import { T } from '../../texte/huelle';
import * as aktion from '../dienste/aktionen';
import { fehlerText } from '../logik/fehler';
import { melden } from '../zustand/meldungen.svelte';

export function kalenderDatei(ordner: RelPfad): RelPfad {
  return verbinden(ordner, KALENDER_DATEI);
}

interface Gelesen {
  schluessel: string;
  /** null: keine oder keine lesbare `kalender.json`. */
  angaben: KalenderAngaben | null;
}

/** Wo eine offene Doppelseite liegt: ihr Kalender, alle Doppelseiten und ihre Stelle. */
export interface KalenderUmgebung {
  ordner: RelPfad;
  angaben: KalenderAngaben;
  seiten: Doppelseite[];
  index: number;
  doppelseite: Doppelseite;
}

/** Alle Kalender in diesen Knoten und darunter (ein Kalender enthält keinen weiteren). */
export function alleKalenderIn(baum: readonly Knoten[]): Knoten[] {
  const aus: Knoten[] = [];
  const gehen = (liste: readonly Knoten[]) => {
    for (const k of liste) {
      if (k.kalender && k.ordner) aus.push(k);
      else gehen(k.kinder);
    }
  };
  gehen(baum);
  return aus;
}

class Kalender {
  private readonly gelesen = new SvelteMap<RelPfad, Gelesen>();
  private readonly laufend = new Map<string, Promise<KalenderAngaben | null>>();
  /** Doppelseiten je Kalender und Stand (die Folge zu bilden kostet bei Tagesseiten einige hundert Einträge). */
  private readonly folgen = new WeakMap<KalenderAngaben, Doppelseite[]>();

  private schluessel(ordner: RelPfad): string {
    const bereich = arbeitsbereich.zustand.bereich?.id ?? '';
    const f = arbeitsbereich.fassungVon(kalenderDatei(ordner));
    return `${bereich}|${ordner}|${f ? `${f.geaendert}:${f.groesse}` : 'neu'}`;
  }

  /** Angaben im aktuellen Stand, reaktiv; fehlen sie oder sind sie alt, wird gelesen (die alten gelten so lange). */
  von(ordner: RelPfad): KalenderAngaben | null | undefined {
    const schluessel = this.schluessel(ordner);
    const da = this.gelesen.get(ordner);
    if (da?.schluessel !== schluessel) queueMicrotask(() => void this.lesen(ordner, schluessel));
    const bereich = arbeitsbereich.zustand.bereich?.id ?? '';
    return da && da.schluessel.startsWith(`${bereich}|`) ? da.angaben : undefined;
  }

  async laden(ordner: RelPfad): Promise<KalenderAngaben | null> {
    const schluessel = this.schluessel(ordner);
    const da = this.gelesen.get(ordner);
    if (da?.schluessel === schluessel) return da.angaben;
    return this.lesen(ordner, schluessel);
  }

  /** Eigene Änderung: gilt sofort, bis die nächste Auflistung den neuen Stand der Datei bringt. */
  setzen(ordner: RelPfad, angaben: KalenderAngaben): void {
    this.gelesen.set(ordner, { schluessel: this.schluessel(ordner), angaben });
  }

  private lesen(ordner: RelPfad, schluessel: string): Promise<KalenderAngaben | null> {
    const laeuft = this.laufend.get(schluessel);
    if (laeuft) return laeuft;
    const arbeit = (async () => {
      const bereich = arbeitsbereich.zustand.bereich;
      if (!bereich) return null;
      const r = await bereich.leseText(kalenderDatei(ordner));
      const k = r.ok ? kalenderLesen(r.wert.text) : null;
      const angaben = k?.ok ? k.kalender : null;
      if (arbeitsbereich.zustand.bereich === bereich) this.gelesen.set(ordner, { schluessel, angaben });
      return angaben;
    })();
    this.laufend.set(schluessel, arbeit);
    void arbeit.finally(() => this.laufend.delete(schluessel));
    return arbeit;
  }

  seiten(k: KalenderAngaben): Doppelseite[] {
    let s = this.folgen.get(k);
    if (!s) {
      s = doppelseiten(k);
      this.folgen.set(k, s);
    }
    return s;
  }

  /** Alle Kalender des Bereichs (Knoten mit `kalender.json`). */
  alle(): Knoten[] {
    return alleKalenderIn(arbeitsbereich.zustand.baum);
  }

  /** Kalender, Doppelseiten und Stelle, wenn die Datei eine Doppelseite eines Kalenders ist (reaktiv). */
  umgebung(datei: RelPfad): KalenderUmgebung | undefined {
    const ordner = elternPfad(datei);
    if (!ordner || !arbeitsbereich.knoten(ordner)?.kalender) return undefined;
    const schluessel = schluesselAus(dateiName(datei));
    const angaben = schluessel ? this.von(ordner) : undefined;
    if (!schluessel || !angaben) return undefined;
    const seiten = this.seiten(angaben);
    const index = seiten.findIndex((d) => d.schluessel === schluessel);
    return index < 0 ? undefined : { ordner, angaben, seiten, index, doppelseite: seiten[index] };
  }
}

export const kalender = new Kalender();

// ---------- Ändern ----------

/**
 * Liest `kalender.json`, wendet `aendern` an und schreibt mit dem gelesenen Stand; hat ein anderes Gerät inzwischen
 * geschrieben, wird einmal neu gelesen und neu angewandt. Eine unlesbare Datei überschreibt MarkdownCraft nie.
 */
/**
 * Wohin eine Änderung als Schritt für Rückgängig geht: die offene Kalenderseite meldet sich hier an, damit
 * ein getippter Eintrag mit derselben Taste zurückgeht wie ein Strich.
 */
let schrittZiel: { wer: object; melden: (schritt: Nebenschritt) => void } | null = null;

export function kalenderSchritteAnmelden(wer: object, melden: (schritt: Nebenschritt) => void): () => void {
  schrittZiel = { wer, melden };
  return () => {
    if (schrittZiel?.wer === wer) schrittZiel = null;
  };
}

export async function kalenderAendern(ordner: RelPfad, aendern: (k: KalenderAngaben) => KalenderAngaben, merken = true): Promise<KalenderAngaben | null> {
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich) return null;
  const erg = await angabenAendernIn(bereich, ordner, aendern);
  if (!erg) return null;
  const { vorher, angaben } = erg;
  kalender.setzen(ordner, angaben);
  if (merken && schrittZiel && !gleicheWerte(vorher, angaben)) {
    schrittZiel.melden({
      zurueck: () => void kalenderAendern(ordner, (jetzt) => angabenZurueck(jetzt, angaben, vorher), false),
      tun: () => void kalenderAendern(ordner, (jetzt) => angabenZurueck(jetzt, vorher, angaben), false),
    });
  }
  return angaben;
}

/**
 * Ändert `kalender.json` in einem beliebigen Bereich, auch einem, der nicht offen ist (die Mitschrift entsteht
 * im Bereich, aus dem man kam, und kommt danach an den Eintrag). Bei einem Konflikt einmal neu auf dem frischen Stand.
 */
export async function angabenAendernIn(
  bereich: Arbeitsbereich, ordner: RelPfad, aendern: (k: KalenderAngaben) => KalenderAngaben,
): Promise<{ vorher: KalenderAngaben; angaben: KalenderAngaben } | null> {
  const datei = kalenderDatei(ordner);
  for (let versuch = 0; versuch < 2; versuch++) {
    const r = await bereich.leseText(datei);
    if (!r.ok) {
      melden(fehlerText(r.fehler, 'speichern'), 'fehler');
      return null;
    }
    const k = kalenderLesen(r.wert.text);
    if (!k.ok) {
      melden(T.kalender.unlesbar(dateiName(ordner)), 'fehler');
      return null;
    }
    const neu = aendern(k.kalender);
    const text = kalenderSchreiben(neu);
    const w = await bereich.schreibeText(datei, text, { erwartet: r.wert.fassung, basisText: r.wert.text });
    if (w.ok) {
      const gilt = w.wert.text && w.wert.text !== text ? kalenderLesen(w.wert.text) : { ok: true as const, kalender: neu };
      return { vorher: k.kalender, angaben: gilt.ok ? gilt.kalender : neu };
    }
    if (w.fehler.art !== 'konflikt') {
      melden(fehlerText(w.fehler, 'speichern'), 'fehler');
      return null;
    }
  }
  melden(T.kalender.geaendert, 'fehler');
  return null;
}

// ---------- Anlegen ----------

/** Ordner `Kalender/` des Bereichs, angelegt, wenn er fehlt. */
async function kalenderWurzel(): Promise<string | null> {
  const da = arbeitsbereich.knoten(KALENDER_ORDNER);
  if (da) return da.id;
  const erg = await arbeitsbereich.ordnerAnlegen(null, KALENDER_ORDNER);
  if (!erg.ok) {
    melden(fehlerText(erg.fehler, 'anlegen'), 'fehler');
    return null;
  }
  return arbeitsbereich.knoten(KALENDER_ORDNER)?.id ?? null;
}

/** Jahre, für die es schon einen Kalender gibt (gelesen, wo nötig). */
export async function belegteJahre(): Promise<Map<number, RelPfad>> {
  const jahre = new Map<number, RelPfad>();
  for (const k of kalender.alle()) {
    const a = await kalender.laden(k.ordner as RelPfad);
    if (a) jahre.set(a.jahr, k.ordner as RelPfad);
  }
  return jahre;
}

/** Legt einen Kalender an, ohne ihn zu öffnen; null, wenn es für das Jahr schon einen gibt oder es scheitert. */
async function anlegen(angaben: KalenderAngaben): Promise<RelPfad | null> {
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich) return null;
  if ((await belegteJahre()).has(angaben.jahr)) {
    melden(T.kalender.gibtEs(jahrName(angaben)), 'info');
    return null;
  }
  const wurzel = await kalenderWurzel();
  if (!wurzel) return null;
  const ordner = await arbeitsbereich.ordnerAnlegen(wurzel, T.kalender.ordnerName(jahrName(angaben)), 'ordner');
  if (!ordner.ok) {
    melden(fehlerText(ordner.fehler, 'anlegen'), 'fehler');
    return null;
  }
  const w = await bereich.schreibeText(kalenderDatei(ordner.wert), kalenderSchreiben(angaben), { neu: true });
  await arbeitsbereich.neuLaden();
  if (!w.ok) {
    melden(fehlerText(w.fehler, 'anlegen'), 'fehler');
    return null;
  }
  kalender.setzen(ordner.wert, angaben);
  return ordner.wert;
}

/** Legt einen Kalender an, ohne ihn zu öffnen (das fehlende Jahr entsteht beim ersten Öffnen). */
export function kalenderAnlegenStill(angaben: KalenderAngaben): Promise<RelPfad | null> {
  return anlegen(angaben);
}


// ---------- Öffnen und Blättern ----------

/** Datei einer Doppelseite, angelegt (leer, in der Größe zweier A5-Seiten), wenn es sie noch nicht gibt. */
async function doppelseiteBereit(ordner: RelPfad, d: Doppelseite): Promise<RelPfad | null> {
  const datei = verbinden(ordner, seitenDatei(d.schluessel));
  if (arbeitsbereich.knoten(datei)) return datei;
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich) return null;
  const blatt = neuesBlatt({ vorlage: 'blanko', sorte: 'app', struktur: 'glatt', werte: {} });
  blatt.breite = DOPPELSEITE.breite;
  blatt.hoehe = DOPPELSEITE.hoehe;
  blatt.fest = true;
  const w = await bereich.schreibeText(datei, blattSchreiben(blatt), { neu: true });
  // Hat ein anderes Gerät sie eben angelegt, gilt seine.
  if (!w.ok && w.fehler.art !== 'konflikt') {
    melden(fehlerText(w.fehler, 'anlegen'), 'fehler');
    return null;
  }
  await arbeitsbereich.neuLaden();
  return datei;
}

/** Öffnet die Doppelseite mit dem Tag `tag` (ohne: heute, außerhalb des Kalenders die erste). */
export async function kalenderOeffnen(ordner: RelPfad, tag?: Tag): Promise<boolean> {
  const angaben = await kalender.laden(ordner);
  if (!angaben) {
    melden(T.kalender.unlesbar(dateiName(ordner)), 'fehler');
    return false;
  }
  const seiten = kalender.seiten(angaben);
  const d = doppelseiteFuer(seiten, tag ?? heute()) ?? seiten[0];
  return doppelseiteOeffnen(ordner, d);
}

export async function doppelseiteOeffnen(ordner: RelPfad, d: Doppelseite): Promise<boolean> {
  const datei = await doppelseiteBereit(ordner, d);
  return datei ? aktion.seiteOeffnen(datei) : false;
}

/** Nächste (1) oder vorige (-1) Doppelseite der offenen. */
export async function blaettern(datei: RelPfad, richtung: 1 | -1): Promise<boolean> {
  const u = kalender.umgebung(datei);
  const ziel = u?.seiten[u.index + richtung];
  return u && ziel ? doppelseiteOeffnen(u.ordner, ziel) : false;
}
