/**
 * Zustand des Schreibfelds: Was mit dem Stift geschrieben wird, sammelt sich in Abschnitten. Nach einer
 * Schreibpause (oder auf Knopfdruck) geht ein Abschnitt an die Erkennung; der erkannte Text steht dann als Vorschau
 * an der Stelle der Striche und lässt sich mit Gesten korrigieren. In den Text der Seite kommt er, sobald weiter
 * geschrieben, "Übernehmen" gedrückt oder ein Absatz gesetzt wird, immer in der Reihenfolge des Schreibens. Ist das
 * Feld voll und geht das Schreiben in der letzten Zeile weiter, wandert nur die oberste Zeile in den Text, sobald sie
 * erkannt ist; alles davor rückt eine Zeile hoch (`zeilen.ts`).
 *
 * Ohne Netz oder Dienst bleibt ein Abschnitt mit seinen Strichen stehen und geht erneut raus, sobald es wieder geht.
 * Striche werden nach dem Übernehmen verworfen. Alle Listen sind unveränderlich; Rückgängig stellt einen früheren
 * Stand her, nie einen Abschnitt, der schon im Text steht. Kennt kein DOM: Erkennen, Einfügen, Sichern und Uhr kommen
 * von außen.
 *
 * Gehört zu genau einer Seite: Jede Änderung geht an `sichern` (die Ablage je Seite), `leeren` und `wiederherstellen`
 * wechseln die Seite. Was wiederhergestellt wird, steht als Vorschau da und geht erst in den Text, wenn weiter
 * geschrieben oder übernommen wird (die Schreibmarke steht dann womöglich anderswo als beim Schreiben).
 */
import { gesteErkennen, kastenAus, type Geste, type ZielWort } from '../korrektur/gesten';
import { neueKennung, rahmenVon, type Strich } from '../modell';
import { SCHREIBFELD, type Erkennerwahl } from './vorgaben';
import { feldVoll, nachOben, neueZeile, obersteZeile, ruecksprung, zeileBei } from './zeilen';
import {
  abschnittText, ersetzen, ohne, trennen, verbinden, vorschauAus, waehlen, type Erkannt, type Rahmen, type VorschauWort,
} from './woerter';

export type AbschnittStand = 'offen' | 'wartet' | 'erkennt' | 'erkannt' | 'fehler';

/** Ein Strich des Felds: der Strich des Stift-Kerns (modell.ts), Koordinaten in CSS-Pixeln des Felds. */
export type FeldStrich = Strich;

/** Ziel einer Korrektur: ein Wort, das über seiner Vorschau neu geschrieben wird. */
export interface Korrekturziel {
  abschnitt: string;
  wort: string;
}

export interface Abschnitt {
  id: string;
  art: 'schrift' | 'absatz';
  striche: readonly FeldStrich[];
  stand: AbschnittStand;
  woerter: readonly VorschauWort[];
  meldung: string | null;
  ziel: Korrekturziel | null;
  /** Soll in den Text, sobald er erkannt ist. */
  uebernehmen: boolean;
  /** Steigt mit jedem neuen Strich; eine Antwort zu einem älteren Stand gilt nicht. */
  fassung: number;
  /**
   * Begonnen im vollen Feld in der letzten Zeile: Sobald die oberste Zeile davor erkannt ist, geht sie in den Text und
   * alles davor rückt eine Zeile hoch; dieser Abschnitt bleibt stehen. Höchstens einer wartet so.
   */
  nachruecken?: boolean;
  /**
   * Beginnt in einer neuen Zeile nach dem zuvor Geschriebenen, nach der Lage der Striche beim Schreiben (`neueZeile` in
   * `zeilen.ts`): Das Wort davor stand am Zeilenende, ein Trennstrich daran fällt beim Einfügen weg. Fehlt
   * (ältere Stände der Ablage): mitten in der Zeile.
   */
  neueZeile?: boolean;
  /**
   * Mit "Übernehmen" abgeschlossen: Was danach geschrieben wird, beginnt nie in einer neuen Zeile nach ihm,
   * ein Strich am Ende bleibt also stehen ("Deutsch-französische").
   */
  abgeschlossen?: boolean;
}

export interface Auswahl {
  abschnitt: string;
  woerter: readonly string[];
}

