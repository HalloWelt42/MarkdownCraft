/**
 * Bearbeitungsbereich eines Blocks mit Vorschau: Code-Editor, darunter die Hinweise der Prüfung (antippen springt
 * zur Stelle) und der Fuß mit "Code ordnen", "Rückgängig" und "Fertig".
 *
 * Ordnen ist ein ausdrücklicher Schritt: Beim Öffnen steht der Code genau so da, wie er in der Datei steht, und
 * bleibt so, solange niemand ihn ändert. Erst der Knopf ordnet, als eigener Schritt, den "Rückgängig" (oder
 * Cmd/Strg+Z) genau zurücknimmt.
 */
import type { Befund } from '../../integration/befund';
import { TEXTE_CODE_EDITOR as T } from '../../texte/code-editor';
import { element, textKnopf, verzoegert } from '../erweiterungen/bloecke/gemeinsam/dom';
import { BefundListe } from './befunde';
import { CodeEditor, type CodeSprache } from './editor';

export interface CodeBereichOptionen {
  text: string;
  sprache: CodeSprache;
  beschriftung: string;
  fertig: string;
  /** Pause nach dem Tippen bis zur Prüfung, so lang wie bis zur Vorschau. */
  pauseMs: number;
  beiAenderung: (text: string) => void;
  /** `zurueck`: mit der Tastatur beendet, die Schreibmarke geht zurück ins Dokument. */
  beiBeenden: (zurueck: boolean) => void;
}

export class CodeBereich {
  readonly dom: HTMLElement;
  readonly editor: CodeEditor;
  private readonly liste: BefundListe;
  private readonly ordnenKnopf: HTMLButtonElement | null = null;
  private readonly rueckKnopf: HTMLButtonElement | null = null;
  /** Text direkt nach dem Ordnen; solange er dasteht, nimmt "Rückgängig" das Ordnen zurück. */
  private nachOrdnen: string | null = null;
  private readonly spaeterPruefen: ReturnType<typeof verzoegert<[]>>;

  constructor(private readonly o: CodeBereichOptionen) {
    this.dom = element('div', 'kt-quelltext-bereich');
    const wirt = element('div', 'kt-code-editor');
    const fuss = element('div', 'kt-quelltext-fuss');
    if (o.sprache.ordnen) {
      this.ordnenKnopf = textKnopf(T.ordnen, () => this.ordnen());
      this.ordnenKnopf.classList.add('kt-code-ordnen');
      this.rueckKnopf = textKnopf(T.rueckgaengig, () => this.ordnenZuruecknehmen());
      this.rueckKnopf.classList.add('kt-code-zurueck');
      this.rueckKnopf.title = T.rueckgaengigTitel;
      this.rueckKnopf.hidden = true;
      fuss.append(this.ordnenKnopf, this.rueckKnopf);
    }
    const fertig = textKnopf(o.fertig, () => o.beiBeenden(false));
    fertig.classList.add('kt-code-fertig');
    fuss.append(fertig);
    this.spaeterPruefen = verzoegert(o.pauseMs, () => this.pruefen());
    this.editor = new CodeEditor({
      eltern: wirt,
      text: o.text,
      sprache: o.sprache,
      beschriftung: o.beschriftung,
      beiAenderung: (text) => {
        if (text !== this.nachOrdnen) this.nachOrdnen = null;
        this.rueckAktualisieren();
        this.spaeterPruefen();
        o.beiAenderung(text);
      },
      beiBeenden: () => o.beiBeenden(true),
    });
    this.liste = new BefundListe(this.editor);
    this.dom.append(wirt, this.liste.dom, fuss);
    this.pruefen();
  }

  text(): string {
    return this.editor.text();
  }

  fokus(): void {
    this.editor.fokus();
  }

  /** Befunde zu `text` markieren und auflisten; gilt nur, solange der Text noch derselbe ist. */
  befundeZeigen(text: string, befunde: readonly Befund[]): void {
    this.liste.zeigen(text, befunde);
  }

  private pruefen(): void {
    const text = this.text();
    if (this.o.sprache.pruefen) this.befundeZeigen(text, this.o.sprache.pruefen(text));
    this.knoepfeAktualisieren();
  }

  /** "Rückgängig" steht nur da, solange der geordnete Text unverändert dasteht. */
  private rueckAktualisieren(): void {
    if (this.rueckKnopf) this.rueckKnopf.hidden = this.nachOrdnen === null || this.nachOrdnen !== this.text();
  }

  /** "Code ordnen" ist gesperrt, wenn es nichts zu ordnen gibt oder Fehler im Weg sind (nach der Tipp-Pause). */
  private knoepfeAktualisieren(): void {
    this.rueckAktualisieren();
    const { ordnenKnopf } = this;
    const ordnen = this.o.sprache.ordnen;
    if (!ordnenKnopf || !ordnen) return;
    const text = this.text();
    const geordnet = ordnen(text);
    ordnenKnopf.disabled = geordnet === null || geordnet === text;
    ordnenKnopf.title = geordnet === null ? T.ordnenGesperrt : geordnet === text ? T.ordnenFertig : T.ordnenTitel;
  }

  private ordnen(): void {
    const geordnet = this.o.sprache.ordnen?.(this.text());
    if (geordnet == null || geordnet === this.text()) return;
    this.nachOrdnen = geordnet;
    this.editor.ersetzen(geordnet);
    this.knoepfeAktualisieren();
    this.editor.fokus();
  }

  private ordnenZuruecknehmen(): void {
    if (this.nachOrdnen === null || this.nachOrdnen !== this.text()) return;
    this.nachOrdnen = null;
    this.editor.rueckgaengig();
    this.knoepfeAktualisieren();
    this.editor.fokus();
  }

  zerstoeren(): void {
    this.spaeterPruefen.abbrechen();
    this.editor.zerstoeren();
  }
}
