/**
 * Woran MarkdownCraft den gemeinsamen Kalender-Bereich erkennt, ohne weitere Abhängigkeiten, damit Startseite und
 * Wechsler ihn ausblenden können: an den Kennungen, die `kalenderbereich.svelte.ts` beim Finden über die Marke in seiner
 * Wurzel einträgt. Sie bleiben im Gerät gemerkt; ein gleichnamiger Bereich ohne Marke bleibt ein gewöhnlicher Bereich.
 */
const SCHLUESSEL = 'markdowncraft.kalender.bereiche';

function gemerkt(): string[] {
  try {
    const roh: unknown = JSON.parse(globalThis.localStorage?.getItem(SCHLUESSEL) ?? '[]');
    return Array.isArray(roh) ? roh.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

class KalenderKennung {
  /** Gefundene Kennungen, reaktiv. */
  bekannt = $state<string[]>(gemerkt());

  merken(id: string): void {
    if (this.bekannt.includes(id)) return;
    this.bekannt = [...this.bekannt, id];
    try {
      globalThis.localStorage?.setItem(SCHLUESSEL, JSON.stringify(this.bekannt));
    } catch {
      // Ohne Speicher im Browser gilt die Kennung bis zum Neuladen.
    }
  }

  ist(bereich: { id: string } | null | undefined): boolean {
    return !!bereich && this.bekannt.includes(bereich.id);
  }
}

export const kalenderKennung = new KalenderKennung();
