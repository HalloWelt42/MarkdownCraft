/**
 * Ein Kalender für alle Bereiche: Je Speicher (Cloud, NAS, Browser, App) liegen alle Kalender in einem
 * eigenen Bereich "Kalender". MarkdownCraft erkennt ihn an der Marke in seiner Wurzel (`KALENDER_MARKE`), legt ihn beim
 * ersten Öffnen eines Kalenders von selbst an und zeigt ihn nicht unter den Bereichen: Hinein geht es immer über die
 * Übersicht. Jede Übersicht liest die Kalender von dort (`lesen`); ein Buch öffnet den Kalender (`oeffnen`), "Zurück"
 * führt in den Bereich, aus dem man kam (`zurueck`).
 *
 * Das laufende Jahr steht immer als Buch da, ab drei Monaten vor seinem Ende auch das nächste. Fehlt ein Kalender,
 * entsteht er beim ersten Öffnen, ohne Dialog (`jahrBereit`). Kalender, die noch in einem anderen Bereich liegen (vor
 * angelegt), ziehen erst nach einer Vorschau und Bestätigung um (`umziehen`).
 *
 * Mitschriften und Mappen eines Eintrags liegen im Bereich, aus dem man kam (`Eintrag.ort`): Beim Hineingehen merkt
 * sich der Kalender diesen Bereich mit seinen Mappen (`heim`); Öffnen und Anlegen wechseln dorthin.
 */
import type { Arbeitsbereich, RelPfad } from '../../ablage/schnittstelle';
import { kalenderLesen, kalenderSchreiben, type Eintrag, type EintragOrt, type KalenderAngaben } from '../../kalender/angaben';
import { angabenFuerJahr, jahreDerUebersicht, KALENDER_BEREICH_NAME, KALENDER_MARKE, KALENDER_MARKE_TEXT } from '../../kalender/bereich';
import type { Tag } from '../../kalender/datum';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { dateiName, KALENDER_DATEI, KALENDER_ORDNER, verbinden } from '../../kern/pfade';
import type { Knoten } from '../../kern/vertrag';
import { T } from '../../texte/huelle';
import * as aktion from '../dienste/aktionen';
import { ablageVon, LOKAL } from '../dienste/ablage';
import { fehlerText } from '../logik/fehler';
import { melden } from '../zustand/meldungen.svelte';
import { bestaetigen } from '../zustand/dialoge.svelte';
import { sitzung } from '../zustand/sitzung.svelte';
import { kalenderKennung } from './kalenderkennung.svelte';
import { alleKalenderIn, angabenAendernIn, belegteJahre, kalender, kalenderAnlegenStill, kalenderDatei, kalenderOeffnen } from './kalender.svelte';
import { bestandBilden } from '../../uebersicht/bestand';
import { umschlaege } from '../uebersicht/umschlaege.svelte';

/** Ein Buch der Übersicht: der Kalender eines Jahres, `ordner` fehlt, solange er noch nicht angelegt ist. */
export interface KalenderBuchEintrag {
  jahr: number;
  angaben: KalenderAngaben;
  ordner?: RelPfad;
}

/** Mappe des Herkunftsbereichs, gemerkt beim Hineingehen (der Kalender selbst hat keine Mappen). */
export interface HeimMappe {
  pfad: string;
  titel: string;
  farbe: string;
}

interface Herkunft {
  speicher: string;
  bereich: string;
  name: string;
  mappen: HeimMappe[];
}

/** Herkunft bleibt für den Tab gemerkt, damit "Zurück" auch nach dem Neuladen in den richtigen Bereich führt. */
const HERKUNFT = 'markdowncraft.kalender.herkunft';

function herkunftLesen(): Herkunft | null {
  try {
    const h: unknown = JSON.parse(globalThis.sessionStorage?.getItem(HERKUNFT) ?? 'null');
    const g = h as Partial<Herkunft> | null;
    if (g && typeof g.speicher === 'string' && typeof g.bereich === 'string') {
      return { speicher: g.speicher, bereich: g.bereich, name: typeof g.name === 'string' ? g.name : '', mappen: Array.isArray(g.mappen) ? g.mappen : [] };
    }
  } catch {
    // Unlesbar gilt wie nicht gemerkt.
  }
  return null;
}

function herkunftMerken(h: Herkunft | null): void {
  try {
    if (h) globalThis.sessionStorage?.setItem(HERKUNFT, JSON.stringify(h));
    else globalThis.sessionStorage?.removeItem(HERKUNFT);
  } catch {
    // Ohne Speicher im Browser gilt sie bis zum Neuladen.
  }
}

