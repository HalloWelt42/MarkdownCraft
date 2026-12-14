/**
 * Echte Ordner und Dateien im Browser über File System Access (Chromium).
 * Griffe liegen in IndexedDB; beim Wiederöffnen erst `queryPermission`, `requestPermission` nur aus einer Nutzergeste.
 *
 * Einzeldokumente: "Datei öffnen" und Hineinziehen für `.md`, `.markdown`, `.txt`; "Speichern unter" als
 * neue Datei (showSaveFilePicker) oder im Speicher des Browsers (Datei-Griff im privaten Dateisystem, in jedem Browser,
 * gemerkt wie ein echter Griff); "In Ordner öffnen" über eine Ordnerwahl, die die Datei enthält.
 * Die Dokumente im Speicher des Browsers liest `DokumenteImBrowser` direkt aus dem privaten Dateisystem (Liste
 * "Im Browser" mit eigenem Papierkorb), unabhängig von "Zuletzt geöffnet".
 * Einen gewählten Ordner löscht MarkdownCraft nie: `FileSystemHandle.remove()` ist nicht genormt und löscht
 * endgültig, es gibt keinen Elterngriff und keinen Papierkorb des Systems. Die Oberfläche bietet für ihn nur
 * "Aus der Liste entfernen (Dateien bleiben)".
 */
import { gut, schlecht, type Ablage, type Arbeitsbereich, type Ergebnis, type Faehigkeiten, type RelPfad, type ZuletztEintrag } from './schnittstelle';
import type { DateiBeobachterBauer, DateiGriff, Griff, OrdnerGriff } from './griffe';
import { beobachterBauer } from './griffe';
import { AblageAusnahme, istNichtGefunden, sicher } from './fehler';
import {
  EinzeldateiWurzel,
  FAEHIGKEITEN_ORDNER,
  OrdnerArbeitsbereich,
  verschiebeGriff,
  type AdressenDienst,
  type BrowserDokument,
  type BrowserDokumentAblage,
  type EinzeldateiOrdner,
  type EinzeldateiZiele,
  type OrdnerBereichOptionen,
} from './gemeinsam';
import type { AblageSpeicher } from './zuletzt';
import { istHandschrift, istSeitenDatei, verbinden } from '../kern/pfade';

export interface DateiAuswahl {
  showDirectoryPicker?(optionen: { id?: string; mode?: 'read' | 'readwrite'; startIn?: string | Griff }): Promise<OrdnerGriff>;
  showOpenFilePicker?(optionen: {
    id?: string;
    multiple?: boolean;
    excludeAcceptAllOption?: boolean;
    types?: { description: string; accept: Record<string, string[]> }[];
  }): Promise<DateiGriff[]>;
  showSaveFilePicker?(optionen: {
    id?: string;
    suggestedName?: string;
    types?: { description: string; accept: Record<string, string[]> }[];
  }): Promise<DateiGriff>;
}

/** Ordner, der wissen kann, ob ein Griff in ihm liegt (`resolve`, in Chromium, Firefox und Safari). */
type AufloesenderOrdner = OrdnerGriff & { resolve?(griff: Griff): Promise<string[] | null> };

/** Gemeinsame Einstellungen neuer Bereiche (Fenster, Beobachter, Adressen, Uhr). */
export interface BereichUmgebung {
  fenster?: Window;
  beobachter?: DateiBeobachterBauer | null;
  adressen?: AdressenDienst;
  uhr?: () => number;
  abfrageMs?: number;
}

export interface BrowserOrdnerOptionen {
  speicher: AblageSpeicher<Griff>;
  auswahl?: DateiAuswahl;
  neueId?: () => string;
  umgebung?: BereichUmgebung;
  /** Wurzel des privaten Dateisystems für Einzeldokumente im Browser; Vorgabe `navigator.storage.getDirectory()`. */
  speicherWurzel?: () => Promise<OrdnerGriff>;
}

export type Berechtigung = 'erteilt' | 'nachfragen' | 'verweigert' | 'fehlt';

