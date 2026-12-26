/**
 * Sicherung eines neuen Dokuments ohne Ort: ein Einzeldatei-Bereich, dessen Datei erst beim ersten
 * Schreiben im Speicher des Browsers bzw. der App entsteht (`anlegen`, etwa `EinzeldateiZiele.imSpeicherAnlegen`).
 * Bis dahin liegt nichts im Speicher; ein unverändert geschlossenes neues Dokument hinterlässt also nichts. Danach
 * arbeitet der Bereich auf der angelegten Datei, die unter "Im Browser" steht, bis "Speichern unter" einen Ort wählt.
 */
import {
  gut,
  schlecht,
  type Aenderung,
  type AblageArt,
  type Arbeitsbereich,
  type Eintrag,
  type Ergebnis,
  type Faehigkeiten,
  type Fassung,
  type RelPfad,
  type SchreibOptionen,
  type Stueck,
  type Zusammengefuehrt,
} from './schnittstelle';
import type { MitSpeicherOrt, SpeicherOrt } from './speicherort';
import { EntwurfBereich } from './gemeinsam';

/** Ein Bereich, der sich selbst als Sicherung ohne Ort ausweist (`kern/ohne-ort.svelte.ts`). */
export interface MitOhneOrt {
  readonly ohneOrt: true;
}

export const FAEHIGKEITEN_SICHERUNG: Faehigkeiten = {
  dauerhaft: false,
  ordner: false,
  schreiben: true,
  ueberwachen: 'abfrage',
  papierkorb: 'eigener',
  imDateimanagerZeigen: false,
};

export interface SicherungOptionen {
  /** Kennung der künftigen Datei im Speicher (dieselbe wie in "Im Browser" und "Zuletzt geöffnet"). */
  id: string;
  /** Dateiname mit Endung. */
  name: string;
  /** Legt die Datei mit genau diesen Bytes an und liefert ihren Einzeldatei-Bereich. */
  anlegen: (name: string, daten: Uint8Array, id: string) => Promise<Ergebnis<Arbeitsbereich>>;
  /** Ort für Regeln je Speicher: 'browser' im Browser, 'app' in der App. */
  ort: SpeicherOrt;
  /** Meldet die angelegte Datei (einmal, nach dem ersten Schreiben). */
  angelegt?: (bereich: Arbeitsbereich) => void;
}

export class SicherungsBereich implements Arbeitsbereich, MitSpeicherOrt, MitOhneOrt {
  readonly id: string;
  readonly name: string;
  readonly art: AblageArt = 'browser-speicher';
  readonly faehigkeiten = FAEHIGKEITEN_SICHERUNG;
  readonly einzeldatei: RelPfad;
  readonly speicherOrt: SpeicherOrt;
  readonly ohneOrt = true as const;
  private ziel: Arbeitsbereich | null = null;
  private readonly beobachter = new Set<(aenderungen: Aenderung[]) => void>();
  private abmelden: (() => void)[] = [];
  private geschlossen = false;

  constructor(private readonly o: SicherungOptionen) {
    this.id = o.id;
    this.name = o.name;
    this.einzeldatei = o.name;
    this.speicherOrt = o.ort;
  }

  /** Die angelegte Datei, sobald es sie gibt. */
  get angelegt(): Arbeitsbereich | null {
    return this.ziel;
  }

  async auflisten(ordner: RelPfad, optionen?: { rekursiv?: boolean }): Promise<Ergebnis<Eintrag[]>> {
    return this.ziel ? this.ziel.auflisten(ordner, optionen) : gut([]);
  }

  async info(pfad: RelPfad): Promise<Ergebnis<Eintrag>> {
    if (this.ziel) return this.ziel.info(pfad);
    return pfad === '' ? gut({ pfad, name: this.name, art: 'ordner' }) : schlecht('nicht_gefunden', pfad);
  }