/** Fehler der Erkennung: `vorlaeufig` heißt später erneut senden (ohne Netz, Dienst nicht bereit). */
export class ErkennenFehler extends Error {
  constructor(
    meldung: string,
    readonly vorlaeufig: boolean,
  ) {
    super(meldung);
  }
}

export interface FeldDienste {
  /** `signal` bricht ab, wenn das Feld die Seite wechselt; die Antwort gilt dann nicht mehr. */
  erkennen(striche: readonly FeldStrich[], erkenner: Erkennerwahl, signal: AbortSignal): Promise<Erkannt>;
  /**
   * Fügt Text an der Schreibmarke ein, angeschlossen an den Text davor wie `anSchreibmarke` (Leerzeichen, ein Wort über
   * die Abschnittsgrenze); false, wenn gerade kein Editor bereitsteht (dann wartet der Text). `neueZeile`: Der Text
   * beginnt im Feld in einer neuen Zeile nach dem, was zuletzt aus dem Feld in den Text ging.
   */
  einfuegen(text: string, neueZeile: boolean): boolean;
  /** Neuer Absatz an der Schreibmarke; false wie oben. */
  absatz(): boolean;
  pauseMs(): number;
  erkenner(): Erkennerwahl;
  /** Uhr für Pause und Wiederholung; ohne Angabe setTimeout. */
  planen?(f: () => void, ms: number): () => void;
  /** Jeder neue Stand des Felds, zum dauerhaften Sichern je Seite (nicht bei `leeren` und dem Laden selbst). */
  sichern?(abschnitte: readonly Abschnitt[]): void;
}


function strichRahmen(s: FeldStrich): Rahmen {
  return kastenAus(rahmenVon(s));
}

function schneidet(a: Rahmen, b: Rahmen, rand = 0): boolean {
  return a.x - rand < b.x + b.breite && a.x + a.breite + rand > b.x && a.y - rand < b.y + b.hoehe && a.y + a.hoehe + rand > b.y;
}

function planenMitUhr(f: () => void, ms: number): () => void {
  const uhr = setTimeout(f, ms);
  return () => clearTimeout(uhr);
}

export class Schreibfeld {
  #abschnitte = $state.raw<readonly Abschnitt[]>([]);
  auswahl = $state.raw<Auswahl | null>(null);
  meldung = $state<string | null>(null);
  private schritte: (readonly Abschnitt[])[] = [];
  private pauseAbbrechen: (() => void) | null = null;
  private wiederholenAbbrechen: (() => void) | null = null;
  private meldungAbbrechen: (() => void) | null = null;
  private laufend: { id: string; fassung: number; abbruch: AbortController } | null = null;
  /** Steigt mit jedem Seitenwechsel; eine Antwort aus einer früheren Runde gehört zu einer anderen Seite. */
  private runde = 0;
  /**
   * Striche dessen, was zuletzt in den Text ging; danach beginnt ein neuer Abschnitt in einem leeren Feld.
   * Keine nach "Übernehmen".
   */
  private zuletzt: readonly FeldStrich[] = [];

  /** Schreibzeilen, die das Feld gerade zeigt (setzt die Ansicht; hoch zwei, quer eine). */
  zeilen: number = SCHREIBFELD.zeilenHoechstens;

  constructor(private readonly d: FeldDienste) {}

  /** Abschnitte in Schreibreihenfolge; jeder neue Stand geht an `sichern`. */
  get abschnitte(): readonly Abschnitt[] {
    return this.#abschnitte;
  }

  private set abschnitte(neu: readonly Abschnitt[]) {
    this.#abschnitte = neu;
    this.d.sichern?.(neu);
  }

  // ---- Lesen ----

  get leer(): boolean {
    return this.abschnitte.length === 0;
  }

  get kannRueckgaengig(): boolean {
    return this.schritte.length > 0;
  }

  /** Erkennt gerade, wartet auf Netz oder Dienst, oder ist alles still? */
  get lage(): 'still' | 'schreibt' | 'erkennt' | 'wartet' | 'vorschau' {
    if (this.abschnitte.some((a) => a.stand === 'erkennt')) return 'erkennt';
    if (this.abschnitte.some((a) => a.stand === 'wartet')) return 'wartet';
    if (this.abschnitte.some((a) => a.stand === 'offen')) return 'schreibt';
    if (this.abschnitte.some((a) => a.stand === 'erkannt' && a.art === 'schrift')) return 'vorschau';
    return 'still';
  }

