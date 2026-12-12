/**
 * Einstieg in die Ablage: wählt genau eine lokale Umsetzung für die laufende Plattform und führt das Register aller
 * Speicher (Lokal plus die zentralen Speicher des Sync-Dienstes).
 * Im Browser vereint `BrowserAblage` echte Ordner (File System Access, wo vorhanden) und den Browser-Speicher;
 * in der Desktop-App arbeitet `TauriAblage` (`ablage/tauri.ts`) mit echten Ordnern und Dateien über die Rust-Seite.
 */
import { ermittleUmgebung, type Umgebung } from '../kern/umgebung';
import {
  schlecht,
  type Ablage,
  type AblageArt,
  type Arbeitsbereich,
  type BereichFolgen,
  type BereichImPapierkorb,
  type EigenerBereich,
  type Eintrag,
  type Ergebnis,
  type RelPfad,
  type SpeicherRegister,
  type ZuletztEintrag,
} from './schnittstelle';
import type { Griff, OrdnerGriff } from './griffe';
import { BrowserOrdnerZugang, type Berechtigung, type BereichUmgebung, type DateiAuswahl } from './browser-ordner';
import { BrowserSpeicherZugang } from './browser-speicher';
import { idbAblageSpeicher, type AblageSpeicher } from './zuletzt';
import { anbindungLaden, type Anbindung } from './anbindung';
import { AUSGABE } from '$ausgabe';
import { TauriAblage } from './tauri';
import { SpeicherVerzeichnis, type DienstWechsel } from './register';
import { ZentralAnschluss } from './zentral';
import { wartendBeiAnderen, type WartendBeiAdresse } from './zentral-zwischenspeicher';
import type { LokalerOrt } from './speicherort';
import { einstellungen } from '../kern/einstellungen.svelte';

export interface BrowserAblageOptionen {
  speicher?: AblageSpeicher<Griff>;
  auswahl?: DateiAuswahl;
  speicherWurzel?: () => Promise<OrdnerGriff>;
  dauerhaftAnfragen?: () => Promise<boolean>;
  neueId?: () => string;
  uhr?: () => number;
  umgebung?: BereichUmgebung;
}

export class BrowserAblage implements Ablage {
  readonly ordner: BrowserOrdnerZugang;
  readonly speicherZugang: BrowserSpeicherZugang;
  private readonly speicher: AblageSpeicher<Griff>;

  constructor(o: BrowserAblageOptionen = {}) {
    this.speicher = o.speicher ?? idbAblageSpeicher<Griff>();
    const umgebung: BereichUmgebung = { fenster: typeof window === 'undefined' ? undefined : window, uhr: o.uhr, ...o.umgebung };
    this.ordner = new BrowserOrdnerZugang({ speicher: this.speicher, auswahl: o.auswahl, neueId: o.neueId, umgebung });
    this.speicherZugang = new BrowserSpeicherZugang({
      speicher: this.speicher,
      wurzel: o.speicherWurzel,
      dauerhaftAnfragen: o.dauerhaftAnfragen,
      neueId: o.neueId,
      uhr: o.uhr,
      umgebung,
    });
  }

  get art(): AblageArt {
    return this.ordner.verfuegbar ? 'browser-ordner' : 'browser-speicher';
  }

  get echteDateien(): boolean {
    return this.ordner.verfuegbar;
  }

  /** Ordner auf dem Gerät, wo der Browser echte Dateien öffnet; der Speicher im Browser, wo es ihn gibt. */
  get orte(): readonly LokalerOrt[] {
    const orte: LokalerOrt[] = [];
    if (this.ordner.verfuegbar) orte.push('ordner');
    if (this.speicherZugang.verfuegbar || this.ordner.speicherMoeglich) orte.push('browser');
    return orte;
  }

  zuletzt(): Promise<ZuletztEintrag[]> {
    return this.speicher.zuletzt.alle();
  }

