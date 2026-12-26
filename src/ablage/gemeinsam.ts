/**
 * Arbeitsbereich über einem Ordner-Griff. Gemeinsame Logik für Browser-Ordner (File System Access)
 * und Browser-Speicher (OPFS): Auflisten, Lesen und Schreiben mit Fassung, Verschieben, Kopieren,
 * Papierkorb in `.klartext/papierkorb/`, Anzeigeadressen und Überwachung.
 */
import {
  anfangAlsText,
  gut,
  schlecht,
  type AblageArt,
  type Aenderung,
  type Arbeitsbereich,
  type Eintrag,
  type Ergebnis,
  type Faehigkeiten,
  type Fassung,
  type RelPfad,
  type SchreibOptionen,
  type Stueck,
} from './schnittstelle';
import type { DateiBeobachterBauer, DateiGriff, Griff, OrdnerGriff } from './griffe';
import { AblageAusnahme, istNichtGefunden, sicher } from './fehler';
import { gleicheFassung, Ueberwachung, UEBERWACHUNG_VORGABEN } from './ueberwachung';
import { legtSeiteAn, spiegelFreimachen, spiegelUmziehen, type SpiegelOrt } from './begleitdateien';
import { KLARTEXT_ORDNER, papierkorbOrdner } from './klartext-ordner';
import { dateiName, elternPfad, gueltigerName, liegtIn, normalisieren, teile, verbinden } from '../kern/pfade';

export { KLARTEXT_ORDNER, PAPIERKORB_ORDNER } from './klartext-ordner';
export const VERBORGENE_NAMEN = ['.git', 'node_modules', KLARTEXT_ORDNER] as const;

export interface AdressenDienst {
  erstellen(daten: Blob): string;
  freigeben(adresse: string): void;
}

const browserAdressen: AdressenDienst = {
  erstellen: (daten) => URL.createObjectURL(daten),
  freigeben: (adresse) => URL.revokeObjectURL(adresse),
};

export interface OrdnerBereichOptionen {
  id: string;
  name: string;
  art: AblageArt;
  wurzel: OrdnerGriff;
  faehigkeiten: Faehigkeiten;
  einzeldatei?: RelPfad;
  /** Ordner- und Dateinamen, die beim Auflisten von oben verborgen bleiben. */
  verborgen?: readonly string[];
  /** Fenster für die Abfrage beim Fokus. */
  fenster?: Window;
  /** Beobachter-Klasse; null erzwingt Abfrage. */
  beobachter?: DateiBeobachterBauer | null;
  abfrageMs?: number;
  uhr?: () => number;
  adressen?: AdressenDienst;
}

export const fassungVonDatei = (datei: File): Fassung => ({ geaendert: datei.lastModified, groesse: datei.size });

const dekodierer = () => new TextDecoder('utf-8', { ignoreBOM: true });
const RUECKFALL_FEHLER = new Set(['NotSupportedError', 'TypeError', 'InvalidStateError', 'InvalidModificationError']);

export class OrdnerArbeitsbereich implements Arbeitsbereich {
  readonly id: string;
  readonly name: string;
  readonly art: AblageArt;
  readonly faehigkeiten: Faehigkeiten;
  readonly einzeldatei?: RelPfad;
  readonly wurzel: OrdnerGriff;
  private readonly verborgen: Set<string>;
  private readonly ueberwachung: Ueberwachung;
  private readonly adressen: AdressenDienst;
  private readonly uhr: () => number;
  private readonly anzeigen = new Map<RelPfad, { adresse: string; fassung: Fassung }>();
  /** Spiegel der Seiten unter `.klartext/` (Kommentare, `begleitdateien.ts`): Er zieht hier mit jedem Umbau mit. */
  private readonly spiegel: SpiegelOrt = {
    art: async (pfad) => ((await this.fassungOderNull(pfad)) !== null ? 'datei' : (await this.ordnerExistiert(pfad)) ? 'ordner' : null),
    verschieben: (von, nach) => this.verschiebeIntern(von, nach),
    jetzt: () => this.uhr(),
  };

