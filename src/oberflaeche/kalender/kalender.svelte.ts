/**
 * Notizkalender im offenen Bereich: `kalender.json` je Kalender gelesen und je Stand gemerkt (wie die Hefte),
 * dazu die Handlungen Anlegen, Öffnen, Blättern und Ändern der Angaben. Ein Kalender ist ein Ordner unter `Kalender/`;
 * jede Doppelseite ist eine gewöhnliche Handschrift-Datei darin (`<schlüssel>.handschrift.svg`), angelegt beim ersten
 * Öffnen und geöffnet über die Schreibseite, die im Kalender ihre eigene Gestalt zeigt (`KalenderKopf.svelte`).
 *
 * Je Jahr gibt es genau einen Kalender. Ab drei Monaten vor dem Ende des jüngsten legt MarkdownCraft den nächsten von selbst
 * an (`fortsetzen`), mit denselben Einstellungen, den Geburtstagen und den jährlichen Einträgen.
 */
import { SvelteMap } from 'svelte/reactivity';
import type { RelPfad } from '../../ablage/schnittstelle';
import { blattSchreiben } from '../../handschrift/format/svg';
import { neuesBlatt } from '../../handschrift/modell';
import { folgejahr, fortsetzenAb, jahrName, kalenderLesen, kalenderNeu, kalenderSchreiben, type KalenderAngaben, type KalenderWahl } from '../../kalender/angaben';
import { DOPPELSEITE } from '../../kalender/aufbau';
import { heute, type Tag } from '../../kalender/datum';
import { doppelseiteFuer, doppelseiten, schluesselAus, seitenDatei, type Doppelseite } from '../../kalender/seiten';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { ereignisse } from '../../kern/ereignisse';
import { dateiName, elternPfad, KALENDER_DATEI, KALENDER_ORDNER, verbinden } from '../../kern/pfade';
import type { Knoten } from '../../kern/vertrag';
import { T } from '../../texte/huelle';
import * as aktion from '../dienste/aktionen';
import { fehlerText } from '../logik/fehler';
import { melden } from '../zustand/meldungen.svelte';
import { dialogOeffnen } from '../zustand/dialoge.svelte';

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
export async function kalenderAendern(ordner: RelPfad, aendern: (k: KalenderAngaben) => KalenderAngaben): Promise<KalenderAngaben | null> {
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich) return null;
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
      const angaben = gilt.ok ? gilt.kalender : neu;
      kalender.setzen(ordner, angaben);
      return angaben;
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

/** Neuer Kalender nach der Wahl im Dialog, mit übernommenen Einträgen (Geburtstage des Vorjahrs); er öffnet gleich. */
export async function kalenderAnlegen(wahl: KalenderWahl, uebernehmen: KalenderAngaben['eintraege'] = {}): Promise<boolean> {
  const ordner = await anlegen(kalenderNeu(wahl, uebernehmen));
  return ordner ? kalenderOeffnen(ordner) : false;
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

/** Der Kalender, den die Seitenleiste öffnet: der des laufenden Jahres, sonst der jüngere davor, sonst der nächste. */
export async function aktuellerKalender(jetzt: Date = new Date()): Promise<RelPfad | null> {
  const jahre = [...(await belegteJahre()).entries()].sort(([a], [b]) => a - b);
  const jahr = jetzt.getFullYear();
  const passend = jahre.filter(([j]) => j <= jahr).at(-1) ?? jahre[0];
  return passend?.[1] ?? null;
}

/** Öffnet den aktuellen Kalender (Seitenleiste); ohne Kalender den Dialog zum Anlegen. */
export async function kalenderZeigen(): Promise<void> {
  const ordner = await aktuellerKalender();
  if (ordner) await kalenderOeffnen(ordner);
  else dialogOeffnen({ art: 'kalender' });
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

// ---------- Fortsetzen ----------

/**
 * Ab drei Monaten vor dem Ende des jüngsten Kalenders entsteht der des Folgejahrs von selbst, wenn es ihn nicht schon
 * gibt; eine Meldung sagt es. Läuft beim Öffnen eines Bereichs, in dem geschrieben werden darf.
 */
export async function fortsetzen(jetzt: Date = new Date()): Promise<void> {
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich?.faehigkeiten.schreiben) return;
  const jahre = await belegteJahre();
  if (!jahre.size) return;
  const juengstes = Math.max(...jahre.keys());
  const k = await kalender.laden(jahre.get(juengstes) as RelPfad);
  if (!k || heute(jetzt) < fortsetzenAb(k) || jahre.has(k.jahr + 1)) return;
  const neu = folgejahr(k, jetzt.getTime());
  if (await anlegen(neu)) melden(T.kalender.fortgesetzt(jahrName(neu)), 'erfolg');
}

ereignisse.an('bereichGeoeffnet', () => {
  void fortsetzen();
});
