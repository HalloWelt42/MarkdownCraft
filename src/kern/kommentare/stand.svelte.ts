/**
 * Kommentare der offenen Seite: Laden, Zeigen und Ändern über die Begleitdatei (`ablage/begleitdateien.ts`).
 *
 * - Jede Änderung gilt sofort in der Anzeige und geht dann der Reihe nach in die Datei: frisch lesen, nur diese Änderung
 *   anwenden (`aenderungen.ts`), mit Fassung und Grundlage schreiben, bei einer Änderung dazwischen noch einmal. So
 *   kommen Kommentare zweier Geräte über die Kennungen zusammen, statt einander zu überschreiben.
 * - Ohne Netz wie Textseiten: Was das Gerät schon gelesen hat, zeigt es, und Änderungen warten im Ausgang der Ablage.
 *   Hat das Gerät die Datei noch nie gelesen, schreibt es auf der leeren Datei als Grundlage; der Sync-Dienst führt
 *   später mit dem zusammen, was dort schon steht.
 * - Neu gelesen wird beim Öffnen, wenn ein anderes Gerät die Datei ändert (`neuLaden` aus der Hülle) und auf Wunsch.
 * - Eine Datei, die sich nicht lesen lässt oder die eine neuere Version geschrieben hat, ändert MarkdownCraft nie.
 */
import { gut, schlecht, type AblageFehler, type Arbeitsbereich, type Ergebnis, type Fassung, type RelPfad } from '../../ablage/schnittstelle';
import { KEINE_VERBINDUNG } from '../../ablage/zentral-dienst';
import { begleitPfad } from '../../ablage/begleitdateien';
import { aenderungAnwenden, type KommentarAenderung } from './aenderungen';
import { kommentareLesen, kommentareText, LEERE_KOMMENTARE, LEERER_TEXT, mitKommentaren, type KommentarDatei } from './format';
import { faedenBilden, neueKommentarKennung, zeitpunkt, type Faden, type Kommentar, type KommentarAnker } from './modell';

/**
 * - `aus`: keine Seite, an der Kommentare gehen;
 * - `laedt`: die Datei wird gelesen;
 * - `bereit`: Kommentare stehen da (auch ohne Datei: keine Kommentare);
 * - `ohneNetz`: ohne Netz und noch nie gelesen; neue Kommentare gehen, die vorhandenen kommen mit dem Netz;
 * - `unlesbar`: die Datei lässt sich nicht lesen; MarkdownCraft ändert sie nicht;
 * - `fehler`: Lesen ging nicht (`fehler` sagt, warum).
 */
export type KommentarLage = 'aus' | 'laedt' | 'bereit' | 'ohneNetz' | 'unlesbar' | 'fehler';

export interface KommentarStandOptionen {
  /** Autor neuer Kommentare und Erledigt-Vermerke (Gerätename oder Konto). */
  autor: () => string;
  uhr?: () => number;
}

/** So oft liest und schreibt eine Änderung neu, wenn die Datei sich dazwischen geändert hat. */
const VERSUCHE = 4;

export class KommentarStand {
  lage = $state<KommentarLage>('aus');
  /** Eine neuere Version hat die Datei geschrieben: zeigen, nicht ändern. */
  nurLesen = $state(false);
  fehler = $state<string | null>(null);
  kommentare = $state.raw<readonly Kommentar[]>([]);
  readonly faeden: Faden[] = $derived(faedenBilden(this.kommentare));
  /** Anzahl offener (nicht erledigter) Fäden. */
  readonly offen: number = $derived(this.faeden.filter((f) => !f.wurzel?.erledigt).length);

  private bereich: Arbeitsbereich | null = null;
  private seite: RelPfad | null = null;
  /** Stand der Datei, wie zuletzt gelesen oder geschrieben. */
  private datei: KommentarDatei = LEERE_KOMMENTARE;
  /** Änderungen, die noch nicht in der Datei stehen, in ihrer Reihenfolge. */
  private ausstehend: KommentarAenderung[][] = [];
  private kette: Promise<unknown> = Promise.resolve();
  /** Zählt Öffnen und Laden; eine spätere Antwort ersetzt keine neuere. */
  private generation = 0;

  constructor(private readonly o: KommentarStandOptionen) {}

  /** Seite, deren Kommentare gelten; null schließt. Dieselbe Seite noch einmal lädt nicht neu. */
  oeffnen(bereich: Arbeitsbereich | null, seite: RelPfad | null): void {
    if (bereich === this.bereich && seite === this.seite) return;
    this.bereich = bereich;
    this.seite = seite;
    this.datei = LEERE_KOMMENTARE;
    this.ausstehend = [];
    this.kommentare = [];
    this.nurLesen = false;
    this.fehler = null;
    this.generation++;
    if (!bereich || !seite) {
      this.lage = 'aus';
      return;
    }
    this.lage = 'laedt';
    void this.neuLaden();
  }

