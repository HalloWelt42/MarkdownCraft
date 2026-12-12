/**
 * Katalog der Formel-Werkstatt: Paletten (Daten) plus Namen und Suchwörter (Texte) plus Kürzel,
 * zusammengeführt zu Bausteinen und Themen. Einzige Quelle für Kacheln, Suche, Verlauf, Tastatur und die lesbaren
 * Namen von Zeichen (`lesbar`, etwa für die Lesarten des Stifts).
 */
import { BAUSTEIN_TEXTE, TEXTE_WERKSTATT } from '../../../texte/formel-werkstatt';
import { kuerzelFuerBaustein } from './kuerzel';
import { alsMuster, hatPlatzhalter } from './platzhalter';
import { GLEICHBEDEUTEND, PALETTEN, THEMEN_FOLGE, type ThemaId } from './paletten';

export type { ThemaId } from './paletten';

export interface Baustein {
  id: string;
  thema: ThemaId;
  name: string;
  /** LaTeX mit Platzhaltern (`#?`, `#@`, `#0`). */
  latex: string;
  /** Anzeige in der Kachel (LaTeX ohne Platzhalter). */
  muster: string;
  suchwoerter: string[];
  kuerzel?: string;
}

export interface Thema {
  id: ThemaId;
  name: string;
  /** Kleines LaTeX-Muster für die Themenliste. */
  muster: string;
  bausteine: Baustein[];
}

function bausteinBauen(thema: ThemaId, { id, latex, muster }: { id: string; latex: string; muster?: string }): Baustein {
  const texte = BAUSTEIN_TEXTE[id];
  const name = texte?.[0] ?? id;
  const suchwoerter = (texte?.[1] ?? '').split(/\s+/).filter(Boolean);
  const kuerzel = kuerzelFuerBaustein(id);
  const grund = { id, thema, name, latex, muster: muster ?? alsMuster(latex), suchwoerter };
  return kuerzel ? { ...grund, kuerzel } : grund;
}

export const THEMEN: readonly Thema[] = THEMEN_FOLGE.map(({ id, muster }) => ({
  id,
  name: TEXTE_WERKSTATT.themenNamen[id],
  muster,
  bausteine: PALETTEN[id].map((b) => bausteinBauen(id, b)),
}));

export const ALLE_BAUSTEINE: readonly Baustein[] = THEMEN.flatMap((t) => t.bausteine);

const NACH_ID = new Map(ALLE_BAUSTEINE.map((b) => [b.id, b]));

export function bausteinNachId(id: string): Baustein | undefined {
  return NACH_ID.get(id);
}

export function themaNachId(id: ThemaId): Thema {
  return THEMEN.find((t) => t.id === id) ?? THEMEN[0];
}

/** Name je LaTeX der Bausteine ohne Platzhalter (Zeichen und Befehle wie `+`, `\alpha`), bei gleichem LaTeX der erste. */
const NAME_NACH_LATEX = new Map<string, string>();
for (const b of ALLE_BAUSTEINE) {
  if (!hatPlatzhalter(b.latex) && !NAME_NACH_LATEX.has(b.latex)) NAME_NACH_LATEX.set(b.latex, b.name);
}

function bausteinName(latex: string): string | undefined {
  return NAME_NACH_LATEX.get(GLEICHBEDEUTEND[latex] ?? latex);
}

/** Teile von LaTeX: Befehl aus Buchstaben, Befehl aus einem Zeichen (`\%`) oder ein Zeichen. */
const TEIL = /\\[A-Za-z]+|\\.|\S/g;

/**
 * Lesbare Form von LaTeX ohne Platzhalter, etwa einer Lesart des Stifts, so wie Kacheln und Tasten heißen: Ist das
 * Ganze ein Baustein, sein Name ("Alpha", "Kleiner gleich", "Plus"). Sonst stehen Zeichen, wie sie geschrieben sind
 * ("12", "x+1"), und Befehle mit dem Namen ihres Bausteins ("2 Pi"); ein Befehl ohne Baustein bleibt, wie er ist.
 */
export function lesbar(latex: string): string {
  const ganz = bausteinName(latex.trim());
  if (ganz) return ganz;
  const teile: string[] = [];
  let zeichen = '';
  for (const [teil] of latex.matchAll(TEIL)) {
    if (!teil.startsWith('\\')) {
      zeichen += teil;
      continue;
    }
    if (zeichen) teile.push(zeichen);
    zeichen = '';
    teile.push(bausteinName(teil) ?? teil);
  }
  if (zeichen) teile.push(zeichen);
  return teile.join(' ');
}