const AUSWAHL_ID = 'klartext-arbeitsbereich';
type DateiTyp = { description: string; accept: Record<string, string[]> };
const DATEI_TYPEN: DateiTyp[] = [
  { description: 'Markdown', accept: { 'text/markdown': ['.md', '.markdown'], 'text/plain': ['.txt'] } },
  { description: 'Handschrift', accept: { 'image/svg+xml': ['.svg'] } },
];
const MODUS = { mode: 'readwrite' } as const;
/** Ordner im privaten Dateisystem für Einzeldokumente im Browser, je Dokument ein Unterordner `<id>`. */
export const EINZEL_ORDNER = 'dokumente';
/** Papierkorb der Einzeldokumente im Browser, gleich aufgebaut (`<id>/<name>`); geleert wird er nur von Hand. */
export const EINZEL_PAPIERKORB = 'dokumente-papierkorb';

export const FAEHIGKEITEN_EINZELDATEI: Faehigkeiten = { ...FAEHIGKEITEN_ORDNER, ordner: false };
/** Einzeldokument im Speicher des Browsers: nur auf diesem Gerät, nicht im Dateimanager. */
export const FAEHIGKEITEN_EINZELDATEI_SPEICHER: Faehigkeiten = { ...FAEHIGKEITEN_EINZELDATEI, dauerhaft: false };

/** Typ für den Speicherdialog nach der Endung des Vorschlags. */
function speicherTypen(name: string): { description: string; accept: Record<string, string[]> }[] {
  if (istHandschrift(name)) return [{ description: 'Handschrift', accept: { 'image/svg+xml': ['.svg'] } }];
  return /\.txt$/i.test(name)
    ? [{ description: 'Text', accept: { 'text/plain': ['.txt'] } }]
    : [{ description: 'Markdown', accept: { 'text/markdown': ['.md', '.markdown'] } }];
}

/** Was aus einer Übergabe (Hineinziehen) geöffnet wird: der erste Ordner oder die erste Seitendatei. */
export interface UebergabeWahl {
  /** Stelle unter den Einträgen der Art 'file'. */
  stelle: number;
  ordner: boolean;
  /** Die Datei selbst (für die Kopie, wo es keine Griffe gibt); bei Ordnern null. */
  datei: File | null;
}

type UebergabeEintrag = DataTransferItem & {
  getAsFileSystemHandle?: () => Promise<Griff | null>;
  webkitGetAsEntry?: () => { isDirectory: boolean } | null;
};

/** Muss während des Ereignisses laufen: Einträge sind danach nicht mehr lesbar. */
export function uebergabeWaehlen(daten: DataTransfer): UebergabeWahl | null {
  const eintraege = [...daten.items].filter((e) => e.kind === 'file') as UebergabeEintrag[];
  for (const [stelle, e] of eintraege.entries()) {
    if (e.webkitGetAsEntry?.()?.isDirectory) return { stelle, ordner: true, datei: null };
    const datei = e.getAsFile();
    if (datei && istSeitenDatei(datei.name)) return { stelle, ordner: false, datei };
  }
  return null;
}

/**
 * Eine Auswahl des Systems geht nur mit der Nutzergeste eines Klicks auf. Sagt der Browser, dass sie verfallen ist
 * (etwa nach einem langen Umbenennen davor), geht die Auswahl gar nicht erst auf; wo er es nicht sagt, wird es
 * versucht. Wirft der Browser deshalb einen SecurityError, ist das ebenso `ohne_geste`, kein fehlender Zugriff.
 */
async function mitGeste<T>(waehlen: () => Promise<T>): Promise<T> {
  if (globalThis.navigator?.userActivation?.isActive === false) throw new AblageAusnahme('ohne_geste');
  try {
    return await waehlen();
  } catch (ausnahme) {
    if ((ausnahme as { name?: unknown } | null)?.name === 'SecurityError') throw new AblageAusnahme('ohne_geste');
    throw ausnahme;
  }
}

/** Bietet die Übergabe Griffe auf die echten Dateien (Chromium)? */
export function uebergabeMitGriffen(daten: DataTransfer): boolean {
  const erster = [...daten.items].find((e) => e.kind === 'file') as UebergabeEintrag | undefined;
  return typeof erster?.getAsFileSystemHandle === 'function';
}

