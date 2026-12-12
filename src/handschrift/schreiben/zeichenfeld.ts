/**
 * Schreibfläche für ein Eingabefeld, die Logik ohne DOM: Striche sammeln, nach einer Schreibpause oder
 * sobald der Stift das Feld verlässt einen Auftrag mit genau diesem Feld senden, das Ergebnis an der Stelle einsetzen,
 * die beim ersten Strich gewählt war, und bei unsicherer Lesung die anderen Kandidaten zum Tauschen anbieten.
 *
 * Regeln:
 * - Die Stelle (`Ziel`) gilt ab dem ersten Strich. Ändert sich die Formel, bevor das Ergebnis da ist, landet nichts an
 *   einer falschen Stelle: Die Striche bleiben stehen, und die Meldung sagt, wie es weitergeht (`ziel-weg`).
 * - Gibt es gar keine Stelle (das Feld nimmt gerade nichts an), bleiben die Striche ebenso stehen (`keine-stelle`). Das
 *   gilt auch, wenn die alte Stelle wegfiel und es gerade keine gibt: Eine andere zu wählen, ginge dann nicht.
 * - Ein neuer Strich bricht einen laufenden Auftrag ab; die Pause beginnt neu, gesendet werden dann alle Striche.
 * - Nach einem Fehler oder ohne Lesung bleiben die Striche zum Nachschreiben stehen; nichts geht von selbst noch einmal
 *   raus. "Jetzt umwandeln" sendet sie wieder (an die dann gewählte Stelle, wenn die alte nicht mehr gilt).
 * - Je Auftrag zählt nur die neueste Fassung: Antworten auf abgebrochene oder überholte Aufträge fallen weg.
 */
import type { Strich } from '../modell';
import { andereKandidaten, unsicherGelesen, type Zeichenvorrat, type ZeichenLesung } from './zeichen';

export type ZeichenfeldStand = 'leer' | 'schreibt' | 'erkennt' | 'steht';

/**
 * Warum nichts eingesetzt wurde; den Satz dazu wählt die Oberfläche. `ziel-weg`: Die Stelle vom ersten Strich gilt nicht
 * mehr. `keine-stelle`: Es gibt gerade keine, das Feld nimmt nichts an.
 */
export type ZeichenGrund =
  | { art: 'nicht-erkannt'; vorrat: Zeichenvorrat }
  | { art: 'ziel-weg' }
  | { art: 'keine-stelle' }
  | { art: 'fehler'; text: string };

/** Fehler eines Auftrags mit Satz für die Meldung (aus dem Dienst oder den Texten). */
export class ZeichenFehler extends Error {}

export interface ZeichenfeldDienste<Ziel> {
  /** Liest die Striche; wirft `ZeichenFehler` mit Satz, bei Abbruch den AbortError. */
  erkennen(striche: readonly Strich[], vorrat: Zeichenvorrat, signal: AbortSignal): Promise<ZeichenLesung>;
  /** Die Stelle, die jetzt gewählt ist; null, wenn es keine gibt (das Feld fehlt oder nimmt gerade nichts an). */
  ziel(): Ziel | null;
  /** Gilt die Stelle noch (die Formel ist seitdem unverändert)? */
  gilt(ziel: Ziel): boolean;
  /** Setzt LaTeX an einer gültigen Stelle ein; liefert die Stelle des Eingesetzten (zum Tauschen). */
  einsetzen(ziel: Ziel, latex: string): Ziel;
  melden(grund: ZeichenGrund): void;
  /** Etwas Sichtbares hat sich geändert (Stand, Striche, Kandidaten). */
  geaendert(): void;
  vorrat(): Zeichenvorrat;
  pauseMs(): number;
  unsicherUnter(): number;
}

/** Zuletzt eingesetzt: wo, was, und bei unsicherer Lesung die anderen Kandidaten. */
export interface Eingesetzt<Ziel> {
  stelle: Ziel;
  text: string;
  /** Andere Kandidaten zum Tauschen, bester zuerst; leer, wenn die Lesung sicher war. */
  kandidaten: string[];
}