  /** Wörter der Vorschau in Lesereihenfolge; ein Wort, das gerade neu geschrieben wird, fehlt. */
  sichtbareWoerter(): ZielWort[] {
    const verdeckt = new Set(this.abschnitte.filter((a) => a.ziel).map((a) => a.ziel?.wort));
    return this.abschnitte
      .filter((a) => a.stand === 'erkannt' && a.art === 'schrift')
      .flatMap((a) => a.woerter.filter((w) => !verdeckt.has(w.id)).map((w) => ({ id: w.id, rahmen: w.rahmen, zeile: w.zeile, gruppe: a.id })));
  }

  wort(abschnitt: string, id: string): VorschauWort | undefined {
    return this.abschnitte.find((a) => a.id === abschnitt)?.woerter.find((w) => w.id === id);
  }

  /** Das Wort, das gerade neu geschrieben wird (es erscheint blass unter den neuen Strichen). */
  istVerdeckt(id: string): boolean {
    return this.abschnitte.some((a) => a.ziel?.wort === id);
  }

  // ---- Schreiben ----

  /** Ein Strich ist fertig: Geste über der Vorschau oder Schrift. */
  strich(strich: FeldStrich): Geste {
    if (strich.punkte.length === 0) return { art: 'schreiben' };
    const korrektur = this.offeneKorrekturFuer(strich);
    if (korrektur) {
      this.strichAnhaengen(korrektur.id, strich);
      return { art: 'ueberschreiben', wort: korrektur.ziel?.wort ?? '' };
    }
    const geste = gesteErkennen(strich.punkte, strich.punkte.at(-1)?.t ?? 0, this.sichtbareWoerter());
    const abschnittVon = (wort: string) => this.sichtbareWoerter().find((w) => w.id === wort)?.gruppe ?? '';
    switch (geste.art) {
      case 'schreiben':
        this.schreiben(strich);
        break;
      case 'ueberschreiben': {
        this.merken();
        const neu = this.neuerAbschnitt({ ziel: { abschnitt: abschnittVon(geste.wort), wort: geste.wort }, striche: [strich] });
        this.abschnitte = [...this.abschnitte, neu];
        this.auswahl = null;
        this.pauseNeu();
        break;
      }
      case 'tippen':
        this.auswahl = { abschnitt: abschnittVon(geste.wort), woerter: [geste.wort] };
        break;
      case 'auswaehlen':
        this.auswahl = { abschnitt: abschnittVon(geste.woerter[0]), woerter: geste.woerter.filter((w) => abschnittVon(w) === abschnittVon(geste.woerter[0])) };
        break;
      case 'loeschen':
        this.woerterLoeschen(geste.woerter);
        break;
      case 'trennen':
        this.woerterAendern(abschnittVon(geste.wort), (w) => trennen(w, geste.wort, geste.anteil));
        break;
      case 'verbinden':
        this.woerterAendern(abschnittVon(geste.links), (w) => verbinden(w, geste.links, geste.rechts));
        break;
    }
    return geste;
  }