const kalenderName = (): string => KALENDER_BEREICH_NAME;

class KalenderBereich {
  /** Bücher für die Übersicht, ältere zuerst. */
  buecher = $state.raw<KalenderBuchEintrag[]>([]);
  /** Aus diesem Bereich kam man in den Kalender; "Zurück" führt in seine Übersicht. */
  herkunft = $state<Herkunft | null>(herkunftLesen());
  /** Kennung des Kalender-Bereichs je Speicher, sobald gefunden. */
  private readonly kennungen = new Map<string, string>();
  private lesend: Promise<void> | null = null;

  private get speicher(): string {
    return sitzung.speicher ?? LOKAL;
  }

  /** Ist dieser Bereich der Kalender-Bereich? Sobald MarkdownCraft ihn einmal über die Marke gefunden hat. */
  ist(bereich: Pick<Arbeitsbereich, 'id' | 'name'> | null | undefined): boolean {
    return kalenderKennung.ist(bereich);
  }

  /** Sucht den Kalender-Bereich des Speichers einmal, damit `ist` ihn auch unter anderem Namen erkennt. */
  async kennungLaden(speicher: string = this.speicher): Promise<void> {
    if (this.kennungen.has(speicher)) return;
    (await this.zugang(speicher, false))?.schliessen();
  }

  /** Öffnet den Kalender-Bereich des Speichers als eigenen Zugang (nicht als offenen Bereich); `anlegen` legt ihn an. */
  private async zugang(speicher: string, anlegen: boolean): Promise<Arbeitsbereich | null> {
    const quelle = ablageVon(speicher);
    if (!quelle) return null;
    // Erkannt wird er an der Marke. In Frage kommen Bereiche, die MarkdownCraft schon als Kalender kennt (auch umbenannt),
    // und solche mit dem Namen, den MarkdownCraft ihm gibt; andere werden nicht geöffnet.
    const bekannt = this.kennungen.get(speicher);
    const alle = (await quelle.speicherbereiche().catch(() => [])).filter((b) => !b.einzeldatei);
    const kandidaten = bekannt
      ? [bekannt]
      : alle.filter((b) => kalenderKennung.ist(b) || b.name === kalenderName()).map((b) => b.id);
    for (const id of kandidaten) {
      const b = await quelle.wiederOeffnen(id);
      if (!b.ok) continue;
      if ((await b.wert.leseText(KALENDER_MARKE)).ok) {
        this.merken(speicher, b.wert.id);
        return b.wert;
      }
      b.wert.schliessen();
    }
    if (!anlegen) return null;
    const neu = await quelle.speicherbereichAnlegen(kalenderName());
    if (!neu.ok) {
      melden(fehlerText(neu.fehler, 'anlegen'), 'fehler');
      return null;
    }
    const w = await neu.wert.schreibeText(KALENDER_MARKE, KALENDER_MARKE_TEXT, { neu: true });
    if (!w.ok) {
      melden(fehlerText(w.fehler, 'anlegen'), 'fehler');
      neu.wert.schliessen();
      return null;
    }
    this.merken(speicher, neu.wert.id);
    return neu.wert;
  }

  private merken(speicher: string, id: string): void {
    this.kennungen.set(speicher, id);
    kalenderKennung.merken(id);
  }

  /** Liest die Kalender für die Übersicht (alle Bereiche zeigen dieselben). */
  lesen(): Promise<void> {
    this.lesend ??= this.lesenJetzt().finally(() => (this.lesend = null));
    return this.lesend;
  }

  private async lesenJetzt(): Promise<void> {
    const speicher = this.speicher;
    const b = await this.zugang(speicher, false);
    const vorhanden: { ordner: RelPfad; angaben: KalenderAngaben }[] = [];
    if (b) {
      try {
        const liste = await b.auflisten(KALENDER_ORDNER);
        for (const e of liste.ok ? liste.wert : []) {
          if (e.art !== 'ordner') continue;
          const r = await b.leseText(verbinden(e.pfad, KALENDER_DATEI));
          const k = r.ok ? kalenderLesen(r.wert.text) : null;
          if (k?.ok) vorhanden.push({ ordner: e.pfad, angaben: k.kalender });
        }
      } finally {
        b.schliessen();
      }
    }
    if (speicher !== this.speicher) return;
    const jetzt = new Date();
    const alle = vorhanden.map((v) => v.angaben);
    this.buecher = jahreDerUebersicht(alle, jetzt).map((jahr) => {
      const da = vorhanden.find((v) => v.angaben.jahr === jahr);
      return da ? { jahr, angaben: da.angaben, ordner: da.ordner } : { jahr, angaben: angabenFuerJahr(jahr, alle, jetzt.getTime()) };
    });
  }

