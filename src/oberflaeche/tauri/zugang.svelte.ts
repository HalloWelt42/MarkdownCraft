/**
 * Verbindung der Desktop-App mit der Cloud (docs/recherche/12-app-anmeldung.md): Die App koppelt sich einmal
 * mit einem Code aus der Cloud wie jedes Telefon, eingelöst beim Proxy vor dem Sync-Dienst, danach
 * startet sie ohne Abfrage. Den Geräteschlüssel kennt nur die Rust-Seite (`src-tauri/src/zugang.rs`, Schlüsselbund);
 * hier kommen nur Konto, Gerät, ob eine Verbindung nötig ist und welchem Zertifikat die App vertraut an, dazu die
 * Adressen von Sync-Dienst und Cloud (deren Seite Geräte die App für den Code öffnet). Eine geänderte Adresse gilt
 * sofort.
 *
 * Verlangt der Dienst eine Verbindung, bittet eine ruhige Meldung einmal darum (nicht nach eigenem Trennen); Schreiben
 * geht weiter in den Ausgang des Geräts und nach dem Verbinden mit seiner Basis hinaus.
 */
import { tauriAufrufe, type KonfigurationsStand, type TauriAufrufe } from '../../ablage/tauri';
import type { AdressFeld, PruefArt, SyncPruefung } from './sync';

export interface ZugangGeraet {
  id: string;
  name: string;
}

export type VertrauensQuelle = 'einstellung' | 'vorbelegung' | 'system';

/** Stand der Rust-Seite (`zugang::ZugangStand`); der Schlüssel ist nie dabei. */
export interface ZugangStand {
  /** Ein Sync-Dienst ist eingestellt und der Schlüsselbund arbeitet. */
  verfuegbar: boolean;
  konto?: string;
  geraet?: ZugangGeraet;
  noetig: boolean;
  /** Der Proxy hat den Schlüssel abgewiesen (in der Cloud getrennt, Konto gesperrt); neu verbinden. */
  ungueltig: boolean;
  rechner: string;
  vertrauen: { quelle: VertrauensQuelle; unlesbar: boolean };
}

export type ZugangFehlerArt =
  | 'code_ungueltig'
  | 'eingabe_abgelehnt'
  | 'nicht_zugelassen'
  | 'zu_viele'
  | 'nicht_erreichbar'
  | 'nicht_angeboten'
  | 'ohne_anmeldung'
  | 'keine_cloud'
  | 'unverschluesselt'
  | 'kein_dienst'
  | 'kein_tresor'
  | 'kein_tresor_noch_gekoppelt'
  | 'kein_zertifikat'
  | 'privater_schluessel'
  | 'unbekannt';

export interface ZugangFehler {
  art: ZugangFehlerArt;
  wartenS?: number;
}

export type ZugangErgebnis<T> = { ok: true; wert: T } | { ok: false; fehler: ZugangFehler };

/** Ereignis der Rust-Seite bei jeder Änderung (`EREIGNIS_ZUGANG` in `lib.rs`). */
export const ZUGANG_EREIGNIS = 'kt://sync-zugang';

const FEHLER_ARTEN: readonly ZugangFehlerArt[] = [
  'code_ungueltig', 'eingabe_abgelehnt', 'nicht_zugelassen', 'zu_viele', 'nicht_erreichbar', 'nicht_angeboten', 'ohne_anmeldung', 'keine_cloud',
  'unverschluesselt', 'kein_dienst', 'kein_tresor', 'kein_tresor_noch_gekoppelt', 'kein_zertifikat', 'privater_schluessel', 'unbekannt',
];
const PRUEF_ARTEN: readonly PruefArt[] = ['sync_dienst', 'verbinden', 'cloud', 'fremd', 'nicht_erreichbar'];

/** Abgelehnter Aufruf als Fehler mit fester Art. */
export function zugangFehlerAus(ausnahme: unknown): ZugangFehler {
  const roh = ausnahme as Partial<ZugangFehler> | null;
  if (roh && typeof roh === 'object' && FEHLER_ARTEN.includes(roh.art as ZugangFehlerArt)) {
    return typeof roh.wartenS === 'number' ? { art: roh.art as ZugangFehlerArt, wartenS: roh.wartenS } : { art: roh.art as ZugangFehlerArt };
  }
  return { art: 'unbekannt' };
}

/**
 * Anzeige für Oberfläche und Tests: Stand der Verbindung, Adressen, ob der Dialog offen ist und der Gerätename, den der
 * Mensch unter "Erweitert" eingetragen hat (leer: Vorschlag aus dem Rechnernamen).
 */
export const zugang = $state<{ stand: ZugangStand | null; konfiguration: KonfigurationsStand | null; dialog: boolean; geraetename: string }>({
  stand: null,
  konfiguration: null,
  dialog: false,
  geraetename: '',
});

export interface ZugangFolgen {
  /** Der Dienst verlangt (neu) eine Verbindung. */
  noetig(): void;
  /** Verbunden oder eine neue Adresse: Speicher, Ausgang, Ereignisse und Anbindungen sofort neu versuchen. */
  neuVerbinden(): void;
}

type Aufrufe = Pick<TauriAufrufe, 'aufrufen' | 'hoeren'>;