/** Einzeldatei-Bereich auf einer echten Datei: "In Ordner öffnen" wählt einen Ordner, der sie enthält. */
class EinzeldateiBereich extends OrdnerArbeitsbereich implements EinzeldateiOrdner {
  constructor(
    o: OrdnerBereichOptionen,
    private readonly zumOrdner: () => Promise<Ergebnis<{ bereich: Arbeitsbereich; seite: RelPfad }>>,
  ) {
    super(o);
  }

  ordnerOeffnen(): Promise<Ergebnis<{ bereich: Arbeitsbereich; seite: RelPfad }>> {
    return this.zumOrdner();
  }
}

export class BrowserOrdnerZugang implements EinzeldateiZiele {
  private readonly auswahl: DateiAuswahl;
  private readonly neueId: () => string;
  private readonly speicherWurzel: () => Promise<OrdnerGriff>;
  /** Gibt es das private Dateisystem (nur in sicheren Kontexten)? Sonst kein "Im Browser" für Einzeldokumente. */
  readonly speicherMoeglich: boolean;
  /** Die Einzeldokumente im Speicher des Browsers (Liste "Im Browser"); null ohne privates Dateisystem. */
  readonly imBrowser: DokumenteImBrowser | null;

  constructor(private readonly o: BrowserOrdnerOptionen) {
    this.auswahl = o.auswahl ?? (globalThis as unknown as DateiAuswahl);
    this.neueId = o.neueId ?? (() => crypto.randomUUID());
    this.speicherWurzel = o.speicherWurzel ?? (() => navigator.storage.getDirectory() as unknown as Promise<OrdnerGriff>);
    this.speicherMoeglich = !!o.speicherWurzel || (typeof navigator !== 'undefined' && typeof navigator.storage?.getDirectory === 'function');
    this.imBrowser = this.speicherMoeglich
      ? new DokumenteImBrowser({ speicher: o.speicher, wurzel: this.speicherWurzel, oeffnen: (id, griff) => this.oeffnen(id, griff) })
      : null;
  }

  get verfuegbar(): boolean {
    return typeof this.auswahl.showDirectoryPicker === 'function';
  }

  ordnerWaehlen(): Promise<Ergebnis<Arbeitsbereich>> {
    return this.auswaehlen(async () => {
      const waehle = this.auswahl.showDirectoryPicker;
      if (!waehle) return null;
      return mitGeste(() => waehle.call(this.auswahl, { id: AUSWAHL_ID, mode: 'readwrite', startIn: 'documents' }));
    });
  }

  dateiWaehlen(): Promise<Ergebnis<Arbeitsbereich>> {
    return this.auswaehlen(async () => {
      const waehle = this.auswahl.showOpenFilePicker;
      if (!waehle) return null;
      const [datei] = await mitGeste(() => waehle.call(this.auswahl, { id: AUSWAHL_ID, multiple: false, types: DATEI_TYPEN }));
      // Die Auswahl lässt jede .svg zu (Handschrift) und auf Wunsch jede Datei: Was keine Seite ist, öffnet nicht und
      // kommt auch nicht in "Zuletzt geöffnet".
      if (datei && !istSeitenDatei(datei.name)) throw new AblageAusnahme('ungueltiger_name', datei.name);
      return datei ?? null;
    });
  }

  /** Stand der Berechtigung ohne Nachfrage (für "Fortsetzen" auf der Startseite). */
  async berechtigung(id: string): Promise<Berechtigung> {
    const griff = await this.o.speicher.griffe.lesen(id).catch(() => undefined);
    if (!griff) return 'fehlt';
    return uebersetze(await griff.queryPermission?.(MODUS).catch(() => 'prompt' as const));
  }

  /** Darf `requestPermission` auslösen, also nur aus einem Klick aufrufen. */
  async wiederOeffnen(eintrag: ZuletztEintrag): Promise<Ergebnis<Arbeitsbereich>> {
    const griff = await this.o.speicher.griffe.lesen(eintrag.id).catch(() => undefined);
    if (!griff) return schlecht('nicht_gefunden');
    const erlaubt = await sicher(undefined, () => erlaubnisHolen(griff));
    if (!erlaubt.ok) return erlaubt;
    if (!erlaubt.wert) return schlecht('keine_berechtigung');
    return gut(await this.oeffnen(eintrag.id, griff));
  }