  /**
   * Öffnet den Kalender eines Jahres (am Tag `tag`): wechselt in den Kalender-Bereich (legt ihn beim ersten Mal an) und
   * legt den Kalender an, wenn es ihn noch nicht gibt. False, wenn der bisherige Bereich das Schließen ablehnt.
   */
  async oeffnen(jahr: number, tag?: Tag): Promise<boolean> {
    // Liegt der Kalender dieses Jahres noch hier (von früher), zieht er erst um; sonst entstünde ein zweiter.
    if (await this.jahrLiegtHier(jahr)) {
      await this.umziehen(this.liegenHier());
      if (await this.jahrLiegtHier(jahr)) return false;
    }
    const offen = arbeitsbereich.zustand.bereich;
    const speicher = this.speicher;
    if (!this.ist(offen)) {
      const b = await this.zugang(speicher, true);
      if (!b) return false;
      const herkunft = offen ? { speicher, bereich: offen.id, name: offen.name, mappen: mappenHier() } : null;
      if (!(await aktion.bereichOeffnen(b, { speicher, ohneSeite: true }))) return false;
      this.herkunft = herkunft;
      herkunftMerken(herkunft);
    }
    const ordner = await jahrBereit(jahr);
    return ordner ? kalenderOeffnen(ordner, tag) : false;
  }

  /** Zurück in die Übersicht des Bereichs, aus dem man in den Kalender kam; ohne einen zur Startseite. */
  async zurueck(): Promise<boolean> {
    const h = this.herkunft;
    if (!h) return aktion.bereichSchliessen();
    const quelle = ablageVon(h.speicher);
    const b = quelle ? await quelle.wiederOeffnen(h.bereich) : null;
    if (!b?.ok) return aktion.bereichSchliessen();
    if (!(await aktion.bereichOeffnen(b.wert, { speicher: h.speicher, ohneSeite: true }))) return false;
    this.herkunft = null;
    herkunftMerken(null);
    await aktion.uebersichtOeffnen();
    return true;
  }

  /**
   * Kalender, die noch im offenen Bereich liegen (vor angelegt), ziehen in den Kalender-Bereich: erst nach
   * einer Vorschau mit allen Dateien und der Bestätigung. Die Dateien werden kopiert; erst wenn alle angekommen sind,
   * gehen die alten in den Papierkorb des Bereichs, aus dem sie sich zurückholen lassen. Ein Jahr, das es im
   * Kalender-Bereich schon gibt, bleibt, wo es ist.
   */
  async umziehen(knoten: readonly Knoten[]): Promise<void> {
    const quelle = arbeitsbereich.zustand.bereich;
    if (!quelle || !knoten.length) return;
    const dateien: RelPfad[] = [];
    for (const k of knoten) {
      const r = await quelle.auflisten(k.ordner as RelPfad, { rekursiv: true });
      if (r.ok) dateien.push(...r.wert.filter((e) => e.art === 'datei').map((e) => e.pfad));
    }
    const ja = await bestaetigen({
      titel: T.kalender.umzug.titel,
      text: T.kalender.umzug.text(quelle.name),
      knopf: T.kalender.umzug.knopf,
      angaben: [
        { name: T.kalender.umzug.kalender, wert: knoten.map((k) => k.titel).join(', ') },
        { name: T.kalender.umzug.ziel, wert: kalenderName() },
      ],
      folgen: { dateien, verweise: [] },
    });
    if (!ja) return;
    const ziel = await this.zugang(this.speicher, true);
    if (!ziel) return;
    try {
      const imZiel = new Set<number>();
      const liste = await ziel.auflisten(KALENDER_ORDNER);
      for (const e of liste.ok ? liste.wert : []) {
        const r = e.art === 'ordner' ? await ziel.leseText(verbinden(e.pfad, KALENDER_DATEI)) : null;
        const k = r?.ok ? kalenderLesen(r.wert.text) : null;
        if (k?.ok) imZiel.add(k.kalender.jahr);
      }
      if (!liste.ok) await ziel.ordnerAnlegen(KALENDER_ORDNER);
      let umgezogen = 0;
      for (const k of knoten) {
        const ordner = k.ordner as RelPfad;
        const angaben = await kalender.laden(ordner);
        if (!angaben || imZiel.has(angaben.jahr)) {
          melden(T.kalender.umzug.bleibt(k.titel), 'info');
          continue;
        }
        const neuerOrdner = verbinden(KALENDER_ORDNER, dateiName(ordner));
        await ziel.ordnerAnlegen(neuerOrdner);
        const r = await quelle.auflisten(ordner, { rekursiv: true });
        let fehler = !r.ok;
        for (const e of r.ok ? r.wert : []) {
          const unter = e.pfad.slice(ordner.length + 1);
          const nach = verbinden(neuerOrdner, unter);
          if (e.art === 'ordner') {
            if (!(await ziel.ordnerAnlegen(nach)).ok) fehler = true;
            continue;
          }
          const w = e.pfad === kalenderDatei(ordner) ? await angabenUmziehen(quelle, ziel, e.pfad, nach) : await dateiKopieren(quelle, ziel, e.pfad, nach);
          if (!w) fehler = true;
        }
        if (fehler) {
          melden(T.kalender.umzug.unvollstaendig(k.titel), 'fehler');
          continue;
        }
        const weg = await arbeitsbereich.inPapierkorb(k.id);
        if (!weg.ok) melden(fehlerText(weg.fehler, 'loeschen'), 'fehler');
        umgezogen++;
      }
      if (umgezogen) melden(T.kalender.umzug.fertig(umgezogen), 'erfolg');
    } finally {
      ziel.schliessen();
    }
    await this.lesen();
  }

