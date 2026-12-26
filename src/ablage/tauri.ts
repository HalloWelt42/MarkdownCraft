/**
 * Ablage "tauri": echte Ordner und Dateien der Desktop-App über die eigenen Befehle in `src-tauri/src/befehle.rs`.
 * Die Rust-Seite prüft jeden Pfad gegen die Wurzel, schreibt atomar mit Fassungsprüfung, legt in den Papierkorb des
 * Systems und überwacht mit gebündelten Ereignissen (eigene Schreibvorgänge meldet sie nicht). Orte kommen nur aus einer
 * Handlung von außen dazu (Dialog, Ablegen, Öffnen mit) und bleiben als Freigaben in den App-Daten gemerkt.
 *
 * Alles, was Tauri betrifft, läuft über `TauriAufrufe`; Tests setzen dort eine Attrappe ein.
 */
import {
  anfangAlsText,
  gut,
  istFehlerArt,
  schlecht,
  type Ablage,
  type AblageFehler,
  type Aenderung,
  type Arbeitsbereich,
  type BereichFolgen,
  type BereichImPapierkorb,
  type EigenerBereich,
  type Eintrag,
  type Ergebnis,
  type Faehigkeiten,
  type Fassung,
  type RelPfad,
  type SchreibOptionen,
  type Stueck,
  type ZuletztEintrag,
} from './schnittstelle';
import type { EinzeldateiOrdner, EinzeldateiZiele } from './gemeinsam';
import type { LokalerOrt, MitSpeicherOrt } from './speicherort';
import { anbindungAus, type Anbindung } from './anbindung';
import { standAus } from './bereich-folgen';
import { legtSeiteAn, spiegelFreimachen, spiegelUmziehen, type SpiegelOrt } from './begleitdateien';
import { AblageAusnahme } from './fehler';
import { TAURI_TEXTE } from '../texte/tauri';
import { istHandschrift } from '../kern/pfade';

// ---------- Anschluss an Tauri ----------

export interface AufrufOptionen {
  headers?: Record<string, string>;
}

/** Was die Ablage von Tauri braucht: Befehle, Ereignisse, Adressen fürs Asset-Protokoll. */
export interface TauriAufrufe {
  aufrufen<T>(befehl: string, argumente?: Record<string, unknown> | Uint8Array, optionen?: AufrufOptionen): Promise<T>;
  hoeren<T>(ereignis: string, rueckruf: (nutzlast: T) => void): Promise<() => void>;
  dateiAdresse(systemPfad: string): string;
}

/** Der echte Anschluss; Module von Tauri erst bei Bedarf laden (die Web-App braucht sie nie). */
export function tauriAufrufe(): TauriAufrufe {
  const kern = import('@tauri-apps/api/core');
  const ereignisse = import('@tauri-apps/api/event');
  let adresse: ((pfad: string) => string) | null = null;
  void kern.then((k) => (adresse = k.convertFileSrc));
  return {
    aufrufen: async (befehl, argumente, optionen) =>
      (await kern).invoke(befehl, argumente, optionen?.headers ? { headers: optionen.headers } : undefined),
    hoeren: async (ereignis, rueckruf) => (await ereignisse).listen(ereignis, (e) => rueckruf(e.payload as never)),
    dateiAdresse: (pfad) => {
      if (!adresse) throw new Error('Tauri ist noch nicht geladen');
      return adresse(pfad);
    },
  };
}

export const TAURI_VORGABEN = {
  /** Bündelung der Ereignisse beim Überwachen (die Vorgabe des Systems von 2 s ist für einen Editor zu träge). */
  verzoegerungMs: 300,
};

/** Ereignisse der Rust-Seite. */
export const TAURI_EREIGNISSE = {
  aenderungen: 'kt://aenderungen',
  uebergabe: 'kt://uebergabe',
} as const;

// ---------- Daten der Rust-Seite ----------

/** Freigabe, wie `freigaben.rs` sie liefert. */
interface Freigabe {
  id: string;
  name: string;
  wurzel: string;
  einzeldatei?: string;
  speicher: boolean;
  seite?: string;
  zuletzt?: number;
}

