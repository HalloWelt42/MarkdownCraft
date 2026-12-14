/**
 * Arbeitsbereiche im Speicher des Browsers (Origin Private File System), in jedem Browser verfügbar.
 * Je Speicherbereich ein Unterordner `bereiche/<id>`; Namen stehen in IndexedDB.
 *
 * Papierkorb im Browser: Ein gelöschter Bereich wandert nach `bereiche-papierkorb/<id>`, sein Eintrag bleibt
 * mit `entfernt` (Name fürs Wiederherstellen). Im Browser gibt es keinen Papierkorb des Systems; endgültig gelöscht wird
 * nur von Hand und nur aus diesem Papierkorb.
 */
import {
  gut,
  schlecht,
  type Arbeitsbereich,
  type BereichFolgen,
  type BereichImPapierkorb,
  type Eintrag,
  type Ergebnis,
  type Faehigkeiten,
} from './schnittstelle';
import type { Griff, OrdnerGriff } from './griffe';
import { AblageAusnahme, istNichtGefunden, sicher } from './fehler';
import { OrdnerArbeitsbereich, verschiebeGriff } from './gemeinsam';
import { standAus } from './bereich-folgen';
import type { BereichUmgebung } from './browser-ordner';
import type { AblageSpeicher, SpeicherbereichEintrag } from './zuletzt';

/** Eine Datei eines Bereichs für die Gesamtsicherung; gelesen wird sie erst beim Packen. */
export interface RohDatei {
  pfad: string;
  datei: () => Promise<File>;
}

export const BEREICHE_ORDNER = 'bereiche';
export const BEREICHE_PAPIERKORB = 'bereiche-papierkorb';

export const FAEHIGKEITEN_SPEICHER: Faehigkeiten = {
  dauerhaft: false,
  ordner: true,
  schreiben: true,
  ueberwachen: 'abfrage',
  papierkorb: 'eigener',
  imDateimanagerZeigen: false,
};

export interface BrowserSpeicherOptionen {
  speicher: AblageSpeicher<Griff>;
  /** Wurzel des privaten Dateisystems; Vorgabe `navigator.storage.getDirectory()`. */
  wurzel?: () => Promise<OrdnerGriff>;
  /** Bittet den Browser, die Daten nicht bei Platzmangel zu räumen. */
  dauerhaftAnfragen?: () => Promise<boolean>;
  neueId?: () => string;
  uhr?: () => number;
  umgebung?: BereichUmgebung;
}

export class BrowserSpeicherZugang {
  private readonly wurzel: () => Promise<OrdnerGriff>;
  private readonly dauerhaftAnfragen: () => Promise<boolean>;
  private readonly neueId: () => string;
  private readonly uhr: () => number;

  constructor(private readonly o: BrowserSpeicherOptionen) {
    this.wurzel = o.wurzel ?? (() => navigator.storage.getDirectory() as unknown as Promise<OrdnerGriff>);
    this.dauerhaftAnfragen = o.dauerhaftAnfragen ?? (() => navigator.storage?.persist?.() ?? Promise.resolve(false));
    this.neueId = o.neueId ?? (() => crypto.randomUUID());
    this.uhr = o.uhr ?? (() => Date.now());
  }

  get verfuegbar(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.storage?.getDirectory === 'function';
  }

  /** Bereiche in der Liste (ohne die im Papierkorb), älteste zuerst. */
  async liste(): Promise<SpeicherbereichEintrag[]> {
    const alle = await this.o.speicher.speicherbereiche.alle().catch(() => []);
    return alle.filter((e) => e.entfernt === undefined).sort((a, b) => a.angelegt - b.angelegt);
  }

  async anlegen(name: string): Promise<Ergebnis<Arbeitsbereich>> {
    const eintrag: SpeicherbereichEintrag = { id: this.neueId(), name, angelegt: this.uhr() };
    const ordner = await sicher(undefined, () => this.bereichsOrdner(eintrag.id, true));
    if (!ordner.ok) return ordner;
    await this.o.speicher.speicherbereiche.schreiben(eintrag.id, eintrag).catch(() => undefined);
    await this.dauerhaftAnfragen().catch(() => false);
    return gut(this.bereichAus(eintrag, ordner.wert));
  }