  /**
   * Hineingezogener Ordner oder hineingezogene Seitendatei (Chromium liefert schreibbare Griffe). Andere Dateien
   * öffnen nicht (`ungueltiger_name`); ohne Griffe (andere Browser) `keine_berechtigung`.
   */
  async ausUebergabe(daten: DataTransfer): Promise<Ergebnis<Arbeitsbereich>> {
    // Griffe müssen noch im Ereignis angefordert werden, also vor dem ersten await.
    const wahl = uebergabeWaehlen(daten);
    if (!wahl) return schlecht('ungueltiger_name');
    const eintrag = ([...daten.items].filter((e) => e.kind === 'file') as UebergabeEintrag[])[wahl.stelle];
    const anfrage = eintrag.getAsFileSystemHandle?.();
    if (!anfrage) return schlecht('keine_berechtigung');
    return this.auswaehlen(() => anfrage);
  }

  /** Kann eine neue Datei über den Speicherdialog anlegen (Chromium). */
  get neueDateiMoeglich(): boolean {
    return typeof this.auswahl.showSaveFilePicker === 'function';
  }

  /** "Speichern unter" als neue Datei; der Bereich ist ein Einzeldokument auf dieser Datei. */
  neueDateiWaehlen(vorschlag: string): Promise<Ergebnis<Arbeitsbereich>> {
    return this.auswaehlen(async () => {
      const waehle = this.auswahl.showSaveFilePicker;
      if (!waehle) return null;
      return mitGeste(() => waehle.call(this.auswahl, { id: AUSWAHL_ID, suggestedName: vorschlag, types: speicherTypen(vorschlag) }));
    });
  }

  /**
   * Neue Datei im Speicher des Browsers (`dokumente/<id>/<name>` im privaten Dateisystem) mit genau diesen Bytes;
   * gemerkt in "Zuletzt geöffnet" wie eine echte Datei.
   */
  async imSpeicherAnlegen(name: string, daten: Uint8Array, kennung?: string): Promise<Ergebnis<Arbeitsbereich>> {
    const id = kennung ?? this.neueId();
    const griff = await sicher(name, async () => {
      if (!istSeitenDatei(name) || name.includes('/')) throw new AblageAusnahme('ungueltiger_name', name);
      const ordner = await (await (await this.speicherWurzel()).getDirectoryHandle(EINZEL_ORDNER, { create: true })).getDirectoryHandle(id, { create: true });
      const datei = await ordner.getFileHandle(name, { create: true });
      const strom = await datei.createWritable({ keepExistingData: false });
      await strom.write(daten as Uint8Array<ArrayBuffer>);
      await strom.close();
      return datei;
    });
    if (!griff.ok) return griff;
    await this.o.speicher.griffe.schreiben(id, griff.wert).catch(() => undefined);
    // Angelegt ist angelegt: Eine Sicherung legt ihre Datei an, während sie schon offen ist, und "Zuletzt geöffnet"
    // soll sie dann gleich nennen; sonst öffnet der Aufrufer den Bereich ohnehin sofort.
    await this.eintragen(id, griff.wert);
    return gut(await this.oeffnen(id, griff.wert));
  }

  private async auswaehlen(holen: () => Promise<Griff | null>): Promise<Ergebnis<Arbeitsbereich>> {
    const griff = await sicher(undefined, holen);
    if (!griff.ok) return griff;
    if (!griff.wert) return schlecht('keine_berechtigung');
    const erlaubt = await sicher(undefined, () => erlaubnisHolen(griff.wert as Griff));
    if (!erlaubt.ok) return erlaubt;
    if (!erlaubt.wert) return schlecht('keine_berechtigung');
    const id = (await this.bekannteId(griff.wert)) ?? this.neueId();
    await this.o.speicher.griffe.schreiben(id, griff.wert).catch(() => undefined);
    return gut(await this.oeffnen(id, griff.wert));
  }

  /**
   * Der Bereich ist offen: Ordner oder Datei kommen in "Zuletzt geöffnet". Nur mit gemerktem Griff, sonst ließe sich
   * der Eintrag nicht wieder öffnen (etwa eine Sicherung, deren Datei es noch nicht gibt).
   */
  async geoeffnet(bereich: Arbeitsbereich): Promise<void> {
    const griff = await this.o.speicher.griffe.lesen(bereich.id).catch(() => undefined);
    if (griff) await this.eintragen(bereich.id, griff);
  }

