/**
 * Hinweise der Prüfung unter dem Code-Editor: je Befund die Meldung, bei mehrzeiligem Code mit Zeile. Antippen springt
 * zur Stelle. Markiert die Stellen zugleich im Editor, damit Liste und Wellenlinie immer denselben Stand zeigen.
 */
import type { Befund } from '../../integration/befund';
import { TEXTE_CODE_EDITOR as T } from '../../texte/code-editor';
import { element } from '../erweiterungen/bloecke/gemeinsam/dom';
import type { CodeEditor } from './editor';

export class BefundListe {
  readonly dom: HTMLElement;

  constructor(private readonly editor: CodeEditor) {
    // Kein ul: die Listenregeln des Dokuments (Einzug, Punkte) sollen hier nicht greifen.
    this.dom = element('div', 'kt-code-befunde', { role: 'list', 'aria-label': T.befunde, 'aria-live': 'polite' });
    this.dom.hidden = true;
  }

  /** Befunde zu `text` markieren und auflisten; gilt nur, solange der Text noch derselbe ist. */
  zeigen(text: string, befunde: readonly Befund[]): void {
    if (!this.editor.befundeSetzen(text, befunde)) return;
    const mitZeile = this.editor.view.state.doc.lines > 1;
    this.dom.replaceChildren(...befunde.map((b) => this.eintrag(b, mitZeile)));
    this.dom.hidden = befunde.length === 0;
  }

  private eintrag(b: Befund, mitZeile: boolean): HTMLElement {
    const eintrag = element('div', '', { role: 'listitem' });
    const knopf = element('button', `kt-code-befund ${b.schwere}`, { type: 'button' });
    if (mitZeile) {
      const zeile = element('span', 'kt-code-befund-zeile');
      zeile.textContent = T.zeile(this.editor.zeileVon(b.von));
      knopf.append(zeile);
    }
    const meldung = element('span', 'kt-code-befund-meldung');
    meldung.textContent = b.meldung;
    knopf.append(meldung);
    knopf.addEventListener('mousedown', (e) => e.preventDefault());
    knopf.addEventListener('click', (e) => {
      e.preventDefault();
      this.editor.springen(b.von, b.bis);
    });
    eintrag.append(knopf);
    return eintrag;
  }
}