  /** Entfernt nur den Eintrag aus "Zuletzt geöffnet"; Dateien und Speicherbereiche bleiben unberührt. */
  async vergessen(id: string): Promise<void> {
    await this.speicher.zuletzt.vergessen(id);
    await this.speicher.griffe.entfernen(id).catch(() => undefined);
  }

  ordnerWaehlen(): Promise<Ergebnis<Arbeitsbereich>> {
    return this.ordner.ordnerWaehlen();
  }

  dateiWaehlen(): Promise<Ergebnis<Arbeitsbereich>> {
    return this.ordner.dateiWaehlen();
  }

  async wiederOeffnen(id: string): Promise<Ergebnis<Arbeitsbereich>> {
    const eintrag = await this.speicher.zuletzt.lesen(id);
    if (eintrag?.art === 'browser-ordner') return this.ordner.wiederOeffnen(eintrag);
    if (!eintrag || eintrag.art === 'browser-speicher') return this.speicherZugang.oeffnen(id);
    return schlecht('nicht_gefunden');
  }

  /** Stand der Berechtigung eines gemerkten Ordners, ohne nachzufragen (Startseite: öffnen oder "Fortsetzen"). */
  async berechtigung(id: string): Promise<Berechtigung> {
    const eintrag = await this.speicher.zuletzt.lesen(id);
    if (eintrag?.art === 'browser-speicher') return 'erteilt';
    return this.ordner.berechtigung(id);
  }

  merkeSeite(id: string, seite: RelPfad | undefined): Promise<void> {
    return this.speicher.zuletzt.merkeSeite(id, seite);
  }

  /** Trägt einen offenen Ordner, eine offene Datei oder einen offenen Speicherbereich in "Zuletzt geöffnet" ein. */
  async geoeffnet(bereich: Arbeitsbereich): Promise<void> {
    if (bereich.art === 'browser-ordner') await this.ordner.geoeffnet(bereich);
    else if (bereich.art === 'browser-speicher') await this.speicherZugang.geoeffnet(bereich);
  }

  speicherbereichAnlegen(name: string): Promise<Ergebnis<Arbeitsbereich>> {
    return this.speicherZugang.anlegen(name);
  }

  /** Bereiche im Speicher des Browsers; auch dann 'browser-speicher', wenn die Ablage selbst echte Ordner öffnet. */
  async speicherbereiche(): Promise<EigenerBereich[]> {
    return (await this.speicherZugang.liste()).map(({ id, name }) => ({ id, name, art: 'browser-speicher' }));
  }

  ausUebergabe(daten: DataTransfer): Promise<Ergebnis<Arbeitsbereich>> {
    return this.ordner.ausUebergabe(daten);
  }

  // ---- Bereiche im Speicher des Browsers: Papierkorb im Browser ----
  // Ordner auf dem Rechner (File System Access) lassen sich hier nicht löschen: `remove()` ist nicht genormt und
  // löscht endgültig, einen Papierkorb des Systems gibt es nicht. Für sie bleibt "Aus der Liste entfernen".

  bereichFolgen(id: string): Promise<Ergebnis<BereichFolgen>> {
    return this.speicherZugang.folgen(id);
  }

  bereichInPapierkorb(id: string, stand: string): Promise<Ergebnis<BereichImPapierkorb>> {
    return this.speicherZugang.inPapierkorb(id, stand);
  }

  bereichePapierkorb(): Promise<BereichImPapierkorb[]> {
    return this.speicherZugang.papierkorb();
  }

  bereichWiederherstellen(id: string): Promise<Ergebnis<{ id: string; name: string }>> {
    return this.speicherZugang.wiederherstellen(id);
  }

  bereichPapierkorbInhalt(id: string): Promise<Ergebnis<Eintrag[]>> {
    return this.speicherZugang.papierkorbInhalt(id);
  }

  bereichEndgueltigLoeschen(ids: string[]): Promise<Ergebnis<number>> {
    return this.speicherZugang.endgueltigLoeschen(ids);
  }
}