  private async eintragen(id: string, griff: Griff): Promise<void> {
    await this.o.speicher.zuletzt.eintragen({ id, name: griff.name, art: 'browser-ordner', einzeldatei: griff.kind === 'file' || undefined });
  }

  /** Baut den Bereich zum Griff; in "Zuletzt geöffnet" kommt er erst, wenn er offen ist (`geoeffnet`). */
  private async oeffnen(id: string, griff: Griff): Promise<Arbeitsbereich> {
    if (griff.kind === 'file') {
      const optionen: OrdnerBereichOptionen = {
        ...this.o.umgebung,
        id,
        name: griff.name,
        art: 'browser-ordner',
        wurzel: new EinzeldateiWurzel(griff),
        einzeldatei: griff.name,
        beobachter: null,
        faehigkeiten: FAEHIGKEITEN_EINZELDATEI,
      };
      if (await this.imPrivatenSpeicher(griff)) return new OrdnerArbeitsbereich({ ...optionen, faehigkeiten: FAEHIGKEITEN_EINZELDATEI_SPEICHER });
      if (!this.verfuegbar) return new OrdnerArbeitsbereich(optionen);
      return new EinzeldateiBereich(optionen, () => this.ordnerZurDatei(griff));
    }
    const beobachter = this.o.umgebung?.beobachter === undefined ? beobachterBauer() : this.o.umgebung.beobachter;
    return new OrdnerArbeitsbereich({
      ...this.o.umgebung,
      id,
      name: griff.name,
      art: 'browser-ordner',
      wurzel: griff,
      beobachter,
      faehigkeiten: { ...FAEHIGKEITEN_ORDNER, ueberwachen: beobachter ? 'echt' : 'abfrage' },
    });
  }

  /** Liegt der Griff im privaten Dateisystem des Browsers (Einzeldokument "im Browser")? */
  private async imPrivatenSpeicher(griff: Griff): Promise<boolean> {
    try {
      const wurzel = (await this.speicherWurzel()) as AufloesenderOrdner;
      return typeof wurzel.resolve === 'function' && Array.isArray(await wurzel.resolve(griff));
    } catch {
      return false;
    }
  }

  /** Ordnerwahl, beginnend bei der Datei; der gewählte Ordner muss sie enthalten. */
  private async ordnerZurDatei(datei: DateiGriff): Promise<Ergebnis<{ bereich: Arbeitsbereich; seite: RelPfad }>> {
    let weg: string[] | null = null;
    const bereich = await this.auswaehlen(async () => {
      const waehle = this.auswahl.showDirectoryPicker;
      if (!waehle) return null;
      const ordner = (await mitGeste(() => waehle.call(this.auswahl, { id: AUSWAHL_ID, mode: 'readwrite', startIn: datei }))) as AufloesenderOrdner;
      weg = (await ordner.resolve?.(datei)) ?? null;
      if (!weg) throw new AblageAusnahme('nicht_gefunden', datei.name);
      return ordner;
    });
    if (!bereich.ok) return bereich;
    return gut({ bereich: bereich.wert, seite: verbinden(...(weg ?? [])) });
  }

  /** Derselbe Ordner bekommt dieselbe Kennung (keine Doppel in "Zuletzt geöffnet"). */
  private async bekannteId(griff: Griff): Promise<string | undefined> {
    if (typeof griff.isSameEntry !== 'function') return undefined;
    for (const eintrag of await this.o.speicher.zuletzt.alle()) {
      const anderer = await this.o.speicher.griffe.lesen(eintrag.id).catch(() => undefined);
      if (anderer && anderer.kind === griff.kind && (await griff.isSameEntry(anderer).catch(() => false))) return eintrag.id;
    }
    return undefined;
  }
}

interface DokumenteOptionen {
  speicher: AblageSpeicher<Griff>;
  wurzel: () => Promise<OrdnerGriff>;
  /** Baut den Bereich zur Datei; in "Zuletzt geöffnet" kommt er, wenn er offen ist. */
  oeffnen: (id: string, griff: DateiGriff) => Promise<Arbeitsbereich>;
}