  /**
   * Neue Schrift: an den offenen Abschnitt, sonst ein neuer; was davor stand, geht dann in den Text. Im vollen Feld in
   * der letzten Zeile geht nur die oberste Zeile in den Text, und alles davor rückt hoch (`nachruecken`). Springt der
   * Stift in seiner Zeile weit nach links zurück (`ruecksprung`), ist der offene Abschnitt fertig und geht an die
   * Erkennung; der Strich beginnt einen neuen, so kommt der Text in der Reihenfolge des Schreibens. Ein neuer Abschnitt
   * merkt sich, ob er in einer neuen Zeile beginnt (`neueZeile`), gemessen an den Strichen davor in ihrer jetzigen Lage;
   * nach "Übernehmen" nie.
   */
  private schreiben(strich: FeldStrich): void {
    this.merken();
    this.auswahl = null;
    const offen = this.abschnitte.find((a) => a.stand === 'offen' && !a.ziel && a.art === 'schrift');
    if (offen && !ruecksprung(offen, strich, this.zeilen)) {
      this.strichAnhaengen(offen.id, strich, false);
      return;
    }
    const bisher = this.abschnitte.map((a): Abschnitt => (a === offen ? { ...a, stand: 'wartet' } : a));
    const neu = { striche: [strich], neueZeile: neueZeile(this.stricheDavor(bisher), strich, this.zeilen) };
    const letzteZeile = zeileBei(strich.punkte[0].y, this.zeilen) === this.zeilen - 1;
    if (letzteZeile && feldVoll(bisher, this.zeilen)) {
      const nachruecken = !bisher.some((a) => a.nachruecken);
      this.abschnitte = [...bisher, this.neuerAbschnitt({ ...neu, nachruecken })];
    } else {
      const davor = bisher.map((a) => (a.ziel ? a : { ...a, uebernehmen: true, nachruecken: false }));
      this.abschnitte = [...davor, this.neuerAbschnitt(neu)];
    }
    this.pauseNeu();
    this.uebertragen();
    // Erst nach dem Nachrücken senden: Die Antwort hätte sonst die Lage von vorher.
    if (offen) void this.senden();
  }

  /**
   * Striche des zuletzt Geschriebenen: der letzte Abschnitt im Feld, in einem leeren Feld das zuletzt in den Text
   * Gegangene. Keine nach "Übernehmen": Es schließt ab, der nächste Strich beginnt ein neues Wort.
   */
  private stricheDavor(abschnitte: readonly Abschnitt[]): readonly FeldStrich[] {
    const letzter = [...abschnitte].reverse().find((a) => !a.ziel);
    if (!letzter) return this.zuletzt;
    return letzter.abgeschlossen ? [] : letzter.striche;
  }

  /** Eine laufende Korrektur nimmt weitere Striche über ihrem Wort und ihren Strichen auf. */
  private offeneKorrekturFuer(strich: FeldStrich): Abschnitt | undefined {
    const rahmen = strichRahmen(strich);
    return this.abschnitte.find((a) => {
      if (!a.ziel || a.stand !== 'offen') return false;
      const wort = this.wort(a.ziel.abschnitt, a.ziel.wort);
      const flaechen = [...(wort ? [wort.rahmen] : []), ...a.striche.map(strichRahmen)];
      const rand = (wort?.rahmen.hoehe ?? 40) * 0.25;
      return flaechen.some((f) => schneidet(rahmen, f, rand));
    });
  }

  private strichAnhaengen(id: string, strich: FeldStrich, merken = true): void {
    if (merken) this.merken();
    this.abschnitte = this.abschnitte.map((a) => (a.id === id ? { ...a, striche: [...a.striche, strich], fassung: a.fassung + 1 } : a));
    this.pauseNeu();
  }

  private neuerAbschnitt(teil: Partial<Abschnitt>): Abschnitt {
    return { id: neueKennung('a'), art: 'schrift', striche: [], stand: 'offen', woerter: [], meldung: null, ziel: null, uebernehmen: false, fassung: 1, ...teil };
  }

  // ---- Korrigieren ----

  kandidatWaehlen(abschnitt: string, wort: string, text: string): void {
    this.woerterAendern(abschnitt, (w) => waehlen(w, wort, text));
    this.auswahl = null;
  }

  /** Löscht Wörter der Vorschau; ein Abschnitt ohne Wörter verschwindet mit seinen Strichen. */
  woerterLoeschen(ids: readonly string[]): void {
    this.merken();
    this.abschnitte = this.abschnitte
      .map((a) => (a.art === 'schrift' && a.stand === 'erkannt' ? { ...a, woerter: ohne(a.woerter, ids) } : a))
      .filter((a) => !(a.art === 'schrift' && a.stand === 'erkannt' && a.woerter.length === 0))
      .filter((a) => !(a.ziel && ids.includes(a.ziel.wort)));
    this.auswahl = null;
    this.uebertragen();
  }

  private woerterAendern(abschnitt: string, aendern: (w: readonly VorschauWort[]) => VorschauWort[]): void {
    this.merken();
    this.abschnitte = this.abschnitte.map((a) => (a.id === abschnitt ? { ...a, woerter: aendern(a.woerter) } : a));
    this.auswahl = null;
  }