/** Inhalt eines Speicherbereichs der App für die Folgenvorschau (`ablage_speicherbereich_folgen`). */
interface BereichInhalt extends Freigabe {
  eintraege: Eintrag[];
}

/** Geöffnete Freigabe (`ablage_oeffnen`): Jede Öffnung hat ihre eigene Sitzung, über die alle Dateibefehle laufen. */
interface Geoeffnet extends Freigabe {
  sitzung: string;
}

/** Abgelehnter Aufruf als Fehler mit fester Art (Rust liefert `{ art, pfad?, ursache? }`, Tauri selbst Text). */
export function fehlerAus(ausnahme: unknown, pfad?: RelPfad): AblageFehler {
  const roh = ausnahme as Partial<AblageFehler> | null;
  if (roh && typeof roh === 'object' && istFehlerArt(roh.art)) {
    return { art: roh.art, pfad: roh.pfad ?? pfad, ursache: roh.ursache };
  }
  return { art: 'unbekannt', pfad, ursache: String(ausnahme) };
}

async function versuchen<T>(arbeit: () => Promise<T>, pfad?: RelPfad): Promise<Ergebnis<T>> {
  try {
    return gut(await arbeit());
  } catch (ausnahme) {
    return { ok: false, fehler: fehlerAus(ausnahme, pfad) };
  }
}

/** Gegenstück zu `rahmen` in `befehle.rs`: 8 Byte Änderungszeit, 8 Byte Größe (little-endian), dann die Daten. */
export function rahmenLesen(antwort: ArrayBuffer | Uint8Array | number[]): { daten: Uint8Array; fassung: Fassung } {
  const bytes = antwort instanceof Uint8Array ? antwort : antwort instanceof ArrayBuffer ? new Uint8Array(antwort) : Uint8Array.from(antwort);
  const sicht = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    fassung: { geaendert: Number(sicht.getBigUint64(0, true)), groesse: Number(sicht.getBigUint64(8, true)) },
    daten: bytes.slice(16),
  };
}

const dekodierer = () => new TextDecoder('utf-8', { ignoreBOM: true });

export const FAEHIGKEITEN_TAURI: Faehigkeiten = {
  dauerhaft: true,
  ordner: true,
  schreiben: true,
  ueberwachen: 'echt',
  papierkorb: 'system',
  imDateimanagerZeigen: true,
};

// ---------- Bereich ----------

type Rueckruf = (aenderungen: Aenderung[]) => void;

export class TauriBereich implements Arbeitsbereich, EinzeldateiOrdner, MitSpeicherOrt {
  readonly id: string;
  readonly name: string;
  /** Speicher der App (App-Daten) oder ein Ordner bzw. eine Datei auf dem Gerät. */
  readonly speicherOrt: LokalerOrt;
  readonly art = 'tauri' as const;
  readonly faehigkeiten: Faehigkeiten;
  readonly einzeldatei?: RelPfad;
  /** Sitzung dieser Öffnung auf der Rust-Seite; das Schließen trifft nur sie, nie eine neuere Öffnung derselben Freigabe. */
  private readonly sitzung: string;
  private readonly rueckrufe = new Set<Rueckruf>();
  private abmelden: (() => void) | null = null;
  /** Starten und Beenden der Überwachung nacheinander, damit ein spätes Beenden kein neues Starten aufhebt. */
  private steuerung: Promise<void> = Promise.resolve();
  private geschlossen = false;
  /** Spiegel der Seiten unter `.klartext/` (Kommentare, `begleitdateien.ts`): Er zieht hier mit jedem Umbau mit. */
  private readonly spiegel: SpiegelOrt = {
    art: async (pfad) => {
      const r = await this.befehl<Eintrag>('bereich_info', { pfad }, pfad);
      if (r.ok) return r.wert.art;
      if (r.fehler.art === 'nicht_gefunden') return null;
      throw new AblageAusnahme(r.fehler.art, pfad);
    },
    verschieben: async (von, nach) => {
      await this.tauri.aufrufen('bereich_verschieben', { sitzung: this.sitzung, pfad: von, ziel: nach });
    },
    jetzt: () => Date.now(),
  };