/** Ordner eines Dokuments samt seiner Datei; `ober` ist `dokumente` bzw. der Papierkorb. */
interface DokumentOrt {
  ober: OrdnerGriff;
  ordner: OrdnerGriff;
  datei: DateiGriff;
}

/**
 * Einzeldokumente im privaten Dateisystem: `dokumente/<id>/<name>`, entfernte unter `dokumente-papierkorb/<id>/<name>`.
 * Kennung und Name bleiben beim Umlegen gleich, so öffnet ein wiederhergestelltes Dokument wie vorher.
 */
export class DokumenteImBrowser implements BrowserDokumentAblage {
  constructor(private readonly o: DokumenteOptionen) {}

  liste(): Promise<BrowserDokument[]> {
    return this.auflisten(EINZEL_ORDNER);
  }

  papierkorb(): Promise<BrowserDokument[]> {
    return this.auflisten(EINZEL_PAPIERKORB);
  }

  async oeffnen(id: string): Promise<Ergebnis<Arbeitsbereich>> {
    const ort = await sicher(undefined, () => this.dokument(EINZEL_ORDNER, id));
    if (!ort.ok) return ort;
    // Der Griff wird neu gemerkt: "Aus der Liste entfernen" hatte ihn mit dem Eintrag in "Zuletzt" vergessen.
    await this.o.speicher.griffe.schreiben(id, ort.wert.datei).catch(() => undefined);
    return gut(await this.o.oeffnen(id, ort.wert.datei));
  }

  lesen(id: string): Promise<Ergebnis<{ name: string; daten: Blob }>> {
    return sicher(undefined, async () => {
      const { datei } = await this.dokument(EINZEL_ORDNER, id);
      return { name: datei.name, daten: await datei.getFile() };
    });
  }

  async inPapierkorb(id: string): Promise<Ergebnis<void>> {
    const r = await this.umlegen(EINZEL_ORDNER, EINZEL_PAPIERKORB, id);
    if (!r.ok) return r;
    // Der gemerkte Griff zeigt nicht mehr auf die Datei; "Zuletzt" nennt sie erst nach dem nächsten Öffnen wieder.
    await this.o.speicher.zuletzt.vergessen(id);
    await this.o.speicher.griffe.entfernen(id).catch(() => undefined);
    return r;
  }

  wiederherstellen(id: string): Promise<Ergebnis<void>> {
    return this.umlegen(EINZEL_PAPIERKORB, EINZEL_ORDNER, id);
  }

  endgueltigLoeschen(ids: string[]): Promise<Ergebnis<number>> {
    return sicher(undefined, async () => {
      const korb = await this.oberOrdner(EINZEL_PAPIERKORB, false);
      if (!korb) return 0;
      let geloescht = 0;
      for (const id of ids) {
        try {
          await korb.removeEntry(id, { recursive: true });
          geloescht++;
        } catch (ausnahme) {
          if (!istNichtGefunden(ausnahme)) throw ausnahme;
        }
      }
      return geloescht;
    });
  }

  private async oberOrdner(name: string, anlegen: boolean): Promise<OrdnerGriff | null> {
    try {
      return await (await this.o.wurzel()).getDirectoryHandle(name, { create: anlegen });
    } catch (ausnahme) {
      if (!anlegen && istNichtGefunden(ausnahme)) return null;
      throw ausnahme;
    }
  }

  /** Die Seitendatei im Ordner eines Dokuments (genau eine je Kennung). */
  private async dateiIn(ordner: OrdnerGriff): Promise<DateiGriff | null> {
    for await (const [name, griff] of ordner.entries()) if (griff.kind === 'file' && istSeitenDatei(name)) return griff;
    return null;
  }

  private async dokument(ort: string, id: string): Promise<DokumentOrt> {
    const ober = await this.oberOrdner(ort, false);
    if (!ober) throw new AblageAusnahme('nicht_gefunden');
    const ordner = await ober.getDirectoryHandle(id);
    const datei = await this.dateiIn(ordner);
    if (!datei) throw new AblageAusnahme('nicht_gefunden');
    return { ober, ordner, datei };
  }

