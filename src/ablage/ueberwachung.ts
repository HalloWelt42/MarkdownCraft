/**
 * Meldet Änderungen von außen an einem Ordner-Arbeitsbereich.
 *
 * Mit `FileSystemObserver` (Chromium) kommen Ereignisse direkt; sonst wird abgefragt: beim Zurückkehren
 * ins Fenster der ganze Baum, in kurzen Abständen die zuletzt gelesenen Dateien (Vergleich von Änderungszeit
 * und Größe). Eigene Schreibvorgänge der Ablage werden vermerkt und nicht gemeldet.
 */
import type { Aenderung, Fassung, RelPfad } from './schnittstelle';
import type { BeobachterEintrag, DateiBeobachter, DateiBeobachterBauer, OrdnerGriff } from './griffe';
import { liegtIn } from '../kern/pfade';

export interface UeberwachungsQuelle {
  readonly wurzel: OrdnerGriff;
  /** Alle sichtbaren Dateien mit Fassung. */
  schnappschuss(): Promise<Map<RelPfad, Fassung>>;
  /** Fassung einer Datei oder null, wenn sie fehlt. */
  fassungVon(pfad: RelPfad): Promise<Fassung | null>;
  /** Pfad liegt in einem verborgenen Ordner (.klartext, .git, ...). */
  istVerborgen(pfad: RelPfad): boolean;
}

export interface UeberwachungsOptionen {
  /** Abstand der Abfrage gelesener Dateien in Millisekunden. */
  abfrageMs: number;
  /** So lange gelten eigene Vermerke für Beobachter-Ereignisse. */
  eigeneFristMs: number;
  /** Höchstzahl der regelmäßig geprüften Dateien. */
  beobachteteDateien: number;
  /** Ziel für `focus` und `visibilitychange`; undefined ohne Fenster. */
  fenster?: Window;
  /** null erzwingt die Abfrage. */
  beobachter?: DateiBeobachterBauer | null;
  uhr: () => number;
}

export const UEBERWACHUNG_VORGABEN: UeberwachungsOptionen = {
  abfrageMs: 5000,
  eigeneFristMs: 2000,
  beobachteteDateien: 32,
  uhr: () => Date.now(),
};

type Rueckruf = (aenderungen: Aenderung[]) => void;

export const gleicheFassung = (a: Fassung | null | undefined, b: Fassung | null | undefined): boolean =>
  !!a && !!b && a.geaendert === b.geaendert && a.groesse === b.groesse;

export class Ueberwachung {
  private readonly rueckrufe = new Set<Rueckruf>();
  private bekannt = new Map<RelPfad, Fassung>();
  private readonly beobachtet: RelPfad[] = [];
  private readonly eigene = new Map<RelPfad, { bis: number; fassung: Fassung | null }>();
  private beschaeftigt = 0;
  private laeuft = false;
  private abbauen: (() => void)[] = [];
  private nachUmbau: Promise<void> = Promise.resolve();

  constructor(
    private readonly quelle: UeberwachungsQuelle,
    private readonly optionen: UeberwachungsOptionen,
  ) {}

  get echt(): boolean {
    return !!this.optionen.beobachter;
  }

  anmelden(rueckruf: Rueckruf): () => void {
    this.rueckrufe.add(rueckruf);
    if (!this.laeuft) void this.starten();
    return () => {
      this.rueckrufe.delete(rueckruf);
      if (this.rueckrufe.size === 0) this.anhalten();
    };
  }

  anhalten(): void {
    this.laeuft = false;
    this.abbauen.forEach((f) => f());
    this.abbauen = [];
  }

  /** Eigene Operation: Abfragen ruhen, bis sie fertig ist. */
  async waehrend<T>(arbeit: () => Promise<T>): Promise<T> {
    this.beschaeftigt++;
    try {
      return await arbeit();
    } finally {
      this.beschaeftigt--;
    }
  }

  /** Datei wurde gelesen: ab jetzt regelmäßig prüfen. */
  gelesen(pfad: RelPfad, fassung: Fassung): void {
    this.bekannt.set(pfad, fassung);
    const i = this.beobachtet.indexOf(pfad);
    if (i >= 0) this.beobachtet.splice(i, 1);
    this.beobachtet.unshift(pfad);
    this.beobachtet.length = Math.min(this.beobachtet.length, this.optionen.beobachteteDateien);
  }

  /** Eigene Änderung an einer Datei; `null` = entfernt. */
  eigeneAenderung(pfad: RelPfad, fassung: Fassung | null): void {
    if (fassung) this.bekannt.set(pfad, fassung);
    else this.bekannt.delete(pfad);
    this.eigene.set(pfad, { bis: this.optionen.uhr() + this.optionen.eigeneFristMs, fassung });
  }

  /** Eigene Strukturänderung (Verschieben, Kopieren, Papierkorb): betroffene Teile still neu einlesen. */
  eigenerUmbau(entfernt: RelPfad[], hinzu: RelPfad[]): void {
    const bis = this.optionen.uhr() + this.optionen.eigeneFristMs;
    for (const alt of entfernt) {
      for (const pfad of [...this.bekannt.keys()]) if (liegtIn(pfad, alt)) this.bekannt.delete(pfad);
      this.eigene.set(alt, { bis, fassung: null });
    }
    for (const neu of hinzu) this.eigene.set(neu, { bis, fassung: null });
    if (this.echt || hinzu.length === 0) return;
    this.nachUmbau = this.nachUmbau.then(() => this.stillAbgleichen(hinzu));
  }

  private async stillAbgleichen(bereiche: RelPfad[]): Promise<void> {
    const neu = await this.quelle.schnappschuss();
    for (const [pfad, fassung] of neu) if (bereiche.some((b) => liegtIn(pfad, b))) this.bekannt.set(pfad, fassung);
  }

