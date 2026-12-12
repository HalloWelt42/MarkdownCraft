/**
 * Eingabefelder mit dem Stift: Striche eines Felds mit festem Zeichenvorrat (Formel-Werkstatt) als Zeichen
 * lesen. Der Dienst handschrift-erkennen liest sie als Bereich der Art `zeichen` (Schnittstelle im Repo Handschrift,
 * docs/SCHNITTSTELLE.md, "Eingabefelder"; Sync-Dienst: markdowncraft_sync/anbindungen/handschrift.py) und gibt je Feld
 * Text und Kandidaten mit Zuverlässigkeit zurück. Hier die Typen dazu und die reinen Regeln über der Antwort.
 */
import type { Strich } from '../modell';
import type { Rahmen } from './woerter';

/** Zeichenvorräte, die MarkdownCraft anbietet: nur Ziffern oder Ziffern, Buchstaben (auch griechisch) und Rechenzeichen. */
export const ZEICHENVORRAETE = ['ziffern', 'formelzeichen'] as const;
export type Zeichenvorrat = (typeof ZEICHENVORRAETE)[number];

export function istZeichenvorrat(wert: unknown): wert is Zeichenvorrat {
  return (ZEICHENVORRAETE as readonly unknown[]).includes(wert);
}

/** Ein Eingabefeld im Auftrag an den Dienst. */
export interface ZeichenBereich {
  art: 'zeichen';
  id: string;
  striche: string[];
  zeichenvorrat: Zeichenvorrat;
  hoechstens?: number;
  /** Rahmen des Felds in Koordinaten der Striche; an seiner Höhe misst der Dienst die Schriftgröße. */
  feld?: Rahmen;
}

export interface ZeichenKandidat {
  text: string;
  zuverlaessigkeit: number;
}

/** Antwort je Eingabefeld (`zeichen[]`): `text` ist der beste Kandidat, leer heißt nicht erkannt. */
export interface ErkanntesZeichenfeld {
  id: string;
  text: string;
  kandidaten: ZeichenKandidat[];
  rahmen?: Rahmen | null;
  striche?: string[];
}

/** Was ein Feld gelesen hat: Text (leer = nicht erkannt) und alle Kandidaten, bester zuerst. */
export interface ZeichenLesung {
  text: string;
  kandidaten: ZeichenKandidat[];
}

/** Auftrag eines Felds: Striche in Koordinaten der Schreibfläche, Vorrat und Größe der Fläche. */
export interface ZeichenAuftrag {
  striche: readonly Strich[];
  vorrat: Zeichenvorrat;
  flaeche: { breite: number; hoehe: number };
}

/**
 * Was als Zeichen in eine Formel darf: einzelne Zeichen ohne Bedeutung für den Aufbau von LaTeX und Befehle aus
 * Buchstaben (`\alpha`, nach einem Befehl ein Leerzeichen vor einem Buchstaben). Klammern `{}`, `^`, `_`, `%`, `#`, `&`,
 * `$` und `~` gehören in keinen Vorrat; stünden sie doch in einer Antwort, zerbrächen sie die Formel.
 */
const ZEICHEN_IN_FORMEL = /^(?:\\[A-Za-z]+ ?|[^\\{}^_%#&$~\s])+$/;

export function zeichenTauglich(text: string): boolean {
  return ZEICHEN_IN_FORMEL.test(text);
}

/**
 * Lesung eines Felds aus der Antwort: das Feld mit der Kennung `id`; Kandidaten ohne Text, doppelte und solche, die die
 * Formel zerbrächen, entfallen. Fehlt das Feld, gilt es als nicht erkannt.
 */
export function lesungAus(zeichen: readonly ErkanntesZeichenfeld[] | undefined, id: string): ZeichenLesung {
  const feld = zeichen?.find((z) => z.id === id);
  if (!feld) return { text: '', kandidaten: [] };
  const gesehen = new Set<string>();
  const kandidaten = (feld.kandidaten ?? []).filter((k) => {
    if (!k.text || !zeichenTauglich(k.text) || gesehen.has(k.text)) return false;
    gesehen.add(k.text);
    return true;
  });
  const text = zeichenTauglich(feld.text) ? feld.text : '';
  // Der Text ist der erste Kandidat; fehlt er in der Liste (ältere Fassung des Dienstes), steht er vorn.
  if (text && !gesehen.has(text)) kandidaten.unshift({ text, zuverlaessigkeit: 1 });
  return { text, kandidaten };
}

/** Gilt die Lesung als unsicher (Zuverlässigkeit des Texts unter der Schwelle)? */
export function unsicherGelesen(lesung: ZeichenLesung, schwelle: number): boolean {
  const eigene = lesung.kandidaten.find((k) => k.text === lesung.text);
  return !!lesung.text && (eigene?.zuverlaessigkeit ?? 1) < schwelle;
}

/** Die anderen Kandidaten zum Tauschen, bester zuerst. */
export function andereKandidaten(lesung: ZeichenLesung): string[] {
  return lesung.kandidaten.map((k) => k.text).filter((t) => t !== lesung.text);
}
