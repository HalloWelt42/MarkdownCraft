/**
 * Gemeinsames der Kombinationstests mit Editor, Druck und PDF: ein Kontext mit allem, was die Inhalte
 * brauchen, und ein Durchlauf, der je Kombination Ausnahmen und Meldungen der Konsole sammelt. Die Auswahl und ihre
 * Teile stehen in tests/kombinationen-auswahl.ts.
 */
import { afterAll, beforeAll, vi } from 'vitest';
import type { EditorKontext, KlappSpeicher, MarkdownCraftEditor } from '../src/editor/vertrag';
import type { SeitenVorschau, VorschauAblage, VorschauArt, VorschauVon } from '../src/kern/vorschau';
import { kontext as grundKontext } from './bloecke-hilfe';
import type { Kombination } from './kombinationen-generator';

export const PNG_1x1 = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='),
  (z) => z.charCodeAt(0),
);

const VORSCHAU: SeitenVorschau = {
  art: 'seite',
  adresse: 'https://beispiel.de/bericht',
  endadresse: 'https://beispiel.de/bericht',
  titel: 'Bericht',
  beschreibung: 'Was im Bericht steht',
  seitenname: 'Beispiel',
  wirt: 'beispiel.de',
  bild: null,
  geholt: new Date('2026-12-02T10:00:00Z'),
};

const ablage: VorschauAblage = {
  async lesen<A extends VorschauArt>(art: A, adresse: string) {
    return (art === 'seite' && adresse === VORSCHAU.adresse ? VORSCHAU : null) as VorschauVon<A> | null;
  },
  kannHolen: () => false,
  async holen<A extends VorschauArt>(): Promise<VorschauVon<A>> {
    throw new Error('kein Netz im Test');
  },
};

function klappSpeicher(): KlappSpeicher {
  let zustand: Record<string, boolean> = {};
  return { lesen: () => zustand, schreiben: (neu) => void (zustand = { ...neu }) };
}

/** Kontext mit allem, was die Inhalte brauchen: Begriffe, Seitenvorschau, Linkvorschauen, Anhänge, Klappzustand. */
export function vollerKontext(): EditorKontext {
  const speicher = klappSpeicher();
  return {
    ...grundKontext,
    seitenPfad: () => 'Seite.md',
    anhangLesen: async (v) => (v === 'assets/bild.png' ? PNG_1x1 : null),
    anzeigeUrl: async (v) => (v.startsWith('http') ? v : `blob:test/${v}`),
    linkAufloesen: (ziel) =>
      ziel === 'Handbuch' ? { art: 'extern', adresse: 'https://beispiel.de/handbuch' } : ziel.startsWith('#') ? { art: 'seite', pfad: 'Seite.md', anker: ziel.slice(1) } : { art: 'seite', pfad: `${ziel.split('#')[0]}.md` },
    seitenVorschau: async (ziel) => ({ titel: ziel, ort: 'Projekte', text: 'Die ersten Zeilen der Seite.' }),
    abschnitte: () => [{ text: 'Ziele', anker: 'ziele', ebene: 2 }],
    vorschauen: ablage,
    klappzustand: () => speicher,
  };
}

// ---------- Konsole und Ausnahmen ----------

const meldungen: string[] = [];
let warnung: ReturnType<typeof vi.spyOn>;
let fehler: ReturnType<typeof vi.spyOn>;
const fensterFehler = (e: ErrorEvent) => void meldungen.push(`Fenster: ${e.message}`);

/** Fängt Warnungen und Fehler der Konsole und des Fensters ab; jeder Durchlauf meldet sie je Kombination. */
export function konsoleAbfangen(): void {
  beforeAll(() => {
    warnung = vi.spyOn(console, 'warn').mockImplementation((...teile: unknown[]) => void meldungen.push(`warn: ${teile.map(String).join(' ')}`));
    fehler = vi.spyOn(console, 'error').mockImplementation((...teile: unknown[]) => void meldungen.push(`error: ${teile.map(String).join(' ')}`));
    window.addEventListener('error', fensterFehler);
  });

  afterAll(() => {
    warnung.mockRestore();
    fehler.mockRestore();
    window.removeEventListener('error', fensterFehler);
  });
}

export const offen: MarkdownCraftEditor[] = [];

/** Zeit für Ansichten, die nachladen (Vorschau, Bilder, Formeln). */
export async function warten(): Promise<void> {
  for (let i = 0; i < 3; i += 1) await new Promise((fertig) => setTimeout(fertig, 0));
}

/** Führt `arbeit` je Kombination aus und sammelt Ausnahmen, Konsolenmeldungen und gescheiterte Bedingungen. */
export async function jeKombination(
  auswahl: readonly Kombination[],
  arbeit: (k: Kombination, eingabe: string) => Promise<string | null>,
): Promise<string[]> {
  const befunde: string[] = [];
  for (const k of auswahl) {
    meldungen.length = 0;
    let befund: string | null;
    try {
      befund = await arbeit(k, `${k.markdown}\n`);
    } catch (e) {
      befund = `Ausnahme ${(e as Error).message}`;
    }
    if (meldungen.length) befund = `${befund ?? ''} ${meldungen.join(' | ')}`.trim();
    if (befund) befunde.push(`${k.name}: ${befund}`);
    offen.splice(0).forEach((e) => e.zerstoeren());
    document.body.replaceChildren();
  }
  return befunde.slice(0, 25);
}