export class ZugangSteuerung {
  private folgen: ZugangFolgen | null = null;
  /** Nach eigenem Trennen bittet keine Meldung um eine Verbindung, bis zur nächsten. */
  private selbstGetrennt = false;

  constructor(private readonly tauri: Aufrufe) {}

  /** Liest den Stand und folgt den Änderungen; liefert das Abmelden vom Ereignis. */
  async starten(folgen: ZugangFolgen): Promise<() => void> {
    this.folgen = folgen;
    const abmelden = await this.tauri.hoeren<ZugangStand>(ZUGANG_EREIGNIS, (s) => this.uebernehmen(s)).catch(() => () => undefined);
    await this.auffrischen();
    return () => {
      abmelden();
      this.folgen = null;
    };
  }

  async auffrischen(): Promise<void> {
    const [stand, konfiguration] = await Promise.all([
      this.tauri.aufrufen<ZugangStand>('sync_zugang_lesen').catch(() => null),
      this.tauri.aufrufen<KonfigurationsStand>('konfiguration_lesen').catch(() => null),
    ]);
    if (konfiguration) zugang.konfiguration = konfiguration;
    if (stand) this.uebernehmen(stand);
  }

  uebernehmen(neu: ZugangStand): void {
    const vorher = zugang.stand;
    zugang.stand = neu;
    if (neu.noetig && !vorher?.noetig && !this.selbstGetrennt) this.folgen?.noetig();
  }

  /** Verbindet mit einem Code aus der Cloud; die Rust-Seite löst ihn beim Proxy vor dem Sync-Dienst ein. */
  async koppeln(code: string, geraetename: string): Promise<ZugangErgebnis<ZugangStand>> {
    try {
      const stand = await this.tauri.aufrufen<ZugangStand>('sync_koppeln', { code, geraetename });
      this.selbstGetrennt = false;
      this.uebernehmen(stand);
      zugang.dialog = false;
      this.folgen?.neuVerbinden();
      return { ok: true, wert: stand };
    } catch (ausnahme) {
      return { ok: false, fehler: zugangFehlerAus(ausnahme) };
    }
  }

  /** Trennt das Gerät (über den Proxy in der Cloud) und löscht den Eintrag im Schlüsselbund; `getrennt` false: nur der Eintrag ist weg. */
  async abmelden(): Promise<{ getrennt: boolean } | null> {
    try {
      this.selbstGetrennt = true;
      const r = await this.tauri.aufrufen<{ stand: ZugangStand; getrennt: boolean }>('sync_abmelden');
      this.uebernehmen(r.stand);
      return { getrennt: r.getrennt };
    } catch {
      return null;
    }
  }

  /** Seite "Geräte" der Cloud im Standardbrowser. */
  async cloudOeffnen(): Promise<ZugangErgebnis<null>> {
    try {
      await this.tauri.aufrufen('cloud_oeffnen');
      return { ok: true, wert: null };
    } catch (ausnahme) {
      return { ok: false, fehler: zugangFehlerAus(ausnahme) };
    }
  }

  /** Neue Adresse (leer: ohne); gilt sofort. False, wenn die Rust-Seite sie nicht annimmt. */
  async adresseSetzen(feld: AdressFeld, wert: string): Promise<boolean> {
    const stand = await this.tauri.aufrufen<KonfigurationsStand>('konfiguration_setzen', { feld, wert: wert.trim() || null }).catch(() => null);
    if (!stand) return false;
    zugang.konfiguration = stand;
    await this.auffrischen();
    this.folgen?.neuVerbinden();
    return true;
  }

  /** Wer unter der Adresse antwortet; null, wenn die Prüfung selbst scheiterte (etwa eine unvollständige Adresse). */
  async pruefen(adresse: string): Promise<PruefArt | null> {
    const r = await this.tauri.aufrufen<SyncPruefung>('sync_dienst_pruefen', { adresse: adresse.trim() }).catch(() => null);
    return r && PRUEF_ARTEN.includes(r.art) ? r.art : null;
  }

  /** Datei der Zertifizierungsstelle wählen (Dialog des Systems); null bei Abbruch. */
  async zertifizierungsstelleWaehlen(titel: string, filter: string): Promise<ZugangErgebnis<ZugangStand | null>> {
    try {
      const stand = await this.tauri.aufrufen<ZugangStand | null>('sync_zertifizierungsstelle_waehlen', { titel, filter });
      if (stand) this.uebernehmen(stand);
      return { ok: true, wert: stand };
    } catch (ausnahme) {
      return { ok: false, fehler: zugangFehlerAus(ausnahme) };
    }
  }

  async zertifizierungsstelleZuruecksetzen(): Promise<void> {
    const stand = await this.tauri.aufrufen<ZugangStand>('sync_zertifizierungsstelle_zuruecksetzen').catch(() => null);
    if (stand) this.uebernehmen(stand);
  }
}

let einzig: ZugangSteuerung | null = null;

/** Die Steuerung der App (eine je Start, nur in der App). */
export function appZugang(): ZugangSteuerung {
  einzig ??= new ZugangSteuerung(tauriAufrufe());
  return einzig;
}