  /** Der Bereich ist offen: Er kommt in "Zuletzt geöffnet", sofern es ihn in der Liste gibt (keine Sicherung). */
  async geoeffnet(bereich: Arbeitsbereich): Promise<void> {
    const eintrag = await this.eintrag(bereich.id);
    if (eintrag && eintrag.entfernt === undefined) await this.o.speicher.zuletzt.eintragen({ id: eintrag.id, name: eintrag.name, art: 'browser-speicher' });
  }

  /** Holt den Bereich; in "Zuletzt geöffnet" kommt er erst, wenn er offen ist (`geoeffnet`). */
  async oeffnen(id: string): Promise<Ergebnis<Arbeitsbereich>> {
    const eintrag = await this.eintrag(id);
    if (!eintrag || eintrag.entfernt !== undefined) return schlecht('nicht_gefunden');
    const ordner = await sicher(undefined, () => this.bereichsOrdner(id, false));
    if (!ordner.ok) return ordner;
    return gut(this.bereichAus(eintrag, ordner.wert));
  }

  // ---- Papierkorb im Browser ----

  /** Alle Einträge des Bereichs für die Folgenvorschau; der Stand gilt für genau diese. */
  async folgen(id: string): Promise<Ergebnis<BereichFolgen>> {
    const eintrag = await this.eintrag(id);
    if (!eintrag || eintrag.entfernt !== undefined) return schlecht('nicht_gefunden');
    const eintraege = await this.eintraegeVon(eintrag);
    if (!eintraege.ok) return eintraege;
    return gut({
      id,
      name: eintrag.name,
      papierkorb: { art: 'browser' },
      eintraege: eintraege.wert,
      mitgenommen: [],
      verborgen: 0,
      stand: standAus(eintraege.wert),
    });
  }

  /** Legt den Bereich in den Papierkorb im Browser, aber nur im Stand der Vorschau (sonst `konflikt`, nichts geändert). */
  async inPapierkorb(id: string, stand: string): Promise<Ergebnis<BereichImPapierkorb>> {
    const eintrag = await this.eintrag(id);
    if (!eintrag || eintrag.entfernt !== undefined) return schlecht('nicht_gefunden');
    const eintraege = await this.eintraegeVon(eintrag);
    if (!eintraege.ok) return eintraege;
    if (standAus(eintraege.wert) !== stand) return schlecht('konflikt');
    const umgelegt = await this.umlegen(BEREICHE_ORDNER, BEREICHE_PAPIERKORB, id);
    if (!umgelegt.ok) return umgelegt;
    const entfernt = this.uhr();
    await this.o.speicher.speicherbereiche.schreiben(id, { ...eintrag, entfernt });
    await this.o.speicher.zuletzt.vergessen(id);
    return gut({ id, name: eintrag.name, geloescht: entfernt });
  }

  async papierkorb(): Promise<BereichImPapierkorb[]> {
    const alle = await this.o.speicher.speicherbereiche.alle().catch((): SpeicherbereichEintrag[] => []);
    return alle
      .filter((e): e is SpeicherbereichEintrag & { entfernt: number } => e.entfernt !== undefined)
      .sort((a, b) => b.entfernt - a.entfernt)
      .map((e) => ({ id: e.id, name: e.name, geloescht: e.entfernt }));
  }

  async wiederherstellen(id: string): Promise<Ergebnis<{ id: string; name: string }>> {
    const eintrag = await this.eintrag(id);
    if (!eintrag || eintrag.entfernt === undefined) return schlecht('nicht_gefunden');
    const umgelegt = await this.umlegen(BEREICHE_PAPIERKORB, BEREICHE_ORDNER, id);
    if (!umgelegt.ok) return umgelegt;
    const { entfernt: _, ...zurueck } = eintrag;
    await this.o.speicher.speicherbereiche.schreiben(id, zurueck);
    return gut({ id, name: eintrag.name });
  }