  async leseText(pfad: RelPfad): Promise<Ergebnis<{ text: string; fassung: Fassung }>> {
    return this.ziel ? this.ziel.leseText(pfad) : schlecht('nicht_gefunden', pfad);
  }

  async leseBinaer(pfad: RelPfad): Promise<Ergebnis<{ daten: Uint8Array; fassung: Fassung }>> {
    return this.ziel ? this.ziel.leseBinaer(pfad) : schlecht('nicht_gefunden', pfad);
  }

  async leseAnfang(pfad: RelPfad, bytes: number): Promise<Ergebnis<{ text: string; fassung: Fassung }>> {
    return this.ziel ? this.ziel.leseAnfang(pfad, bytes) : schlecht('nicht_gefunden', pfad);
  }

  async leseStueck(pfad: RelPfad, von: number, bytes: number): Promise<Ergebnis<Stueck>> {
    return this.ziel ? this.ziel.leseStueck(pfad, von, bytes) : schlecht('nicht_gefunden', pfad);
  }

  async anzeigeUrl(pfad: RelPfad): Promise<Ergebnis<string>> {
    return this.ziel ? this.ziel.anzeigeUrl(pfad) : schlecht('nicht_gefunden', pfad);
  }

  async schreibeText(pfad: RelPfad, text: string, optionen?: SchreibOptionen): Promise<Ergebnis<Fassung & Partial<Zusammengefuehrt>>> {
    if (this.ziel) return this.ziel.schreibeText(pfad, text, optionen);
    return this.erstesSchreiben(pfad, new TextEncoder().encode(text));
  }

  async schreibeBinaer(pfad: RelPfad, daten: Uint8Array, optionen?: SchreibOptionen): Promise<Ergebnis<Fassung>> {
    if (this.ziel) return this.ziel.schreibeBinaer(pfad, daten, optionen);
    return this.erstesSchreiben(pfad, daten);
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
    return this.ziel ? this.ziel.inPapierkorb(pfad) : schlecht('nicht_gefunden', pfad);
  }

  ueberwachen(rueckruf: (aenderungen: Aenderung[]) => void): () => void {
    this.beobachter.add(rueckruf);
    if (this.ziel) this.abmelden.push(this.ziel.ueberwachen(rueckruf));
    return () => this.beobachter.delete(rueckruf);
  }

  schliessen(): void {
    this.geschlossen = true;
    for (const ab of this.abmelden) ab();
    this.abmelden = [];
    this.ziel?.schliessen();
  }

  /** Nur die Datei selbst; der erste Schreibvorgang legt sie mit seinem Inhalt an. */
  private async erstesSchreiben(pfad: RelPfad, daten: Uint8Array): Promise<Ergebnis<Fassung>> {
    if (pfad !== this.einzeldatei) return schlecht('keine_berechtigung', pfad);
    if (this.geschlossen) return schlecht('abgebrochen', pfad);
    const r = await this.o.anlegen(this.name, daten, this.id);
    if (!r.ok) return r;
    this.ziel = r.wert;
    for (const b of this.beobachter) this.abmelden.push(r.wert.ueberwachen(b));
    this.o.angelegt?.(r.wert);
    const info = await r.wert.info(pfad);
    return info.ok && info.wert.fassung ? gut(info.wert.fassung) : gut({ geaendert: Date.now(), groesse: daten.length });
  }
}

/**
 * Liegt der Bereich noch nirgends, sodass ihn ein Neuladen nicht wiederfände? So ein neues Dokument vor dem ersten
 * Schreiben: der Entwurf ohne Speicher und die Sicherung, solange ihre Datei noch nicht angelegt ist (Ruhe für
 * den Fassungswechsel in `oberflaeche/dienste/ohne-netz.svelte.ts`).
 */
export function nochNirgends(bereich: Arbeitsbereich | null | undefined): boolean {
  if (bereich instanceof SicherungsBereich) return bereich.angelegt === null;
  return bereich instanceof EntwurfBereich;
}
