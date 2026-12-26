/**
 * Aufnahmen im Gerätespeicher: Jedes Stück liegt sofort hier, damit ein Neuladen oder Absturz nichts kostet.
 * Eine Aufnahme verschwindet erst, wenn die Vertonung sie angenommen hat oder jemand sie ausdrücklich verwirft.
 */
import { Datenbank } from '../../ablage/idb';

const AUFNAHMEN = 'aufnahmen';
const STUECKE = 'stuecke';

export interface GeraeteAufnahme {
  id: string;
  /** Name ohne Endung. */
  name: string;
  endung: string;
  typ: string;
  beginn: number;
  dauer: number;
  ordner: string;
  /** Hängt an eine vorhandene Notiz an; sonst wird es eine neue. */
  an: { id: string; name: string } | null;
  /** Einmal unterwegs gewesen, ohne dass eine Antwort kam: Sie könnte schon angekommen sein. */
  versucht: boolean;
}

const db = new Datenbank('markdowncraft-tonnotizen', () => indexedDB, [AUFNAHMEN, STUECKE], 1);

const stueckName = (id: string, nummer: number) => `${id}/${nummer}`;

/** Sperre einer laufenden Aufnahme oder Übertragung, damit zwei Fenster nicht dieselbe anfassen. */
export const sperre = (id: string) => `markdowncraft-tonnotiz-${id}`;

export const geraet = {
  merken: (a: GeraeteAufnahme) => db.schreibenBestaetigt(AUFNAHMEN, a.id, a),
  stueck: (id: string, nummer: number, daten: Blob) => db.schreibenBestaetigt(STUECKE, stueckName(id, nummer), daten),

  async alle(): Promise<GeraeteAufnahme[]> {
    if (typeof indexedDB === 'undefined') return [];
    try {
      return (await db.alle<GeraeteAufnahme>(AUFNAHMEN)).sort((a, b) => b.beginn - a.beginn);
    } catch {
      return [];
    }
  },

  async ton(a: GeraeteAufnahme): Promise<Blob> {
    const stuecke: Blob[] = [];
    for (;;) {
      const s = await db.lesen<Blob>(STUECKE, stueckName(a.id, stuecke.length));
      if (!s) return new Blob(stuecke, { type: a.typ });
      stuecke.push(s);
    }
  },

  /** Erst der Eintrag, dann der Ton: Bricht es dazwischen ab, bleibt kein Eintrag ohne Ton stehen. */
  async entfernen(id: string): Promise<void> {
    await db.entfernen(AUFNAHMEN, id);
    for (let n = 0; await db.lesen<Blob>(STUECKE, stueckName(id, n)); n++) await db.entfernen(STUECKE, stueckName(id, n));
  },
};