  private async starten(): Promise<void> {
    this.laeuft = true;
    this.bekannt = await this.quelle.schnappschuss();
    if (!this.laeuft) return;
    if (this.optionen.beobachter && (await this.beobachterStarten(this.optionen.beobachter))) return;
    this.abfrageStarten();
  }

  private async beobachterStarten(Bauer: DateiBeobachterBauer): Promise<boolean> {
    let beobachter: DateiBeobachter;
    try {
      beobachter = new Bauer((eintraege) => void this.beobachterMeldung(eintraege));
      await beobachter.observe(this.quelle.wurzel, { recursive: true });
    } catch {
      return false;
    }
    this.abbauen.push(() => beobachter.disconnect());
    return true;
  }

  private async beobachterMeldung(eintraege: BeobachterEintrag[]): Promise<void> {
    if (eintraege.some((e) => e.type === 'errored')) {
      this.anhalten();
      this.laeuft = true;
      this.abfrageStarten();
      this.melden([{ art: 'unklar', pfad: '' }]);
      return;
    }
    const aenderungen: Aenderung[] = [];
    for (const e of eintraege) aenderungen.push(...this.ereignisZuAenderungen(e));
    const gefiltert: Aenderung[] = [];
    for (const a of aenderungen) if (!(await this.istEigen(a))) gefiltert.push(a);
    this.melden(gefiltert);
  }

  private ereignisZuAenderungen(e: BeobachterEintrag): Aenderung[] {
    const pfad = e.relativePathComponents.join('/');
    switch (e.type) {
      case 'appeared':
        return [{ art: 'neu', pfad }];
      case 'disappeared':
        return [{ art: 'entfernt', pfad }];
      case 'modified':
        return [{ art: 'geaendert', pfad }];
      case 'moved':
        return [
          ...(e.relativePathMovedFrom ? [{ art: 'entfernt' as const, pfad: e.relativePathMovedFrom.join('/') }] : []),
          { art: 'neu', pfad },
        ];
      default:
        return [{ art: 'unklar', pfad }];
    }
  }

  private async istEigen(a: Aenderung): Promise<boolean> {
    if (a.art !== 'unklar' && this.quelle.istVerborgen(a.pfad)) return true;
    const jetzt = this.optionen.uhr();
    for (const [pfad, vermerk] of this.eigene) {
      if (vermerk.bis < jetzt) {
        this.eigene.delete(pfad);
        continue;
      }
      if (!liegtIn(a.pfad, pfad)) continue;
      if (a.art !== 'geaendert' || pfad !== a.pfad || !vermerk.fassung) return true;
      return gleicheFassung(await this.quelle.fassungVon(a.pfad), vermerk.fassung);
    }
    return false;
  }

  private abfrageStarten(): void {
    const takt = setInterval(() => void this.dateienPruefen(), this.optionen.abfrageMs);
    this.abbauen.push(() => clearInterval(takt));
    const fenster = this.optionen.fenster;
    if (!fenster) return;
    const beiFokus = () => {
      if (fenster.document?.visibilityState === 'hidden') return;
      void this.baumPruefen();
    };
    fenster.addEventListener('focus', beiFokus);
    fenster.document?.addEventListener('visibilitychange', beiFokus);
    this.abbauen.push(() => {
      fenster.removeEventListener('focus', beiFokus);
      fenster.document?.removeEventListener('visibilitychange', beiFokus);
    });
  }

  /** Prüft die zuletzt gelesenen Dateien. */
  async dateienPruefen(): Promise<void> {
    if (this.beschaeftigt > 0) return;
    await this.nachUmbau;
    const aenderungen: Aenderung[] = [];
    for (const pfad of [...this.beobachtet]) {
      const jetzt = await this.quelle.fassungVon(pfad);
      if (this.beschaeftigt > 0) return;
      const vorher = this.bekannt.get(pfad);
      if (!jetzt) {
        if (vorher) aenderungen.push({ art: 'entfernt', pfad });
        this.bekannt.delete(pfad);
        this.beobachtet.splice(this.beobachtet.indexOf(pfad), 1);
      } else if (!vorher) {
        aenderungen.push({ art: 'neu', pfad });
        this.bekannt.set(pfad, jetzt);
      } else if (!gleicheFassung(vorher, jetzt)) {
        aenderungen.push({ art: 'geaendert', pfad });
        this.bekannt.set(pfad, jetzt);
      }
    }
    this.melden(aenderungen);
  }

  /** Vergleicht den ganzen Baum mit dem letzten Stand. */
  async baumPruefen(): Promise<void> {
    if (this.beschaeftigt > 0) return;
    await this.nachUmbau;
    const neu = await this.quelle.schnappschuss();
    if (this.beschaeftigt > 0) return;
    const aenderungen: Aenderung[] = [];
    for (const [pfad, fassung] of neu) {
      const vorher = this.bekannt.get(pfad);
      if (!vorher) aenderungen.push({ art: 'neu', pfad });
      else if (!gleicheFassung(vorher, fassung)) aenderungen.push({ art: 'geaendert', pfad });
    }
    for (const [pfad, fassung] of this.bekannt) {
      if (neu.has(pfad)) continue;
      // Verborgene Dateien stehen nie im Schnappschuss; sie prüft nur die Abfrage gelesener Dateien.
      if (this.quelle.istVerborgen(pfad)) neu.set(pfad, fassung);
      else aenderungen.push({ art: 'entfernt', pfad });
    }
    this.bekannt = neu;
    this.melden(aenderungen);
  }

  private melden(aenderungen: Aenderung[]): void {
    if (aenderungen.length === 0) return;
    for (const r of this.rueckrufe) r(aenderungen);
  }
}