  /** Tipp mit dem Finger: auf einem Wort öffnet er die Kandidaten, daneben schließt er sie. */
  tippen(x: number, y: number): void {
    const wort = this.sichtbareWoerter().find((w) => x >= w.rahmen.x && x <= w.rahmen.x + w.rahmen.breite && y >= w.rahmen.y && y <= w.rahmen.y + w.rahmen.hoehe);
    this.auswahl = wort ? { abschnitt: wort.gruppe, woerter: [wort.id] } : null;
  }

  auswahlAufheben(): void {
    this.auswahl = null;
  }

  // ---- Umsetzen und Übernehmen ----

  /** Offene Abschnitte jetzt an die Erkennung (Pause vorbei oder Knopf); nicht Lesbares wird noch einmal versucht. */
  umsetzen(): void {
    this.pauseAbbrechen?.();
    this.pauseAbbrechen = null;
    if (!this.abschnitte.some((a) => a.stand === 'offen' || a.stand === 'fehler')) return;
    this.abschnitte = this.abschnitte.map((a) => (a.stand === 'offen' || a.stand === 'fehler' ? { ...a, stand: 'wartet' } : a));
    void this.senden();
  }

  /** Alles in den Text, sobald es erkannt ist, und abschließen (Knopf "Übernehmen"). */
  uebernehmen(): void {
    this.abschnitte = this.abschnitte.map((a) => (a.ziel ? a : { ...a, uebernehmen: true, nachruecken: false, abgeschlossen: true }));
    this.auswahl = null;
    this.umsetzen();
    this.uebertragen();
  }

  /** Neuer Absatz nach allem, was geschrieben ist. */
  absatz(): void {
    this.merken();
    this.abschnitte = [...this.abschnitte, this.neuerAbschnitt({ art: 'absatz', stand: 'erkannt' })];
    this.uebernehmen();
  }

  /** Geht wieder, was vorhin ohne Netz oder Dienst wartete: jetzt senden. */
  erneutSenden(): void {
    this.wiederholenAbbrechen?.();
    this.wiederholenAbbrechen = null;
    void this.senden();
    this.uebertragen();
  }

  /**
   * Erkannte Abschnitte von vorn in den Text, solange sie übernommen werden sollen und nichts davor wartet. Abschnitte,
   * die der Dienst nicht lesen konnte, halten nichts auf; sie bleiben mit ihrer Meldung im Feld.
   */
  uebertragen(): void {
    for (;;) {
      const da = new Set(this.abschnitte.map((a) => a.id));
      if (this.abschnitte.some((a) => a.ziel && !da.has(a.ziel.abschnitt))) {
        this.abschnitte = this.abschnitte.filter((a) => !a.ziel || da.has(a.ziel.abschnitt));
      }
      if (this.nachruecken()) continue;
      const erster = this.abschnitte.find((a) => !a.ziel && a.stand !== 'fehler');
      if (!erster || !erster.uebernehmen || erster.stand !== 'erkannt') return;
      if (this.abschnitte.some((a) => a.ziel?.abschnitt === erster.id)) return;
      const gelungen = erster.art === 'absatz' ? this.d.absatz() : this.d.einfuegen(abschnittText(erster.woerter), !!erster.neueZeile);
      if (!gelungen) return;
      this.abschnitte = this.abschnitte.filter((a) => a.id !== erster.id);
      this.zuletzt = erster.abgeschlossen ? [] : erster.striche;
      // Was im Text steht, holt Rückgängig im Feld nie zurück (es käme sonst ein zweites Mal hinein); im Text nimmt es
      // das Rückgängig des Editors zurück.
      this.schritte = this.schritte.map((stand) => stand.filter((a) => a.id !== erster.id));
      if (this.auswahl?.abschnitt === erster.id) this.auswahl = null;
    }
  }