  constructor(
    freigabe: Geoeffnet,
    private readonly tauri: TauriAufrufe,
    private readonly ablage: TauriAblage,
  ) {
    this.id = freigabe.id;
    this.sitzung = freigabe.sitzung;
    this.name = freigabe.name;
    this.einzeldatei = freigabe.einzeldatei;
    this.speicherOrt = freigabe.speicher ? 'app' : 'ordner';
    this.faehigkeiten = freigabe.einzeldatei ? { ...FAEHIGKEITEN_TAURI, ordner: false } : FAEHIGKEITEN_TAURI;
  }

  private befehl<T>(name: string, argumente: Record<string, unknown>, pfad?: RelPfad): Promise<Ergebnis<T>> {
    return versuchen(() => this.tauri.aufrufen<T>(name, { sitzung: this.sitzung, ...argumente }), pfad);
  }

  auflisten(ordner: RelPfad, optionen?: { rekursiv?: boolean }): Promise<Ergebnis<Eintrag[]>> {
    return this.befehl('bereich_auflisten', { ordner, rekursiv: !!optionen?.rekursiv }, ordner);
  }

  async info(pfad: RelPfad): Promise<Ergebnis<Eintrag>> {
    const r = await this.befehl<Eintrag>('bereich_info', { pfad }, pfad);
    if (r.ok && pfad === '') return gut({ ...r.wert, name: this.name });
    return r;
  }

  async leseBinaer(pfad: RelPfad): Promise<Ergebnis<{ daten: Uint8Array; fassung: Fassung }>> {
    const r = await this.befehl<ArrayBuffer>('bereich_lesen', { pfad }, pfad);
    return r.ok ? gut(rahmenLesen(r.wert)) : r;
  }

  async leseText(pfad: RelPfad): Promise<Ergebnis<{ text: string; fassung: Fassung }>> {
    const r = await this.leseBinaer(pfad);
    return r.ok ? gut({ text: dekodierer().decode(r.wert.daten), fassung: r.wert.fassung }) : r;
  }

  async leseAnfang(pfad: RelPfad, bytes: number): Promise<Ergebnis<{ text: string; fassung: Fassung }>> {
    const r = await this.leseStueck(pfad, 0, bytes);
    return r.ok ? gut({ text: anfangAlsText(r.wert.daten, bytes), fassung: r.wert.fassung }) : r;
  }

  async leseStueck(pfad: RelPfad, von: number, bytes: number): Promise<Ergebnis<Stueck>> {
    const r = await this.befehl<ArrayBuffer>('bereich_lesen_stueck', { pfad, von, laenge: bytes }, pfad);
    return r.ok ? gut(rahmenLesen(r.wert)) : r;
  }

  /** Asset-Protokoll; die Fassung in der Adresse sorgt nach einer Änderung für eine neue Anzeige. */
  async anzeigeUrl(pfad: RelPfad): Promise<Ergebnis<string>> {
    const r = await this.befehl<{ pfad: string; fassung: Fassung }>('bereich_anzeige', { pfad }, pfad);
    if (!r.ok) return r;
    return versuchen(async () => `${this.tauri.dateiAdresse(r.wert.pfad)}?f=${r.wert.fassung.geaendert}-${r.wert.fassung.groesse}`, pfad);
  }

  schreibeText(pfad: RelPfad, text: string, optionen?: SchreibOptionen): Promise<Ergebnis<Fassung>> {
    return this.schreibeBinaer(pfad, new TextEncoder().encode(text), optionen);
  }