  /** Pfad der Begleitdatei der offenen Seite. */
  get dateiPfad(): RelPfad | null {
    return this.seite ? begleitPfad('kommentare', this.seite) : null;
  }

  /** Lassen sich Kommentare gerade ändern (anlegen, antworten, bearbeiten, erledigen, löschen)? */
  get aenderbar(): boolean {
    return (this.lage === 'bereit' || this.lage === 'ohneNetz') && !this.nurLesen;
  }

  /** Liest die Datei neu; ausstehende Änderungen gelten weiter obenauf. */
  async neuLaden(): Promise<void> {
    const bereich = this.bereich;
    const pfad = this.dateiPfad;
    if (!bereich || !pfad) return;
    const generation = ++this.generation;
    const r = await bereich.leseText(pfad);
    if (generation !== this.generation) return;
    if (r.ok) return this.gelesen(r.wert.text);
    if (r.fehler.art === 'nicht_gefunden') return this.gelesen(LEERER_TEXT);
    if (ohneNetz(r.fehler) && this.lage !== 'bereit') {
      this.lage = 'ohneNetz';
      this.zeigen();
      return;
    }
    if (this.lage !== 'bereit') {
      this.lage = 'fehler';
      this.fehler = r.fehler.art;
    }
  }

  private gelesen(text: string): void {
    const g = kommentareLesen(text);
    if (g.art === 'unlesbar') {
      this.lage = 'unlesbar';
      this.datei = LEERE_KOMMENTARE;
      this.kommentare = [];
      return;
    }
    this.datei = g.datei;
    this.nurLesen = g.nurLesen;
    this.lage = 'bereit';
    this.fehler = null;
    this.zeigen();
  }

  /** Anzeige: Stand der Datei mit den ausstehenden Änderungen obenauf. */
  private zeigen(): void {
    this.kommentare = this.ausstehend.flat().reduce(aenderungAnwenden, this.datei.kommentare);
  }

  // ---------- Ändern ----------

  /** Neuer Faden an einer Stelle; liefert seine Kennung. */
  anlegen(anker: KommentarAnker, text: string): Promise<Ergebnis<string>> {
    const k: Kommentar = { id: neueKommentarKennung(), anker, autor: this.o.autor(), erstellt: this.jetzt(), text };
    return this.mitKennung(k.id, [{ art: 'neu', kommentar: k }]);
  }

  antworten(zu: string, text: string): Promise<Ergebnis<string>> {
    const k: Kommentar = { id: neueKommentarKennung(), zu, autor: this.o.autor(), erstellt: this.jetzt(), text };
    return this.mitKennung(k.id, [{ art: 'neu', kommentar: k }]);
  }

  bearbeiten(id: string, text: string): Promise<Ergebnis<void>> {
    const vorher = this.kommentar(id);
    if (!vorher) return Promise.resolve(schlecht('nicht_gefunden', id));
    if (vorher.text === text) return Promise.resolve(gut(undefined));
    return this.aendern([{ art: 'text', id, text, geaendert: this.jetzt(), vorher }]);
  }

  erledigen(id: string, erledigt: boolean): Promise<Ergebnis<void>> {
    const vorher = this.kommentar(id);
    if (!vorher) return Promise.resolve(schlecht('nicht_gefunden', id));
    const wert = erledigt ? { von: this.o.autor(), am: this.jetzt() } : null;
    return this.aendern([{ art: 'erledigt', id, erledigt: wert, vorher }]);
  }

  /**
   * Was Löschen von `id` wegnimmt, so wie es gerade dasteht: der Kommentar, beim ersten eines Fadens auch alle Antworten.
   * Die Rückfrage zeigt genau diese, und `loeschen` nimmt genau diese.
   */
  loeschFolgen(id: string): Kommentar[] {
    const k = this.kommentar(id);
    if (!k) return [];
    return k.zu ? [k] : [k, ...this.kommentare.filter((x) => x.zu === id)];
  }

  /** Löscht genau diese Kommentare (aus `loeschFolgen`); was ein anderes Gerät inzwischen dazuschrieb, bleibt. */
  loeschen(ids: readonly string[]): Promise<Ergebnis<void>> {
    if (ids.length === 0) return Promise.resolve(gut(undefined));
    return this.aendern([{ art: 'loeschen', ids: [...ids] }]);
  }