  private async auflisten(ort: string): Promise<BrowserDokument[]> {
    const ober = await this.oberOrdner(ort, false).catch(() => null);
    if (!ober) return [];
    const liste: BrowserDokument[] = [];
    try {
      for await (const [id, griff] of ober.entries()) {
        if (griff.kind !== 'directory') continue;
        const datei = await this.dateiIn(griff).catch(() => null);
        const inhalt = await datei?.getFile().catch(() => null);
        if (datei && inhalt) liste.push({ id, name: datei.name, groesse: inhalt.size, geaendert: inhalt.lastModified });
      }
    } catch {
      /* Speicher nicht lesbar: was bis hier gelesen ist, gilt */
    }
    return liste.sort((a, b) => b.geaendert - a.geaendert);
  }

  /** Legt ein Dokument mit Kennung und Namen von `von` nach `nach`; gibt es es dort schon, bleibt alles, wie es ist. */
  private umlegen(von: string, nach: string, id: string): Promise<Ergebnis<void>> {
    return sicher(undefined, async () => {
      const quelle = await this.dokument(von, id);
      const zielOber = await this.oberOrdner(nach, true);
      if (!zielOber) throw new AblageAusnahme('unbekannt');
      const ziel = await zielOber.getDirectoryHandle(id, { create: true });
      if (await this.dateiIn(ziel)) throw new AblageAusnahme('existiert_schon');
      await verschiebeGriff(quelle.datei, quelle.ordner, quelle.datei.name, ziel, quelle.datei.name);
      await quelle.ober.removeEntry(id, { recursive: true });
    });
  }
}

async function erlaubnisHolen(griff: Griff): Promise<boolean> {
  if (!griff.queryPermission) return true;
  if ((await griff.queryPermission(MODUS)) === 'granted') return true;
  if (!griff.requestPermission) return false;
  return (await griff.requestPermission(MODUS)) === 'granted';
}

function uebersetze(zustand: PermissionState | undefined): Berechtigung {
  if (zustand === undefined || zustand === 'granted') return 'erteilt';
  return zustand === 'denied' ? 'verweigert' : 'nachfragen';
}

/**
 * Orte für "Speichern unter" eines Einzeldokuments, die die lokale Ablage im Browser bietet: neue Datei (wo der
 * Speicherdialog existiert) und der Speicher des Browsers (wo es das private Dateisystem gibt). Andere Ablagen bieten
 * hier nichts an.
 */
export function browserEinzeldateiZiele(ablage: Ablage): EinzeldateiZiele {
  const zugang = (ablage as { ordner?: unknown }).ordner;
  if (!(zugang instanceof BrowserOrdnerZugang)) return {};
  return {
    neueDateiWaehlen: zugang.neueDateiMoeglich ? (vorschlag) => zugang.neueDateiWaehlen(vorschlag) : undefined,
    imSpeicherAnlegen: zugang.speicherMoeglich ? (name, daten, id) => zugang.imSpeicherAnlegen(name, daten, id) : undefined,
  };
}

/**
 * Legt ein Dokument im Speicher des Browsers an (Gesamtsicherung): mit `kennung`, wenn sie frei ist, sonst
 * mit einer neuen. Null, wo die Ablage keine Dokumente im Browser hat.
 */
export function browserDokumentAnlegen(ablage: Ablage): ((name: string, daten: Uint8Array, kennung?: string) => Promise<Ergebnis<{ id: string }>>) | null {
  const zugang = (ablage as { ordner?: unknown }).ordner;
  if (!(zugang instanceof BrowserOrdnerZugang) || !zugang.imBrowser) return null;
  const imBrowser = zugang.imBrowser;
  return async (name, daten, kennung) => {
    const belegt = kennung ? [...(await imBrowser.liste()), ...(await imBrowser.papierkorb())].some((d) => d.id === kennung) : true;
    const r = await zugang.imSpeicherAnlegen(name, daten, belegt ? undefined : kennung);
    if (!r.ok) return r;
    r.wert.schliessen();
    return gut({ id: r.wert.id });
  };
}

/** Die Einzeldokumente im Speicher des Browsers, wo die lokale Ablage sie hat (Browser mit privatem Dateisystem). */
export function browserDokumente(ablage: Ablage): BrowserDokumentAblage | null {
  const zugang = (ablage as { ordner?: unknown }).ordner;
  return zugang instanceof BrowserOrdnerZugang ? zugang.imBrowser : null;
}