export class Zeichenfeld<Ziel> {
  private liste: Strich[] = [];
  private zustand: ZeichenfeldStand = 'leer';
  private zielJetzt: Ziel | null = null;
  private letztes: Eingesetzt<Ziel> | null = null;
  private fassung = 0;
  private laufend: AbortController | null = null;
  private auftrag: Promise<void> | null = null;
  private uhr: ReturnType<typeof setTimeout> | undefined;
  private beendet = false;
  /** Stand vor dem laufenden Strich; wird er abgebrochen, geht es so weiter (`strichVerworfen`). */
  private vorStrich: ZeichenfeldStand = 'leer';

  constructor(private readonly dienste: ZeichenfeldDienste<Ziel>) {}

  get stand(): ZeichenfeldStand {
    return this.zustand;
  }

  get striche(): readonly Strich[] {
    return this.liste;
  }

  /** Zuletzt eingesetzt, solange die Stelle gilt (für die Kandidaten). */
  get eingesetzt(): Readonly<Eingesetzt<Ziel>> | null {
    return this.letztes;
  }

  /** Ein Strich beginnt: Die Pause hält an, ein laufender Auftrag ist überholt. */
  strichBeginnt(): void {
    if (this.beendet) return;
    this.vorStrich = this.zustand;
    this.uhrAnhalten();
    this.abbrechen();
    this.letztes = null;
    this.zustand = 'schreibt';
    this.dienste.geaendert();
  }

  /**
   * Ein Strich ist fertig: Beim ersten gilt die gerade gewählte Stelle (auch, wenn die gemerkte nicht mehr galt); die
   * Pause beginnt neu.
   */
  strich(s: Strich): void {
    if (this.beendet) return;
    if (!this.liste.length || this.zielJetzt === null) this.zielJetzt = this.dienste.ziel();
    this.liste.push(s);
    this.zustand = 'schreibt';
    this.pauseStarten();
    this.dienste.geaendert();
  }

  /**
   * Ein Strich endete ohne Punkte (Hand, Abbruch): wie vorher weiter. Stehen schon Striche, die noch umgewandelt werden
   * sollten (geschrieben oder in der Erkennung, die der Strich abbrach), beginnt die Pause neu; standen sie nach einem
   * Fehler, bleiben sie stehen.
   */
  strichVerworfen(): void {
    if (this.beendet || this.zustand !== 'schreibt') return;
    if (!this.liste.length) this.zustand = 'leer';
    else if (this.vorStrich === 'steht') this.zustand = 'steht';
    else this.pauseStarten();
    this.dienste.geaendert();
  }

  /** Der Stift hat das Feld verlassen (Fläche, andere Stelle): sofort umwandeln, was geschrieben ist. */
  verlassen(): void {
    if (this.zustand === 'schreibt' && this.liste.length) void this.umwandeln();
  }

  /**
   * Wandelt jetzt um (Pause vorbei, Feld verlassen, Knopf). Gilt die gemerkte Stelle nicht mehr, nimmt ein Knopfdruck
   * die gerade gewählte Stelle.
   */
  umwandeln(): Promise<void> {
    if (this.beendet || !this.liste.length) return Promise.resolve();
    if (this.zustand === 'erkennt' && this.auftrag) return this.auftrag;
    this.uhrAnhalten();
    if (this.zustand === 'steht' && (this.zielJetzt === null || !this.dienste.gilt(this.zielJetzt))) this.zielJetzt = this.dienste.ziel();
    const ziel = this.zielJetzt;
    if (ziel === null) return Promise.resolve(this.ohneStelle('keine-stelle'));
    if (!this.dienste.gilt(ziel)) return Promise.resolve(this.zielWeg());
    this.auftrag = this.senden(ziel, [...this.liste]);
    return this.auftrag;
  }

  /** Der Zeichenvorrat hat gewechselt: Striche, die noch dastehen, gehen mit dem neuen Vorrat noch einmal raus. */
  neuLesen(): void {
    if (this.beendet || !this.liste.length) return;
    this.abbrechen();
    this.zustand = 'steht';
    void this.umwandeln();
  }

