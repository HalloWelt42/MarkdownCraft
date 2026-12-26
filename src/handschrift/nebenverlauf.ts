/**
 * Rückgängig für das, was neben dem Blatt geschieht: Lineal und Geodreieck gehören nicht in die Datei, und
 * getippte Einträge im Kalender stehen in einer eigenen Datei. Beides soll sich aber mit derselben Taste zurücknehmen
 * lassen wie ein Strich. Die Schritte stehen in einem eigenen Stapel, damit der Verlauf des Blatts (`verlauf.ts`) rein
 * bleibt: Speichermarke, Zusammenführen und "geändert" kennen nur Striche, Formen und Papier.
 *
 * Die Reihenfolge mit dem Blatt hält eine Marke: Jeder Schritt merkt sich, wie tief der Stapel des Blatts stand, als er
 * entstand. Rückgängig nimmt zuerst alles vom Blatt zurück, was danach kam, dann diesen Schritt. Für Wiederholen gilt
 * dasselbe mit dem Vorwärts-Stapel. Fällt im Blatt ein Schritt weg (ein anderes Gerät hat ihn schon zurückgenommen),
 * stimmt die Reihenfolge der übrigen weiter. Reine Logik ohne DOM.
 */
import { VORGABEN } from './vorgaben';

/** Ein Schritt neben dem Blatt: wie er zurückgenommen und wie er wiederholt wird. */
export interface Nebenschritt {
  zurueck(): void;
  tun(): void;
  /** Gleichartige Schritte kurz hintereinander (etwa Drehen mit dem Mausrad) werden einer. */
  buendel?: string;
}

interface Eintrag {
  schritt: Nebenschritt;
  /** Tiefe des Blatt-Stapels, als der Schritt hierher kam. */
  tiefe: number;
  zeit: number;
}

export class Nebenverlauf {
  private zurueckStapel: Eintrag[] = [];
  private vorStapel: Eintrag[] = [];

  constructor(
    private readonly hoechstens: number = VORGABEN.verlauf.nebenHoechstens,
    private readonly buendelMs: number = VORGABEN.verlauf.buendelMs,
  ) {}

  get kannRueckgaengig(): boolean {
    return this.zurueckStapel.length > 0;
  }

  get kannWiederholen(): boolean {
    return this.vorStapel.length > 0;
  }

  /** Ein Schritt ist geschehen; `blattTiefe` ist die Tiefe des Rückgängig-Stapels im Blatt. */
  merken(schritt: Nebenschritt, blattTiefe: number, jetzt = Date.now()): void {
    const oben = this.zurueckStapel.at(-1);
    this.vorStapel = [];
    if (schritt.buendel && oben?.schritt.buendel === schritt.buendel && oben.tiefe === blattTiefe && jetzt - oben.zeit <= this.buendelMs) {
      // Zurück geht an den Anfang der Folge, Wiederholen an ihr Ende.
      oben.schritt = { ...schritt, zurueck: oben.schritt.zurueck };
      oben.zeit = jetzt;
      return;
    }
    this.zurueckStapel.push({ schritt, tiefe: blattTiefe, zeit: jetzt });
    if (this.zurueckStapel.length > this.hoechstens) this.zurueckStapel.shift();
  }

  /** Ist der jüngste Schritt einer von hier (und nicht einer des Blatts)? */
  zuerstZurueck(blattTiefe: number): boolean {
    const oben = this.zurueckStapel.at(-1);
    return !!oben && blattTiefe <= oben.tiefe;
  }

  /** Kommt beim Wiederholen zuerst ein Schritt von hier dran? */
  zuerstVor(blattVorTiefe: number): boolean {
    const oben = this.vorStapel.at(-1);
    return !!oben && blattVorTiefe <= oben.tiefe;
  }

  /** Nimmt den jüngsten Schritt zurück; `blattVorTiefe` ist die Tiefe des Vorwärts-Stapels im Blatt. */
  rueckgaengig(blattVorTiefe: number): boolean {
    const e = this.zurueckStapel.pop();
    if (!e) return false;
    e.schritt.zurueck();
    this.vorStapel.push({ schritt: { ...e.schritt, buendel: undefined }, tiefe: blattVorTiefe, zeit: 0 });
    return true;
  }

  wiederholen(blattTiefe: number): boolean {
    const e = this.vorStapel.pop();
    if (!e) return false;
    e.schritt.tun();
    this.zurueckStapel.push({ schritt: { ...e.schritt, buendel: undefined }, tiefe: blattTiefe, zeit: 0 });
    return true;
  }

  /** Ein neuer Schritt im Blatt macht das Wiederholen von hier ungültig, wie im Blatt selbst. */
  vorVerwerfen(): void {
    this.vorStapel = [];
  }

  leeren(): void {
    this.zurueckStapel = [];
    this.vorStapel = [];
  }
}
