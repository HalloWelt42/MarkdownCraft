/**
 * Bekannte Begriffe, Varianten und Seitentitel im Text finden (Vorschläge beim Schreiben, Erwähnungen ohne Link).
 * Nur ganze Wörter (Buchstaben aller Schriften samt Umlauten), Groß/Klein egal, der längste Treffer zuerst.
 * Nie in Vorspann, Code, Links, Adressen oder HTML-Tags.
 */
import { codeBereiche, findeWikiLinks, liegtInBereich, type Bereich } from '../links';
import { begriffSchluessel } from './tabelle';

export const ERKENNEN_GRENZEN = {
  /** Kürzere Wörter werden nie erkannt (zu viele zufällige Treffer). */
  mindestLaenge: 3,
} as const;

export interface ErkennungsEintrag {
  /** Wort im Text (Begriff, Variante, Titel). */
  wort: string;
  /** Ziel für den Wiki-Link. */
  ziel: string;
}

export interface Erkannt {
  start: number;
  ende: number;
  ziel: string;
}

const RAND_VOR = '(?<![\\p{L}\\p{N}_])';
const RAND_NACH = '(?![\\p{L}\\p{N}_])';

function musterVon(wort: string): string {
  return wort
    .trim()
    .split(/\s+/)
    // Nur Zeichen mit Bedeutung im Muster; im Unicode-Modus wäre jede weitere Maskierung (etwa `\-`) ein Fehler.
    .map((teil) => teil.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('\\s+');
}

/** Stellen im Markdown, an denen nichts erkannt wird. */
export function ausgenommeneBereiche(text: string): Bereich[] {
  const bereiche: Bereich[] = [...codeBereiche(text)];
  for (const w of findeWikiLinks(text)) bereiche.push([w.von, w.bis]);
  const muster = [
    /!?\[[^\]\n]*\]\([^)\n]*\)/g, // [Text](ziel), ![Bild](ziel)
    /!?\[[^\]\n]*\]\[[^\]\n]*\]/g, // [Text][verweis]
    /^ {0,3}\[[^\]\n]+\]:[^\n]*$/gm, // Linkdefinitionen
    /<[a-z][a-z0-9+.-]*:[^>\s]*>/gi, // <https://...>
    /\b(?:https?:\/\/|www\.)[^\s<>)\]]+/gi, // nackte Adressen
    /<\/?[a-zA-Z][^>\n]*>/g, // HTML-Tags
    /<!--[\s\S]*?-->/g,
  ];
  for (const m of muster) for (const t of text.matchAll(m)) bereiche.push([t.index ?? 0, (t.index ?? 0) + t[0].length]);
  return bereiche.sort((a, b) => a[0] - b[0]);
}

export class Erkenner {
  private readonly ziele = new Map<string, string>();
  private readonly muster: RegExp | null;

  constructor(eintraege: readonly ErkennungsEintrag[]) {
    for (const e of eintraege) {
      const schluessel = begriffSchluessel(e.wort);
      if ([...schluessel].length < ERKENNEN_GRENZEN.mindestLaenge || this.ziele.has(schluessel)) continue;
      this.ziele.set(schluessel, e.ziel);
    }
    const woerter = [...this.ziele.keys()].sort((a, b) => b.length - a.length);
    this.muster = woerter.length ? new RegExp(`${RAND_VOR}(?:${woerter.map(musterVon).join('|')})${RAND_NACH}`, 'giu') : null;
  }

  get leer(): boolean {
    return this.muster === null;
  }

  /** Treffer in `text`; mit `markdown` (Vorgabe) bleiben Code, Links und HTML ausgenommen. */
  erkennen(text: string, markdown = true): Erkannt[] {
    if (!this.muster) return [];
    const aus = markdown ? ausgenommeneBereiche(text) : [];
    const treffer: Erkannt[] = [];
    for (const m of text.matchAll(this.muster)) {
      const start = m.index ?? 0;
      const ende = start + m[0].length;
      if (aus.some(([a, b]) => start < b && ende > a) || liegtInBereich(start, aus)) continue;
      const ziel = this.ziele.get(begriffSchluessel(m[0]));
      if (ziel !== undefined) treffer.push({ start, ende, ziel });
    }
    return treffer;
  }
}