  constructor(o: OrdnerBereichOptionen) {
    this.id = o.id;
    this.name = o.name;
    this.art = o.art;
    this.faehigkeiten = o.faehigkeiten;
    this.einzeldatei = o.einzeldatei;
    this.wurzel = o.wurzel;
    this.verborgen = new Set(o.verborgen ?? VERBORGENE_NAMEN);
    this.adressen = o.adressen ?? browserAdressen;
    this.uhr = o.uhr ?? UEBERWACHUNG_VORGABEN.uhr;
    this.ueberwachung = new Ueberwachung(
      {
        wurzel: this.wurzel,
        schnappschuss: () => this.schnappschuss(),
        fassungVon: (pfad) => this.fassungOderNull(pfad),
        istVerborgen: (pfad) => this.istVerborgen(pfad),
      },
      {
        ...UEBERWACHUNG_VORGABEN,
        abfrageMs: o.abfrageMs ?? UEBERWACHUNG_VORGABEN.abfrageMs,
        uhr: this.uhr,
        fenster: o.fenster,
        beobachter: o.beobachter,
      },
    );
  }

  // ---- Lesen ----

  auflisten(ordner: RelPfad, optionen?: { rekursiv?: boolean }): Promise<Ergebnis<Eintrag[]>> {
    return sicher(ordner, async () => {
      pruefePfad(ordner, true);
      const ergebnis: Eintrag[] = [];
      await this.sammeln(await this.ordnerGriff(ordner), ordner, !!optionen?.rekursiv, ergebnis);
      return ergebnis;
    });
  }

  info(pfad: RelPfad): Promise<Ergebnis<Eintrag>> {
    return sicher(pfad, async () => {
      pruefePfad(pfad, true);
      if (pfad === '') return { pfad, name: this.name, art: 'ordner' as const };
      const griff = await this.griff(pfad);
      return this.eintragAus(griff, pfad);
    });
  }

  leseText(pfad: RelPfad): Promise<Ergebnis<{ text: string; fassung: Fassung }>> {
    return sicher(pfad, async () => {
      const { daten, fassung } = await this.leseDatei(pfad);
      return { text: dekodierer().decode(daten), fassung };
    });
  }

  leseBinaer(pfad: RelPfad): Promise<Ergebnis<{ daten: Uint8Array; fassung: Fassung }>> {
    return sicher(pfad, () => this.leseDatei(pfad));
  }

  leseAnfang(pfad: RelPfad, bytes: number): Promise<Ergebnis<{ text: string; fassung: Fassung }>> {
    return this.leseStueck(pfad, 0, bytes).then((r) => (r.ok ? gut({ text: anfangAlsText(r.wert.daten, bytes), fassung: r.wert.fassung }) : r));
  }

  leseStueck(pfad: RelPfad, von: number, bytes: number): Promise<Ergebnis<Stueck>> {
    return sicher(pfad, async () => {
      pruefePfad(pfad, false);
      const datei = await (await this.dateiGriff(pfad)).getFile();
      const fassung = fassungVonDatei(datei);
      const daten = new Uint8Array(await datei.slice(von, von + bytes).arrayBuffer());
      this.ueberwachung.gelesen(pfad, fassung);
      return { daten, fassung };
    });
  }

  anzeigeUrl(pfad: RelPfad): Promise<Ergebnis<string>> {
    return sicher(pfad, async () => {
      pruefePfad(pfad, false);
      const datei = await (await this.dateiGriff(pfad)).getFile();
      const fassung = fassungVonDatei(datei);
      const vorher = this.anzeigen.get(pfad);
      if (vorher && gleicheFassung(vorher.fassung, fassung)) return vorher.adresse;
      if (vorher) this.adressen.freigeben(vorher.adresse);
      const adresse = this.adressen.erstellen(datei);
      this.anzeigen.set(pfad, { adresse, fassung });
      return adresse;
    });
  }

  // ---- Schreiben ----

  schreibeText(pfad: RelPfad, text: string, optionen?: SchreibOptionen): Promise<Ergebnis<Fassung>> {
    return this.schreibe(pfad, new TextEncoder().encode(text), optionen);
  }

  schreibeBinaer(pfad: RelPfad, daten: Uint8Array, optionen?: SchreibOptionen): Promise<Ergebnis<Fassung>> {
    return this.schreibe(pfad, daten, optionen);
  }

