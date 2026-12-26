/**
 * Register der Speicher: Lokal (Ordner auf dem Gerät und Speicher im Browser) und die zentralen Speicher
 * des Sync-Dienstes (Cloud, NAS). Ohne Anbindung (`/markdowncraft-konfiguration.json` fehlt) gibt es nur Lokal.
 *
 * Das Register startet beim ersten Zugriff von selbst und meldet über `beiAenderung`, sobald die zentralen Speicher
 * bekannt sind oder sich ihre Erreichbarkeit ändert. Ohne Verbindung erscheinen die zuletzt bekannten Speicher
 * als nicht erreichbar; ihre Bereiche öffnen mit dem Stand im Gerät.
 *
 * Je Adresse des Dienstes gibt es einen Anschluss mit eigener Ablage im Gerät; es gilt immer der zur
 * Anbindung. Wechselt sie (in der App ohne Neustart), bleibt der bisherige mit allem Ungesendeten bestehen:
 * Ein offener Bereich schreibt weiter in seinen Ausgang, und er sendet, sobald seine Adresse wieder gilt. Dass bis dahin
 * nichts bei einem anderen Dienst ankommt, sichert der Weg der App (jede Anfrage nennt ihr Ziel).
 */
import type { Ablage, SpeicherEintrag, SpeicherRegister } from './schnittstelle';
import type { Anbindung } from './anbindung';
import type { DienstSpeicher, VerbindungsZustand } from './zentral-dienst';
import { ohneVerbindung } from './ausgang-anzeige';
import { ZentralAnschluss } from './zentral';
import { ablageSchluessel } from './zentral-zwischenspeicher';
import { ABLAGE_TEXTE } from '../texte/kern';

export const LOKAL_ID = 'lokal';

/** Font-Awesome-Symbole je Speicher; unbekannte Speicher bekommen das allgemeine. */
export const SPEICHER_SYMBOLE: Record<string, string> = {
  lokal: 'fa-solid fa-laptop',
  cloud: 'fa-solid fa-cloud',
  nas: 'fa-solid fa-server',
};
const SYMBOL_ALLGEMEIN = 'fa-solid fa-database';

/** Die Anbindung führt jetzt zu einem anderen Dienst oder zu keinem (`anbindungNeuLesen`). */
export interface DienstWechsel {
  /** Der bisherige Dienst; null, wenn es keinen gab. */
  vorher: {
    /** Seine Adresse (`ablageSchluessel`). */
    schluessel: string;
    /** Was dort noch auf das Senden wartet, jetzt gezählt (Schreibvorgänge und vorgemerkte Umbauten). */
    wartend(): number;
  } | null;
  /** Adresse des Dienstes, der jetzt gilt; null ohne Sync-Dienst. */
  jetzt: string | null;
}

export interface RegisterOptionen {
  /** Die lokale Ablage dieser Plattform. */
  lokal: () => Ablage;
  /** Liest die Anbindung; null heißt: kein zentraler Speicher. */
  anbindung: () => Promise<Anbindung | null>;
  anschlussBauen: (anbindung: Anbindung) => ZentralAnschluss;
}

export class SpeicherVerzeichnis implements SpeicherRegister {
  private eintraege: SpeicherEintrag[] | null = null;
  private lokalWert: SpeicherEintrag | null = null;
  /** Der Anschluss, der gilt. */
  private anschlussWert: ZentralAnschluss | null = null;
  /** Alle Anschlüsse dieses Laufs je Adresse: Jede Ablage im Gerät hat so genau einen Ausgang, der in sie schreibt. */
  private readonly anschluesse = new Map<string, ZentralAnschluss>();
  private verbindungAbmelden: (() => void) | null = null;
  private zentrale: DienstSpeicher[] = [];
  private anbindungGeholt: Promise<void> | null = null;
  /** Das letzte Einlesen fand keine Anbindung. */
  private ohneAnbindung = false;
  private gestartet: Promise<void> | null = null;
  private letzteVerbindung: VerbindungsZustand | undefined;
  private readonly beobachter = new Set<() => void>();

  constructor(private readonly o: RegisterOptionen) {}

  liste(): SpeicherEintrag[] {
    this.starten();
    return this.eintraege ?? [this.lokal()];
  }

  nach(id: string): SpeicherEintrag | undefined {
    return this.liste().find((e) => e.id === id);
  }

  async aktualisieren(): Promise<void> {
    await this.anbindungHolen();
    const anschluss = this.anschlussWert;
    if (anschluss) {
      const speicher = (await anschluss.verzeichnisLaden()).verzeichnis.speicher.filter((s) => s.id !== LOKAL_ID);
      // Wechselte die Anbindung inzwischen, gehören diese Speicher zum vorigen Dienst.
      if (this.anschlussWert === anschluss) this.zentrale = speicher;
    }
    this.neuBauen();
  }