  /**
   * Wartet ein Abschnitt auf das Nachrücken und ist die oberste Zeile davor erkannt: Sie geht als ein Schritt an die
   * Schreibmarke (eigener Schritt für Rückgängig im Text), alles davor rückt hoch, auch in den Ständen von Rückgängig
   * im Feld (sonst käme die Zeile ein zweites Mal hinein). True, wenn sich etwas geändert hat.
   */
  private nachruecken(): boolean {
    const ausloeser = this.abschnitte.find((a) => a.nachruecken);
    if (!ausloeser) return false;
    const oben = obersteZeile(this.abschnitte, ausloeser.id, this.zeilen);
    if (oben.art === 'warten') return false;
    if (oben.art === 'wieBisher') {
      const grenze = this.abschnitte.indexOf(ausloeser);
      this.abschnitte = this.abschnitte.map((a, i) => (a === ausloeser ? { ...a, nachruecken: false } : i < grenze && !a.ziel ? { ...a, uebernehmen: true } : a));
      return true;
    }
    if (oben.text && !this.d.einfuegen(oben.text, oben.neueZeile)) return false;
    this.abschnitte = nachOben(this.abschnitte, ausloeser.id, this.zeilen);
    this.schritte = this.schritte.map((stand) => nachOben(stand, ausloeser.id, this.zeilen));
    this.auswahl = null;
    return true;
  }

  private async senden(): Promise<void> {
    if (this.laufend) return;
    const naechster = this.abschnitte.find((a) => a.stand === 'wartet');
    if (!naechster) return;
    const runde = this.runde;
    const abbruch = new AbortController();
    this.laufend = { id: naechster.id, fassung: naechster.fassung, abbruch };
    this.abschnitte = this.abschnitte.map((a) => (a.id === naechster.id ? { ...a, stand: 'erkennt', meldung: null } : a));
    let weiter = true;
    let erkannt: Erkannt | null = null;
    let fehler: unknown = null;
    try {
      erkannt = await this.d.erkennen(naechster.striche, this.d.erkenner(), abbruch.signal);
    } catch (f) {
      fehler = f;
    }
    // Inzwischen eine andere Seite: Diese Antwort gehört nicht in dieses Feld (die Seite sendet beim Öffnen erneut).
    if (runde !== this.runde) return;
    this.laufend = null;
    if (erkannt) {
      try {
        this.erkannt(naechster.id, naechster.fassung, erkannt);
      } catch (f) {
        // Antwort nicht zu gebrauchen: wie ein Fehler, die Striche bleiben und gehen erneut raus.
        erkannt = null;
        fehler = f;
      }
    }
    if (!erkannt) {
      const vorlaeufig = !(fehler instanceof ErkennenFehler) || fehler.vorlaeufig;
      const meldung = fehler instanceof Error ? fehler.message : String(fehler);
      this.abschnitte = this.abschnitte.map((a) =>
        a.id === naechster.id && a.stand === 'erkennt' ? { ...a, stand: vorlaeufig ? 'wartet' : 'fehler', meldung } : a,
      );
      this.melden(meldung);
      if (vorlaeufig) {
        weiter = false;
        this.wiederholenAbbrechen?.();
        this.wiederholenAbbrechen = (this.d.planen ?? planenMitUhr)(() => this.erneutSenden(), SCHREIBFELD.wiederholenMs);
      }
    }
    this.uebertragen();
    if (weiter) void this.senden();
  }

  private erkannt(id: string, fassung: number, erkannt: Erkannt): void {
    const abschnitt = this.abschnitte.find((a) => a.id === id);
    if (!abschnitt || abschnitt.fassung !== fassung || abschnitt.stand !== 'erkennt') return;
    const woerter = vorschauAus(erkannt);
    const ziel = abschnitt.ziel;
    if (ziel) {
      this.abschnitte = this.abschnitte
        .filter((a) => a.id !== id)
        .map((a) => (a.id === ziel.abschnitt ? { ...a, woerter: ersetzen(a.woerter, ziel.wort, woerter) } : a))
        .filter((a) => !(a.art === 'schrift' && a.stand === 'erkannt' && a.woerter.length === 0));
      return;
    }
    if (woerter.length === 0) {
      this.abschnitte = this.abschnitte.filter((a) => a.id !== id);
      this.melden('Hier war nichts zu lesen. Die Striche sind verworfen.');
      return;
    }
    this.abschnitte = this.abschnitte.map((a) => (a.id === id ? { ...a, stand: 'erkannt', woerter, meldung: null } : a));
    // Eine Meldung von vorhin (etwa ohne Netz) ist mit dieser Antwort erledigt.
    const hinweis = erkannt.hinweise?.find((h) => h.trim());
    if (hinweis) this.melden(hinweis);
    else this.meldung = null;
  }