  /** Gab es den Ordner noch nicht, beginnt er ohne Spiegel (seine Seite ohne Text wie eine neue Seite). */
  ordnerAnlegen(pfad: RelPfad): Promise<Ergebnis<void>> {
    return sicher(pfad, () =>
      this.ueberwachung.waehrend(async () => {
        pruefePfad(pfad, false);
        const neu = (await this.spiegel.art(pfad).catch(() => undefined)) === null;
        await this.ordnerGriff(pfad, true);
        this.ueberwachung.eigenerUmbau([], [pfad]);
        if (neu) await spiegelFreimachen(this.spiegel, pfad, false);
      }),
    );
  }

  verschieben(pfad: RelPfad, ziel: RelPfad): Promise<Ergebnis<RelPfad>> {
    return sicher(pfad, () =>
      this.ueberwachung.waehrend(async () => {
        pruefePfad(pfad, false);
        pruefePfad(ziel, false);
        if (pfad === ziel) return ziel;
        if (liegtIn(ziel, pfad)) throw new AblageAusnahme('ungueltiger_name', ziel);
        await this.verschiebeIntern(pfad, ziel);
        await spiegelUmziehen(this.spiegel, pfad, ziel);
        return ziel;
      }),
    );
  }

  kopieren(pfad: RelPfad, ziel: RelPfad): Promise<Ergebnis<RelPfad>> {
    return sicher(pfad, () =>
      this.ueberwachung.waehrend(async () => {
        pruefePfad(pfad, false);
        pruefePfad(ziel, false);
        if (liegtIn(ziel, pfad)) throw new AblageAusnahme('ungueltiger_name', ziel);
        const quelle = await this.griff(pfad);
        const zielEltern = await this.ordnerGriff(elternPfad(ziel), true);
        if (await existiert(zielEltern, dateiName(ziel))) throw new AblageAusnahme('existiert_schon', ziel);
        await kopiereGriff(quelle, zielEltern, dateiName(ziel));
        this.ueberwachung.eigenerUmbau([], [ziel]);
        await spiegelFreimachen(this.spiegel, ziel, true);
        return ziel;
      }),
    );
  }

  inPapierkorb(pfad: RelPfad): Promise<Ergebnis<void>> {
    return sicher(pfad, () =>
      this.ueberwachung.waehrend(async () => {
        pruefePfad(pfad, false);
        if (this.einzeldatei !== undefined) throw new AblageAusnahme('keine_berechtigung', pfad);
        if (liegtIn(pfad, KLARTEXT_ORDNER)) throw new AblageAusnahme('ungueltiger_name', pfad);
        await this.griff(pfad);
        await this.verschiebeIntern(pfad, await this.papierkorbZiel(pfad));
      }),
    );
  }

  // ---- Überwachen und Schließen ----

  ueberwachen(rueckruf: (aenderungen: Aenderung[]) => void): () => void {
    return this.ueberwachung.anmelden(rueckruf);
  }

  /** Für Tests und den Fokuswechsel: sofort abgleichen. */
  async jetztAbgleichen(): Promise<void> {
    await this.ueberwachung.baumPruefen();
    await this.ueberwachung.dateienPruefen();
  }

  schliessen(): void {
    this.ueberwachung.anhalten();
    for (const { adresse } of this.anzeigen.values()) this.adressen.freigeben(adresse);
    this.anzeigen.clear();
  }

  // ---- Innenleben ----

  private async schreibe(pfad: RelPfad, daten: Uint8Array, optionen?: SchreibOptionen): Promise<Ergebnis<Fassung>> {
    return sicher(pfad, () =>
      this.ueberwachung.waehrend(async () => {
        pruefePfad(pfad, false);
        const eltern = await this.ordnerGriff(elternPfad(pfad), true);
        const vorhanden = await dateiOderNichts(eltern, dateiName(pfad));
        if (optionen?.neu && vorhanden) throw new AblageAusnahme('existiert_schon', pfad);
        if (optionen?.erwartet) {
          const jetzt = vorhanden ? fassungVonDatei(await vorhanden.getFile()) : null;
          if (!gleicheFassung(jetzt, optionen.erwartet)) throw new AblageAusnahme('konflikt', pfad);
        }
        const griff = vorhanden ?? (await eltern.getFileHandle(dateiName(pfad), { create: true }));
        await schreibeAtomar(griff, daten);
        const fassung = fassungVonDatei(await griff.getFile());
        this.ueberwachung.eigeneAenderung(pfad, fassung);
        if (!vorhanden && legtSeiteAn(optionen)) await spiegelFreimachen(this.spiegel, pfad, false);
        return fassung;
      }),
    );
  }