  /**
   * Liest die Anbindung neu (App: Adresse des Sync-Dienstes geändert oder eingetragen) und danach die Speicher. Führt
   * sie zu einem anderen Dienst, gilt dessen Anschluss; Ungesendetes des bisherigen bleibt in dessen Ablage und wird
   * gesendet, sobald seine Adresse wieder gilt. Liefert den Wechsel, null bei demselben Dienst.
   */
  async anbindungNeuLesen(): Promise<DienstWechsel | null> {
    const gelesen = this.anbindungLesen();
    this.anbindungGeholt = gelesen.then(() => undefined);
    const wechsel = await gelesen;
    await this.aktualisieren();
    return wechsel;
  }

  beiAenderung(rueckruf: () => void): () => void {
    this.starten();
    this.beobachter.add(rueckruf);
    return () => this.beobachter.delete(rueckruf);
  }

  /** Anschluss an den Sync-Dienst (Verbindungszustand für die Lampe); null ohne Anbindung oder vor dem Start. */
  get zentral(): ZentralAnschluss | null {
    return this.anschlussWert;
  }

  /**
   * Adresse (`ablageSchluessel`) des Dienstes, der gilt, sobald die Anbindung gelesen ist, ohne auf den Dienst selbst zu
   * warten; null ohne Anbindung.
   */
  async geltendeAdresse(): Promise<string | null> {
    this.starten();
    await this.anbindungHolen();
    return this.anschlussWert?.schluessel ?? null;
  }

  /** Wartet auf das erste Einlesen (für Start und Tests). */
  bereit(): Promise<void> {
    this.starten();
    return this.gestartet as Promise<void>;
  }

  private starten(): void {
    this.gestartet ??= this.aktualisieren().catch(() => this.neuBauen());
  }

  private anbindungHolen(): Promise<void> {
    // Ohne Anbindung fragt jedes Einlesen neu: In der App lässt sich die Adresse des Sync-Dienstes zur Laufzeit eintragen.
    if (this.ohneAnbindung) this.anbindungGeholt = null;
    this.anbindungGeholt ??= this.anbindungLesen().then(() => undefined);
    return this.anbindungGeholt;
  }

  private async anbindungLesen(): Promise<DienstWechsel | null> {
    const anbindung = await this.o.anbindung().catch(() => null);
    this.ohneAnbindung = !anbindung;
    return this.anschlussWaehlen(anbindung);
  }

  /** Macht den Anschluss zur Adresse der Anbindung zum geltenden; null, wenn er es schon ist. */
  private anschlussWaehlen(anbindung: Anbindung | null): DienstWechsel | null {
    const schluessel = anbindung ? ablageSchluessel(anbindung) : null;
    const vorher = this.anschlussWert;
    if ((vorher?.schluessel ?? null) === schluessel) return null;
    this.verbindungAbmelden?.();
    this.verbindungAbmelden = null;
    this.anschlussWert = null;
    this.zentrale = [];
    if (anbindung && schluessel) {
      const bekannt = this.anschluesse.get(schluessel);
      const anschluss = bekannt ?? this.o.anschlussBauen(anbindung);
      this.anschluesse.set(schluessel, anschluss);
      this.anschlussWert = anschluss;
      this.letzteVerbindung = anschluss.dienst.verbindung;
      this.verbindungAbmelden = anschluss.dienst.beiVerbindung((z) => {
        const zuvor = this.letzteVerbindung;
        this.letzteVerbindung = z;
        // Wieder da: Speicher neu einlesen (kann sich in der Zwischenzeit geändert haben), sonst nur die Lampe.
        if (z === 'verbunden' && zuvor !== undefined && ohneVerbindung(zuvor)) void this.aktualisieren().catch(() => this.neuBauen());
        else this.neuBauen();
      });
      // Zurück bei einem Dienst dieses Laufs: Was für ihn wartet, wird gleich gesendet.
      bekannt?.ausgang.jetztVersuchen();
    }
    return { vorher: vorher ? { schluessel: vorher.schluessel, wartend: () => vorher.ausgang.liste().length } : null, jetzt: schluessel };
  }

  private lokal(): SpeicherEintrag {
    this.lokalWert ??= {
      id: LOKAL_ID,
      name: ABLAGE_TEXTE.lokalName,
      symbol: SPEICHER_SYMBOLE[LOKAL_ID],
      ort: ABLAGE_TEXTE.lokalOrt,
      ablage: this.o.lokal(),
      erreichbar: true,
    };
    return this.lokalWert;
  }

  private neuBauen(): void {
    const anschluss = this.anschlussWert;
    const verbunden = !!anschluss && !ohneVerbindung(anschluss.dienst.verbindung);
    const zentrale: SpeicherEintrag[] = anschluss
      ? this.zentrale.map((s) => ({
          id: s.id,
          name: s.name,
          symbol: SPEICHER_SYMBOLE[s.id] ?? SYMBOL_ALLGEMEIN,
          ort: ABLAGE_TEXTE.zentralOrt,
          ablage: anschluss.ablage(s.id),
          erreichbar: verbunden && s.erreichbar,
          ...(s.fremd ? { fremd: true } : {}),
        }))
      : [];
    this.eintraege = [this.lokal(), ...zentrale];
    for (const r of [...this.beobachter]) r();
  }
}
