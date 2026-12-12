/**
 * Kopfzeile bleibt beim Rollen stehen: Besteht die erste Zeile nur aus Kopfzellen und ragt die Tabelle
 * über den oberen Rand des Rollbereichs, wird die Zeile an diesen Rand geschoben (nur Anzeige).
 * Gesetzt wird nur Klasse und Variable am `table`-Element; Änderungen dort übergeht die Tabellenansicht.
 */
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { rollBereich } from './geometrie';
import { beimAbbau } from '../../../abbau';

const KLASSE = 'kt-kopf-haftet';

function nurKopfzellen(zeile: HTMLTableRowElement): boolean {
  return zeile.cells.length > 0 && [...zeile.cells].every((zelle) => zelle.tagName === 'TH');
}

function zuruecksetzen(tabelle: HTMLTableElement): void {
  if (!tabelle.classList.contains(KLASSE)) return;
  tabelle.classList.remove(KLASSE);
  tabelle.style.removeProperty('--kt-kopf-versatz');
}

class KopfzeilenAnsicht {
  private bereich: HTMLElement | null = null;
  private geplant = 0;
  /** Listener und geplantes Anpassen hängen hieran; destroy bricht nur ab. */
  private readonly abbau = new AbortController();

  constructor(private readonly view: EditorView) {
    const { signal } = this.abbau;
    window.addEventListener('scroll', this.planen, { capture: true, signal });
    window.addEventListener('resize', this.planen, { signal });
    beimAbbau(signal, () => cancelAnimationFrame(this.geplant));
  }

  private readonly planen = () => {
    if (this.geplant) return;
    this.geplant = requestAnimationFrame(() => {
      this.geplant = 0;
      this.anpassen();
    });
  };

  private obereKante(): number {
    this.bereich ??= rollBereich(this.view.dom);
    return this.bereich ? this.bereich.getBoundingClientRect().top : 0;
  }

  private anpassen(): void {
    const kante = this.obereKante();
    for (const tabelle of this.view.dom.querySelectorAll('table')) {
      const zeile = tabelle.rows[0];
      if (!zeile || !nurKopfzellen(zeile)) {
        zuruecksetzen(tabelle);
        continue;
      }
      const t = tabelle.getBoundingClientRect();
      const versatz = Math.min(kante - t.top, t.height - zeile.offsetHeight * 2);
      if (versatz > 0) {
        tabelle.classList.add(KLASSE);
        tabelle.style.setProperty('--kt-kopf-versatz', `${versatz}px`);
      } else {
        zuruecksetzen(tabelle);
      }
    }
  }

  update(): void {
    this.planen();
  }

  destroy(): void {
    this.abbau.abort();
  }
}

export const HaftendeKopfzeile = Extension.create({
  name: 'ktHaftendeKopfzeile',
  addProseMirrorPlugins() {
    return [new Plugin({ key: new PluginKey('ktHaftendeKopfzeile'), view: (view) => new KopfzeilenAnsicht(view) })];
  },
});