  private async leseDatei(pfad: RelPfad): Promise<{ daten: Uint8Array; fassung: Fassung }> {
    pruefePfad(pfad, false);
    const datei = await (await this.dateiGriff(pfad)).getFile();
    const fassung = fassungVonDatei(datei);
    const daten = new Uint8Array(await datei.arrayBuffer());
    this.ueberwachung.gelesen(pfad, fassung);
    return { daten, fassung };
  }

  private async verschiebeIntern(pfad: RelPfad, ziel: RelPfad): Promise<void> {
    const quellEltern = await this.ordnerGriff(elternPfad(pfad));
    const quelle = await this.griff(pfad);
    const zielEltern = await this.ordnerGriff(elternPfad(ziel), true);
    const nurSchreibweise = elternPfad(pfad) === elternPfad(ziel) && dateiName(pfad).toLowerCase() === dateiName(ziel).toLowerCase();
    if (nurSchreibweise) {
      // Unterscheidet das System Groß und Klein, kann es den Zielnamen schon als andere Datei geben.
      if (await namensGenauVorhanden(zielEltern, dateiName(ziel))) throw new AblageAusnahme('existiert_schon', ziel);
      // Auf Systemen ohne Unterscheidung von Groß und Klein wäre Kopieren auf sich selbst ein Verlust: Umweg über einen freien Namen.
      const zwischen = `.kt-umbenennen-${this.uhr()}`;
      await verschiebeGriff(quelle, quellEltern, dateiName(pfad), zielEltern, zwischen);
      await verschiebeGriff(await griffIn(zielEltern, zwischen), zielEltern, zwischen, zielEltern, dateiName(ziel));
    } else {
      if (await existiert(zielEltern, dateiName(ziel))) throw new AblageAusnahme('existiert_schon', ziel);
      await verschiebeGriff(quelle, quellEltern, dateiName(pfad), zielEltern, dateiName(ziel));
    }
    this.adressenFreigeben(pfad);
    this.ueberwachung.eigenerUmbau([pfad], [ziel]);
  }

  private async papierkorbZiel(pfad: RelPfad): Promise<RelPfad> {
    const jetzt = this.uhr();
    for (let n = 0; ; n++) {
      const ziel = verbinden(papierkorbOrdner(jetzt, n), pfad);
      if ((await this.fassungOderNull(ziel)) === null && !(await this.ordnerExistiert(ziel))) return ziel;
    }
  }

  private adressenFreigeben(prefix: RelPfad): void {
    for (const [pfad, { adresse }] of this.anzeigen) {
      if (!liegtIn(pfad, prefix)) continue;
      this.adressen.freigeben(adresse);
      this.anzeigen.delete(pfad);
    }
  }

  private istVerborgen(pfad: RelPfad): boolean {
    return teile(pfad).some((t) => this.verborgen.has(t));
  }

  private async sammeln(griff: OrdnerGriff, ordner: RelPfad, rekursiv: boolean, ziel: Eintrag[]): Promise<void> {
    const unterordner: [OrdnerGriff, RelPfad][] = [];
    const arbeiten: Promise<void>[] = [];
    for await (const [name, kind] of griff.entries()) {
      if (this.verborgen.has(name) || name.startsWith('.kt-umbenennen-')) continue;
      const pfad = verbinden(ordner, name);
      arbeiten.push(this.eintragAus(kind, pfad).then((e) => void ziel.push(e)));
      if (rekursiv && kind.kind === 'directory') unterordner.push([kind, pfad]);
    }
    await Promise.all(arbeiten);
    await Promise.all(unterordner.map(([g, p]) => this.sammeln(g, p, true, ziel)));
  }

  private async eintragAus(griff: Griff, pfad: RelPfad): Promise<Eintrag> {
    if (griff.kind === 'directory') return { pfad, name: dateiName(pfad), art: 'ordner' };
    return { pfad, name: dateiName(pfad), art: 'datei', fassung: fassungVonDatei(await griff.getFile()) };
  }

  private async schnappschuss(): Promise<Map<RelPfad, Fassung>> {
    const eintraege: Eintrag[] = [];
    await this.sammeln(this.wurzel, '', true, eintraege);
    return new Map(eintraege.filter((e) => e.fassung).map((e) => [e.pfad, e.fassung as Fassung]));
  }

