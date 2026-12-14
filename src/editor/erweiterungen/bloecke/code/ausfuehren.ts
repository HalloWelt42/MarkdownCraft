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
  /** Kopiert den Text in die Zwischenablage; false, wenn das nicht ging. */
  kopieren(text: string): Promise<boolean>;
  /** Fügt den Text als eigenen Block unter dem Codeblock ins Dokument; null, wenn das Dokument nur gelesen wird. */
  uebernehmen: ((text: string) => void) | null;
}

const KOPIERT_ANZEIGE_MS = 2000;

/**
 * Fläche unter dem Codeblock wie eine Konsole: Kopf mit Lauf, Laufzeit und Knöpfen, darunter die Ausgabe in
 * einem begrenzten Fenster, das innen rollt und am Ende steht wie ein Terminal; am unteren Rand lässt es sich größer
 * ziehen. Einklappen lässt nur den Kopf mit der Zeilenzahl stehen. Was print() ausgab, lässt sich kopieren oder als
 * Textblock unter den Code übernehmen; Hinweise und Fehler bleiben Anzeige.
 */
export class CodeAusgabe {
  readonly dom: HTMLElement;
  private readonly status: HTMLElement;
  private readonly umfang: HTMLElement;
  private readonly rechts: HTMLElement;
  private readonly inhalt: HTMLElement;
  private eingeklappt = false;
  private text = '';
  private kopiertZeit: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly aktionen: AusgabeAktionen) {
    this.dom = element('div', 'kt-code-ausgabe kt-nicht-drucken', { role: 'status', 'aria-live': 'polite' });
    this.dom.contentEditable = 'false';
    const kopf = element('div', 'kt-code-ausgabe-kopf');
    const titel = element('span', 'kt-code-ausgabe-titel');
    titel.append(symbol('fa-solid fa-terminal'), document.createTextNode(T.ausgabe));
    this.umfang = element('span', 'kt-code-ausgabe-umfang');
    this.status = element('span', 'kt-code-ausgabe-status');
    this.rechts = element('span', 'kt-code-ausgabe-aktionen');
    kopf.append(titel, this.umfang, this.status, this.rechts);
    this.inhalt = element('div', 'kt-code-ausgabe-inhalt');
    this.dom.append(kopf, this.inhalt);
  }

  /** Räumt die Anzeige "kopiert" ab; der Codeblock ruft es beim Abbau. */
  abbauen(): void {
    clearTimeout(this.kopiertZeit);
  }

  laeuft(): void {
    this.dom.classList.add('laeuft');
    this.text = '';
    this.umfang.textContent = '';
    this.status.replaceChildren(symbol('fa-solid fa-circle-notch fa-spin'), document.createTextNode(T.laeuft));
    this.rechts.replaceChildren(textKnopf(T.abbrechen, () => this.aktionen.abbrechen()));
    this.inhalt.replaceChildren();
  }

  ergebnis(lauf: CodeLauf): void {
    this.text = lauf.ausgabe ?? '';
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
    const zeilen = [lauf.ausgabe, lauf.hinweise].filter(Boolean).reduce((summe, teil) => summe + teil.replace(/\n$/, '').split('\n').length, 0);
    this.umfang.textContent = lauf.ausgabe || lauf.hinweise ? T.ausgabeZeilen(zeilen) : '';
    // Wie im Terminal: das Ende steht im Blick, dort stehen Ergebnis und Fehler.
    this.inhalt.scrollTop = this.inhalt.scrollHeight;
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
    const knoepfe: HTMLElement[] = [];
    if (this.text) {
      const kopieren = symbolKnopf('fa-regular fa-copy', T.ausgabeKopieren, () => void this.kopieren(kopieren));
      kopieren.classList.add('kt-code-ausgabe-kopieren');
      knoepfe.push(kopieren);
      const uebernehmen = this.aktionen.uebernehmen;
      if (uebernehmen) {
        const knopf = symbolKnopf('fa-solid fa-file-import', T.ausgabeUebernehmen, () => uebernehmen(this.text));
        knopf.classList.add('kt-code-ausgabe-uebernehmen');
        knoepfe.push(knopf);
      }
    }
    const klappen = symbolKnopf('fa-solid fa-chevron-up', T.ausgabeEinklappen, () => this.klappen(klappen));
    klappen.classList.add('kt-code-ausgabe-klappen');
    knoepfe.push(klappen, symbolKnopf('fa-solid fa-xmark', T.ausgabeSchliessen, () => this.aktionen.schliessen()));
    this.rechts.replaceChildren(...knoepfe);
    this.klappenZeigen(klappen);
  }

  private klappen(knopf: HTMLButtonElement): void {
    this.eingeklappt = !this.eingeklappt;
    this.klappenZeigen(knopf);
  }

  private klappenZeigen(knopf: HTMLButtonElement): void {
    this.dom.classList.toggle('eingeklappt', this.eingeklappt);
    const titel = this.eingeklappt ? T.ausgabeAufklappen : T.ausgabeEinklappen;
    knopf.title = titel;
    knopf.setAttribute('aria-label', titel);
    knopf.setAttribute('aria-expanded', String(!this.eingeklappt));
    knopf.querySelector('i')?.classList.toggle('fa-rotate-180', this.eingeklappt);
  }

  private async kopieren(knopf: HTMLButtonElement): Promise<void> {
    if (!(await this.aktionen.kopieren(this.text))) return;
    const zeichen = knopf.querySelector('i');
    zeichen?.classList.replace('fa-copy', 'fa-check');
    zeichen?.classList.replace('fa-regular', 'fa-solid');
    knopf.title = T.kopiert;
    clearTimeout(this.kopiertZeit);
    this.kopiertZeit = setTimeout(() => {
      zeichen?.classList.replace('fa-check', 'fa-copy');
      zeichen?.classList.replace('fa-solid', 'fa-regular');
      knopf.title = T.ausgabeKopieren;
    }, KOPIERT_ANZEIGE_MS);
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