  /** Neue Stellen für Fäden, deren Text sich geändert hat (nach dem Speichern der Seite); alle in einem Schreiben. */
  ankerSetzen(neu: readonly { id: string; anker: KommentarAnker }[]): Promise<Ergebnis<void>> {
    if (neu.length === 0) return Promise.resolve(gut(undefined));
    return this.aendern(neu.map((n) => ({ art: 'anker', id: n.id, anker: n.anker })));
  }

  kommentar(id: string): Kommentar | undefined {
    return this.kommentare.find((k) => k.id === id);
  }

  /** Wartet, bis alle Änderungen in der Datei stehen (für Tests und vor dem Schließen). */
  async fertig(): Promise<void> {
    await this.kette;
  }

  private async mitKennung(id: string, a: KommentarAenderung[]): Promise<Ergebnis<string>> {
    const r = await this.aendern(a);
    return r.ok ? gut(id) : r;
  }

  /** Zeigt die Änderung sofort und schreibt sie der Reihe nach in die Datei. */
  private aendern(a: KommentarAenderung[]): Promise<Ergebnis<void>> {
    const bereich = this.bereich;
    const pfad = this.dateiPfad;
    if (!bereich || !pfad || !this.aenderbar) return Promise.resolve(schlecht('keine_berechtigung', pfad ?? undefined));
    const generation = this.generation;
    this.ausstehend.push(a);
    this.zeigen();
    const lauf = this.kette.then(() => this.schreiben(bereich, pfad, a));
    this.kette = lauf.catch(() => undefined);
    return lauf.then(
      (r) => {
        if (generation !== this.generation) return r;
        this.ausstehend = this.ausstehend.filter((x) => x !== a);
        this.zeigen();
        if (!r.ok) void this.neuLaden();
        return r;
      },
      (fehler: unknown) => {
        if (generation === this.generation) {
          this.ausstehend = this.ausstehend.filter((x) => x !== a);
          void this.neuLaden();
        }
        return schlecht('unbekannt', pfad, String(fehler));
      },
    );
  }

  private async schreiben(bereich: Arbeitsbereich, pfad: RelPfad, a: KommentarAenderung[]): Promise<Ergebnis<void>> {
    for (let versuch = 0; versuch < VERSUCHE; versuch++) {
      const frisch = await this.frischLesen(bereich, pfad);
      if (!frisch.ok) return frisch;
      const { datei, vorher } = frisch.wert;
      const neu = mitKommentaren(datei, a.reduce(aenderungAnwenden, datei.kommentare));
      const text = kommentareText(neu);
      if (vorher && text === vorher.text) {
        this.stand(pfad, datei);
        return gut(undefined);
      }
      const w = await bereich.schreibeText(
        pfad,
        text,
        vorher ? { erwartet: vorher.fassung, basisText: vorher.text } : { neu: true, basisText: LEERER_TEXT },
      );
      if (w.ok) {
        const geschrieben = kommentareLesen(w.wert.text ?? text);
        this.stand(pfad, geschrieben.art === 'gelesen' ? geschrieben.datei : neu);
        return gut(undefined);
      }
      if (w.fehler.art !== 'konflikt' && w.fehler.art !== 'existiert_schon') return w;
    }
    return schlecht('konflikt', pfad);
  }

  /** Liest die Datei für eine Änderung: ihr Stand und, wenn es sie gibt, Text und Fassung. */
  private async frischLesen(
    bereich: Arbeitsbereich,
    pfad: RelPfad,
  ): Promise<Ergebnis<{ datei: KommentarDatei; vorher: { text: string; fassung: Fassung } | null }>> {
    const r = await bereich.leseText(pfad);
    let vorher: { text: string; fassung: Fassung } | null = null;
    if (r.ok) vorher = r.wert;
    else if (r.fehler.art !== 'nicht_gefunden' && !ohneNetz(r.fehler)) return r;
    const g = kommentareLesen(vorher?.text ?? LEERER_TEXT);
    if (g.art === 'unlesbar' || g.nurLesen) return schlecht('keine_berechtigung', pfad);
    return gut({ datei: g.datei, vorher });
  }

  /** Neuer Stand der Datei, wenn die Seite noch dieselbe ist. */
  private stand(pfad: RelPfad, datei: KommentarDatei): void {
    if (pfad !== this.dateiPfad) return;
    this.datei = datei;
    if (this.lage === 'ohneNetz' || this.lage === 'fehler') this.lage = 'bereit';
  }

  private jetzt(): string {
    return zeitpunkt(this.o.uhr?.() ?? Date.now());
  }
}

/** Ohne Netz und noch nie gelesen (Ablage "zentral"). */
function ohneNetz(f: AblageFehler): boolean {
  return f.art === 'abgebrochen' && f.ursache === KEINE_VERBINDUNG;
}
