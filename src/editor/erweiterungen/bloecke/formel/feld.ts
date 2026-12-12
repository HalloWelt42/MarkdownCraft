/**
 * Kleines schwebendes Feld zum Bearbeiten einer Formel mit Live-Vorschau, im Code-Editor: LaTeX in Farben,
 * Vorschläge hinter einem Backslash, der erste Fehler nach einer Tipp-Pause unterstrichen und darunter in Klartext
 * (ein halb getippter Befehl ist noch kein Fehler). Enter oder Escape
 * beenden, in abgesetzten Formeln beginnt Umschalt+Enter eine neue Zeile. Ein Knopf gibt die laufende Eingabe an die
 * Formel-Werkstatt weiter (große Überlagerung, `werkstatt.ts`).
 */
import { closeCompletion } from '@codemirror/autocomplete';
import { insertNewline } from '@codemirror/commands';
import { TEXTE_BLOECKE } from '../../../../texte/editor-bloecke';
import { TEXTE_WERKSTATT } from '../../../../texte/formel-werkstatt';
import { formelDarstellen } from '../../../../integration/formel/katex';
import { formelBefund } from '../../../../integration/formel/pruefen';
import { BefundListe } from '../../../code-editor/befunde';
import { CodeEditor } from '../../../code-editor/editor';
import { LATEX_SPRACHE } from '../../../code-editor/latex';
import { element, symbolKnopf, textKnopf, verzoegert } from '../gemeinsam/dom';
import { TIPP_PAUSE_MS } from '../gemeinsam/quelltext-ansicht';
import { schwebendZeigen } from '../gemeinsam/schwebend';

const T = TEXTE_BLOECKE.formel;

export interface FormelFeldOptionen {
  /** Die Formel im Dokument; Verwerfen kehrt zu ihr zurück. */
  latex: string;
  /** Text im Feld beim Öffnen, wenn er nicht die Formel ist (ein Entwurf nach dem Neuladen). */
  start?: string;
  abgesetzt: boolean;
  /** Läuft beim Schließen mit dem letzten Stand; `zurueck` = mit Tastatur beendet. */
  fertig(latex: string, zurueck: boolean): void;
  loeschen?: () => void;
  /** Weiter in der Formel-Werkstatt mit der laufenden Eingabe; das Feld schließt dann ohne `fertig`. */
  werkstatt?: (latex: string) => void;
  /** Signal der Knotenansicht: Bricht es ab, schließt das Feld ohne `fertig`, die Eingabe verfällt. */
  signal: AbortSignal;
}

export interface FormelFeldGriff {
  /** Schließt das Feld ohne `fertig` und reicht die laufende Eingabe an `werkstatt` weiter. */
  zurWerkstatt(): void;
  /** Schließt das Feld wie "Fertig" (etwa wenn die Formel gezogen wird und das Feld sonst über dem Ziel stünde). */
  schliessen(): void;
  /** Schließt das Feld und meldet `fertig` mit dem Stand vor dem Bearbeiten: Die Eingabe verfällt (Seite gelöscht). */
  verwerfen(): void;
  /** Der laufende Text im Feld, noch nicht übernommen. */
  text(): string;
}

export function formelFeldZeigen(anker: HTMLElement, optionen: FormelFeldOptionen): FormelFeldGriff {
  const start = optionen.start ?? optionen.latex;
  const huelle = element('div', 'kt-formel-feld');
  const wirt = element('div', 'kt-code-editor kt-formel-eingabe');
  const vorschau = element('div', 'kt-formel-vorschau');
  const fuss = element('div', 'kt-formel-fuss');
  const hinweis = element('span', 'kt-gedimmt kt-klein');
  hinweis.textContent = optionen.abgesetzt ? T.hinweisAbgesetzt : T.hinweis;
  fuss.append(hinweis);
  let zurueck = false;
  /** Gelöscht oder an die Werkstatt weitergereicht: kein `fertig` beim Schließen. */
  let weitergegeben = false;
  /** Verworfen: `fertig` mit dem Stand vor dem Bearbeiten. */
  let verworfen = false;
  let offen = true;
  let pruefAuftrag = 0;

  const mitTastaturBeenden = (): boolean => {
    zurueck = true;
    schwebend.schliessen();
    return true;
  };
  const editor = new CodeEditor({
    eltern: wirt,
    text: start,
    sprache: LATEX_SPRACHE,
    beschriftung: T.feld,
    platzhalter: T.platzhalter,
    form: 'feld',
    // Offene Vorschläge nehmen Enter zuerst (Wahl), sonst beendet Enter das Feld.
    tasten: [{ key: 'Enter', run: mitTastaturBeenden, shift: optionen.abgesetzt ? insertNewline : mitTastaturBeenden }],
    beiAenderung: () => {
      void vorschauZeichnen();
      spaeterPruefen();
    },
    beiBeenden: mitTastaturBeenden,
  });
  const befunde = new BefundListe(editor);

  if (optionen.loeschen) {
    fuss.append(symbolKnopf('fa-regular fa-trash-can', T.loeschen, () => {
      weitergegeben = true;
      schwebend.schliessen();
      optionen.loeschen?.();
    }));
  }
  const zurWerkstatt = () => {
    if (!optionen.werkstatt || weitergegeben) return;
    weitergegeben = true;
    const laufend = editor.text();
    schwebend.schliessen();
    optionen.werkstatt(laufend);
  };
  if (optionen.werkstatt) fuss.append(symbolKnopf('fa-solid fa-up-right-and-down-left-from-center', TEXTE_WERKSTATT.oeffnen, zurWerkstatt));
  fuss.append(textKnopf(T.fertig, () => schwebend.schliessen()));
  huelle.append(wirt, befunde.dom, vorschau, fuss);

  async function vorschauZeichnen(): Promise<void> {
    const ergebnis = await formelDarstellen(vorschau, editor.text(), optionen.abgesetzt);
    if (ergebnis === 'leer') vorschau.textContent = T.leer;
    else if (ergebnis === 'nicht-geladen') vorschau.textContent = T.ladeFehler;
  }

  /** Erster Fehler mit Stelle; gilt nur, solange der Text noch derselbe ist. */
  async function pruefen(): Promise<void> {
    const nummer = ++pruefAuftrag;
    const latex = editor.text();
    const befund = await formelBefund(latex, optionen.abgesetzt);
    if (offen && nummer === pruefAuftrag) befunde.zeigen(latex, befund ? [befund] : []);
  }
  const spaeterPruefen = verzoegert(TIPP_PAUSE_MS, () => void pruefen());

  const schwebend = schwebendZeigen(anker, huelle, {
    lage: 'unten',
    escapeZuerst: () => closeCompletion(editor.view),
    signal: optionen.signal,
    beimSchliessen: (grund) => {
      offen = false;
      spaeterPruefen.abbrechen();
      const latex = editor.text();
      editor.zerstoeren();
      if (!weitergegeben && grund !== 'abbau') optionen.fertig(verworfen ? optionen.latex : latex.trim(), !verworfen && (zurueck || grund === 'escape'));
    },
  });
  void vorschauZeichnen();
  void pruefen();
  editor.springen(start.length);
  return {
    zurWerkstatt,
    schliessen: () => schwebend.schliessen(),
    verwerfen: () => {
      verworfen = true;
      schwebend.schliessen();
    },
    text: () => editor.text(),
  };
}