  /** Tauscht das zuletzt Eingesetzte gegen einen anderen Kandidaten. */
  tauschen(text: string): void {
    const l = this.letztes;
    if (this.beendet || !l || !l.kandidaten.includes(text)) return;
    if (!this.dienste.gilt(l.stelle)) {
      this.letztes = null;
      this.dienste.geaendert();
      return;
    }
    const stelle = this.dienste.einsetzen(l.stelle, text);
    this.letztes = { stelle, text, kandidaten: [l.text, ...l.kandidaten.filter((k) => k !== text)] };
    this.dienste.geaendert();
  }

  /** Die Formel hat sich geändert: Kandidaten für eine Stelle, die nicht mehr gilt, entfallen. */
  pruefen(): void {
    if (this.letztes && !this.dienste.gilt(this.letztes.stelle)) {
      this.letztes = null;
      this.dienste.geaendert();
    }
  }

  /** Striche löschen (ein laufender Auftrag bricht ab). */
  leeren(): void {
    if (this.beendet) return;
    this.uhrAnhalten();
    this.abbrechen();
    this.liste = [];
    this.zielJetzt = null;
    this.zustand = 'leer';
    this.dienste.geaendert();
  }

  /**
   * Vor dem Schließen ("Fertig"): Was noch geschrieben steht, wird umgewandelt, ein laufender Auftrag abgewartet.
   * Liefert false, wenn Striche stehen bleiben (Fehler oder keine Lesung): Nichts Geschriebenes geht still verloren.
   */
  async abschliessen(): Promise<boolean> {
    if (this.beendet) return true;
    if (this.zustand === 'schreibt' || this.zustand === 'erkennt') await this.umwandeln();
    return !this.liste.length;
  }

  /** Schreibfläche zu: nichts läuft mehr, nichts wird mehr eingesetzt. */
  beenden(): void {
    this.beendet = true;
    this.uhrAnhalten();
    this.abbrechen();
  }

  private async senden(ziel: Ziel, striche: Strich[]): Promise<void> {
    const fassung = ++this.fassung;
    const laufend = new AbortController();
    this.laufend = laufend;
    this.zustand = 'erkennt';
    this.dienste.geaendert();
    let lesung: ZeichenLesung;
    try {
      lesung = await this.dienste.erkennen(striche, this.dienste.vorrat(), laufend.signal);
    } catch (fehler) {
      if (fassung !== this.fassung || laufend.signal.aborted) return;
      this.laufend = null;
      this.zustand = 'steht';
      this.dienste.melden({ art: 'fehler', text: fehler instanceof Error ? fehler.message : String(fehler) });
      this.dienste.geaendert();
      return;
    }
    if (fassung !== this.fassung || laufend.signal.aborted) return;
    this.laufend = null;
    if (!lesung.text) {
      this.zustand = 'steht';
      this.dienste.melden({ art: 'nicht-erkannt', vorrat: this.dienste.vorrat() });
      this.dienste.geaendert();
      return;
    }
    if (!this.dienste.gilt(ziel)) return this.zielWeg();
    const stelle = this.dienste.einsetzen(ziel, lesung.text);
    this.letztes = { stelle, text: lesung.text, kandidaten: unsicherGelesen(lesung, this.dienste.unsicherUnter()) ? andereKandidaten(lesung) : [] };
    this.liste = [];
    this.zielJetzt = null;
    this.zustand = 'leer';
    this.dienste.geaendert();
  }

  /** Die gemerkte Stelle gilt nicht mehr; gibt es gerade gar keine, sagt der Grund das (`keine-stelle`). */
  private zielWeg(): void {
    this.ohneStelle(this.dienste.ziel() === null ? 'keine-stelle' : 'ziel-weg');
  }

  /** Keine gültige Stelle: Die Striche bleiben stehen, "Jetzt umwandeln" nimmt später die dann gewählte. */
  private ohneStelle(art: 'ziel-weg' | 'keine-stelle'): void {
    this.zielJetzt = null;
    this.zustand = 'steht';
    this.dienste.melden({ art });
    this.dienste.geaendert();
  }

  private abbrechen(): void {
    this.fassung++;
    this.laufend?.abort();
    this.laufend = null;
    this.auftrag = null;
  }

  private pauseStarten(): void {
    this.uhrAnhalten();
    this.uhr = setTimeout(() => void this.umwandeln(), this.dienste.pauseMs());
  }

  private uhrAnhalten(): void {
    clearTimeout(this.uhr);
    this.uhr = undefined;
  }
}
