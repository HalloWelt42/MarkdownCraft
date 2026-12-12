/**
 * Code ausführen im Codeblock: welche Sprache ein Block für die Ausführung hat und die Ausgabe-Fläche
 * unter dem Block. Die Ausgabe gehört zur Ansicht, nie zum Dokument: Sie steht außerhalb des Inhalts und wird
 * nicht gespeichert.
 */
import type { CodeLauf } from '../../../vertrag';
import { TEXTE_BLOECKE } from '../../../../texte/editor-bloecke';
import { element, symbol, symbolKnopf, textKnopf } from '../gemeinsam/dom';
import { sprachId } from './sprachen';

const T = TEXTE_BLOECKE.code;

/**
 * Sprache eines Blocks in der Schreibweise, die die Ausführung anbietet (Kurzformen wie `js`, `py` zugeordnet);
 * null, wenn die Ausführung sie nicht kennt.
 */
export function ausfuehrSprache(sprache: string | null | undefined, angebot: string[]): string | null {
  if (!sprache) return null;
  const id = sprachId(sprache) ?? sprache.toLowerCase();
  return angebot.includes(id) ? id : null;
}

export interface AusgabeAktionen {
  abbrechen(): void;
  schliessen(): void;
  zurZeile(zeile: number): void;
}

/** Ruhige Fläche unter dem Codeblock: Lauf, Ausgabe, Hinweise gedimmt, Fehler mit Zeile, Laufzeit. */
export class CodeAusgabe {
  readonly dom: HTMLElement;
  private readonly status: HTMLElement;
  private readonly rechts: HTMLElement;
  private readonly inhalt: HTMLElement;

  constructor(private readonly aktionen: AusgabeAktionen) {
    this.dom = element('div', 'kt-code-ausgabe kt-nicht-drucken', { role: 'status', 'aria-live': 'polite' });
    this.dom.contentEditable = 'false';
    const kopf = element('div', 'kt-code-ausgabe-kopf');
    const titel = element('span', 'kt-code-ausgabe-titel');
    titel.append(symbol('fa-solid fa-terminal'), document.createTextNode(T.ausgabe));
    this.status = element('span', 'kt-code-ausgabe-status');
    this.rechts = element('span', 'kt-code-ausgabe-aktionen');
    kopf.append(titel, this.status, this.rechts);
    this.inhalt = element('div', 'kt-code-ausgabe-inhalt');
    this.dom.append(kopf, this.inhalt);
  }

  laeuft(): void {
    this.dom.classList.add('laeuft');
    this.status.replaceChildren(symbol('fa-solid fa-circle-notch fa-spin'), document.createTextNode(T.laeuft));
    this.rechts.replaceChildren(textKnopf(T.abbrechen, () => this.aktionen.abbrechen()));
    this.inhalt.replaceChildren();
  }

  ergebnis(lauf: CodeLauf): void {
    this.fertig(T.laufzeit(lauf.laufzeitMs));
    const teile: HTMLElement[] = [];
    if (lauf.ausgabe) teile.push(this.block('pre', 'kt-code-ausgabe-text', lauf.ausgabe));
    if (lauf.hinweise) teile.push(this.block('pre', 'kt-code-ausgabe-hinweise', lauf.hinweise));
    // Zeitüberschreitung und zu viel Ausgabe beschreibt der Hinweis; die Meldung der Sandbox sagt dasselbe.
    if (lauf.zeitueberschreitung) teile.push(this.block('div', 'kt-code-ausgabe-hinweis', T.zeitueberschreitung));
    else if (lauf.gekuerzt) teile.push(this.block('div', 'kt-code-ausgabe-hinweis', T.gekuerzt));
    else if (lauf.fehler) teile.push(this.fehlerBlock(lauf.fehler, lauf.fehlerzeile));
    if (!teile.length) teile.push(this.block('div', 'kt-code-ausgabe-hinweis', T.keineAusgabe));
    this.inhalt.replaceChildren(...teile);
  }

  /** Fehler vor dem Lauf (Anbindung, Netz): Meldung in Klartext. */
  fehler(meldung: string): void {
    this.fertig('');
    this.inhalt.replaceChildren(this.fehlerBlock(meldung, null));
  }

  abgebrochen(): void {
    this.fertig('');
    this.inhalt.replaceChildren(this.block('div', 'kt-code-ausgabe-hinweis', T.abgebrochen));
  }

  private fertig(status: string): void {
    this.dom.classList.remove('laeuft');
    this.status.textContent = status;
    this.rechts.replaceChildren(symbolKnopf('fa-solid fa-xmark', T.ausgabeSchliessen, () => this.aktionen.schliessen()));
  }

  private block(tag: 'pre' | 'div', klasse: string, text: string): HTMLElement {
    const el = element(tag, klasse);
    el.textContent = text;
    return el;
  }

  private fehlerBlock(meldung: string, zeile: number | null): HTMLElement {
    const el = element('div', 'kt-code-ausgabe-fehler');
    if (zeile != null) {
      const sprung = textKnopf(T.fehlerZeile(zeile), () => this.aktionen.zurZeile(zeile), 'flach kt-code-ausgabe-zeile');
      sprung.title = T.zurZeile(zeile);
      el.append(sprung);
    }
    el.append(this.block('pre', '', meldung));
    return el;
  }
}