  /** Inhalt roh im Rumpf, alles andere in Kopfzeilen (siehe `bereich_schreiben`). */
  async schreibeBinaer(pfad: RelPfad, daten: Uint8Array, optionen?: SchreibOptionen): Promise<Ergebnis<Fassung>> {
    const kopf: Record<string, string> = { 'kt-sitzung': this.sitzung, 'kt-pfad': encodeURIComponent(pfad) };
    if (optionen?.erwartet) kopf['kt-erwartet'] = `${optionen.erwartet.geaendert}:${optionen.erwartet.groesse}`;
    if (optionen?.neu) kopf['kt-neu'] = '1';
    const r = await versuchen(() => this.tauri.aufrufen<Fassung>('bereich_schreiben', daten, { headers: kopf }), pfad);
    // Mit `neu` gab es die Datei vorher nicht: eine neue Seite, die ohne Spiegel beginnt.
    if (r.ok && legtSeiteAn(optionen)) await spiegelFreimachen(this.spiegel, pfad, false);
    return r;
  }

  /** Gab es den Ordner noch nicht, beginnt er ohne Spiegel (seine Seite ohne Text wie eine neue Seite). */
  async ordnerAnlegen(pfad: RelPfad): Promise<Ergebnis<void>> {
    const neu = (await this.spiegel.art(pfad).catch(() => undefined)) === null;
    const r = await this.befehl<void>('bereich_ordner_anlegen', { pfad }, pfad);
    if (r.ok && neu) await spiegelFreimachen(this.spiegel, pfad, false);
    return r;
  }

  async verschieben(pfad: RelPfad, ziel: RelPfad): Promise<Ergebnis<RelPfad>> {
    const r = await this.befehl<RelPfad>('bereich_verschieben', { pfad, ziel }, pfad);
    if (r.ok && r.wert !== pfad) await spiegelUmziehen(this.spiegel, pfad, r.wert);
    return r;
  }

  async kopieren(pfad: RelPfad, ziel: RelPfad): Promise<Ergebnis<RelPfad>> {
    const r = await this.befehl<RelPfad>('bereich_kopieren', { pfad, ziel }, pfad);
    if (r.ok) await spiegelFreimachen(this.spiegel, r.wert, true);
    return r;
  }

  inPapierkorb(pfad: RelPfad): Promise<Ergebnis<void>> {
    return this.befehl('bereich_papierkorb', { pfad }, pfad);
  }

  imDateimanagerZeigen(pfad: RelPfad): Promise<Ergebnis<void>> {
    return this.befehl('bereich_zeigen', { pfad }, pfad);
  }

  /** "In Ordner öffnen" einer Einzeldatei: ihr Ordner ist schon freigegeben und wird ein eigener Bereich. */
  async ordnerOeffnen(): Promise<Ergebnis<{ bereich: Arbeitsbereich; seite: RelPfad }>> {
    const datei = this.einzeldatei;
    if (datei === undefined) return schlecht('ungueltiger_name');
    const r = await versuchen(() => this.tauri.aufrufen<Freigabe>('ablage_ordner_von', { id: this.id }));
    if (!r.ok) return r;
    const bereich = await this.ablage.wiederOeffnen(r.wert.id);
    return bereich.ok ? gut({ bereich: bereich.wert, seite: datei }) : bereich;
  }

  /** Erste Anmeldung startet die Überwachung auf der Rust-Seite, die letzte Abmeldung beendet sie. */
  ueberwachen(rueckruf: Rueckruf): () => void {
    const erste = this.rueckrufe.size === 0;
    this.rueckrufe.add(rueckruf);
    if (erste && !this.geschlossen) this.steuern(() => this.ueberwachungStarten());
    return () => {
      if (!this.rueckrufe.delete(rueckruf) || this.rueckrufe.size > 0 || this.geschlossen) return;
      this.steuern(() => this.ueberwachungBeenden(true));
    };
  }

  schliessen(): void {
    if (this.geschlossen) return;
    this.geschlossen = true;
    this.rueckrufe.clear();
    this.steuern(async () => {
      await this.ueberwachungBeenden(false);
      await this.tauri.aufrufen('ablage_schliessen', { sitzung: this.sitzung }).catch(() => undefined);
    });
  }

  private steuern(arbeit: () => Promise<void>): void {
    this.steuerung = this.steuerung.then(arbeit).catch(() => undefined);
  }

