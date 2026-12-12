/**
 * Bindung der Schreibfläche an das offene Dokument: Text, der von außen kommt, setzt das Blatt, und der
 * Verlauf führt seine Speichermarke. Den Text des Blatts holt der Kern über `reinTextAnmelden` (Schreibseite)
 * bei `text`.
 *
 * Zu jedem Text, den der Kern holt, merkt sich die Bindung die Stelle im Verlauf, an der das Blatt so dastand. Meldet
 * der Kern, dass genau dieser Text gespeichert ist, kommt die Marke an diese Stelle, auch wenn während des Speicherns
 * weitergeschrieben oder zurückgenommen wurde. "Nicht speichern" meldet der Kern als eigenen Anlass, und der Verlauf
 * kehrt an die Marke zurück.
 */
import type { RelPfad } from '../../ablage/schnittstelle';
import { blattLesen, blattSchreiben, nurSymbolAnders } from '../../handschrift/format/svg';
import type { Stelle } from '../../handschrift/verlauf';
import type { EreignisBus, KernEreignisse } from '../../kern/ereignisse';
import type { DokumentDienst, NeuGeladenAnlass } from '../../kern/vertrag';
import type { Schreibflaeche } from './flaeche';

/** Was die Bindung vom offenen Dokument braucht. */
export type GebundenesDokument = Pick<DokumentDienst, 'zustand' | 'beiNeuGeladen'>;

/**
 * So viele zuletzt geholte Texte behält die Bindung mit ihrer Stelle. Zwischen Holen und Speichern holt sonst kaum
 * jemand den Text; mehr hielte bei großen Blättern nur weitere lange Texte im Speicher.
 */
const GEHOLT_MERKEN = 2;

export class Dokumentbindung {
  /** Das Blatt, wie es geladen oder von außen gesetzt wurde, als Text: Nur was davon abweicht, ist eine eigene Änderung. */
  geladenAls: string;
  /** Zuletzt geholte Texte des Blatts mit der Stelle im Verlauf, an der das Blatt so dastand (älteste zuerst). */
  private readonly geholt = new Map<string, Stelle>();
  private readonly abmeldungen: (() => void)[];

  constructor(
    private readonly flaeche: Schreibflaeche,
    private readonly dokument: GebundenesDokument,
    bus: EreignisBus<KernEreignisse>,
  ) {
    this.geladenAls = blattSchreiben(flaeche.blatt);
    this.abmeldungen = [
      dokument.beiNeuGeladen((text, anlass) => this.vonAussen(text, anlass)),
      bus.an('gespeichert', ({ pfad, text }) => this.gespeichert(pfad, text)),
    ];
  }

  /** Das Blatt als Text für den Kern (Speichern, Vergleich); die Stelle im Verlauf dazu bleibt gemerkt. */
  text(): string {
    const text = blattSchreiben(this.flaeche.blatt);
    this.geholt.delete(text);
    this.geholt.set(text, this.flaeche.verlauf.stelle());
    for (const alt of this.geholt.keys()) {
      if (this.geholt.size <= GEHOLT_MERKEN) break;
      this.geholt.delete(alt);
    }
    return text;
  }

  /**
   * Text für das Blatt von außen (neu geladen, verworfen, oder ein eigener Eingriff wie das Symbol). Weicht ein Stand
   * von außen nur im Symbol ab, ändert sich nur das: Der Verlauf bleibt, und ein eigener, noch nicht
   * gespeicherter Stand zählt weiter. Nach "Nicht speichern" gilt immer das ganze gespeicherte Blatt.
   */
  vonAussen(text: string, anlass: NeuGeladenAnlass = 'aussen'): void {
    const r = blattLesen(text);
    if (!r.ok) return;
    if (anlass === 'aussen' && nurSymbolAnders(this.flaeche.blatt, r.blatt)) {
      this.flaeche.symbolSetzen(r.blatt.symbol);
      return;
    }
    this.geladenAls = blattSchreiben(r.blatt);
    this.flaeche.blattSetzen(r.blatt, anlass);
  }

  abmelden(): void {
    for (const ab of this.abmeldungen) ab();
  }

  /**
   * Gespeichert: Hat der Kern genau diesen Text geholt, kommt die Speichermarke an die Stelle von damals. Sonst (der
   * Dienst hat beim Speichern zusammengeführt) nur, wenn das Blatt jetzt so in der Datei steht: Das Dokument gilt als
   * gespeichert, und gespeichert wurde sein Text.
   */
  private gespeichert(pfad: RelPfad, text: string): void {
    const doc = this.dokument.zustand.aktuell;
    if (doc?.pfad !== pfad) return;
    const stelle = this.geholt.get(text);
    if (stelle) this.flaeche.verlauf.speichermarkeSetzen(stelle);
    else if (doc.zustand === 'gespeichert' && doc.text === text) this.flaeche.verlauf.speichermarkeSetzen();
  }
}