  private async fassungOderNull(pfad: RelPfad): Promise<Fassung | null> {
    try {
      return fassungVonDatei(await (await this.dateiGriff(pfad)).getFile());
    } catch (ausnahme) {
      if (istNichtGefunden(ausnahme)) return null;
      throw ausnahme;
    }
  }

  private async ordnerExistiert(pfad: RelPfad): Promise<boolean> {
    try {
      await this.ordnerGriff(pfad);
      return true;
    } catch (ausnahme) {
      if (istNichtGefunden(ausnahme)) return false;
      throw ausnahme;
    }
  }

  private async ordnerGriff(pfad: RelPfad, anlegen = false): Promise<OrdnerGriff> {
    let griff = this.wurzel;
    for (const teil of teile(pfad)) griff = await griff.getDirectoryHandle(teil, { create: anlegen });
    return griff;
  }

  private async dateiGriff(pfad: RelPfad): Promise<DateiGriff> {
    const eltern = await this.ordnerGriff(elternPfad(pfad));
    return eltern.getFileHandle(dateiName(pfad));
  }

  private async griff(pfad: RelPfad): Promise<Griff> {
    return griffIn(await this.ordnerGriff(elternPfad(pfad)), dateiName(pfad));
  }
}

// ---- Hilfen ohne Zustand ----

/** Pfad muss bereits normalisiert sein und gültige Namen enthalten. */
function pruefePfad(pfad: RelPfad, leerErlaubt: boolean): void {
  if (pfad === '' && leerErlaubt) return;
  if (normalisieren(pfad) !== pfad || pfad === '' || !teile(pfad).every(gueltigerName)) {
    throw new AblageAusnahme('ungueltiger_name', pfad);
  }
}

async function griffIn(eltern: OrdnerGriff, name: string): Promise<Griff> {
  try {
    return await eltern.getFileHandle(name);
  } catch (ausnahme) {
    if (!istNichtGefunden(ausnahme)) throw ausnahme;
    return eltern.getDirectoryHandle(name);
  }
}

async function dateiOderNichts(eltern: OrdnerGriff, name: string): Promise<DateiGriff | null> {
  try {
    return await eltern.getFileHandle(name);
  } catch (ausnahme) {
    if ((ausnahme as { name?: string }).name === 'NotFoundError') return null;
    throw ausnahme;
  }
}

async function existiert(eltern: OrdnerGriff, name: string): Promise<boolean> {
  try {
    await griffIn(eltern, name);
    return true;
  } catch (ausnahme) {
    if (istNichtGefunden(ausnahme)) return false;
    throw ausnahme;
  }
}

/** Gibt es im Ordner einen Eintrag mit genau dieser Schreibweise? */
async function namensGenauVorhanden(eltern: OrdnerGriff, name: string): Promise<boolean> {
  for await (const [vorhanden] of eltern.entries()) if (vorhanden === name) return true;
  return false;
}

/** `createWritable` schreibt in eine Austauschdatei und übernimmt erst bei `close`; bei Fehlern bleibt das Original. */
async function schreibeAtomar(griff: DateiGriff, daten: Uint8Array | Blob): Promise<void> {
  const strom = await griff.createWritable({ keepExistingData: false });
  try {
    await strom.write(daten instanceof Uint8Array ? (daten as Uint8Array<ArrayBuffer>) : daten);
    await strom.close();
  } catch (ausnahme) {
    await strom.abort().catch(() => undefined);
    throw ausnahme;
  }
}

async function kopiereGriff(quelle: Griff, zielEltern: OrdnerGriff, name: string): Promise<void> {
  if (quelle.kind === 'file') {
    const ziel = await zielEltern.getFileHandle(name, { create: true });
    await schreibeAtomar(ziel, await quelle.getFile());
    return;
  }
  const zielOrdner = await zielEltern.getDirectoryHandle(name, { create: true });
  for await (const [kindName, kind] of quelle.entries()) await kopiereGriff(kind, zielOrdner, kindName);
}

/** Verschiebt einen Griff (mit `move`, sonst kopieren und entfernen); auch für die Dokumente im Browser. */
export async function verschiebeGriff(griff: Griff, quellEltern: OrdnerGriff, quellName: string, zielEltern: OrdnerGriff, zielName: string): Promise<void> {
  if (typeof griff.move === 'function') {
    try {
      await griff.move(zielEltern, zielName);
      return;
    } catch (ausnahme) {
      const name = (ausnahme as { name?: string }).name ?? '';
      if (!RUECKFALL_FEHLER.has(name)) throw ausnahme;
    }
  }
  await kopiereGriff(griff, zielEltern, zielName);
  await quellEltern.removeEntry(quellName, { recursive: true });
}