  /** Alle Einträge eines Bereichs im Papierkorb, für die Folgenvorschau des endgültigen Löschens. */
  async papierkorbInhalt(id: string): Promise<Ergebnis<Eintrag[]>> {
    const eintrag = await this.eintrag(id);
    if (!eintrag || eintrag.entfernt === undefined) return schlecht('nicht_gefunden');
    return this.eintraegeVon(eintrag, BEREICHE_PAPIERKORB);
  }

  /** Löscht genau diese Bereiche endgültig, nur aus dem Papierkorb (nie einen Bereich der Liste). */
  endgueltigLoeschen(ids: string[]): Promise<Ergebnis<number>> {
    return sicher(undefined, async () => {
      const korb = await this.oberOrdner(BEREICHE_PAPIERKORB, false);
      let geloescht = 0;
      for (const id of ids) {
        const eintrag = await this.eintrag(id);
        if (!eintrag || eintrag.entfernt === undefined) continue;
        try {
          await korb?.removeEntry(id, { recursive: true });
        } catch (ausnahme) {
          if (!istNichtGefunden(ausnahme)) throw ausnahme;
        }
        await this.o.speicher.speicherbereiche.entfernen(id);
        geloescht++;
      }
      return geloescht;
    });
  }

  // ---- Gesamtsicherung ----

  /**
   * Alle Dateien eines Bereichs, so wie sie liegen, auch `.klartext/` (Kommentare, Papierkorb des Bereichs). Pfade
   * relativ zum Bereich mit `/`; gelesen wird erst über `datei()`, damit eine Sicherung nicht alles zugleich hält.
   */
  async dateienRoh(id: string): Promise<Ergebnis<RohDatei[]>> {
    return sicher(undefined, async () => {
      const ergebnis: RohDatei[] = [];
      const offen: [OrdnerGriff, string][] = [[await this.bereichsOrdner(id, false), '']];
      while (offen.length) {
        const [ordner, pfad] = offen.pop() as [OrdnerGriff, string];
        for await (const [name, kind] of ordner.entries()) {
          const voll = pfad ? `${pfad}/${name}` : name;
          if (kind.kind === 'directory') offen.push([kind, voll]);
          else ergebnis.push({ pfad: voll, datei: () => kind.getFile() });
        }
      }
      return ergebnis.sort((x, y) => (x.pfad < y.pfad ? -1 : 1));
    });
  }

  /** Gibt es die Kennung schon, in der Liste oder im Papierkorb? Dann bekommt ein eingespielter Bereich eine neue. */
  async kennungBelegt(id: string): Promise<boolean> {
    if (await this.eintrag(id)) return true;
    for (const ober of [BEREICHE_ORDNER, BEREICHE_PAPIERKORB]) {
      if (await this.bereichsOrdner(id, false, ober).then(() => true, () => false)) return true;
    }
    return false;
  }