  // ---- Rückgängig und Verwerfen ----

  rueckgaengig(): void {
    const frueher = this.schritte.pop();
    if (!frueher) return;
    // Was damals erkannt wurde, wird neu gesendet: die Antwort zu jenem Stand ist vergessen.
    this.abschnitte = frueher.map((a) => (a.stand === 'erkennt' ? { ...a, stand: 'wartet', fassung: a.fassung + 1 } : a));
    this.auswahl = null;
    if (this.abschnitte.some((a) => a.stand === 'offen')) this.pauseNeu();
    void this.senden();
  }

  /** Alles im Feld weg, was noch nicht im Text steht (Rückgängig holt es zurück). */
  verwerfen(): void {
    if (this.leer) return;
    this.merken();
    this.abschnitte = [];
    this.auswahl = null;
    this.pauseAbbrechen?.();
    this.pauseAbbrechen = null;
  }

  /**
   * Nichts davon geht von selbst in den Text: Die Schreibmarke steht womöglich nicht mehr, wo geschrieben wurde (die
   * Seite kam von außen neu). Weiterschreiben oder "Übernehmen" bringt es an die Schreibmarke.
   */
  zurueckhalten(meldung?: string): void {
    if (!this.abschnitte.some((a) => a.uebernehmen || a.nachruecken)) return;
    this.abschnitte = this.abschnitte.map((a) => (a.uebernehmen || a.nachruecken ? { ...a, uebernehmen: false, nachruecken: false } : a));
    if (meldung) this.melden(meldung);
  }

  /**
   * Seitenwechsel: Das Feld steht leer da und gehört zur nächsten Seite. Ein laufender Auftrag wird abgebrochen, Uhren
   * angehalten, Rückgängig vergessen. Was hier stand, liegt schon in der Ablage der alten Seite (`sichern`).
   */
  leeren(): void {
    this.runde += 1;
    this.laufend?.abbruch.abort();
    this.laufend = null;
    this.anhalten();
    this.schritte = [];
    this.#abschnitte = [];
    this.zuletzt = [];
    this.auswahl = null;
    this.meldung = null;
  }

  /**
   * Stand der Seite aus der Ablage, vor das, was seit dem Öffnen schon geschrieben wurde. Was gesendet war, geht erneut
   * raus; nichts davon geht von selbst in den Text (`zurueckhalten`).
   */
  wiederherstellen(geladen: readonly Abschnitt[]): void {
    if (!geladen.length) return;
    const da = new Set(this.abschnitte.map((a) => a.id));
    const alt = geladen
      .filter((a) => !da.has(a.id))
      .map((a): Abschnitt => (a.stand === 'offen' || a.stand === 'erkennt' ? { ...a, stand: 'wartet', fassung: a.fassung + 1, uebernehmen: false, nachruecken: false } : { ...a, uebernehmen: false, nachruecken: false }));
    if (!alt.length) return;
    this.abschnitte = [...alt, ...this.abschnitte];
    void this.senden();
  }

  /** Feld geschlossen: Uhren anhalten; was im Feld steht, bleibt für das nächste Öffnen. */
  anhalten(): void {
    this.pauseAbbrechen?.();
    this.pauseAbbrechen = null;
    this.wiederholenAbbrechen?.();
    this.wiederholenAbbrechen = null;
    this.meldungAbbrechen?.();
    this.meldungAbbrechen = null;
  }

  private merken(): void {
    this.schritte.push(this.abschnitte);
    if (this.schritte.length > SCHREIBFELD.schritteHoechstens) this.schritte.shift();
  }

  private pauseNeu(): void {
    this.pauseAbbrechen?.();
    this.pauseAbbrechen = (this.d.planen ?? planenMitUhr)(() => this.umsetzen(), this.d.pauseMs());
  }

  private melden(text: string): void {
    this.meldung = text;
    this.meldungAbbrechen?.();
    this.meldungAbbrechen = (this.d.planen ?? planenMitUhr)(() => (this.meldung = null), SCHREIBFELD.meldungMs);
  }
}