/**
 * Die Speicherbereiche im Browser, wo die lokale Ablage sie hat (Lesen zum Übernehmen); sonst null (App,
 * Browser ohne privates Dateisystem). Ihr Papierkorb geht über die Ablage (`bereichFolgen`, `bereichInPapierkorb`,
 *).
 */
export function browserBereiche(ablage: Ablage): BrowserSpeicherZugang | null {
  return ablage instanceof BrowserAblage && ablage.speicherZugang.verfuegbar ? ablage.speicherZugang : null;
}

export { ermittleUmgebung, type Umgebung };

const lokaleAblagen = new Map<Umgebung, Ablage>();

/** Die lokale Ablage der Plattform (eine je Umgebung, auch für das Register). */
export function ablageWaehlen(umgebung: Umgebung = ermittleUmgebung()): Ablage {
  let ablage = lokaleAblagen.get(umgebung);
  if (!ablage) {
    switch (umgebung) {
      case 'tauri':
        ablage = new TauriAblage();
        break;
      case 'browser':
        ablage = new BrowserAblage();
    }
    lokaleAblagen.set(umgebung, ablage);
  }
  return ablage;
}

/**
 * Anbindung an den Sync-Dienst für diese Umgebung: im Browser aus `/markdowncraft-konfiguration.json` der Auslieferung,
 * in der App aus der Einstellung bzw. der Vorbelegung in den App-Daten. Null heißt: nur lokal. Eine Ausgabe ohne
 * Sync-Dienst (Basic, src/ausgabe) fragt gar nicht erst.
 */
export function anbindungHolen(umgebung: Umgebung = ermittleUmgebung()): Promise<Anbindung | null> {
  if (!AUSGABE.faehigkeiten.syncDienst) return Promise.resolve(null);
  const ablage = ablageWaehlen(umgebung);
  return ablage instanceof TauriAblage ? ablage.anbindung() : anbindungLaden();
}

/**
 * Alle Speicher: Lokal und, wenn die Anbindung den Sync-Dienst nennt, Cloud und NAS.
 * Liest die Anbindung beim ersten Zugriff; ohne Konfiguration bleibt es bei Lokal.
 */
const register = new SpeicherVerzeichnis({
  lokal: () => ablageWaehlen(),
  anbindung: () => anbindungHolen(),
  anschlussBauen: (anbindung) =>
    new ZentralAnschluss({
      anbindung,
      fenster: typeof window === 'undefined' ? undefined : window,
      // Vorhalten ohne Netz nach den Einstellungen; gelesen bei jedem Durchgang.
      bereithalten: () => ({ bereiche: einstellungen.ohneNetz.bereiche, texteBytes: einstellungen.ohneNetz.texteBytes }),
    }),
});

export const speicherRegister: SpeicherRegister = register;

/** Anschluss an den Sync-Dienst (Verbindung, Ausgang, Vorhalten ohne Netz); null ohne Anbindung oder vor dem Start. */
export function zentralerAnschluss(): ZentralAnschluss | null {
  return register.zentral;
}

/**
 * Nach einer neuen Adresse des Sync-Dienstes (App): Anbindung neu lesen und, wenn sie zu einem anderen Dienst
 * führt, dessen Anschluss nehmen. Liefert den Wechsel, null bei demselben Dienst.
 */
export function anbindungNeuLesen(): Promise<DienstWechsel | null> {
  return register.anbindungNeuLesen();
}

/**
 * Was bei anderen Adressen des Sync-Dienstes als der geltenden noch auf das Senden wartet, für die Meldung
 * beim Start in App und Browser. Ohne Anbindung nichts.
 */
export async function wartendBeiAnderenAdressen(): Promise<WartendBeiAdresse[]> {
  const jetzt = await register.geltendeAdresse();
  return jetzt ? wartendBeiAnderen(jetzt) : [];
}

export type { DienstWechsel, WartendBeiAdresse };