  private async ueberwachungStarten(): Promise<void> {
    if (this.abmelden || this.rueckrufe.size === 0 || this.geschlossen) return;
    this.abmelden = await this.tauri.hoeren<{ sitzung: string; aenderungen: Aenderung[] }>(TAURI_EREIGNISSE.aenderungen, (m) => {
      if (m.sitzung !== this.sitzung || m.aenderungen.length === 0) return;
      for (const r of [...this.rueckrufe]) r(m.aenderungen);
    });
    await this.tauri.aufrufen('bereich_ueberwachen', { sitzung: this.sitzung, an: true, verzoegerungMs: TAURI_VORGABEN.verzoegerungMs }).catch(() => undefined);
  }

  /** `aufRust`: die Überwachung dort ausdrücklich beenden (beim Schließen beendet sie `ablage_schliessen`). */
  private async ueberwachungBeenden(aufRust: boolean): Promise<void> {
    if (!this.abmelden || (aufRust && this.rueckrufe.size > 0)) return;
    this.abmelden();
    this.abmelden = null;
    if (aufRust) await this.tauri.aufrufen('bereich_ueberwachen', { sitzung: this.sitzung, an: false, verzoegerungMs: 0 }).catch(() => undefined);
  }
}

// ---------- Ablage ----------

/** Ein Eintrag beim Ziehen über das Fenster (Nummer gilt bis zum nächsten Ablegen). */
export interface AbgelegterEintrag {
  nr: number;
  name: string;
  art: 'ordner' | 'dokument' | 'datei';
}

/** Antwort auf `einbettungen_melden` (`einbettungen.rs`). */
export interface EinbettungsStand {
  /** Eine gemeldete Herkunft kam beim Start noch nicht in die Sicherheitsregeln; sie gilt nach einem Neustart. */
  neustartNoetig: boolean;
}

/** Adressen von Sync-Dienst und Cloud. */
export interface Adressen {
  syncDienst?: string;
  cloud?: string;
}

/** Stand der Konfiguration (`konfiguration.rs`): was gilt und was die Vorbelegung dieser Version mitbringt. */
export interface KonfigurationsStand extends Adressen {
  standard: Adressen;
}

export class TauriAblage implements Ablage {
  readonly art = 'tauri' as const;
  readonly echteDateien = true;
  /** Ordner und Dateien auf dem Gerät, Bereiche und neue Dokumente im Speicher der App. */
  readonly orte: readonly LokalerOrt[] = ['ordner', 'app'];

  constructor(private readonly tauri: TauriAufrufe = tauriAufrufe()) {}

  async zuletzt(): Promise<ZuletztEintrag[]> {
    const liste = await this.tauri.aufrufen<Freigabe[]>('ablage_zuletzt').catch((): Freigabe[] => []);
    return liste.map((f) => ({
      id: f.id,
      name: f.name,
      art: this.art,
      seite: f.seite,
      einzeldatei: f.einzeldatei ? true : undefined,
      zuletzt: f.zuletzt ?? 0,
    }));
  }

  async vergessen(id: string): Promise<void> {
    await this.tauri.aufrufen('ablage_vergessen', { id }).catch(() => undefined);
  }

  ordnerWaehlen(): Promise<Ergebnis<Arbeitsbereich>> {
    return this.waehlen('ordner', TAURI_TEXTE.dialog.ordnerWaehlen);
  }

  dateiWaehlen(): Promise<Ergebnis<Arbeitsbereich>> {
    return this.waehlen('datei', TAURI_TEXTE.dialog.dateiWaehlen);
  }

  /** Freigaben bleiben über Neustarts; ob der Ort noch da ist, zeigt erst das Öffnen. */
  async berechtigung(id: string): Promise<'erteilt' | 'fehlt'> {
    const liste = await this.tauri.aufrufen<Freigabe[]>('ablage_zuletzt').catch((): Freigabe[] => []);
    const bereiche = await this.tauri.aufrufen<Freigabe[]>('ablage_speicherbereiche').catch((): Freigabe[] => []);
    return [...liste, ...bereiche].some((f) => f.id === id) ? 'erteilt' : 'fehlt';
  }

  async wiederOeffnen(id: string): Promise<Ergebnis<Arbeitsbereich>> {
    const r = await versuchen(() => this.tauri.aufrufen<Geoeffnet>('ablage_oeffnen', { id }));
    return r.ok ? gut(new TauriBereich(r.wert, this.tauri, this)) : r;
  }