/** Einzelne Datei als Wurzel: genau ein Eintrag, nichts anlegen oder entfernen. */
export class EinzeldateiWurzel implements OrdnerGriff {
  readonly kind = 'directory' as const;
  constructor(private readonly datei: DateiGriff) {}

  get name(): string {
    return this.datei.name;
  }

  async getFileHandle(name: string, optionen?: { create?: boolean }): Promise<DateiGriff> {
    if (name === this.datei.name) return this.datei;
    throw domFehler(optionen?.create ? 'NotAllowedError' : 'NotFoundError');
  }

  async getDirectoryHandle(_name: string, optionen?: { create?: boolean }): Promise<OrdnerGriff> {
    throw domFehler(optionen?.create ? 'NotAllowedError' : 'NotFoundError');
  }

  async removeEntry(): Promise<void> {
    throw domFehler('NotAllowedError');
  }

  async *entries(): AsyncIterable<[string, DateiGriff | OrdnerGriff]> {
    yield [this.datei.name, this.datei];
  }
}

function domFehler(name: string): Error {
  const fehler = new Error(name);
  fehler.name = name;
  return fehler;
}

// ---- Einzeldokumente ----

/**
 * Ein Einzeldatei-Bereich, dessen Ordner sich öffnen lässt (Browser: Ordnerwahl, die die Datei enthält; Tauri: der
 * freigegebene Elternordner). Liefert den Ordner als Bereich und den Pfad der Datei darin.
 */
export interface EinzeldateiOrdner {
  ordnerOeffnen(): Promise<Ergebnis<{ bereich: Arbeitsbereich; seite: RelPfad }>>;
}

export function mitOrdnerZugang(bereich: Arbeitsbereich | null | undefined): (Arbeitsbereich & EinzeldateiOrdner) | null {
  return bereich && typeof (bereich as Partial<EinzeldateiOrdner>).ordnerOeffnen === 'function'
    ? (bereich as Arbeitsbereich & EinzeldateiOrdner)
    : null;
}

/**
 * Orte, an die "Speichern unter" ein Einzeldokument legt; je Plattform eine Umsetzung. Fehlt ein Ort, bietet die
 * Oberfläche ihn nicht an. Beide liefern einen Einzeldatei-Bereich (`einzeldatei` gesetzt), noch ohne Inhalt.
 */
export interface EinzeldateiZiele {
  /** Neue Datei über den Speicherdialog (Browser: showSaveFilePicker, Tauri: Dialog des Systems). */
  neueDateiWaehlen?(vorschlag: string): Promise<Ergebnis<Arbeitsbereich>>;
  /**
   * Neue Datei im Speicher des Browsers bzw. der App (gilt nur auf diesem Gerät); `id` legt die Kennung fest (Sicherung
   * eines neuen Dokuments), sonst entsteht eine neue.
   */
  imSpeicherAnlegen?(name: string, daten: Uint8Array, id?: string): Promise<Ergebnis<Arbeitsbereich>>;
}

/** Ein Einzeldokument im Speicher des Browsers (Liste "Im Browser" der Startseite). */
export interface BrowserDokument {
  /** Kennung wie in "Zuletzt geöffnet". */
  id: string;
  name: string;
  groesse: number;
  /** Zuletzt geändert (Zeitpunkt der Datei). */
  geaendert: number;
}

/**
 * Einzeldokumente im Speicher des Browsers mit eigenem Papierkorb. Im Browser gibt es keinen Papierkorb des Systems,
 * darum geht Entfernen erst in den Papierkorb im Browser; endgültig löscht nur `endgueltigLoeschen` (von Hand).
 * Die Liste liest den Speicher selbst, sie hängt nicht an "Zuletzt geöffnet".
 */