  /** Der Bereich, aus dem man in den offenen Kalender kam, mit seinen Mappen; außerhalb des Kalenders keiner. */
  get heim(): Herkunft | null {
    return this.ist(arbeitsbereich.zustand.bereich) ? this.herkunft : null;
  }

  /** Ort für Mitschrift und Mappe eines neuen Eintrags: der Herkunftsbereich; im Bereich des Kalenders keiner. */
  ort(): EintragOrt | undefined {
    const h = this.heim;
    return h ? { bereich: h.bereich, name: h.name } : undefined;
  }

  /** Liegt `ort` im offenen Bereich (oder fehlt, dann ist es der Bereich des Kalenders)? */
  hier(ort: EintragOrt | undefined): boolean {
    return !ort || ort.bereich === arbeitsbereich.zustand.bereich?.id;
  }

  /** Mappen zur Wahl an einem Eintrag mit `ort`: im offenen Bereich dessen, im Herkunftsbereich die gemerkten. */
  mappenFuer(ort: EintragOrt | undefined): HeimMappe[] {
    if (this.hier(ort)) return mappenHier();
    const h = this.heim;
    return h && ort && h.bereich === ort.bereich ? h.mappen : [];
  }

  /** Die Mappe eines Eintrags, wenn sie sich finden lässt; in einem anderen Bereich ohne Merkliste nur mit Pfad. */
  mappeVon(e: Pick<Eintrag, 'mappe' | 'ort'>): HeimMappe | undefined {
    if (!e.mappe) return undefined;
    const bekannt = this.mappenFuer(e.ort).find((m) => m.pfad === e.mappe);
    if (bekannt || this.hier(e.ort) || this.heim?.bereich === e.ort?.bereich) return bekannt;
    return { pfad: e.mappe, titel: dateiName(e.mappe), farbe: '' };
  }

  /** Gibt es die Mitschrift? Im offenen Bereich nachgesehen; in einem anderen zeigt erst das Öffnen, ob sie da ist. */
  mitschriftDa(e: Pick<Eintrag, 'mitschrift' | 'ort'>): boolean {
    if (!e.mitschrift) return false;
    return this.hier(e.ort) ? !!arbeitsbereich.knoten(e.mitschrift) : true;
  }

  /** Öffnet eine Seite oder Mappe eines Eintrags; liegt sie in einem anderen Bereich, geht es dorthin. */
  async oeffnenIn(ort: EintragOrt | undefined, ziel: { seite: string } | { mappe: string }): Promise<boolean> {
    if (!this.hier(ort) && ort) {
      if (!(await this.wechseln(ort))) return false;
    }
    if ('seite' in ziel) return aktion.seiteOeffnen(ziel.seite as RelPfad);
    await aktion.uebersichtOeffnen(ziel.mappe);
    return true;
  }

  /** Wechselt in den Bereich `ort` desselben Speichers (aus dem Kalender hinaus). */
  private async wechseln(ort: EintragOrt): Promise<boolean> {
    const speicher = this.speicher;
    const quelle = ablageVon(speicher);
    const b = quelle ? await quelle.wiederOeffnen(ort.bereich) : null;
    if (!b?.ok) {
      melden(T.kalender.ortFehlt(ort.name), 'fehler');
      return false;
    }
    if (!(await aktion.bereichOeffnen(b.wert, { speicher, ohneSeite: true }))) return false;
    this.herkunft = null;
    herkunftMerken(null);
    return true;
  }