  /**
   * Legt einen Bereich aus einer Sicherung an: mit `wunschId`, wenn sie frei ist, sonst mit einer neuen Kennung. Erst
   * wenn alle Dateien liegen, steht er in der Liste; bricht es vorher ab, sieht man ihn nicht. Pfade müssen geprüft
   * sein (`sicherung/format.ts`); vorhandene Dateien gibt es im neuen Ordner nicht, überschrieben wird also nichts.
   */
  async ausSicherungAnlegen(
    name: string,
    wunschId: string | null,
    dateien: AsyncIterable<{ pfad: string; daten: Uint8Array }>,
  ): Promise<Ergebnis<{ id: string; dateien: number }>> {
    const id = wunschId && !(await this.kennungBelegt(wunschId)) ? wunschId : this.neueId();
    const geschrieben = await sicher(undefined, async () => {
      const wurzel = await this.bereichsOrdner(id, true);
      let anzahl = 0;
      for await (const { pfad, daten } of dateien) {
        const stuecke = pfad.split('/');
        let ordner = wurzel;
        for (const teil of stuecke.slice(0, -1)) ordner = await ordner.getDirectoryHandle(teil, { create: true });
        const datei = await ordner.getFileHandle(stuecke[stuecke.length - 1], { create: true });
        const strom = await datei.createWritable({ keepExistingData: false });
        await strom.write(daten as Uint8Array<ArrayBuffer>);
        await strom.close();
        anzahl++;
      }
      return anzahl;
    });
    if (!geschrieben.ok) {
      // Nur den Ordner, den dieser Aufruf eben unter einer freien Kennung angelegt hat: Ohne Eintrag in der Liste sähe
      // ihn niemand, er belegte nur Platz. Vorhandene Bereiche berührt das nie.
      await (await this.oberOrdner(BEREICHE_ORDNER, false))?.removeEntry(id, { recursive: true }).catch(() => undefined);
      return geschrieben;
    }
    await this.o.speicher.speicherbereiche.schreiben(id, { id, name, angelegt: this.uhr() });
    await this.dauerhaftAnfragen().catch(() => false);
    return gut({ id, dateien: geschrieben.wert });
  }

  // ---- Innenleben ----

  private eintrag(id: string): Promise<SpeicherbereichEintrag | undefined> {
    return this.o.speicher.speicherbereiche.lesen(id).catch(() => undefined);
  }

  private async eintraegeVon(eintrag: SpeicherbereichEintrag, ober = BEREICHE_ORDNER): Promise<Ergebnis<Eintrag[]>> {
    const ordner = await sicher(undefined, () => this.bereichsOrdner(eintrag.id, false, ober));
    if (!ordner.ok) return ordner;
    const bereich = this.bereichAus(eintrag, ordner.wert);
    try {
      return await bereich.auflisten('', { rekursiv: true });
    } finally {
      bereich.schliessen();
    }
  }

  private async oberOrdner(name: string, anlegen: boolean): Promise<OrdnerGriff | null> {
    try {
      return await (await this.wurzel()).getDirectoryHandle(name, { create: anlegen });
    } catch (ausnahme) {
      if (!anlegen && istNichtGefunden(ausnahme)) return null;
      throw ausnahme;
    }
  }

  /** Legt den Ordner eines Bereichs von `von` nach `nach`; liegt dort schon einer, bleibt alles, wie es ist. */
  private umlegen(von: string, nach: string, id: string): Promise<Ergebnis<void>> {
    return sicher(undefined, async () => {
      const quelle = await this.oberOrdner(von, false);
      if (!quelle) throw new AblageAusnahme('nicht_gefunden');
      const ordner = await quelle.getDirectoryHandle(id);
      const ziel = await this.oberOrdner(nach, true);
      if (!ziel) throw new AblageAusnahme('unbekannt');
      if (await ziel.getDirectoryHandle(id).then(() => true, () => false)) throw new AblageAusnahme('existiert_schon');
      await verschiebeGriff(ordner, quelle, id, ziel, id);
    });
  }

  private async bereichsOrdner(id: string, anlegen: boolean, ober = BEREICHE_ORDNER): Promise<OrdnerGriff> {
    const bereiche = await (await this.wurzel()).getDirectoryHandle(ober, { create: anlegen });
    return bereiche.getDirectoryHandle(id, { create: anlegen });
  }

  private bereichAus(eintrag: SpeicherbereichEintrag, wurzel: OrdnerGriff): OrdnerArbeitsbereich {
    return new OrdnerArbeitsbereich({
      ...this.o.umgebung,
      id: eintrag.id,
      name: eintrag.name,
      art: 'browser-speicher',
      wurzel,
      beobachter: null,
      faehigkeiten: FAEHIGKEITEN_SPEICHER,
    });
  }
}
