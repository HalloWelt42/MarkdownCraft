/**
 * Kombinationen im echten Editor mit Ansichten und Menüs (Auswahl in tests/kombinationen-auswahl.ts): keine
 * Ausnahme, keine Warnung in der Konsole; Laden ist byte-genau, Klappen und Moduswechsel ändern die Datei nicht.
 *
 * Die Prüfung läuft in Teilen (kombinationen-editor-1 bis -6.test.ts), die vitest nebeneinander ausführt.
 * Die `vi.mock`-Aufrufe stehen in jeder Testdatei, weil vitest sie nur dort vor die Importe hebt.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { erstelleEditor } from '../src/editor';
import { AUSWAHL, auswahlDesTeils, bloeckeDesTeils, TEILE } from './kombinationen-auswahl';
import { jeKombination, konsoleAbfangen, offen, vollerKontext, warten } from './kombinationen-hilfe';

/** Meldet die Prüfung im Editor für Teil `teil` an. */
export function kombinationenImEditor(teil: number): void {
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

  describe(`Kombinationen im Editor, Teil ${teil} von ${TEILE} (${auswahl.length} von ${AUSWAHL.length})`, () => {
    it.each(bloecke)('Editor: ohne Ausnahme und Warnung, byte-genau, Klappen und Modus ändern die Datei nicht (Kombinationen %s)', async (_, block) => {
      const befunde = await jeKombination(block, async (_k, eingabe) => {
        const ziel = document.createElement('div');
        document.body.append(ziel);
        const e = erstelleEditor(ziel, eingabe, vollerKontext());
        offen.push(e);
        await warten();
        if (e.markdown() !== eingabe) return 'nicht byte-genau';
        e.alleKlappen!(true);
        e.alleKlappen!(false);
        e.setzeModus('lesen');
        e.setzeModus('bearbeiten');
        await warten();
        if (e.geaendert() || e.markdown() !== eingabe) return 'Klappen oder Modus ändern die Datei';
        return null;
      });
      expect(befunde).toEqual([]);
    }, 60_000);
  });
}