  /**
   * Legt die Mitschrift zum Eintrag `id` im Bereich `ort` an (in der Mappe `mappe`, sonst bei den Handschriften), trägt
   * sie am Eintrag ein und öffnet sie dort. Der Eintrag selbst ist vorher gespeichert.
   */
  async mitschriftAnlegen(kalenderOrdner: RelPfad, id: string, ort: EintragOrt, mappe: string, titel: string, inhalt: string): Promise<boolean> {
    const speicher = this.speicher;
    if (!(await this.wechseln(ort))) return false;
    const eltern = mappe ? (arbeitsbereich.knoten(mappe)?.id ?? null) : null;
    const erg = await arbeitsbereich.handschriftAnlegen(eltern, titel, inhalt);
    if (!erg.ok) {
      melden(fehlerText(erg.fehler, 'anlegen'), 'fehler');
      return false;
    }
    const k = await this.zugang(speicher, false);
    if (k) {
      try {
        await angabenAendernIn(k, kalenderOrdner, (a) => {
          const e = a.eintraege[id];
          return e ? { ...a, eintraege: { ...a.eintraege, [id]: { ...e, mitschrift: erg.wert, ort, geaendert: Date.now() } } } : a;
        });
      } finally {
        k.schliessen();
      }
    }
    return aktion.seiteOeffnen(erg.wert);
  }

  private async jahrLiegtHier(jahr: number): Promise<boolean> {
    for (const k of this.liegenHier()) {
      if ((await kalender.laden(k.ordner as RelPfad))?.jahr === jahr) return true;
    }
    return false;
  }

  /** Kalender, die im offenen Bereich liegen, der nicht der Kalender-Bereich ist (für den Umzug). */
  liegenHier(): Knoten[] {
    return this.ist(arbeitsbereich.zustand.bereich) ? [] : alleKalenderIn(arbeitsbereich.zustand.baum);
  }
}

export const kalenderBereich = new KalenderBereich();

let anlegend: Promise<unknown> = Promise.resolve();

/**
 * Im offenen (Kalender-)Bereich: der Kalender des Jahres, angelegt, wenn es ihn noch nicht gibt. Nacheinander, damit
 * zwei schnelle Tipps nicht zweimal dasselbe Jahr anlegen.
 */
export function jahrBereit(jahr: number): Promise<RelPfad | null> {
  const lauf = anlegend.then(() => jahrBereitJetzt(jahr));
  anlegend = lauf.catch(() => undefined);
  return lauf;
}

async function jahrBereitJetzt(jahr: number): Promise<RelPfad | null> {
  const jahre = await belegteJahre();
  const da = jahre.get(jahr);
  if (da) return da;
  const vorhanden: KalenderAngaben[] = [];
  for (const ordner of jahre.values()) {
    const a = await kalender.laden(ordner);
    if (a) vorhanden.push(a);
  }
  return kalenderAnlegenStill(angabenFuerJahr(jahr, vorhanden, Date.now()));
}

/** Mappen des offenen Bereichs mit Titel und Umschlagfarbe. */
function mappenHier(): HeimMappe[] {
  return bestandBilden(arbeitsbereich.zustand.baum, (p) => arbeitsbereich.geaendert(p)).mappen.map((m) => ({
    pfad: m.pfad, titel: m.titel, farbe: umschlaege.von(m.pfad).farbe,
  }));
}

async function dateiKopieren(von: Arbeitsbereich, nach: Arbeitsbereich, pfad: RelPfad, ziel: RelPfad): Promise<boolean> {
  const daten = await von.leseBinaer(pfad);
  return daten.ok && (await nach.schreibeBinaer(ziel, daten.wert.daten, { neu: true })).ok;
}

/**
 * `kalender.json` beim Umzug: Mitschriften und Mappen der Einträge bleiben im bisherigen Bereich, darum bekommen sie ihn
 * als Ort (`Eintrag.ort`).
 */
async function angabenUmziehen(von: Arbeitsbereich, nach: Arbeitsbereich, pfad: RelPfad, ziel: RelPfad): Promise<boolean> {
  const r = await von.leseText(pfad);
  const k = r.ok ? kalenderLesen(r.wert.text) : null;
  if (!k?.ok) return false;
  const ort: EintragOrt = { bereich: von.id, name: von.name };
  const eintraege = Object.fromEntries(Object.entries(k.kalender.eintraege).map(([id, e]) => [id, (e.mitschrift || e.mappe) && !e.ort ? { ...e, ort } : e]));
  return (await nach.schreibeText(ziel, kalenderSchreiben({ ...k.kalender, eintraege }), { neu: true })).ok;
}