  async merkeSeite(id: string, seite: RelPfad | undefined): Promise<void> {
    await this.tauri.aufrufen('ablage_seite_merken', { id, seite: seite ?? null }).catch(() => undefined);
  }

  /** In der App ein Ordner in den App-Daten (echte Dateien, nur auf diesem Gerät). */
  async speicherbereichAnlegen(name: string): Promise<Ergebnis<Arbeitsbereich>> {
    const r = await versuchen(() => this.tauri.aufrufen<Freigabe>('ablage_speicherbereich_anlegen', { name }));
    return r.ok ? this.wiederOeffnen(r.wert.id) : r;
  }

  /** Bereiche und Dokumente im Speicher der App; Dokumente tragen `einzeldatei`. */
  async speicherbereiche(): Promise<EigenerBereich[]> {
    const liste = await this.tauri.aufrufen<Freigabe[]>('ablage_speicherbereiche').catch((): Freigabe[] => []);
    return liste.map(({ id, name, einzeldatei }) => (einzeldatei ? { id, name, einzeldatei: true } : { id, name }));
  }

  // ---- Speicherbereiche der App in den Papierkorb des Systems ----
  // Selbst geöffnete Ordner und Dateien löscht die App nie (dafür "Aus der Liste entfernen"). Zurück geht ein Bereich
  // über den Papierkorb des Systems; eine Liste davon gibt es hier nicht (das System bietet keine unter macOS).

  async bereichFolgen(id: string): Promise<Ergebnis<BereichFolgen>> {
    const r = await versuchen(() => this.tauri.aufrufen<BereichInhalt>('ablage_speicherbereich_folgen', { id }));
    if (!r.ok) return r;
    return gut({
      id,
      name: r.wert.name,
      ort: r.wert.wurzel,
      papierkorb: { art: 'system' },
      eintraege: r.wert.eintraege,
      mitgenommen: [],
      verborgen: 0,
      stand: standAus(r.wert.eintraege),
    });
  }

  /** Nur im Stand der Vorschau (sonst `konflikt`, nichts geändert). */
  async bereichInPapierkorb(id: string, stand: string): Promise<Ergebnis<BereichImPapierkorb>> {
    const jetzt = await this.bereichFolgen(id);
    if (!jetzt.ok) return jetzt;
    if (jetzt.wert.stand !== stand) return schlecht('konflikt');
    const r = await versuchen(() => this.tauri.aufrufen<Freigabe>('ablage_speicherbereich_papierkorb', { id }));
    return r.ok ? gut({ id, name: r.wert.name, geloescht: Date.now(), ort: r.wert.wurzel }) : r;
  }

  /**
   * Orte für "Speichern unter" eines Einzeldokuments: der Speicherdialog des Systems und der Speicher der App, in dem
   * auch neue Dokumente ohne Ort gesichert werden (`<App-Daten>/dokumente/<id>/<name>`).
   */
  einzeldateiZiele(): EinzeldateiZiele {
    return {
      imSpeicherAnlegen: async (name, daten, kennung) => {
        const id = kennung ?? crypto.randomUUID();
        const r = await versuchen(() => this.tauri.aufrufen<Freigabe>('ablage_dokument_anlegen', { id, name }), name);
        if (!r.ok) return r;
        const bereich = await this.wiederOeffnen(r.wert.id);
        if (!bereich.ok) return bereich;
        const geschrieben = await bereich.wert.schreibeBinaer(bereich.wert.einzeldatei ?? name, daten);
        if (geschrieben.ok) return bereich;
        bereich.wert.schliessen();
        return geschrieben;
      },
      neueDateiWaehlen: async (vorschlag) => {
        const r = await versuchen(() =>
          this.tauri.aufrufen<Freigabe | null>('ablage_neue_datei', {
            titel: TAURI_TEXTE.dialog.speichernUnter,
            // Die Endungen wählt die Rust-Seite nach dem Vorschlag, hier nur der Name des Filters dazu.
            filter: istHandschrift(vorschlag) ? TAURI_TEXTE.dialog.handschrift : TAURI_TEXTE.dialog.textdokumente,
            vorschlag,
          }),
        );
        if (!r.ok) return r;
        return r.wert ? this.wiederOeffnen(r.wert.id) : schlecht('abgebrochen');
      },
    };
  }