export interface BrowserDokumentAblage {
  /** Dokumente, zuletzt geänderte zuerst. */
  liste(): Promise<BrowserDokument[]>;
  papierkorb(): Promise<BrowserDokument[]>;
  /** Öffnet das Dokument als Einzeldatei-Bereich und trägt es wieder in "Zuletzt geöffnet" ein. */
  oeffnen(id: string): Promise<Ergebnis<Arbeitsbereich>>;
  /** Die Datei, wie sie gespeichert ist (zum Herunterladen). */
  lesen(id: string): Promise<Ergebnis<{ name: string; daten: Blob }>>;
  /** In den Papierkorb im Browser; der Eintrag in "Zuletzt geöffnet" geht mit. */
  inPapierkorb(id: string): Promise<Ergebnis<void>>;
  /** Aus dem Papierkorb zurück in die Liste. */
  wiederherstellen(id: string): Promise<Ergebnis<void>>;
  /** Löscht genau diese Dokumente aus dem Papierkorb, nie aus der Liste; liefert die Zahl der gelöschten. */
  endgueltigLoeschen(ids: string[]): Promise<Ergebnis<number>>;
}

/** Ein neues Dokument hat noch keinen Ort: Bereich ohne Dateien, bis "Speichern unter" ihn wählt. */
export const FAEHIGKEITEN_ENTWURF: Faehigkeiten = {
  dauerhaft: false,
  ordner: false,
  schreiben: true,
  ueberwachen: 'abfrage',
  papierkorb: 'eigener',
  imDateimanagerZeigen: false,
};

/**
 * Bereich eines neuen Dokuments ohne Ort: leer, schreibt nichts. Das Dokument liegt bis "Speichern unter" nur im
 * Dokument-Kern (der ohne Pfad nie speichert), der Schutz beim Verlassen warnt vor Verlust.
 */
export class EntwurfBereich implements Arbeitsbereich {
  readonly art: AblageArt = 'browser-speicher';
  readonly faehigkeiten = FAEHIGKEITEN_ENTWURF;

  constructor(
    readonly id: string,
    readonly name: string,
  ) {}

  async auflisten(): Promise<Ergebnis<Eintrag[]>> {
    return gut([]);
  }

  async info(pfad: RelPfad): Promise<Ergebnis<Eintrag>> {
    return pfad === '' ? gut({ pfad, name: this.name, art: 'ordner' }) : schlecht('nicht_gefunden', pfad);
  }

  async leseText(pfad: RelPfad): Promise<Ergebnis<{ text: string; fassung: Fassung }>> {
    return schlecht('nicht_gefunden', pfad);
  }

  async leseBinaer(pfad: RelPfad): Promise<Ergebnis<{ daten: Uint8Array; fassung: Fassung }>> {
    return schlecht('nicht_gefunden', pfad);
  }

  async leseAnfang(pfad: RelPfad): Promise<Ergebnis<{ text: string; fassung: Fassung }>> {
    return schlecht('nicht_gefunden', pfad);
  }

  async leseStueck(pfad: RelPfad): Promise<Ergebnis<Stueck>> {
    return schlecht('nicht_gefunden', pfad);
  }

  async anzeigeUrl(pfad: RelPfad): Promise<Ergebnis<string>> {
    return schlecht('nicht_gefunden', pfad);
  }

  async schreibeText(pfad: RelPfad): Promise<Ergebnis<Fassung>> {
    return schlecht('keine_berechtigung', pfad);
  }

  async schreibeBinaer(pfad: RelPfad): Promise<Ergebnis<Fassung>> {
    return schlecht('keine_berechtigung', pfad);
  }

  async ordnerAnlegen(pfad: RelPfad): Promise<Ergebnis<void>> {
    return schlecht('keine_berechtigung', pfad);
  }

  async verschieben(pfad: RelPfad): Promise<Ergebnis<RelPfad>> {
    return schlecht('keine_berechtigung', pfad);
  }

  async kopieren(pfad: RelPfad): Promise<Ergebnis<RelPfad>> {
    return schlecht('keine_berechtigung', pfad);
  }

  async inPapierkorb(pfad: RelPfad): Promise<Ergebnis<void>> {
    return schlecht('keine_berechtigung', pfad);
  }

  ueberwachen(): () => void {
    return () => undefined;
  }

  schliessen(): void {}
}

export const FAEHIGKEITEN_ORDNER: Faehigkeiten = {
  dauerhaft: true,
  ordner: true,
  schreiben: true,
  ueberwachen: 'abfrage',
  papierkorb: 'eigener',
  imDateimanagerZeigen: false,
};
