/**
 * Kombinationen in der Druckansicht und in der Aufbereitung zum PDF (Auswahl in tests/kombinationen-auswahl.ts):
 * - Druck: der Abzug entsteht ohne Ausnahme und Warnung, jeder Sprung im Abzug hat sein Ziel.
 * - PDF: die Aufbereitung läuft ohne Ausnahme, setzt nichts als Quelltext, jeder Sprung hat sein Ziel.
 *
 * Die Prüfung läuft in Teilen (kombinationen-druck-1 bis -6.test.ts), die vitest nebeneinander ausführt.
 * Die `vi.mock`-Aufrufe stehen in jeder Testdatei, weil vitest sie nur dort vor die Importe hebt.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { erstelleEditor } from '../src/editor';
import { dokumentModell } from '../src/editor/modell';
import { SEITENBILD_VORGABE } from '../src/kern/seitenbild';
import { bedienungEntfernen, fussnotenAufbereiten, kopfzeilenWiederholen, pixelInGeviert, verweiseAufbereiten, verzeichnisseAufbereiten } from '../src/oberflaeche/druck/aufbereiten';
import { druckKontext } from '../src/oberflaeche/druck/kontext';
import { druckdokumentAufbereiten } from '../src/pdf/aufbereiten';
import type { Block } from '../src/pdf/modell';
import { AUSWAHL, auswahlDesTeils, bloeckeDesTeils, TEILE } from './kombinationen-auswahl';
import { jeKombination, konsoleAbfangen, offen, PNG_1x1, vollerKontext, warten } from './kombinationen-hilfe';

/** Meldet die Prüfung in Druck und PDF für Teil `teil` an. */
export function kombinationenImDruck(teil: number): void {
  const auswahl = auswahlDesTeils(teil);
  /** Je Block ein Test: Name mit der Stelle im Teil, damit ein Befund sich einzeln wiederholen lässt. */
  const bloecke = bloeckeDesTeils(teil).map((block, i, alle) => {
    const von = alle.slice(0, i).reduce((n, b) => n + b.length, 0) + 1;
    return [`${von} bis ${von + block.length - 1}`, block] as const;
  });
  konsoleAbfangen();
  afterEach(() => {
    offen.splice(0).forEach((e) => e.zerstoeren());
    document.body.replaceChildren();
  });

  describe(`Kombinationen im Druck und im PDF, Teil ${teil} von ${TEILE} (${auswahl.length} von ${AUSWAHL.length})`, () => {
    it.each(bloecke)('Druck: Abzug ohne Ausnahme, jeder Sprung hat sein Ziel (Kombinationen %s)', async (_, block) => {
      const befunde = await jeKombination(block, async (_k, eingabe) => {
        const werkbank = document.createElement('div');
        document.body.append(werkbank);
        const e = erstelleEditor(werkbank, eingabe, druckKontext(vollerKontext(), { offen: 0 }), { modus: 'lesen' });
        offen.push(e);
        await warten();
        const abzug = e.tiptap.view.dom.cloneNode(true) as HTMLElement;
        document.body.append(abzug);
        pixelInGeviert(abzug);
        verzeichnisseAufbereiten(abzug);
        bedienungEntfernen(abzug);
        fussnotenAufbereiten(abzug, { titel: 'Fußnoten', zurFussnote: (n) => `Fußnote ${n}`, zurueck: (n) => `Zurück ${n}`, inline: (md) => md });
        verweiseAufbereiten(abzug, (href, wiki) => (wiki ? (href.startsWith('#') ? href : null) : /^https?:/.test(href) ? href : null));
        kopfzeilenWiederholen(abzug);
        const ohneZiel = [...abzug.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')]
          .map((a) => decodeURIComponent(a.getAttribute('href')!.slice(1)))
          .filter((anker) => !abzug.querySelector(`[id="${CSS.escape(anker)}"]`));
        return ohneZiel.length ? `Sprung ohne Ziel: ${ohneZiel.join(', ')}` : null;
      });
      expect(befunde).toEqual([]);
    }, 60_000);

    it.each(bloecke)('PDF: Aufbereitung ohne Ausnahme, nichts als Quelltext, jeder Sprung hat sein Ziel (Kombinationen %s)', async (_, block) => {
      const befunde = await jeKombination(block, async (_k, eingabe) => {
        const modell = dokumentModell(eingabe, vollerKontext());
        try {
          const { auftrag, bericht } = await druckdokumentAufbereiten(
            { doc: modell.doc, meta: { titel: 'Probe', autoren: [], schlagwoerter: [], beschreibung: null, sprache: 'de' }, seitenbild: SEITENBILD_VORGABE, schriftart: 'sans' },
            {
              anhangLesen: async (v) => (v === 'assets/bild.png' ? PNG_1x1 : null),
              verweis: (href, wiki) => (wiki ? (href.startsWith('#') ? href : null) : /^https?:/.test(href) ? href : null),
              diagramm: async () => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 40" width="100%"><text x="5" y="20">Knoten</text></svg>',
              inline: (t) => modell.inline(t),
              unterseiten: () => [],
            },
          );
          const quelltext = bericht.eintraege.filter((e) => e.art === 'quelltext');
          if (quelltext.length) return `als Quelltext: ${quelltext.map((e) => e.stelle).join(', ')}`;
          const anker = new Set<string>();
          const spruenge: string[] = [];
          const besuchen = (wert: unknown): void => {
            if (Array.isArray(wert)) return wert.forEach(besuchen);
            if (!wert || typeof wert !== 'object') return;
            const knoten = wert as Record<string, unknown>;
            if ((knoten.art === 'ueberschrift' || knoten.art === 'aufklapper') && typeof knoten.anker === 'string') anker.add(knoten.anker);
            if (knoten.art === 'link' && typeof knoten.anker === 'string') spruenge.push(knoten.anker);
            Object.values(knoten).forEach(besuchen);
          };
          besuchen(auftrag.dokument.bloecke as Block[]);
          const ohneZiel = spruenge.filter((s) => !anker.has(s));
          return ohneZiel.length ? `Sprung ohne Ziel: ${ohneZiel.join(', ')}` : null;
        } finally {
          modell.freigeben();
        }
      });
      expect(befunde).toEqual([]);
    }, 60_000);
  });
}