  // ---- Übergabe von außen ----

  /** Bereiche, die von außen kamen (Doppelklick, Öffnen mit, Dock, Startargument), älteste zuerst. */
  uebergabenAbholen(): Promise<string[]> {
    return this.tauri.aufrufen<string[]>('uebergabe_abholen').catch((): string[] => []);
  }

  beiUebergabe(rueckruf: () => void): Promise<() => void> {
    return this.tauri.hoeren(TAURI_EREIGNISSE.uebergabe, rueckruf);
  }

  /** Ordner oder Dokument im laufenden Zug über dem Fenster (Ziehablage des Systems); null: nichts davon. */
  async ziehenAnsehen(): Promise<'ordner' | 'dokument' | null> {
    const art = await this.tauri.aufrufen<AbgelegterEintrag['art'] | null>('ziehen_ansehen').catch(() => null);
    return art === 'ordner' || art === 'dokument' ? art : null;
  }

  /** Übernimmt das Ablegen aufs Fenster: Einträge zu den abgelegten Namen, mit Pfad bei der Rust-Seite. */
  ablegenUebernehmen(namen: string[]): Promise<AbgelegterEintrag[]> {
    return this.tauri.aufrufen<AbgelegterEintrag[]>('ablegen_uebernehmen', { namen }).catch((): AbgelegterEintrag[] => []);
  }

  /** Ordner oder Dokument aus dem letzten Ablegen öffnen (wird dabei freigegeben). */
  async abgelegtOeffnen(nr: number): Promise<Ergebnis<Arbeitsbereich>> {
    const r = await versuchen(() => this.tauri.aufrufen<string>('abgelegt_oeffnen', { nr }));
    return r.ok ? this.wiederOeffnen(r.wert) : r;
  }

  // ---- Konfiguration des Sync-Dienstes ----

  konfiguration(): Promise<Ergebnis<KonfigurationsStand>> {
    return versuchen(() => this.tauri.aufrufen<KonfigurationsStand>('konfiguration_lesen'));
  }

  /** Anbindung aus der Einstellung bzw. Vorbelegung; null ohne Sync-Dienst. */
  async anbindung(): Promise<Anbindung | null> {
    const r = await this.konfiguration();
    return r.ok && r.wert.syncDienst ? syncAnbindung(r.wert.syncDienst) : null;
  }

  /**
   * Herkünfte der eingerichteten Anbindungen für eingebettete Seiten. Die Sicherheitsregeln der Webansicht stehen beim
   * Start fest; die App merkt sich die Liste und erlaubt sie ab dem nächsten Start.
   */
  einbettungenMelden(herkuenfte: string[]): Promise<Ergebnis<EinbettungsStand>> {
    return versuchen(() => this.tauri.aufrufen<EinbettungsStand>('einbettungen_melden', { herkuenfte }));
  }

  neuStarten(): Promise<void> {
    return this.tauri.aufrufen('app_neustart');
  }

  private async waehlen(art: 'ordner' | 'datei', titel: string): Promise<Ergebnis<Arbeitsbereich>> {
    const r = await versuchen(() => this.tauri.aufrufen<Freigabe | null>('ablage_waehlen', { art, titel, filter: TAURI_TEXTE.dialog.dokumente }));
    if (!r.ok) return r;
    return r.wert ? this.wiederOeffnen(r.wert.id) : schlecht('abgebrochen');
  }
}

/** In der App gibt es keinen eigenen Ursprung im Heimnetz: nur vollständige Adressen mit http oder https zählen. */
export function syncAnbindung(adresse: string): Anbindung | null {
  const text = adresse.trim();
  if (!/^https?:\/\/[^/]/i.test(text)) return null;
  return anbindungAus({ syncDienst: text }, text);
}
